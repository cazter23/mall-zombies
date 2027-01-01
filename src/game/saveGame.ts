// =============================================================================
// SAVE & QUIT: one save slot, Black Ops 6 style. No DOM: the browser passes localStorage (tests pass their own storage).
//
// The rules (the user's): saving ENDS the run; you can save at any time while alive and at full health; the save is the
// run as it stood at the START of the current round (points, purchases and Closing Time progress made since are not
// kept); loading deletes the slot and replays that round from its break, with the same draws (boss, Flash Sale, claw site).
//
// How: each 'roundStart' raises a flag, and at the end of that tick (after every 'roundStart' listener has rolled its
// draws) createGame calls update(), which takes a snapshot: every save step's serialize(), as plain JSON. Nothing about
// live zombies is ever saved. saveAndQuit() writes that snapshot; load() runs Play again's reset, then every step's restore.
//
//   const saves = createSaveGame({ steps, events, stats, state, rounds, resetRun, storage })
//     steps          [[name, serialize, restore(data)], ...] in restore order (createGame.js saveSteps)
//   saves.markRoundStart()   a round began: snapshot at the end of this tick
//   saves.update()           (end of each tick) takes the pending snapshot
//   saves.canSave()          { ok, reason }: a round has started, you are alive, at full health
//   saves.saveAndQuit()      writes the slot, announces 'runSaved' { round }; the caller ends the run (main.js: to the title)
//   saves.peek()             { round, savedAt, arena } or null (arena: the saved 'arena' step, if any); an older version's save is dropped (saves.dropped turns true once)
//   saves.load()             true if a run was loaded: the slot is deleted FIRST, then reset + restore; 'runLoaded' { round }
//   saves.discard()          delete the slot (Play from the title with a save present)
//   saves.reset()            Play again: no snapshot yet
// =============================================================================
import { save as cfg } from '../config/save.ts';
import type { SaveConfig } from '../config/save.ts';
import type { EventBus } from './events.ts';
import { getDefaultStorage } from '../core/storage.ts';

/** One save step: its name, serialize() and restore(data). */
export type SaveStep = readonly [
  name: string,
  serialize: () => unknown,
  restore: (data: unknown) => void,
];

/** The key/value store Save & Quit reads and writes (localStorage in the browser, a map in tests). */
export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The stats fields Save & Quit reads to decide whether a save is allowed. */
export interface SaveGameStats {
  health: number;
  maxHealth: number;
}

/** The game state fields Save & Quit reads. */
export interface SaveGameState {
  over: boolean;
  winPending?: boolean;
}

/** The rounds fields Save & Quit reads. */
export interface SaveGameRounds {
  readonly round: number;
}

/** Options supplied to createSaveGame. */
export interface SaveGameOptions {
  steps: readonly SaveStep[];
  events: EventBus;
  stats: SaveGameStats;
  state: SaveGameState;
  rounds: SaveGameRounds;
  resetRun: () => void;
  storage?: SaveStorage | null;
  config?: SaveConfig;
}

/** A run snapshot (the start of the current round). */
export interface SaveGameSnapshot {
  round: number;
  data: Record<string, unknown>;
}

/** What canSave() reports. */
export interface SaveGameCanSave {
  ok: boolean;
  reason: string | null;
}

/** What peek() reports for the title's Continue button. */
export interface SaveGamePeek {
  round: number;
  savedAt?: string;
  arena: string | null;
  mode: string;
}

/** The save-slot controller returned by createSaveGame. */
export interface SaveGame {
  readonly snapshot: SaveGameSnapshot | null;
  readonly dropped: boolean;
  takeNotice(): string | null;
  readonly stepNames: string[];
  serializeNow(): Record<string, unknown>;
  markRoundStart(): void;
  update(): void;
  canSave(): SaveGameCanSave;
  saveAndQuit(): boolean;
  peek(): SaveGamePeek | null;
  load(): boolean;
  discard(): void;
  reset(): void;
}

interface ValidSavedSave {
  version: number;
  round: number;
  savedAt?: unknown;
  data: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function memoryStorage(): SaveStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, String(value)); },
    removeItem: (key) => { items.delete(key); },
  };
}

