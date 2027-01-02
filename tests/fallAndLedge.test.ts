// Fall damage (feel.fall) and climbing over a balcony rail to drop to the floor below (feel.vault.ledge, player/vault.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, type HeadlessGameRun } from './helpers/headlessGame.ts';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import { feel } from '../src/config/feel.ts';
import { rampHeightAt } from '../src/world/collision.ts';

type DisposableMap = GameMap & { dispose(): void; cinema?: { stairs: { door: { open(): void } } } };
type FallEvent = { drop: number; damage: number };

const Y = 6.3;

function fixture() {
  const t = headlessGame(), { g } = t;
  t.tick();
  g.rounds.update = () => {};
  g.zombies.clear();
  const falls: FallEvent[] = [];
  g.events.on('playerFall', (fall) => falls.push(fall));
  return { t, g, falls };
}

// The main hallway (open floor, 6 m ceiling): drop the player from `height` and wait for the landing.
function dropFrom(t: HeadlessGameRun, g: GameInstance, height: number) {
  g.player.teleport({ position: new THREE.Vector3(0, height, 2), yaw: 0 });
  g.player.grounded = false;
  for (let i = 0; i < 400 && !g.player.grounded; i++) t.tick();
  assert.ok(g.player.grounded, 'landed');
  t.tick(2);
}

const expected = (drop: number) => Math.max(0, drop - feel.fall.safeDrop) * feel.fall.damagePerMeter;

// Somewhere you can stand after a drop: the ground floor (a bench or counter is fine) or an escalator's walkway.
function standable(g: GameInstance, p: THREE.Vector3) {
  if (p.y <= feel.vault.ledge.landingMaxY + 1e-6) return true;
  return (g.colliders.ramps ?? []).some((ramp) => { const h = rampHeightAt(ramp, p.x, p.z); return h !== null && Math.abs(h - p.y) < 0.06; });
}

test('a short drop is free; past the safe drop, every extra metre costs health', () => {
  const { t, g, falls } = fixture();
  const full = g.stats.maxHealth;
  dropFrom(t, g, feel.fall.safeDrop - 0.5);
  assert.equal(falls.length, 0, 'no fall event');
  assert.equal(g.stats.health, full);
  dropFrom(t, g, feel.fall.safeDrop + 1.2);
  assert.equal(falls.length, 1);
  assert.ok(Math.abs(falls[0].damage - expected(falls[0].drop)) < 1e-9);
  assert.ok(Math.abs(falls[0].drop - (feel.fall.safeDrop + 1.2)) < 0.3, `the drop is measured from where you let go (${falls[0].drop})`);
  assert.ok(Math.abs(g.stats.health - (full - falls[0].damage)) < 1e-9, 'and it is taken from health');
  (g.map as DisposableMap).dispose();
});

test('a fall can kill; god mode and a soft-landing stat take nothing', () => {
  const { t, g, falls } = fixture();
  g.health.invulnerable = true;
  dropFrom(t, g, 4.2);
  assert.equal(falls.length, 1);
  assert.equal(g.stats.health, g.stats.maxHealth, 'god mode takes nothing');
  g.health.invulnerable = false;
  g.stats.fallDamageScale = 0;
  dropFrom(t, g, 4.2);
  assert.equal(g.stats.health, g.stats.maxHealth, 'a scale of 0 takes nothing');
  g.stats.fallDamageScale = 10; // (the hallway ceiling stops a taller drop; a scaled one proves the same rule)
  dropFrom(t, g, 4.2);
  assert.equal(g.health.isDead, true, 'enough damage ends the run');
  (g.map as DisposableMap).dispose();
});

