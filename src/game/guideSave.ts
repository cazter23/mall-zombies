// The Survival Guide's permanent record: which pages have been seen and how many of each subject were cleared.
// Its own localStorage key (config/guide.ts guideStorage), apart from the run save, career stats and skins.
// Inject storage in Node; the browser supplies its own. Counting changes memory only: game/guide.ts decides when to
// write (a page gaining a paragraph, a run ending, Save & Quit, the page closing), never once per kill.
import { guideStorage, guideEntry, incentiveEntry } from '../config/guide.ts';
import { lostItem } from '../config/lostFound.ts';
import { getDefaultStorage } from '../core/storage.ts';

/** The storage seam guideSave writes through (localStorage in the browser, a fake in tests). */
export interface GuideSaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The Survival Guide's permanent record (the shape written to storage). */
export interface GuideSaveData {
  version: number;
  seen: Record<string, boolean>;
  kills: Record<string, number>;
  found: Record<string, boolean>;
  discovered: Record<string, boolean>;
  replay?: Record<string, number>;
}

/** Options supplied to createGuideSave. */
export interface GuideSaveOptions {
  storage?: GuideSaveStorage | Storage | null;
  key?: string;
}

/** The guide-save controller returned by createGuideSave. */
export interface GuideSaveController {
  kills(id: string): number;
  seen(id: string): boolean;
  snapshot(): GuideSaveData;
  /** Mark a page seen. True when that is news. */
  see(id: string): boolean;
  /** Add kills to a page (memory only). Returns the new count. */
  add(id: string, amount?: number): number;
  /** Lost property: is this item logged? */
  found(id: string): boolean;
  /** Log an item (memory only: game/lostFound.ts writes at once). True when that is news. */
  find(id: string): boolean;
  /** Debug: un-log an item. */
  lose(id: string): void;
  /** Employee incentives: has this incentive type been picked up at least once? */
  discovered(id: string): boolean;
  /** Record a picked-up incentive type (memory only: game/guide.ts flushes at once). True when first discovered. */
  discover(id: string): boolean;
  /** Debug: un-discover an incentive type. */
  forgetIncentive(id: string): void;
  /** True while memory holds something storage does not. */
  readonly dirty: boolean;
  /** What the round a saved run will replay has already been counted, by page id. Written by Save & Quit only. */
  readonly replay: Record<string, number>;
  setReplay(amounts: unknown): void;
  /** Debug: empty one page and write at once. */
  clear(id: string): boolean;
  flush(): boolean;
}

const blank = (): GuideSaveData => ({ version: guideStorage.version, seen: {}, kills: {}, found: {}, discovered: {} }); // found: lost property; discovered: incentives
const object = (value: unknown): Record<string, unknown> =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
const whole = (value: unknown): number => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0);
// Only pages the book has: an unknown id (a later build's page, or junk) is dropped, never trusted as a key.
const counts = (value: unknown): Record<string, number> => Object.fromEntries(Object.entries(object(value))
  .filter(([id, count]) => guideEntry(id) && whole(count) > 0).map(([id, count]): [string, number] => [id, whole(count)]));

function normalize(raw: unknown): GuideSaveData {
  const data = blank();
  const record = object(raw);
  if (record.version !== guideStorage.version) return data;
  data.kills = counts(record.kills);
  for (const [id, seen] of Object.entries(object(record.seen))) if (guideEntry(id) && seen === true) data.seen[id] = true;
  for (const [id, found] of Object.entries(object(record.found))) if (lostItem(id) && found === true) data.found[id] = true; // (absent in a record from before Lost and Found: nothing found)
  for (const [id, known] of Object.entries(object(record.discovered))) if (incentiveEntry(id) && known === true) data.discovered[id] = true;
  // What the round a Save & Quit will replay has already been counted (game/guide.ts), by page id.
  const replay = counts(record.replay);
  if (Object.keys(replay).length) data.replay = replay;
  return data;
}

