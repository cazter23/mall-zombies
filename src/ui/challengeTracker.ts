// The challenge tracker: the pinned challenges (game/challengePins.js), under the round counter, for a few seconds whenever one of them moves.
// Off unless the player turns it on (Settings › Interface, 'challengeTracker'). A feat's lost attempt is struck through with "Failed" and a
// soft sound, then drops off until its next attempt starts. Numbers and words: config/challengeBoard.ts tracker.
//   createChallengeTracker()    the view (ui/hud.js puts its element in the left stack): show(lines, { changed, failed }), clear(),
//                               setEnabled(on). Timers are its own (setTimeout), like the HUD's other toasts.
//   connectChallengeTracker({ events, tracker, pins, save, challenges, sound })   main.ts: which events move which line (DOM-free logic)
import { challengeBoard } from '../config/challengeBoard.ts';
import { catalogEntry, skinPinId, LOST_FOUND_PIN } from '../game/challengeCatalog.ts';
import type { ChallengeEntry, ChallengeTrackLine } from '../game/challengeCatalog.ts';
import type { EventBus } from '../game/events.ts';
import type { ChallengePinsController } from '../game/challengePins.ts';
import type { SkinSaveController } from '../game/skinSave.ts';
import type { ChallengesController } from '../game/challenges.ts';
import type { GuideSaveController } from '../game/guideSave.ts';

const cfg = challengeBoard.tracker;
type TimerHandle = ReturnType<typeof setTimeout>;

export interface ChallengeTrackerOptions {
  setTimer?: (fn: () => void, milliseconds: number) => TimerHandle;
  clearTimer?: (timer: TimerHandle | null) => void;
}

export interface ChallengeTrackerShowOptions {
  changed?: string | null;
  failed?: string | null;
}

export interface ChallengeTracker {
  element: HTMLDivElement;
  readonly enabled: boolean;
  readonly visible: boolean;
  setEnabled(on: boolean): void;
  show(lines: readonly ChallengeTrackLine[], options?: ChallengeTrackerShowOptions): void;
  clear(): void;
}

export interface ChallengeTrackerSound {
  play(name: string, options?: { volume?: number }): unknown;
}

export interface ConnectChallengeTrackerOptions {
  events: EventBus;
  tracker: ChallengeTracker;
  pins: ChallengePinsController;
  save: Pick<SkinSaveController, 'unlocked' | 'progress'>;
  challenges?: Pick<ChallengesController, 'attempt'> | null;
  sound?: ChallengeTrackerSound | null;
  guideSave?: Pick<GuideSaveController, 'found'> | null;
}

export function createChallengeTracker({
  setTimer = setTimeout,
  clearTimer = (timer) => { if (timer !== null) clearTimeout(timer); },
}: ChallengeTrackerOptions = {}): ChallengeTracker {
  const element = document.createElement('div');
  element.className = 'challenge-tracker';
  element.setAttribute('role', 'status');
  element.setAttribute('aria-label', cfg.label);
  element.hidden = true;
  let enabled = false;
  let timer: TimerHandle | null = null;
  const hide = (): void => {
    clearTimer(timer);
    timer = null;
    element.hidden = true;
    element.replaceChildren();
  };

  return {
    element,
    get enabled() { return enabled; },
    get visible() { return !element.hidden; },
    setEnabled(on) { enabled = !!on; if (!enabled) hide(); },
    /** lines: [{ id, title, value, done }]; changed = the id that moved (flashed), failed = the id whose attempt was just lost. */
    show(lines, { changed = null, failed = null } = {}) {
      if (!enabled || !lines.length) return;
      element.replaceChildren(...lines.map(line => {
        const row = document.createElement('div');
        row.className = `challenge-track${line.id === changed ? ' changed' : ''}${line.id === failed ? ' failed' : ''}${line.done ? ' done' : ''}`;
        row.setAttribute('data-challenge', line.id);
        const title = document.createElement('b');
        title.textContent = line.title;
        const value = document.createElement('span');
        value.textContent = line.id === failed ? `${line.value} · ${cfg.failed}` : line.value;
        row.append(title, value);
        return row;
      }));
      element.hidden = false;
      clearTimer(timer);
      timer = setTimer(hide, (failed ? Math.max(cfg.showSeconds, cfg.failedSeconds) : cfg.showSeconds) * 1000);
    },
    clear: hide,
  };
}

export function connectChallengeTracker({
  events,
  tracker,
  pins,
  save,
  challenges,
  sound = null,
  guideSave = null,
}: ConnectChallengeTrackerOptions): { dispose: () => void } {
  const dropped = new Set<string>(); // pinned feats whose attempt was lost: off the tracker until the next attempt starts
  const lines = (failed: string | null = null): ChallengeTrackLine[] => pins.ids.map(catalogEntry).filter((entry): entry is ChallengeEntry => entry !== null)
    .filter(entry => entry.id === failed || !dropped.has(entry.id))
    .map(entry => entry.track({ save, challenges, guideSave }));

  const offs = [
    events.on('challengeProgress', ({ gunId, skinId }) => {
      const id = skinPinId(gunId, skinId);
      if (pins.has(id) && !dropped.has(id)) tracker.show(lines(), { changed: id });
    }),
    events.on('challengeLive', ({ gunId, skinId, failed }) => {
      const id = skinPinId(gunId, skinId);
      if (!pins.has(id)) return;
      if (failed) {
        dropped.add(id);
        tracker.show(lines(id), { changed: id, failed: id });
        if (tracker.enabled) sound?.play(cfg.failSound.name, { volume: cfg.failSound.volume });
      } else {
        dropped.delete(id);
        tracker.show(lines(), { changed: id });
      }
    }),
  ];
  // A piece of lost property logged: the collection's line moves.
  offs.push(events.on('lostFound', () => { if (pins.has(LOST_FOUND_PIN)) tracker.show(lines(), { changed: LOST_FOUND_PIN }); }));
  const reset = (): void => { dropped.clear(); tracker.clear(); };
  offs.push(events.on('runReset', reset), events.on('runLoaded', reset));
  return { dispose: () => offs.forEach(off => off()) };
}
