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
};

const COMBAT_SCORE_IDS = new Set([...Object.values(BOSS_TRACK_IDS), 'bossOvertime']);

export function bossTrackId(bossId) {
  return BOSS_TRACK_IDS[bossId] ?? null;
}

export function isCombatScore(trackId) {
  return COMBAT_SCORE_IDS.has(trackId);
}

/**
 * Decides which score track should play this frame:
 *   null | { trackId: string, synthFallback: boolean }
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
} = {}) {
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
