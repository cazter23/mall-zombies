// =============================================================================
// HITSCAN
// One instant ray from the eye along the aim direction. Returns the closest
// thing it hits: a world box (wall, floor, prop) or a shootable's hitbox.
// A piercing shot (maxTargets > 1, e.g. the Nail Gun) goes on through up to that
// many shootables in a line, still stopped by the first wall.
//
// A "shootable" is anything that can take hits (practice dummies now, zombies
// later). It must provide:
//   hitboxes: [{ box: THREE.Box3, part: 'head' | 'body' }]  (world space)
//     Optional localBox and toLocal/toWorld matrices give a rotated part an exact box for shots.
//   isAlive: boolean                                         (dead ones are skipped)
//   takeHit({ damage, part, point }) -> { killed: boolean }
//   splatColors: [hex, ...]                                  (particle colors when hit)
// =============================================================================

import * as THREE from 'three';
import { raycastColliders } from '../world/colliderGrid.js';
import type { ColliderList } from '../player/vault.ts';
import type { HitPart } from './gunStats.ts';

/** One world-space hitbox on a shootable. */
export interface TargetHitbox {
  box: THREE.Box3;
  part: HitPart;
  localBox?: THREE.Box3 | null;
  toLocal?: THREE.Matrix4;
  toWorld?: THREE.Matrix4;
}

/** What a shootable's takeHit receives. */
export interface TargetHitInput {
  damage: number;
  part: HitPart;
  point?: THREE.Vector3 | null;
  direction?: THREE.Vector3 | { x: number; y: number; z: number } | null;
  melee?: boolean;
  source?: string;
  weaponId?: string | null;
  impact?: unknown;
  distance?: number | null;
  bounces?: number | null;
  projectile?: number | null;
  returnHit?: boolean;
  mechanic?: boolean;
  [key: string]: unknown;
}

/** What a shootable's takeHit reports back. */
export interface TargetHitResult {
  killed: boolean;
  feedback?: string;
}

/** Anything that can be hit by a shot (a zombie, a dummy, a sign or Sunny). */
export interface ShootableTarget {
  isAlive: boolean;
  hitboxes: readonly TargetHitbox[];
  takeHit?(hit: TargetHitInput): TargetHitResult;
  splatColors?: readonly number[];
}

/** One shootable hit along a shot ray. */
export interface HitscanHit {
  target: ShootableTarget;
  part: HitPart;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
}

/** A real world collider hit by a shot. */
export interface HitscanWorldHit {
  box: THREE.Box3;
  point: THREE.Vector3;
}

/** The complete result of castShot. */
export interface HitscanResult {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  target: ShootableTarget | null;
  part: HitPart | null;
  hits: HitscanHit[];
  end: THREE.Vector3;
  endNormal: THREE.Vector3;
  worldHit: HitscanWorldHit | null;
}

const ray = new THREE.Ray();
const localRay = new THREE.Ray();
const scratch = new THREE.Vector3();
const worldPoint = new THREE.Vector3();

/**
 * Cast one instant shot.
 *   `target`/`part`/`point` are the first thing hit (target null for walls/misses). On a
 *   complete miss, `point` is at max range and `distance` is `range`.
 *   `hits`: every shootable hit, nearest first (at most `maxTargets`, all in front of the first wall).
 *   `end`: where the shot stops (for the tracer): the last target if it ran out of pierce, else
 *   the wall / max range. `endNormal`: the wall's outward normal there.
 *   `worldHit`: { box, point } only when the ray reaches a real world collider (after any pierce),
 *   otherwise null. Cosmetic impacts use it without changing damage or target-hit accounting.
 */
