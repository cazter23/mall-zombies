// The Survival Guide's counters: listens to the bus and fills in the permanent record (game/guideSave.ts).
// A page is SEEN when its subject first appears (or dies), and counts every kill of it that pays: not a fan
// (noRewards), not in an assisted run, not after the player has died. Stages come from config/guide.ts guideStage.
// 'guideEntry' { entryId, stage, pa? } announces a page appearing (stage 1) or gaining a paragraph (2, 3: with a PA line).
//
// Save & Quit replays the current round, so kills counted during it must not be counted again: `credited` is what this
// round has already been counted (it travels in the guide record's `replay`), `replayed` is this attempt's count, and
// only what an attempt earns beyond `credited` is new. (The same rule as game/challenges.js, kept apart on purpose:
// the two records are written separately and either may be cleared without the other.)
import { guideEntries, guideEntry, guideEntryId, guideStage, guideNotices, guideDebug, incentiveEntries, incentiveEntry } from '../config/guide.ts';
import type { GuideEntryConfig, GuideIncentiveEntryConfig } from '../config/guide.ts';
import type { EventBus, ZombieLike } from './events.ts';
import type { GuideSaveController } from './guideSave.ts';

/** One Survival Guide page with where it stands. */
export interface GuidePage {
  entry: GuideEntryConfig;
  seen: boolean;
  kills: number;
  stage: number;
}

/** Discovered employee incentives: the summary and the items. */
export interface GuideIncentivesSummary {
  found: number;
  total: number;
  complete: boolean;
  items: (GuideIncentiveEntryConfig & { discovered: boolean })[];
}

/** Options supplied to createGuide. */
export interface GuideOptions {
  events: EventBus;
  state: { assisted: boolean; over: boolean };
  save: Pick<GuideSaveController, 'seen' | 'kills' | 'see' | 'add' | 'flush' | 'discover' | 'discovered' | 'forgetIncentive' | 'dirty' | 'replay' | 'setReplay' | 'clear'>;
}

/** The Survival Guide controller returned by createGuide. */
export interface GuideController {
  /** Every page with where it stands: [{ entry, seen, kills, stage }], in book order. */
  pages(): GuidePage[];
  /** Discovered employee incentives summary + items. */
  incentives(): GuideIncentivesSummary;
  /** Developer shortcut for incentives: g.guide.debugIncentive(id | 'all', 'discover' | 'clear'). */
  debugIncentive(id: string, action?: string): string;
  /** Write unsaved counts now (main.ts: the page is closing). No-op when storage is already current. */
  flush(): boolean;
  reset(): void;
  /** Developer shortcut: g.guide.debug('mallWalker', 'add', 25) | 'see' | 'complete' | 'clear'. Never a replay. */
  debug(id: string, action: string, amount?: number): string;
}

