import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, dt } from './helpers/headlessGame.ts';
import type { GameInstance } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';

type LorraineZombie = Zombie & { lorrainePoseState?: string };
import { bossTypes } from '../src/config/bosses.ts';
import { parkingLot } from '../src/config/parkingLot.ts';
import { returnToSender } from '../src/weapons/returnToSender.ts';
import {
  createReceiptBannerTexture,
  createExpressLaneTexture,
  createClearanceRingTexture,
  createSaleBoxTexture,
  createStampReturnedTexture,
} from '../src/zombies/bosses/lastCustomerArt.ts';

function fixture(t: TestContext) {
  const scene = new THREE.Scene();
  const game = headlessGame({ scene });
  const { g } = game;
  g.health.invulnerable = true;
  g.rounds.jumpTo(16);
  g.rounds.update = () => {};
  g.map.areaUnlocks?.openAll();
  game.tick(60);
  t.after(() => { g.resetRun(); (g.map as unknown as { dispose(): void }).dispose(); });
  return { ...game, scene };
}

function summonLorraine(g: GameInstance, pos = new THREE.Vector3(0, 0, 10)) {
  const z = g.bosses.summon('lastCustomer', pos);
  assert.ok(z, 'Lorraine summoned');
  z.position.copy(pos);
  z.prevPosition.copy(pos);
  z.setState('chasing');
  return z;
}

test('Lorraine cart charge grants 0.50x frontal body armor (guarded), bypassed by headshots, flanks, and phaseShiftTimer', (t) => {
  const { g, tick, scene } = fixture(t);
  const z = summonLorraine(g, new THREE.Vector3(0, 0, 10));
  z.yaw = 0; // facing -Z
  z.chargeDir = { x: 0, z: -1 };
  z.chargeLeft = 8;
  z.setState('charging');
  tick();

  // Express Lane telegraph is visible and bossBarState is tone-only
  const lane = scene.getObjectByName('lastCustomerExpressLane');
  assert.ok(lane?.visible, 'Express Lane corridor telegraph is visible during charge');
  assert.equal(z.bossBarState?.notice, '', 'bossBarState carries zero hint text');
  assert.equal(z.bossBarState?.tone, 'warn');

  // Frontal body shot (traveling +Z into her -Z facing cart) -> 0.50x + guarded
  const hp1 = z.health;
  const frontHit = z.takeHit({ damage: 100, part: 'body', source: 'gun', direction: { x: 0, y: 0, z: 1 } });
  assert.equal(frontHit.feedback, 'guarded');
  assert.equal(hp1 - z.health, 50, 'cart absorbs half of frontal body damage');

  // Headshot from front bypasses cart armor -> full damage
  const hp2 = z.health;
  const headHit = z.takeHit({ damage: 100, part: 'head', source: 'gun', direction: { x: 0, y: 0, z: 1 } });
  assert.notEqual(headHit.feedback, 'guarded');
  assert.equal(hp2 - z.health, 100, 'headshots bypass frontal cart armor');

  // Rear/flank body shot (traveling -Z into her back) bypasses cart armor -> full damage
  const hp3 = z.health;
  const rearHit = z.takeHit({ damage: 100, part: 'body', source: 'gun', direction: { x: 0, y: 0, z: -1 } });
  assert.notEqual(rearHit.feedback, 'guarded');
  assert.equal(hp3 - z.health, 100, 'rear/flank body shots bypass frontal cart armor');

  // Skipped during phaseShiftTimer > 0 (so phaseShift 0.2x armor does not double-stack)
  z.phaseShiftTimer = 1.0;
  const hp4 = z.health;
  const shiftHit = z.takeHit({ damage: 100, part: 'body', source: 'gun', direction: { x: 0, y: 0, z: 1 } });
  assert.equal(shiftHit.feedback, 'guarded');
  assert.equal(hp4 - z.health, 20, 'phaseShiftTimer applies only 0.2x, skipping cart 0.5x');
});