export function castShot(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  range: number,
  colliders: ColliderList,
  shootables: readonly ShootableTarget[],
  maxTargets = 1,
): HitscanResult {
  ray.set(origin, direction);

  const bestPoint = new THREE.Vector3().copy(origin).addScaledVector(direction, range);
  const bestNormal = new THREE.Vector3().copy(direction).negate();
  let bestDistance = range;
  let bestTarget: ShootableTarget | null = null;
  let bestPart: HitPart | null = null;
  let wallBox: THREE.Box3 | null = null;

  // World geometry. Boxes flagged `ignoreShots` (e.g. a dummy's walk-blocker) don't stop bullets.
  const raycast = raycastColliders as (
    colliders: ColliderList,
    ray: THREE.Ray,
    maxDist: number,
    outPoint: THREE.Vector3 | null,
    options?: { ignoreShots?: boolean; skipContainingOrigin?: boolean; anyHit?: boolean },
  ) => { box: THREE.Box3; distance: number } | null;
  const wallHit = raycast(colliders, ray, range, scratch, { ignoreShots: true, skipContainingOrigin: true });
  if (wallHit) {
    wallBox = wallHit.box;
    bestDistance = wallHit.distance;
    bestPoint.copy(scratch);
    boxNormalAt(wallBox, scratch, bestNormal);
  }

  // Shootables: each one's nearest hitbox along the ray, if it's in front of the wall.
  // (Checked after walls so a wall in front of a target blocks the shot.)
  const wallDistance = bestDistance;
  const hits: HitscanHit[] = [];
  for (const target of shootables) {
    if (!target.isAlive) continue;
    let nearest: HitscanHit | null = null;
    for (const hitbox of target.hitboxes) {
      const { box, localBox, toLocal, toWorld, part } = hitbox;
      const useLocal = Boolean(localBox && toLocal && toWorld);
      const hit = useLocal
        ? localRay.copy(ray).applyMatrix4(toLocal!).intersectBox(localBox!, scratch)
        : ray.intersectBox(box, scratch);
      if (!hit) continue;
      const point = useLocal ? worldPoint.copy(hit).applyMatrix4(toWorld!) : hit;
      const d = point.distanceTo(origin);
      if (d < wallDistance && (!nearest || d < nearest.distance)) {
        nearest = { target, part, point: point.clone(), normal: new THREE.Vector3(), distance: d };
        boxNormalAt(useLocal ? localBox! : box, hit, nearest.normal);
        if (useLocal) nearest.normal.transformDirection(toWorld!);
      }
    }
    if (nearest) hits.push(nearest);
  }
  hits.sort((a, b) => a.distance - b.distance);
  if (hits.length > maxTargets) hits.length = maxTargets;

  const end = bestPoint.clone(); // wall or max range
  const endNormal = bestNormal.clone();
  if (hits.length > 0) {
    const first = hits[0];
    bestDistance = first.distance;
    bestPoint.copy(first.point);
    bestNormal.copy(first.normal);
    bestTarget = first.target;
    bestPart = first.part;
    if (hits.length === maxTargets) end.copy(hits[hits.length - 1].point); // pierce used up: stops in the last one
  }
  // Cosmetic surface metadata: null on a miss or when the shot stopped inside a target.
  const worldHit: HitscanWorldHit | null = wallBox && hits.length < maxTargets ? { box: wallBox, point: end.clone() } : null;
  return {
    point: bestPoint,
    normal: bestNormal,
    distance: bestDistance,
    target: bestTarget,
    part: bestPart,
    hits,
    end,
    endNormal, // the wall's facing at `end` (for dust puffs)
    worldHit,
  };
}

// Which face of the box is `point` on? Writes that face's outward normal (zero allocations).
function boxNormalAt(box: THREE.Box3, point: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  let minD = Math.abs(point.x - box.min.x);
  let nx = -1, ny = 0, nz = 0;
  let d = Math.abs(point.x - box.max.x);
  if (d < minD) { minD = d; nx = 1; ny = 0; nz = 0; }
  d = Math.abs(point.y - box.min.y);
  if (d < minD) { minD = d; nx = 0; ny = -1; nz = 0; }
  d = Math.abs(point.y - box.max.y);
  if (d < minD) { minD = d; nx = 0; ny = 1; nz = 0; }
  d = Math.abs(point.z - box.min.z);
  if (d < minD) { minD = d; nx = 0; ny = 0; nz = -1; }
  d = Math.abs(point.z - box.max.z);
  if (d < minD) { nx = 0; ny = 0; nz = 1; }
  return out.set(nx, ny, nz);
}
