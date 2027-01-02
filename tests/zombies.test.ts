import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Zombie } from '../src/zombies/zombie.ts';
import { zombieTypes } from '../src/config/zombies.ts';
import {
  economy, zombieHealthForRound, zombieHealthFor, zombieTypeForRound,
} from '../src/config/economy.ts';
import { createRounds } from '../src/game/rounds.ts';
import { pointsForHit } from '../src/game/wallet.ts';
import { feel } from '../src/config/feel.ts';

const dt = 1 / feel.simulation.tickRate;

test('Shoplifters join the mix from round 4 at the configured shares; a Mall Walker is never rolled in a wave (boss backup only)', () => {
  for (const round of [1, 2, 3]) assert.equal(zombieTypeForRound(round, 0), 'shopper');
  assert.equal(zombieTypeForRound(4, 0.119), 'shoplifter');
  assert.equal(zombieTypeForRound(4, 0.121), 'shopper');
  assert.equal(zombieTypeForRound(6, 0.179), 'shoplifter');
  assert.equal(zombieTypeForRound(9, 0.199), 'shoplifter');
  assert.equal(zombieTypeForRound(20, 0.201), 'cartPusher'); // the Cart Pushers' share comes after the Shoplifters' (tests/cartPusher.test.js)
  assert.equal(zombieTypeForRound(20, 0.471), 'shopper'); // beyond the Mannequin and Mascot shares
  for (const round of [4, 9, 20, 30]) for (let roll = 0; roll < 1; roll += 0.01) assert.notEqual(zombieTypeForRound(round, roll), 'mallWalker');
});

test('Mall Walkers have 65% of the round health and pay the same kill value', () => {
  for (const round of [1, 4, 9, 12]) {
    assert.equal(zombieHealthFor('shopper', round), zombieHealthForRound(round));
    assert.equal(zombieHealthFor('mallWalker', round), Math.round(zombieHealthForRound(round) * 0.65));
  }
  assert.equal(pointsForHit({ target: { type: zombieTypes.mallWalker }, killed: true }), economy.killValues.mallWalker);
  assert.equal(pointsForHit({ target: { type: zombieTypes.mallWalker }, killed: false }), economy.payouts.nonLethalHit);
});

test('round 4 always brings a Shoplifter early and announces each new type once per run', () => {
  const spawns: Array<{ round: number; typeId: string }> = [];
  const intros: Array<{ round: number; typeId: string }> = [];
  const fakeZombies = { zombies: [], aliveCount: 0, spawn(typeId: string) { spawns.push({ round: rounds.round, typeId }); return { isAlive: true, position: new THREE.Vector3() }; }, clear() {} };
  const rounds = createRounds({ zombies: fakeZombies, onTypeIntro: (typeId) => intros.push({ round: rounds.round, typeId }) });
  rounds.start();
  for (let i = 0; i < 60 * 400 && rounds.round < 5; i++) rounds.update(dt);
  assert.ok(rounds.round >= 5, 'rounds should have advanced past round 4');
  assert.equal(spawns.filter((s) => s.round < 4 && s.typeId !== 'shopper').length, 0);
  const round4 = spawns.filter((s) => s.round === 4);
  assert.ok(round4.slice(0, economy.zombieMix.shoplifter.introSpawnIndex! + 1).some((s) => s.typeId === 'shoplifter'));
  assert.deepEqual(intros.map((i) => i.typeId), ['shopper', 'shoplifter']);
  assert.equal(intros[1].round, 4);
  rounds.reset();
  rounds.start();
  for (let i = 0; i < 60 * 30 && rounds.round < 2; i++) rounds.update(dt);
  assert.equal(intros.filter((i) => i.typeId === 'shopper').length, 2, 'a new run announces again');
});

function walkerFixture(typeId: string, playerZ: number) {
  const sounds: Array<{ name: string; volume?: number }> = [];
  const hits: number[] = [];
  const player = { position: new THREE.Vector3(0, 0, playerZ), height: feel.player.height };
  const nav = {
    directionTo(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3) {
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const d = Math.hypot(dx, dz) || 1;
      out.x = dx / d;
      out.z = dz / d;
      return true;
    },
  };
  const colliders = [new THREE.Box3(new THREE.Vector3(-30, -0.2, -30), new THREE.Vector3(30, 0, 30))];
  const zombie = new Zombie({ type: zombieTypes[typeId as keyof typeof zombieTypes], health: 300, position: new THREE.Vector3(0, 0, 0), yaw: 0 });
  zombie.setState('chasing');
  const zombies = [zombie];
  const ctx = {
    nav, player, colliders, zombies, canAttack: true,
    onPlayerHit: (damage: number) => hits.push(damage), onSound: (name: string, volume?: number) => sounds.push({ name, volume }),
  } as unknown as Parameters<Zombie['update']>[1];
  // Finish a swing right now (as if it just slammed).
  const finishSwing = () => {
    zombie.setState('swing');
    zombie.stateTime = zombie.type.attack.swingSeconds;
    zombie.swingHit = true;
    zombie.update(dt, ctx);
  };
  return { zombie, ctx, player, sounds, hits, finishSwing };
}

