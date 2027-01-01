// =============================================================================
// CAREER STATS: persistent results across completed runs.
// Pure data apart from the injected storage object, so aggregation and recovery
// can be tested in Node. The browser wires it to localStorage in main.js.
// =============================================================================

// ARENA SURVIVAL (config/arenas.ts): an arena run counts in the totals and the recent list (marked with its arena), but not
// in the whole mall's bests; each arena keeps its own best round and run count under `arenas` ({ [id]: { best, runs } }).
import { CAREER_STATS_VERSION, PREVIOUS_CAREER_STATS_VERSION, RECENT_RUN_LIMIT, ACCURACY_RECORD_MIN_SHOTS } from '../config/careerStats.ts';
import { arenas, arenaById } from '../config/arenas.ts';
import { bossRush } from '../config/bossRush.ts';
import { getDefaultStorage } from '../core/storage.ts';

export const CAREER_STATS_KEY = 'sunsetGalleria.careerStats';
export { CAREER_STATS_VERSION, RECENT_RUN_LIMIT, ACCURACY_RECORD_MIN_SHOTS };

/** A run's mode in the career records. */
export type CareerRunMode = 'standard' | 'arena' | 'bossRush';

/** Lifetime totals stored in the career ledger. */
export interface CareerTotals {
  runs: number;
  wins: number;
  timeAlive: number;
  kills: number;
  headshotKills: number;
  meleeKills: number;
  shotsFired: number;
  shotsHit: number;
  pointsEarned: number;
  pointsSpent: number;
}

/** Lifetime totals as returned by snapshot(), with computed accuracy. */
export interface CareerTotalsSnapshot extends CareerTotals {
  accuracy: number;
}

/** Personal bests stored in the career ledger. */
export interface CareerBests {
  round: number;
  timeAlive: number;
  kills: number;
  headshotKills: number;
  pointsEarned: number;
  accuracy: number | null;
  fastestWin: number | null;
}

/** One arena's best round and run count. */
export interface CareerArenaRecord {
  best: number;
  runs: number;
}

/** Boss Rush's separate career record. */
export interface CareerBossRushRecord {
  runs: number;
  clears: number;
  fastestClear: number | null;
  bestRound: number;
}

/** A cleaned run record as it appears in the recent list. */
export interface CareerCleanRun {
  round: number;
  timeAlive: number;
  kills: number;
  headshotKills: number;
  meleeKills: number;
  shotsFired: number;
  shotsHit: number;
  pointsEarned: number;
  pointsSpent: number;
  accuracy: number;
  won: boolean;
  winTime: number | null;
  arena: string | null;
  mode: CareerRunMode;
}

/** A recent run with the time it was filed. */
export interface CareerRecentRun extends CareerCleanRun {
  endedAt: string;
}

/** The stored career ledger (normalize() returns this shape). */
export interface CareerStatsData {
  version: number;
  totals: CareerTotals;
  bests: CareerBests;
  recentRuns: CareerRecentRun[];
  arenas: Record<string, CareerArenaRecord>;
  bossRush: CareerBossRushRecord;
}

/** A permanent career record as returned by snapshot(). */
export interface CareerStatsSnapshot {
  version: number;
  totals: CareerTotalsSnapshot;
  bests: CareerBests;
  recentRuns: CareerRecentRun[];
  arenas: Record<string, CareerArenaRecord>;
  bossRush: CareerBossRushRecord;
}

/** The run summary fields career records read (extra fields are ignored). */
export interface CareerRunSummary {
  round?: number;
  timeAlive?: number;
  kills?: number;
  headshotKills?: number;
  meleeKills?: number;
  shotsFired?: number;
  shotsHit?: number;
  pointsEarned?: number;
  pointsSpent?: number;
  won?: boolean;
  winTime?: number | null;
  arena?: string | null;
  mode?: string | null;
  assisted?: boolean;
}

/** The storage object a career ledger reads and writes. */
export interface CareerStatsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Options supplied to createCareerStats. */
export interface CareerStatsOptions {
  storage?: CareerStatsStorage | null;
  key?: string;
  now?: () => Date;
}

/** The result of recordRun(). */
export interface CareerRecordResult {
  saved: boolean;
  reason?: string;
  newRecords: string[];
  snapshot: CareerStatsSnapshot;
}

