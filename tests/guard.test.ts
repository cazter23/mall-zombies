import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, dt } from './helpers/headlessGame.ts';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import { bossTypes, bossVouchers } from '../src/config/bosses.ts';
import { economy, zombieCountForRound } from '../src/config/economy.ts';

type GuardMap = GameMap & {
  dispose(): void;
  barriersAround(zone: string): Array<{ id: string; barrier: { kind: string; state: string; collider?: THREE.Box3 } }>;
};
type GuardZombie = Zombie & {
  guardPoseState?: string;
  guardExposed?: boolean;
  guardHatPopped?: boolean;
  guardRadioBroken?: boolean;
};

const cfg = bossTypes.guard;
function fixture(t: TestContext) {
  const game = headlessGame(); const { g } = game;
  g.health.invulnerable = true; g.rounds.jumpTo(9);
  const updateRounds = g.rounds.update.bind(g.rounds); g.rounds.update = () => {};
  g.map.areaUnlocks?.openAll(); game.tick(120);
  t.after(() => { g.resetRun(); (g.map as GuardMap).dispose(); });
  return { ...game, updateRounds };
}
function summon(g: GameInstance): GuardZombie {
  const z = g.bosses.summon('guard'); assert.ok(z);
  z.position.set(0,0,9); z.prevPosition.copy(z.position); z.speed = 0;
  z.setState('chasing'); z.chargeCooldown = Infinity;
  return z as GuardZombie;
}
function lock(z: Zombie, tick: (n?: number) => void) { z.health = z.maxHealth * cfg.lockdown.thresholds[0]; tick(); tick(Math.ceil(cfg.lockdown.alarmSeconds / dt)); }
const ownership = (g: GameInstance) => Object.entries(g.map.zones).map(([id,z]) => [id,z.open]);

test('lockdown finds every area, closes only surrounding shutters, spends backup quota, and preserves ownership', t => {
  const { g, tick } = fixture(t);
  const before = ownership(g);
  for (const zone of Object.keys(g.map.zones)) {
    const marker = g.map.spawnPoints.find(p => p.zone === zone);
    assert.ok(marker, zone);
    g.player.teleport({ position: marker.position, yaw: 0 }); tick();
    assert.equal(g.map.areaAt?.(g.player.position), zone);
    const map = g.map as GuardMap;
    const doors = map.barriersAround(zone);
    assert.ok(doors.every(d => d.barrier.kind === 'shutter' && d.id !== 'escalatorRepair'));
    const z = summon(g); const remaining = g.rounds.remainingToSpawn;
    lock(z, tick);
    for (const d of doors) assert.ok(['closing','closed'].includes(d.barrier.state), `${zone}/${d.id}`);
    assert.equal(g.rounds.remainingToSpawn, remaining - cfg.lockdown.backup);
    assert.deepEqual(ownership(g), before);
    z.takeHit({ damage: z.health, part: 'head' });
    for (const d of doors) assert.ok(['opening','open'].includes(d.barrier.state));
    assert.deepEqual(ownership(g), before);
    g.bosses.reset(); g.zombies.clear(); tick(120);
  }
});

test('a shutter waits for the player or a zombie underneath it; the third headshot breaks the radio', t => {
  const { g, tick } = fixture(t);
  const door = g.map.doors.find(d => d.id === 'startShutter');
  assert.ok(door?.barrier?.collider);
  const box = door.barrier.collider;
  g.player.teleport({ position: new THREE.Vector3((box.min.x+box.max.x)/2,0,(box.min.z+box.max.z)/2), yaw: 0 }); tick();
  const z = summon(g); lock(z, tick);
  assert.equal(door.barrier.state, 'open');
  const occupant = g.zombies.spawn('shopper', g.player.position);
  assert.ok(occupant);
  occupant.position.copy(g.player.position); occupant.setState('chasing'); occupant.speed = 0;
  occupant.applyHold(z, 20);
  g.player.teleport({ position: new THREE.Vector3(0,0,12), yaw: 0 }); tick();
  assert.equal(door.barrier.state, 'open');
  occupant.position.set(3,0,10); tick(); assert.equal(door.barrier.state, 'closing');
  const hit = () => g.events.emit('hit', { target: z, killed: false, headshot: true, melee: false });
  hit(); hit(); assert.equal(door.barrier.state, 'closing');
  hit(); assert.equal(door.barrier.state, 'opening');
  z.health = z.maxHealth * cfg.lockdown.thresholds[1]; tick(240);
  assert.equal(door.barrier.state, 'open', 'a broken radio cannot make a second call');
});

