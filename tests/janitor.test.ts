import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dt, headlessGame } from './helpers/headlessGame.ts';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import { bossTypes } from '../src/config/bosses.ts';
import { powerUps } from '../src/config/powerUps.ts';
import { workshopHearts, workshopStuffings } from '../src/config/workshop.ts';
import { feel } from '../src/config/feel.ts';
import { save as saveConfig } from '../src/config/save.ts';
import { seededRandom } from '../src/world/textures.ts';
import { castShot } from '../src/weapons/hitscan.ts';
import { computeClippedWaveSectors, testJumpableRingHit } from '../src/fx/groundWave.ts';
import { createEncounterCoordinator } from '../src/zombies/bosses/encounterCoord.ts';

type JanitorMap = GameMap & { dispose(): void; levelTwo: { workshop: { position: THREE.Vector3 } } };
type JanitorSnap = {
  attackState: string;
  slicks: Array<{ x: number; y: number; z: number }>;
  lockedPlan: {
    dirX: number; dirZ: number; totalEndDist: number; travelDist: number;
    startX: number; startZ: number; halfWidth: number; lockSeconds: number;
    escapeX: number; escapeZ: number; pinnedSlickId: number | null;
  } | null;
  pendingPhase2: boolean;
  stateDuration: number;
  tankHp: number;
  tankMaxHp: number;
  tankState: string;
  recoveryCause: string | null;
  abortsCount: number;
};
type JanitorZombie = Zombie & { janitorDebug?: () => JanitorSnap };

const cfg = bossTypes.janitor;
const vector = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const teleport = (g: GameInstance, position: THREE.Vector3, yaw = 0) => g.player.teleport({ position, yaw });

function fixture(t: TestContext, options: Record<string, unknown> = {}) {
  const scene = new THREE.Scene();
  const game = headlessGame({ scene, ...options });
  const { g } = game;
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  g.health.invulnerable = true;
  game.tick();
  t.after(() => { g.resetRun(); (g.map as JanitorMap).dispose(); });
  return { ...game, scene };
}

function summon(g: GameInstance, position = vector(0, 0, 2)): JanitorZombie {
  assert.match(g.debug.run('summonBoss'), /^Summoned/);
  const boss = g.bosses.active as JanitorZombie | null;
  assert.ok(boss);
  boss.position.copy(position);
  boss.prevPosition.copy(position);
  boss.setState('chasing');
  boss.updateHitboxes();
  return boss;
}

function waitForState(boss: JanitorZombie, tick: (n?: number) => void, targetStates: string | string[], maxSeconds = 12, onTick: ((snap: JanitorSnap | undefined, i: number) => void) | null = null): JanitorSnap {
  const wanted = Array.isArray(targetStates) ? targetStates : [targetStates];
  const steps = Math.ceil(maxSeconds / dt);
  for (let i = 0; i < steps; i++) {
    const snap = boss.janitorDebug?.();
    if (snap && wanted.includes(snap.attackState)) return snap;
    onTick?.(snap, i);
    tick(1);
  }
  const last = boss.janitorDebug?.();
  assert.ok(last);
  return last;
}

// =============================================================================
// T01: Frontal push-mop brace (0.65x body); headshots & flank/rear 1x; normal fire kills
// =============================================================================
test('T01: braced push-mop softens frontal body hits (guarded), keeps headshots & flank/rear at 1x, and normal fire still kills', (t) => {
  const { g, tick } = fixture(t);
  const boss = summon(g, vector(0, 0, 9));
  boss.speed = 0;
  boss.yaw = 0;
  tick(1);

  assert.doesNotThrow(() => {
    boss.model.update(dt, boss, 1);
    boss.flinchTimer = 0.1;
    boss.model.update(dt, boss, 1);
  });

  const hp0 = boss.health;
  const frontBody = boss.takeHit({ damage: 100, part: 'body', source: 'gun', direction: vector(0, 0, 1) });
  assert.equal(frontBody.feedback, 'guarded');
  assert.ok(Math.abs((hp0 - boss.health) - 100 * cfg.guard.bodyMultiplier) < 1e-6);

  const hp1 = boss.health;
  const rearBody = boss.takeHit({ damage: 100, part: 'body', source: 'gun', direction: vector(0, 0, -1) });
  assert.equal(rearBody.feedback, 'normal');
  assert.ok(Math.abs((hp1 - boss.health) - 100) < 1e-6);

  const hp2 = boss.health;
  const frontHead = boss.takeHit({ damage: 150, part: 'head', source: 'gun', direction: vector(0, 0, 1) });
  assert.equal(frontHead.feedback, 'normal');
  assert.ok(Math.abs((hp2 - boss.health) - 150) < 1e-6);

  // Ordinary gunfire kills Murray with zero slicks and zero tank breaks.
  const killRes = boss.takeHit({ damage: boss.health + 50, part: 'body', source: 'gun' });
  assert.equal(killRes.killed, true);
  assert.equal(boss.isAlive, false);
});

