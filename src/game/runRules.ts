// =============================================================================
// RUN RULES: per-run simulation rule overrides, kept as plain JSON-serializable data so Save & Quit
// can snapshot and restore them without mutating any module-level config/* singleton.
//
// Vanilla runs use DEFAULT_RUN_RULES (every field is a no-op relative to config/economy.js and
// config/bosses.js). Alternate modes (Boss Rush, Custom Mutations) pass an override object into
// g.setRunRules(overrides), which resolves and validates it once and resets the run.
// =============================================================================

import { bossTypes } from '../config/bosses.js';

export type BossScheduleMode = 'standard' | 'gauntlet';

export type BossWaveEntry = string | readonly string[];

export interface RunRules {
  closingQuest: 'auto' | boolean;
  startingPoints: number | null;
  allDoorsOpen: boolean;
  priceMultiplier: number;
  roundCountScale: number;
  roundCountFlat: number | null;
  breakSeconds: number | null;
  firstRoundDelay: number | null;
  allowBackupOverflow: boolean;
  zombieHealthMultiplier: number;
  bossHealthMultiplier: number;
  bossEndsWave: boolean;
  ambientFodderCap: number | null;
  ambientSpawnSeconds: number | null;
  bossSchedule: BossScheduleMode;
  bossOrder: readonly BossWaveEntry[] | null;
  bossOvertimeOrder: readonly BossWaveEntry[] | null;
  bossEncoreAfterOrder: boolean;
  bossWaveFraction: number | null;
  bossMaxConcurrent: number;
  bossSpawnStaggerSeconds: number;
  bossIntroLeadSeconds: number;
  bossIntroSeconds: number;
  bossPhaseShiftSeconds: number;
  bossAmbushRounds: readonly number[] | null;
  bossAmbushLeadSeconds: number;
  bossAmbushFakeoutSeconds: number;
  bossSpawnFallback: boolean;
  bossFallbackAdds: boolean;
  bossArenaTwists: boolean;
  bossHealthRounds: readonly number[] | null;
  bossOvertimeHealthStep: number;
  bossClearBonus: number;
  bossAmmoDrop: boolean;
  victoryRound: number | null;
  displayVictoryRound: number | null;
}

export type RunRuleOverrides = Partial<RunRules>;

export const DEFAULT_GAUNTLET_ORDER: readonly string[] = Object.freeze(['janitor', 'guard', 'manager', 'influencer', 'lastCustomer']);

export const DEFAULT_RUN_RULES: Readonly<RunRules> = Object.freeze({
  closingQuest: 'auto',          // 'auto' (!state.arena) | true | false
  startingPoints: null,          // null -> economy.startingPoints; number >= 0
  allDoorsOpen: false,           // true -> unlock all mall areas instantly on run reset (ignored when sealed)
  priceMultiplier: 1,            // multiplier on pricing.basePriceOf (>= 0)
  roundCountScale: 1,            // multiplier on zombieCountForRound(round) (>= 0)
  roundCountFlat: null,          // null -> scaled formula; number >= 0 -> fixed regular spawns per round
  breakSeconds: null,            // null -> economy.rounds.breakSeconds; number >= 0
  firstRoundDelay: null,         // null -> economy.rounds.firstRoundDelay; number >= 0
  allowBackupOverflow: false,    // true -> boss spawnBackup() may spawn past remainingToSpawn === 0
  zombieHealthMultiplier: 1,     // composed with closing.healthMultiplier (> 0)
  bossHealthMultiplier: 1,       // extra multiplier applied to boss HP only (> 0)
  bossEndsWave: false,           // true -> killing the round's boss(es) ends the wave immediately & clears leftover fodder
  ambientFodderCap: null,        // when bossEndsWave is true: max concurrent non-boss fodder zombies (>= 0)
  ambientSpawnSeconds: null,     // when bossEndsWave is true: seconds between ambient fodder spawns (> 0)
  bossSchedule: 'standard',      // 'standard' | 'gauntlet'
  bossOrder: null,               // null -> DEFAULT_GAUNTLET_ORDER; array of bossId or bossId[] per round
  bossOvertimeOrder: null,       // null -> random single encore; array of bossId or bossId[] cycled after bossOrder
  bossEncoreAfterOrder: true,    // in 'gauntlet', keep scheduling bosses after bossOrder ends
  bossWaveFraction: null,        // null -> bossTiming.waveFraction; 0..1 (0 = spawn immediately in active)
  bossMaxConcurrent: 1,          // max bosses alive simultaneously (>= 1)
  bossSpawnStaggerSeconds: 0,    // delay between consecutive boss spawns in a multi-boss wave (>= 0)
  bossIntroLeadSeconds: 0,       // pre-spawn blackout/spotlight build-up seconds before the first boss appears (>= 0)
  bossIntroSeconds: 0,           // invulnerable grand-entrance pose duration when a boss arrives (>= 0)
  bossPhaseShiftSeconds: 0,      // armored dramatic Phase 2 transition beat at 50% HP (>= 0)
  bossAmbushRounds: null,        // null or integer[] >= 1 -> rounds that skip break & trigger fakeout-to-ambush lead
  bossAmbushLeadSeconds: 0,      // total lead seconds on ambush rounds (fakeout + hijack before boss spawns; >= 0)
  bossAmbushFakeoutSeconds: 0,   // seconds of fakeout victory before the broadcast hijack fires (>= 0)
  bossSpawnFallback: false,      // true -> fall back to any open spawn when spawnMarker / backup zone is closed
  bossFallbackAdds: false,       // true -> Dennis summons Mall Walkers when no non-boss zombies are nearby
  bossArenaTwists: false,        // true -> Boss Rush stage entrances, Atrium-specific boss twists, Overtime duo buffs
  bossHealthRounds: null,        // null -> actual round; array of effective HP rounds for bosses (+step/round past end)
  bossOvertimeHealthStep: 1,     // effective HP rounds added per round past bossHealthRounds.length (>= 1)
  bossClearBonus: 0,             // flat bonus points awarded on bossDefeated (>= 0)
  bossAmmoDrop: false,           // true -> queue a guaranteed stockroomDelivery pickup on bossDefeated
  victoryRound: null,            // null -> endless; integer >= 1 -> clear all bosses of this round to win
  displayVictoryRound: null,     // null -> victoryRound; integer >= 1 -> shown bout count before a secret ambush round
});

