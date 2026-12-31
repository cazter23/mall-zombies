// =============================================================================
// GUN UPGRADES: Extended Warranty tiers + store attachments (config/upgrades.js) as MODS for
// weapons/gunStats.ts resolveGun. Pure functions, no game state: a carried gun's upgrades live in its
// slot's mod list (playerGun.modsFor / setMods), next to any Build-A-Blaster mod, so they stay through
// ammo buys and go with the gun.
//
// Mod ids: 'tier' (one per gun) and 'attachment:<slot>' (one per slot); other ids (Build-A-Blaster)
// are left alone. Each mod also says what it is ({ tier } / { attachment }) so the HUD, shops and the
// gun model can read a gun's upgrades back.
//
//   tierOf(mods)                      'standard' | 'deluxe' | ...
//   nextTier(mods)                    the next tier's id, or null at the top
//   attachmentsOf(mods)               { barrel: 'sawnOff', sight: ... } (only fitted slots)
//   attachmentFits(base, attachmentId)   would it do anything on this gun?
//   withTier(base, mods, tierId)      a NEW mod list with the gun at that tier
//   withAttachment(base, mods, id)    a NEW mod list with that attachment in its slot (replacing the old one)
// `base` = the gun's config entry (resolved guns carry it as def.base).
// =============================================================================

import { upgrades } from '../config/upgrades.js';
import { describeEffects } from '../config/effectWords.js';
import type { DamageFalloff, GunMod, GunStatModifier, WeaponDefinition } from './gunStats.ts';

/** One player-facing line of an upgrade (config/effectWords.js). */
export interface UpgradeLine {
  effect?: string;
  text: string;
  good?: boolean;
}

/** A described upgrade line, upsides first. */
export interface EffectLine {
  text: string;
  good: boolean;
}

/** One Extended Warranty tier in config/upgrades.js. */
export interface UpgradeTier {
  id: string;
  name: string;
  color: number;
  job?: string;
  effects: UpgradeEffects;
  lines: UpgradeLine[];
  holdsUntilRound?: number;
  claim?: boolean;
}

/** The Warranty Renewal block in config/upgrades.js. */
export interface UpgradeRenewals {
  max: number;
  effects: UpgradeEffects;
  color: number;
  lines: UpgradeLine[];
}

/** One store attachment in config/upgrades.js. */
export interface UpgradeAttachment {
  slot: string;
  name: string;
  effects: UpgradeEffects;
  lines: UpgradeLine[];
  disallowBlast?: boolean;
  falloffIfNone?: DamageFalloff;
}

/** One attachment slot in config/upgrades.js. */
export interface UpgradeAttachmentSlot {
  name: string;
  store: string;
}

/** The upgrade config shape (config/upgrades.js). */
export interface UpgradeConfig {
  tiers: UpgradeTier[];
  renewals: UpgradeRenewals;
  transfer: { feeFraction: number };
  claimPa: { kicker: string; lines: string[] };
  attachmentSlots: Record<string, UpgradeAttachmentSlot>;
  attachments: Record<string, UpgradeAttachment>;
}

/** Effect multipliers by effect name (config/upgrades.js effects blocks). */
export type UpgradeEffects = Record<string, number>;

/** A Build-A-Blaster build stored on a mod. */
export interface UpgradeBuild {
  stuffing?: string | null;
  [key: string]: unknown;
}

/** A carried gun's upgrade/build mod (a gunStats.GunMod with the build shape). */
export interface UpgradeMod extends GunMod {
  build?: UpgradeBuild;
}

/** The story/effects words for an upgrade's line. */
export type DescribeEffects = (lines?: UpgradeLine[], effects?: UpgradeEffects) => EffectLine[];

const config = upgrades as UpgradeConfig;
const describe: DescribeEffects = describeEffects;

export const TIER_IDS: string[] = config.tiers.map((t) => t.id);

export function tierById(id: string): UpgradeTier {
  const tier = config.tiers.find((t) => t.id === id);
  if (!tier) throw new Error(`upgrades: unknown tier "${id}" (${TIER_IDS.join(', ')})`);
  return tier;
}

export function attachmentById(id: string): UpgradeAttachment {
  if (!Object.hasOwn(config.attachments, id)) throw new Error(`upgrades: unknown attachment "${id}"`);
  return config.attachments[id];
}