test('boss death, player death, discard, vanished boss and Play again release a lockdown before map reset', t => {
  for (const exit of ['boss','player','discard','vanish','reset']) {
    const { g, tick } = fixture(t);
    const before = ownership(g); const z = summon(g); lock(z,tick);
    if (exit === 'boss') z.takeHit({ damage: z.health, part: 'head' });
    if (exit === 'player') { g.health.invulnerable = false; g.health.takeDamage(g.stats.maxHealth); }
    if (exit === 'discard') g.rounds.jumpTo(10);
    if (exit === 'vanish') { g.zombies.clearBosses(); tick(); }
    if (exit === 'reset') g.resetRun();
    if (exit !== 'reset') {
      assert.deepEqual(ownership(g),before);
      assert.ok((g.map as GuardMap).barriersAround('startRoom').every(d => ['opening','open'].includes(d.barrier.state)), exit);
    } else {
      assert.deepEqual(Object.keys(g.map.zones).filter(id => g.map.zones[id].open), ['startRoom']);
      tick(180);
      assert.ok(g.map.doors.every(d => !d.isOpen));
      assert.equal(g.map.doors.find(d => d.id === 'startShutter')?.barrier?.state, 'closed');
      assert.ok(g.resetSteps.indexOf('bosses') < g.resetSteps.indexOf('map'));
    }
  }
});

test('lockdown expires and quota backup cannot add enemies or prevent a round ending', t => {
  const { g, tick, updateRounds } = fixture(t);
  const update = g.rounds.spawnBackup.bind(g.rounds);
  const z = summon(g); lock(z,tick);
  tick(Math.ceil(cfg.lockdown.seconds / dt) + 1);
  assert.ok((g.map as GuardMap).barriersAround('startRoom').every(d => ['opening','open'].includes(d.barrier.state)));
  while (g.rounds.remainingToSpawn > 0) {
    g.zombies.clear(); assert.ok(update('mallWalker'));
  }
  assert.equal(g.rounds.remainingToSpawn,0); assert.equal(update('mallWalker'),null);
  assert.equal(zombieCountForRound(9) - cfg.lockdown.backup > 0,true);
  g.zombies.clear(); g.rounds.update = updateRounds; tick();
  assert.equal(g.rounds.round,10);
});

test('taser telegraph locks a dodgeable lunge; a hit damages and briefly slows without input loss; a miss is vulnerable', t => {
  const { g, tick, press } = fixture(t); const z = summon(g);
  z.position.set(0,0,10); z.yaw = Math.PI;
  z.setState('chargeTelegraph');
  tick(Math.floor(cfg.charge.telegraphSeconds / dt) - 1); assert.equal(z.state,'chargeTelegraph');
  tick(2); assert.equal(z.state,'charging');
  g.health.invulnerable = false; const health = g.stats.health;
  for (let i=0;i<60 && z.state === 'charging';i++) tick();
  assert.equal(g.stats.health,health-cfg.charge.damage); assert.equal(g.stats.surfaceSpeed,cfg.taserSlow.speed);
  const at = g.player.position.clone(); press('KeyD',10);
  assert.ok(g.player.position.distanceTo(at)>0, 'the player can still move during the taser slow');
  tick(Math.ceil(cfg.taserSlow.seconds / dt)+1); assert.equal(g.stats.surfaceSpeed,1);
  z.position.set(0,0,9); z.chargeDir = {x:1,z:0}; z.chargeLeft = 0; z.setState('charging'); tick();
  assert.equal(z.state,'crashed'); const hp=z.health;
  z.takeHit({damage:10,part:'body'}); assert.equal(hp-z.health,10*cfg.charge.crashDamageTakenMultiplier);
});

test('Master Key buys any destination for zero and converts immediately when all areas are owned', t => {
  const { g, tick, standAt, press } = fixture(t);
  let points = g.wallet.points;
  g.pricing.setVoucher(bossVouchers.masterKey);
  assert.equal(g.pricing.voucher,null); assert.equal(g.wallet.points,points+bossVouchers.masterKey.pointsInstead);
  g.resetRun(); g.rounds.update=()=>{}; tick();
  g.pricing.setVoucher(bossVouchers.masterKey); points=g.wallet.points;
  standAt(0,8,0); press('KeyF',30);
  assert.equal(g.map.zones.hallway.open,true); assert.equal(g.wallet.points,points); assert.equal(g.pricing.voucher,null);
});

test('in a sealed arena with no open barriers, Officer Kettle skips lockdown PA announcements', t => {
  const { g, tick } = fixture(t);
  const phases: string[] = [];
  g.events.on('bossPhase', (e) => phases.push(e.phase));
  const map = g.map as GuardMap;
  const orig = map.barriersAround;
  map.barriersAround = () => [];
  try {
    const z = summon(g);
    lock(z, tick);
    assert.ok(!phases.includes('alarm'), 'no alarm PA when zero open barriers exist');
    assert.ok(!phases.includes('lockdown'), 'no lockdown PA when zero open barriers exist');
    z.takeHit({ damage: z.health, part: 'head' });
    assert.ok(!phases.includes('released'), 'no released PA when lockdown was never announced');
  } finally {
    map.barriersAround = orig;
  }
});

