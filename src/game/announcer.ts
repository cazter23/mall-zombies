// =============================================================================
// THE MALL PA, AS DATA
// Which event makes which announcement (hud.showAnnouncement) and which sound plays with it. Each table entry is
// [event, line(payload) -> announcement or null (null = stay silent), sound?]; the sound is 'paChime' unless the
// entry names another (null = none, or a function of the payload).
//
// createAnnouncer({ events, hud, sound, state }) -> { registerAll(), runAndFeatures(), bossDefeated(), bossesAndIncentives(), sales(), welcomeBack() }
// `registerAll()` registers all five tables using explicit `EVENT_ORDER` constants so listener order does not depend on
// where in `createGame` each system is constructed (e.g. closingKey/closingLine SFX at `PRE_PA` before the PA chime,
// `bossDefeated` banner at `PA_EARLY` before Closing Time emits `closingKeyDrop` at `DEFAULT`, and `ritualCollect`
// certificate at `POST_PA`). The five individual table methods remain for backwards compatibility with unit tests.
// =============================================================================

import { economy } from '../config/economy.ts';
import { bossTiming } from '../config/bosses.ts';
import { bossRush } from '../config/bossRush.ts';
import { feel } from '../config/feel.ts';
import { mascotGold, mascotTypes, zombieTypes } from '../config/zombies.ts';
import type { ResolvedMascotTypeConfig, ZombieTypeConfig } from '../config/zombies.ts';
import { save as saveConfig } from '../config/save.ts';
import { shutters } from '../config/shutters.ts';
import { audio } from '../config/audio.js';
import { EVENT_ORDER } from './events.ts';
import type { EventBus, GameEventMap, GameEventName, PaAnnouncement, ShoplifterEvent } from './events.ts';

/** The HUD methods the announcer calls (ui/hud.js, or a test stand-in). */
export interface AnnouncerHud {
  supportsAnnouncementHooks?: boolean;
  showAnnouncement(announcement: PaAnnouncement, hooks?: { onStart?: () => void } | null): boolean | void;
}

/** The sound methods the announcer calls (audio/sound.js, or a test stand-in). */
export interface AnnouncerSound {
  play(name: string, options?: { volume?: number }): unknown;
  stopPA?(): void;
  playPA?(text: string, options?: { delay?: number; important?: boolean }): void;
}

/** The game state fields the announcer reads. */
export interface AnnouncerState {
  over: boolean;
  winPending: boolean;
  mode?: string | null;
  showClosingGuidance: boolean;
}

/** Options supplied to createAnnouncer. */
export interface AnnouncerOptions {
  events: EventBus;
  hud: AnnouncerHud;
  sound: AnnouncerSound;
  state: AnnouncerState;
  random?: () => number;
  runFrozen?: () => boolean;
}

/** The PA tables returned by createAnnouncer (`registerAll()` uses explicit `EVENT_ORDER` constants). */
export interface AnnouncerController {
  registerAll(): void;
  runAndFeatures(): void;
  bossDefeated(): void;
  bossesAndIncentives(): void;
  sales(): void;
  welcomeBack(): void;
}

/** A static or pooled PA entry (config): one fixed line, or a pool to pick from. */
export type PaPoolEntry =
  | (PaAnnouncement & { lines?: undefined })
  | { kicker?: string; text?: string; lines: readonly string[]; priority?: number };

/** Options supplied to emitPaAnnouncement. */
export interface EmitPaAnnouncementOptions {
  hud: AnnouncerHud;
  sound: AnnouncerSound;
  announcement: PaAnnouncement | null | undefined;
  chime?: string | null;
  immediateSound?: string | null;
  important?: boolean;
}

/** Options for one announcer table entry (immediate: the chime plays at once, not with the banner). */
interface AnnouncerListenOptions {
  immediate?: boolean;
  order?: number;
}

/** A system's own PA line ({ pa } in the payload) at this priority; silent when the payload has none. */
const paLine = (priority: number) => ({ pa }: { pa?: PaAnnouncement | null }): PaAnnouncement | null => (pa ? { ...pa, priority } : null);

/** The same, always shown (these events always carry a line). */
const paAlways = (priority: number) => ({ pa }: { pa: PaAnnouncement }): PaAnnouncement => ({ ...pa, priority });

// The systems whose PA lines need nothing but showing: Build-A-Blaster (game/features/workshopRitual.js), GRAB-A-GUN
// (game/features/clawMachine.js), limited editions, the wardrobe, skins, Kiosk Kevin, the Survival Guide, Lost and
// Found and THE RETURN's own step lines (in-world: both run modes).
const PLAIN_PA_EVENTS = ['ritualStart', 'ritualQuality', 'ritualReady', 'ritualWaiting', 'ritualCollect', 'bagDrop',
  'bagTaken', 'wardrobeBuy', 'clawClosed', 'clawMoved', 'skinUnlocked', 'kioskStock', 'guideEntry', 'lostFound', 'returnQuest'] as const;