test('a jump, a bench and the stairs cost nothing, even run at full speed', () => {
  const { t, g, falls } = fixture();
  g.health.invulnerable = true;
  const map = g.map as DisposableMap;
  const corridor = map.doors.find((d) => d.id === 'serviceCorridor');
  assert.ok(corridor && map.cinema);
  corridor.open();
  map.cinema.stairs.door.open();
  t.tick(120);
  g.player.teleport({ position: new THREE.Vector3(-44.15, Y, -6.4), yaw: Math.PI });
  t.tick(20);
  t.input.held.add('KeyW');
  t.input.held.add('ShiftLeft');
  for (let i = 0; i < 125; i++) t.tick();
  t.input.clear();
  assert.equal(g.player.position.y, 0, 'ran all the way down the flight');
  assert.equal(falls.length, 0, 'and it never counted as a fall');
  dropFrom(t, g, 1); // (a jump off a 1 m ledge)
  assert.equal(falls.length, 0);
  (g.map as DisposableMap).dispose();
});

// Where a rail can be climbed from: the first rail and side that the vault says yes to, deterministic for this map.
function ledgeSpot(g: GameInstance) {
  for (const rail of g.colliders.filter((b) => b.ledge)) {
    const thinX = rail.max.x - rail.min.x < rail.max.z - rail.min.z;
    const cx = (rail.min.x + rail.max.x) / 2, cz = (rail.min.z + rail.max.z) / 2;
    for (const side of [-1, 1]) {
      const x = thinX ? cx + side * 1.4 : cx, z = thinX ? cz : cz + side * 1.4;
      const dx = thinX ? -side : 0, dz = thinX ? 0 : -side;
      const onFloor = g.colliders.some((b) => b !== rail && Math.abs(b.max.y - rail.min.y) < 0.06 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z);
      if (!onFloor) continue;
      g.player.teleport({ position: new THREE.Vector3(x, rail.min.y, z), yaw: Math.atan2(-dx, -dz) });
      g.player.grounded = true;
      g.player.velocity.set(dx * 5, 0, dz * 5);
      if (g.player.vault.preview()) { g.player.vault.reset(); return { rail, x, y: rail.min.y, z, dx, dz }; }
    }
  }
  return null;
}

test('jumping at a balcony rail climbs over it and drops to the floor below, and the landing hurts', () => {
  const { t, g, falls } = fixture();
  const spot = ledgeSpot(g);
  assert.ok(spot, 'at least one rail can be climbed');
  assert.equal(spot.y, Y, 'an upper-floor balcony');
  // A real run-up: start 3 m back (the balconies are about that deep), sprint, and press jump while still some way off.
  g.player.teleport({ position: new THREE.Vector3(spot.x - spot.dx * 1.6, spot.y, spot.z - spot.dz * 1.6), yaw: Math.atan2(-spot.dx, -spot.dz) });
  t.tick(2);
  const start = g.player.position.clone();
  t.input.held.add('KeyW');
  t.input.held.add('ShiftLeft');
  t.tick(4);
  t.press('Space', 2);
  let airborne = false;
  for (let i = 0; i < 400 && !(airborne && g.player.grounded); i++) {
    t.tick();
    if (!g.player.grounded) airborne = true;
  }
  t.input.clear();
  assert.ok(airborne && g.player.grounded, 'went over and landed');
  const landed = g.player.position.y;
  assert.ok(standable(g, g.player.position) && landed <= Y - feel.vault.ledge.minDrop, `on the floor below or an escalator's walkway (${landed})`);
  if (Y - landed > feel.fall.safeDrop) {
    assert.equal(falls.length, 1, 'one hard landing');
    assert.ok(Math.abs(falls[0].drop - (Y - landed)) < 0.1, `measured from the balcony floor, not the climb (${falls[0].drop})`);
  }
  assert.ok(Math.abs(g.stats.health - (g.stats.maxHealth - expected(Y - landed))) < 1, `about ${expected(Y - landed).toFixed(0)} damage (${g.stats.health})`);
  const across = (g.player.position.x - start.x) * spot.dx + (g.player.position.z - start.z) * spot.dz;
  assert.ok(across > 1.4, `beyond the rail, not straight down its foot (${across.toFixed(2)} m)`);
  (g.map as DisposableMap).dispose();
});

