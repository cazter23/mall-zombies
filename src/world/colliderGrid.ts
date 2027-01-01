// =============================================================================
// COLLIDER GRID (performance): the boxes near a point, without reading the whole collider list.
// world/collision.ts used to test every box (about 670 in the mall) for every body, several times a tick: a third of a
// late round's tick. The list is sorted once into a grid on the ground plane; each cell lists, IN THE LIST'S OWN ORDER,
// every box whose footprint comes within `reach` of the cell, so one cell's list holds every box a body in that cell could
// touch. Reading that list gives exactly the result of reading them all (the boxes left out are too far to matter, and the
// order of the rest is unchanged), which tests/colliderGrid.test.js checks against the plain loop.
//
//   const cell = cellFor(colliders, x, z, radius)   -> { boxes, order } or null (null = read the whole list)
//   covers(cell, x, z, radius)                      still good for a body that has been pushed to (x, z)?
//   indexAfter(cell.order, n)                       where to carry on in a cell's list after list index n
//   checkColliderGrid(colliders)                    once a tick (game/createGame.js): a box moved without being marked?
//
// WHEN IT IS REBUILT: when the list's length or version changes (world/collision.ts markCollidersChanged: a shutter opening,
// a barrier). A box that is moved in place without a mark is caught by checkColliderGrid at the next tick, which compares
// every box with what the grid was built from. `colliders.noGrid = true` switches it off for that list (the tests' reference).
// Numbers: config/performance.ts collisionGrid.
// =============================================================================

import type * as THREE from 'three';
import type { ColliderList, VaultCollider } from './collision.ts';
import { perf } from '../config/performance.ts';

export type { ColliderList, VaultCollider };