// Closing Time's lines: Directed mode only (Classic has no PA text; its own sounds play in both modes, see createGame).
const CLOSING_PA_EVENTS = ['closingBriefing', 'closingKeyDrop', 'closingKey', 'closingLine', 'closingValidated'] as const;

// Events still voiced when Audio -> PA voice is set to 'minimal' (alongside runIntro).
// Note: closingKeyDrop and closingKey remain here via CLOSING_PA_EVENTS so any recorded clips play in Minimal.
const MINIMAL_PA_EVENTS = new Set([
  'typeIntro', 'mascotVariantIntro', 'bossSpawn', 'bossPhase', 'bossDefeated',
  'overtimeStart', 'bossEntranceLead', 'bossAmbushHijack',
  'secondChance', 'mascotGold', ...CLOSING_PA_EVENTS,
]);

// Boss Rush PA discipline: silence routine mall chatter that piles up in a fast arena gauntlet, let live boss beats
// supersede stale lines immediately (`replace: true`), and only speak secondary notices when the PA is quiet (`ifQuiet`).
const BOSS_RUSH_SILENT_EVENTS = new Set([
  'waveEnding', 'stragglers', 'typeIntro', 'mascotVariantIntro',
  'kioskStock', 'clockIn', 'flashSaleSoon', 'flashSaleEnd', 'guideEntry', 'bagDrop', 'bagTaken',
]);
const BOSS_RUSH_REPLACE_EVENTS = new Set([
  'bossEntranceLead', 'bossAmbushHijack', 'bossSpawn', 'bossPhase', 'bossDefeated', 'overtimeStart',
]);

const zombieTypesById: Record<string, ZombieTypeConfig | undefined> = zombieTypes;
const mascotTypesById: Record<string, ResolvedMascotTypeConfig | undefined> = mascotTypes;

// Which line of a pool the PA reads is cosmetic, so it never draws from Math.random: a seeded test or bot (and the game's
// own draws, like which Flash Sale comes next) sees the same numbers whatever the PA says. (Kevin's shouts take turns
// for the same reason: game/features/kiosk.js.)
const paRoll = new Uint32Array(1);
export const paRandom = globalThis.crypto?.getRandomValues
  ? () => globalThis.crypto.getRandomValues(paRoll)[0] / 0x100000000
  : Math.random;

/** Pick one string at random from `lines` (`random()` in [0, 1); by default the PA's own cosmetic random). */
export function pickPaLine(lines: readonly string[] | null | undefined, random: () => number = paRandom): string {
  if (!lines?.length) return '';
  return lines[Math.floor(random() * lines.length) % lines.length];
}

/** Resolve a static `{ kicker, text }` or pooled `{ kicker, lines, priority? }` PA entry. */
function pickPa(pa: PaPoolEntry, random: () => number): PaAnnouncement {
  if (!pa.lines?.length) return { ...pa, text: pa.text ?? '' };
  const out: PaAnnouncement = { kicker: pa.kicker, text: pickPaLine(pa.lines, random) };
  if (pa.priority !== undefined) out.priority = pa.priority;
  return out;
}

/** Show a PA banner and fire its chime + voice only when it actually starts playing (never for archiveOnly/dropped). */
export function emitPaAnnouncement({ hud, sound, announcement, chime = 'paChime', immediateSound = null, important = false }: EmitPaAnnouncementOptions): boolean {
  if (!announcement) return false;
  let startedNow = false;
  const playAudio = (): void => {
    if (announcement.archiveOnly) return;
    sound.stopPA?.();
    if (chime) sound.play(chime);
    const lead = (chime || (startedNow && immediateSound)) ? audio.pa.chimeLeadSeconds : 0;
    sound.playPA?.(announcement.text, { delay: lead, important });
  };
  if (immediateSound && !announcement.archiveOnly) sound.play(immediateSound);
  if (hud.supportsAnnouncementHooks === true) {
    startedNow = true;
    const shown = hud.showAnnouncement(announcement, { onStart: playAudio }) !== false;
    startedNow = false;
    return shown;
  }
  if (hud.showAnnouncement(announcement) === false) return false;
  startedNow = true;
  playAudio();
  return true;
}

