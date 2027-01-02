// =============================================================================
// IDLE SAVER: the browser half of the idle mode (the decisions are core/idleGovernor.ts; the numbers are config/idle.ts).
// Browser side only (main.ts builds one); `win`, `doc`, the clock and the timers can be replaced so a test can drive it.
//
//   unfocused  loop.pause() and, if config.muteWhenUnfocused, sound.setSleeping(true)
//   focused    the loop and the audio resumed
// What counts as activity: keys, clicks, mouse / pen / touch movement and the wheel over the focused window, and controller
// buttons or sticks (a controller makes no browser events, so a timer looks at navigator.getGamepads every pollSeconds).
// A hidden tab or an unfocused window counts as nobody being there: it unfocuses after config.blurGraceSeconds (hiding at once).
//
//   const idleSaver = createIdleSaver({ loop, sound, eligible: () => !game.running, onStageChange: (stage, reason) => {} })
//   idleSaver.stage, idleSaver.tick(), idleSaver.dispose()
// =============================================================================

import { idle } from '../config/idle.ts';
import { createIdleGovernor } from './idleGovernor.ts';
import type { IdleGovernor, IdleGovernorConfig, IdleStage, UnfocusReason } from './idleGovernor.ts';

export interface IdleSaverConfig extends IdleGovernorConfig {
  muteWhenUnfocused: boolean;
  pollSeconds: number;
  padThreshold: number;
}

export interface IdleSaverLoop {
  pause(): void;
  resume(): void;
}

export interface IdleSaverSound {
  setSleeping?(sleeping: boolean): void;
}

export interface IdleSaverEventTarget {
  addEventListener(type: string, listener: () => void, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: () => void, options?: boolean | EventListenerOptions): void;
}

export interface IdleSaverDocument extends IdleSaverEventTarget {
  readonly visibilityState: DocumentVisibilityState;
  hasFocus?(): boolean;
}

export interface IdleSaverPadButton {
  pressed: boolean;
}

export interface IdleSaverPad {
  connected: boolean;
  buttons: readonly IdleSaverPadButton[];
  axes: readonly number[];
}

export type IdleSaverTimer = ReturnType<typeof setInterval> | number;

export interface IdleSaverOptions {
  loop: IdleSaverLoop;
  sound?: IdleSaverSound | null;
  eligible?: () => boolean;
  config?: IdleSaverConfig;
  win?: IdleSaverEventTarget;
  doc?: IdleSaverDocument;
  now?: () => number;
  getPads?: () => readonly (IdleSaverPad | null)[] | null | undefined;
  setTimer?: (fn: () => void, ms: number) => IdleSaverTimer;
  clearTimer?: (id: IdleSaverTimer) => void;
  onStageChange?: ((stage: IdleStage, reason: UnfocusReason) => void) | null;
}

export interface IdleSaver {
  governor: IdleGovernor;
  readonly stage: IdleStage;
  readonly reason: UnfocusReason;
  tick(): void;
  dispose(): void;
}

const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const;

export function createIdleSaver({
  loop,
  sound = null,
  eligible = () => true,
  config = idle,
  win = window,
  doc = document,
  now = () => performance.now() / 1000,
  getPads = () => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []),
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (id) => clearInterval(id),
  onStageChange = null,
}: IdleSaverOptions): IdleSaver {
  const governor = createIdleGovernor({ config, eligible, onChange: apply, initialNow: now() });
  let audioSuspended = false;

  function apply(stage: IdleStage, previous: IdleStage, reason: UnfocusReason) {
    if (stage === 'unfocused' && previous !== 'unfocused') {
      loop.pause();
      if (config.muteWhenUnfocused) {
        sound?.setSleeping?.(true);
        audioSuspended = true;
      }
    } else if (stage === 'focused' && previous === 'unfocused') {
      loop.resume();
      if (audioSuspended) {
        audioSuspended = false;
        sound?.setSleeping?.(false);
      }
    }
    onStageChange?.(stage, reason);
  }

  // Is any controller button down or stick pushed?
  function padActive() {
    for (const pad of getPads() ?? []) {
      if (!pad?.connected) continue;
      if (pad.buttons.some((b) => b.pressed)) return true;
      if (pad.axes.some((a) => Math.abs(a) >= config.padThreshold)) return true;
    }
    return false;
  }

  function poke() {
    const t = now();
    governor.touch(t);
    if (governor.stage !== 'focused') governor.update(t); // unfocused: wake now, not at the next timer
  }

  const hasFocus = () => doc.visibilityState !== 'hidden' && (doc.hasFocus ? doc.hasFocus() : true);
  function syncFocus() {
    const t = now();
    governor.setWindowState(hasFocus(), doc.visibilityState === 'hidden', t);
    governor.update(t);
  }
  const onFocus = () => syncFocus();
  const onBlur = () => {
    const t = now();
    governor.setWindowState(false, doc.visibilityState === 'hidden', t);
    governor.update(t);
  };
  for (const type of ACTIVITY_EVENTS) win.addEventListener(type, poke, { passive: true });
  win.addEventListener('focus', onFocus);
  win.addEventListener('blur', onBlur);
  doc.addEventListener('visibilitychange', onFocus);
  syncFocus();

  function tick() {
    const t = now();
    if (padActive()) governor.touch(t);
    governor.update(t);
  }
  const timer = setTimer(tick, config.pollSeconds * 1000);

  return {
    governor,
    get stage() { return governor.stage; },
    get reason() { return governor.reason; },
    tick,
    dispose() {
      clearTimer(timer);
      for (const type of ACTIVITY_EVENTS) win.removeEventListener(type, poke);
      win.removeEventListener('focus', onFocus);
      win.removeEventListener('blur', onBlur);
      doc.removeEventListener('visibilitychange', onFocus);
      if (governor.stage === 'unfocused') {
        loop.resume();
        if (audioSuspended) {
          audioSuspended = false;
          sound?.setSleeping?.(false);
        }
        onStageChange?.('focused', null);
      }
    },
  };
}