/** What an attachment does, in words: [{ text, good }] (upsides first). The numbers behind it are never shown (config/effectWords.js). */
export function attachmentLines(id: string): EffectLine[] {
  const a = attachmentById(id);
  return describe(a.lines, a.effects);
}

/** What a warranty tier does, in words. */
export function tierLines(id: string): EffectLine[] {
  const t = tierById(id);
  return describe(t.lines, t.effects);
}

/** What a Warranty Renewal adds, in words. */
export function renewalLines(): EffectLine[] {
  return describe(config.renewals.lines, config.renewals.effects);
}

export function tierOf(mods: readonly UpgradeMod[] = []): string {
  return mods.find((m) => m.id === 'tier')?.tier ?? 'standard';
}

export function nextTier(mods: readonly UpgradeMod[] = []): string | null {
  const i = TIER_IDS.indexOf(tierOf(mods));
  return i + 1 < TIER_IDS.length ? TIER_IDS[i + 1] : null;
}

/** How many Warranty Renewals (past Platinum) a gun has. */
export function renewalsOf(mods: readonly UpgradeMod[] = []): number {
  return mods.find((m) => m.id === 'renewal')?.count ?? 0;
}

/** What a gun's mods do to its shot's SOUND (config/gunSounds.js soundUpgrades): its tier, renewals and build's stuffing. */
export function soundVariantOf(mods: readonly UpgradeMod[] = []): { tier: string; renewals: number; stuffing: string | null } {
  return { tier: tierOf(mods), renewals: renewalsOf(mods), stuffing: mods.find((m) => m.id === 'build')?.build?.stuffing ?? null };
}

export function attachmentsOf(mods: readonly UpgradeMod[] = []): Record<string, string> {
  const fitted: Record<string, string> = {};
  for (const m of mods) if (m.attachment) fitted[attachmentById(m.attachment).slot] = m.attachment;
  return fitted;
}

// --- Effects -> stat changes for ONE gun ---

const mul = (stat: string, value: number): GunStatModifier => ({ stat, op: 'mul', value });

type EffectHandler = (value: number, gun: WeaponDefinition) => GunStatModifier[] | null;

// Each effect: (value, gun) -> modifiers, or null when this gun has nothing for it to change.
const EFFECTS: Record<string, EffectHandler> = {
  damage: (v) => [mul('damage', v)],
  headshotMultiplier: (v, g) => ((g.headshotMultiplier ?? 1) > 1 ? [mul('headshotMultiplier', v)] : null),
  magazine: (v) => [mul('magazineSize', v)],
  // (a gun with a tank has nothing to reload: a quicker "reload" refills the tank quicker. A gun with a cone carries it further with its falloff.)
  reload: (v, g) =>
    g.fuel
      ? [mul('fuel.regenPerSecond', 1 / v)]
      : g.shellReload
        ? [mul('shellReload.startSeconds', v), mul('shellReload.shellSeconds', v), mul('shellReload.endSeconds', v)]
        : [mul('reloadTime', v)],
  // (A RISING falloff, the Stargazer's, minMultiplier above 1: its bonus grows with distance, so "carries further" brings the bonus in
  // closer, 1 / v, and a shorter barrel pushes it out. Scaling it like a fading one would turn every barrel the wrong way round.)
  falloffRange: (v, g) => {
    if (!g.falloff) return null;
    const k = g.falloff.minMultiplier > 1 ? 1 / v : v;
    return [mul('falloff.start', k), mul('falloff.end', k), ...(g.cone ? [mul('cone.range', v)] : [])];
  },
  hipSpread: (v, g) => [
    // Scale recovery with bloom too: otherwise the smaller hip cone also recovers faster in ADS.
    ...['base', 'moving', 'airborne', 'perShot', 'maxBloom', 'bloomRecovery'].map((k) => mul(`spread.${k}`, v)),
    mul('spread.adsMultiplier', 1 / v), // (aimed spread = hip spread x adsMultiplier: keep it where it was)
    ...(g.pellets ? [mul('pellets.spreadDegrees', v), mul('pellets.adsMultiplier', 1 / v)] : []),
  ],
  adsSpread: (v, g) => [mul('spread.adsMultiplier', v), ...(g.pellets ? [mul('pellets.adsMultiplier', v)] : [])],
  adsTime: (v) => [mul('ads.seconds', v)],
  zoom: (v) => [mul('ads.fovMultiplier', v)],
  recoil: (v) => ['recoil.pitchDegrees', 'recoil.yawDegrees', 'recoil.model.back', 'recoil.model.up', 'recoil.model.pitchDegrees'].map((s) => mul(s, v)),
};