export function createSaveGame({
  steps,
  events,
  stats,
  state,
  rounds,
  resetRun,
  storage,
  config = cfg,
}: SaveGameOptions): SaveGame {
  let target: SaveStorage;
  let persistent = true; // false: the browser refuses storage, so a "save" would only live until the tab closes
  if (storage) {
    target = storage;
  } else {
    try {
      target = getDefaultStorage() ?? memoryStorage();
    } catch {
      target = memoryStorage(); // (blocked storage must never stop the game)
      persistent = false;
    }
  }
  let pending = false;
  let snapshot: SaveGameSnapshot | null = null; // { round, data } at the start of the current round
  let dropped = false;
  let failed = false; // the last write was refused (storage full): the button says so until the next round's snapshot
  let notice: string | null = null; // one line for the title screen: a save was dropped, or a newer build's save was left alone

  const read = (): unknown => {
    try {
      return JSON.parse(target.getItem(config.storageKey) ?? 'null');
    } catch {
      return null;
    }
  };
  const remove = (): void => {
    try { target.removeItem(config.storageKey); } catch { /* (nothing to do) */ }
  };
  const valid = (saved: unknown): saved is ValidSavedSave => {
    if (!isRecord(saved)) return false;
    return saved.version === config.version
      && typeof saved.round === 'number' && Number.isInteger(saved.round)
      && Boolean(saved.data);
  };
  // A save from a NEWER build: this one can't read it, and must not delete it either (as the career record, guide and skins do).
  const newer = (saved: unknown): boolean => {
    if (!isRecord(saved)) return false;
    return typeof saved.version === 'number' && Number.isInteger(saved.version) && saved.version > config.version;
  };
  const drop = (): void => { dropped = true; notice = config.droppedNotice; };

  const serializeAll = (): Record<string, unknown> => {
    const text = JSON.stringify(Object.fromEntries(steps.map(([name, serialize]) => [name, serialize()])));
    const parsed: unknown = JSON.parse(text ?? 'null');
    return isRecord(parsed) ? parsed : {};
  };

  return {
    get snapshot() { return snapshot; },
    /** True once an older version's save was found and dropped (main.js shows a notice). */
    get dropped() { return dropped; },
    /** The title's line about the slot (config droppedNotice / newerNotice), handed out once; null when there is none. */
    takeNotice() {
      const text = notice;
      notice = null;
      return text;
    },
    stepNames: steps.map(([name]) => name),

    /** What a snapshot taken right now would hold (tests: a load must give back exactly what was saved). */
    serializeNow: serializeAll,

    markRoundStart() {
      pending = true;
    },

    update() {
      if (!pending || state.over) return;
      pending = false;
      failed = false; // (a new round: worth another try)
      snapshot = { round: rounds.round, data: serializeAll() };
    },

    canSave() {
      if (state.over) return { ok: false, reason: config.reasons.dead };
      if (state.winPending) return { ok: false, reason: config.reasons.shiftComplete }; // (the win receipt is up: Clock out or overtime first)
      if (!snapshot) return { ok: false, reason: config.reasons.noRound };
      if (stats.health < stats.maxHealth) return { ok: false, reason: config.reasons.hurt };
      if (!persistent) return { ok: false, reason: config.reasons.blocked };
      if (failed) return { ok: false, reason: config.reasons.full };
      return { ok: true, reason: null };
    },

    saveAndQuit() {
      if (!this.canSave().ok) return false;
      // A snapshot that is due (a round or overtime began and no tick has run since: the pause screen comes up right after
      // Stay for overtime) is taken now, or the save would be the round before it.
      if (snapshot) this.update();
      const current = snapshot;
      if (!current) return false;
      try {
        target.setItem(config.storageKey, JSON.stringify({
          version: config.version, round: current.round, savedAt: new Date().toISOString(), data: current.data,
        }));
      } catch {
        failed = true; // (canSave now gives the reason: main.js redraws the pause card)
        return false; // (storage full or blocked: the run goes on)
      }
      events.emit('runSaved', { round: current.round });
      return true;
    },

    peek() {
      const saved = read();
      if (!saved) return null;
      if (newer(saved)) {
        notice = config.newerNotice;
        return null;
      }
      if (!valid(saved)) {
        remove();
        drop();
        return null;
      }
      const data = isRecord(saved.data) ? saved.data : {};
      return {
        round: saved.round,
        savedAt: typeof saved.savedAt === 'string' ? saved.savedAt : undefined,
        arena: typeof data.arena === 'string' ? data.arena : null,
        mode: typeof data.mode === 'string' ? data.mode : (data.arena ? 'arena' : 'standard'),
      }; // (arena/mode: for the title Continue button)
    },

    load() {
      const saved = read();
      if (newer(saved)) {
        notice = config.newerNotice;
        return false;
      }
      remove(); // (first: a load that fails part-way can't be loaded again)
      if (!valid(saved)) {
        if (saved) drop();
        return false;
      }
      resetRun();
      const data = isRecord(saved.data) ? saved.data : {};
      const restored = structuredClone(data);
      try {
        for (const [name, , restore] of steps) if (restored[name] !== undefined) restore(restored[name]);
      } catch (error) {
        console.warn('Save & Quit: the save could not be loaded', error);
        resetRun();
        drop();
        return false;
      }
      snapshot = { round: saved.round, data: structuredClone(data) }; // (save again straight away = the same save)
      pending = false;
      events.emit('runLoaded', { round: saved.round });
      return true;
    },

    discard() {
      if (!newer(read())) remove(); // (a newer build's save was never offered as Continue: Play does not delete it)
    },

    reset() {
      pending = false;
      snapshot = null;
      failed = false;
    },
  };
}