const RULE_KEYS = new Set<string>(Object.keys(DEFAULT_RUN_RULES));

function assertNonNegative(name: string, value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`runRules.${name} must be a non-negative finite number, got ${value}`);
  }
}

function assertPositive(name: string, value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`runRules.${name} must be a positive finite number, got ${value}`);
  }
}

function validateBossId(id: unknown, fieldName = 'bossOrder'): string {
  if (typeof id !== 'string' || !Object.hasOwn(bossTypes, id)) {
    throw new Error(`runRules.${fieldName}: unknown boss id "${id}"`);
  }
  return id;
}

function normalizeBossOrder(order: unknown, fieldName = 'bossOrder'): readonly BossWaveEntry[] | null {
  if (order === null || order === undefined) return null;
  if (!Array.isArray(order) || order.length === 0) {
    throw new Error(`runRules.${fieldName} must be null or a non-empty array`);
  }
  return Object.freeze(order.map((entry: unknown): BossWaveEntry => {
    if (Array.isArray(entry)) {
      if (entry.length === 0) throw new Error(`runRules.${fieldName} wave entry must not be empty`);
      const ids = entry.map((id: unknown) => validateBossId(id, fieldName));
      return ids.length === 1 ? ids[0] : Object.freeze(ids);
    }
    return validateBossId(entry, fieldName);
  }));
}

function normalizeHealthRounds(rounds: unknown, fieldName = 'bossHealthRounds'): readonly number[] | null {
  if (rounds === null || rounds === undefined) return null;
  if (!Array.isArray(rounds) || rounds.length === 0) {
    throw new Error(`runRules.${fieldName} must be null or a non-empty array`);
  }
  return Object.freeze(rounds.map((n: unknown): number => {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
      throw new Error(`runRules.${fieldName} entries must be integers >= 1, got ${n}`);
    }
    return n;
  }));
}

/**
 * Merge optional per-run overrides onto DEFAULT_RUN_RULES, validating every key and value.
 * Returns a frozen plain JSON-compatible object.
 */
