// The challenges the player pinned on the board (up to config/challengeBoard.ts maxPins), in the order they were pinned. Ids come from
// game/challengeCatalog.ts; one the catalogue no longer knows is kept in storage but skipped by whoever reads it. Inject storage in Node; the
// browser supplies localStorage. Written on every change (a pin is a menu click, not a kill). A NEWER version in storage is left untouched.
import { challengeBoard } from '../config/challengeBoard.ts';
import { getDefaultStorage } from '../core/storage.ts';

const { key: storageKey, version } = challengeBoard.storage;

/** The storage seam challengePins reads and writes (localStorage in the browser, a fake in tests). */
export interface ChallengePinsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Options supplied to createChallengePins. */
export interface ChallengePinsOptions {
  storage?: ChallengePinsStorage | Storage | null;
  key?: string;
}

/** The pinned-challenge controller returned by createChallengePins. */
export interface ChallengePinsController {
  readonly ids: string[];
  readonly full: boolean;
  has(id: string): boolean;
  /** Pin or unpin. Returns true when it is now pinned, false when unpinned, null when the board is full (nothing changed). */
  toggle(id: string): boolean | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createChallengePins({ storage, key = storageKey }: ChallengePinsOptions = {}): ChallengePinsController {
  let ids: string[] = [];
  let newer = false;
  try {
    if (storage === undefined) storage = getDefaultStorage();
    const raw: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
    if (isRecord(raw) && typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > version) newer = true;
    else if (isRecord(raw) && raw.version === version && Array.isArray(raw.pins)) {
      ids = [...new Set(raw.pins.filter((id): id is string => typeof id === 'string'))].slice(0, challengeBoard.maxPins);
    }
  } catch {
    storage = null; // (a throwing or disabled store: pins live in memory for this session)
  }

  function write(): boolean {
    if (newer || !storage) return false;
    try { storage.setItem(key, JSON.stringify({ version, pins: ids })); return true; } catch { return false; }
  }

  return {
    get ids() { return [...ids]; },
    get full() { return ids.length >= challengeBoard.maxPins; },
    has: id => ids.includes(id),
    /** Pin or unpin. Returns true when it is now pinned, false when unpinned, null when the board is full (nothing changed). */
    toggle(id) {
      if (ids.includes(id)) { ids = ids.filter(other => other !== id); write(); return false; }
      if (ids.length >= challengeBoard.maxPins) return null;
      ids = [...ids, id];
      write();
      return true;
    },
  };
}
