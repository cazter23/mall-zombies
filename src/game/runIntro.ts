// =============================================================================
// RUN INTRO: when a run's first round begins, the mall PA chimes and makes a (useless) announcement, so every run
// opens with a beat instead of just "ROUND 1". It only LISTENS (the 'roundStart' event, game/events.ts) and shows a
// banner + chime, so it changes nothing about the game. The lines are config (feel.runIntro).
//
//   wireRunIntro({ events, hud, sound, random, modeLine, arenaLine }) -> unsubscribe()
//     modeLine   optional () => { kicker, text } | null: a mode's own opener (arena, Boss Rush...) instead of a random line
//     arenaLine  backward-compatible alias for modeLine
// =============================================================================

import { feel } from '../config/feel.ts';
import { emitPaAnnouncement } from './announcer.ts';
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

/** Options supplied to wireRunIntro. */
export interface RunIntroOptions {
  events: EventBus;
  hud: RunIntroHud;
  sound: AnnouncerSound;
  random?: () => number;
  config?: RunIntroConfig;
  modeLine?: (() => RunIntroModeLine | null) | null;
  arenaLine?: () => RunIntroModeLine | null;
}

export function wireRunIntro({ events, hud, sound, random = Math.random, config = feel.runIntro, modeLine = null, arenaLine = () => null }: RunIntroOptions): () => void {
  const pickLine = modeLine ?? arenaLine;
  let pendingIntro: RunIntroModeLine | null = null;

  const offRound = events.on('roundStart', ({ round }) => {
    if (round !== 1) return;
    const own = pickLine();
    if (own?.deferToLightUp) {
      // Boss Rush: hold the intro PA & Opening Title Card until bossRushShow's theatrical light-up beat (~1.8 s after arrival).
      pendingIntro = own;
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
    if (!cardShown && card && hud?.showBoutCard) {
      hud.showBoutCard?.(card);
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

  const offReset = events.on('runReset', () => {
    pendingIntro = null;
  });

  return () => {
    pendingIntro = null;
    offRound();
    offLightUp();
    offReset();
  };
}
