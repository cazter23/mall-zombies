// =============================================================================
// GUN STATS: the one place gun numbers are combined
//
// Layers, in order (upgrades plug into layer 2, the wardrobe and other player stats into layer 3):
//   1. BASE      the gun's entry in config/weapons.ts (never modified at runtime)
//   2. MODS      per-gun upgrades (warranty tiers, attachments, Build-A-Blaster): resolveGun(base, mods)
//                returns the gun's EFFECTIVE stats as a copy of the base with the mods applied.
//                Gameplay (weapon.ts, aim.ts, playerGun.ts) reads only that resolved copy.
//   3. PLAYER    the player's stats object (stats.damageMultiplier, stats.reloadSpeed...), applied
//                live where the number is used, because perks can change mid-run.
//   4. PER HIT   headshot x distance falloff x pierce falloff: hitDamage(), below. A BLAST (a gun with `blast`, the Bottle Rocket Bazooka):
//                damage x the blast's falloff over the distance from its centre (weapons/blast.ts blastFalloff), no headshots, no range falloff.
//
// A mod is plain data:
//   { id: 'longBarrel', modifiers: [
//       { stat: 'falloff.start', op: 'mul', value: 1.5 },   // dotted path into the gun's config
//       { stat: 'damage', op: 'add', value: 10 },
//       { stat: 'pierce', op: 'set', value: { maxTargets: 2, damageFalloff: [1, 0.5] } } ] }
// Ops: 'set' (any value; the parent must exist), 'add' and 'mul' (numbers only). Across all of a gun's
// mods, every 'set' applies first, then every 'add', then every 'mul': adds stack additively, and
// multipliers multiply on top, so the order mods were bought in never matters. A stat path that
// doesn't exist on that gun throws (a typo in a mod is an error, not a silent no-op).
// Counts stay whole after mods (magazine x1.15 = 13.8 -> 14): see WHOLE_STATS; a burst gun's magazine
// rounds to whole bursts.
// =============================================================================

import { blastFalloff } from './blast.ts';
import { zombieHealthForRound } from '../config/economy.ts';
import type { WorkshopBuildConfig } from '../config/workshop.ts';
import type { MascotTypeConfig } from '../config/zombies.ts';

export type WeaponFireMode = 'semi' | 'auto' | 'burst' | 'charge';
export type WeaponWeight = 'light' | 'medium' | 'heavy' | 'veryHeavy';

export interface DamageFalloff {
  start: number;
  end: number;
  minMultiplier: number;
}

export type Falloff = DamageFalloff;

export interface WeaponPierce {
  maxTargets: number;
  damageFalloff: readonly number[];
}

export interface WeaponPellets {
  count: number;
  spreadDegrees?: number;
  adsMultiplier?: number;
  tracerColors?: readonly number[];
}

export interface WeaponBurst {
  count: number;
  interval: number;
}

export interface WeaponCharge {
  seconds: number;
  sound?: string;
}

export interface BlastSelf {
  share: number;
  maxShare: number;
  ignoreBelow?: number;
  joltDegrees?: number;
}

export interface BlastLook {
  colors?: readonly number[];
  count?: number;
  speed?: number;
  size?: number;
  [key: string]: unknown;
}

export interface BlastFlash {
  color: number;
  size: number;
  seconds: number;
}

export interface BlastSpec {
  radius: number;
  edgeFraction: number;
  self?: BlastSelf;
  look?: BlastLook;
  flash?: BlastFlash;
}

export interface WeaponInstantKill {
  bigFraction: number;
  box?: Record<string, unknown>;
}

export interface WeaponRoundScaling {
  exponent: number;
}

export interface WeaponFuel {
  regenDelay: number;
  regenPerSecond: number;
  restartAt: number;
}

export interface WeaponProjectileHoming {
  range: number;
  coneDegrees: number;
  turnDegreesPerSecond: number;
  retargetSeconds: number;
}

export interface WeaponProjectile {
  speed: number;
  gravity: number;
  restitution?: number;
  maxBounces?: number;
  lifeSeconds?: number;
  radius?: number;
  minSpeed?: number;
  rehitSeconds?: number;
  seekRange?: number;
  homing?: WeaponProjectileHoming | null;
  startOffset?: number;
  startDrop?: number;
  zeroDistance?: number;
  bounceSound?: string;
  trailSeconds?: number;
  trail?: Record<string, unknown>;
  look?: Record<string, unknown>;
}

export interface WeaponCone {
  range: number;
  halfAngleDegrees: number;
  killRange?: number;
  targetRadius?: number;
  knockback?: number;
  farFraction?: number;
  staggerSeconds?: number;
  drag?: number;
  mascotScale?: number;
  knockdownRange?: number;
  knockdownSeconds?: number;
  knockdownDrag?: number;
  vulnerableSeconds?: number;
  vulnerableMultiplier?: number;
  payEverySeconds?: number;
  gust?: Record<string, unknown>;
}

