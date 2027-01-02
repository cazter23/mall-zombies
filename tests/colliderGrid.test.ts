// The collision grid (world/colliderGrid.ts) is a speed-up only: every collision function must give exactly what reading the
// whole collider list gives, on the real mall, for every kind of body and move. `noGrid` on a copy of the list is the
// reference (the plain loop). Also: the grid really is in use, it follows doors, and nothing moves a box without a mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { moveAndCollide, overlapsSolid, hasHeadroom, markCollidersChanged } from '../src/world/collision.ts';
import { cellFor, checkColliderGrid, boxesAtXZ, raycastColliders, segmentBlocked2D } from '../src/world/colliderGrid.ts';
import type { ColliderList, GridColliderList } from '../src/world/colliderGrid.ts';
import { castShot } from '../src/weapons/hitscan.ts';
import { perf } from '../src/config/performance.ts';
import { weapons } from '../src/config/weapons.ts';

type GridList = GridColliderList;

// A small seeded generator (never Math.random: three makes object ids with it while the map is built).
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The same boxes (and ramps), read whole: the reference. */
function plainCopy(colliders: GridList): GridList {
  const plain: GridList = [...colliders];
  plain.ramps = colliders.ramps;
  plain.noGrid = true;
  return plain;
}

/** Ask often enough that the list is sorted (config/performance.ts buildAfterQueries). */
function warm(colliders: GridList): void {
  for (let i = 0; i <= perf.collisionGrid.buildAfterQueries; i++) cellFor(colliders, 0, 0, 0.3);
}

/** Many bodies, several steps each, on both lists: every number must be identical. Returns how many steps were compared. */
function compareMoves(colliders: GridList, { bodies, steps, seed, bounds, speed = 9 }: { bodies: number; steps: number; seed: number; bounds: { minX: number; maxX: number; minZ: number; maxZ: number }; speed?: number }): number {
  const plain = plainCopy(colliders);
  const random = seeded(seed);
  const between = (a: number, b: number) => a + (b - a) * random();
  let compared = 0;
  for (let n = 0; n < bodies; n++) {
    const radius = [0.3, 0.32, 0.35, 0.42, 0.42, 0.9, 1.4][Math.floor(random() * 7)]; // (the last two are wider than the grid's reach)
    const height = between(0.55, 1.9);
    const start = new THREE.Vector3(between(bounds.minX, bounds.maxX), [0, 0, 0.4, 6.3, 6.5, 11.4][Math.floor(random() * 6)], between(bounds.minZ, bounds.maxZ));
    const a = { pos: start.clone(), vel: new THREE.Vector3() };
    const b = { pos: start.clone(), vel: new THREE.Vector3() };
    for (let s = 0; s < steps; s++) {
      // (now and then a hard shove or a jump, so bodies are pushed across cells and hit ceilings)
      const vx = between(-speed, speed), vz = between(-speed, speed), vy = random() < 0.2 ? between(0, 7) : a.vel.y - 0.4;
      a.vel.set(vx, vy, vz);
      b.vel.set(vx, vy, vz);
      const dt = random() < 0.1 ? 0.25 : 1 / 60; // (a long step now and then: deep inside a box, out through its nearest side)
      const ga = moveAndCollide(a.pos, a.vel, dt, radius, height, colliders, 0.35);
      const gb = moveAndCollide(b.pos, b.vel, dt, radius, height, plain, 0.35);
      assert.deepEqual([a.pos.toArray(), a.vel.toArray(), ga.grounded], [b.pos.toArray(), b.vel.toArray(), gb.grounded],
        `body ${n} step ${s} (radius ${radius}) differs from the plain loop`);
      assert.equal(overlapsSolid(a.pos, radius, height, colliders, 0.35), overlapsSolid(b.pos, radius, height, plain, 0.35), 'overlapsSolid');
      assert.equal(hasHeadroom(a.pos, radius, 0.55, 1.8, colliders, 0.02), hasHeadroom(b.pos, radius, 0.55, 1.8, plain, 0.02), 'hasHeadroom');
      compared++;
    }
  }
  return compared;
}