/** The career ledger controller returned by createCareerStats. */
export interface CareerStatsController {
  snapshot(): CareerStatsSnapshot;
  recordRun(summary: CareerRunSummary, options?: { previousSummary?: CareerRunSummary | null }): CareerRecordResult;
  reset(): CareerStatsSnapshot;
}

const TOTAL_FIELDS = [
  'runs', 'wins', 'timeAlive', 'kills', 'headshotKills', 'meleeKills',
  'shotsFired', 'shotsHit', 'pointsEarned', 'pointsSpent',
] as const;
const TOTAL_SUM_FIELDS = [
  'timeAlive', 'kills', 'headshotKills', 'meleeKills',
  'shotsFired', 'shotsHit', 'pointsEarned', 'pointsSpent',
] as const;
const WHOLE_TOTAL_FIELDS = [
  'runs', 'kills', 'headshotKills', 'meleeKills', 'shotsFired', 'shotsHit', 'pointsEarned', 'pointsSpent',
] as const;
const BEST_NUMBER_FIELDS = ['round', 'timeAlive', 'kills', 'headshotKills', 'pointsEarned'] as const;
const BEST_WHOLE_FIELDS = ['round', 'kills', 'headshotKills', 'pointsEarned'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function blank(): CareerStatsData {
  const totals: CareerTotals = {
    runs: 0, wins: 0, timeAlive: 0, kills: 0, headshotKills: 0, meleeKills: 0,
    shotsFired: 0, shotsHit: 0, pointsEarned: 0, pointsSpent: 0,
  };
  const arenaRecords: Record<string, CareerArenaRecord> = {};
  for (const { id } of arenas.list) arenaRecords[id] = { best: 0, runs: 0 };
  return {
    version: CAREER_STATS_VERSION,
    totals,
    bests: {
      round: 0,
      timeAlive: 0,
      kills: 0,
      headshotKills: 0,
      pointsEarned: 0,
      accuracy: null,
      fastestWin: null,
    },
    recentRuns: [],
    arenas: arenaRecords,
    bossRush: { runs: 0, clears: 0, fastestClear: null, bestRound: 0 },
  };
}

const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);
const whole = (value: unknown): number => Math.floor(number(value));

type CleanRunInput = CareerRunSummary | Record<string, unknown>;

function cleanRun(run: CleanRunInput = {}): CareerCleanRun {
  const cleaned: CareerCleanRun = {
    round: whole(run.round),
    timeAlive: number(run.timeAlive),
    kills: whole(run.kills),
    headshotKills: whole(run.headshotKills),
    meleeKills: whole(run.meleeKills),
    shotsFired: whole(run.shotsFired),
    shotsHit: whole(run.shotsHit),
    pointsEarned: whole(run.pointsEarned),
    pointsSpent: whole(run.pointsSpent),
    accuracy: 0,
    won: false,
    winTime: null,
    arena: null,
    mode: 'standard',
  };
  cleaned.shotsHit = Math.min(cleaned.shotsHit, cleaned.shotsFired);
  cleaned.accuracy = cleaned.shotsFired > 0 ? cleaned.shotsHit / cleaned.shotsFired : 0;
  cleaned.won = run.won === true;
  cleaned.winTime = cleaned.won && typeof run.winTime === 'number' && Number.isFinite(run.winTime) && run.winTime >= 0 ? run.winTime : null;
  const arena = typeof run.arena === 'string' ? run.arena : null;
  cleaned.arena = arena && arenaById(arena) ? arena : null; // (an arena run's id; anything else is a whole-mall run)
  cleaned.mode = run.mode === 'bossRush' ? 'bossRush' : (cleaned.arena ? 'arena' : 'standard');
  return cleaned;
}