export interface WeaponShellReload {
  startSeconds: number;
  shellSeconds: number;
  endSeconds: number;
  progress?: Record<string, readonly [number, number]>;
}

export interface WeaponSpread {
  base: number;
  moving: number;
  maxMovingFactor: number;
  airborne: number;
  perShot: number;
  maxBloom: number;
  bloomRecoveryDelay: number;
  bloomRecovery: number;
  smoothing: number;
  adsMultiplier: number;
}

export interface WeaponAds {
  seconds: number;
  fovMultiplier: number;
  moveSpeedMultiplier?: number;
  offset: { x: number; y: number; z: number };
}

export interface WeaponJolt {
  back?: number;
  up?: number;
  pitchDegrees?: number;
  rollDegrees?: number;
}

export interface WeaponReloadEvent {
  at: number;
  sound?: string;
  jolt?: WeaponJolt;
}

export interface WeaponViewmodelReload {
  events: readonly WeaponReloadEvent[];
  [key: string]: unknown;
}

export interface WeaponViewmodel {
  reload: WeaponViewmodelReload;
  [key: string]: unknown;
}

export interface WeaponSounds {
  fire?: string;
  dryFire?: string;
  burst?: string;
  beep?: string;
  [key: string]: string | undefined;
}

export interface WeaponRecoilModel {
  back: number;
  up: number;
  pitchDegrees: number;
  yawDegrees: number;
  rollDegrees: number;
  adsMultiplier: number;
  frequency: number;
  damping: number;
}

export interface WeaponRecoil {
  pitchDegrees: number;
  yawDegrees: number;
  rollDegrees: number;
  adsMultiplier: number;
  model: WeaponRecoilModel;
}

export interface WeaponImpact {
  flinch: number;
  knockback: number;
  hitstopSeconds: number;
  deathImpulse: number;
}

export interface WeaponDefinition {
  id: string;
  name?: string;
  fireMode?: WeaponFireMode;
  weight?: WeaponWeight;
  damage: number;
  headshotMultiplier?: number;
  magazineSize?: number;
  startingReserve?: number;
  fireInterval?: number;
  fireBuffer?: number;
  reloadTime?: number;
  shellReload?: WeaponShellReload;
  range?: number;
  clawOnly?: boolean;
  refillFraction?: number;
  akimbo?: boolean;
  tracerColor?: number;
  falloff?: DamageFalloff;
  pierce?: WeaponPierce;
  pellets?: WeaponPellets;
  burst?: WeaponBurst;
  charge?: WeaponCharge;
  blast?: BlastSpec;
  instantKill?: WeaponInstantKill;
  roundScaling?: WeaponRoundScaling;
  fuel?: WeaponFuel;
  cone?: WeaponCone;
  projectile?: WeaponProjectile;
  flight?: WeaponProjectile;
  spread?: WeaponSpread;
  ads?: WeaponAds;
  recoil?: WeaponRecoil;
  impact?: WeaponImpact;
  muzzleFlash?: Record<string, unknown>;
  sounds?: WeaponSounds;
  viewmodel?: WeaponViewmodel;
  scope?: { look?: { ring?: string; glass?: string; reticle?: string; stars?: string }; [key: string]: unknown };
  rungUp?: Record<string, unknown>;
  scanLine?: Record<string, unknown>;
  beam?: Record<string, unknown>;
  base?: WeaponDefinition;
}

export type GunModOp = 'set' | 'add' | 'mul';

export type GunStatModifier =
  | { stat: string; op: 'set'; value: unknown }
  | { stat: string; op: 'add' | 'mul'; value: number };

export interface GunMod {
  id: string;
  modifiers?: readonly GunStatModifier[];
  tier?: string;
  attachment?: string;
  count?: number;
  build?: WorkshopBuildConfig;
}

export type GunModState = readonly GunMod[];

export interface ResolvedGunStats extends WeaponDefinition {
  base: WeaponDefinition;
  mods: string[];
  modList: readonly GunMod[];
}

export type ResolvedGun = ResolvedGunStats;

export type HitPart = 'head' | 'body' | (string & {});

export interface HitTargetType {
  id?: string;
  boss?: boolean;
  mascot?: MascotTypeConfig;
  returnRequired?: boolean;
  returnToSenderFraction?: number;
}

export interface HitTarget {
  type?: HitTargetType | null;
  state?: string | null;
  maxHealth?: number;
  round?: number;
}

export interface HitDamageStats {
  damageMultiplier: number;
  headshotDamageMultiplier?: number;
  bossDamageMultiplier?: number;
  instantKill?: boolean;
}

export type WeaponStats = HitDamageStats;
export type GunStats = HitDamageStats;
export type GunPowerStats = Pick<HitDamageStats, 'damageMultiplier'>;

