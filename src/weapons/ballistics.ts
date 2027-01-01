// =============================================================================
// BALLISTICS (the bouncing projectile: the Tennis Ball Launcher)
//
// Every other gun is hitscan: the shot lands the instant you pull the trigger. A ball is a real thing that flies. It is lobbed, gravity bends it, and it
// BOUNCES: off walls, off the floor, off a zombie (and a zombie it hits is hit for damage, each bounce a hit). It is DOM-free and ticked at the game's
// fixed 60 Hz by createGame.js, so it runs in the headless tests; the browser side only draws what `balls.list` holds (fx/ballView.js).
//
//   balls.launch({ position, direction, projectile, damageOf, onHit, onBounce, onEnd })   throw one ball
//     projectile (the gun's `projectile` block, config/weapons.ts):
//       speed          m/s at the muzzle
//       gravity        m/s^2 (the lob)
//       restitution    how much speed a bounce keeps (0..1)
//       maxBounces     every bounce (wall, floor or zombie) counts; the ball is spent on the last
//       lifeSeconds    in the air at most this long
//       radius         m: how far off a surface it rests after a bounce
//       minSpeed       a ball that slows below this has stopped: it ends
//       rehitSeconds   the zombie it just hit is passed THROUGH for this long (no second hit, no bounce off it): the ball is sent on at the next zombie, which
//                      may be standing right behind this one, and must not hit this one again on its way out
//       seekRange      after a zombie, the ball is sent on at the nearest OTHER zombie this close and in view (0 = it only reflects)
//       homing         optional { range, coneDegrees, turnDegreesPerSecond, retargetSeconds }: it STEERS in flight (the Balloon Launcher). Every
//                      retargetSeconds (or when its target dies) it picks the nearest live zombie (zombies/targets.ts: a real zombie,
//                      never Sunny, a sign or a dummy; noRewards fans are zombies and can be sought) within
//                      `range`, inside `coneDegrees` of where it is flying and in view, and turns toward its chest, never faster than
//                      turnDegreesPerSecond; the speed is kept. No target: it flies on as it is.
//     damageOf({ part, distance }) -> damage of ONE hit on a zombie (the gun's own maths: weapons/gunStats.ts hitDamage)
//     onHit({ target, part, point, normal, killed, direction, ball })     a zombie was hit
//     onBounce({ point, normal, target, ball })                          every bounce (target null = a surface)
//     onEnd({ ball, hits })                                              the ball is spent: all the hits it made
//   createBalls({ colliders, shootables, zombies = 'hit' })
//     zombies 'hit'      a zombie the ball touches is hit for damage (the Tennis Ball Launcher)
//     zombies 'bounce'   it bounces off a zombie WITHOUT hitting it (no takeHit, no onHit, no damageOf needed): thrown equipment
//                        (game/equipment.js, a second instance `throwables`), which only does its damage where it bursts
//   balls.update(dt)    advance every ball one tick
//   balls.list          the live balls: { position, previous, velocity, bounces, age, hits }   (previous = last tick's position, for drawing)
//   balls.clear()       Play again
//
// A target is anything shootable (see hitscan.ts): { isAlive, hitboxes, takeHit }. Dead targets are skipped.
// =============================================================================

import * as THREE from 'three';
import { castShot } from './hitscan.ts';
import type { ShootableTarget, TargetHitInput, TargetHitResult } from './hitscan.ts';
import { isZombieTarget } from '../zombies/targets.ts';
import type { WeaponProjectile } from './gunStats.ts';
import type { HitPart } from './gunStats.ts';
import type { ColliderList } from '../world/collision.ts';

/** The homing block of a projectile (the Balloon Launcher). */
export interface BallisticsHoming {
  range: number;
  coneDegrees: number;
  turnDegreesPerSecond: number;
  retargetSeconds: number;
}

/** A projectile block with every field the ballistics stepper reads. */
export type BallisticsProjectile = Omit<WeaponProjectile, 'homing'> & {
  speed: number;
  gravity: number;
  restitution: number;
  maxBounces: number;
  lifeSeconds: number;
  radius: number;
  minSpeed: number;
  rehitSeconds: number;
  seekRange: number;
  homing?: BallisticsHoming | null;
};

/** What a ball passes to takeHit. */
export interface BallisticsTakeHit extends TargetHitInput {
  damage: number;
  part: HitPart;
  point: THREE.Vector3;
  direction: THREE.Vector3;
  weaponId: string | null;
  distance: number;
  bounces: number;
  projectile: number;
}