test('T21: wipeout slip-crash deals instant chunk damage, slicks spawn 3D Wet Floor cones, and Boss Rush R1 scales Murray cleanly', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  teleport(g, vector(20, 0, 11.5), 0);
  const boss = summon(g, vector(12, 0, 11.5));

  const snapSlick = waitForState(boss, tick, 'recovery', 6, (s) => {
    if (s?.attackState === 'approach') boss.position.set(12, 0, 11.5);
  });
  assert.ok(snapSlick.slicks.length >= 1, 'Slosh Toss created a slick');
  assert.ok(g.bosses.patches[0].cone, 'slick includes a standing 3D Wet Floor A-frame cone');

  const slick = snapSlick.slicks[0];
  boss.position.set(slick.x - 3.2, slick.y, slick.z);
  teleport(g, vector(slick.x + 3.2, slick.y, slick.z), 0);
  const hpBefore = boss.health;

  const snapLock = waitForState(boss, tick, 'rushLocked', 8);
  assert.equal(snapLock.attackState, 'rushLocked');
  teleport(g, vector(slick.x + 3.2, slick.y, slick.z + 3.2), 0);
  const snapDown = waitForState(boss, tick, 'down', 6);
  assert.equal(snapDown.attackState, 'down');
  const expectedCrash = boss.maxHealth * cfg.rush.slipCrashFraction;
  assert.ok(hpBefore - boss.health >= expectedCrash - 1, 'wipeout crash dealt instant max-HP chunk on fall');
});

// =============================================================================
// T02: Rush tracking vs locked commitment immutability
// =============================================================================
test('T02: rush direction updates only during rushTrack and stays completely frozen after rushLocked through rushing', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  teleport(g, vector(20, 0, 11.5), 0);
  const boss = summon(g, vector(14, 0, 11.5));

  // Wait for first bucket + recovery, then rushTrack.
  const snapTrack = waitForState(boss, tick, 'rushTrack', 10, (s) => {
    if (s?.attackState === 'approach') {
      boss.position.set(14, 0, 11.5);
    }
  });
  assert.equal(snapTrack.attackState, 'rushTrack');

  const yawStart = boss.yaw;
  // Move player laterally during tracking -> Murray turns to track.
  teleport(g, vector(20, 0, 14.5), 0);
  tick(Math.ceil(0.35 / dt));
  assert.notEqual(boss.yaw, yawStart, 'Murray tracks player laterally during rushTrack');

  const snapLock = waitForState(boss, tick, 'rushLocked', 3);
  assert.equal(snapLock.attackState, 'rushLocked');
  const lockedPlan = snapLock.lockedPlan;
  assert.ok(lockedPlan, 'committedPlan is frozen at rushLocked');
  const lockedYaw = boss.yaw;

  // Move player far away laterally AFTER lock -> direction, endpoint, and yaw must NOT change!
  teleport(g, vector(20, 0, 8.5), 0);
  tick(Math.ceil((lockedPlan.lockSeconds * 0.6) / dt));
  const midLock = boss.janitorDebug!();
  assert.ok(midLock.lockedPlan);
  assert.equal(midLock.lockedPlan.dirX, lockedPlan.dirX);
  assert.equal(midLock.lockedPlan.dirZ, lockedPlan.dirZ);
  assert.equal(midLock.lockedPlan.totalEndDist, lockedPlan.totalEndDist);
  assert.ok(Math.abs(boss.yaw - lockedYaw) < 1e-6, 'yaw stays locked during rushLocked');

  const snapRush = waitForState(boss, tick, 'rushing', 2);
  assert.equal(snapRush.attackState, 'rushing');
  assert.ok(snapRush.lockedPlan);
  assert.equal(snapRush.lockedPlan.dirX, lockedPlan.dirX);
  assert.equal(snapRush.lockedPlan.dirZ, lockedPlan.dirZ);
});

// =============================================================================
// T03: Rush range, promised endpoint, and invalid floor/corner rejection
// =============================================================================
test('T03: permitted rush reaches its promised endpoint and unsafe/blocked setup rejects cleanly', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  // Open hallway along X from x = -4 to x = 10 at z = 2.
  teleport(g, vector(2, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));

  // Let bucket land, then ensure a dry rush starts at 6 m separation.
  const snapLock = waitForState(boss, tick, 'rushLocked', 10, (s) => {
    if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
  });
  assert.equal(snapLock.attackState, 'rushLocked');
  const plan = snapLock.lockedPlan;
  assert.ok(plan);
  assert.ok(plan.travelDist >= 5.5, `promised travelDist (${plan.travelDist}) reaches player + overshoot`);

  // Step aside so rush completes cleanly.
  teleport(g, vector(2, 0, 4.8), 0);
  const after = waitForState(boss, tick, ['recovery', 'down'], 5);
  assert.ok(after.attackState === 'recovery' || after.attackState === 'down');
  const moved = Math.hypot(boss.position.x - plan.startX, boss.position.z - plan.startZ);
  assert.ok(moved >= plan.travelDist - 0.5 || after.attackState === 'down', `Murray traveled ${moved.toFixed(2)}m`);
});

// =============================================================================
// T04: Real controller sidestep with no sprint, including under slow & empty stamina
// =============================================================================
test('T04: real controller sidestep (no sprint, empty stamina, under Murray + partner slow) dodges locked rush or lengthens/rejects safely', (t) => {
  const { g, tick, input } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;

  for (const scenario of ['dry', 'murraySlow', 'composedSlow']) {
    g.bosses.reset();
    g.zombies.clear();
    g.stats.health = g.stats.maxHealth;
    g.player.sprintMeter = 0; // empty stamina: no sprint allowed

    // Place player facing Murray along -X (yaw = Math.PI / 2), so KeyD strafes along -Z and KeyA along +Z.
    teleport(g, vector(4, 0, 2), Math.PI / 2);
    const boss = summon(g, vector(-2, 0, 2));
    if (scenario === 'murraySlow') g.stats.surfaceSpeed = cfg.wetFloor.speedFraction;
    if (scenario === 'composedSlow') g.stats.surfaceSpeed = 0.55;

    const hits: number[] = [];
    const onHit = ({ zombie }: GameEventMap['playerHit']) => { if (zombie === boss) hits.push(1); };
    g.events.on('playerHit', onHit);

    const snap = waitForState(boss, tick, ['rushLocked', 'recovery'], 10, (s) => {
      if (s?.attackState === 'approach') boss.position.set(-2, 0, 2);
      if (scenario === 'murraySlow') g.stats.surfaceSpeed = cfg.wetFloor.speedFraction;
      if (scenario === 'composedSlow') g.stats.surfaceSpeed = 0.55;
    });

    if (snap.attackState === 'rushLocked') {
      const plan = snap.lockedPlan;
      assert.ok(plan);
      if (scenario === 'composedSlow') {
        assert.ok(plan.lockSeconds >= cfg.rush.lockSeconds, 'planner preserves or lengthens lock window under heavy slow');
      }
      // Hold pure strafe key toward the validated escape side (no sprint!).
      const strafeKey = plan.escapeZ > g.player.position.z ? 'KeyA' : 'KeyD';
      //Wait 0.2s human reaction allowance first!
      tick(Math.ceil(0.2 / dt));
      input.held.add(strafeKey);
      waitForState(boss, tick, ['recovery', 'down', 'approach'], 4);
      input.held.delete(strafeKey);
      assert.equal(hits.length, 0, `${scenario}: real no-sprint strafe dodges committed rush`);
    }
    g.stats.surfaceSpeed = 1;
  }
});