/** A spatial-grid cell: the colliders overlapping it (in list order) and the reach around it. */
export interface ColliderCell {
  boxes: VaultCollider[];
  order: number[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The state kept from the last asks, so a list is only sorted once it has been queried often enough. */
export interface GridQueryState {
  count: number;
  version: number;
  times: number;
}

/** A usable grid: the collider boxes sorted into ground-plane cells. */
export interface ColliderGrid {
  count: number;
  version: number;
  snapshot: Float64Array;
  usable: true;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  cols: number;
  rows: number;
  cellSize: number;
  cells: ColliderCell[];
  stamp: Uint32Array;
  stampGen: number;
}

/** A grid that could not be built (the list is read whole instead). */
export interface DisabledColliderGrid {
  count: number;
  version: number;
  snapshot: Float64Array;
  usable: false;
}

export type StoredColliderGrid = ColliderGrid | DisabledColliderGrid;

/** The shared collider list plus the grid state and opt-out flag used by this module. */
export interface GridColliderList extends ColliderList {
  noGrid?: boolean;
  grid?: StoredColliderGrid | null;
  gridAsked?: GridQueryState;
  gridStale?: number;
}

/** Optional filters for raycastColliders. */
export interface RaycastOptions {
  ignoreShots?: boolean;
  skipContainingOrigin?: boolean;
  skipBox?: ((box: VaultCollider) => boolean) | null;
  anyHit?: boolean;
}

/** The nearest hit result from raycastColliders (a point is written to outPoint when supplied). */
export interface ColliderRaycastHit {
  box: VaultCollider;
  distance: number;
  point: THREE.Vector3 | null;
}

/** The first blocker result from raycastColliders with anyHit: true. */
export interface ColliderRaycastAnyHit {
  box: VaultCollider;
  distance: number;
}

export type ColliderRaycastResult = ColliderRaycastHit | ColliderRaycastAnyHit;

interface MutablePoint {
  x: number;
  y: number;
  z: number;
}

const EPS = 1e-6;
const same = (a: number, b: number): boolean => a === b || (a !== a && b !== b); // (NaN counts as unchanged NaN)

function build(colliders: GridColliderList): StoredColliderGrid {
  const { cellSize, reach, maxCells } = perf.collisionGrid;
  const count = colliders.length;
  const version = colliders.version ?? 0;
  const snapshot = new Float64Array(count * 6);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const { min, max } = colliders[i];
    snapshot.set([min.x, min.y, min.z, max.x, max.y, max.z], i * 6);
    if (!(min.x <= max.x && min.z <= max.z)) continue; // (an empty box touches nothing)
    if (min.x < minX) minX = min.x;
    if (max.x > maxX) maxX = max.x;
    if (min.z < minZ) minZ = min.z;
    if (max.z > maxZ) maxZ = max.z;
  }
  const grid: DisabledColliderGrid = { count, version, snapshot, usable: false };
  minX -= reach; minZ -= reach; maxX += reach; maxZ += reach;
  const cols = Math.ceil((maxX - minX) / cellSize), rows = Math.ceil((maxZ - minZ) / cellSize);
  if (!(cols >= 1 && rows >= 1 && cols * rows <= maxCells)) return grid; // (nothing to sort, or spread too wide: read the list whole)

  const cells: ColliderCell[] = new Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = minX + c * cellSize, z0 = minZ + r * cellSize;
      // (x0..z1: where a body's whole footprint must lie for this cell's list to be complete for it)
      cells[r * cols + c] = { boxes: [], order: [], x0: x0 - reach, x1: x0 + cellSize + reach, z0: z0 - reach, z1: z0 + cellSize + reach };
    }
  }
  const clamp = (v: number, hi: number): number => Math.max(0, Math.min(hi, v));
  for (let i = 0; i < count; i++) {
    const { min, max } = colliders[i];
    if (!(min.x <= max.x && min.z <= max.z)) continue;
    const c0 = clamp(Math.floor((min.x - reach - EPS - minX) / cellSize), cols - 1);
    const c1 = clamp(Math.floor((max.x + reach + EPS - minX) / cellSize), cols - 1);
    const r0 = clamp(Math.floor((min.z - reach - EPS - minZ) / cellSize), rows - 1);
    const r1 = clamp(Math.floor((max.z + reach + EPS - minZ) / cellSize), rows - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = cells[r * cols + c];
        cell.boxes.push(colliders[i]); // (boxes are visited in list order, so every cell's list is in list order)
        cell.order.push(i);
      }
    }
  }
  return {
    count,
    version,
    snapshot,
    usable: true,
    minX,
    minZ,
    maxX: minX + cols * cellSize,
    maxZ: minZ + rows * cellSize,
    cols,
    rows,
    cellSize,
    cells,
    stamp: new Uint32Array(count),
    stampGen: 0,
  };
}

/** The grid for this list, built or rebuilt if the list changed; null while the list is read whole. */
function gridOf(colliders: GridColliderList): ColliderGrid | null {
  const cfg = perf.collisionGrid;
  if (colliders.noGrid || colliders.length < cfg.minBoxes) return null;
  const version = colliders.version ?? 0;
  const grid = colliders.grid;
  if (grid && grid.count === colliders.length && grid.version === version) return grid.usable ? grid : null;
  // A changed (or new) list: sort it once it has been asked a few times in this state.
  const asked = colliders.gridAsked;
  if (!asked || asked.count !== colliders.length || asked.version !== version) {
    colliders.gridAsked = { count: colliders.length, version, times: 1 };
    return null;
  }
  if (++asked.times < cfg.buildAfterQueries) return null;
  const built = build(colliders);
  colliders.grid = built;
  return built.usable ? built : null;
}

/**
 * The cell whose list holds every box a body of `radius` at (x, z) can touch: { boxes, order } (order[i] = boxes[i]'s
 * index in the full list), or null when the whole list has to be read (no grid, off the grid, a body wider than `reach`).
 */
export function cellFor(colliders: GridColliderList, x: number, z: number, radius: number): ColliderCell | null {
  const grid = gridOf(colliders);
  if (!grid) return null;
  const c = Math.floor((x - grid.minX) / grid.cellSize), r = Math.floor((z - grid.minZ) / grid.cellSize);
  if (!(c >= 0 && c < grid.cols && r >= 0 && r < grid.rows)) return null; // (off the grid, or NaN)
  const cell = grid.cells[r * grid.cols + c];
  return covers(cell, x, z, radius) ? cell : null;
}