test('matador wall-crash spills sale boxes, deals crash HP chunk, and opens 2.8s 1.75x flailing punish window', (t) => {
  const { g, standAt, tick, scene } = fixture(t);
  const van = parkingLot.vehicles[0];
  const end = van.z + van.length / 2;
  standAt(van.x, end + 0.8);

  const z = summonLorraine(g, new THREE.Vector3(van.x, 0, end + 6.5));
  z.chargeCooldown = 0;
  z.chargeCheckTimer = 0;

  // Wait for Express Lane telegraph and charge launch
  const stateOf = () => z.state as string;
  for (let i = 0; i < 120 && stateOf() !== 'chargeTelegraph'; i++) tick();
  assert.equal(stateOf(), 'chargeTelegraph');
  for (let i = 0; i < 120 && stateOf() !== 'charging'; i++) tick();
  assert.equal(stateOf(), 'charging');

  const hpBeforeCrash = z.health;
  // Matador dodge to the side so she slams into the parked van!
  standAt(van.x + 2.5, end + 0.8);
  const lz = z as LorraineZombie;
  for (let i = 0; i < 120 && lz.lorrainePoseState !== 'wallCrashed'; i++) tick();

  assert.equal(lz.lorrainePoseState, 'wallCrashed', 'wall crash enters flailing punish pose');
  assert.equal(z.bossBarState?.tone, 'exposed');
  assert.equal(z.bossBarState?.notice, '');
  assert.ok(hpBeforeCrash - z.health >= z.maxHealth * 0.05, 'wall crash deals small crash HP chunk');

  const fxGroup = scene.getObjectByName('lastCustomerFx');
  assert.ok(fxGroup?.userData.dynamic === true, 'FX group is marked dynamic');
  const spilled = fxGroup.children.filter((c) => c.name === 'lastCustomerSpilledBox');
  assert.ok(spilled.length >= 3, 'spilled sale boxes burst from the crashed cart');

  // Verify exact 1.75x exposed punish multiplier during the 2.8s window
  const hpPunish = z.health;
  const res = z.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(res.feedback, 'exposed');
  assert.ok(Math.abs((hpPunish - z.health) - 175) < 1e-6, 'takes 1.75x damage during wall-crash punish window');

  // Still punished at 2.0s, recovered by 3.0s
  tick(Math.floor(2.0 / dt));
  assert.equal(lz.lorrainePoseState, 'wallCrashed', 'still flailing at 2.0s');
  tick(Math.ceil(1.0 / dt));
  assert.notEqual(lz.lorrainePoseState, 'wallCrashed', 'recovers cleanly after 2.8s punish window');
});

test('Price Check Purse Slam sends an expanding CLEARANCE ring that hits grounded players and is cleanly jumped over', (t) => {
  const { g, tick, scene } = fixture(t);
  g.health.invulnerable = false;

  const hits: Array<GameEventMap['playerHit']> = [];
  g.events.on('playerHit', (e) => { if (e.source === 'purseSlam') hits.push(e); });

  const z = summonLorraine(g, new THREE.Vector3(0, 0, 10));
  z.chargeCooldown = 999;
  z.attackCooldown = 999;

  // Trigger backup threshold to queue Price Check Purse Slam immediately
  z.health = z.maxHealth * bossTypes.lastCustomer.backup.thresholds[0];
  g.player.teleport({ position: new THREE.Vector3(0, 0, 14), yaw: 0 });
  tick(2);
  assert.equal((z as LorraineZombie).lorrainePoseState, 'purseWindup', 'purse slam telegraphs overhead windup');

  // Advance until the golden CLEARANCE ring spawns
  for (let i = 0; i < 120 && !scene.getObjectByName('lastCustomerClearanceRing'); i++) tick();
  assert.ok(scene.getObjectByName('lastCustomerClearanceRing'), 'expanding CLEARANCE ring spawns on slam');

  // Keep player grounded at 4m distance as the ring expands past them -> HIT!
  for (let i = 0; i < 90 && hits.length === 0; i++) {
    g.player.position.set(0, 0, 14);
    g.player.velocity.set(0, 0, 0);
    tick();
  }
  assert.equal(hits.length, 1, 'grounded player is hit by the CLEARANCE ring');
  assert.equal(hits[0].source, 'purseSlam');
  assert.ok(hits[0].damage > 0);

  // Now test jumping cleanly over a second CLEARANCE ring!
  hits.length = 0;
  // Wait for previous ring to expire and trigger second threshold slam
  tick(120);
  z.health = z.maxHealth * bossTypes.lastCustomer.backup.thresholds[1];
  for (let i = 0; i < 120 && !scene.getObjectByName('lastCustomerClearanceRing'); i++) tick();
  assert.ok(scene.getObjectByName('lastCustomerClearanceRing'));

  // Hold player airborne above jumpClearanceY (y = 0.85m) while ring passes underneath
  for (let i = 0; i < 90; i++) {
    g.player.position.set(0, 0.85, 14);
    g.player.velocity.set(0, 0, 0);
    tick();
  }
  assert.equal(hits.length, 0, 'airborne jumping player cleanly clears the golden CLEARANCE ring');
});