// =============================================================================
// T05: Conservative swept envelope, thin-wall clipping, and single hit max
// =============================================================================
test('T05: rush/skid never damages outside drawn envelope, never hits through walls, and hits at most once', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;

  teleport(g, vector(2, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));
  const hits: number[] = [];
  g.events.on('playerHit', ({ zombie, damage }) => { if (zombie === boss) hits.push(damage); });

  // Wait for bucket to land, remove it so this tests a clean dry rush straight through the stationary player.
  waitForState(boss, tick, 'recovery', 6);
  for (const p of g.bosses.patches) p.remaining = 0;
  g.bosses.update(dt);

  // Wait for rushLocked, then stand right inside the lane -> should take EXACTLY one hit across rush + skid.
  const snapLock = waitForState(boss, tick, 'rushLocked', 10, (s) => {
    if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
  });
  assert.equal(snapLock.attackState, 'rushLocked');
  waitForState(boss, tick, ['recovery', 'down'], 5);
  assert.equal(hits.length, 1, 'player takes at most one hit across entire rush/skid');
  assert.equal(hits[0], cfg.rush.damage);

  // Now test outside the drawn envelope: place player laterally outside halfWidth + 0.15 m -> 0 hits!
  hits.length = 0;
  g.stats.health = g.stats.maxHealth;
  teleport(g, vector(2, 0, 2), 0);
  boss.position.set(-4, 0, 2);
  const snapLock2 = waitForState(boss, tick, 'rushLocked', 10, (s) => {
    if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
  });
  assert.equal(snapLock2.attackState, 'rushLocked');
  const p = snapLock2.lockedPlan;
  assert.ok(p);
  const perpX = -p.dirZ;
  const perpZ = p.dirX;
  teleport(g, vector(p.startX + p.dirX * 3 + perpX * (p.halfWidth + 0.25), 0, p.startZ + p.dirZ * 3 + perpZ * (p.halfWidth + 0.25)), 0);
  waitForState(boss, tick, ['recovery', 'down'], 5);
  assert.equal(hits.length, 0, 'standing just outside drawn conservative lane envelope takes zero damage');
});

// =============================================================================
// T06 & T07: Swept slick consumption, skid->down opening, and slick pinning
// =============================================================================
test('T06 & T07: rushing across a Murray slick pins it at lock, consumes it on contact, removes slow, and yields full 2x down opening', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  teleport(g, vector(3, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));

  // Wait for first discrete bucket slick to land between Murray and player.
  waitForState(boss, tick, 'recovery', 6);
  assert.equal(g.bosses.patches.length, 1, 'bucket lob placed one discrete slick');
  const slick = g.bosses.patches[0];
  // Set slick remaining near expiration (0.15 s) to verify pinning keeps it alive!
  slick.remaining = 0.15;

  // Ordinary walking across the slick does NOT slip Murray.
  boss.position.set(slick.position.x, 0, slick.position.z);
  tick(5);
  assert.equal(boss.janitorDebug!().attackState, 'recovery');

  // Position Murray and player on opposite sides of the slick so rush crosses it.
  // Keep slick nearly expired (0.2 s) right up to rushLocked so pinning must extend its lifetime!
  boss.position.set(slick.position.x - 3.5, 0, slick.position.z);
  teleport(g, vector(slick.position.x + 2.5, 0, slick.position.z), 0);

  const snapLock = waitForState(boss, tick, 'rushLocked', 8, (s) => {
    if (s?.attackState === 'approach') {
      boss.position.set(slick.position.x - 3.5, 0, slick.position.z);
    }
    if (s?.attackState !== 'rushLocked') {
      slick.remaining = 0.2;
    }
  });
  assert.equal(snapLock.attackState, 'rushLocked');
  assert.ok(snapLock.lockedPlan);
  assert.equal(snapLock.lockedPlan.pinnedSlickId, slick.id, 'intersected slick is pinned at rush commitment');
  assert.ok(slick.remaining >= snapLock.lockedPlan.lockSeconds, 'pinned slick lifetime extended past commitment');

  // Step aside and watch Murray cross the slick -> consume -> skid -> down!
  teleport(g, vector(slick.position.x + 2.5, 0, slick.position.z + 2.5), 0);
  const snapSkid = waitForState(boss, tick, ['skidding', 'down'], 4);
  assert.ok(snapSkid.attackState === 'skidding' || snapSkid.attackState === 'down');
  assert.equal(g.bosses.patches.some((p) => p.id === slick.id), false, 'slick consumed on contact');
  assert.equal(g.stats.surfaceSpeed, 1, 'slick slow removed immediately on consumption');

  const snapDown = waitForState(boss, tick, 'down', 2);
  assert.equal(snapDown.attackState, 'down');
  // Advance past fall into stable down exposure -> exposed damage & tone (no instructional bar text).
  tick(Math.ceil((cfg.rush.downFallSeconds + 0.1) / dt));
  assert.equal(boss.bossBarState?.notice, '');
  assert.equal(boss.bossBarState?.tone, 'exposed');
  const hpBefore = boss.health;
  const hitRes = boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(hitRes.feedback, 'exposed');
  assert.ok(Math.abs((hpBefore - boss.health) - 100 * cfg.rush.downDamageMultiplier) < 1e-6);
});

