import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, dt } from './helpers/headlessGame.ts';
import type { GameMap } from '../src/game/createGame.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import type { PlayerHitEvent } from '../src/game/events.ts';
import { bossTypes, bossVouchers } from '../src/config/bosses.ts';
import { tierOf, withTier } from '../src/weapons/upgrades.ts';
import { dressManager, poseManager } from '../src/zombies/bosses/managerModel.ts';
import { createWhiteboardTexture, createMemoTexture, createEmployeeBadgeTexture } from '../src/zombies/bosses/managerArt.ts';

type ManagerBoss = Zombie & {
  managerTetherCount?: number;
  managerPoseState?: string;
  phaseShiftTimer?: number;
  controlled?: boolean;
  bossBarState: { notice: string; tone: string };
  hitboxes: Array<{ part: string; kind?: string; box: THREE.Box3 }>;
  hold?: { source: Zombie } | null;
};
type ManagerMap = GameMap & {
  dispose: () => void;
  areaUnlocks: { unlock: (id: string) => void };
  features: Array<{ kind: string; position: THREE.Vector3 }>;
};

const cfg = bossTypes.manager;
function fixture(t: TestContext) {
  const game = headlessGame();
  const { g } = game;
  g.rounds.jumpTo(13); g.rounds.update = () => {}; g.health.invulnerable = true;
  game.tick(); // build the navigation field before asking for a safe spawn
  const boss = g.bosses.summon('manager')! as ManagerBoss;
  boss.position.set(0, 0, 8); boss.setState('chasing'); boss.speed = 0;
  const staff = g.zombies.spawn('shopper', new THREE.Vector3(-2, 0, 8))! as ManagerBoss;
  staff.setState('chasing'); staff.speed = 0;
  const phases: string[] = [];
  g.events.on('bossPhase', e => phases.push(e.phase));
  t.after(() => { g.resetRun(); (g.map as ManagerMap).dispose(); });
  return { ...game, boss, staff, phases };
}
const meeting = (boss: ManagerBoss, tick: (n?: number) => void) => { boss.health = boss.maxHealth * cfg.meeting.thresholds[0]; tick(); };

test('Staff Meeting cancels at exactly 15% max health after vulnerability and releases holds', t => {
  const { g, boss, staff, phases, tick } = fixture(t);
  meeting(boss, tick);
  assert.equal(staff.hold!.source, boss); assert.equal(boss.damageTakenMultiplier, cfg.meeting.damageTaken);
  const at = boss.position.clone(); tick(2); assert.ok(at.equals(boss.position));
  boss.takeHit({ damage: boss.maxHealth * cfg.meeting.cancelFraction / cfg.meeting.damageTaken, part: 'body' });
  tick();
  assert.ok(phases.includes('cancelled')); assert.equal(staff.hold, null);
  assert.equal(boss.damageTakenMultiplier, 1);
  assert.equal(g.zombies.zombies.some(z => !z.type.boss && z.buffs.size), false);
  tick(Math.ceil(cfg.meeting.stunSeconds / dt) + 1); assert.equal(boss.controlled, false);
});

test('uninterrupted meeting buffs every ordinary survivor, then expires', t => {
  const { g, boss, staff, phases, tick } = fixture(t);
  const far = g.zombies.spawn('shopper', new THREE.Vector3(3, 0, 15))! as ManagerBoss; far.setState('chasing'); far.speed = 0;
  meeting(boss, tick); tick(Math.ceil(cfg.meeting.seconds / dt) + 1);
  assert.ok(phases.includes('failed'));
  for (const z of [staff, far]) {
    assert.equal(z.hold, null); assert.equal(z.speedMultiplier, cfg.meeting.speed); assert.equal(z.damageMultiplier, cfg.meeting.damage);
  }
  assert.equal(boss.damageMultiplier, 1);
  tick(Math.ceil(cfg.report.interval / dt) + 1);
  assert.equal(staff.damageMultiplier, cfg.meeting.damage, 'a Direct Report cannot replace the longer meeting damage buff');
  // Stop further reports; this checks the existing buff's own timer.
  boss.takeHit({ damage: boss.health, part: 'head' });
  tick(Math.ceil(cfg.meeting.buffSeconds / dt) + 1);
  assert.equal(staff.speedMultiplier, 1); assert.equal(staff.damageMultiplier, 1);
});