test('a Mall Walker is fast, winded after a swing (stands, then slow), and can not attack while panting', () => {
  const walker = zombieTypes.mallWalker;
  const winded = walker.winded!;
  const f = walkerFixture('mallWalker', -1.0); // player in arm's reach, right in front
  assert.ok(Math.abs(f.zombie.speed - walker.speed) <= walker.speed * walker.speedVariation + 1e-9);
  f.finishSwing();
  assert.equal(f.zombie.state, 'chasing');
  assert.ok(Math.abs(f.zombie.windedTimer - (winded.standSeconds + winded.slowSeconds)) < 1e-6);
  assert.ok(f.sounds.some((s) => s.name === 'walkerPant'));
  // Standing winded: no new attack even with the player in reach.
  const standTicks = Math.floor(winded.standSeconds / dt) - 2;
  for (let i = 0; i < standTicks; i++) {
    f.zombie.update(dt, f.ctx);
    assert.equal(f.zombie.state, 'chasing', `no wind-up while winded (tick ${i})`);
  }
  // Once it has caught its breath it attacks again.
  for (let i = 0; i < 10 && f.zombie.state === 'chasing'; i++) f.zombie.update(dt, f.ctx);
  assert.equal(f.zombie.state, 'windup');
});

test('a winded Mall Walker stops, then follows at half speed, then full speed', () => {
  const walker = zombieTypes.mallWalker;
  const winded = walker.winded!;
  const f = walkerFixture('mallWalker', -30); // player far away: it wants to chase
  f.finishSwing();
  const start = f.zombie.position.clone();
  for (let i = 0; i < Math.floor(winded.standSeconds / dt) - 1; i++) f.zombie.update(dt, f.ctx);
  assert.ok(f.zombie.position.distanceTo(start) < 0.05, 'stands still while panting');
  for (let i = 0; i < Math.floor(winded.slowSeconds / dt) - 2; i++) f.zombie.update(dt, f.ctx);
  assert.ok(f.zombie.horizontalSpeed <= f.zombie.speed * winded.slowSpeedFraction + 1e-6, 'slow while recovering');
  assert.ok(f.zombie.horizontalSpeed > 0.5, 'but moving');
  for (let i = 0; i < 60; i++) f.zombie.update(dt, f.ctx);
  assert.equal(f.zombie.windedTimer, 0);
  assert.ok(f.zombie.horizontalSpeed > f.zombie.speed * 0.95, 'back to full power-walk speed');
  assert.ok(f.zombie.speed > feel.movement.walkSpeed, 'outpaces a walking player');
  assert.ok(!f.sounds.some((s) => s.name === 'walkerHuff'), 'too far away to hear (past maxDistance)');
  // Within earshot (huff maxDistance 12) and far enough that it keeps chasing for longer than one
  // huff interval (1.3s) before reaching attack range: 11m at 5.4 m/s = ~1.8s of chasing.
  f.player.position.z = f.zombie.position.z - 11;
  for (let i = 0; i < 100; i++) f.zombie.update(dt, f.ctx);
  const huff = f.sounds.find((s) => s.name === 'walkerHuff');
  assert.ok(huff && (huff.volume ?? 0) > 0 && (huff.volume ?? 0) < 1, 'huffs while chasing, quieter with distance');
});

test('Shoppers are unchanged: no winded state, normal hit recovery', () => {
  const f = walkerFixture('shopper', -1.0);
  f.finishSwing();
  assert.equal(f.zombie.windedTimer, 0);
  assert.equal(f.zombie.attackCooldown, zombieTypes.shopper.attack.recoverSeconds);
  assert.equal(f.sounds.length, 0);
});

test('weapon impact feel: chasing zombies take directional knockback, flinch scaling, hitstop, and death impulse', () => {
  const f = walkerFixture('shopper', -10);
  const impact = { flinch: 1.65, knockback: 2.2, hitstopSeconds: 0.025, deathImpulse: 1.5 };
  const dir = { x: 0, y: 0, z: 1 }; // shot pushing zombie back along +Z
  f.zombie.takeHit({ damage: 50, part: 'head', direction: dir, impact });
  assert.ok(f.zombie.velocity.z > 2.5, 'headshot knockback shoves chasing zombie along shot direction');
  assert.ok(f.zombie.flinchStrength > 2.0, 'headshot scales weapon flinch strength');
  assert.ok(f.zombie.hitstopTimer > 0.025, 'heavy weapon applies micro-hitstop on headshot');
  f.zombie.takeHit({ damage: 500, part: 'head', direction: dir, impact });
  assert.equal(f.zombie.isAlive, false);
  assert.ok(f.zombie.deathImpulse > 1.8, 'killing headshot carries amplified death impulse');
});