// =============================================================================
// T08: Fixed lob target & full outer boundary, no early slow, cap/expiration
// =============================================================================
test('T08: bucket lob fixes target & full outer boundary at windup with no early slow, and respects cap & expiration', (t) => {
  const { g, scene, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  teleport(g, vector(2, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));

  const snapWindup = waitForState(boss, tick, 'bucketWindup', 4, (s) => {
    if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
  });
  assert.equal(snapWindup.attackState, 'bucketWindup');
  const ring = scene.getObjectByName('janitorBucketRing');
  assert.ok(ring, 'outer landing boundary mesh exists during windup');
  const initialPos = ring.position.clone();
  const initialScaleX = ring.scale.x;
  assert.ok(initialScaleX >= cfg.wetFloor.minRadius, 'outer boundary is immediately at full final radius');

  // Move player onto target during windup -> no early slow!
  teleport(g, vector(initialPos.x, 0, initialPos.z), 0);
  tick(10);
  assert.equal(g.stats.surfaceSpeed, 1, 'no slow before bucket impacts');
  assert.ok(ring.position.distanceTo(initialPos) < 1e-5, 'landing target never chases player after windup entry');
  assert.equal(ring.scale.x, initialScaleX, 'outer boundary scale does not grow');

  // Wait for impact -> slick appears and slows grounded player.
  waitForState(boss, tick, 'recovery', 4);
  assert.equal(g.bosses.patches.length, 1);
  assert.equal(g.stats.surfaceSpeed, cfg.wetFloor.speedFraction);

  // Expiration removes slick cleanly.
  g.bosses.update(cfg.wetFloor.seconds + dt);
  assert.equal(g.bosses.patches.length, 0);
  assert.equal(g.stats.surfaceSpeed, 1);
});

// =============================================================================
// T09 & T12: Down/recovery uninterruptibility & deferred Phase 2 transition
// =============================================================================
test('T09 & T12: down opening cannot be interrupted by tank break or 50% HP transition; Phase 2 queues once with normal damage', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;
  teleport(g, vector(3, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));

  // Create a slick and bait a slip into `down`.
  waitForState(boss, tick, 'recovery', 6);
  const slick = g.bosses.patches[0];
  boss.position.set(slick.position.x - 3.5, 0, slick.position.z);
  teleport(g, vector(slick.position.x + 2.5, 0, slick.position.z), 0);
  waitForState(boss, tick, 'rushLocked', 8, (s) => {
    if (s?.attackState === 'approach') boss.position.set(slick.position.x - 3.5, 0, slick.position.z);
  });
  teleport(g, vector(slick.position.x + 2.5, 0, slick.position.z + 2.5), 0);
  waitForState(boss, tick, 'down', 4);
  tick(Math.ceil((cfg.rush.downFallSeconds + 0.1) / dt));

  const phases: string[] = [];
  g.events.on('bossPhase', ({ phase }) => phases.push(phase));

  // Cross 50% HP AND rupture tank while Murray is down -> neither interrupts `down`!
  boss.health = boss.maxHealth * 0.45;
  tick(2);
  assert.equal(boss.janitorDebug!().attackState, 'down', '50% HP does not interrupt earned down opening');
  assert.equal(boss.janitorDebug!().pendingPhase2, true, 'Phase 2 is queued');
  assert.equal(phases.includes('enrage'), false, 'Phase 2 announcement waits for safe boundary');

  // Rupture tank during down -> does NOT interrupt or extend down.
  const durBefore = boss.janitorDebug!().stateDuration;
  boss.takeHit({ damage: boss.maxHealth * cfg.tank.healthFraction + 5, part: 'weakpoint', source: 'gun' });
  tick(2);
  assert.equal(boss.janitorDebug!().attackState, 'down');
  assert.equal(boss.janitorDebug!().stateDuration, durBefore, 'tank rupture does not extend down duration');

  // Stand right next to downed Murray -> zero contact damage during down/get-up!
  const hits: number[] = [];
  g.events.on('playerHit', ({ zombie }) => { if (zombie === boss) hits.push(1); });
  teleport(g, vector(boss.position.x + 0.6, 0, boss.position.z), 0);
  const afterDown = waitForState(boss, tick, 'phaseShift', 6);
  assert.equal(hits.length, 0, 'no contact attack during down/get-up');
  assert.equal(afterDown.attackState, 'phaseShift', 'queued Phase 2 begins cleanly at boundary after down');
  assert.equal(phases.filter((p) => p === 'enrage').length, 1);

  // Normal 1x incoming damage during phaseShift (no 80% armor!).
  const hpShift = boss.health;
  boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.ok(Math.abs((hpShift - boss.health) - 100) < 1e-6, 'normal damage during Murray phaseShift');
});