test('Direct Report respects its target cap and line of sight', t => {
  const { g, boss, staff, phases, tick } = fixture(t);
  const targets: Zombie[] = [staff];
  for (let i = 0; i < cfg.report.maxTargets + 2; i++) {
    const z = g.zombies.spawn('shopper', new THREE.Vector3(-3 + i * 0.7, 0, 9))!; z.speed = 0; z.setState('chasing'); targets.push(z);
  }
  const hidden = g.zombies.spawn('shopper', new THREE.Vector3(-8, 0, 9))!; hidden.setState('chasing'); hidden.speed = 0;
  tick(Math.ceil(cfg.report.interval / dt) + 1);
  assert.ok(phases.includes('report'));
  assert.equal(targets.filter(z => z.speedMultiplier === cfg.report.speed).length, cfg.report.maxTargets);
  assert.equal(hidden.speedMultiplier, 1);
});

test('boss death, player death, discard and Play again release meeting holds and whiteboard', t => {
  for (const exit of ['boss', 'player', 'discard', 'reset', 'vanish']) {
    const { g, boss, staff, tick } = fixture(t);
    meeting(boss, tick);
    if (exit === 'boss') boss.takeHit({ damage: boss.health, part: 'body' });
    if (exit === 'player') { g.health.invulnerable = false; g.health.takeDamage(g.stats.maxHealth); }
    if (exit === 'discard') g.rounds.jumpTo(14);
    if (exit === 'reset') g.resetRun();
    if (exit === 'vanish') { g.zombies.clearBosses(); tick(); }
    assert.equal(staff.hold, null, exit);
    assert.equal(boss.damageTakenMultiplier, 1, exit);
  }
});

test('Signed Approval drops, collects, survives Employee Discount, buys a booth tier, and converts at Premium', t => {
  const { g, boss, tick, standAt, press } = fixture(t);
  boss.position.set(0, 0, 10);
  boss.takeHit({ damage: boss.health, part: 'body' }); tick();
  assert.equal(g.powerUps.pickup!.id, 'signedApproval');
  g.player.teleport({ position: g.powerUps.pickup!.position, yaw: 0 }); tick();
  assert.equal(g.pricing.voucher, bossVouchers.signedApproval);
  g.pricing.setDiscount('tier', 0.5); g.pricing.setCoupon({ fraction: 0.5, maxSaving: 2000 });
  g.pricing.clearCoupon(); g.pricing.setDiscount('tier', 0);
  assert.equal(g.pricing.voucher, bossVouchers.signedApproval);
  const map = g.map as ManagerMap;
  map.areaUnlocks.unlock('hallway'); tick(120);
  const desk = map.features.find(f => f.kind === 'upgradeDesk')!;
  const points = g.wallet.points;
  standAt(desk.position.x, desk.position.z - 1.4, 180); press('KeyF', 30);
  assert.equal(tierOf(g.gun.modsFor(g.gun.def.id)!), 'deluxe');
  assert.equal(g.wallet.points, points); assert.equal(g.pricing.voucher, null);
  g.pricing.setVoucher(bossVouchers.signedApproval);
  g.gun.setMods(g.gun.def.id, withTier((g.gun.def as typeof g.gun.def & { base: typeof g.gun.def }).base, g.gun.modsFor(g.gun.def.id)!, 'premium'));
  tick();
  assert.equal(g.pricing.voucher, null); assert.equal(g.wallet.points, points + bossVouchers.signedApproval.pointsInstead);
});

