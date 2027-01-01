// =============================================================================
// EQUIPMENT DAMAGE: the maths behind every damage Kiosk Kevin's equipment deals (numbers: config/kiosk.ts).
// Equipment isn't a gun (no tiers, no attachments), so it doesn't go through weapons/gunStats.ts; it has its own rules here.
//
//   equipmentPower(round)            (zombieHealthForRound(round) / baseHealth) ^ exponent: multiplies EVERY equipment damage.
//                                    Grows with the round, far slower than zombie health (decision 4 of the plan).
//   blastFalloff(distance, blast)    1 at the centre, blast.edgeFraction at the edge, 0 beyond the radius (linear)
//   blastDamage(target, distance, blast, round)   what one blast deals to one target: centreDamage x power x falloff,
//                                    or for a boss its fixed share of its max health x falloff (boss health already scales)
//   burnDamage(target, spray, round) the Sparkler Cake's burn on one target (its total over the burn): burn.damage x power,
//                                    x spray.bossFactor for a boss (bosses burn at half strength)
//   confusionDamage(confuse, round)  one swing of a zombie the Glitter Bomb confused, on another zombie: hitDamage x power
// =============================================================================

import type * as THREE from 'three';
import { kiosk } from '../../config/kiosk.ts';
import type { KioskPowerConfig, KioskProductConfig } from '../../config/kiosk.ts';
import { zombieHealthForRound } from '../../config/economy.ts';
import type { ZombieLike } from '../events.ts';
import type { TargetHitInput, TargetHitResult } from '../../weapons/hitscan.ts';

/** A Soda Bomb's blast numbers (config/kiosk.ts products.sodaBomb.blast). */
export type EquipmentBlast = NonNullable<KioskProductConfig['blast']>;

/** A Sparkler Cake's spray numbers (config/kiosk.ts products.sparklerCake.spray). */
export type EquipmentSpray = NonNullable<KioskProductConfig['spray']>;

/** A Glitter Bomb's confusion numbers (config/kiosk.ts products.glitterBomb.confuse). */
export type EquipmentConfuse = NonNullable<KioskProductConfig['confuse']>;

/** The target fields equipment damage reads. */
export interface EquipmentDamageTarget {
  type?: { boss?: boolean } | null;
  maxHealth?: number;
}

/** One of a target's hitboxes, as equipment reads it. */
export interface EquipmentHitbox {
  part: string;
  box: THREE.Box3;
}

/** A shootable zombie as equipment reads it (a real zombie in the game, a dummy-shaped stand-in in tests). */
export interface EquipmentTarget {
  position: THREE.Vector3;
  isAlive: boolean;
  state?: string | null;
  removed?: boolean;
  noRewards?: boolean;
  type?: ZombieLike['type'];
  maxHealth?: number;
  mascotHeadOff?: boolean;
  hitboxes: readonly EquipmentHitbox[];
  splatColors?: readonly number[];
  takeHit?(hit: TargetHitInput): TargetHitResult;
  staggerAway?(origin: THREE.Vector3, tuning: { seconds: number; knockback: number; drag: number }): boolean;
  applyConfusion?(seconds: number, damage: number, weaponId: string | null, source: string): boolean;
  applyBurn?(damage: number, seconds: number, tickSeconds: number, weaponId: string | null, source: string): void;
}

/** The visual effects equipment calls (fx/effects.js). */
export interface EquipmentEffects {
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[] | undefined, count: number,
    options?: { flesh?: boolean; speedScale?: number; direction?: THREE.Vector3 | null }): void;
  confetti?(point: THREE.Vector3, normal: THREE.Vector3, look: { colors: readonly number[]; count: number; speed?: number; size?: number }): void;
  tracer?(from: THREE.Vector3, to: THREE.Vector3, color?: number): void;
}

export function equipmentPower(round: number, power: KioskPowerConfig = kiosk.power): number {
  return Math.pow(zombieHealthForRound(Math.max(1, round)) / power.baseHealth, power.exponent);
}

export function blastFalloff(distance: number, blast: Pick<EquipmentBlast, 'radius' | 'edgeFraction'>): number {
  if (!(distance <= blast.radius)) return 0;
  const t = Math.max(0, distance) / blast.radius;
  return 1 + (blast.edgeFraction - 1) * t;
}

export function blastDamage(target: EquipmentDamageTarget, distance: number, blast: EquipmentBlast, round: number): number {
  const falloff = blastFalloff(distance, blast);
  if (falloff <= 0) return 0;
  if (target.type?.boss) return (target.maxHealth ?? 0) * blast.bossShare * falloff;
  return blast.centreDamage * equipmentPower(round) * falloff;
}

export function burnDamage(target: EquipmentDamageTarget, spray: EquipmentSpray, round: number): number {
  return spray.burn.damage * equipmentPower(round) * (target.type?.boss ? spray.bossFactor : 1);
}

export function confusionDamage(confuse: EquipmentConfuse, round: number): number {
  return confuse.hitDamage * equipmentPower(round);
}