function normalize(raw: unknown): CareerStatsData {
  const data = blank();
  if (!isRecord(raw)) return data;
  if (raw.version !== CAREER_STATS_VERSION && raw.version !== PREVIOUS_CAREER_STATS_VERSION) return data;
  const rawTotals = isRecord(raw.totals) ? raw.totals : {};
  for (const field of TOTAL_FIELDS) data.totals[field] = number(rawTotals[field]);
  for (const field of WHOLE_TOTAL_FIELDS) {
    data.totals[field] = whole(data.totals[field]);
  }
  const rawBests = isRecord(raw.bests) ? raw.bests : {};
  if (raw.version === CAREER_STATS_VERSION) {
    data.totals.wins = Math.min(whole(rawTotals.wins), data.totals.runs);
    const fastest = rawBests.fastestWin;
    if (typeof fastest === 'number' && Number.isFinite(fastest) && fastest >= 0) data.bests.fastestWin = fastest;
  } else {
    data.totals.wins = 0;
  }
  data.totals.shotsHit = Math.min(data.totals.shotsHit, data.totals.shotsFired);
  for (const field of BEST_NUMBER_FIELDS) {
    data.bests[field] = number(rawBests[field]);
  }
  for (const field of BEST_WHOLE_FIELDS) data.bests[field] = whole(data.bests[field]);
  const accuracy = rawBests.accuracy;
  data.bests.accuracy = typeof accuracy === 'number' && Number.isFinite(accuracy)
    ? Math.max(0, Math.min(1, accuracy))
    : null;
  const rawArenas = isRecord(raw.arenas) ? raw.arenas : {};
  for (const id of Object.keys(data.arenas)) {
    const saved = isRecord(rawArenas[id]) ? rawArenas[id] : {};
    data.arenas[id] = { best: whole(saved.best), runs: whole(saved.runs) };
  }
  if (isRecord(raw.bossRush)) {
    const savedRush = raw.bossRush;
    data.bossRush.runs = whole(savedRush.runs);
    data.bossRush.clears = Math.min(whole(savedRush.clears), data.bossRush.runs);
    data.bossRush.bestRound = whole(savedRush.bestRound);
    const fastest = savedRush.fastestClear;
    data.bossRush.fastestClear = typeof fastest === 'number' && Number.isFinite(fastest) && fastest >= 0 ? fastest : null;
  }
  data.recentRuns = Array.isArray(raw.recentRuns)
    ? raw.recentRuns.slice(0, RECENT_RUN_LIMIT).map((run): CareerRecentRun => {
      const record = isRecord(run) ? run : {};
      const previous = raw.version === PREVIOUS_CAREER_STATS_VERSION ? { ...record, won: false } : record;
      return {
        ...cleanRun(previous),
        endedAt: typeof record.endedAt === 'string' ? record.endedAt : '',
      };
    })
    : [];
  return data;
}

function clone<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