const mallBounds = { minX: -46, maxX: 63, minZ: -25, maxZ: 31 };

test('the real mall: moving, overlap and headroom are identical with and without the grid', () => {
  const { g } = headlessGame();
  warm(g.colliders);
  assert.ok((g.colliders as GridList).grid?.usable, 'the mall\'s collider list is sorted into a grid');
  const cell = cellFor(g.colliders, 0, 2, 0.35);
  assert.ok(cell && cell.boxes.length < g.colliders.length / 4, `a body reads a fraction of the list (${cell?.boxes.length} of ${g.colliders.length})`);
  assert.ok(compareMoves(g.colliders, { bodies: 400, steps: 30, seed: 11, bounds: mallBounds }) >= 12000);
});

test('the grid follows the list: doors opening, a box added, a box removed', () => {
  const { g } = headlessGame();
  warm(g.colliders);
  for (const door of g.map.doors) door.open({ instant: true });
  compareMoves(g.colliders, { bodies: 120, steps: 20, seed: 12, bounds: mallBounds });
  const extra = new THREE.Box3(new THREE.Vector3(-1, 0, 1), new THREE.Vector3(1, 3, 3)); // (a pillar in the hallway)
  g.colliders.push(extra);
  markCollidersChanged(g.colliders);
  compareMoves(g.colliders, { bodies: 120, steps: 20, seed: 13, bounds: { minX: -6, maxX: 6, minZ: -2, maxZ: 6 } });
  g.colliders.splice(g.colliders.indexOf(extra), 1);
  markCollidersChanged(g.colliders);
  compareMoves(g.colliders, { bodies: 120, steps: 20, seed: 14, bounds: { minX: -6, maxX: 6, minZ: -2, maxZ: 6 } });
});

test('a body deep inside a big box is put out through the same side, across cells', () => {
  // 60 pillars and one 12 m slab of wall: a body starting in the middle of the slab leaves it metres away.
  const colliders: GridList = [];
  for (let i = 0; i < 60; i++) {
    const x = (i % 10) * 3 - 14, z = Math.floor(i / 10) * 3 - 8;
    colliders.push(new THREE.Box3(new THREE.Vector3(x, 0, z), new THREE.Vector3(x + 0.8, 3, z + 0.8)));
  }
  colliders.splice(20, 0, new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 3, 6)));
  colliders.push(new THREE.Box3(new THREE.Vector3(-30, -0.2, -30), new THREE.Vector3(30, 0, 30))); // the floor
  warm(colliders);
  assert.ok(colliders.grid?.usable);
  compareMoves(colliders, { bodies: 300, steps: 12, seed: 15, bounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, speed: 30 });
});

test('a short list, a throwaway list and a switched-off list are read whole', () => {
  const few: GridList = [new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1))];
  for (let i = 0; i < 40; i++) assert.equal(cellFor(few, 0.5, 0.5, 0.3), null);
  assert.equal(few.grid, undefined, 'a handful of boxes is never sorted');
  const { g } = headlessGame();
  const once: GridList = [...g.colliders];
  assert.equal(cellFor(once, 0, 2, 0.3), null, 'a list asked once is not sorted');
  assert.equal(once.grid, undefined);
  const off = plainCopy(g.colliders);
  for (let i = 0; i < 40; i++) assert.equal(cellFor(off, 0, 2, 0.3), null);
});