test('Speechless climax preserves damageFloor, beacon, sprinting protectors, returnToSender finisher, and clean disposal', (t) => {
  const { g, tick, scene } = fixture(t);
  const z = summonLorraine(g, new THREE.Vector3(0, 0, 10));
  z.speed = 0;
  z.chargeCooldown = 999;

  // Spawn a regular shopper to verify speechless protector rush buff
  const guardShopper = g.zombies.spawn('shopper', new THREE.Vector3(2, 0, 10));
  assert.ok(guardShopper);
  guardShopper.setState('chasing');
  assert.equal(guardShopper.speedMultiplier, 1);

  // Massive ordinary hit clamps at damageFloor and triggers Speechless
  z.takeHit({ damage: Infinity, part: 'body', source: 'gun' });
  tick(2);
  assert.equal(z.state, 'speechless');
  assert.equal(z.health, bossTypes.lastCustomer.damageFloor);
  assert.equal(z.bossBarState?.tone, 'exposed');
  assert.equal(z.bossBarState?.notice, '');
  assert.ok(guardShopper.speedMultiplier > 1, 'shoppers sprint to shield her during Speechless');

  // Model updates show glowing STAMP RETURNED beacon and open mouth
  z.model.update(0.1, z, 1);
  const beacon = z.model.root.getObjectByName('lorraineReturnBeacon');
  assert.ok(beacon?.visible, 'STAMP RETURNED beacon pulses above her during Speechless');

  // Return to Sender finishes her cleanly and disposes all dynamic FX
  const res = returnToSender(z, { effects: g.effects, sound: { play() {} } });
  assert.equal(res.killed, true);
  assert.equal(z.isAlive, false);
  assert.equal(scene.getObjectByName('lastCustomerFx'), undefined, 'all dynamic FX cleaned up on defeat');
});

test('lastCustomerArt is headless-safe in Node and lastCustomerModel builds sculpted purse, perm crown, and 10-ft receipt banner', (t) => {
  // Headless-safe CanvasTexture guards when document is undefined
  const globals = globalThis as { document?: Document };
  const prevDoc = globals.document;
  globals.document = undefined;
  try {
    assert.equal(createReceiptBannerTexture(), null);
    assert.equal(createExpressLaneTexture(), null);
    assert.equal(createClearanceRingTexture(), null);
    assert.equal(createSaleBoxTexture(), null);
    assert.equal(createStampReturnedTexture(), null);
  } finally {
    if (prevDoc !== undefined) globals.document = prevDoc;
    else delete globals.document;
  }

  const { g } = fixture(t);
  const z = summonLorraine(g);
  assert.ok(z.model.root.getObjectByName('lorrainePermCrown'), 'towering permed hair crown exists');
  assert.ok(z.model.root.getObjectByName('lorrainePurse'), 'giant swinging purse exists');
  assert.ok(z.model.root.getObjectByName('lorraineReceiptBanner'), 'trailing 10-foot receipt banner exists');
  assert.ok(z.model.root.getObjectByName('lorraineReturnBeacon'), 'STAMP RETURNED beacon exists');
});