/** Is this cell's list still complete for a body of `radius` at (x, z)? */
export function covers(cell: ColliderCell, x: number, z: number, radius: number): boolean {
  return x - radius >= cell.x0 && x + radius <= cell.x1 && z - radius >= cell.z0 && z + radius <= cell.z1;
}

/** The position in a cell's `order` of the first box that comes after list index `n`. */
export function indexAfter(order: readonly number[], n: number): number {
  let i = 0;
  while (i < order.length && order[i] <= n) i++;
  return i;
}

/**
 * The boxes whose XZ footprint can cover point (x, z), in collider list order.
 * Falls back to the full collider list when no grid is active or (x, z) is outside the grid.
 */
export function boxesAtXZ(colliders: GridColliderList, x: number, z: number): VaultCollider[] {
  const cell = cellFor(colliders, x, z, 0);
  return cell ? cell.boxes : colliders;
}

const rayScratch: MutablePoint = { x: 0, y: 0, z: 0 };

// Exact ray-AABB intersection matching THREE.Ray.intersectBox, returning t >= 0 (or -1 if missed) without allocations.
function intersectRayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, box: VaultCollider, outPoint: MutablePoint | null): number {
  let tmin, tmax, tymin, tymax, tzmin, tzmax;
  const invx = 1 / dx;
  if (invx >= 0) {
    tmin = (box.min.x - ox) * invx;
    tmax = (box.max.x - ox) * invx;
  } else {
    tmin = (box.max.x - ox) * invx;
    tmax = (box.min.x - ox) * invx;
  }
  const invy = 1 / dy;
  if (invy >= 0) {
    tymin = (box.min.y - oy) * invy;
    tymax = (box.max.y - oy) * invy;
  } else {
    tymin = (box.max.y - oy) * invy;
    tymax = (box.min.y - oy) * invy;
  }
  if (tmin > tymax || tymin > tmax) return -1;
  if (tymin > tmin || isNaN(tmin)) tmin = tymin;
  if (tymax < tmax || isNaN(tmax)) tmax = tymax;
  const invz = 1 / dz;
  if (invz >= 0) {
    tzmin = (box.min.z - oz) * invz;
    tzmax = (box.max.z - oz) * invz;
  } else {
    tzmin = (box.max.z - oz) * invz;
    tzmax = (box.min.z - oz) * invz;
  }
  if (tmin > tzmax || tzmin > tmax) return -1;
  if (tzmin > tmin || isNaN(tmin)) tmin = tzmin;
  if (tzmax < tmax || isNaN(tmax)) tmax = tzmax;
  if (tmax < 0) return -1;
  const t = tmin >= 0 ? tmin : tmax;
  if (outPoint) {
    outPoint.x = ox + dx * t;
    outPoint.y = oy + dy * t;
    outPoint.z = oz + dz * t;
  }
  return t;
}

/**
 * Raycast against `colliders` using a 2D Amanatides-Woo DDA traversal over the collision grid.
 * Returns the nearest hit `{ box, distance, point }` (matching the plain linear loop, including tie-breaking by
 * collider list order), or `null` if nothing is hit within `maxDist`.
 * With `anyHit: true`, returns `{ box, distance }` on the first blocker strictly closer than `maxDist`.
 */
