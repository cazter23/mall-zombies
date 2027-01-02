// =============================================================================
// IDLE GOVERNOR: the decision half of the idle saver (core/idleSaver.ts does the browser half). Pure: no timers, no DOM.
// It is told what happened ("an input", "the window lost focus", "the tab was hidden") and the time, and says which
// state the game should be in:
//   'focused' | 'unfocused'    (numbers: config/idle.ts, read live so the settings menu takes effect at once)
// While unfocused, `reason` says why: 'idle' (no input while focused) or 'blur' (window unfocused or tab hidden).
//
//   const idleGovernor = createIdleGovernor({ config, eligible: () => bool, onChange: (stage, previous, reason) => {} })
//   touch(now)             an input happened (ignored while the window is unfocused or hidden: hovering is not playing)
//   setFocused(bool, now)  the window gained or lost focus
//   setHidden(bool, now)   the tab became hidden/visible; hiding unfocuses at once, showing focused wakes at once
//   update(now)            call regularly; returns the stage and calls onChange when the state changes
// While `eligible()` is false (a run is live, a benchmark is running...) or unfocusSeconds is 0 it is always focused and
// the clock keeps restarting, so the countdown begins the moment the game stops running.
// =============================================================================

import type { IdleConfig } from '../config/idle.ts';

export type IdleStage = 'focused' | 'unfocused';

export type UnfocusReason = 'idle' | 'blur' | null;

/** The idle config pieces the governor reads live on every update. */
export type IdleGovernorConfig = Pick<IdleConfig, 'unfocusSeconds' | 'blurGraceSeconds'>;

export interface IdleGovernorOptions {
  config: IdleGovernorConfig;
  eligible?: () => boolean;
  onChange?: ((stage: IdleStage, previous: IdleStage, reason: UnfocusReason) => void) | null;
  initialNow?: number;
}

export interface IdleGovernor {
  readonly stage: IdleStage;
  readonly reason: UnfocusReason;
  readonly windowFocused: boolean;
  /** @deprecated use windowFocused */
  readonly focused: boolean;
  /** Seconds since the last activity. */
  idleSeconds(now: number): number;
  touch(now: number): void;
  setFocused(value: boolean, now: number): void;
  setHidden(value: boolean, now: number): void;
  setWindowState(focused: boolean, hidden: boolean, now: number): void;
  update(now: number): IdleStage;
}

export function createIdleGovernor({ config, eligible = () => true, onChange = null, initialNow = 0 }: IdleGovernorOptions): IdleGovernor {
  let stage: IdleStage = 'focused';
  let reason: UnfocusReason = null;
  let lastActivity = initialNow;
  let windowFocused = true;
  let hidden = false;

  function apply(nextStage: IdleStage, nextReason: UnfocusReason) {
    if (nextStage === stage && nextReason === reason) return;
    const previous = stage;
    stage = nextStage;
    reason = nextReason;
    onChange?.(stage, previous, reason);
  }

  function evaluate(now: number) {
    // A live run or the saver switched off: always focused, and the count starts when it becomes eligible again.
    if (!eligible() || config.unfocusSeconds <= 0) {
      lastActivity = now;
      apply('focused', null);
      return;
    }
    if (hidden) {
      apply('unfocused', 'blur');
      return;
    }
    const idleFor = now - lastActivity;
    if (!windowFocused) {
      // Never wake an already-unfocused game on blur (or on un-hiding a background tab); switch its reason to 'blur' directly.
      if (stage === 'unfocused' || idleFor >= config.blurGraceSeconds) apply('unfocused', 'blur');
      else apply('focused', null);
      return;
    }
    if (idleFor >= config.unfocusSeconds) apply('unfocused', 'idle');
    else apply('focused', null);
  }

  function setWindowState(nextFocused: boolean, nextHidden: boolean, now: number) {
    if (nextFocused === windowFocused && nextHidden === hidden) return;
    const becameFocused = nextFocused && !windowFocused;
    const becameBlurred = !nextFocused && windowFocused;
    const becameVisible = !nextHidden && hidden;
    windowFocused = nextFocused;
    hidden = nextHidden;
    // Reset the activity clock when regaining an active visible window, or when starting a blur grace from 'focused'.
    if ((!hidden && (becameFocused || (becameVisible && windowFocused))) || (becameBlurred && stage === 'focused')) {
      lastActivity = now;
    }
    evaluate(now);
  }

  return {
    get stage() { return stage; },
    get reason() { return reason; },
    get windowFocused() { return windowFocused; },
    get focused() { return windowFocused; },
    /** Seconds since the last activity. */
    idleSeconds(now) { return now - lastActivity; },

    touch(now) {
      if (windowFocused && !hidden) lastActivity = now;
    },

    setFocused(value, now) {
      setWindowState(value, hidden, now);
    },

    setHidden(value, now) {
      setWindowState(windowFocused, value, now);
    },

    setWindowState,

    update(now: number): IdleStage {
      evaluate(now);
      return stage;
    },
  };
}
