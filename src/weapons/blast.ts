// =============================================================================
// BLAST: the explosion of a gun with `blast` in config/weapons.ts (the Bottle Rocket Bazooka). Every other gun hits what its ray or ball touches;
// a blast hurts everything around a POINT. DOM-free and pure (tests/blast.test.js), so it runs headless; playerGun.ts applies what it finds.
//
//   blastFalloff(distance, blast)       1 at the centre, blast.edgeFraction at blast.radius, 0 beyond (a straight line in between)
//   findInBlast(centre, blast, colliders, shootables)   -> [{ target, distance }], nearest first: every live ZOMBIE (a real zombie, see
//                                       zombies/targets.ts: never Sunny, signs, fans? Fans ARE zombies: they can be hurt, they just pay
//                                       nothing; never dummies) whose nearest hitbox point is within blast.radius of the centre,
//                                       with no wall between the centre and its body (a wall shields it)
//   selfBlastDamage({ eye, feetY }, centre, blast, colliders, maxHealth, multiplier)   -> what your OWN blast does to you: maxHealth x blast.self.share
//                                       x the falloff (from the nearest point of you, a line from your feet to your eye), x `multiplier` (stats.ownBlastDamage: 0 in the
//                                       Hi-Vis Vest: 0.01), never more than maxHealth x blast.self.maxShare, so it can never kill you from full health;
//                                       0 behind a wall, and 0 when it comes to less than blast.self.ignoreBelow (the vest's scratch).
// The damage each zombie takes is the gun's own maths (weapons/gunStats.ts hitDamage, with hit.blastDistance), so tiers and stats apply.
// =============================================================================

import * as THREE from 'three';
import { castShot } from './hitscan.ts';
import type { ShootableTarget } from './hitscan.ts';
import { isZombieTarget } from '../zombies/targets.ts';
import type { BlastSpec } from './gunStats.ts';
import type { ColliderList } from '../world/collision.ts';

/** One live zombie caught in a blast. */
export interface BlastResult {
  target: ShootableTarget;
  distance: number;
}

/** Alias for one blast hit. */
export type BlastHit = BlastResult;

/** The player's own position measured by a self blast. */
export interface BlastSelfTarget {
  eye: THREE.Vector3;
  feetY: number;
}

const closest = new THREE.Vector3();
const toTarget = new THREE.Vector3();
const centreOf = new THREE.Vector3();
const feet = new THREE.Vector3();

export function blastFalloff(distance: number, blast: BlastSpec): number {
  if (!(distance <= blast.radius)) return 0;
  const t = Math.max(0, distance) / blast.radius;
  return 1 + (blast.edgeFraction - 1) * t;
}

/** Distance from `point` to the nearest point of the target's hitboxes (0 inside one). */
function distanceTo(target: ShootableTarget, point: THREE.Vector3): number {
  let best = Infinity;
  for (const hitbox of target.hitboxes ?? []) {
    hitbox.box.clampPoint(point, closest);
    best = Math.min(best, closest.distanceTo(point));
  }
  return best;
}

/** Nothing solid on the straight line from `from` to `to`. */
function clearLine(from: THREE.Vector3, to: THREE.Vector3, colliders: ColliderList): boolean {
  const distance = from.distanceTo(to);
  if (distance < 1e-3) return true;
  toTarget.copy(to).sub(from).divideScalar(distance);
  return !castShot(from, toTarget, distance, colliders, []).worldHit;
}

export function findInBlast(
  centre: THREE.Vector3,
  blast: BlastSpec,
  colliders: ColliderList,
  shootables: readonly ShootableTarget[],
): BlastResult[] {
  const found: BlastResult[] = [];
  for (const target of shootables) {
    if (!target.isAlive || !isZombieTarget(target)) continue;
    const distance = distanceTo(target, centre);
    if (distance > blast.radius) continue;
    const body = (target.hitboxes.find((h) => h.part === 'body') ?? target.hitboxes[0]).box;
    if (!clearLine(centre, body.getCenter(centreOf), colliders)) continue;
    found.push({ target, distance });
  }
  return found.sort((a, b) => a.distance - b.distance);
}

export function selfBlastDamage(
  { eye, feetY }: BlastSelfTarget,
  centre: THREE.Vector3,
  blast: BlastSpec,
  colliders: ColliderList,
  maxHealth: number,
  multiplier = 1,
): number {
  const self = blast.self;
  if (!self || multiplier <= 0) return 0;
  feet.set(eye.x, Math.max(feetY, Math.min(eye.y, centre.y)), eye.z); // the nearest point of you (a rocket at your feet is measured from your feet)
  const near = feet.distanceTo(centre);
  const falloff = blastFalloff(near, blast);
  if (falloff <= 0 || !clearLine(centre, eye, colliders)) return 0;
  const damage = Math.min(maxHealth * self.share * falloff * multiplier, maxHealth * self.maxShare);
  return damage < (self.ignoreBelow ?? 0) ? 0 : damage; // (a scratch under ignoreBelow is nothing: the Hi-Vis Vest)
}