export interface HitDamageInput {
  part?: HitPart;
  distance?: number;
  blastDistance?: number;
  target?: HitTarget | null;
}

export type HitInput = HitDamageInput;

/**
 * Damage multiplier for a hit at `distance` meters. `falloff` = { start, end, minMultiplier }:
 * full damage up to `start`, then a straight line down to `minMultiplier` at `end` and beyond.
 * No falloff (undefined) = full damage at any range.
 */
export function damageFalloff(distance: number, falloff?: DamageFalloff | null): number {
  if (!falloff) return 1;
  if (distance <= falloff.start) return 1;
  if (distance >= falloff.end) return falloff.minMultiplier;
  return 1 + (falloff.minMultiplier - 1) * (distance - falloff.start) / (falloff.end - falloff.start);
}

/**
 * A gun with `roundScaling` ({ exponent }: the Tennis Ball Launcher; the Balloon Launcher's pop) hits harder against zombies of later rounds: its damage is multiplied by
 * (the round's Shopper health / round 1's) ^ exponent, the round being the one the TARGET spawned in (zombie.round). An exponent under 1 keeps
 * it a little behind the health curve, so the hits a kill takes creep up slowly instead of running away. No round known (a practice dummy): x1.
 */
export function roundDamageScale(def: WeaponDefinition, round: number | null | undefined): number {
  if (!def.roundScaling || typeof round !== 'number' || !(round > 1)) return 1;
  return Math.pow(zombieHealthForRound(round) / zombieHealthForRound(1), def.roundScaling.exponent);
}

/** What an instant kill deals: more than any zombie has (takeHit multiplies it by the zombie's own damage-taken factors, so it stays lethal). */
export const INSTANT_KILL_DAMAGE = 1e9;

/** Can a gun with an `instantKill` return this target? Bosses and Mascots take a big fixed hit; the Last Customer is returnable only while Speechless (see hitDamage). */
export function isReturnable(target: HitTarget | null | undefined): boolean {
  if (target?.type?.returnRequired) return target.state === 'speechless';
  return !(target?.type?.boss || target?.type?.mascot);
}

/** Applies Black Friday one-hit eliminations (non-boss zombies) and boss damage multiplier when active. */
export function applyInstantKillDamage(damage: number, target: HitTarget | null | undefined, stats: HitDamageStats | null | undefined): number {
  if (!stats?.instantKill || !target?.type) return damage;
  if (target.type.boss) return damage * (stats.bossDamageMultiplier ?? 1);
  return Math.max(damage, INSTANT_KILL_DAMAGE);
}

/**
 * Damage of ONE hit (one bullet, dart, nail or pellet on one zombie).
 *   hit:         { part: 'head' | 'body', distance }   (distance from the eye, meters); a blast's hit: { part: 'body', blastDistance } (from its centre)
 *   index:       0 for the first zombie this ray hit, 1 for the one behind it (pierce), ...
 *   stats:       the player's stats object (stats.damageMultiplier)
 *   chargeScale: optional charge damage multiplier (1 by default)
 *   target:      optional, the zombie hit. A gun with `instantKill` (Return to Sender) kills a returnable target outright, whatever its health; a boss or a
 *                Mascot takes def.instantKill.bigFraction of its max health instead, times the gun's tier damage and the player's damage stat.
 */
export function hitDamage(
  def: WeaponDefinition,
  hit: HitDamageInput,
  index: number,
  stats: HitDamageStats,
  chargeScale = 1,
  target: HitTarget | null = null,
): number {
  const effectiveTarget = target ?? hit?.target ?? null;
  if (def.instantKill && effectiveTarget) {
    if (isReturnable(effectiveTarget)) return INSTANT_KILL_DAMAGE;
    const tier = def.base ? def.damage / def.base.damage : 1; // (an Extended Warranty's damage helps against bosses too)
    const base = effectiveTarget.maxHealth! * (effectiveTarget.type?.returnToSenderFraction ?? def.instantKill.bigFraction) * tier * stats.damageMultiplier;
    return applyInstantKillDamage(base, effectiveTarget, stats);
  }
  // (A blast goes through the same Black Friday step as a bullet: an incentive jackpot one-shots a shopper caught in the burst. A blast gun with
  // `roundScaling`, the Balloon Launcher, keeps up with the rounds the same way a bullet gun does.)
  if (def.blast && hit.blastDistance !== undefined) {
    const rounds = roundDamageScale(def, effectiveTarget?.round);
    return applyInstantKillDamage(def.damage * chargeScale * blastFalloff(hit.blastDistance, def.blast) * rounds * stats.damageMultiplier, effectiveTarget, stats);
  }
  const head = hit.part === 'head' ? def.headshotMultiplier! * (stats.headshotDamageMultiplier ?? 1) : 1;
  const pierce = def.pierce ? def.pierce.damageFalloff[Math.min(index, def.pierce.damageFalloff.length - 1)] : 1;
  const rounds = roundDamageScale(def, effectiveTarget?.round);
  const base = def.damage * chargeScale * head * damageFalloff(hit.distance!, def.falloff) * pierce * rounds * stats.damageMultiplier;
  return applyInstantKillDamage(base, effectiveTarget, stats);
}