export function createGuide({ events, state, save }: GuideOptions): GuideController {
  const credited = new Map<string, number>(); // page id -> kills this unfinished round has been counted, over every attempt at it
  const replayed = new Map<string, number>(); // page id -> kills this attempt at the round has made so far
  function newlyEarned(id: string, amount: number): number {
    const before = replayed.get(id) ?? 0, after = before + amount, paid = credited.get(id) ?? 0;
    replayed.set(id, after);
    if (after > paid) credited.set(id, after);
    return Math.max(0, after - Math.max(paid, before));
  }
  const clearRound = (): void => { credited.clear(); replayed.clear(); };
  const counting = (): boolean => !state.assisted && !state.over;
  const stageOf = (entry: GuideEntryConfig): number => guideStage(entry, { seen: save.seen(entry.id), kills: save.kills(entry.id) });

  // Apply a change to one page and announce what it did to the page's stage.
  function change(entry: GuideEntryConfig, apply: () => void): number {
    const before = stageOf(entry);
    apply();
    const stage = stageOf(entry);
    if (stage <= before) return stage;
    save.flush(); // a page appearing or gaining a paragraph is rare: worth a write at once
    events.emit('guideEntry', { entryId: entry.id, stage, ...(stage >= 2 ? { pa: guideNotices.pa(entry.name, stage) } : {}) });
    return stage;
  }
  function entryOf(zombie: ZombieLike): GuideEntryConfig | null {
    const type = zombie?.type;
    if (!type || typeof type.id !== 'string') return null;
    const id = guideEntryId({ boss: type.boss, gold: type.gold, variant: type.variant, id: type.id });
    return id ? guideEntry(id) : null;
  }
  function sight(zombie: ZombieLike): void {
    const entry = entryOf(zombie);
    if (!entry || !counting() || zombie.noRewards) return;
    change(entry, () => save.see(entry.id));
  }

  // Sightings: a type's first spawn of the run, each Mascot costume's, a gold Mascot, a boss walking in.
  for (const name of ['typeIntro', 'mascotVariantIntro', 'mascotGold', 'bossSpawn'] as const) events.on(name, ({ zombie }) => sight(zombie));
  events.on('kill', ({ zombie }) => {
    const entry = entryOf(zombie);
    if (!entry || !counting() || zombie.noRewards) return;
    const amount = newlyEarned(entry.id, 1);
    change(entry, () => { save.see(entry.id); if (amount > 0) save.add(entry.id, amount); });
  });
  events.on('powerUpCollect', ({ id }) => {
    const entry = incentiveEntry(id);
    if (!entry || !counting() || !save.discover(entry.id)) return;
    save.flush();
    const found = incentiveEntries.filter((candidate) => save.discovered(candidate.id)).length;
    events.emit('incentiveDiscovered', {
      id: entry.id,
      name: entry.name,
      icon: entry.icon,
      tier: entry.tier,
      found,
      total: incentiveEntries.length,
    });
  });

  // Nothing new = no write.
  const flushIfDirty = (): boolean => (save.dirty ? save.flush() : false);
  events.on('runEnd', flushIfDirty);
  // Save & Quit keeps the counts and records what the round it will replay has already been counted.
  events.on('runSaved', () => { save.setReplay(Object.fromEntries(credited)); save.flush(); });
  events.on('roundStart', clearRound); // (the save's snapshot moves here: nothing before it is replayed)
  events.on('runLoaded', () => { // (after the load's own reset and any 'roundStart' its restore announced)
    clearRound();
    for (const [id, amount] of Object.entries(save.replay)) credited.set(id, amount);
  });
  // Quit to title and Restart run end a run without a 'runEnd': write what it counted.
  events.on('runReset', flushIfDirty);

  return {
    /** Every page with where it stands: [{ entry, seen, kills, stage }], in book order. */
    pages() {
      return guideEntries.map((entry) => ({ entry, seen: save.seen(entry.id) || !!entry.alwaysSeen, kills: save.kills(entry.id), stage: stageOf(entry) }));
    },
    /** Discovered employee incentives summary + items. */
    incentives() {
      const items = incentiveEntries.map((entry) => ({ ...entry, discovered: save.discovered(entry.id) }));
      const found = items.filter((item) => item.discovered).length;
      return { found, total: items.length, complete: found === items.length, items };
    },
    /** Developer shortcut for incentives: g.guide.debugIncentive(id | 'all', 'discover' | 'clear'). */
    debugIncentive(id, action = 'discover') {
      const ids = id === 'all' ? incentiveEntries.map((entry) => entry.id) : incentiveEntry(id) ? [id] : [];
      if (!ids.length || !['discover', 'clear'].includes(action)) return "Use g.guide.debugIncentive(id | 'all', 'discover' | 'clear')";
      for (const each of ids) action === 'discover' ? save.discover(each) : save.forgetIncentive(each);
      save.flush();
      const found = incentiveEntries.filter((entry) => save.discovered(entry.id)).length;
      return `Incentives: ${found} / ${incentiveEntries.length}`;
    },
    /** Write unsaved counts now (main.ts: the page is closing). No-op when storage is already current. */
    flush: flushIfDirty,
    reset: clearRound,
    /** Developer shortcut: g.guide.debug('mallWalker', 'add', 25) | 'see' | 'complete' | 'clear'. Never a replay. */
    debug(id, action, amount = 1) {
      const entry = guideEntry(id);
      if (!entry) return guideDebug.unknown;
      if (action === 'clear') {
        save.clear(id);
        events.emit('guideEntry', { entryId: id, stage: stageOf(entry) });
        return guideDebug.cleared(entry.name);
      }
      if (!['add', 'see', 'complete'].includes(action)) return guideDebug.usage;
      if (action === 'add' && (!Number.isSafeInteger(amount) || amount <= 0)) return guideDebug.invalidAmount;
      const add = action === 'add' ? amount : action === 'complete' ? Math.max(0, entry.tipAt - save.kills(id)) : 0;
      const stage = change(entry, () => { save.see(id); if (add > 0) save.add(id, add); });
      save.flush();
      return guideDebug.changed(entry.name, save.kills(id), stage);
    },
  };
}
