// =============================================================================
// SHOPPER APPEARANCE: which 1986 mall-goer a Shopper is (config/shoppers.js archetypes), chosen once per spawn.
//
//   lookRandom(seed)                  a small seeded random of its own (never Math.random), so a look never shifts the
//                                     game's random numbers and the same seed always gives the same Shopper
//   chooseShopperAppearance(random)   -> the look: { archetype, presentation ('masculine' | 'feminine': config
//                                     onlyFor keeps every piece agreeing with it), top, bottom, shoes, pattern, build, hair, hairColor,
//                                     headwear, eyewear, held, extra, wear, face, palette: { id, top, accent, inner,
//                                     pants, shoes } (hex), colors: { held, extra, headwear, eyewear } (hex) }
//   appearanceForSeed(seed)           the same, from a seed (zombieManager hands every spawn its own: zombie.lookSeed)
//
// Combat never reads a look. zombies/shopperModel.js dresses the skeleton with it.
// =============================================================================

import { shoppers, colors } from '../config/shoppers.ts';

export type ShopperItemSlot = 'held' | 'extra' | 'headwear' | 'eyewear';

export interface ShopperPalette {
  id: string;
  top: number;
  accent: number;
  inner: number;
  pants: number;
  shoes: number;
}

export interface ShopperAppearance {
  archetype: string;
  presentation: string;
  top: string;
  bottom: string;
  shoes: string;
  pattern: string;
  build: string;
  hair: string;
  hairColor: number;
  headwear: string;
  eyewear: string;
  held: string;
  extra: string;
  wear: string;
  face: string;
  palette: ShopperPalette;
  colors: Record<ShopperItemSlot, number | null>;
}

interface WeightedEntry {
  id: string;
  weight: number;
}

type ArchetypeOption = string | WeightedEntry;

interface ArchetypeShape {
  id: string;
  weight: number;
  presentations: WeightedEntry[];
  palettes: { id: string; top: string; accent: string; inner: string; pants: string; shoes: string }[];
  hairColors: string[];
  patterns: string[];
  [list: string]: unknown;
}

const colorTable = colors as Record<string, number>;
const onlyForTable = shoppers.onlyFor as Record<string, Record<string, string[] | undefined>>;
const bottomsTable = shoppers.bottoms as Record<string, { pantsColor?: string }>;
const extrasTable = shoppers.extras as Record<string, { head?: unknown }>;
const itemColorsTable = shoppers.itemColors as Record<string, string[] | undefined>;

/** A seeded random in [0, 1) (mulberry32 over a scrambled seed: neighbouring seeds give unrelated Shoppers). */
export function lookRandom(seed: number): () => number {
  let s = Math.imul((seed | 0) ^ 0x5bd1e995, 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(items: readonly T[], random: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(random() * items.length))];
function weighted<T extends { weight: number }>(items: readonly T[], random: () => number): T {
  let roll = random() * items.reduce((sum, item) => sum + item.weight, 0);
  for (const item of items) { roll -= item.weight; if (roll < 0) return item; }
  return items[items.length - 1];
}
const hex = (name: string): number => {
  if (!(name in colorTable)) throw new Error(`config/shoppers.js: no colour named '${name}'`);
  return colorTable[name];
};

/** Can a Shopper of this presentation wear this piece? (No: another presentation has it in config onlyFor.) */
export function fitsPresentation(presentation: string, list: string, id: string): boolean {
  return Object.entries(onlyForTable).every(([other, only]) => other === presentation || !only[list]?.includes(id));
}

/** One look per spawn. Every pick comes from the archetype's own lists, so outfits stay coordinated, and only from the
 *  pieces that fit the Shopper's presentation (config/shoppers.js onlyFor), so hair, build and clothes agree. */
export function chooseShopperAppearance(random: () => number = Math.random): ShopperAppearance {
  const archetype = weighted(shoppers.archetypes as unknown as ArchetypeShape[], random);
  const presentation = weighted(archetype.presentations, random).id;
  const fitting = <T extends ArchetypeOption>(list: string): T[] => {
    const raw = archetype[list] as T[];
    const options = raw.filter((entry) => fitsPresentation(presentation, list, typeof entry === 'string' ? entry : entry.id));
    if (!options.length) throw new Error(`config/shoppers.js: ${archetype.id} has no ${list} for a ${presentation} Shopper`);
    return options;
  };
  const scheme = pick(archetype.palettes, random);
  const bottom = pick(fitting<string>('bottoms'), random);
  const pantsColor = bottomsTable[bottom].pantsColor; // (acid wash and ripped jeans are always denim)
  const palette: ShopperPalette = {
    id: scheme.id, top: hex(scheme.top), accent: hex(scheme.accent), inner: hex(scheme.inner),
    pants: hex(pantsColor ?? scheme.pants), shoes: hex(scheme.shoes),
  };
  const look: ShopperAppearance = {
    archetype: archetype.id,
    presentation,
    top: pick(fitting<string>('tops'), random),
    bottom,
    shoes: pick(fitting<string>('shoes'), random),
    pattern: pick(archetype.patterns, random),
    build: pick(fitting<string>('builds'), random),
    hair: weighted(fitting<WeightedEntry>('hair'), random).id,
    hairColor: hex(pick(archetype.hairColors, random)),
    headwear: weighted(fitting<WeightedEntry>('headwear'), random).id,
    eyewear: weighted(fitting<WeightedEntry>('eyewear'), random).id,
    held: weighted(fitting<WeightedEntry>('held'), random).id,
    extra: weighted(fitting<WeightedEntry>('extras'), random).id,
    wear: weighted(shoppers.wearWeights, random).id,
    face: pick(shoppers.faceProfiles, random).id,
    palette,
    colors: { held: null, extra: null, headwear: null, eyewear: null },
  };
  if (extrasTable[look.extra].head) look.headwear = 'none'; // (headphones and a hat don't share a head)
  const slots: ShopperItemSlot[] = ['held', 'extra', 'headwear', 'eyewear'];
  for (const slot of slots) {
    const options = itemColorsTable[look[slot]];
    look.colors[slot] = options ? hex(pick(options, random)) : null;
  }
  return look;
}

export function appearanceForSeed(seed: number): ShopperAppearance {
  return chooseShopperAppearance(lookRandom(seed));
}