test('a box moved in place is noticed at the next tick, and the results follow it', () => {
  const { g, tick } = headlessGame();
  warm(g.colliders);
  const pillar = new THREE.Box3(new THREE.Vector3(-1, 0, 1), new THREE.Vector3(1, 3, 3));
  g.colliders.push(pillar);
  markCollidersChanged(g.colliders);
  warm(g.colliders);
  assert.equal(checkColliderGrid(g.colliders), false, 'nothing has moved');
  pillar.translate(new THREE.Vector3(3, 0, 0)); // (moved in place, no mark: against the rule)
  assert.equal(checkColliderGrid(g.colliders), true, 'the moved box is noticed');
  assert.equal((g.colliders as GridList).gridStale, 1);
  compareMoves(g.colliders, { bodies: 120, steps: 20, seed: 16, bounds: { minX: -6, maxX: 8, minZ: -2, maxZ: 6 } });
  pillar.translate(new THREE.Vector3(-3, 0, 0));
  tick(1); // (the game's own tick runs the check)
  assert.equal((g.colliders as GridList).gridStale, 2);
});

test('a played run never moves a box without marking the list', () => {
  const t = headlessGame();
  const { g, input } = t;
  g.debug.run('god');
  t.tick(2);
  for (const id of Object.keys(g.map.zones)) if (!g.map.zones[id].open) g.map.areaUnlocks?.unlock(id);
  g.rounds.jumpTo(16);
  g.gun.give(weapons.nailGun);
  for (let i = 0; i < 1500; i++) {
    input.held.add('Mouse0');
    if (i % 6 === 0) input.pressed.add('Mouse0');
    g.player.yaw += 0.01;
    if (i === 100) { g.debug.run('summonBoss'); g.debug.run('spawnMascot'); g.debug.run('flashSale'); }
    if (i === 200) for (const { instance } of g.features.list) {
      const triggerable = instance as { trigger?: () => void; ready?: boolean } | null;
      if (triggerable?.trigger && triggerable.ready) triggerable.trigger();
    }
    if (i === 400) { g.debug.run('pockets'); input.pressed.add('KeyG'); input.held.add('KeyG'); }
    if (i === 430) input.held.delete('KeyG');
    if (i === 600) g.debug.run('clawMove');
    if (i === 700) g.debug.run('kioskMove');
    if (i === 900) g.debug.run('doors'); // (every door shut, then open again)
    if (i === 1100) g.debug.run('doors');
    t.tick(1);
  }
  assert.ok((g.colliders as GridList).grid?.usable, 'the grid was in use for the run');
  assert.equal((g.colliders as GridList).gridStale ?? 0, 0, 'a collider box was moved in place: add / remove it and call markCollidersChanged instead');
});

test('raycastColliders and boxesAtXZ give the exact same results as the plain loop on the real mall', () => {
  const { g } = headlessGame();
  warm(g.colliders);
  const plain = plainCopy(g.colliders);
  const random = seeded(77);
  const between = (a: number, b: number) => a + (b - a) * random();
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const ray = new THREE.Ray();
  const hitA = new THREE.Vector3();
  const hitB = new THREE.Vector3();

  // 1,500 random rays across the entire mall (including vertical, horizontal, and grazing shots).
  let hits = 0;
  for (let i = 0; i < 1500; i++) {
    origin.set(between(mallBounds.minX, mallBounds.maxX), [0.2, 1.6, 4.0, 7.9, 12.0][i % 5], between(mallBounds.minZ, mallBounds.maxZ));
    if (i % 25 === 0) dir.set(0, i % 50 === 0 ? -1 : 1, 0);
    else dir.set(between(-1, 1), between(-0.6, 0.6), between(-1, 1)).normalize();
    const range = between(5, 90);
    const a = castShot(origin, dir, range, g.colliders, []);
    const b = castShot(origin, dir, range, plain, []);
    assert.ok(Math.abs(a.distance - b.distance) < 1e-6, `ray ${i}: dist ${a.distance} vs ${b.distance}`);
    assert.equal(a.worldHit?.box ?? null, b.worldHit?.box ?? null, `ray ${i}: hit box mismatch`);
    if (a.worldHit) {
      hits++;
      assert.ok(a.point.distanceTo(b.point) < 1e-5, `ray ${i}: point mismatch`);
      assert.deepEqual(a.normal.toArray(), b.normal.toArray(), `ray ${i}: normal mismatch`);
    }
    ray.set(origin, dir);
    const anyA = !!raycastColliders(g.colliders, ray, range, hitA, { ignoreShots: true, anyHit: true });
    const anyB = !!raycastColliders(plain, ray, range, hitB, { ignoreShots: true, anyHit: true });
    assert.equal(anyA, anyB, `ray ${i}: anyHit mismatch`);
  }
  assert.ok(hits > 500, `tested ${hits} wall hits`);

  // 500 random XZ columns: boxesAtXZ must contain every collider whose XZ footprint covers (x, z).
  for (let i = 0; i < 500; i++) {
    const x = between(mallBounds.minX, mallBounds.maxX);
    const z = between(mallBounds.minZ, mallBounds.maxZ);
    const y = [0.2, 1.8, 6.5, 11.6][i % 4];
    const floorFrom = (list: readonly THREE.Box3[]) => {
      let best = -Infinity;
      for (const b of list) if (b.max.y <= y + 0.2 && b.max.y > best && b.min.x <= x && b.max.x >= x && b.min.z <= z && b.max.z >= z) best = b.max.y;
      return best;
    };
    assert.equal(floorFrom(boxesAtXZ(g.colliders, x, z)), floorFrom(plain), `column ${i} floor mismatch`);
  }
});

