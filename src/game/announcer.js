// =============================================================================
// THE MALL PA, AS DATA
// Which event makes which announcement (hud.showAnnouncement) and which sound plays with it. Each table entry is
// [event, line(payload) -> announcement or null (null = stay silent), sound?]; the sound is 'paChime' unless the
// entry names another (null = none, or a function of the payload).
//
// createAnnouncer({ events, hud, sound, state }) -> { runAndFeatures(), bossDefeated(), bossesAndIncentives(), sales(), welcomeBack() }
// Each method registers one table. createGame calls them at five separate points on purpose: listeners of the same
// event run in the order they were added, and the HUD queues announcements of equal priority in the order they come,
// so each table is registered exactly where its listeners always were (e.g. a boss's defeat banner before Closing
// Time's key-drop line). Moving a table to another point can reorder what the player hears.
// =============================================================================

import { economy } from '../config/economy.js';
import { bossTiming } from '../config/bosses.js';
import { bossRush } from '../config/bossRush.ts';
import { feel } from '../config/feel.js';
import { mascotGold, mascotTypes, zombieTypes } from '../config/zombies.ts';
import { save as saveConfig } from '../config/save.js';
import { shutters } from '../config/shutters.js';
import { audio } from '../config/audio.js';

/** A system's own PA line ({ pa } in the payload) at this priority; silent when the payload has none. */
const paLine = (priority) => ({ pa }) => (pa ? { ...pa, priority } : null);

/** The same, always shown (these events always carry a line). */
const paAlways = (priority) => ({ pa }) => ({ ...pa, priority });

// The systems whose PA lines need nothing but showing: Build-A-Blaster (game/features/workshopRitual.js), GRAB-A-GUN
// (game/features/clawMachine.js), limited editions, the wardrobe, skins, Kiosk Kevin, the Survival Guide, Lost and
// Found and THE RETURN's own step lines (in-world: both run modes).
const PLAIN_PA_EVENTS = ['ritualStart', 'ritualQuality', 'ritualReady', 'ritualWaiting', 'ritualCollect', 'bagDrop',
  'bagTaken', 'wardrobeBuy', 'clawClosed', 'clawMoved', 'skinUnlocked', 'kioskStock', 'guideEntry', 'lostFound', 'returnQuest'];

// Closing Time's lines: Directed mode only (Classic has no PA text; its own sounds play in both modes, see createGame).
const CLOSING_PA_EVENTS = ['closingBriefing', 'closingKeyDrop', 'closingKey', 'closingLine', 'closingValidated'];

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

// Which line of a pool the PA reads is cosmetic, so it never draws from Math.random: a seeded test or bot (and the game's
// own draws, like which Flash Sale comes next) sees the same numbers whatever the PA says. (Kevin's shouts take turns
// for the same reason: game/features/kiosk.js.)
const paRoll = new Uint32Array(1);
export const paRandom = globalThis.crypto?.getRandomValues
  ? () => globalThis.crypto.getRandomValues(paRoll)[0] / 0x100000000
  : Math.random;

/** Pick one string at random from `lines` (`random()` in [0, 1); by default the PA's own cosmetic random). */
export function pickPaLine(lines, random = paRandom) {
  if (!lines?.length) return '';
  return lines[Math.floor(random() * lines.length) % lines.length];
}

/** Resolve a static `{ kicker, text }` or pooled `{ kicker, lines, priority? }` PA entry. */
function pickPa(pa, random) {
  if (!pa?.lines?.length) return pa;
  const out = { kicker: pa.kicker, text: pickPaLine(pa.lines, random) };
  if (pa.priority !== undefined) out.priority = pa.priority;
  return out;
}