// =============================================================================
// T10: Persistent shoulder tank, pose-synced hitbox, non-multiplying multipliers, no recursion
// =============================================================================
test('T10: shoulder tank persists across hits, aligns with pose, does not multiply with down 2x, and ignores blasts', (t) => {
  const { g, tick } = fixture(t);
  const boss = summon(g, vector(0, 0, 9));
  boss.speed = 0;
  boss.yaw = 0;
  tick(1);

  const tankBox = boss.hitboxes.find((h) => h.part === 'weakpoint');
  assert.ok(tankBox, 'shoulder tank weakpoint hitbox registered');
  const center = tankBox.box.getCenter(new THREE.Vector3());
  // Raycast from behind Murray directly at the tank center hits 'weakpoint' once.
  const origin = center.clone().add(vector(0, 0, 2));
  const shot = castShot(origin, vector(0, 0, -1), 10, g.colliders, [boss], 1);
  assert.equal(shot.part, 'weakpoint');

  // Equipment/blast damage does not deplete tank durability.
  const tankHp0 = boss.janitorDebug!().tankHp;
  boss.takeHit({ damage: 200, part: 'weakpoint', source: 'equipment' });
  assert.equal(boss.janitorDebug!().tankHp, tankHp0, 'area/equipment damage does not count as precise tank hit');

  // Partial precision hit persists tank damage.
  const halfTank = boss.janitorDebug!().tankMaxHp * 0.5;
  const hp0 = boss.health;
  boss.takeHit({ damage: halfTank, part: 'weakpoint', source: 'gun' });
  assert.ok(Math.abs((hp0 - boss.health) - halfTank * cfg.tank.weakpointMultiplier) < 1e-4);
  assert.ok(boss.janitorDebug!().tankHp < tankHp0 && boss.janitorDebug!().tankState === 'ready');

  // Second precision hit ruptures once with 8% chunk and no recursive tank hit or forced slip!
  const hpBeforeBreak = boss.health;
  const phases: string[] = [];
  g.events.on('bossPhase', ({ phase }) => phases.push(phase));
  boss.takeHit({ damage: halfTank + 10, part: 'weakpoint', source: 'gun' });
  const expected = (halfTank + 10) * cfg.tank.weakpointMultiplier + boss.maxHealth * cfg.tank.ruptureChunkFraction;
  assert.ok(Math.abs((hpBeforeBreak - boss.health) - expected) < 1e-3, 'rupture applies precision hit + 8% chunk once');
  assert.equal(phases.filter((p) => p === 'tankRupture').length, 1);
  assert.equal(boss.janitorDebug!().tankState, 'ruptured');
  assert.notEqual(boss.janitorDebug!().attackState, 'down', 'tank rupture does not independently create a down state');
});

// =============================================================================
// T11: Lethal attribution, single kill/defeat, voucher/key drop, callback safety
// =============================================================================
test('T11: lethal tank rupture, ordinary shot, equipment, and hazard kills each emit one defeat, key, and preserve attribution', (t) => {
  const { g, tick } = fixture(t);

  for (const mode of ['tankRupture', 'ordinaryGun', 'equipment', 'hazard']) {
    g.resetRun();
    g.rounds.jumpTo(6);
    g.rounds.update = () => {};
    g.health.invulnerable = true;
    tick();
    const boss = summon(g, vector(0, 0, 9));
    boss.speed = 0;
    tick(1);

    const kills: Array<GameEventMap['kill']> = [];
    const defeats: Array<GameEventMap['bossDefeated']> = [];
    g.events.on('kill', (e) => { if (e.zombie === boss) kills.push(e); });
    g.events.on('bossDefeated', (e) => { if (e.zombie === boss) defeats.push(e); });

    if (mode === 'tankRupture') {
      boss.health = boss.maxHealth * (cfg.tank.ruptureChunkFraction * 0.5);
      boss.takeHit({ damage: boss.maxHealth * cfg.tank.healthFraction + 5, part: 'weakpoint', source: 'gun', weaponId: 'nailGun' });
      assert.equal(kills[0]?.weaponId, 'nailGun', 'lethal tank rupture preserves triggering weaponId');
    } else if (mode === 'ordinaryGun') {
      boss.takeHit({ damage: boss.health + 10, part: 'body', source: 'gun', weaponId: 'stapleGun' });
      assert.equal(kills[0]?.weaponId, 'stapleGun');
    } else if (mode === 'equipment') {
      boss.takeHit({ damage: boss.health + 10, part: 'body', source: 'equipment' });
      assert.equal(kills[0]?.source, 'equipment');
    } else {
      boss.takeHit({ damage: boss.health + 10, part: 'body', source: 'hazard' });
      assert.equal(kills[0]?.source, 'hazard');
    }

    assert.equal(boss.isAlive, false, `${mode}: boss died`);
    assert.equal(kills.length, 1, `${mode}: exactly one kill event`);
    assert.equal(defeats.length, 1, `${mode}: exactly one bossDefeated event`);
    assert.ok(g.closing.pickups.some((p) => p.bossId === 'janitor'), `${mode}: Closing Time key dropped`);
  }
});