test('a rail works the same walking or sprinting: how fast you run at it does not change whether you can go over', () => {
  const { g } = fixture();
  const spots = (speed: number) => {
    const found = [];
    for (const [index, rail] of g.colliders.filter((b) => b.ledge).entries()) {
      const thinX = rail.max.x - rail.min.x < rail.max.z - rail.min.z;
      const cx = (rail.min.x + rail.max.x) / 2, cz = (rail.min.z + rail.max.z) / 2;
      for (const side of [-1, 1]) {
        const x = thinX ? cx + side * 1.4 : cx, z = thinX ? cz : cz + side * 1.4;
        if (!g.colliders.some((b) => b !== rail && Math.abs(b.max.y - rail.min.y) < 0.06 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z)) continue;
        g.player.teleport({ position: new THREE.Vector3(x, rail.min.y, z), yaw: Math.atan2(thinX ? side : 0, thinX ? 0 : side) });
        g.player.grounded = true;
        g.player.velocity.set(thinX ? -side * speed : 0, 0, thinX ? 0 : -side * speed);
        if (g.player.vault.tryStart()) found.push(`${index}/${side}`);
        g.player.vault.reset();
      }
    }
    return found;
  };
  const walking = spots(feel.movement.walkSpeed);
  assert.ok(walking.length >= 6, `several rails can be climbed (${walking.length})`);
  assert.deepEqual(spots(feel.movement.sprintSpeed), walking);
  assert.deepEqual(spots(feel.vault.minSpeed + 0.5), walking);
  (g.map as DisposableMap).dispose();
});

// (Until 15 November 2026 this asked for the same answer at 60 degrees too. A rail is climbed STRAIGHT over, so a 60 degree run
// turned you 60 degrees and dropped you off the balcony: the sideways vault (docs/archive/vault-notes.md). Now: the same answer at any
// angle up to 35 degrees, walking, sprinting or from a standstill; at 60 degrees a plain jump, wherever you look.)
test('the angle you run at a rail (up to 35 degrees), and whether you are moving at all, does not change whether you go over', () => {
  const { g } = fixture();
  const P = g.player;
  let spots = 0;
  for (const rail of g.colliders.filter((b) => b.ledge)) {
    const thinX = rail.max.x - rail.min.x < rail.max.z - rail.min.z;
    const lo = thinX ? rail.min.z : rail.min.x, hi = thinX ? rail.max.z : rail.max.x;
    const c = thinX ? (rail.min.x + rail.max.x) / 2 : (rail.min.z + rail.max.z) / 2;
    for (const side of [-1, 1]) {
      const nx = thinX ? -side : 0, nz = thinX ? 0 : -side;
      for (let u = lo + 1; u <= hi - 1; u += 1.5) {
        const x = thinX ? c + side * 1 : u, z = thinX ? u : c + side * 1;
        if (!g.colliders.some((b) => b !== rail && !b.ledge && Math.abs(b.max.y - rail.min.y) < 0.06 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z)) continue;
        const attempt = (degrees: number, speed: number, lookStraightOver = false) => {
          const a = degrees * Math.PI / 180;
          const dx = nx * Math.cos(a) - nz * Math.sin(a), dz = nx * Math.sin(a) + nz * Math.cos(a);
          P.teleport({ position: new THREE.Vector3(x, rail.min.y, z), yaw: lookStraightOver ? Math.atan2(-nx, -nz) : Math.atan2(-dx, -dz) });
          P.grounded = true;
          P.velocity.set(dx * speed, 0, dz * speed);
          P.moveWish.x = dx;
          P.moveWish.z = dz;
          const prompt = P.vault.preview();
          const vaulted = P.vault.tryStart();
          P.vault.reset();
          assert.equal(prompt, vaulted, 'the Vault prompt shows exactly when a jump would vault');
          return vaulted;
        };
        const headOn = attempt(0, feel.movement.sprintSpeed);
        if (headOn) spots++;
        for (const degrees of [-35, -20, 20, 35]) for (const speed of [feel.movement.sprintSpeed, feel.movement.walkSpeed, 0]) {
          assert.equal(attempt(degrees, speed), headOn, `same answer at ${degrees} degrees and ${speed} m/s (${x.toFixed(1)}, ${z.toFixed(1)})`);
          assert.equal(attempt(degrees, speed, true), headOn, `and looking straight over it (${degrees} degrees, ${speed} m/s)`);
        }
        for (const degrees of [-60, 60]) for (const lookStraightOver of [false, true]) {
          assert.equal(attempt(degrees, feel.movement.sprintSpeed, lookStraightOver), false, `a 60 degree run never climbs (it would turn you 60 degrees)`);
        }
      }
    }
  }
  assert.ok(spots >= 10, `plenty of places to go over (${spots})`);
  (g.map as DisposableMap).dispose();
});