export function raycastColliders(
  colliders: GridColliderList,
  ray: THREE.Ray,
  maxDist: number,
  outPoint: THREE.Vector3 | null,
  options: RaycastOptions & { anyHit: true },
): ColliderRaycastAnyHit | null;
export function raycastColliders(
  colliders: GridColliderList,
  ray: THREE.Ray,
  maxDist: number,
  outPoint?: THREE.Vector3 | null,
  options?: RaycastOptions & { anyHit?: false },
): ColliderRaycastHit | null;
export function raycastColliders(
  colliders: GridColliderList,
  ray: THREE.Ray,
  maxDist: number,
  outPoint?: THREE.Vector3 | null,
  options?: RaycastOptions,
): ColliderRaycastResult | null;
export function raycastColliders(colliders: GridColliderList, ray: THREE.Ray, maxDist: number, outPoint: THREE.Vector3 | null = null, {
  ignoreShots = false,
  skipContainingOrigin = true,
  skipBox = null,
  anyHit = false,
}: RaycastOptions = {}): ColliderRaycastResult | null {
  const ox = ray.origin.x, oy = ray.origin.y, oz = ray.origin.z;
  const dx = ray.direction.x, dy = ray.direction.y, dz = ray.direction.z;
  const grid = gridOf(colliders);
  if (!grid) {
    let bestBox: VaultCollider | null = null;
    let bestDist = maxDist;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (ignoreShots && box.ignoreShots) continue;
      if (skipBox && skipBox(box)) continue;
      if (skipContainingOrigin && ox >= box.min.x && ox <= box.max.x && oy >= box.min.y && oy <= box.max.y && oz >= box.min.z && oz <= box.max.z) continue;
      const t = intersectRayBox(ox, oy, oz, dx, dy, dz, box, rayScratch);
      if (t >= 0 && t < bestDist) {
        if (anyHit) return { box, distance: t };
        bestDist = t;
        bestBox = box;
        if (outPoint) outPoint.set(rayScratch.x, rayScratch.y, rayScratch.z);
      }
    }
    return bestBox ? { box: bestBox, distance: bestDist, point: outPoint } : null;
  }

  // Intersect ray with the grid's XZ rectangle to find [tStart, tEnd] within [0, maxDist].
  let tStart = 0;
  let tEnd = maxDist;
  if (dx === 0) {
    if (ox < grid.minX || ox > grid.maxX) return null;
  } else {
    const inv = 1 / dx;
    let a = (grid.minX - ox) * inv;
    let b = (grid.maxX - ox) * inv;
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (a > tStart) tStart = a;
    if (b < tEnd) tEnd = b;
    if (tStart > tEnd) return null;
  }
  if (dz === 0) {
    if (oz < grid.minZ || oz > grid.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let a = (grid.minZ - oz) * inv;
    let b = (grid.maxZ - oz) * inv;
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (a > tStart) tStart = a;
    if (b < tEnd) tEnd = b;
    if (tStart > tEnd) return null;
  }

  const cs = grid.cellSize;
  const cols = grid.cols;
  const rows = grid.rows;
  const cells = grid.cells;
  const stamp = grid.stamp;
  let gen = (grid.stampGen + 1) >>> 0;
  if (gen === 0) { stamp.fill(0); gen = 1; }
  grid.stampGen = gen;

  let c = Math.floor((ox + dx * tStart - grid.minX) / cs);
  let r = Math.floor((oz + dz * tStart - grid.minZ) / cs);
  if (c < 0) c = 0; else if (c >= cols) c = cols - 1;
  if (r < 0) r = 0; else if (r >= rows) r = rows - 1;

  const stepC = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
  const stepR = dz > 0 ? 1 : (dz < 0 ? -1 : 0);
  const tDeltaX = dx !== 0 ? Math.abs(cs / dx) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(cs / dz) : Infinity;
  let tMaxX = dx !== 0 ? ((grid.minX + (c + (dx > 0 ? 1 : 0)) * cs) - ox) / dx : Infinity;
  let tMaxZ = dz !== 0 ? ((grid.minZ + (r + (dz > 0 ? 1 : 0)) * cs) - oz) / dz : Infinity;

  let bestBox: VaultCollider | null = null;
  let bestDist = maxDist;
  let bestOrder = Infinity;
  let tCurrent = tStart;

  for (;;) {
    const cell = cells[r * cols + c];
    const boxes = cell.boxes;
    const order = cell.order;
    for (let k = 0; k < boxes.length; k++) {
      const idx = order[k];
      if (stamp[idx] === gen) continue;
      stamp[idx] = gen;
      const box = boxes[k];
      if (ignoreShots && box.ignoreShots) continue;
      if (skipBox && skipBox(box)) continue;
      if (skipContainingOrigin && ox >= box.min.x && ox <= box.max.x && oy >= box.min.y && oy <= box.max.y && oz >= box.min.z && oz <= box.max.z) continue;
      const t = intersectRayBox(ox, oy, oz, dx, dy, dz, box, rayScratch);
      if (t >= 0 && (t < bestDist || (t === bestDist && idx < bestOrder))) {
        if (anyHit && t < maxDist) return { box, distance: t };
        if (t < maxDist) {
          bestDist = t;
          bestOrder = idx;
          bestBox = box;
          if (outPoint) outPoint.set(rayScratch.x, rayScratch.y, rayScratch.z);
        }
      }
    }

    if (stepC === 0 && stepR === 0) break;
    if (tMaxX < tMaxZ) {
      tCurrent = tMaxX;
      if (tCurrent > tEnd || tCurrent > bestDist + EPS) break;
      c += stepC;
      if (c < 0 || c >= cols) break;
      tMaxX += tDeltaX;
    } else {
      tCurrent = tMaxZ;
      if (tCurrent > tEnd || tCurrent > bestDist + EPS) break;
      r += stepR;
      if (r < 0 || r >= rows) break;
      tMaxZ += tDeltaZ;
    }
  }

  return bestBox ? { box: bestBox, distance: bestDist, point: outPoint } : null;
}