export function createAnnouncer({ events, hud, sound, state, random = paRandom, runFrozen = () => state.over || state.winPending }: AnnouncerOptions): AnnouncerController {
  function listen<K extends GameEventName>(
    name: K,
    line: (payload: GameEventMap[K]) => PaAnnouncement | null,
    chime: string | null | ((payload: GameEventMap[K]) => string | null | undefined) = 'paChime',
    options: AnnouncerListenOptions | null = null,
  ): void {
    events.on(name, (payload) => {
      if (state.mode === 'bossRush' && BOSS_RUSH_SILENT_EVENTS.has(name)) return;
      let announcement = line(payload);
      if (!announcement) return;
      if (state.mode === 'bossRush') {
        if (BOSS_RUSH_REPLACE_EVENTS.has(name)) announcement = { ...announcement, replace: true };
        else if (!announcement.keep) announcement = { ...announcement, ifQuiet: true };
      }
      const id = typeof chime === 'function' ? chime(payload) : chime;
      const immediate = Boolean(options?.immediate && id && id !== 'paChime');
      emitPaAnnouncement({
        hud,
        sound,
        announcement,
        chime: immediate ? null : id,
        immediateSound: immediate ? id : null,
        important: MINIMAL_PA_EVENTS.has(name),
      });
    }, options?.order === undefined ? undefined : { order: options.order });
  }

  const directedOnly = ({ pa }: { pa?: PaAnnouncement | null }): PaAnnouncement | null => (state.showClosingGuidance && pa ? { ...pa, priority: 1 } : null);

  const shoplifterLine = (kind: 'theft' | 'recovered' | 'escaped') => ({ zombie, points }: ShoplifterEvent): PaAnnouncement | null => {
    if (state.over || state.winPending) return null; // (the run is over: one that gets away now says nothing over the receipt)
    const pa = zombie.type?.pa;
    if (!pa) return null;
    return { kicker: pa.kicker, text: pickPaLine(pa[kind], random).replace('{points}', points.toLocaleString('en-US')), priority: 1 };
  };
  const shoplifterChime = (kind: 'theft' | 'recovered' | 'escaped') => ({ zombie }: ShoplifterEvent): string => zombie.type?.theftSounds?.[kind] ?? 'paChime';

  const controller: AnnouncerController = {
    // Registers every PA table with explicit EVENT_ORDER priorities so listener queue order never depends on
    // construction order in createGame.
    registerAll() {
      controller.runAndFeatures();
      controller.bossDefeated();
      controller.bossesAndIncentives();
      controller.sales();
      controller.welcomeBack();
    },

    // Rounds, zombie introductions and every system's own lines. Registered before the boss director and Closing Time.
    runAndFeatures() {
      const order = EVENT_ORDER.DEFAULT;
      listen('secondChance', ({ status }) => (status === 'used' ? { ...feel.health.secondChance.pa } : null), 'paChime', { order });
      listen('mascotHeadPop', ({ zombie, headshot, source, again }) => {
        const earned = source === 'melee' || (source === 'gun' && headshot);
        const mascot = zombie.type?.mascot;
        if (runFrozen() || again || zombie.noRewards || !earned || !mascot) return null;
        return { ...mascot.helmetPopLine, priority: 0 };
      }, null, { order });
      listen('mascotReclaim', ({ zombie }) => {
        const reclaim = zombie.type?.mascot?.reclaim;
        return reclaim ? { ...reclaim.line, priority: 1 } : null;
      }, 'paChime', { order });
      listen('mascotGold', () => ({ ...mascotGold.spawnLine, priority: 1 }), 'paChime', { order });
      listen('stragglers', ({ firstTime }) => (firstTime ? { ...feel.stragglers.pa } : null), 'paChime', { order });
      listen('waveEnding', () => pickPa(economy.rounds.lastShoppers.pa, random), 'paChime', { order });
      // A zombie type's first appearance this run (Mall Walkers, round 4). A Mascot announces the costume it came in
      // (Sir Waffles in round 10); each later costume's first appearance gets its own.
      listen('typeIntro', ({ typeId, zombie }) => {
        const intro = (zombie?.type ?? zombieTypesById[typeId])?.introBanner;
        return intro ? { ...intro, priority: 2 } : null;
      }, 'paChime', { order });
      listen('mascotVariantIntro', ({ variant }) => {
        const intro = mascotTypesById[variant]?.introBanner;
        return intro ? { ...intro, priority: 2 } : null;
      }, 'paChime', { order });
      // The Shoplifter (game/shoplifting.ts): a theft (with the till's grab), its recovery (a chime) and a getaway.
      listen('shoplifterTheft', shoplifterLine('theft'), shoplifterChime('theft'), { immediate: true, order });
      listen('shoplifterRecovered', shoplifterLine('recovered'), shoplifterChime('recovered'), { immediate: true, order });
      listen('shoplifterEscaped', shoplifterLine('escaped'), shoplifterChime('escaped'), { immediate: false, order });
      for (const name of PLAIN_PA_EVENTS) listen(name, paLine(1), 'paChime', { order });
      for (const name of CLOSING_PA_EVENTS) listen(name, directedOnly, 'paChime', { order });
      // A return label issued by a ticked duty is announced like the duty itself: Directed only (Classic finds the
      // label slot by the desk).
      listen('returnLabel', directedOnly, 'paChime', { order });
      listen('warrantyClaim', paAlways(1), 'paChime', { order }); // a Platinum warranty claim (game/warranty.ts)
      // An area's first opening this run (game/doorOpenings.ts): a welcome, only if no other PA line is up (ifQuiet).
      listen('areaOpened', paLine(shutters.opening.welcome.priority), 'paChime', { order });
      listen('ritualStage', ({ pa }) => ({ ...pa, priority: 0, archiveOnly: true }), null, { order }); // (narration: quality and ready lines beat it)
    },

    // A boss's defeat banner (PA_EARLY: after PRE_PA stats/victory check, before Closing Time emits closingKeyDrop at DEFAULT).
    bossDefeated() {
      listen('bossDefeated', ({ zombie, round }) => {
        const type = zombie.type;
        if (runFrozen() || !type) return null; // (e.g. Boss Rush victory already opened the receipt)
        if (state.mode === 'bossRush' && type.id === 'lastCustomer') {
          if (round === bossRush.rules.displayVictoryRound && bossRush.rules.bossAmbushRounds?.includes(round + 1)) {
            return null; // fakeoutVictory owns the PA immediately on Round 5 -> 6 ambush!
          }
          if (bossRush.pa.lastCustomerDefeat) {
            return { ...bossRush.pa.lastCustomerDefeat, priority: bossTiming.introPriority };
          }
        }
        return type.defeatBanner ? { ...type.defeatBanner, priority: bossTiming.introPriority } : null;
      }, null, { order: EVENT_ORDER.PA_EARLY });
    },

    // A boss's spawn and phase lines, power-ups and employee incentives. Runs after default-order gameplay listeners (POST_PA).
    bossesAndIncentives() {
      const order = EVENT_ORDER.POST_PA;
      listen('overtimeStart', () => (state.mode === 'bossRush' && bossRush.pa.overtime
        ? { ...bossRush.pa.overtime, priority: bossTiming.introPriority }
        : null), 'paChime', { order });
      listen('bossEntranceLead', ({ ambush }) => (state.mode === 'bossRush' && ambush && bossRush.pa.fakeoutVictory
        ? { ...bossRush.pa.fakeoutVictory, priority: bossTiming.introPriority }
        : null), 'paChime', { order });
      listen('bossAmbushHijack', () => (state.mode === 'bossRush' && bossRush.pa.ambushHijack
        ? { ...bossRush.pa.ambushHijack, priority: bossTiming.introPriority + 1 }
        : null), null, { order });
      listen('bossSpawn', ({ zombie, encore }) => {
        const type = zombie.type;
        if (!type) return null;
        const banner = encore && type.encoreBanner
          ? pickPa(type.encoreBanner, random)
          : type.introBanner;
        return banner ? { ...banner, priority: bossTiming.introPriority } : null;
      }, ({ zombie }) => zombie.type?.introSound, { order });
      listen('bossPhase', ({ zombie, phase }) => {
        const pa = zombie.type?.phases?.[phase];
        return pa ? { ...pa, priority: bossTiming.introPriority } : null;
      }, 'paChime', { order });
      listen('powerUpCollect', paAlways(1), ({ sound: name }) => name, { immediate: true, order });
      listen('incentiveComplete', ({ text }) => ({ kicker: 'Employee incentive complete', text, priority: 1 }), 'incentiveRestock', { immediate: true, order });
    },

    // Clock in and Flash Sales. Runs after default-order feature listeners (POST_PA).
    sales() {
      const order = EVENT_ORDER.POST_PA;
      listen('clockIn', () => pickPa(economy.rounds.clockIn.pa, random), 'paChime', { order });
      listen('flashSaleSoon', ({ pa }) => pa, 'paChime', { order });
      listen('flashSaleStart', ({ pa }) => pa, 'paChime', { order });
      listen('flashSaleEnd', ({ reason, pa }) => (reason === 'expired' || reason === 'sold' ? pa : null), 'paChime', { order }); // a new run or cancelled teaser ends silently
    },

    // The PA welcomes you back after a load (POST_PA: after runLoaded round banner).
    welcomeBack() {
      listen('runLoaded', ({ round }) => ({ ...saveConfig.loadedPa, text: saveConfig.loadedPa.text.replace('{round}', String(round)), priority: 2 }), 'paChime', { order: EVENT_ORDER.POST_PA });
    },
  };
  return controller;
}