test('Whiteboard cover blocks frontal shots, flanking bypasses it, and breaking 3 KPI hinges cancels meeting & demoralizes attendees', t => {
  const { boss, staff, phases, tick } = fixture(t);
  meeting(boss, tick);
  const hingeBoxes = () => boss.hitboxes.filter((hb: { part: string; kind?: string; box: THREE.Box3 }) => hb.part === 'weakpoint' && hb.kind === 'kpiHinge');
  assert.equal(hingeBoxes().length, 3, 'all 3 KPI hinge weakpoints are active during meeting');
  assert.equal(boss.bossBarState.notice, '');
  assert.equal(boss.bossBarState.tone, 'warn');

  // Frontal body shot hits whiteboard cover (guarded, reduced damage)
  const fx = -Math.sin(boss.yaw);
  const fz = -Math.cos(boss.yaw);
  const hpBeforeFront = boss.health;
  const frontHit = boss.takeHit({ damage: 100, part: 'body', direction: new THREE.Vector3(-fx, 0, -fz) });
  assert.equal(frontHit.feedback, 'guarded');
  const frontDmg = hpBeforeFront - boss.health;
  assert.ok(frontDmg < 100 * cfg.meeting.damageTaken * 0.6, `frontal shot should be reduced by whiteboard cover (got ${frontDmg})`);

  // Flanking body shot from behind bypasses whiteboard cover
  const hpBeforeFlank = boss.health;
  const flankHit = boss.takeHit({ damage: 100, part: 'body', direction: new THREE.Vector3(fx, 0, fz) });
  assert.notEqual(flankHit.feedback, 'guarded');
  const flankDmg = hpBeforeFlank - boss.health;
  assert.ok(flankDmg > frontDmg * 1.8, `flank shot (${flankDmg}) should deal full unguarded meeting damage vs frontal (${frontDmg})`);

  // Destroy all 3 KPI hinges via weakpoint hits
  const hingeKillDmg = boss.maxHealth * 0.05;
  const hpBeforeBreak = boss.health;
  for (let i = 0; i < 3; i++) {
    const active = hingeBoxes();
    assert.equal(active.length, 3 - i);
    const center = active[0].box.getCenter(new THREE.Vector3());
    const res = boss.takeHit({ damage: hingeKillDmg, part: 'weakpoint', point: center });
    assert.equal(res.feedback, 'weakpoint');
  }
  assert.ok(phases.includes('cancelled'), 'breaking all 3 hinges immediately cancels the meeting');
  assert.equal(hingeBoxes().length, 0, 'hinge hitboxes are removed on shatter');
  assert.equal(staff.hold, null, 'attendee hold released');
  assert.ok(staff.slowTimer > 0, 'nearby attendee is demoralized (slowed)');
  assert.ok(staff.staggerTimer > 0, 'nearby attendee is staggered when board shatters');
  assert.equal(boss.bossBarState.tone, 'exposed');
  assert.equal(boss.bossBarState.notice, '');
  // Verify shatter HP chunk was dealt on top of hinge damage
  assert.ok(hpBeforeBreak - boss.health >= boss.maxHealth * 0.12, 'shattering whiteboard deals clean HP burst');
  // Exposed stun bonus applies to follow-up hits
  const stunHit = boss.takeHit({ damage: 100, part: 'body' });
  assert.equal(stunHit.feedback, 'exposed');
});

