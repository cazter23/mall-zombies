// =============================================================================
// THE SPIN-O-MATIC SENTRY (Kiosk Kevin, Lethal; numbers: config/kiosk.ts products.sentry.turret).
// Once deployed (game/equipment.ts settles it where it lands) it fires at the nearest zombie it can see, every fireSeconds, for
// lifeSeconds. Targets: alive, a real zombie type (zombies/targets.ts: never Sunny, signs or dummies; fans are hit, they pay
// nothing), up out of the floor, within range,
// with nothing solid between its muzzle and the zombie's body. The shot is the hitscan (weapons/hitscan.ts castShot) from its own
// muzzle, against zombies only, so nothing else can soak it up. Damage: turret.damage x equipmentPower(round), always a body hit
// (it can't aim: no headshot pay, no helmet bonus); bosses are hit normally. takeHit source 'equipment', weaponId 'sentry': its
// kills pay through 'kill', and it never emits 'hit' (no +10). It has no collider and nothing can target it (decision 5).
//
//   sentryTarget({ muzzle, turret, shootables, colliders })  the zombie it would shoot now, or null
//   fireSentry({ muzzle, turret, target, shootables, colliders, round, effects, sound, fireSound, look }) -> { target, damage, killed } or null
// =============================================================================

import * as THREE from 'three';
import { castShot } from '../../weapons/hitscan.ts';
import type { ShootableTarget } from '../../weapons/hitscan.ts';
import { equipmentPower } from './equipmentDamage.ts';
import type { EquipmentEffects, EquipmentTarget } from './equipmentDamage.ts';
import { isZombieTarget } from '../../zombies/targets.ts';
import type { KioskProductConfig } from '../../config/kiosk.ts';
import type { ColliderList } from '../../world/collision.ts';
import type { SoundStage } from '../soundStage.ts';

/** A Sentry turret's numbers (config/kiosk.ts products.sentry.turret). */
export type SentryTurret = NonNullable<KioskProductConfig['turret']>;

/** The sound method the Sentry calls (audio/sound.js, or a test stand-in). */
export interface SentrySound {
  play(name: string, options?: { volume?: number }): unknown;
}

/** What firing the Sentry at a target did. */
export interface SentryShotResult {
  target: ShootableTarget;
  damage: number;
  killed: boolean;
}

/** Options supplied to sentryTarget. */
export interface SentryTargetOptions {
  muzzle: THREE.Vector3;
  turret: SentryTurret;
  shootables: readonly EquipmentTarget[];
  colliders: ColliderList;
}

/** Options supplied to fireSentry. */
export interface FireSentryOptions {
  muzzle: THREE.Vector3;
  turret: SentryTurret;
  target: EquipmentTarget;
  shootables: readonly EquipmentTarget[];
  colliders: ColliderList;
  round: number;
  effects?: EquipmentEffects | null;
  sound?: SentrySound | null;
  soundStage?: SoundStage | null;
  fireSound?: string | null;
  look: KioskProductConfig['look'];
}

const centre = new THREE.Vector3();
const toTarget = new THREE.Vector3();

const canTarget = (target: EquipmentTarget): boolean => target.isAlive && isZombieTarget(target) && target.state !== 'spawning';

/** The middle of a zombie's body hitbox (where it aims). */
function bodyCentre(target: EquipmentTarget, out: THREE.Vector3): THREE.Vector3 {
  const hitbox = target.hitboxes?.find((h) => h.part === 'body') ?? target.hitboxes?.[0];
  if (hitbox) return hitbox.box.getCenter(out);
  return out.copy(target.position).setY(target.position.y + (target.type?.height ?? 1.8) * 0.55);
}

export function sentryTarget({ muzzle, turret, shootables, colliders }: SentryTargetOptions): EquipmentTarget | null {
  const inRange: { target: EquipmentTarget; distance: number }[] = [];
  for (const target of shootables) {
    if (!canTarget(target)) continue;
    const distance = bodyCentre(target, centre).distanceTo(muzzle);
    if (distance <= turret.range) inRange.push({ target, distance });
  }
  inRange.sort((a, b) => a.distance - b.distance);
  for (const { target, distance } of inRange) { // nearest first; the first with a clear line wins
    toTarget.copy(bodyCentre(target, centre)).sub(muzzle).divideScalar(Math.max(distance, 1e-6));
    if (!castShot(muzzle, toTarget, distance, colliders, []).worldHit) return target;
  }
  return null;
}

export function fireSentry({ muzzle, turret, target, shootables, colliders, round, effects, sound, soundStage = null, fireSound, look }: FireSentryOptions): SentryShotResult | null {
  const direction = bodyCentre(target, centre).sub(muzzle).normalize();
  const zombiesOnly = shootables.filter(canTarget);
  const shot = castShot(muzzle, direction, turret.range, colliders, zombiesOnly);
  effects?.tracer?.(muzzle, shot.target ? shot.point : shot.end, look?.tracer);
  if (fireSound) {
    if (soundStage) soundStage.play(fireSound, { position: muzzle, def: { profile: 'body', maxDistance: 28 }, volume: 0.55 });
    else sound?.play(fireSound, { volume: 0.55 });
  }
  if (!shot.target) return null;
  const damage = turret.damage * equipmentPower(round);
  const result = shot.target.takeHit?.({
    damage, part: 'body', source: 'equipment', weaponId: turret.weaponId, direction: direction.clone(), impact: turret.impact,
  });
  const killed = result?.killed ?? false;
  effects?.splat?.(shot.point, shot.normal, shot.target.splatColors, 4, { flesh: true, direction });
  return { target: shot.target, damage, killed };
}