// Exact 2D XZ slab intersection matching zombies/navigation.ts wallBetween.
function segmentHitsBox2D(
  x0: number,
  z0: number,
  dx: number,
  dz: number,
  yLow: number,
  yHigh: number,
  box: VaultCollider,
): boolean {
  if (box.max.y <= yLow || box.min.y >= yHigh) return false; // floors, or overhead
  if (x0 >= box.min.x && x0 <= box.max.x && z0 >= box.min.z && z0 <= box.max.z) return false; // starting inside
  let t0 = 0;
  let t1 = 1;
  // x
  if (Math.abs(dx) < 1e-9) {
    if (x0 < box.min.x || x0 > box.max.x) return false;
  } else {
    const a = (box.min.x - x0) / dx;
    const b = (box.max.x - x0) / dx;
    t0 = Math.max(t0, a > b ? b : a);
    t1 = Math.min(t1, a > b ? a : b);
    if (t0 > t1) return false;
  }
  // z
  if (Math.abs(dz) < 1e-9) {
    if (z0 < box.min.z || z0 > box.max.z) return false;
  } else {
    const a = (box.min.z - z0) / dz;
    const b = (box.max.z - z0) / dz;
    t0 = Math.max(t0, a > b ? b : a);
    t1 = Math.min(t1, a > b ? a : b);
    if (t0 > t1) return false;
  }
  return t0 <= t1;
}

/**
 * Does any solid collider overlapping vertical band `(yLow, yHigh)` intersect the 2D XZ segment `(x0, z0) -> (x1, z1)`?
 * Uses the 2D DDA grid with stamp deduplication when active (falling back to a linear loop otherwise),
 * with semantics identical to `wallBetween` in `zombies/navigation.ts`.
 */
