// =============================================================================
// STRAGGLER HELPER (DOM-free gameplay system)
// Finds the last few remaining zombies at the tail of a round so the player
// never wastes minutes hunting one stuck or wandering zombie across the mall.
//
// Activates once ALL conditions hold for `feel.stragglers.delaySeconds` after
// the most recent kill:
//   - feel.stragglers.enabled is true (Comfort setting)
//   - round is 'active' with no spawns left (rounds.remainingToSpawn === 0)
//   - 0 < zombies.aliveCount <= feel.stragglers.threshold (bosses count toward aliveCount)
//   - at least one of the alive zombies is NOT a boss (bosses already show a boss bar)
//
// Stays active until the round ends, spawns become pending again, aliveCount
// rises above threshold, only bosses remain, the run ends, or the setting is turned off.
// Announces 'stragglers' / 'stragglersCleared' on the event bus; visuals,
// minimap pings and the once-per-run PA line listen on the browser side.
// =============================================================================

import { feel } from '../config/feel.ts';
import type { EventBus, StragglersClearReason, ZombieLike } from './events.ts';

/** The rounds fields the straggler helper reads. */
export interface StragglersRounds {
  readonly state: string;
  readonly round: number;
  readonly remainingToSpawn: number;
}

/** The zombie manager fields the straggler helper reads. */
export interface StragglersZombies {
  readonly aliveCount: number;
  readonly zombies: readonly ZombieLike[];
}

/** The run state fields the straggler helper reads. */
export interface StragglersState {
  over: boolean;
  mode?: string | null;
}

/** Options supplied to createStragglers. */
export interface StragglersOptions {
  rounds: StragglersRounds;
  zombies: StragglersZombies;
  events: EventBus;
  state: StragglersState;
}

/** The straggler controller returned by createStragglers. */
export interface StragglersController {
  update(dt: number): void;
  reset(): void;
  readonly active: boolean;
  readonly delayTimer: number;
  readonly targets: ZombieLike[];
}

function sameTargets(a: readonly ZombieLike[], b: readonly ZombieLike[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Tracks end-of-round straggler eligibility and announces changes on `events`.
 */
export function createStragglers({ rounds, zombies, events, state }: StragglersOptions): StragglersController {
  let active = false;
  let delayTimer = 0;
  let targets: ZombieLike[] = [];
  let announcedThisRun = false;

  const clear = (reason: StragglersClearReason): void => {
    delayTimer = 0;
    if (!active) return;
    active = false;
    targets = [];
    events.emit('stragglersCleared', { round: rounds.round, reason });
  };

  events.on('kill', () => {
    // Only reset the pre-activation quiet timer; if already active and 1 of 2 dies,
    // the next update trims the target list while keeping the survivor highlighted.
    if (!active) delayTimer = 0;
  });
  events.on('roundStart', () => clear('roundEnd'));
  events.on('roundDiscard', ({ reason }) => clear(reason ?? 'discard'));
  events.on('playerDeath', () => clear('over'));

  function gatherNonBossAlive(): ZombieLike[] {
    const out: ZombieLike[] = [];
    for (const z of zombies.zombies) {
      if (z.isAlive && !z.type?.boss) out.push(z);
    }
    return out;
  }

  function update(dt: number): void {
    const cfg = feel.stragglers;
    if (!cfg.enabled) {
      clear('disabled');
      return;
    }
    if (state.over || state.mode === 'bossRush') {
      clear(state.over ? 'over' : 'mode');
      return;
    }
    if (rounds.state !== 'active' || rounds.remainingToSpawn > 0 || zombies.aliveCount <= 0) {
      clear('roundEnd');
      return;
    }
    if (zombies.aliveCount > cfg.threshold) {
      clear('aboveThreshold');
      return;
    }

    const candidates = gatherNonBossAlive();
    if (candidates.length === 0) {
      // Only bosses remain alive; bosses already have a boss bar, so never highlight them.
      clear('bossOnly');
      return;
    }

    if (!active) {
      delayTimer += dt;
      if (delayTimer < cfg.delaySeconds) return;
      active = true;
      targets = candidates;
      const firstTime = !announcedThisRun;
      announcedThisRun = true;
      events.emit('stragglers', { round: rounds.round, zombies: targets.slice(), firstTime });
      return;
    }

    if (!sameTargets(targets, candidates)) {
      targets = candidates;
      events.emit('stragglers', { round: rounds.round, zombies: targets.slice(), firstTime: false });
    }
  }

  function reset(): void {
    clear('reset');
    announcedThisRun = false;
  }

  return {
    update,
    reset,
    get active() { return active; },
    get delayTimer() { return delayTimer; },
    get targets() { return targets.slice(); },
  };
}
