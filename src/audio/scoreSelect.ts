// =============================================================================
// SCORE SELECT: pure selection of which non-radio score track should play
// (per-boss themes, Closing Time Last Call, and Boss Rush's full musical arc:
// intermission, per-boss R1-R6, breaking-dawn Victory, and Overtime).
// Kept free of Vite `?url` imports so Node unit tests can exercise it directly.
// =============================================================================

export const BOSS_TRACK_IDS = {
  janitor: 'bossJanitor',
  guard: 'bossGuard',
  manager: 'bossManager',
  influencer: 'bossInfluencer',
  lastCustomer: 'lastCall',
  anchorTenant: 'bossAnchorTenant',
} as const;

export type BossTrackKey = keyof typeof BOSS_TRACK_IDS;
export type BossTrackId = (typeof BOSS_TRACK_IDS)[BossTrackKey];
export type ExtraScoreTrackId = 'bossOvertime' | 'bossRushVictory' | 'bossRushIntermission';
export type ScoreTrackId = BossTrackId | ExtraScoreTrackId;
export type ScoreMode = 'standard' | 'arena' | 'bossRush';
export type FinaleStage = 'none' | 'collapse' | 'flash' | 'dawn';

const COMBAT_SCORE_IDS: ReadonlySet<string> = new Set<string>([...Object.values(BOSS_TRACK_IDS), 'bossOvertime']);

export function bossTrackId(bossId: string | null | undefined): BossTrackId | null {
  if (typeof bossId !== 'string' || !Object.hasOwn(BOSS_TRACK_IDS, bossId)) return null;
  return BOSS_TRACK_IDS[bossId as BossTrackKey];
}

export function isCombatScore(trackId: string | null | undefined): boolean {
  return typeof trackId === 'string' && COMBAT_SCORE_IDS.has(trackId);
}

export interface ScoreState {
  mode?: ScoreMode;
  running?: boolean;
  over?: boolean;
  won?: boolean;
  winPending?: boolean;
  victoryScreen?: boolean;
  round?: number;
  victoryRound?: number;
  activeBossId?: string | null;
  inBreak?: boolean;
  inEntranceLead?: boolean;
  inOpening?: boolean;
  finaleStage?: FinaleStage;
}

export interface ScoreSelection {
  trackId: ScoreTrackId;
  synthFallback: boolean;
}

/**
 * Decides which score track should play this frame:
 *   null | { trackId: ScoreTrackId, synthFallback: boolean }
 */
export function selectScoreTrack({
  mode = 'standard',
  running = false,
  over = false,
  won = false,
  winPending = false,
  victoryScreen = false,
  round = 1,
  victoryRound = 6,
  activeBossId = null,
  inBreak = false,
  inEntranceLead = false,
  inOpening = false,
  finaleStage = 'none',
}: ScoreState = {}): ScoreSelection | null {
  if (over) return null;

  if (mode === 'bossRush') {
    // Round 6 Breaking-Dawn flash/sunrise and the Victory receipt play the Victory anthem (Studio only).
    if (victoryScreen && won) return { trackId: 'bossRushVictory', synthFallback: false };
    if (running && winPending) {
      if (finaleStage === 'flash' || finaleStage === 'dawn') {
        return { trackId: 'bossRushVictory', synthFallback: false };
      }
      return null; // collapse beat (0..2.6 s): let signalCollapse shockwaves breathe
    }
    if (!running) return null;
    if (activeBossId) {
      // Round 7+ double-boss Overtime uses one unified anthem so defeating the first boss never cuts tracks mid-round.
      if (round > victoryRound) return { trackId: 'bossOvertime', synthFallback: true };
      const id = bossTrackId(activeBossId);
      return id ? { trackId: id, synthFallback: true } : null;
    }
    // Opening prep window & 12 s breaks (never during the Round 1 quiet arrival/light-up, entrance blackout leads, or Round 6 ambush hijack).
    if (inBreak && !inEntranceLead && !inOpening) return { trackId: 'bossRushIntermission', synthFallback: false };
    return null;
  }

  if (!running || !activeBossId) return null;
  const id = bossTrackId(activeBossId);
  return id ? { trackId: id, synthFallback: false } : null;
}