export function segmentBlocked2D(
  colliders: GridColliderList,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  yLow: number,
  yHigh: number,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const grid = gridOf(colliders);
  if (!grid || !Number.isFinite(x0) || !Number.isFinite(z0) || !Number.isFinite(x1) || !Number.isFinite(z1)) {
    for (let i = 0; i < colliders.length; i++) {
      if (segmentHitsBox2D(x0, z0, dx, dz, yLow, yHigh, colliders[i])) return true;
    }
    return false;
  }

  const tinyX = Math.abs(dx) < 1e-9;
  const tinyZ = Math.abs(dz) < 1e-9;
  if (tinyX && tinyZ) return false;

  // Clip segment parameter t in [0, 1] to the grid's XZ rectangle.
  let tStart = 0;
  let tEnd = 1;
  if (tinyX) {
    if (x0 < grid.minX || x0 > grid.maxX) return false;
  } else {
    const inv = 1 / dx;
    let a = (grid.minX - x0) * inv;
    let b = (grid.maxX - x0) * inv;
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (a > tStart) tStart = a;
    if (b < tEnd) tEnd = b;
    if (tStart > tEnd) return false;
  }
  if (tinyZ) {
    if (z0 < grid.minZ || z0 > grid.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let a = (grid.minZ - z0) * inv;
    let b = (grid.maxZ - z0) * inv;
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (a > tStart) tStart = a;
    if (b < tEnd) tEnd = b;
    if (tStart > tEnd) return false;
  }

  const cs = grid.cellSize;
  const cols = grid.cols;
  const rows = grid.rows;
  const cells = grid.cells;
  const stamp = grid.stamp;
  let gen = (grid.stampGen + 1) >>> 0;
  if (gen === 0) { stamp.fill(0); gen = 1; }
  grid.stampGen = gen;

  let c = Math.floor((x0 + dx * tStart - grid.minX) / cs);
  let r = Math.floor((z0 + dz * tStart - grid.minZ) / cs);
  if (c < 0) c = 0; else if (c >= cols) c = cols - 1;
  if (r < 0) r = 0; else if (r >= rows) r = rows - 1;

  const stepC = tinyX ? 0 : (dx > 0 ? 1 : -1);
  const stepR = tinyZ ? 0 : (dz > 0 ? 1 : -1);
  const tDeltaX = stepC !== 0 ? Math.abs(cs / dx) : Infinity;
  const tDeltaZ = stepR !== 0 ? Math.abs(cs / dz) : Infinity;
  let tMaxX = stepC !== 0 ? ((grid.minX + (c + (stepC > 0 ? 1 : 0)) * cs) - x0) / dx : Infinity;
  let tMaxZ = stepR !== 0 ? ((grid.minZ + (r + (stepR > 0 ? 1 : 0)) * cs) - z0) / dz : Infinity;

  for (;;) {
    const cell = cells[r * cols + c];
    const boxes = cell.boxes;
    const order = cell.order;
    for (let k = 0; k < boxes.length; k++) {
      const idx = order[k];
      if (stamp[idx] === gen) continue;
      stamp[idx] = gen;
      if (segmentHitsBox2D(x0, z0, dx, dz, yLow, yHigh, boxes[k])) return true;
    }

    if (stepC === 0 && stepR === 0) break;
    if (tMaxX < tMaxZ) {
      if (tMaxX > tEnd + EPS) break;
      c += stepC;
      if (c < 0 || c >= cols) break;
      tMaxX += tDeltaX;
    } else {
      if (tMaxZ > tEnd + EPS) break;
      r += stepR;
      if (r < 0 || r >= rows) break;
      tMaxZ += tDeltaZ;
    }
  }

  return false;
}

/**
 * Once a tick: has a box been moved in place since the grid was built (nothing does today; the rule is add / remove and
 * markCollidersChanged)? Then the grid is dropped and built again. Returns true if it was stale.
 */
export function checkColliderGrid(colliders: GridColliderList): boolean {
  const grid = colliders.grid;
  if (!grid || grid.count !== colliders.length) return false; // (none yet, or the length check will rebuild it anyway)
  const s = grid.snapshot;
  for (let i = 0, k = 0; i < grid.count; i++, k += 6) {
    const { min, max } = colliders[i];
    if (!(same(s[k], min.x) && same(s[k + 1], min.y) && same(s[k + 2], min.z) && same(s[k + 3], max.x) && same(s[k + 4], max.y) && same(s[k + 5], max.z))) {
      colliders.grid = null;
      colliders.gridStale = (colliders.gridStale ?? 0) + 1; // (counted, so a test can say nothing moves a box unmarked)
      return true;
    }
  }
  return false;
}
