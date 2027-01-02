import { Vector3 } from 'three';
import { weapons } from '../config/weapons.ts';
import { INSTANT_KILL_DAMAGE, isReturnable } from './gunStats.ts';
import type { HitPart, HitTarget, WeaponImpact } from './gunStats.ts';
import type { TargetHitResult } from './hitscan.ts';

const UP = new Vector3(0, 1, 0);

export interface ReturnToSenderHitInput {
  damage: number;
  part: HitPart;
  source: 'gun';
  returnHit: boolean;
  weaponId: string;
  direction: Vector3 | null;
  impact: Partial<WeaponImpact> | null;
  distance: number | null;
  [key: string]: unknown;
}

export interface ReturnToSenderTarget extends HitTarget {
  isAlive: boolean;
  position: Vector3;
  takeHit(hit: ReturnToSenderHitInput): TargetHitResult;
}

export interface ReturnToSenderEffects {
  confetti?(point: Vector3, normal: Vector3, spec: Record<string, unknown>): void;
}

export interface ReturnToSenderSound {
  play?(name: string): unknown;
}

export interface ReturnToSenderOptions {
  effects?: ReturnToSenderEffects | null;
  sound?: ReturnToSenderSound | null;
  point?: Vector3;
  normal?: Vector3;
  part?: HitPart;
  direction?: Vector3 | null;
  impact?: Partial<WeaponImpact> | null;
  distance?: number | null;
}

// Both finishes use the real damage/kill path. No payout or checklist state is changed here.
export function returnToSender(
  target: ReturnToSenderTarget,
  { effects, sound, point = target.position, normal = UP, part = 'body', direction = null, impact = null, distance = null }: ReturnToSenderOptions,
): TargetHitResult {
  if (!target.isAlive || !isReturnable(target)) return { killed: false };
  const def = weapons.returnToSender;
  const result = target.takeHit({ damage: INSTANT_KILL_DAMAGE, part, source: 'gun', returnHit: true, weaponId: def.id, direction, impact, distance });
  if (result.killed) {
    effects?.confetti?.(point, normal, def.instantKill.box);
    sound?.play?.('returnStamp');
  }
  return result;
}