/** The modifiers for a set of effects on this gun. `onMissing(effect)` decides what an inapplicable effect does. */
function modifiersFor(base: WeaponDefinition, effects: UpgradeEffects, onMissing: (effect: string) => void): GunStatModifier[] {
  const out: GunStatModifier[] = [];
  for (const [effect, value] of Object.entries(effects)) {
    if (!Object.hasOwn(EFFECTS, effect)) throw new Error(`upgrades: unknown effect "${effect}"`);
    const mods = EFFECTS[effect](value, base);
    if (mods) out.push(...mods);
    else onMissing(effect);
  }
  return out;
}

function attachmentModifiers(base: WeaponDefinition, attachment: UpgradeAttachment): GunStatModifier[] | null {
  if (attachment.disallowBlast && (base.blast || base.instantKill)) return null;
  let missing = false;
  const modifiers = modifiersFor(base, attachment.effects, (effect) => {
    if (effect === 'falloffRange' && attachment.falloffIfNone) return; // handled below
    missing = true;
  });
  if (!base.falloff && attachment.falloffIfNone && 'falloffRange' in attachment.effects) {
    modifiers.push({ stat: 'falloff', op: 'set', value: attachment.falloffIfNone });
  }
  return missing ? null : modifiers;
}

export function attachmentFits(base: WeaponDefinition, id: string): boolean {
  return attachmentModifiers(base, attachmentById(id)) !== null;
}

/**
 * A finished Build-A-Blaster gun's stat changes: its shots streak in the stuffing's colour, and the build itself powers the gun up by its
 * quality's `gun` effects (config/workshop.js qualities: damage, magazine), the same effects an Extended Warranty uses, so the two stack.
 */
export function buildModifiers(base: WeaponDefinition, color: number, effects: UpgradeEffects = {}): GunStatModifier[] {
  const tracer: GunStatModifier[] = base.pellets?.tracerColors
    ? [{ stat: 'pellets.tracerColors', op: 'set', value: [color, 0xfff3d4] }]
    : [{ stat: 'tracerColor', op: 'set', value: color }];
  return [...tracer, ...modifiersFor(base, effects, () => {})];
}

export function withTier(base: WeaponDefinition, mods: readonly UpgradeMod[], tierId: string): UpgradeMod[] {
  const tier = tierById(tierId);
  const rest = mods.filter((m) => m.id !== 'tier');
  if (tier.id === 'standard') return rest;
  const modifiers = modifiersFor(base, tier.effects, (effect) => {
    throw new Error(`upgrades: tier "${tier.id}" effect "${effect}" does nothing on ${base.id}`);
  });
  return [...rest, { id: 'tier', tier: tier.id, modifiers }];
}

/** A NEW mod list with the gun at `count` Warranty Renewals: the renewal effects, compounded once per renewal. */
export function withRenewals(base: WeaponDefinition, mods: readonly UpgradeMod[], count: number): UpgradeMod[] {
  const rest = mods.filter((m) => m.id !== 'renewal');
  if (count <= 0) return rest;
  const effects: UpgradeEffects = Object.fromEntries(Object.entries(config.renewals.effects).map(([effect, value]) => [effect, value ** count]));
  const modifiers = modifiersFor(base, effects, (effect) => {
    throw new Error(`upgrades: renewal effect "${effect}" does nothing on ${base.id}`);
  });
  return [...rest, { id: 'renewal', count, modifiers }];
}

export function withAttachment(base: WeaponDefinition, mods: readonly UpgradeMod[], id: string): UpgradeMod[] {
  const attachment = attachmentById(id);
  const modifiers = attachmentModifiers(base, attachment);
  if (!modifiers) throw new Error(`upgrades: ${attachment.name} doesn't fit the ${base.name}`);
  const modId = `attachment:${attachment.slot}`;
  return [...mods.filter((m) => m.id !== modId), { id: modId, attachment: id, modifiers }];
}