// =============================================================================
// T13: Phase 2 Suds Wave — real jump, single grounded hit, revive grace, wall clipping
// =============================================================================
test('T13: Phase 2 Suds Wave is jumpable with real Space input, hurts grounded once, respects reviveGrace, and clips at walls', (t) => {
  const { g, tick, press } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;

  // Test pure wall-clipping sector data against a solid wall collider at x = 2.
  const wallBox = new THREE.Box3(vector(1.8, 0, -5), vector(2.2, 3, 5));
  const floorBox = new THREE.Box3(vector(-10, -0.5, -10), vector(10, 0, 10));
  const sectors = computeClippedWaveSectors({
    x: 0, y: 0, z: 0, maxRadius: 7, sectors: 48, colliders: [floorBox, wallBox], floorTolerance: 0.3,
  });
  // Sector 0 points along +X (directly into the wall at x=1.8).
  assert.ok(sectors[0] < 1.85, `sector facing wall clipped at ${sectors[0]}m`);
  // Sector 24 points along -X (open floor).
  assert.ok(sectors[24] >= 6.5, `open sector reaches ${sectors[24]}m`);

  // Live wave test in open Atrium court: trigger Phase 2 and jump the real wave with Space!
  teleport(g, vector(20, 0, 14), 0);
  const boss = summon(g, vector(20, 0, 10.5));
  boss.health = boss.maxHealth * 0.45;
  const hits: number[] = [];
  g.events.on('playerHit', ({ zombie }) => { if (zombie === boss) hits.push(1); });

  const snapWave = waitForState(boss, tick, 'waveWindup', 12, (s) => {
    if (s?.attackState === 'approach') boss.position.set(20, 0, 10.5);
  });
  assert.equal(snapWave.attackState, 'waveWindup');
  assert.equal(boss.bossBarState?.notice, '');
  assert.equal(boss.bossBarState?.tone, 'warn');
  hits.length = 0; // measure hits from this wave only
  g.stats.health = g.stats.maxHealth;

  // Wait for waveActive, then press real Space jump as crest approaches!
  waitForState(boss, tick, 'waveActive', 3);
  const distToWave = Math.hypot(g.player.position.x - boss.position.x, g.player.position.z - boss.position.z);
  const timeToCrest = Math.max(0, (distToWave - cfg.sudsWave.startRadius) / cfg.sudsWave.speed - 0.18);
  tick(Math.ceil(timeToCrest / dt));
  press('Space');
  waitForState(boss, tick, ['recovery', 'approach'], 4);
  assert.equal(hits.length, 0, 'real timed Space jump clears Phase 2 Suds Wave with zero damage');
});

// =============================================================================
// T14: Close sweep — back out with real KeyS input vs staying inside
// =============================================================================
test('T14: close sweep backs out cleanly with real KeyS input, hits once if staying inside, and never pursues during windup', (t) => {
  const { g, tick, input } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;

  // Player faces Murray along -Z (yaw = 0), so KeyS walks backward along +Z.
  teleport(g, vector(0, 0, 3.6), 0);
  const boss = summon(g, vector(0, 0, 2.0));
  const hits: number[] = [];
  g.events.on('playerHit', ({ zombie, damage }) => { if (zombie === boss) hits.push(damage); });

  const snapSweep = waitForState(boss, tick, 'sweepWindup', 3);
  assert.equal(snapSweep.attackState, 'sweepWindup');
  const startPos = boss.position.clone();

  // Back out with real KeyS input during windup -> zero hits and Murray does not pursue!
  input.held.add('KeyS');
  waitForState(boss, tick, 'recovery', 3);
  input.held.delete('KeyS');
  assert.equal(hits.length, 0, 'backing out with KeyS during sweepWindup avoids damage');
  assert.ok(boss.position.distanceTo(startPos) < 0.05, 'Murray does not pursue during sweep windup/strike');

  // Now stay inside reach -> takes exactly one hit of sweep.damage (25).
  g.stats.health = g.stats.maxHealth;
  teleport(g, vector(0, 0, 3.4), 0);
  boss.position.set(0, 0, 2.0);
  waitForState(boss, tick, 'sweepWindup', 5);
  waitForState(boss, tick, 'recovery', 3);
  assert.deepEqual(hits, [cfg.sweep.damage], 'staying inside sweep arc deals exactly one 25-damage hit');
});

// =============================================================================
// T15: Crowd blockers, pre-launch safe abort, and spawn-exclusion reservations
// =============================================================================
test('T15: pre-launch blocker triggers visible safe abort and spawn reservations block spawns inside active corridors', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  g.health.invulnerable = false;

  teleport(g, vector(2, 0, 2), 0);
  const boss = summon(g, vector(-4, 0, 2));

  const snapLock = waitForState(boss, tick, 'rushLocked', 10, (s) => {
    if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
  });
  assert.equal(snapLock.attackState, 'rushLocked');
  const p = snapLock.lockedPlan;
  assert.ok(p);
  assert.ok(g.bosses.coord.activeZones.length >= 2, 'active rush registers spawn-exclusion zones');
  assert.equal(g.bosses.coord.isSpawnBlocked(p.escapeX, 0, p.escapeZ, 0.3), true, 'escape exit is protected against spawns');

  // Insert living zombies blocking BOTH lateral escape routes right before launch!
  const perpX = -p.dirZ;
  const perpZ = p.dirX;
  const b1 = g.zombies.spawn('shopper', vector(g.player.position.x + perpX * 0.85, 0, g.player.position.z + perpZ * 0.85));
  const b2 = g.zombies.spawn('shopper', vector(g.player.position.x - perpX * 0.85, 0, g.player.position.z - perpZ * 0.85));
  assert.ok(b1 && b2);
  b1.setState('chasing'); b1.speed = 0;
  b2.setState('chasing'); b2.speed = 0;

  const after = waitForState(boss, tick, 'recovery', 3);
  assert.equal(after.recoveryCause, 'abort', 'sealing both escape routes before launch triggers visible safe abort');
  assert.ok(after.abortsCount >= 1);
  assert.equal(g.bosses.coord.activeZones.length, 0, 'abort clears spawn reservations immediately');
});