// Reference linear wallBetween matching src/zombies/navigation.ts verbatim.
function referenceWallBetween(colliders: readonly THREE.Box3[], x0: number, z0: number, x1: number, z1: number, yLow: number, yHigh: number): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  for (let n = 0; n < colliders.length; n++) {
    const box = colliders[n];
    if (box.max.y <= yLow || box.min.y >= yHigh) continue;
    if (x0 >= box.min.x && x0 <= box.max.x && z0 >= box.min.z && z0 <= box.max.z) continue;
    let t0 = 0;
    let t1 = 1;
    if (Math.abs(dx) < 1e-9) {
      if (x0 < box.min.x || x0 > box.max.x) continue;
    } else {
      const a = (box.min.x - x0) / dx;
      const b = (box.max.x - x0) / dx;
      t0 = Math.max(t0, a > b ? b : a);
      t1 = Math.min(t1, a > b ? a : b);
      if (t0 > t1) continue;
    }
    if (Math.abs(dz) < 1e-9) {
      if (z0 < box.min.z || z0 > box.max.z) continue;
    } else {
      const a = (box.min.z - z0) / dz;
      const b = (box.max.z - z0) / dz;
      t0 = Math.max(t0, a > b ? b : a);
      t1 = Math.min(t1, a > b ? a : b);
      if (t0 > t1) continue;
    }
    if (t0 <= t1) return true;
  }
  return false;
}