export function createCareerStats({ storage, key = CAREER_STATS_KEY, now = () => new Date() }: CareerStatsOptions = {}): CareerStatsController {
  let targetStorage = storage;
  let data: CareerStatsData;
  // A save written by a NEWER build than this one (its version is higher than this build knows): its records must not
  // be wiped. This session keeps a blank ledger in memory and never writes over the stored save. (Unknown or corrupt
  // older data is replaced by a blank ledger at the next save, as before.)
  let newerSave = false;
  try {
    targetStorage ??= getDefaultStorage();
    const raw: unknown = JSON.parse(targetStorage?.getItem(key) ?? 'null');
    newerSave = isRecord(raw) && typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > CAREER_STATS_VERSION;
    data = normalize(raw);
  } catch {
    data = blank();
  }

  // Another tab may have recorded runs since this one read the ledger: start from what is stored NOW, so the last writer
  // never wipes the other tab's runs and records. (Nothing stored, or unreadable: this tab's ledger stands.)
  function reread(): void {
    try {
      const raw: unknown = JSON.parse(targetStorage?.getItem(key) ?? 'null');
      if (raw === null) return;
      newerSave = isRecord(raw) && typeof raw.version === 'number' && Number.isFinite(raw.version) && raw.version > CAREER_STATS_VERSION;
      if (!newerSave) data = normalize(raw);
    } catch { /* (keep what this tab has) */ }
  }

  // Every recorded run: a shift worked, its numbers into the totals, and the top of the recent list.
  function addToTotals(run: CareerCleanRun): void {
    data.totals.runs += 1;
    for (const field of TOTAL_SUM_FIELDS) data.totals[field] += run[field];
    data.recentRuns.unshift({ ...run, endedAt: now().toISOString() });
    data.recentRuns.length = Math.min(data.recentRuns.length, RECENT_RUN_LIMIT);
  }

  function save(): boolean {
    if (newerSave) return false;
    try {
      targetStorage?.setItem(key, JSON.stringify(data));
      return true;
    } catch {
      return false; // private/blocked storage must never prevent playing
    }
  }

  return {
    snapshot() {
      const result = clone(data);
      const totals: CareerTotalsSnapshot = {
        ...result.totals,
        accuracy: result.totals.shotsFired > 0
          ? result.totals.shotsHit / result.totals.shotsFired
          : 0,
      };
      return { ...result, totals };
    },

    recordRun(summary, { previousSummary = null } = {}) {
      if (summary?.assisted) return { saved: false, reason: 'assisted', newRecords: [], snapshot: this.snapshot() };
      reread();
      const run = cleanRun(summary);
      const newRecords: string[] = [];
      // Boss Rush: separate records (clears, fastest clear, best round), isolated from whole-mall bests and arenas.
      if (run.mode === 'bossRush') {
        const record = data.bossRush;
        if (previousSummary && run.won) {
          // Overtime finished after the Round 6 clear was already recorded on the victory receipt: add deltas only, never double-count runs/clears.
          const prev = cleanRun(previousSummary);
          if (run.round > record.bestRound) {
            record.bestRound = run.round;
            newRecords.push(bossRush.stats.newBestRound);
          }
          if (run.winTime !== null && (record.fastestClear === null || run.winTime < record.fastestClear)) {
            record.fastestClear = run.winTime;
            newRecords.push(bossRush.stats.newFastestClear);
          }
          for (const field of TOTAL_SUM_FIELDS) {
            data.totals[field] += Math.max(0, run[field] - prev[field]);
          }
          data.totals.shotsHit = Math.min(data.totals.shotsHit, data.totals.shotsFired);
          const matchIdx = data.recentRuns.findIndex((entry) => entry.mode === 'bossRush' && entry.won && entry.winTime === prev.winTime);
          const updated: CareerRecentRun = { ...run, endedAt: now().toISOString() };
          if (matchIdx !== -1) data.recentRuns[matchIdx] = updated;
          else {
            data.recentRuns.unshift(updated);
            data.recentRuns.length = Math.min(data.recentRuns.length, RECENT_RUN_LIMIT);
          }
          save();
          return { saved: true, newRecords, snapshot: this.snapshot() };
        }
        record.runs += 1;
        if (run.round > record.bestRound) {
          record.bestRound = run.round;
          newRecords.push(bossRush.stats.newBestRound);
        }
        if (run.won) {
          record.clears += 1;
          if (run.winTime !== null && (record.fastestClear === null || run.winTime < record.fastestClear)) {
            record.fastestClear = run.winTime;
            newRecords.push(bossRush.stats.newFastestClear);
          }
        }
        addToTotals(run);
        save();
        return { saved: true, newRecords, snapshot: this.snapshot() };
      }
      // An arena run: the totals and the recent list, and its arena's own best round; none of the whole mall's bests.
      if (run.arena) {
        const record = data.arenas[run.arena];
        record.runs += 1;
        if (run.round > record.best) {
          record.best = run.round;
          const arena = arenaById(run.arena);
          newRecords.push(arenas.newRecord(arena ? arena.name : run.arena));
        }
        addToTotals(run);
        save();
        return { saved: true, newRecords, snapshot: this.snapshot() };
      }
      const records: readonly (readonly [typeof BEST_NUMBER_FIELDS[number], string])[] = [
        ['round', 'Highest round'],
        ['timeAlive', 'Longest shift'],
        ['kills', 'Most kills'],
        ['headshotKills', 'Most headshots'],
        ['pointsEarned', 'Most points earned'],
      ];
      for (const [field, label] of records) {
        if (run[field] > data.bests[field]) {
          data.bests[field] = run[field];
          newRecords.push(label);
        }
      }
      if (run.shotsFired >= ACCURACY_RECORD_MIN_SHOTS
          && (data.bests.accuracy === null || run.accuracy > data.bests.accuracy)) {
        data.bests.accuracy = run.accuracy;
        newRecords.push('Best accuracy');
      }

      if (run.won) {
        data.totals.wins += 1;
        if (run.winTime !== null && (data.bests.fastestWin === null || run.winTime < data.bests.fastestWin)) {
          data.bests.fastestWin = run.winTime;
          newRecords.push('Fastest win');
        }
      }
      addToTotals(run);
      save();
      return { saved: true, newRecords, snapshot: this.snapshot() };
    },

    reset() {
      data = blank();
      save();
      return this.snapshot();
    },
  };
}