/** A shootable that can be hit by a ball. */
export interface BallisticsHitTarget extends ShootableTarget {
  type?: { id?: string; [key: string]: unknown } | null;
  isSunny?: boolean;
  isRefundSign?: boolean;
  takeHit(hit: BallisticsTakeHit): TargetHitResult;
}

/** Input to a ball's damageOf. */
export interface BallisticsDamageInput {
  part: HitPart;
  distance: number;
  target: BallisticsHitTarget;
}

export type BallisticsDamageOf = (input: BallisticsDamageInput) => number;

/** One hit a ball made, kept on the ball. */
export interface BallisticsHitRecord {
  target: BallisticsHitTarget;
  part: HitPart;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  killed: boolean;
  feedback: string;
}

/** The event passed to onHit. */
export interface BallisticsHitEvent {
  target: BallisticsHitTarget;
  part: HitPart;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  killed: boolean;
  feedback: string;
  direction: THREE.Vector3;
  ball: BallisticsBall;
}

/** The event passed to onBounce. */
export interface BallisticsBounceEvent {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  target: BallisticsHitTarget | null;
  ball: BallisticsBall;
}

/** The event passed to onEnd. */
export interface BallisticsEndEvent {
  ball: BallisticsBall;
  hits: BallisticsHitRecord[];
}

/** One live ball in flight. */
export interface BallisticsBall {
  id: number;
  alive: boolean;
  position: THREE.Vector3;
  previous: THREE.Vector3;
  velocity: THREE.Vector3;
  projectile: BallisticsProjectile;
  damageOf: BallisticsDamageOf | undefined;
  weaponId: string | null;
  impact: unknown;
  onHit: ((event: BallisticsHitEvent) => void) | null;
  onBounce: ((event: BallisticsBounceEvent) => void) | null;
  onEnd: ((event: BallisticsEndEvent) => void) | null;
  bounces: number;
  age: number;
  sinceHit: number;
  travelled: number;
  lastTarget: BallisticsHitTarget | null;
  hits: BallisticsHitRecord[];
  homingTarget: BallisticsHitTarget | null;
  retarget: number;
}

/** Options supplied to launch. */
export interface BallisticsLaunchOptions {
  position: THREE.Vector3;
  direction: THREE.Vector3;
  projectile: BallisticsProjectile;
  damageOf?: BallisticsDamageOf;
  weaponId?: string | null;
  impact?: unknown;
  onHit?: ((event: BallisticsHitEvent) => void) | null;
  onBounce?: ((event: BallisticsBounceEvent) => void) | null;
  onEnd?: ((event: BallisticsEndEvent) => void) | null;
}

/** Options supplied to createBalls. */
export interface BallisticsOptions {
  colliders: ColliderList;
  shootables: readonly BallisticsHitTarget[];
  zombies?: 'hit' | 'bounce';
}

/** The ballistics controller returned by createBalls. */
export interface BallisticsController {
  readonly list: BallisticsBall[];
  launch(options: BallisticsLaunchOptions): BallisticsBall;
  update(dt: number): void;
  clear(): void;
}

const move = new THREE.Vector3();
const toNext = new THREE.Vector3();
const chest = new THREE.Vector3();
const lineDir = new THREE.Vector3();
const desired = new THREE.Vector3();
const axis = new THREE.Vector3();
const DEG_TO_RAD = Math.PI / 180;

/** The middle of a target's body (where a ball is sent when it seeks the next zombie). */
function bodyCentre(target: BallisticsHitTarget, out: THREE.Vector3): THREE.Vector3 | null {
  const box = (target.hitboxes?.find((h) => h.part === 'body') ?? target.hitboxes?.[0])?.box;
  return box ? box.getCenter(out) : null;
}

