// =============================================================================
// THE GLITTER BOMB GREETING CARD (Kiosk Kevin, Tactical; numbers: config/kiosk.ts products.glitterBomb).
// It opens where it first touches anything: up to maxTargets zombies round it (in sight of it, nearest first) are confused and
// fight each other. This is Build-A-Blaster's Glitter confusion, the SAME path: zombie.applyConfusion and zombies/confusion.ts,
// with source 'equipment' so a kill made by a confused zombie is an equipment kill. Bosses refuse it (applyConfusion says no),
// and so do a rising zombie, a frozen Mannequin and one still immune from its last dose. It deals no damage itself.
//
//   openGlitterBomb({ product, point, targets, round, effects, sound }) -> the zombies it confused
//   `targets` = the zombies near the point (game/equipment.ts targetsNear), nearest first.
// =============================================================================

import * as THREE from 'three';
import { confusionDamage } from './equipmentDamage.ts';
import type { EquipmentEffects, EquipmentTarget } from './equipmentDamage.ts';
import type { KioskProductConfig } from '../../config/kiosk.ts';
import type { SoundStage } from '../soundStage.ts';

/** The sound method the Glitter Bomb calls (audio/sound.js, or a test stand-in). */
export interface GlitterBombSound {
  play(name: string): unknown;
}

/** Options supplied to openGlitterBomb. */
export interface GlitterBombOptions {
  product: KioskProductConfig;
  point: THREE.Vector3;
  targets: readonly EquipmentTarget[];
  round: number;
  effects?: EquipmentEffects | null;
  sound?: GlitterBombSound | null;
  soundStage?: SoundStage | null;
}

const UP = new THREE.Vector3(0, 1, 0);

export function openGlitterBomb({ product, point, targets, round, effects, sound, soundStage = null }: GlitterBombOptions): EquipmentTarget[] {
  const confuse = product.confuse;
  if (!confuse) return [];
  const damage = confusionDamage(confuse, round);
  const confused: EquipmentTarget[] = [];
  for (const target of targets) {
    if (confused.length >= confuse.maxTargets) break;
    if (target.applyConfusion?.(confuse.seconds, damage, null, 'equipment')) confused.push(target);
  }
  const burst = product.look?.burst;
  if (burst) effects?.confetti?.(point, UP, burst);
  const openSound = product.sounds?.open;
  if (openSound) {
    if (soundStage) soundStage.play(openSound, { position: point, def: { profile: 'cue', maxDistance: 32 } });
    else sound?.play(openSound);
  }
  return confused;
}