/** One trigger cycle (a burst counts as one cycle). */
export function cycleSeconds(def: WeaponDefinition): number {
  if (def.fireMode === 'burst') return def.burst!.interval * (def.burst!.count - 1) + def.fireInterval!;
  if (def.fireMode === 'charge') return def.charge!.seconds + def.fireInterval!;
  return def.fireInterval!;
}

/**
 * One second of this gun's fire at full damage (body, no falloff, no reloads). Build-A-Blaster's stuffings scale from this rather
 * than from one shot, so a slow heavy gun and a fast light one get comparable effects. Tiers and player stats count.
 */
export function gunPower(def: WeaponDefinition, stats: GunPowerStats): number {
  const perCycle = def.damage * (def.pellets?.count ?? 1) * (def.burst?.count ?? 1);
  // (A one-round magazine, the Bottle Rocket Bazooka, reloads between every two shots: that reload is part of its cycle, or a
  // stuffing would get three times a second of its real fire.)
  const seconds = def.magazineSize === 1 && def.reloadTime ? Math.max(cycleSeconds(def), def.reloadTime) : cycleSeconds(def);
  return (perCycle / seconds) * stats.damageMultiplier;
}

const OP_ORDER: Record<GunModOp, number> = { set: 0, add: 1, mul: 2 };

// Stats that are counts: rounded to the nearest whole number (at least 1) after mods.
const WHOLE_STATS: readonly (readonly string[])[] = [['magazineSize'], ['startingReserve'], ['pellets', 'count'], ['burst', 'count'], ['pierce', 'maxTargets']];

function roundCounts(gun: WeaponDefinition): void {
  for (const path of WHOLE_STATS) {
    const parent = path.length > 1 ? (gun as unknown as Record<string, unknown>)[path[0]] : gun;
    const key = path[path.length - 1];
    const target = parent as Record<string, unknown>;
    // (At least 1, except a count that is 0 in config: the Leaf Blower's tank has no reserve, and resolving must not invent a round.)
    if (parent && typeof target[key] === 'number') {
      const value = target[key] as number;
      target[key] = Math.max(value === 0 ? 0 : 1, Math.round(value));
    }
  }
  if (gun.fireMode === 'burst') {
    const n = gun.burst!.count;
    gun.magazineSize = Math.max(n, Math.round(gun.magazineSize! / n) * n);
  }
}

/**
 * The gun's effective stats: a deep copy of `base` with `mods` applied (see the header). `base` is
 * never changed. The copy keeps the same id/name/model, so it shows and sounds like the base gun.
 * resolved.base = the original config entry; resolved.mods = the applied mod ids; resolved.modList = the mods.
 */
export function resolveGun(base: WeaponDefinition, mods: readonly GunMod[] = []): ResolvedGunStats {
  const gun = structuredClone(base);
  const changes: (GunStatModifier & { mod: string })[] = [];
  for (const mod of mods) {
    for (const m of mod.modifiers ?? []) {
      if (!(m.op in OP_ORDER)) throw new Error(`mod "${mod.id}": unknown op "${m.op}" (use set, add or mul)`);
      changes.push({ ...m, mod: mod.id });
    }
  }
  changes.sort((a, b) => OP_ORDER[a.op] - OP_ORDER[b.op]); // stable: same-op changes keep their order
  for (const c of changes) {
    const keys = c.stat.split('.');
    const last = keys.pop()!;
    let parent: unknown = gun;
    for (const k of keys) {
      parent = (parent as Record<string, unknown> | null | undefined)?.[k];
      if (parent === null || typeof parent !== 'object') throw new Error(`mod "${c.mod}": ${base.id} has no stat "${c.stat}"`);
    }
    const parentRecord = parent as Record<string, unknown>;
    if (c.op === 'set') {
      parentRecord[last] = structuredClone(c.value);
      continue;
    }
    if (typeof parentRecord[last] !== 'number') throw new Error(`mod "${c.mod}": ${base.id}.${c.stat} is not a number`);
    const current = parentRecord[last] as number;
    parentRecord[last] = c.op === 'add' ? current + c.value : current * c.value;
  }
  roundCounts(gun);
  const resolved = gun as ResolvedGunStats;
  resolved.base = base;
  resolved.mods = mods.map((m) => m.id);
  resolved.modList = mods; // the mods themselves (the gun model reads which tier/attachments to show)
  return resolved;
}
