// =============================================================================
// CLOCK IN (ending the shopping window early)
// The break between rounds (economy.rounds.breakSeconds) is the calm moment to use the shops. A player who is
// done shopping holds the Clock in button (economy.rounds.clockIn.action: an existing ACTION, not a raw key) and
// the next round's zombies come after a short lead instead of at the end of the break.
//
// It needs a fresh press made while the offer is up (a button already held when the break starts doesn't count),
// and it reads the button with actionDown only: the press itself is left for whoever owns the action (a tap of
// Inspect still inspects the gun). Once per break; announced as 'clockIn' on the event bus.
// =============================================================================

import { economy } from '../config/economy.ts';
import { bossRush } from '../config/bossRush.ts';
import type { EventBus } from './events.ts';

/** The HUD prompt while the break can be ended early. */
export interface ClockInPrompt {
  action: string;
  progress: number;
}

/** The input fields clock in reads (gameplay reads actions, never raw keys). */
export interface ClockInInput {
  actionDown(action: string): boolean;
}

/** The rounds fields clock in reads and ends. */
export interface ClockInRounds {
  readonly inBreak: boolean;
  readonly round: number;
  readonly breakRemaining: number;
  endBreak(lead: number): number | null;
}

/** The game state fields clock in reads. */
export interface ClockInState {
  mode?: string | null;
}

/** Options supplied to createClockIn. */
export interface ClockInOptions {
  input: ClockInInput;
  rounds: ClockInRounds;
  events: EventBus;
  state?: ClockInState | null;
}

/** The clock-in controller returned by createClockIn. */
export interface ClockInController {
  readonly prompt: ClockInPrompt | null;
  update(dt: number, allowed?: boolean): void;
  reset(): void;
}

export function createClockIn({ input, rounds, events, state = null }: ClockInOptions): ClockInController {
  const cfg = economy.rounds.clockIn;
  const openerDelay = bossRush.show.openingShow?.clockInAt ?? 3.0;
  const round1PrepMinSeconds = openerDelay + cfg.leadSeconds + 2;
  let holdTime = 0; // seconds the button has been held (armed presses only)
  let armed = false; // the press began while the offer was up
  let wasDown = false; // the button's state last tick (to spot a fresh press)
  let usedRound = 0; // the round whose break was already cut short
  let round1Initial = 0; // initial Round 1 break length (distinguishes Boss Rush's 22 s prep window from Standard's 3 s wait)
  let round1Elapsed = 0;

  events?.on?.('roundStart', ({ round }) => {
    if (round === 1) {
      round1Initial = Math.max(0, rounds.breakRemaining ?? 0);
      round1Elapsed = 0;
    }
  });

  function syncRound1(): void {
    if (rounds.inBreak && rounds.round === 1) {
      round1Initial = Math.max(round1Initial, rounds.breakRemaining ?? 0);
    }
  }

  // Is there a break to end right now? (Standard skips the short 3 s wait before round 1; Boss Rush offers Clock-In
  // on Round 1 once its ~3 s theatrical opener beat finishes so the player can jump straight into Bout 01 when ready.)
  function offered(): boolean {
    if (!rounds.inBreak || rounds.round === usedRound || rounds.breakRemaining <= cfg.leadSeconds) return false;
    if (rounds.round >= cfg.fromRound) return true;
    syncRound1();
    const isRound1Prep = state?.mode === 'bossRush' || round1Initial >= round1PrepMinSeconds;
    if (!isRound1Prep) return false;
    const elapsed = Math.max(round1Elapsed, round1Initial - rounds.breakRemaining);
    return elapsed >= openerDelay;
  }

  function release(): void {
    holdTime = 0;
    armed = false;
  }

  return {
    // HUD: null, or { action, progress 0..1 } while the break can be ended.
    get prompt() {
      if (!offered()) return null;
      return { action: cfg.action, progress: armed ? Math.min(1, holdTime / cfg.holdSeconds) : 0 };
    },

    // Fixed tick. `allowed` false (an open menu): the offer stays up but the button is ignored.
    update(dt, allowed = true) {
      if (rounds.inBreak && rounds.round === 1) {
        syncRound1();
        round1Elapsed += dt;
      }
      const down = allowed && input.actionDown(cfg.action);
      const fresh = down && !wasDown;
      wasDown = down;
      if (!offered()) return release();
      if (fresh) armed = true;
      if (!armed || !down) return release();
      holdTime += dt;
      if (holdTime < cfg.holdSeconds) return;
      const round = rounds.round;
      const skipped = rounds.endBreak(cfg.leadSeconds) ?? 0;
      usedRound = round;
      release();
      events.emit('clockIn', { round, skipped });
    },

    reset() {
      release();
      wasDown = false;
      usedRound = 0;
      round1Initial = 0;
      round1Elapsed = 0;
    },
  };
}