export function createGuideSave({ storage, key = guideStorage.key }: GuideSaveOptions = {}): GuideSaveController {
  let data = blank();
  let newer = false; // a later build's record is in storage: read nothing from it and never overwrite it
  let dirty = false; // memory holds something storage does not
  const cleared = new Set<string>(); // pages the debug command emptied: a merge must not bring their old count back
  const lost = new Set<string>(); // lost property the debug command un-logged: likewise
  const forgotten = new Set<string>(); // incentives the debug command cleared: likewise

  function read(): GuideSaveData {
    const raw: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
    const version = object(raw).version;
    if (typeof version === 'number' && Number.isFinite(version) && version > guideStorage.version) {
      newer = true;
      return blank();
    }
    return normalize(raw);
  }

  try {
    if (storage === undefined) storage = getDefaultStorage();
    data = read();
  } catch { /* missing, corrupt or blocked storage starts in memory */ }

  const kills = (id: string): number => data.kills[id] ?? 0;
  const seen = (id: string): boolean => data.seen[id] === true;

  function flush(): boolean {
    if (newer || !storage) return false;
    try {
      // Another tab may have written since this one loaded: keep the larger count of each page, and every sighting.
      let stored: GuideSaveData;
      try { stored = read(); } catch (error) {
        if (!(error instanceof SyntaxError)) return false;
        stored = blank();
      }
      if (newer) return false;
      for (const [id, count] of Object.entries(stored.kills)) if (!cleared.has(id)) data.kills[id] = Math.max(kills(id), count);
      for (const id of Object.keys(stored.seen)) if (!cleared.has(id)) data.seen[id] = true;
      for (const id of Object.keys(stored.found)) if (!lost.has(id)) data.found[id] = true;
      for (const id of Object.keys(stored.discovered)) if (!forgotten.has(id)) data.discovered[id] = true;
      storage.setItem(key, JSON.stringify(data));
      cleared.clear();
      lost.clear();
      forgotten.clear();
      dirty = false;
      return true;
    } catch {
      return false;
    }
  }

  return {
    kills,
    seen,
    snapshot: () => structuredClone(data),
    /** Mark a page seen. True when that is news. */
    see(id) {
      if (!guideEntry(id) || seen(id)) return false;
      data.seen[id] = true;
      dirty = true;
      return true;
    },
    /** Add kills to a page (memory only). Returns the new count. */
    add(id, amount = 1) {
      if (!guideEntry(id) || whole(amount) <= 0) return kills(id);
      data.kills[id] = kills(id) + whole(amount);
      dirty = true;
      return data.kills[id];
    },
    /** Lost property: is this item logged? */
    found: (id) => data.found[id] === true,
    /** Log an item (memory only: game/lostFound.ts writes at once). True when that is news. */
    find(id) {
      if (!lostItem(id) || data.found[id] === true) return false;
      data.found[id] = true;
      dirty = true;
      return true;
    },
    /** Debug: un-log an item. */
    lose(id) {
      delete data.found[id];
      lost.add(id);
      dirty = true;
    },
    /** Employee incentives: has this incentive type been picked up at least once? */
    discovered: (id) => data.discovered[id] === true,
    /** Record a picked-up incentive type (memory only: game/guide.ts flushes at once). True when first discovered. */
    discover(id) {
      if (!incentiveEntry(id) || data.discovered[id] === true) return false;
      forgotten.delete(id);
      data.discovered[id] = true;
      dirty = true;
      return true;
    },
    /** Debug: un-discover an incentive type. */
    forgetIncentive(id) {
      delete data.discovered[id];
      forgotten.add(id);
      dirty = true;
    },
    /** True while memory holds something storage does not. */
    get dirty() { return dirty; },
    /** What the round a saved run will replay has already been counted, by page id. Written by Save & Quit only. */
    get replay() { return { ...(data.replay ?? {}) }; },
    setReplay(amounts) {
      const replay = counts(amounts);
      if (Object.keys(replay).length) data.replay = replay;
      else delete data.replay;
      dirty = true;
    },
    /** Debug: empty one page and write at once. */
    clear(id) {
      delete data.kills[id];
      delete data.seen[id];
      cleared.add(id);
      dirty = true;
      return flush();
    },
    flush,
  };
}
