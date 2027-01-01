// =============================================================================
// PLAYER STATS
// One object holds every player stat. Systems that change the player (the
// Wardrobe, power-ups, Second Chance) modify THIS object instead of touching
// config or controller code. The controller reads from it every tick.
// A new run puts every stat back to its base value (resetPlayerStats), so nothing
// bought or earned in one run carries into the next.
// =============================================================================

import { feel } from '../config/feel.ts';
import { weaponStatDefaults } from '../config/weapons.ts';
import type { WeaponStatDefaults } from '../config/weapons.ts';
import { kiosk } from '../config/kiosk.js';

/** Bubble Wrap's starting armour numbers (from config/kiosk.js). */
export interface ArmourDefaults {
  maxArmourLayers: number;
  armourLayerStrength: number;
}

/** Every stat on the single player stats object. */
export interface PlayerStats extends Pick<WeaponStatDefaults, 'damageMultiplier' | 'meleeDamageMultiplier' | 'reloadSpeed'> {
  damageTakenMultiplier: number;
  knockbackMultiplier: number;
  maxHealth: number;
  health: number;
  maxArmourLayers: number;
  armourLayerStrength: number;
  regenDelay: number;
  regenRate: number;

  walkSpeed: number;
  sprintSpeed: number;
  surfaceSpeed: number;
  jumpVelocity: number;

  crouchSpeed: number;
  proneSpeed: number;
  slideSpeed: number;
  slideDuration: number;
  slideCooldown: number;

  fallDamageScale: number;
  ownBlastDamage: number;
  vaultMaxHeight: number;
  vaultMomentumRetention: number;
  meleeLungeMomentumRetention: number;

  sprintDuration: number;
  sprintRefillDelay: number;
  sprintRefillRate: number;

  adsMoveSpeed: number;
  backpedalSpeed: number;
  strafeSpeed: number;

  switchSpeed: number;
  adsTimeMultiplier: number;
  aimAssistMultiplier: number;
  headshotDamageMultiplier: number;
  reserveMultiplier: number;
  killPayMultiplier: number;
  pointsMultiplier: number;
  instantKill: boolean;
  bossDamageMultiplier: number;
}

// Bubble Wrap (Kiosk Kevin): its numbers are in config/kiosk.js bubbleWrap.
export const armourDefaults: ArmourDefaults = { maxArmourLayers: kiosk.bubbleWrap.maxLayers, armourLayerStrength: kiosk.bubbleWrap.layerStrength };

export function createPlayerStats(): PlayerStats {
  return {
    damageTakenMultiplier: 1,
    knockbackMultiplier: 1,
    maxHealth: feel.player.maxHealth,
    health: feel.player.maxHealth,
    ...armourDefaults,
    regenDelay: feel.health.regenDelay, // seconds after a hit before health regenerates
    regenRate: feel.health.regenRate, // health per second while regenerating

    walkSpeed: feel.movement.walkSpeed,
    sprintSpeed: feel.movement.sprintSpeed,
    surfaceSpeed: 1,
    jumpVelocity: feel.movement.jumpVelocity,

    crouchSpeed: feel.crouch.speed,
    proneSpeed: feel.prone.speed,
    slideSpeed: feel.slide.startSpeed,
    slideDuration: feel.slide.duration,
    slideCooldown: feel.slide.cooldown,

    fallDamageScale: 1, // landing damage multiplier (a future perk can lower it)
    ownBlastDamage: 1, // what your OWN rocket's burst does to you, x this (weapons/blast.ts selfBlastDamage); the Hi-Vis Vest takes it to 0.01, which blast.self.ignoreBelow makes no damage
    vaultMaxHeight: feel.vault.maxHeight,
    vaultMomentumRetention: feel.vault.momentumRetention,
    meleeLungeMomentumRetention: feel.melee.entryMomentumKeep,

    sprintDuration: feel.sprint.duration,
    sprintRefillDelay: feel.sprint.refillDelay,
    sprintRefillRate: feel.sprint.refillRate,

    adsMoveSpeed: feel.ads.moveSpeedMultiplier, // walk speed multiplier while aiming
    backpedalSpeed: feel.movement.backpedalMultiplier, // walk speed multiplier going backwards
    strafeSpeed: feel.movement.strafeMultiplier, // walk speed multiplier going sideways

    damageMultiplier: weaponStatDefaults.damageMultiplier,
    meleeDamageMultiplier: weaponStatDefaults.meleeDamageMultiplier,
    reloadSpeed: weaponStatDefaults.reloadSpeed,
    switchSpeed: 1,
    adsTimeMultiplier: 1,
    aimAssistMultiplier: 1, // controller aim-assist strength (weapons/aimAssist.ts)
    headshotDamageMultiplier: 1,
    reserveMultiplier: 1,
    killPayMultiplier: 1,
    pointsMultiplier: 1,
    instantKill: false,
    bossDamageMultiplier: 1,
  };
}

/**
 * New run: every stat back to its base value, and anything added during the run that isn't a declared
 * stat (a perk's own counter, say) removed. Same object (the player, guns and health all hold it).
 * A new stat must be declared in createPlayerStats() with its default.
 */
export function resetPlayerStats(stats: PlayerStats): void {
  const fresh = createPlayerStats();
  for (const key of Object.keys(stats)) if (!(key in fresh)) Reflect.deleteProperty(stats, key);
  Object.assign(stats, fresh);
}
