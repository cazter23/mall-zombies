// =============================================================================
// RUN INTRO: when a run's first round begins, the mall PA chimes and makes a (useless) announcement, so every run
// opens with a beat instead of just "ROUND 1". For Boss Rush, gameplay owns the Round 1 arrival countdown here
// (update(dt)), emits 'bossRushOpeningLightUp', shows the Opening Title Card once, and plays the deferred PA intro.
// The lines are config (feel.runIntro).
//
//   wireRunIntro({ events, hud, sound, random, modeLine, arenaLine }) -> handle (callable unsubscribe + { update, dispose })
//     modeLine   optional () => { kicker, text } | null: a mode's own opener (arena, Boss Rush...) instead of a random line
//     arenaLine  backward-compatible alias for modeLine
// =============================================================================

import { feel } from '../config/feel.ts';
import { bossRush } from '../config/bossRush.ts';
import { emitPaAnnouncement, paRandom } from './announcer.ts';
import type { AnnouncerHud, AnnouncerSound } from './announcer.ts';
import type { EventBus } from './events.ts';

/** A mode's own opening line (Boss Rush defers its PA to the light-up beat). */
export interface RunIntroModeLine {
  kicker: string;
  text: string;
  deferToLightUp?: boolean;
}

/** The HUD methods the run intro calls (ui/hud.js, or a test stand-in). */
export interface RunIntroHud extends AnnouncerHud {
  showBoutCard?(card: Record<string, unknown>): void;
}

/** The run-intro lines config (config/feel.ts runIntro). */
export interface RunIntroConfig {
  kicker: string;
  lines: readonly string[];
}

/** Boss Rush opening beat config (config/bossRush.ts show.openingShow). */
export interface RunIntroOpeningConfig {
  arrivalSeconds: number;
  card: Record<string, unknown> | null;
}

/** Options supplied to wireRunIntro. */
export interface RunIntroOptions {
  events: EventBus;
  hud: RunIntroHud;
  sound: AnnouncerSound;
  random?: () => number;
  config?: RunIntroConfig;
  opening?: RunIntroOpeningConfig;
  modeLine?: (() => RunIntroModeLine | null) | null;
  arenaLine?: () => RunIntroModeLine | null;
}

/** Callable cleanup handle returned by wireRunIntro, also exposing update(dt) and dispose(). */
export interface RunIntroHandle {
  (): void;
  update(dt: number): void;
  dispose(): void;
}

export function wireRunIntro({
  events,
  hud,
  sound,
  random = paRandom,
  config = feel.runIntro,
  opening = bossRush.show.openingShow,
  modeLine = null,
  arenaLine = () => null,
}: RunIntroOptions): RunIntroHandle {
  const pickLine = modeLine ?? arenaLine;
  let pendingIntro: RunIntroModeLine | null = null;
  let arrivalTimer = 0;
  let openingCardShown = false;
  let lightUpEmitted = false;

  const clearOpening = (): void => {
    pendingIntro = null;
    arrivalTimer = 0;
    openingCardShown = false;
    lightUpEmitted = false;
  };

  const offRound = events.on('roundStart', ({ round }) => {
    if (round !== 1) {
      pendingIntro = null;
      arrivalTimer = 0;
      return;
    }
    const own = pickLine();
    if (own?.deferToLightUp) {
      // Boss Rush: hold the intro PA & Opening Title Card until gameplay's arrival countdown completes (~1.8 s after arrival).
      pendingIntro = own;
      arrivalTimer = 0;
      openingCardShown = false;
      lightUpEmitted = false;
      return;
    }
    if (!own && !config.lines.length) return;
    const text = own ? own.text : config.lines[Math.floor(random() * config.lines.length) % config.lines.length];
    emitPaAnnouncement({
      hud,
      sound,
      announcement: { kicker: own ? own.kicker : config.kicker, text, flavor: true },
      chime: 'paChime',
      important: true,
    });
  });

  const offLightUp = events.on('bossRushOpeningLightUp', ({ card = null, cardShown = false }) => {
    lightUpEmitted = true;
    if (!cardShown && !openingCardShown && card && hud?.showBoutCard) {
      openingCardShown = true;
      hud.showBoutCard(card);
    }
    if (!pendingIntro) return;
    const intro = pendingIntro;
    pendingIntro = null;
    emitPaAnnouncement({
      hud,
      sound,
      announcement: { kicker: intro.kicker, text: intro.text, flavor: true },
      chime: 'paChime',
      important: true,
    });
  });

  const offReset = events.on('runReset', clearOpening);
  const offLoaded = events.on('runLoaded', clearOpening);
  const offOvertime = events.on('overtimeStart', clearOpening);
  const offDeath = events.on('playerDeath', clearOpening);

  const update = (dt: number): void => {
    if (!pendingIntro || lightUpEmitted) return;
    arrivalTimer += dt;
    if (arrivalTimer >= opening.arrivalSeconds) {
      lightUpEmitted = true;
      events.emit('bossRushOpeningLightUp', { card: opening.card, cardShown: false });
    }
  };

  const dispose = (): void => {
    clearOpening();
    offRound();
    offLightUp();
    offReset();
    offLoaded();
    offOvertime();
    offDeath();
  };

  return Object.assign(dispose, { update, dispose });
}