test('a rail only lets you over where there is open floor to land on, and never from the floor below', () => {
  const { g } = fixture();
  const rails = g.colliders.filter((b) => b.ledge);
  assert.ok(rails.length >= 10, 'the Promenade and the Atrium have railings');
  assert.ok(rails.every((r) => !r.vaultable), 'rails are their own kind: counters and benches are unaffected');
  let refused = 0;
  for (const rail of rails) {
    const thinX = rail.max.x - rail.min.x < rail.max.z - rail.min.z;
    const cx = (rail.min.x + rail.max.x) / 2, cz = (rail.min.z + rail.max.z) / 2;
    // From the ground floor under it: far too tall to climb.
    g.player.teleport({ position: new THREE.Vector3(thinX ? cx + 1.4 : cx, 0, thinX ? cz : cz + 1.4), yaw: 0 });
    g.player.grounded = true;
    g.player.velocity.set(thinX ? -5 : 0, 0, thinX ? 0 : -5);
    assert.equal(g.player.vault.preview(), false, 'no climbing a first-floor rail from below');
    refused++;
  }
  assert.equal(refused, rails.length);
  (g.map as DisposableMap).dispose();
});

test('along every rail, a climb is offered along most of it, and every drop it offers ends somewhere you can stand', () => {
  const { t, g } = fixture();
  g.health.invulnerable = true;
  const P = g.player;
  let spots = 0, offered = 0, dropped = 0;
  for (const rail of g.colliders.filter((b) => b.ledge)) {
    const thinX = rail.max.x - rail.min.x < rail.max.z - rail.min.z;
    const lo = thinX ? rail.min.z : rail.min.x, hi = thinX ? rail.max.z : rail.max.x;
    const c = thinX ? (rail.min.x + rail.max.x) / 2 : (rail.min.z + rail.max.z) / 2;
    for (const side of [-1, 1]) {
      const nx = thinX ? -side : 0, nz = thinX ? 0 : -side;
      for (let u = lo + 0.25; u <= hi - 0.25; u += 0.75) {
        const x = thinX ? c + side : u, z = thinX ? u : c + side;
        if (!g.colliders.some((b) => b !== rail && !b.ledge && Math.abs(b.max.y - rail.min.y) < 0.06 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z)) continue;
        spots++;
        P.teleport({ position: new THREE.Vector3(x, rail.min.y, z), yaw: Math.atan2(-nx, -nz) });
        P.grounded = true;
        P.velocity.set(nx * 6, 0, nz * 6);
        if (!P.vault.tryStart()) continue;
        offered++;
        let landed = false;
        for (let i = 0; i < 200 && !landed; i++) { t.tick(); landed = P.grounded && !P.vault.active; }
        assert.ok(landed, 'the drop ends');
        assert.ok(standable(g, P.position) && P.position.y <= rail.min.y - feel.vault.ledge.minDrop,
          `a drop from (${x.toFixed(1)}, ${z.toFixed(1)}) ends standing on the floor or an escalator, not on top of something (${P.position.toArray().map((v) => v.toFixed(2))})`);
        dropped++;
      }
    }
  }
  assert.ok(offered / spots >= 0.7, `offered along most of the railing (${offered}/${spots})`);
  assert.equal(dropped, offered);
  (g.map as DisposableMap).dispose();
});