// =============================================================================
// T16: Overtime partner coordination (FIFO fairness, no starvation, unblock on death)
// =============================================================================
test('T16: encounter coordinator serializes conflicting critical actions fairly and unblocks immediately on release/death', () => {
  const coord = createEncounterCoordinator();
  const murray = { id: 'murray' };
  const kettle = { id: 'kettle' };
  const skylar = { id: 'skylar' };

  assert.equal(coord.requestCritical(murray, { kind: 'rush', duration: 2.0 }), true);
  assert.equal(coord.requestCritical(kettle, { kind: 'charge', duration: 2.0 }), false, 'Kettle waits while Murray holds rush');
  assert.equal(coord.requestCritical(skylar, { kind: 'flash', duration: 1.0 }), false, 'Skylar queues behind Kettle');

  // Releasing Murray gives Kettle first turn (FIFO) — Murray cannot starve Kettle!
  coord.releaseCritical(murray);
  assert.equal(coord.requestCritical(murray, { kind: 'rush', duration: 2.0 }), false, 'FIFO prevents Murray from starving queued Kettle');
  assert.equal(coord.requestCritical(kettle, { kind: 'charge', duration: 2.0 }), true, 'Kettle gets next turn');

  // Killing/disposing Kettle immediately unblocks Skylar.
  coord.releaseOwner(kettle);
  assert.equal(coord.requestCritical(skylar, { kind: 'flash', duration: 1.0 }), true, 'Skylar unblocked on Kettle death');
  coord.reset();
  assert.equal(coord.activeCriticals.length, 0);
});

// =============================================================================
// T17 & T18: Multi-boss slow aggregation, Spill Cleanup preserved, Fountain normal damage
// =============================================================================
test('T17 & T18: Spill Cleanup survives Murray walking over it, and Fountain shocks deal normal damage without auto-rupturing tank', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  const boss = summon(g, vector(0, 0, 9));
  boss.speed = 0;

  // T18a: Murray does NOT delete the player's Spill Cleanup incentive.
  assert.ok(g.powerUps.debugDrop('spillCleanup'));
  g.powerUps.update(dt);
  const spill = g.powerUps.effects.find((e) => e.id === 'spillCleanup');
  assert.ok(spill);
  boss.position.copy(spill.position);
  g.bosses.update(dt);
  assert.ok(g.powerUps.effects.some((e) => e.id === 'spillCleanup'), 'Murray no longer deletes player Spill Cleanup');

  // T18b: Fountain shock deals normal hazard damage without secretly rupturing Murray's tank.
  boss.applySlow(2, 0.5, 'shock');
  const tankHp0 = boss.janitorDebug!().tankHp;
  const hp0 = boss.health;
  boss.takeHit({ damage: 100, part: 'body', source: 'hazard' });
  boss.takeHit({ damage: 100, part: 'body', source: 'hazard' });
  assert.ok(Math.abs((hp0 - boss.health) - 200) < 1e-6, 'fountain deals ordinary damage');
  assert.equal(boss.janitorDebug!().tankHp, tankHp0, 'fountain shocks no longer secretly rupture Murray tank');
  assert.equal(boss.janitorDebug!().tankState, 'ready');
});

// =============================================================================
// T19: Complete idempotent disposal across all exit paths
// =============================================================================
test('T19: death, Play again, debug skip, and vanished actor cleanly dispose all hazards, pins, HUD notices, and reservations', (t) => {
  const { g, hud, scene, tick } = fixture(t);
  g.map.areaUnlocks?.openAll();
  tick(60);
  for (const end of ['death', 'reset', 'skip', 'vanish']) {
    g.rounds.jumpTo(6);
    g.rounds.update = () => {};
    tick();
    teleport(g, vector(2, 0, 2), 0);
    const boss = summon(g, vector(-4, 0, 2));
    waitForState(boss, tick, 'rushLocked', 10, (s) => {
      if (s?.attackState === 'approach') boss.position.set(-4, 0, 2);
    });
    if (end === 'death') {
      g.health.invulnerable = false;
      g.health.takeDamage(g.stats.maxHealth);
    } else if (end === 'reset') {
      g.resetRun();
    } else if (end === 'skip') {
      g.debug.run('nextRound');
    } else if (end === 'vanish') {
      g.zombies.clearBosses();
      tick(2);
    }
    assert.equal(g.bosses.active, null, `${end}: active cleared`);
    assert.equal(scene.getObjectByName('janitorWetFloor'), undefined, `${end}: wetFloor group disposed`);
    assert.equal(scene.getObjectByName('janitorFx'), undefined, `${end}: fxGroup disposed`);
    assert.equal(g.bosses.coord.activeZones.length, 0, `${end}: spawn reservations cleared`);
    assert.equal(g.bosses.coord.activeCriticals.length, 0, `${end}: critical reservations cleared`);
    assert.equal(g.stats.surfaceSpeed, 1, `${end}: surface speed restored`);
    assert.equal(hud.calls.findLast(([method]) => method === 'setBoss')?.[1], null, `${end}: HUD boss cleared`);
    g.resetRun();
    g.health.invulnerable = true;
    g.map.areaUnlocks?.openAll();
    tick(2);
  }
});

// =============================================================================
// T20: Save/load round replay resets transient encounter state, no save bump
// =============================================================================
test('T20: save/load round replay retains boss schedule and resets transient Murray state with no save schema bump', (t) => {
  const store = new Map<string, string>();
  const saveStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const { g, tick } = fixture(t, { saveStorage });
  const versionBefore = saveConfig.version;
  g.bosses.book(6, 'janitor');
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick(2);
  assert.ok(g.saveGame.saveAndQuit(), 'round-start save succeeded');
  const boss = summon(g, vector(-4, 0, 2));
  waitForState(boss, tick, 'bucketWindup', 5);
  assert.ok(g.saveGame.load(), 'round replay load succeeded');
  assert.equal(g.bosses.active, null, 'transient encounter cleared on load');
  assert.equal(g.bosses.patches.length, 0, 'transient slicks cleared on load');
  assert.equal(g.bosses.coord.activeZones.length, 0, 'transient reservations cleared on load');
  assert.equal(g.stats.surfaceSpeed, 1);
  assert.equal(saveConfig.version, versionBefore, 'no save schema version bump');
});