export function resolveRunRules(overrides: RunRuleOverrides | null = null): Readonly<RunRules> {
  if (overrides === null || overrides === undefined) return DEFAULT_RUN_RULES;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new Error('runRules must be a plain object or null');
  }
  for (const key of Object.keys(overrides)) {
    if (!RULE_KEYS.has(key)) throw new Error(`Unknown runRule "${key}"`);
  }
  const merged: RunRules = { ...DEFAULT_RUN_RULES, ...overrides };

  if (merged.closingQuest !== 'auto' && typeof merged.closingQuest !== 'boolean') {
    throw new Error(`runRules.closingQuest must be 'auto' or boolean, got ${merged.closingQuest}`);
  }
  if (merged.startingPoints !== null) {
    assertNonNegative('startingPoints', merged.startingPoints);
    merged.startingPoints = Math.round(merged.startingPoints);
  }
  merged.allDoorsOpen = Boolean(merged.allDoorsOpen);
  assertNonNegative('priceMultiplier', merged.priceMultiplier);
  assertNonNegative('roundCountScale', merged.roundCountScale);
  if (merged.roundCountFlat !== null) {
    assertNonNegative('roundCountFlat', merged.roundCountFlat);
    merged.roundCountFlat = Math.round(merged.roundCountFlat);
  }
  if (merged.breakSeconds !== null) assertNonNegative('breakSeconds', merged.breakSeconds);
  if (merged.firstRoundDelay !== null) assertNonNegative('firstRoundDelay', merged.firstRoundDelay);
  merged.allowBackupOverflow = Boolean(merged.allowBackupOverflow);
  assertPositive('zombieHealthMultiplier', merged.zombieHealthMultiplier);
  assertPositive('bossHealthMultiplier', merged.bossHealthMultiplier);
  merged.bossEndsWave = Boolean(merged.bossEndsWave);
  if (merged.ambientFodderCap !== null) {
    assertNonNegative('ambientFodderCap', merged.ambientFodderCap);
    merged.ambientFodderCap = Math.round(merged.ambientFodderCap);
  }
  if (merged.ambientSpawnSeconds !== null) assertPositive('ambientSpawnSeconds', merged.ambientSpawnSeconds);
  if (merged.bossSchedule !== 'standard' && merged.bossSchedule !== 'gauntlet') {
    throw new Error(`runRules.bossSchedule must be 'standard' or 'gauntlet', got ${merged.bossSchedule}`);
  }
  merged.bossOrder = normalizeBossOrder(merged.bossOrder, 'bossOrder');
  merged.bossOvertimeOrder = normalizeBossOrder(merged.bossOvertimeOrder, 'bossOvertimeOrder');
  merged.bossEncoreAfterOrder = Boolean(merged.bossEncoreAfterOrder);
  if (merged.bossWaveFraction !== null) {
    assertNonNegative('bossWaveFraction', merged.bossWaveFraction);
    if (merged.bossWaveFraction > 1) throw new Error(`runRules.bossWaveFraction must be 0..1, got ${merged.bossWaveFraction}`);
  }
  if (!Number.isInteger(merged.bossMaxConcurrent) || merged.bossMaxConcurrent < 1) {
    throw new Error(`runRules.bossMaxConcurrent must be an integer >= 1, got ${merged.bossMaxConcurrent}`);
  }
  assertNonNegative('bossSpawnStaggerSeconds', merged.bossSpawnStaggerSeconds);
  assertNonNegative('bossIntroLeadSeconds', merged.bossIntroLeadSeconds);
  assertNonNegative('bossIntroSeconds', merged.bossIntroSeconds);
  assertNonNegative('bossPhaseShiftSeconds', merged.bossPhaseShiftSeconds);
  merged.bossAmbushRounds = normalizeHealthRounds(merged.bossAmbushRounds, 'bossAmbushRounds');
  assertNonNegative('bossAmbushLeadSeconds', merged.bossAmbushLeadSeconds);
  assertNonNegative('bossAmbushFakeoutSeconds', merged.bossAmbushFakeoutSeconds);
  merged.bossSpawnFallback = Boolean(merged.bossSpawnFallback);
  merged.bossFallbackAdds = Boolean(merged.bossFallbackAdds);
  merged.bossArenaTwists = Boolean(merged.bossArenaTwists);
  merged.bossHealthRounds = normalizeHealthRounds(merged.bossHealthRounds, 'bossHealthRounds');
  if (!Number.isInteger(merged.bossOvertimeHealthStep) || merged.bossOvertimeHealthStep < 1) {
    throw new Error(`runRules.bossOvertimeHealthStep must be an integer >= 1, got ${merged.bossOvertimeHealthStep}`);
  }
  assertNonNegative('bossClearBonus', merged.bossClearBonus);
  merged.bossClearBonus = Math.round(merged.bossClearBonus);
  merged.bossAmmoDrop = Boolean(merged.bossAmmoDrop);
  if (merged.victoryRound !== null && (!Number.isInteger(merged.victoryRound) || merged.victoryRound < 1)) {
    throw new Error(`runRules.victoryRound must be null or an integer >= 1, got ${merged.victoryRound}`);
  }
  if (merged.displayVictoryRound !== null && (!Number.isInteger(merged.displayVictoryRound) || merged.displayVictoryRound < 1)) {
    throw new Error(`runRules.displayVictoryRound must be null or an integer >= 1, got ${merged.displayVictoryRound}`);
  }

  return Object.freeze(merged);
}

/** Effective economy round for boss HP in `round` when `rules.bossHealthRounds` is set. */
export function bossHealthRoundFor(
  rules: Partial<Pick<RunRules, 'bossHealthRounds' | 'bossOvertimeHealthStep'>> | null | undefined,
  round: number,
): number {
  const curve = rules?.bossHealthRounds;
  if (!curve?.length) return round;
  const r = Math.max(1, Math.round(round));
  if (r <= curve.length) return curve[r - 1];
  const step = rules?.bossOvertimeHealthStep ?? 1;
  return curve[curve.length - 1] + (r - curve.length) * step;
}

/** Structural equality for two resolved runRules objects. */
export function runRulesEqual(a: Readonly<RunRules> | null | undefined, b: Readonly<RunRules> | null | undefined): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** True when `rules` matches DEFAULT_RUN_RULES exactly. */
export function isDefaultRunRules(rules: Readonly<RunRules> | null | undefined): boolean {
  return runRulesEqual(rules, DEFAULT_RUN_RULES);
}
