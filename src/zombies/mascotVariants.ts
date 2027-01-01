// =============================================================================
// MASCOT COSTUMES: which costume a Mascot spawn wears (config/zombies.ts mascotVariants, resolved types in mascotTypes).
// Rounds still decide "this spawn is a Mascot" exactly as before (economy.zombieMix.mascot); the zombie manager
// then calls pickMascotVariant once it has chosen the spawn point, and game/rounds.ts asks mascotDebutIn(round) to
// force a new costume's first appearance in its unlock round.
//   pickMascotVariant(round, zone, random)   weight 1 per unlocked costume, x mascotPicking.homeWeight in a home zone.
//                                            With only one costume unlocked nothing random is drawn (rounds 10-12
//                                            play exactly as they did before costumes existed).
//   mascotDebutIn(round)                     the costume whose unlock round this is, or null
// Both take an optional costume table (tests); the game always uses config's.
// =============================================================================

import { mascotPicking, mascotVariants } from '../config/zombies.ts';
import type { MascotVariantId } from '../config/zombies.ts';

/** The costume fields picking reads (a full config entry or a test's wardrobe entry). */
export interface MascotVariantChoice {
  unlockRound: number;
  homeZones: readonly string[];
}

export const MASCOT_VARIANT_IDS: MascotVariantId[] = Object.keys(mascotVariants) as MascotVariantId[];

function weightOf(costume: MascotVariantChoice, zone: string | null): number {
  return zone !== null && costume.homeZones.includes(zone) ? mascotPicking.homeWeight : 1;
}

/** The costume for a Mascot spawning in `round` at a point in `zone` (null = no zone bias: a chute or an explicit spot). */
export function pickMascotVariant(round: number, zone?: string | null, random?: () => number): MascotVariantId;
export function pickMascotVariant<K extends string>(
  round: number,
  zone: string | null | undefined,
  random: (() => number) | undefined,
  table: Readonly<Record<K, MascotVariantChoice>>,
): K;
export function pickMascotVariant(
  round: number,
  zone: string | null = null,
  random: () => number = Math.random,
  table: Readonly<Record<string, MascotVariantChoice>> = mascotVariants,
): string {
  let total = 0, count = 0, only: string | null = null, first: string | null = null;
  for (const id in table) {
    if (first === null || table[id].unlockRound < table[first].unlockRound) first = id;
    if (table[id].unlockRound > round) continue;
    total += weightOf(table[id], zone);
    count += 1;
    only = id;
  }
  if (count === 0) {
    if (first === null) throw new Error('pickMascotVariant: costume table is empty');
    return first; // before any costume is unlocked (a debug spawn in round 1): the earliest one
  }
  if (only === null) throw new Error('pickMascotVariant: costume table is empty');
  if (count === 1) return only;
  let roll = random() * total;
  for (const id in table) {
    if (table[id].unlockRound > round) continue;
    roll -= weightOf(table[id], zone);
    if (roll < 0) return id;
  }
  return only; // (rounding at the very top of the range)
}

/** The costume that debuts in `round` (its unlockRound), or null. */
export function mascotDebutIn(round: number): MascotVariantId | null;
export function mascotDebutIn<K extends string>(
  round: number,
  table: Readonly<Record<K, MascotVariantChoice>>,
): K | null;
export function mascotDebutIn(round: number, table: Readonly<Record<string, MascotVariantChoice>> = mascotVariants): string | null {
  for (const id in table) if (table[id].unlockRound === round) return id;
  return null;
}