test('Signed Approval voucher converts to points in a sealed arena without Customer Service', t => {
  const { g } = fixture(t);
  g.setArena('startRoom');
  const before = g.wallet.points;
  g.pricing.setVoucher(bossVouchers.signedApproval);
  assert.equal(g.pricing.voucher, null);
  assert.equal(g.wallet.points, before + bossVouchers.signedApproval.pointsInstead);
  g.setArena(null);
});

test('Overcharged Taser capacitor interrupt cancels the shot, deals burst chunk, stuns Kettle, and keeps boss bar text empty', t => {
  const { g, tick } = fixture(t);
  g.player.teleport({ position: new THREE.Vector3(0, 0, 10), yaw: 0 });
  tick();
  const z = summon(g);
  z.speed = 0.01; // keep Kettle at 9 m (inside taserShot 5.5-16.5 m range) while initialCooldown ticks down
  z.position.set(0, 0, 1);
  z.prevPosition.copy(z.position);
  z.chargeCooldown = Infinity;
  // Advance until taserWindup starts and exposes the capacitor weakpoint hitbox.
  let capHb = null;
  for (let i = 0; i < 400; i++) {
    z.position.set(0, 0, 1);
    tick();
    capHb = z.hitboxes.find((h) => h.part === 'weakpoint' && (h as { kind?: string }).kind === 'capacitor');
    if (capHb) break;
  }
  assert.ok(capHb, 'charging taser exposes capacitor weakpoint hitbox');
  assert.equal(z.bossBarState?.notice, '', 'no instructional hint text above Kettle boss bar');
  const hitPoint = capHb.box.getCenter(new THREE.Vector3());
  const hpBefore = z.health;
  const breakDmg = Math.ceil(z.maxHealth * cfg.taserShot.interrupt.healthFraction) + 5;
  const res = z.takeHit({ damage: breakDmg, part: 'weakpoint', source: 'gun', point: hitPoint });
  assert.equal(res.feedback, 'weakpoint');
  const expectedMinDrop = breakDmg + z.maxHealth * cfg.taserShot.interrupt.chunkFraction;
  assert.ok(hpBefore - z.health >= expectedMinDrop - 1, 'short-circuit deals instant chunk damage');
  assert.equal(z.guardPoseState, 'shortCircuit');
  assert.equal(z.guardExposed, true);
  assert.equal(z.bossBarState?.tone, 'exposed');
  // Exposed stun amplifies subsequent body hits.
  const hpStun = z.health;
  const follow = z.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(follow.feedback, 'exposed');
  assert.ok(Math.abs((hpStun - z.health) - 100 * cfg.taserShot.interrupt.damageMultiplier) < 1e-5);
});

test('Diegetic lockdown sabotage: shooting shoulder radio breaks lockdown & staggers, and headshots pop his cap/aviators', t => {
  const { g, tick } = fixture(t);
  const z = summon(g);
  // Pop headgear after configured headshots.
  assert.ok(!z.guardHatPopped);
  for (let i = 0; i < cfg.hatPop.headshots; i++) {
    g.events.emit('hit', { target: z, killed: false, headshot: true, melee: false });
  }
  assert.equal(z.guardHatPopped, true, 'headshots knock Kettle cap and aviators flying');

  // Trigger lockdown: body spray is softened (guarded) while radio weakpoint breaks lockdown & staggers.
  lock(z, tick);
  const hpGuardBefore = z.health;
  const guardHit = z.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(guardHit.feedback, 'guarded');
  assert.ok(Math.abs((hpGuardBefore - z.health) - 100 * cfg.lockdown.bodyDamageMultiplier) < 1e-5);
  const radHb = z.hitboxes.find((h) => h.part === 'weakpoint' && (h as { kind?: string }).kind === 'radio');
  assert.ok(radHb, 'lockdown exposes shoulder radio weakpoint hitbox');
  const door = g.map.doors.find(d => d.id === 'startShutter');
  assert.ok(door?.barrier);
  assert.ok(['closing', 'closed'].includes(door.barrier.state ?? ''));
  const hpBefore = z.health;
  const radPoint = radHb.box.getCenter(new THREE.Vector3());
  z.takeHit({ damage: Math.ceil(z.maxHealth * 0.05), part: 'weakpoint', source: 'gun', point: radPoint });
  assert.equal(z.guardRadioBroken, true);
  assert.equal(z.guardPoseState, 'sabotageStun');
  assert.ok(['opening', 'open'].includes(door.barrier.state ?? ''), 'radio sabotage immediately lifts lockdown');
  assert.ok(hpBefore - z.health >= z.maxHealth * cfg.lockdown.sabotageChunkFraction, 'radio sabotage deals burst chunk');
});