test('raycastColliders skipBox matches the plain linear loop with and without the grid', () => {
  const { g } = headlessGame();
  warm(g.colliders);
  assert.ok((g.colliders as GridList).grid?.usable);
  const plain = plainCopy(g.colliders);
  const skipped = new Set(g.colliders.filter((_, i) => i % 2 === 0));
  const skipBox = (box: THREE.Box3) => skipped.has(box);

  const random = seeded(2027);
  const between = (a: number, b: number) => a + (b - a) * random();
  const ray = new THREE.Ray();
  const hitA = new THREE.Vector3();
  const hitB = new THREE.Vector3();
  let bypassed = 0;

  for (let i = 0; i < 600; i++) {
    ray.origin.set(between(mallBounds.minX, mallBounds.maxX), [0.3, 1.5, 4.0, 7.2][i % 4], between(mallBounds.minZ, mallBounds.maxZ));
    ray.direction.set(between(-1, 1), between(-0.4, 0.4), between(-1, 1)).normalize();
    const range = between(5, 80);
    const full = raycastColliders(g.colliders, ray, range, hitA);
    const a = raycastColliders(g.colliders, ray, range, hitA, { skipBox });
    const b = raycastColliders(plain, ray, range, hitB, { skipBox });
    assert.equal(a?.box ?? null, b?.box ?? null, `ray ${i}: skipBox hit box mismatch`);
    if (a && b) {
      assert.ok(Math.abs(a.distance - b.distance) < 1e-6, `ray ${i}: skipBox distance mismatch`);
      assert.ok(hitA.distanceTo(hitB) < 1e-5, `ray ${i}: skipBox point mismatch`);
    }
    if (full && skipped.has(full.box)) {
      assert.notEqual(a?.box ?? null, full.box, `ray ${i}: skipped box was hit`);
      bypassed++;
    }
    const anyA = raycastColliders(g.colliders, ray, range, null, { skipBox, ignoreShots: true, anyHit: true });
    const anyB = raycastColliders(plain, ray, range, null, { skipBox, ignoreShots: true, anyHit: true });
    assert.equal(!!anyA, !!anyB, `ray ${i}: skipBox anyHit mismatch`);
  }
  assert.ok(bypassed > 50, `expected skipped boxes to be bypassed (${bypassed})`);

  // Fallback short list (below minBoxes, no grid).
  const wallA = new THREE.Box3(new THREE.Vector3(-2, 0, -5), new THREE.Vector3(2, 3, -4));
  const wallB = new THREE.Box3(new THREE.Vector3(-2, 0, -9), new THREE.Vector3(2, 3, -8));
  const short = [wallA, wallB];
  const shortRay = new THREE.Ray(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  assert.equal(raycastColliders(short, shortRay, 20, null)?.box, wallA);
  assert.equal(raycastColliders(short, shortRay, 20, null, { skipBox: (box) => box === wallA })?.box, wallB);
  assert.equal(raycastColliders(short, shortRay, 20, null, { skipBox: () => true }), null);
});

test('segmentBlocked2D is identical to reference wallBetween across random, axis-aligned, out-of-grid and real mall segments', () => {
  const { g } = headlessGame();
  warm(g.colliders);
  assert.ok((g.colliders as GridList).grid?.usable);
  const plain = plainCopy(g.colliders);
  const random = seeded(909);
  const between = (a: number, b: number) => a + (b - a) * random();
  let blockedCount = 0;

  // 1) 2,000 random segments across the real mall (plus some starting/ending outside).
  for (let i = 0; i < 2000; i++) {
    const pad = i % 5 === 0 ? 35 : 0;
    const x0 = between(mallBounds.minX - pad, mallBounds.maxX + pad);
    const z0 = between(mallBounds.minZ - pad, mallBounds.maxZ + pad);
    const x1 = between(mallBounds.minX - pad, mallBounds.maxX + pad);
    const z1 = between(mallBounds.minZ - pad, mallBounds.maxZ + pad);
    const yLow = [0.1, 1.0, 6.4, 11.5][i % 4];
    const yHigh = yLow + [1.2, 1.8, 3.0][i % 3];
    const ref = referenceWallBetween(g.colliders, x0, z0, x1, z1, yLow, yHigh);
    const gridRes = segmentBlocked2D(g.colliders, x0, z0, x1, z1, yLow, yHigh);
    const plainRes = segmentBlocked2D(plain, x0, z0, x1, z1, yLow, yHigh);
    assert.equal(gridRes, ref, `random segment ${i} grid vs ref mismatch`);
    assert.equal(plainRes, ref, `random segment ${i} plain vs ref mismatch`);
    if (ref) blockedCount++;
  }
  assert.ok(blockedCount > 400, `tested ${blockedCount} blocked mall segments`);

  // 2) Zero-length, tiny (< 1e-9), axis-aligned, and out-of-grid edge cases on the real mall.
  const grid = (g.colliders as GridList).grid! as unknown as { minX: number; maxX: number; minZ: number; maxZ: number };
  const edgeSegments = [
    // Zero-length in open space and inside a known collider
    [0, 0, 0, 0, 0.1, 2.0],
    [g.colliders[0].min.x + 0.05, g.colliders[0].min.z + 0.05, g.colliders[0].min.x + 0.05, g.colliders[0].min.z + 0.05, g.colliders[0].min.y - 1, g.colliders[0].max.y + 1],
    // Sub-epsilon dx / dz
    [0, 2, 5e-10, 2, 0.1, 2.0],
    [0, 2, 5e-10, 14, 0.1, 2.0],
    [0, 2, 20, 2 + 5e-10, 0.1, 2.0],
    // Strictly axis-aligned
    [-10, 2, 30, 2, 0.2, 1.8],
    [20, -15, 20, 25, 0.2, 1.8],
    [20, 25, 20, -15, 6.4, 8.2],
    // Out-of-grid on same side
    [grid.minX - 20, grid.minZ - 20, grid.minX - 5, grid.maxZ + 20, 0.1, 2.0],
    [grid.maxX + 5, 0, grid.maxX + 20, 0, 0.1, 2.0],
    // Crossing entire grid from outside to outside
    [grid.minX - 15, 2, grid.maxX + 15, 2, 0.2, 1.8],
    [20, grid.minZ - 15, 20, grid.maxZ + 15, 0.2, 1.8],
    [grid.minX - 15, grid.minZ - 15, grid.maxX + 15, grid.maxZ + 15, 0.2, 1.8],
    // Outside -> inside and inside -> outside
    [grid.minX - 15, 5, 5, 5, 0.2, 1.8],
    [5, 5, grid.maxX + 15, 5, 0.2, 1.8],
    // Starting on exact grid boundaries
    [grid.minX, grid.minZ, grid.maxX, grid.maxZ, 0.2, 1.8],
    [grid.maxX, grid.maxZ, grid.minX, grid.minZ, 0.2, 1.8],
  ];
  for (let i = 0; i < edgeSegments.length; i++) {
    const [x0, z0, x1, z1, yLow, yHigh] = edgeSegments[i];
    const ref = referenceWallBetween(g.colliders, x0, z0, x1, z1, yLow, yHigh);
    assert.equal(segmentBlocked2D(g.colliders, x0, z0, x1, z1, yLow, yHigh), ref, `edge segment ${i} grid vs ref`);
    assert.equal(segmentBlocked2D(plain, x0, z0, x1, z1, yLow, yHigh), ref, `edge segment ${i} plain vs ref`);
  }

  // 3) Synthetic multi-cell slab + start-inside-wall + wall-behind case.
  const synth: GridList = [];
  for (let i = 0; i < 60; i++) {
    const x = (i % 10) * 3 - 15;
    const z = Math.floor(i / 10) * 3 - 9;
    synth.push(new THREE.Box3(new THREE.Vector3(x, -4, z), new THREE.Vector3(x + 0.1, -3.5, z + 0.1)));
  }
  synth.push(new THREE.Box3(new THREE.Vector3(-6, 0, -6), new THREE.Vector3(6, 3, 6))); // spans many cells
  synth.push(new THREE.Box3(new THREE.Vector3(10, 0, -2), new THREE.Vector3(11, 3, 2))); // second wall behind
  warm(synth);
  assert.ok(synth.grid?.usable);
  // Segment entirely inside the big slab -> false (start-inside skips it).
  assert.equal(segmentBlocked2D(synth, 0, 0, 5, 0, 0.1, 2.0), false);
  // Starting inside slab, ending past the second wall -> true (second wall blocks).
  assert.equal(segmentBlocked2D(synth, 0, 0, 12, 0, 0.1, 2.0), true);
  // Outside to outside crossing slab -> true.
  assert.equal(segmentBlocked2D(synth, -20, 0, 0, 0, 0.1, 2.0), true);
  // Above slab's y range -> false.
  assert.equal(segmentBlocked2D(synth, -20, 0, 20, 0, 3.0, 5.0), false);
  // Below slab's y range -> false.
  assert.equal(segmentBlocked2D(synth, -20, 0, 20, 0, -2.0, 0.0), false);
});