/** Show a PA banner and fire its chime + voice only when it actually starts playing (never for archiveOnly/dropped). */
export function emitPaAnnouncement({ hud, sound, announcement, chime = 'paChime', immediateSound = null, important = false }) {
  if (!announcement) return false;
  let startedNow = false;
  const playAudio = () => {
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

export function createAnnouncer({ events, hud, sound, state, random = paRandom, runFrozen = () => state.over || state.winPending }) {
  function register(table) {
    for (const [name, line, chime = 'paChime', options = null] of table) {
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
      });
    }
  }

  const directedOnly = ({ pa }) => (state.showClosingGuidance && pa ? { ...pa, priority: 1 } : null);

  return {
    // Rounds, zombie introductions and every system's own lines. Registered before the boss director and Closing Time.
    runAndFeatures() {
      register([
        ['secondChance', ({ status }) => (status === 'used' ? { ...feel.health.secondChance.pa } : null)],
        ['mascotHeadPop', ({ zombie, headshot, source, again }) => {
          const earned = source === 'melee' || (source === 'gun' && headshot);
          if (runFrozen() || again || zombie.noRewards || !earned) return null;
          return { ...zombie.type.mascot.helmetPopLine, priority: 0 };
        }, null],
        ['mascotReclaim', ({ zombie }) => ({ ...zombie.type.mascot.reclaim.line, priority: 1 })],
        ['mascotGold', () => ({ ...mascotGold.spawnLine, priority: 1 })],
        ['stragglers', ({ firstTime }) => (firstTime ? { ...feel.stragglers.pa } : null)],
        ['waveEnding', () => pickPa(economy.rounds.lastShoppers.pa, random)],
        // A zombie type's first appearance this run (Mall Walkers, round 4). A Mascot announces the costume it came in
        // (Sir Waffles in round 10); each later costume's first appearance gets its own.
        ['typeIntro', ({ typeId, zombie }) => {
          const intro = (zombie?.type ?? zombieTypes[typeId])?.introBanner;
          return intro ? { ...intro, priority: 2 } : null;
        }],
        ['mascotVariantIntro', ({ variant }) => ({ ...mascotTypes[variant].introBanner, priority: 2 })],
        // The Shoplifter (game/shoplifting.js): a theft (with the till's grab), its recovery (a chime) and a getaway.
        ...['theft', 'recovered', 'escaped'].map((kind) => [`shoplifter${kind[0].toUpperCase()}${kind.slice(1)}`, ({ zombie, points }) => {
          if (state.over || state.winPending) return null; // (the run is over: one that gets away now says nothing over the receipt)
          const pa = zombie.type.pa;
          return { kicker: pa.kicker, text: pickPaLine(pa[kind], random).replace('{points}', points.toLocaleString('en-US')), priority: 1 };
        }, ({ zombie }) => zombie.type.theftSounds?.[kind] ?? 'paChime', { immediate: kind !== 'escaped' }]),
        ...PLAIN_PA_EVENTS.map((name) => [name, paLine(1)]),
        ...CLOSING_PA_EVENTS.map((name) => [name, directedOnly]),
        // A return label issued by a ticked duty is announced like the duty itself: Directed only (Classic finds the
        // label slot by the desk).
        ['returnLabel', directedOnly],
        ['warrantyClaim', paAlways(1)], // a Platinum warranty claim (game/warranty.js)
        // An area's first opening this run (game/doorOpenings.js): a welcome, only if no other PA line is up (ifQuiet).
        ['areaOpened', paLine(shutters.opening.welcome.priority)],
        ['ritualStage', ({ pa }) => ({ ...pa, priority: 0, archiveOnly: true }), null], // (narration: quality and ready lines beat it)
      ]);
    },

    // A boss's defeat banner (registered before Closing Time so the key-drop PA queues behind it).
    bossDefeated() {
      register([
        ['bossDefeated', ({ zombie, round }) => {
          if (runFrozen()) return null; // (e.g. Boss Rush victory already opened the receipt)
          if (state.mode === 'bossRush' && zombie.type.id === 'lastCustomer') {
            if (round === bossRush.rules.displayVictoryRound && bossRush.rules.bossAmbushRounds?.includes(round + 1)) {
              return null; // fakeoutVictory owns the PA immediately on Round 5 -> 6 ambush!
            }
            if (bossRush.pa.lastCustomerDefeat) {
              return { ...bossRush.pa.lastCustomerDefeat, priority: bossTiming.introPriority };
            }
          }
          return zombie.type.defeatBanner ? { ...zombie.type.defeatBanner, priority: bossTiming.introPriority } : null;
        }, null],
      ]);
    },

    // A boss's spawn and phase lines, power-ups and employee incentives. Registered after Closing Time.
    bossesAndIncentives() {
      register([
        ['overtimeStart', () => (state.mode === 'bossRush' && bossRush.pa.overtime
          ? { ...bossRush.pa.overtime, priority: bossTiming.introPriority }
          : null)],
        ['bossEntranceLead', ({ ambush }) => (state.mode === 'bossRush' && ambush && bossRush.pa.fakeoutVictory
          ? { ...bossRush.pa.fakeoutVictory, priority: bossTiming.introPriority }
          : null)],
        ['bossAmbushHijack', () => (state.mode === 'bossRush' && bossRush.pa.ambushHijack
          ? { ...bossRush.pa.ambushHijack, priority: bossTiming.introPriority + 1 }
          : null), null],
        ['bossSpawn', ({ zombie, encore }) => {
          const banner = encore && zombie.type.encoreBanner
            ? pickPa(zombie.type.encoreBanner, random)
            : zombie.type.introBanner;
          return { ...banner, priority: bossTiming.introPriority };
        }, ({ zombie }) => zombie.type.introSound],
        ['bossPhase', ({ zombie, phase }) => {
          const pa = zombie.type.phases?.[phase];
          return pa ? { ...pa, priority: bossTiming.introPriority } : null;
        }],
        ['powerUpCollect', paAlways(1), ({ sound: name }) => name, { immediate: true }],
        ['incentiveComplete', ({ text }) => ({ kicker: 'Employee incentive complete', text, priority: 1 }), 'incentiveRestock', { immediate: true }],
      ]);
    },

    // Clock in and Flash Sales. Registered after the features and Flash Sales are built.
    sales() {
      register([
        ['clockIn', () => pickPa(economy.rounds.clockIn.pa, random)],
        ['flashSaleSoon', ({ pa }) => pa],
        ['flashSaleStart', ({ pa }) => pa],
        ['flashSaleEnd', ({ reason, pa }) => (reason === 'expired' || reason === 'sold' ? pa : null)], // a new run or cancelled teaser ends silently
      ]);
    },

    // The PA welcomes you back after a load. Registered after Save & Quit.
    welcomeBack() {
      register([
        ['runLoaded', ({ round }) => ({ ...saveConfig.loadedPa, text: saveConfig.loadedPa.text.replace('{round}', String(round)), priority: 2 })],
      ]);
    },
  };
}
