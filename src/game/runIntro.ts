// =============================================================================
// RUN INTRO: when a run's first round begins, the mall PA chimes and makes a (useless) announcement, so every run
// opens with a beat instead of just "ROUND 1". It only LISTENS ('roundStart' and, for Boss Rush, the
// 'bossRushOpeningLightUp' beat emitted by game/createGame.ts) and shows a banner + chime, so it changes nothing
// about the game. The lines are config (feel.runIntro).
//
//   wireRunIntro({ events, hud, sound, random, modeLine, arenaLine }) -> unsubscribe()
//     modeLine   optional () => { kicker, text } | null: a mode's own opener (arena, Boss Rush...) instead of a random line
//     arenaLine  backward-compatible alias for modeLine
// =============================================================================

import { feel } from '../config/feel.ts';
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

export function wireRunIntro({
  events,
  hud,
  sound,
  random = paRandom,
  config = feel.runIntro,
  modeLine = null,
  arenaLine = () => null,
}: RunIntroOptions): () => void {
  const pickLine = modeLine ?? arenaLine;
  let pendingIntro: RunIntroModeLine | null = null;
  let openingCardShown = false;

  const clearOpening = (): void => {
    pendingIntro = null;
    openingCardShown = false;
  };

  const offRound = events.on('roundStart', ({ round }) => {
    if (round !== 1) {
      pendingIntro = null;
      return;
    }
    const own = pickLine();
    if (own?.deferToLightUp) {
      // Boss Rush: hold the intro PA until createGame.ts emits 'bossRushOpeningLightUp' after arrivalSeconds.
      pendingIntro = own;
      openingCardShown = false;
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
  const offLead = events.on('bossEntranceLead', clearOpening);
  const offBossSpawn = events.on('bossSpawn', clearOpening);

  return () => {
    clearOpening();
    offRound();
    offLightUp();
    offReset();
    offLoaded();
    offOvertime();
    offDeath();
    offLead();
    offBossSpawn();
  };
}