export function createBalls({ colliders, shootables, zombies = 'hit' }: BallisticsOptions): BallisticsController {
  const list: BallisticsBall[] = [];

  /** The nearest other living zombie within `range` of `from` with nothing solid between: where the ball goes next. */
  function nextTarget(from: THREE.Vector3, except: BallisticsHitTarget, range: number): BallisticsHitTarget | null {
    let best: BallisticsHitTarget | null = null;
    let bestDistance = range;
    for (const target of shootables) {
      if (target === except || !target.isAlive || !isZombieTarget(target) || !bodyCentre(target, chest)) continue;
      const distance = chest.distanceTo(from);
      if (distance >= bestDistance || distance < 1e-3) continue;
      lineDir.copy(chest).sub(from).divideScalar(distance);
      if (castShot(from, lineDir, distance, colliders, []).worldHit) continue; // a wall in the way
      best = target;
      bestDistance = distance;
    }
    return best;
  }

  /** Homing: the nearest live zombie within range, inside the cone ahead of the ball's flight, with nothing solid between. */
  function homingTarget(ball: BallisticsBall, homing: BallisticsHoming): BallisticsHitTarget | null {
    const speed = ball.velocity.length();
    if (speed < 1e-6) return null;
    const cosCone = Math.cos(homing.coneDegrees * DEG_TO_RAD);
    let best: BallisticsHitTarget | null = null;
    let bestDistance = homing.range;
    for (const target of shootables) {
      if (!target.isAlive || !isZombieTarget(target) || !bodyCentre(target, chest)) continue;
      const distance = chest.distanceTo(ball.position);
      if (distance >= bestDistance || distance < 1e-3) continue;
      lineDir.copy(chest).sub(ball.position).divideScalar(distance);
      if (lineDir.dot(ball.velocity) / speed < cosCone) continue; // (behind it, or too far off to one side)
      if (castShot(ball.position, lineDir, distance, colliders, []).worldHit) continue;
      best = target;
      bestDistance = distance;
    }
    return best;
  }

  /** Turn the ball's flight toward its target's chest, at most turnDegreesPerSecond, keeping its speed. */
  function steer(ball: BallisticsBall, homing: BallisticsHoming, dt: number): void {
    ball.retarget -= dt;
    if (!ball.homingTarget?.isAlive || ball.retarget <= 0) {
      ball.homingTarget = homingTarget(ball, homing);
      ball.retarget = homing.retargetSeconds;
    }
    const target = ball.homingTarget;
    if (!target || !bodyCentre(target, chest)) return;
    const speed = ball.velocity.length();
    desired.copy(chest).sub(ball.position).normalize();
    move.copy(ball.velocity).divideScalar(speed);
    const angle = Math.acos(Math.max(-1, Math.min(1, move.dot(desired))));
    const maxTurn = homing.turnDegreesPerSecond * DEG_TO_RAD * dt;
    if (angle <= maxTurn) {
      ball.velocity.copy(desired).multiplyScalar(speed);
      return;
    }
    axis.crossVectors(move, desired);
    if (axis.lengthSq() < 1e-12) axis.set(0, 1, 0); // (exactly behind: turn either way)
    axis.normalize();
    ball.velocity.copy(move).applyAxisAngle(axis, maxTurn).multiplyScalar(speed);
  }

  function reflect(velocity: THREE.Vector3, normal: THREE.Vector3, restitution: number): void {
    const along = velocity.dot(normal);
    if (along < 0) velocity.addScaledVector(normal, -2 * along);
    velocity.multiplyScalar(restitution);
  }

  function end(ball: BallisticsBall): void {
    ball.alive = false;
    ball.onEnd?.({ ball, hits: ball.hits });
  }

  function step(ball: BallisticsBall, dt: number): void {
    const p = ball.projectile;
    ball.previous.copy(ball.position);
    ball.age += dt;
    ball.sinceHit += dt;
    if (p.homing) steer(ball, p.homing, dt);
    ball.velocity.y -= p.gravity * dt;
    const speed = ball.velocity.length();
    if (ball.age >= p.lifeSeconds || speed < p.minSpeed || ball.position.y < -20) { end(ball); return; }
    const distance = speed * dt;
    const direction = move.copy(ball.velocity).divideScalar(speed);
    // (the zombie it just hit is not in the way for a moment: it passes through, on towards the next)
    const targets = ball.lastTarget && ball.sinceHit < p.rehitSeconds ? shootables.filter((t) => t !== ball.lastTarget) : shootables;
    const result = castShot(ball.position, direction, distance + p.radius, colliders, targets, 1);
    if (result.target && ball.alive) {
      if (zombies === 'bounce') bounceOffZombie(ball, result);
      else hitZombie(ball, result, direction);
    } else if (result.worldHit) {
      bounceOffSurface(ball, result);
    } else {
      ball.position.addScaledVector(direction, distance);
    }
  }

  function bounceOffSurface(ball: BallisticsBall, result: ReturnType<typeof castShot>): void {
    const p = ball.projectile;
    ball.position.copy(result.point).addScaledVector(result.normal, p.radius * 1.05);
    reflect(ball.velocity, result.normal, p.restitution);
    ball.bounces += 1;
    ball.onBounce?.({ point: result.point.clone(), normal: result.normal.clone(), target: null, ball });
    if (ball.bounces >= p.maxBounces) end(ball);
  }

  // (zombies 'bounce') off a zombie as off a wall: the zombie isn't touched, and is passed through for rehitSeconds after.
  function bounceOffZombie(ball: BallisticsBall, result: ReturnType<typeof castShot>): void {
    const p = ball.projectile;
    ball.position.copy(result.point).addScaledVector(result.normal, p.radius * 1.05);
    reflect(ball.velocity, result.normal, p.restitution);
    ball.lastTarget = result.target as BallisticsHitTarget;
    ball.sinceHit = 0;
    ball.bounces += 1;
    ball.onBounce?.({ point: result.point.clone(), normal: result.normal.clone(), target: result.target as BallisticsHitTarget, ball });
    if (ball.bounces >= p.maxBounces) end(ball);
  }

  function hitZombie(ball: BallisticsBall, result: ReturnType<typeof castShot>, direction: THREE.Vector3): void {
    const p = ball.projectile;
    const target = result.target as BallisticsHitTarget;
    const part = result.part ?? 'body';
    const point = result.point.clone();
    const normal = result.normal.clone();
    ball.position.copy(point).addScaledVector(normal, p.radius * 1.05);
    const damage = ball.damageOf ? ball.damageOf({ part, distance: ball.travelled, target }) : 0;
    const { killed, feedback = 'normal' } = target.takeHit({ damage, part, point, direction: direction.clone(), impact: ball.impact, weaponId: ball.weaponId,
      distance: ball.travelled, bounces: ball.bounces, projectile: ball.id });
    ball.hits.push({ target, part, point, normal, distance: ball.travelled, killed, feedback });
    ball.lastTarget = target;
    ball.sinceHit = 0;
    ball.onHit?.({ target, part, point, normal, killed, feedback, direction: direction.clone(), ball });
    // Where to next: on at the nearest other zombie in view (a lob up and across), else it just bounces off this one.
    const next = p.seekRange > 0 ? nextTarget(ball.position, target, p.seekRange) : null;
    const speed = ball.velocity.length() * p.restitution;
    if (next) {
      bodyCentre(next, chest);
      toNext.copy(chest).sub(ball.position);
      const flight = Math.max(0.12, toNext.length() / Math.max(speed, 1));
      // Aim where gravity will not drop it short: lift the aim by the fall it will have over the flight.
      toNext.y += 0.5 * p.gravity * flight * flight;
      ball.velocity.copy(toNext).normalize().multiplyScalar(speed);
    } else {
      reflect(ball.velocity, normal, p.restitution);
    }
    ball.bounces += 1;
    ball.onBounce?.({ point, normal, target, ball });
    if (ball.bounces >= p.maxBounces) end(ball);
  }

  let nextId = 0; // each ball's id: the 'kill' event's projectile (weapon skin feats count kills per ball)
  const api: BallisticsController = {
    list,

    launch({ position, direction, projectile, damageOf, weaponId = null, impact = null, onHit = null, onBounce = null, onEnd = null }: BallisticsLaunchOptions): BallisticsBall {
      const ball: BallisticsBall = {
        id: ++nextId,
        alive: true,
        position: position.clone(),
        previous: position.clone(),
        velocity: direction.clone().normalize().multiplyScalar(projectile.speed),
        projectile, damageOf, weaponId, impact, onHit, onBounce, onEnd,
        bounces: 0, age: 0, sinceHit: Infinity, travelled: 0, lastTarget: null, hits: [],
        homingTarget: null, retarget: 0, // (homing: the zombie it is steering for, and when to look again)
      };
      list.push(ball);
      return ball;
    },

    update(dt: number): void {
      for (let i = 0; i < list.length; i++) {
        const ball = list[i];
        const before = ball.position.clone();
        if (ball.alive) step(ball, dt);
        ball.travelled += before.distanceTo(ball.position);
      }
      for (let i = list.length - 1; i >= 0; i--) if (!list[i].alive) list.splice(i, 1);
    },

    /** Play again: every ball in the air is gone (nothing is paid or counted for it). */
    clear(): void {
      list.length = 0;
    },
  };
  return api;
}