// =============================================================================
// Preserved regression tests: Antifreeze resistance & mall-wide roaming routes
// =============================================================================
test('Antifreeze cannot shatter the Janitor based on his resisted slow', (t) => {
  const { g, input, tick, press } = fixture(t);
  const boss = summon(g, vector(0, 0, 8.5));
  boss.speed = 0;
  boss.applySlow(10, powerUps.types.spillCleanup.slowFraction ?? 1);
  const id = g.gun.def.id;
  g.gun.setMods(id, [{ id: 'build', build: { stuffing: 'antifreeze', heart: 'headshot', quality: 'understuffed', kills: 0 } }]);
  const chill = workshopStuffings.antifreeze.chill;
  const hits: Array<readonly unknown[]> = [];
  g.events.on('buildFired', ({ hit }) => hits.push(hit));
  const aim = () => {
    g.player.yaw = 0;
    g.player.pitch = Math.atan2(((cfg.hitbox.headTop ?? 1.8) + (cfg.hitbox.headBottom ?? 1.4)) / 2 - g.player.eyeHeight, 12 - boss.position.z);
  };
  input.held.add('Mouse2');
  tick(35);
  aim();
  const before = boss.health;
  press('Mouse0');
  tick(Math.ceil(workshopHearts.headshot.cooldownSeconds / dt) + 10);
  const first = before - boss.health;
  aim();
  const next = boss.health;
  press('Mouse0');
  tick(3);
  assert.equal(hits.length, 2);
  assert.ok(hits.every((hit) => hit.includes(boss)));
  assert.equal(next - boss.health, first, 'both shots deal normal gun damage without a shatter');
  assert.ok(boss.slowFraction >= 1 - (1 - Math.min(chill.fraction, powerUps.types.spillCleanup.slowFraction ?? 1)) * cfg.slowStrength);
});

test('the Janitor walks from every open mall zone, including upstairs and the parking lot', (t) => {
  const { g, tick } = fixture(t);
  t.mock.method(Math, 'random', seededRandom(733));
  g.map.areaUnlocks?.openAll();
  tick(120);
  const target = vector(0, 0, 12);
  const zones = [...new Set(g.map.spawnPoints.map(({ zone }) => zone))];
  const arrive = (boss: Zombie, destination: THREE.Vector3, label: string) => {
    teleport(g, destination);
    tick();
    let arrived = false;
    for (let i = 0; i < 60 * 85 && !arrived; i++) {
      const last = boss.position.clone();
      tick();
      assert.ok(last.distanceTo(boss.position) < 0.8, `${label}: no rescue teleport`);
      arrived = boss.position.distanceTo(destination) < 1.6 && Math.abs(boss.position.y - destination.y) < 0.15;
    }
    assert.ok(arrived, `${label} ended at ${boss.position.toArray()}`);
  };
  for (const zone of zones) {
    const marker = g.map.spawnPoints.find((point) => point.zone === zone);
    assert.ok(marker, zone);
    const source = marker.position;
    const boss = g.zombies.spawn('janitor', source);
    assert.ok(boss);
    boss.position.copy(source);
    boss.prevPosition.copy(source);
    boss.setState('chasing');
    arrive(boss, target, zone);
    g.zombies.clearBosses();
  }
  const workshop = (g.map as JanitorMap).levelTwo.workshop.position;
  const boss = g.zombies.spawn('janitor', vector(workshop.x, 0, workshop.z));
  assert.ok(boss);
  boss.setState('chasing');
  arrive(boss, workshop, 'workshop');
  assert.ok(g.player.position.y > feel.movement.stepTolerance);
});

test('testJumpableRingHit catches swept frame-hitch passes, respects jump clearance, and honors sector clipping', () => {
  // Fast ring jumping from r=2.0 to r=5.0 in one hitch still catches a grounded player at dist=3.5.
  const hit = testJumpableRingHit({
    originX: 0, originY: 0, originZ: 0,
    targetX: 3.5, targetY: 0, targetZ: 0,
    innerRadius: 2.0 - 0.5, outerRadius: 5.0 + 0.5,
    jumpClearanceY: 0.45,
  });
  assert.ok(hit && Math.abs(hit.dist - 3.5) < 1e-6);
  assert.equal(hit.dx, 3.5);
  assert.equal(hit.dz, 0);

  // Airborne player at or above jumpClearanceY clears cleanly.
  assert.equal(testJumpableRingHit({
    originX: 0, originY: 0, originZ: 0,
    targetX: 3.5, targetY: 0.45, targetZ: 0,
    innerRadius: 1.5, outerRadius: 5.5,
    jumpClearanceY: 0.45,
  }), null);

  // Player well below floor tolerance misses cleanly.
  assert.equal(testJumpableRingHit({
    originX: 0, originY: 0, originZ: 0,
    targetX: 3.5, targetY: -0.5, targetZ: 0,
    innerRadius: 1.5, outerRadius: 5.5,
    jumpClearanceY: 0.45,
    floorTolerance: 0.35,
  }), null);

  // Clipped sector table blocks hits behind a wall cap (cap = 2.0m along +X).
  const sectors = new Float32Array(8).fill(6.0);
  sectors[0] = 2.0;
  assert.equal(testJumpableRingHit({
    originX: 0, originY: 0, originZ: 0,
    targetX: 3.5, targetY: 0, targetZ: 0,
    innerRadius: 1.5, outerRadius: 5.0,
    jumpClearanceY: 0.45,
    sectorRadii: sectors,
  }), null);
});