test('Employee of the Quarter tethers grant delegated-liability armor and killing marked interns shocks Dennis', t => {
  const { g, boss, staff, tick } = fixture(t);
  const intern2 = g.zombies.spawn('shopper', new THREE.Vector3(-1.5, 0, 9))!;
  intern2.setState('chasing'); intern2.speed = 0;

  // Advance to Direct Report so interns get tethered
  tick(Math.ceil(cfg.report.interval / dt) + 1);
  assert.equal(boss.managerTetherCount, 2, 'two nearby employees are tethered');

  // Delegated-liability armor softens body shots to 0.60x ('guarded')
  const hp1 = boss.health;
  const guardedHit = boss.takeHit({ damage: 100, part: 'body' });
  assert.equal(guardedHit.feedback, 'guarded');
  assert.ok(Math.abs((hp1 - boss.health) - 60) < 0.01, 'body shot reduced to 0.60x while tethered employee lives');

  // Headshots bypass tether body armor
  const hpHead = boss.health;
  const headHit = boss.takeHit({ damage: 100, part: 'head' });
  assert.equal(headHit.feedback, 'normal');
  assert.ok(Math.abs((hpHead - boss.health) - 100) < 0.01, 'headshot bypasses tether armor');

  // Phase shift timer skips tether armor
  boss.phaseShiftTimer = 1.0;
  const hpShift = boss.health;
  boss.takeHit({ damage: 100, part: 'body' });
  assert.ok(Math.abs((hpShift - boss.health) - 20) < 0.01, 'phaseShiftTimer applies its own 0.2x without double-stacking tether armor');
  boss.phaseShiftTimer = 0;

  // Killing first tethered intern deals morale-shock HP chunk while armor remains for the second
  const hpBeforeKill1 = boss.health;
  staff.takeHit({ damage: staff.health, part: 'head' });
  tick();
  assert.equal(boss.managerTetherCount, 1);
  assert.ok(hpBeforeKill1 - boss.health >= boss.maxHealth * 0.055, 'killing a tethered employee shocks Dennis for an HP chunk');
  assert.equal(boss.takeHit({ damage: 10, part: 'body' }).feedback, 'guarded', 'armor stays active while 1 intern lives');

  // Killing last tethered intern deals another morale-shock chunk and strips armor
  const hpBeforeKill2 = boss.health;
  intern2.takeHit({ damage: intern2.health, part: 'head' });
  tick();
  assert.equal(boss.managerTetherCount, 0);
  assert.ok(hpBeforeKill2 - boss.health >= boss.maxHealth * 0.055, 'killing last tethered employee shocks Dennis');
  const hpUnarmored = boss.health;
  const unarmoredHit = boss.takeHit({ damage: 100, part: 'body' });
  assert.equal(unarmoredHit.feedback, 'normal');
  assert.ok(Math.abs((hpUnarmored - boss.health) - 100) < 0.01, 'body armor is stripped once all tethered employees die');
});

test('Spinning Memo Volley telegraphs a fan toss and damages a stationary player', t => {
  const { g, boss, tick } = fixture(t);
  // Player starts at (0, 0, 12) and boss at (0, 0, 8): 4.5 m clear line of sight inside startRoom.
  g.player.teleport({ position: new THREE.Vector3(0, 0, 12.5), yaw: Math.PI });
  boss.position.set(0, 0, 8);
  boss.speed = 0.05;
  g.health.invulnerable = false;

  const memoHits: PlayerHitEvent[] = [];
  g.events.on('playerHit', e => { if (e.source === 'memoVolley') memoHits.push(e); });

  let sawWindup = false;
  for (let i = 0; i < Math.ceil(6.0 / dt); i++) {
    tick();
    if (boss.managerPoseState === 'memoWindup') sawWindup = true;
    if (memoHits.length > 0) break;
  }
  assert.ok(sawWindup, 'Dennis enters telegraphed memoWindup before tossing memos');
  assert.ok(memoHits.length > 0, 'spinning memo volley connects with a stationary player');
  assert.equal(memoHits[0].damage, 18);
});

test('managerModel dressManager/poseManager and managerArt are headless-safe', () => {
  const savedDoc = globalThis.document;
  try {
    delete (globalThis as Partial<typeof globalThis>).document;
    assert.equal(createWhiteboardTexture(), null);
    assert.equal(createMemoTexture(), null);
    assert.equal(createEmployeeBadgeTexture(), null);
  } finally {
    if (savedDoc !== undefined) globalThis.document = savedDoc;
  }

  const upper = new THREE.Group();
  const neck = new THREE.Group();
  const arms = [
    { shoulder: new THREE.Group(), elbow: new THREE.Group() },
    { shoulder: new THREE.Group(), elbow: new THREE.Group() },
  ];
  const materials: THREE.Material[] = [];
  const rig = dressManager(cfg, { upper, neck, arms, materials })!;
  assert.ok(materials.length > 0);
  assert.ok(rig.headsetGroup && rig.clipboardGroup && rig.memoFan);
  for (const state of ['chasing', 'meeting', 'memoWindup', 'stunned', 'moraleShock']) {
    poseManager({ state: 'chasing', managerPoseState: state, managerTetherCount: 2 } as Parameters<typeof poseManager>[0], rig, { upper, neck, arms }, 1.2, 2.5);
  }
  for (const m of materials) m.dispose();
});
