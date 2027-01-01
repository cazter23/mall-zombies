// =============================================================================
// WARDROBE (g.wardrobe): what the player owns and wears this run, and the ONLY code that changes stats for clothes.
// An item is data (config/wardrobe.ts): its `factors` are multiplied into the stats object when it goes on and divided
// out when it comes off, the same way incentives do, so the two stack in any order. The interaction system handles payment.
//
//   buy(id)        own it and put it on (a rack: game/features/wardrobeFixtures.js)
//   wear(id)       put on something you own, any slot (the fitting-room picker); false if not owned or already on
//   ownedIn(slot)  owned ids of a slot, in config order
//   statLines(id)  what putting `id` on does, in words: [{ stat, text, good }] (config/wardrobe.ts `lines`; no numbers, config/effectWords.ts)
//   wornLines(id)  the same words for a WORN item: the pause screen's rail; [] if not worn
//   ticketDetail(id)  the shelf ticket's text: joke line · stat lines · what it replaces
//   grantAll()     own everything (debug command); only empty slots get dressed
//   reset()        a new run: clears the lists and never touches stats (resetPlayerStats does that, right after)
// =============================================================================
import { wardrobeItems, wardrobeSlots, statBetter } from '../config/wardrobe.ts';
import { fillSize } from '../config/effectWords.ts';
import type { EventBus } from './events.ts';
import type { PlayerStats } from '../player/stats.ts';

/** One stat described in words (no numbers). */
export interface WardrobeStatLine {
  stat: string;
  text: string;
  good: boolean;
}

/** Plain-data wardrobe state saved by Save & Quit. */
export interface WardrobeSnapshot {
  owned: string[];
  worn: Record<string, string | null>;
}

/** Options supplied to createWardrobe. */
export interface WardrobeOptions {
  stats: PlayerStats;
  player: { sprintMeter: number };
  events: EventBus;
}

/** The wardrobe controller returned by createWardrobe. */
export interface WardrobeController {
  owns(id: string): boolean;
  wearing(slot: string): string | null;
  ownedIn(slot: string): string[];
  readonly status: WardrobeSnapshot;
  readonly canChange: boolean;
  buy(id: string): boolean;
  wear(id: string): boolean;
  grantAll(): void;
  statLines(id: string): WardrobeStatLine[];
  wornLines(id: string): WardrobeStatLine[];
  replaces(id: string): string;
  ticketDetail(id: string): string;
  serialize(): WardrobeSnapshot;
  restore(data: WardrobeSnapshot): void;
  reset(): void;
}

/** The numeric stats a wardrobe factor may scale (config/wardrobe.ts factors name only numeric stats). */
type NumericStatKey = { [K in keyof PlayerStats]: PlayerStats[K] extends number ? K : never }[keyof PlayerStats];

const emptyOutfit = (): Record<string, string | null> =>
  Object.fromEntries(Object.keys(wardrobeSlots).map((slot): [string, string | null] => [slot, null]));
const ITEM_IDS = Object.keys(wardrobeItems);

export function createWardrobe({ stats, player, events }: WardrobeOptions): WardrobeController {
  const owned = new Set<string>();
  let worn: Record<string, string | null> = emptyOutfit();

  function equip(id: string): void {
    const { slot, factors } = wardrobeItems[id];
    const removed = worn[slot];
    if (removed) {
      for (const [stat, factor] of Object.entries(wardrobeItems[removed].factors)) stats[stat as NumericStatKey] /= factor;
    }
    worn[slot] = id;
    for (const [stat, factor] of Object.entries(factors)) stats[stat as NumericStatKey] *= factor;
    stats.health = Math.min(stats.health, stats.maxHealth);
    player.sprintMeter = Math.min(player.sprintMeter, stats.sprintDuration);
    events.emit('wardrobeChange', { slot, worn: id, removed });
  }

  // What an item does, in words: its own `lines` (config/wardrobe.ts), upsides first. The size word comes from the factor's size, in the fixed bands of
  // config/effectWords.ts; whether a line is an upside follows the factor's direction. No number is ever shown.
  function wordsOf(id: string): WardrobeStatLine[] {
    const item = wardrobeItems[id];
    return item.lines
      .map(({ effect, text }) => {
        const stat = effect ?? '';
        const factor = item.factors[stat];
        return { stat, text: fillSize(text, factor), good: (factor > 1) === (statBetter[stat] === 'higher') };
      })
      .sort((a, b) => Number(b.good) - Number(a.good));
  }

  // What putting `id` on would do (the shelf ticket, the fitting room); [] when it is already on.
  function statLines(id: string): WardrobeStatLine[] {
    return worn[wardrobeItems[id].slot] === id ? [] : wordsOf(id);
  }

  // What a worn item is doing (the pause screen's rail); [] when it is not worn.
  function wornLines(id: string): WardrobeStatLine[] {
    const item = wardrobeItems[id];
    return item && worn[item.slot] === id ? wordsOf(id) : [];
  }

  return {
    owns: (id) => owned.has(id),
    wearing: (slot) => worn[slot] ?? null,
    ownedIn: (slot) => ITEM_IDS.filter((id) => wardrobeItems[id].slot === slot && owned.has(id)),
    get status() { return { owned: [...owned], worn: { ...worn } }; },
    /** Something owned that isn't on: the fitting room has a job. */
    get canChange() { return [...owned].some((id) => worn[wardrobeItems[id].slot] !== id); },

    buy(id) {
      if (!Object.hasOwn(wardrobeItems, id) || owned.has(id)) return false;
      owned.add(id);
      equip(id);
      return true;
    },

    wear(id) {
      if (!owned.has(id) || worn[wardrobeItems[id].slot] === id) return false;
      equip(id);
      return true;
    },

    grantAll() {
      for (const id of ITEM_IDS) {
        if (owned.has(id)) continue;
        owned.add(id);
        if (!worn[wardrobeItems[id].slot]) equip(id);
      }
    },

    statLines,
    wornLines,

    /** What this item replaces if put on now: "Replaces Hi-Vis Vest", or "Torso slot" when the slot is empty. */
    replaces(id) {
      const { slot } = wardrobeItems[id];
      const current = worn[slot];
      return current && current !== id ? `Replaces ${wardrobeItems[current].name}` : `${wardrobeSlots[slot]} slot`;
    },

    ticketDetail(id) {
      return [wardrobeItems[id].ticket, ...statLines(id).map((l) => l.text), this.replaces(id)].join(' · ');
    },

    // Save & Quit (game/saveGame.ts). The clothes' factors are already in the saved stats, so restore() puts them on WITHOUT
    // multiplying again; 'wardrobeChange' redraws the HUD rail and the body.
    serialize() {
      return { owned: [...owned], worn: { ...worn } };
    },
    restore(data) {
      owned.clear();
      for (const id of data.owned) if (Object.hasOwn(wardrobeItems, id)) owned.add(id);
      worn = { ...emptyOutfit(), ...data.worn };
      for (const [slot, id] of Object.entries(worn)) if (id) events.emit('wardrobeChange', { slot, worn: id, removed: null });
    },

    reset() {
      // Play Again resets the shared stats separately.
      owned.clear();
      worn = emptyOutfit();
    },
  };
}
