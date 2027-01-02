// =============================================================================
// SCREENS: the menus around a run (plain DOM over the canvas).
//   'title'    the main menu: logo + Play / Statistics / Settings / Controls over a live 3D flyover of the mall
//              (main.js renders it with ui/titleCamera.ts while this screen is up)
//   'runMode' Directed / Classic choice over the title flyover (config/closingTime.ts modes). The remembered mode is focused
//              (setRunMode). A mode button emits 'startRun' and the chooser STAYS UP until play really starts: `startRequested`
//              is true from that press until the next show() (ui/runStart.js). Its third choice, Extra Modes, opens:
//   'arenaMode' the arenas (config/arenas.ts): one button each with its line; an arena button
//              emits 'startRun' with { arena } like a mode button. Back (button, B, Esc) returns to 'runMode' on Extra Modes.
//              The last arena chosen (setArenaChoice) makes Extra Modes the focused choice, and that arena inside it.
//   'pause'    PAUSED + this run so far (round, points, time, kills): Resume / Restart run / Settings /
//              Controls / Quit to title. Restart and Quit ask twice ("click again to confirm"): they end the run.
//              show('pause', { fresh: true }) = "Back to work" (after Play again, if the mouse lock was refused)
//              Save & quit (asks twice) shows with data.canSave ({ ok, reason }: greyed with the reason when it can't save).
//              The title shows "Continue · Round N" above Play while a save exists: setContinue({ round } | null).
//   'help'     How to play: the core loop on one page (numbers read from config, so it never goes stale); Back
//              returns to the screen it was opened from
//   'stats'    persistent employee record: career totals, personal bests and recent completed runs
//   'results'  death: a store RECEIPT of the run (time, round, kills, headshots, box cutter kills, accuracy,
//              total points), stamped CLOCKED OUT: Play again / Main menu
// One at a time: show(name, data) (null hides them all), `current`.
// Buttons emit ACTIONS: on(action, fn) with fn({ pad }) where pad = true when a controller pressed it (main.js
// then plays with the controller instead of asking for the mouse lock).
//   'startRun' also carries { mode, arena } (one of them null). 'play' opens the chooser here.
//   actions: 'startRun' 'continue' 'resume' 'restart' 'saveQuit' 'quit' 'settings' 'controls' 'stats' 'clearStats' 'statsBack'
//            'playAgain' 'mainMenu' ('help' / 'back' are handled here)
// padNav(input): the shared controller model (core/menuNav.js + ui/menuFocus.ts): D-pad / left stick moves to the nearest
// button that way (skipping hidden and greyed ones), A presses, B backs (Resume on the pause screen), the right stick or a
// held trigger scrolls the screen (the receipt), Start = Resume on the pause screen and Play (or Continue, with a save) on
// the title, Y = Settings and X = Controls on the title and pause screens. With a controller in use the cursor shows at once.
// The hint lines are data-hint (ui/glyphs.ts): the buttons of the device used last.
// setFade(0..1): a black fade over the title flyover (between camera shots).
// =============================================================================

import { economy } from '../config/economy.ts';
import { gunSkin, locker as lockerCfg } from '../config/skins.ts';
import { challengeBoard as boardCfg } from '../config/challengeBoard.ts';
import { guide as guideCfg } from '../config/guide.ts';
import { closingTime } from '../config/closingTime.ts';
import { arenas, arenaById } from '../config/arenas.ts';
import { bossRush } from '../config/bossRush.ts';
import { receiptArtHtml, returnSlipHtml, bossRushReceiptArtHtml, bossRushSlipHtml, overtimeCouponHtml } from './receiptArt.ts';
import { createOutfitRail } from './outfitRail.ts';
import type { OutfitRail, OutfitRailEntry } from './outfitRail.ts';
import { outfitRail as outfitCfg } from '../config/wardrobe.ts';
import { menuFeel } from '../config/settings.ts';
import { survivorLine } from '../config/workshop.ts';
import { getDeathReport } from '../config/deathReports.ts';
import { createFocusList, menuNav, scrollPage, TICK } from './menuFocus.ts';
import { hintHtml, glyphHtml } from './glyphs.ts';
import { sunny, courtesyLine, returnLine, hiringLine, modeSigns } from './sunny.ts';
import type { Locker } from './locker.ts';
import type { GuideScreen } from './guide.ts';
import type { ChallengeBoard } from './challengeBoard.ts';
import type { MenuNavInput } from '../core/menuNav.ts';
import type {
  CareerArenaRecord,
  CareerBests,
  CareerBossRushRecord,
  CareerRecentRun,
  CareerStatsSnapshot,
  CareerTotalsSnapshot,
} from '../game/careerStats.ts';

export { getDeathReport };

export type ScreenName = 'title' | 'runMode' | 'arenaMode' | 'employeeFile' | 'pause' | 'results' | 'help' | 'stats' | 'locker' | 'guide' | 'challenges';

export interface ScreenPadEvent {
  pad?: boolean;
}

export interface ScreenStartChoice {
  mode: string | null;
  arena: string | null;
  pad: boolean;
}

export interface ScreensEventMap {
  cue: string;
  startRun: ScreenStartChoice;
  continue: ScreenPadEvent;
  resume: ScreenPadEvent;
  restart: ScreenPadEvent;
  saveQuit: ScreenPadEvent;
  clockOut: ScreenPadEvent;
  overtime: ScreenPadEvent;
  quit: ScreenPadEvent;
  mainMenu: ScreenPadEvent;
  settings: ScreenPadEvent;
  controls: ScreenPadEvent;
  stats: ScreenPadEvent;
  clearStats: ScreenPadEvent;
  statsBack: ScreenPadEvent;
  locker: ScreenPadEvent;
  guide: ScreenPadEvent;
  challenges: ScreenPadEvent;
  notices: ScreenPadEvent;
  playAgain: ScreenPadEvent;
}

export type ScreenAction = keyof ScreensEventMap;
type SimpleScreenAction = Exclude<ScreenAction, 'cue' | 'startRun'>;

export interface ScreenDeathSource {
  type?: string;
  id?: string;
  variant?: string;
  boss?: string | null;
  fall?: boolean;
  [key: string]: unknown;
}

export interface ScreenOutfitEntry extends OutfitRailEntry {}

export interface ScreenShowData {
  from?: ScreenName | null;
  // pause
  fresh?: boolean;
  round?: number;
  points?: number;
  time?: number;
  kills?: number;
  outfit?: readonly OutfitRailEntry[];
  canSave?: { ok: boolean; reason?: string | null } | null;
  closing?: readonly (ScreenClosingLine | undefined)[] | null;
  arena?: string | null;
  // results
  timeAlive?: number;
  headshotKills?: number;
  meleeKills?: number;
  accuracy?: number;
  pointsEarned?: number;
  pointsRemaining?: number;
  shotsFired?: number;
  bossesDefeated?: number;
  won?: boolean;
  shiftComplete?: boolean;
  clockedOut?: boolean;
  killedBy?: ScreenDeathSource | null;
  secondChanceUsed?: boolean;
  wearing?: Readonly<Record<string, string | null>>;
  survivedBy?: ReadonlyArray<{ name?: string; combo: string; confirmed: number }>;
  skinsUnlocked?: ReadonlyArray<{ gunId: string; skinId: string }>;
  closingDone?: number | null;
  winRound?: number | null;
  winTime?: number | null;
  overtimeRounds?: number | null;
  mode?: string | null;
  // stats
  totals?: Partial<CareerTotalsSnapshot>;
  bests?: Partial<CareerBests>;
  recentRuns?: readonly Partial<CareerRecentRun>[];
  arenas?: Record<string, { best?: number } | undefined>;
  bossRush?: Partial<CareerBossRushRecord>;
}

export interface ScreenClosingLine {
  bossId?: string;
  duty: string;
  key?: string;
  needed?: number;
  done: boolean;
  count?: number;
}

export interface CareerResult {
  saved: boolean;
  newRecords: readonly string[];
  snapshot: CareerStatsSnapshot;
}

export interface PerformanceReview {
  title: string;
  rating: string;
  comment: string;
}

export interface ScreensController {
  readonly current: ScreenName | null;
  readonly showsFlyover: boolean;
  on<K extends ScreenAction>(action: K, fn: (event: ScreensEventMap[K]) => void): void;
  show(name: ScreenName | null, data?: ScreenShowData): void;
  readonly startRequested: boolean;
  setRunMode(mode: unknown): void;
  setArenaChoice(id: unknown): void;
  readonly arenaPreview: string | null;
  readonly arenaChoice: string | null;
  setBossRushBest(record?: Partial<CareerBossRushRecord> | null): void;
  setFade(opacity: number): void;
  setTitleNote(text: string | null | undefined): void;
  setContinue(saved: { round: number; mode?: string | null; arena?: string | null } | null): void;
  setCareerResult(result: CareerResult | null): void;
  padNav(input: MenuNavInput): void;
}

const hintLine = (id: string): string => `<p class="pad-hint" data-hint="${id}">${hintHtml(id)}</p>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | null = null, html?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

function query<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`screens: missing ${selector}`);
  return node;
}

function maybeQuery<T extends Element>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
}

function queryAll<T extends Element>(root: ParentNode, selector: string): T[] {
  return [...root.querySelectorAll<T>(selector)];
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${pad2(Math.floor(seconds % 60))}`;

/** The lines above the receipt's total: [label, value]. "Survived by" only appears if you named a gun at Build-A-Blaster. */
export function receiptLinesFor(r: ScreenShowData): Array<[string, string | number]> {
  const lines: Array<[string, string | number]> = [
    ['Shift length', clock(r.timeAlive ?? 0)],
    ['Rounds survived', r.round ?? 0],
    ['Zombies cleared', r.kills ?? 0],
    ['  Headshots', r.headshotKills ?? 0],
    ['  Box cutter', r.meleeKills ?? 0],
    ['Bosses defeated', r.bossesDefeated ?? 0],
    ['Accuracy', `${Math.round((r.accuracy ?? 0) * 100)}%`],
  ];
  if (r.mode === 'bossRush') lines.unshift([bossRush.receipt.label, bossRush.receipt.value]);
  else if (arenaById(r.arena)) lines.unshift([arenas.receiptLabel, arenaById(r.arena)?.name ?? '']); // (arena survival: first, it names the arena)
  if (r.closingDone != null) lines.push([closingTime.title, closingTime.receiptProgress(r.closingDone, Object.keys(closingTime.lines).length)]);
  if (r.won && !r.shiftComplete) {
    lines.push([closingTime.receipt.clockedOut, `Round ${r.winRound ?? 0} · ${clock(r.winTime ?? 0)}`]);
    lines.push([closingTime.receipt.overtimeRounds, r.overtimeRounds ?? 0]);
  }
  if (r.survivedBy?.length) {
    lines.push(['Survived by', r.survivedBy.map((s) => survivorLine({ name: s.name ?? '', combo: s.combo, confirmed: s.confirmed })).join(' and ')]);
  }
  if (r.skinsUnlocked?.length) {
    const names = r.skinsUnlocked
      .map(({ gunId, skinId }) => gunSkin(gunId, skinId)?.name)
      .filter((name): name is string => Boolean(name));
    lines.push([lockerCfg.receiptLabel, lockerCfg.receiptNames(names)]);
  }
  if (r.secondChanceUsed) lines.push(['Second Chance', 'Used']);
  return lines;
}

export function evaluatePerformance(r: ScreenShowData = {}): PerformanceReview {
  const round = r.round ?? 1;
  const timeAlive = r.timeAlive ?? 0;
  const kills = r.kills ?? 0;
  const headshotKills = r.headshotKills ?? 0;
  const meleeKills = r.meleeKills ?? 0;
  const accuracy = r.accuracy ?? 0;
  const pointsRemaining = r.pointsRemaining ?? 0;
  const shotsFired = r.shotsFired ?? 0;

  if (round >= 8 || timeAlive >= 480) {
    return {
      title: 'UNAUTHORIZED OVERTIME',
      rating: 'CODE: OT-99 // VIOLATION',
      comment: 'Shift exceeded scheduled operational hours. Overtime wages denied per corporate policy.',
    };
  }

  if (round >= 6 && kills >= 45 && accuracy >= 0.5) {
    return {
      title: 'EMPLOYEE OF THE MONTH',
      rating: 'RATING: EXCEEDS EXPECTATIONS (A+)',
      comment: 'Exemplary floor coverage. Designated parking spot awarded posthumously.',
    };
  }

  if (meleeKills >= 8 || (kills >= 6 && meleeKills / Math.max(1, kills) >= 0.35)) {
    return {
      title: 'BOX CUTTER ENTHUSIAST',
      rating: 'RATING: LOSS PREVENTION HERO',
      comment: 'Severe stock clearance using manual utility blade. Janitorial staff notified.',
    };
  }

  if (kills >= 8 && accuracy >= 0.55 && (headshotKills / Math.max(1, kills)) >= 0.6) {
    return {
      title: 'MARKDOWN SPECIALIST',
      rating: 'RATING: PRECISION TAGGER',
      comment: 'Exceptional staple economy. Corporate commends surgical head-level markdowns.',
    };
  }

  if (pointsRemaining >= 2500) {
    return {
      title: 'WINDOW SHOPPER',
      rating: 'CODE: UNCLAIMED STIPEND',
      comment: 'Retained excessive store credit without reinvesting in survival. Budget revoked.',
    };
  }

  if (shotsFired >= 40 && accuracy < 0.25) {
    return {
      title: 'CANVASSING SPECIALIST',
      rating: 'CODE: EXCESS SHRINKAGE',
      comment: 'Significant drywall collateral reported. Restocking fees deducted from final check.',
    };
  }

  if (shotsFired >= 250) {
    return {
      title: 'BULK CONSUMER',
      rating: 'CODE: SUPPLY DEPLETION',
      comment: 'Exhausted entire store ammunition requisition. Restock warehouse backlog pending.',
    };
  }

  if (round <= 2 && timeAlive < 90) {
    return {
      title: 'FAILED PROBATION',
      rating: 'STATUS: IMMEDIATE TERMINATION',
      comment: 'Failed 90-second orientation period. Vest and nametag must be returned to HR.',
    };
  }

  return {
    title: 'GENERAL CASUALTY',
    rating: 'STATUS: SHIFT CONCLUDED',
    comment: 'Standard associate casualty. Replacement cashier position posted to regional bulletin.',
  };
}

const BOOK_NAMES: readonly ScreenName[] = ['locker', 'guide', 'challenges'];
const isBookName = (name: ScreenName | null): name is 'locker' | 'guide' | 'challenges' => name !== null && BOOK_NAMES.includes(name);

export const SIMPLE_ACTIONS: ReadonlySet<SimpleScreenAction> = new Set<SimpleScreenAction>([
  'continue', 'resume', 'restart', 'saveQuit', 'clockOut', 'overtime', 'quit', 'mainMenu',
  'settings', 'controls', 'stats', 'clearStats', 'statsBack', 'locker', 'guide', 'challenges', 'notices', 'playAgain',
]);
const isSimpleScreenAction = (action: string): action is SimpleScreenAction => SIMPLE_ACTIONS.has(action as SimpleScreenAction);

interface ScreenBook {
  element: HTMLDivElement;
  open(): void;
  close(): void;
  padNav(input: MenuNavInput): void;
}

export interface CreateScreensOptions {
  locker?: Locker | null;
  guide?: GuideScreen | null;
  challenges?: ChallengeBoard | null;
  now?: () => number;
}

export function createScreens({ locker = null, guide = null, challenges = null, now = () => performance.now() }: CreateScreensOptions = {}): ScreensController {
  const books: Partial<Record<'locker' | 'guide' | 'challenges', ScreenBook>> = {};
  if (locker) books.locker = locker;
  if (guide) books.guide = guide;
  if (challenges) books.challenges = challenges;
  const bookOf = (name: ScreenName | null): ScreenBook | null => (isBookName(name) ? books[name] ?? null : null);
  const handlers: Partial<Record<ScreenAction, (event: unknown) => void>> = {};
  const emit = (action: SimpleScreenAction, pad = false): void => {
    handlers[action]?.({ pad });
  };

  // --- Title -----------------------------------------------------------------------
  const title = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <div class="directory-brand" aria-hidden="true">
        <svg class="directory-sun" viewBox="-10 0 120 80">
          <g fill="#ffcb81">
            ${[-80, -60, -40, -20, 0, 20, 40, 60, 80].map(angle =>
              `<path transform="rotate(${angle} 60 50)" d="M54 3Q60 2 66 3L63 19H57Z"/>`).join('')}
          </g>
          <path fill="currentColor" fill-rule="evenodd" d="
            M33 49A27 27 0 0 1 87 49Q60 59 33 49Z
            M48 36H53L52 43H49Z M67 36H72L71 43H68Z"/>
          <path fill="#fff1cb" d="M14 50C44 48 52 73 100 49C68 84 36 50 14 59Z"/>
          <path fill="#ff5984" d="M106 53C76 90 50 49 20 67C52 60 80 98 106 63Z"/>
        </svg>
      </div>
      <h1 class="title-logo">Sunset<br />Galleria</h1>
      <p class="tagline title-note" hidden></p>
      <div class="menu-list">
        <button class="menu-btn primary save-continue" data-action="continue" type="button">Continue</button>
        <button class="menu-btn primary" data-action="play" type="button">Play</button>
        <button class="menu-btn" data-action="locker" type="button">${lockerCfg.menu}</button>
        <button class="menu-btn" data-action="employeeFile" type="button">Employee file</button>
        <button class="menu-btn" data-action="settings" type="button">Settings</button>
      </div>
      ${hintLine('title')}
    </div>
    <div class="hiring">${sunny('wave')}<div><b>Now hiring!</b><span></span></div></div>
  `);
  const recruiting = query<HTMLElement>(query<HTMLElement>(title, '.hiring'), 'span');
  let lastReview: string | null = null;
  // EMPLOYEE FILE: groups the reference & meta-progression screens off the title so the directory stays uncluttered.
  function fileEntry(action: string, label: string, summary: string, icon: string): string {
    return `<button type="button" class="menu-btn file-entry" data-action="${action}" aria-labelledby="file-${action}" aria-describedby="file-${action}-note">
      <svg viewBox="0 0 32 32" aria-hidden="true"><path d="${icon}"/></svg>
      <span><b id="file-${action}">${label}</b><small id="file-${action}-note">${summary}</small></span>
    </button>`;
  }
  const employeeFile = el('div', 'screen file-screen hidden', `
    <div class="title-fade"></div>
    <div class="card file-card">
      <div class="letterhead">Sunset Galleria · Personnel</div>
      ${sunny('file')}
      <h1>Employee file</h1>
      <div class="menu-list file-index">
        ${fileEntry('help', 'How to play', 'Movement, combat and shopping', 'M16 3L28 8V15Q28 24 16 29Q4 24 4 15V8ZM10 15L14 19L22 11')}
        ${fileEntry('stats', 'Statistics', 'Career totals, personal bests and recent shifts', 'M4 4V28H29M9 23V16H13V23ZM17 23V6H21V23ZM25 23V12H29V23Z')}
        ${challenges ? fileEntry('challenges', boardCfg.menu, 'Pin goals and track your rewards', 'M12 6H5V29H27V6H20M12 3H20V9H12ZM10 18L14 22L22 14') : ''}
        ${fileEntry('guide', guideCfg.menu, 'Zombie profiles, field notes and mall secrets', 'M16 8Q10 4 3 6V25Q10 23 16 27Q22 23 29 25V6Q22 4 16 8V27M7 12L12 13M7 17L12 18M20 13L25 12M20 18L25 17')}
      </div>
      <div class="menu-row">
        <span class="file-memo">This will go on your permanent record.</span>
        <button class="menu-btn" data-action="fileBack" type="button">Back</button>
      </div>
      ${hintLine('runMode')}
    </div>
  `);
  const modeCfg = closingTime.modes;
  const modeIds = modeCfg.list.map(({ id }) => id);
  const chooserModeIds = [...modeIds, bossRush.id];
  const arenaCfg = arenas.menu;
  let preferredMode: string = modeCfg.default; // focused on the chooser and drawn as its primary button (setRunMode: the remembered choice)
  let preferredArena: string | null = null; // the arena chosen last (setArenaChoice): Extra Modes is focused instead, and this arena inside it
  let startRequested = false; // a mode was confirmed and play has not started yet (the mouse lock can be refused)
  const runMode = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <h1>${modeCfg.title}</h1>
      <div class="menu-list">${modeCfg.list.map(({ id, label, description }) => `
        <button class="menu-btn" data-action="${id}" aria-describedby="${id}-description" type="button">${label}</button>
        <p id="${id}-description">${description}</p>`).join('')}
        <button class="menu-btn" data-action="${bossRush.id}" aria-describedby="${bossRush.id}-description" type="button">${bossRush.menu.label}</button>
        <p id="${bossRush.id}-description">${bossRush.menu.description} <small hidden class="boss-rush-best"></small></p>
        <button class="menu-btn" data-action="extraModes" aria-describedby="extraModes-description" type="button">${arenaCfg.label}</button>
        <p id="extraModes-description">${arenaCfg.description}</p>
        <button class="menu-btn" data-action="modeBack" type="button">${modeCfg.back}</button>
      </div>
      ${hintLine('runMode')}
    </div>
    ${modeSigns()}
  `);
  // EXTRA MODES (config/arenas.ts): arena survival, one button per arena with its line.
  const arenaMode = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <h1>${arenaCfg.title}</h1>
      <p class="fine-print">Please use the nearest available exit. Good luck.</p>
      <div class="menu-list">${arenas.list.map(({ id, name, description }) => `
        <button class="menu-btn" data-action="arena" data-arena="${id}" aria-describedby="arena-${id}-description" type="button">${name}</button>
        <p id="arena-${id}-description">${description}</p>`).join('')}
        <button class="menu-btn" data-action="arenaBack" type="button">${arenaCfg.back}</button>
      </div>
      ${hintLine('runMode')}
    </div>
  `);
  const arenaButtons = queryAll<HTMLButtonElement>(arenaMode, '[data-action="arena"]');
  const bossRushBestNode = query<HTMLElement>(runMode, '.boss-rush-best');
  function markPreferredMode(): void {
    for (const id of chooserModeIds) query<HTMLElement>(runMode, `[data-action="${id}"]`).classList.toggle('primary', !preferredArena && id === preferredMode);
    query<HTMLElement>(runMode, '[data-action="extraModes"]').classList.toggle('primary', !!preferredArena);
    for (const button of arenaButtons) button.classList.toggle('primary', button.dataset.arena === preferredArena);
  }
  markPreferredMode();
  const fades = [title, runMode, arenaMode, employeeFile].map((screen) => query<HTMLElement>(screen, '.title-fade'));
  function backFromMode(): void {
    api.show('title');
    buttonsOf('title')[0].focus({ preventScroll: true });
  }
  function backFromFile(): void {
    api.show('title');
    const buttons = buttonsOf('title');
    const index = Math.max(0, buttons.findIndex((b) => b.dataset.action === 'employeeFile'));
    cursor.set(index, { show: cursor.shown });
    buttons[index].focus({ preventScroll: true });
  }
  // Back from the arena list: the run-mode screen, its cursor on Extra Modes.
  function backFromArena(): void {
    api.show('runMode');
    const buttons = buttonsOf('runMode');
    const index = buttons.findIndex((b) => b.dataset.action === 'extraModes');
    cursor.set(index, { show: cursor.shown });
    buttons[index].focus({ preventScroll: true });
  }

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape') return;
    if (current === 'arenaMode') { event.preventDefault(); backFromArena(); }
    else if (current === 'employeeFile') { event.preventDefault(); backFromFile(); }
    else if (current === 'runMode') { event.preventDefault(); backFromMode(); }
    else if (current === 'stats') { event.preventDefault(); emit('statsBack', false); }
    else if (current === 'help') { event.preventDefault(); api.show(helpReturn); }
  });

  // --- Pause -----------------------------------------------------------------------
  const pause = el('div', 'screen pause-screen launch hidden', `
    <div class="pause-card title-panel">
      <div class="kicker pause-kicker"></div>
      <h1 class="pause-title">On break</h1>
      <p class="fine-print break-note">Break time is not billable.</p>
      ${sunny('break')}
      <div class="pause-stats"></div>
      <div class="menu-list">
        <button class="menu-btn primary" data-action="resume" type="button">Resume</button>
        <button class="menu-btn" data-action="loadout" aria-expanded="false" type="button">Loadout</button>
        <div class="shift-info" hidden>
          <div class="pause-outfit"><div class="outfit-head">Equipment</div></div>
          <section class="pause-closing">
            <h2 class="outfit-head">${closingTime.title}</h2>
            <ul class="closing-list"></ul>
          </section>
        </div>
        <button class="menu-btn" data-action="notices" type="button">Notices</button>
        <button class="menu-btn" data-action="settings" type="button">Settings</button>
        <button class="menu-btn" data-action="restart" data-confirm="Restart? Press again" type="button">Restart run</button>
        <button class="menu-btn save-quit" data-action="saveQuit" data-confirm="Save &amp; quit? Press again" type="button">Save &amp; quit</button>
        <button class="menu-btn danger" data-action="quit" data-confirm="Quit? Press again" type="button">Quit to title</button>
      </div>
      <p class="paper-note save-note">Resume from the start of this round. Continuing uses up the save.</p>
      ${hintLine('pause')}
    </div>
  `);
  const loadout = query<HTMLButtonElement>(pause, '[data-action="loadout"]');
  const shiftInfo = query<HTMLElement>(pause, '.shift-info');
  const pauseNotices = query<HTMLButtonElement>(pause, '[data-action="notices"]');
  function expandLoadout(open: boolean): void {
    loadout.setAttribute('aria-expanded', String(open));
    shiftInfo.hidden = pauseNotices.hidden = !open;
    if (!open) {
      pauseNotices.classList.remove('focused');
      for (const node of shiftInfo.querySelectorAll('.focused')) node.classList.remove('focused');
    }
  }
  const pauseKicker = query<HTMLElement>(pause, '.pause-kicker');
  const pauseTitle = query<HTMLElement>(pause, '.pause-title');
  const pauseStats = query<HTMLElement>(pause, '.pause-stats');
  const pauseOutfit = query<HTMLElement>(pause, '.pause-outfit');
  const pauseClosing = query<HTMLElement>(pause, '.pause-closing');
  const closingList = query<HTMLElement>(pause, '.closing-list');
  const pauseRail = createOutfitRail({ variant: 'pause' });
  pauseOutfit.append(pauseRail.el);
  const resumeButton = query<HTMLButtonElement>(pause, '[data-action="resume"]');
  const saveQuitButton = query<HTMLButtonElement>(pause, '[data-action="saveQuit"]');
  const saveNote = query<HTMLElement>(pause, '.save-note');
  const continueButton = query<HTMLButtonElement>(title, '[data-action="continue"]');
  continueButton.hidden = true; // (until setContinue finds a save)
  const playButton = query<HTMLButtonElement>(title, '[data-action="play"]');
  const titleNote = query<HTMLElement>(title, '.title-note');

  // --- Results (the receipt) ---------------------------------------------------------
  const deathThanks = 'Thank you for shopping with us<br />All sales final · No refunds · No respawns';
  const results = el('div', 'screen results-screen hidden', `
    <div class="receipt-wrap">
      <div class="receipt">
        <div class="receipt-store">SUNSET GALLERIA</div>
        <div class="receipt-sub receipt-date"></div>
        <div class="receipt-art" hidden="hidden">${receiptArtHtml()}</div>
        <h1 class="receipt-shift-heading" hidden="hidden">${closingTime.receipt.shiftComplete}</h1>
        <div class="receipt-sub receipt-cashier">Cashier: YOU (deceased)</div>
        <div class="receipt-return" hidden="hidden">${returnSlipHtml()}</div>
        <div class="receipt-rule"></div>
        <div class="receipt-lines"></div>
        <div class="receipt-line courtesy"><span class="courtesy-name"></span><i></i><span class="courtesy-value"></span></div>
        <div class="receipt-wearing"><div class="receipt-wearing-head"></div></div>
        <div class="receipt-rule"></div>
        <div class="receipt-total"><span>Points earned</span><span class="receipt-total-value"></span></div>
        <div class="receipt-rule receipt-death-rule"></div>
        <div class="receipt-review">
          <div class="receipt-eval-header">*** PERFORMANCE REVIEW ***</div>
          <div class="receipt-eval-title"></div>
          <div class="receipt-eval-rating"></div>
          <div class="receipt-eval-comment"></div>
        </div>
        <div class="receipt-rule receipt-death-rule"></div>
        <div class="receipt-incident">
          <div class="receipt-incident-header">*** INCIDENT REPORT / FORM 109-C ***</div>
          <div class="receipt-incident-block">
            <div class="receipt-incident-label">CAUSE OF TERMINATION:</div>
            <div class="receipt-incident-cause"></div>
          </div>
          <div class="receipt-incident-block">
            <div class="receipt-incident-label">LOSS PREVENTION TIP:</div>
            <div class="receipt-incident-tip"></div>
          </div>
        </div>
        <div class="receipt-career"></div>
        <div class="receipt-rule"></div>
        <div class="receipt-validation">
          ${sunny('heart')}
          <div class="receipt-barcode"></div>
          <div class="receipt-stamp">Clocked out</div>
        </div>
        <div class="receipt-coupon" hidden="hidden">${overtimeCouponHtml()}</div>
        <div class="receipt-thanks">${deathThanks}</div>
      </div>
      <div class="menu-list menu-row">
        <button class="menu-btn primary" data-action="clockOut" type="button">Clock out</button>
        <button class="menu-btn" data-action="overtime" type="button">Stay for overtime</button>
        <button class="menu-btn primary" data-action="playAgain" type="button">Play again</button>
        <button class="menu-btn" data-action="details" aria-expanded="false" type="button">Details</button>
        <button class="menu-btn" data-action="mainMenu" type="button">Main menu</button>
      </div>
      ${hintLine('results')}
    </div>
  `);
  const shiftHeading = query<HTMLElement>(results, '.receipt-shift-heading');
  const cashier = query<HTMLElement>(results, '.receipt-cashier');
  const receiptStamp = query<HTMLElement>(results, '.receipt-stamp');
  const receiptThanks = query<HTMLElement>(results, '.receipt-thanks');
  const receiptArt = query<HTMLElement>(results, '.receipt-art');
  const receiptReturn = query<HTMLElement>(results, '.receipt-return'); // (ui/receiptArt.js: only on a win)
  const overtimeCoupon = query<HTMLElement>(results, '.receipt-coupon');
  const deathSections = queryAll<HTMLElement>(results, '.receipt-review, .receipt-incident, .receipt-death-rule');
  const resultButtons = queryAll<HTMLButtonElement>(results, '[data-action]');
  const receiptDate = query<HTMLElement>(results, '.receipt-date');
  const receiptLines = query<HTMLElement>(results, '.receipt-lines');
  const receiptWearing = query<HTMLElement>(results, '.receipt-wearing');
  const wearingRail = createOutfitRail({ variant: 'receipt' });
  receiptWearing.append(wearingRail.el);
  query<HTMLElement>(receiptWearing, '.receipt-wearing-head').textContent = outfitCfg.diedWearing;
  const receiptTotal = query<HTMLElement>(results, '.receipt-total-value');
  const barcode = query<HTMLElement>(results, '.receipt-barcode');
  const evalTitle = query<HTMLElement>(results, '.receipt-eval-title');
  const evalRating = query<HTMLElement>(results, '.receipt-eval-rating');
  const evalComment = query<HTMLElement>(results, '.receipt-eval-comment');
  const incidentCause = query<HTMLElement>(results, '.receipt-incident-cause');
  const incidentTip = query<HTMLElement>(results, '.receipt-incident-tip');
  const receiptCareer = query<HTMLElement>(results, '.receipt-career');

  // --- How to play ---------------------------------------------------------------------
  const pay = economy.payouts;
  const kill = economy.killValues.shopper;
  const help = el('div', 'screen help-screen hidden', `
    <div class="card help-card">
      <div class="letterhead">Sunset Galleria · Orientation</div>
      ${sunny('goggles')}
      <h1 class="help-title">How to play</h1>
      <div class="help-grid">
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3L35 9V19Q35 30 20 37Q5 30 5 19V9ZM14 20L18 24L27 14"/></svg><b>Survive</b><p>One life. Each round brings more zombies and tougher fights.</p><p class="safety-note">Replacement staff are on back order.</p></div>
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M34 20A14 14 0 1 1 6 20A14 14 0 1 1 34 20M20 10V30M25 14H18Q11 17 18 20H22Q29 23 22 26H15"/></svg><b>Earn</b><p>+${pay.nonLethalHit} for every hit, +${kill} for a kill. Headshot kills +${pay.headshotKillBonus} more, box cutter kills +${pay.meleeKillBonus}.</p></div>
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M7 14H33L35 35H5ZM14 18V11A6 6 0 0 1 26 11V18"/></svg><b>Spend</b><p>Hold ${glyphHtml('interact')} to open shutters, buy wall guns or refill ammo at a RESTOCK-O-MATIC.</p></div>
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 19L20 4L35 19H26V29H14V19ZM14 35H26"/></svg><b>Upgrade</b><p>Get a damage boost at Customer Service and attachments in the Food Court.</p><p>At Build-A-Blaster, pick a Stuffing and Heart. Fight in the room to fill the tank.</p></div>
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M6 16H12L22 7V33L12 24H6ZM28 14Q34 20 28 26M33 8Q43 20 33 32"/></svg><b>Listen</b><p>Listen for Flash Sales and check the directory for discounts. Buying a Doorbuster draws a crowd.</p></div>
        <div><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 32H37M4 23H10M2 17H8M17 14A4 4 0 1 1 17 6A4 4 0 1 1 17 14M17 18L24 27L34 23L36 26M21 22L13 26"/></svg><b>Move</b><p>Sprint and tap ${glyphHtml('crouch')} to slide. Jump with ${glyphHtml('jump')} to vault counters. Press ${glyphHtml('melee')} to slash with the box cutter.</p><p>${glyphHtml('prone')} goes prone. ${glyphHtml('jump')} stands up.</p></div>
      </div>
      <div class="menu-list menu-row">
        <button class="menu-btn primary" data-action="back" type="button">Back</button>
      </div>
      ${hintLine('help')}
    </div>
  `);

  const helpGrid = query<HTMLElement>(help, '.help-grid');

  // --- Statistics ------------------------------------------------------------------
  const stats = el('div', 'screen stats-screen hidden', `
    <div class="card stats-card">
      <div class="letterhead">Sunset Galleria · Personnel</div>
      <h1 class="stats-title">Performance report</h1>
      ${sunny('file')}
      <div class="record-body">
        <div class="stats-empty"><b>No shifts on file</b>Finish a shift to see your record.</div>
        <div class="record-tabs">
          ${['Career', 'Personal bests', 'Modes', 'Shift history'].map((text, i) =>
            `<button class="menu-btn" type="button" data-action="recordTab" data-record="${i}">${text}</button>`).join('')}
        </div>
        <div class="stats-content">
          <section class="record-page">
            <div class="stats-grid stats-totals"></div>
            <div class="evaluation"><b></b><span></span><i>Management</i></div>
          </section>
          <section class="record-page">
            <h2>Personal bests</h2>
            <div class="stats-grid stats-bests"></div>
          </section>
          <section class="record-page">
            <h2>Mode records</h2>
            <div class="stats-grid stats-arenas"></div>
          </section>
          <section class="record-page">
            <table class="shift-ledger"><thead><tr><th scope="col">Filed</th><th scope="col">Round</th><th scope="col">Time</th><th scope="col">Kills</th><th scope="col" aria-label="Accuracy">Hit %</th></tr></thead><tbody class="stats-recent"></tbody></table>
          </section>
        </div>
      </div>
      <div class="menu-list menu-row">
        <button class="menu-btn danger" data-action="clearStats" data-confirm="Clear records? Press again" type="button">Clear records</button>
        <button class="menu-btn primary" data-action="statsBack" type="button">Back</button>
      </div>
      ${hintLine('stats')}
    </div>
  `);
  const recordTabs = queryAll<HTMLButtonElement>(stats, '[data-record]');
  const recordPages = queryAll<HTMLElement>(stats, '.record-page');
  function selectRecord(index: string | number | undefined): void {
    statsContent.scrollTop = 0;
    recordTabs.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === Number(index)));
      recordPages[i].hidden = i !== Number(index);
    });
  }
  const statsEmpty = query<HTMLElement>(stats, '.stats-empty');
  const statsContent = query<HTMLElement>(stats, '.stats-content');
  const statsTotals = query<HTMLElement>(stats, '.stats-totals');
  const statsBests = query<HTMLElement>(stats, '.stats-bests');
  const statsRecent = query<HTMLElement>(stats, '.stats-recent');
  const statsArenas = query<HTMLElement>(stats, '.stats-arenas');

  const screens: Record<ScreenName, HTMLDivElement | null> = {
    title, runMode, arenaMode, employeeFile, pause, results, help, stats,
    locker: locker ? locker.element : null,
    guide: guide ? guide.element : null,
    challenges: challenges ? challenges.element : null,
  };
  for (const node of Object.values(screens)) if (node) document.body.append(node);
  const screenNode = (name: ScreenName): HTMLDivElement => {
    const node = screens[name];
    if (!node) throw new Error(`screens: missing ${name}`);
    return node;
  };
  let current: ScreenName | null = null;
  let helpReturn: ScreenName = 'title'; // where Back on the help page goes

  // Buttons: click (or A) runs the action. A "confirm" button needs a second press within a few seconds.
  const armed = new Map<HTMLButtonElement, ReturnType<typeof setTimeout>>(); // button -> timeout id
  let receiptGuardUntil = 0; // (config/settings.ts menuFeel.receiptGuardSeconds)
  // `keyed`: a key pressed the focused button (the browser's click with no mouse behind it).
  function press(button: HTMLButtonElement, pad: boolean, keyed = false): void {
    if (button.disabled || button.hidden) return;
    if (current === 'results' && (pad || keyed) && now() < receiptGuardUntil) return; // (a stray press from the fight)
    const confirmText = button.dataset.confirm;
    if (confirmText && !armed.has(button)) {
      const label = button.textContent ?? '';
      button.textContent = confirmText;
      button.classList.add('armed');
      armed.set(button, setTimeout(() => {
        button.textContent = label;
        button.classList.remove('armed');
        armed.delete(button);
      }, menuFeel.confirmSeconds * 1000));
      button.dataset.label = label;
      return;
    }
    if (armed.has(button)) {
      const timer = armed.get(button);
      if (timer !== undefined) clearTimeout(timer);
      armed.delete(button);
      button.textContent = button.dataset.label ?? '';
      button.classList.remove('armed');
    }
    const action = button.dataset.action ?? '';
    if (['resume', 'directed', 'classic', bossRush.id, 'arena', 'continue', 'playAgain'].includes(action)) handlers.cue?.('menuPunch');
    else if (['help', 'stats', 'recordTab', 'challenges', 'guide', 'settings'].includes(action)) handlers.cue?.('pageTurn');
    else handlers.cue?.(/back$|^mainMenu$/i.test(action) ? 'menuBack' : 'menuScan');
    if (action === 'loadout') return expandLoadout(Boolean(shiftInfo.hidden));
    if (action === 'details') {
      const open = results.classList.toggle('expanded');
      button.setAttribute('aria-expanded', String(open));
      button.textContent = open ? 'Summary' : 'Details';
      results.scrollTop = 0;
      return;
    }
    if (action === 'recordTab') return selectRecord(button.dataset.record);
    if (action === 'play') return api.show('runMode');
    if (action === 'modeBack') return backFromMode();
    if (action === 'employeeFile') return api.show('employeeFile');
    if (action === 'fileBack') return backFromFile();
    if (action === 'extraModes') return api.show('arenaMode');
    if (action === 'arenaBack') return backFromArena();
    if (chooserModeIds.includes(action)) {
      startRequested = true; // (stays true while the chooser waits for play to start; any show() clears it)
      handlers.startRun?.({ mode: action, arena: null, pad });
      return;
    }
    if (action === 'arena') {
      startRequested = true; // (as above: the arena list stays up until play starts)
      handlers.startRun?.({ mode: null, arena: button.dataset.arena ?? null, pad });
      return;
    }
    if (action === 'help') return api.show('help', { from: current });
    if (action === 'back') return api.show(helpReturn);
    if (isSimpleScreenAction(action)) emit(action, pad);
  }
  for (const node of Object.values(screens)) {
    if (!node) continue;
    node.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => button.addEventListener('click', (event) => {
      event.stopPropagation();
      press(button, false, event.detail === 0);
    }));
  }

  const buttonsOf = (name: ScreenName): HTMLButtonElement[] => queryAll<HTMLButtonElement>(screenNode(name), '[data-action]').filter((b) => !b.hidden && !b.disabled);
  // The controller cursor (ui/menuFocus.ts) over the current screen's buttons (the books keep their own).
  const cursor = createFocusList<HTMLButtonElement>({ items: () => (current && !bookOf(current) ? buttonsOf(current) : []) });

  const percent = (value: number | null | undefined): string => `${Math.round((value ?? 0) * 100)}%`;
  const statCards = (items: readonly (readonly [string, string | number])[]): string => items.map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join('');

  function fillPause({
    fresh = false, round = 0, points = 0, time = 0, kills = 0, outfit = [], canSave = null, closing = [], arena = null,
  }: ScreenShowData = {}): void {
    pauseClosing.hidden = closing === null;
    closingList.innerHTML = closing === null ? '' : Object.values(closingTime.lines).map(({ duty, key }, index) => {
      const item = closing[index];
      const done = item?.done ?? false;
      const count = item?.count;
      const needed = item?.needed ?? 0;
      const progress = count == null ? '' : ` ${closingTime.lineProgress(count, needed)}`;
      return `<li><span>${done ? '✓' : '□'} ${duty}${progress}</span><small>${key}</small></li>`;
    }).join('');
    pauseOutfit.hidden = fresh;
    // Save & quit (game/saveGame.ts): hidden on a fresh shift; greyed out, with the reason, when it can't save now.
    saveQuitButton.hidden = fresh || !canSave;
    saveNote.hidden = saveQuitButton.hidden;
    saveQuitButton.disabled = !canSave?.ok;
    saveQuitButton.textContent = canSave?.ok ? 'Save & quit' : `Save & quit · ${canSave?.reason ?? ''}`;
    pauseRail.set(outfit);
    pauseKicker.textContent = arena ?? '';
    loadout.hidden = fresh;
    loadout.textContent = closing === null ? 'Loadout & notices' : 'Loadout & objectives';
    expandLoadout(false);
    pause.scrollTop = 0;
    pauseTitle.textContent = fresh ? 'Back to work' : 'On break';
    pause.classList.toggle('fresh-shift', fresh);
    query<HTMLElement>(pause, '.break-note').textContent = fresh ? 'Please clock in before screaming.' :
      kills >= 100 ? 'Please wash your hands before returning to work.' :
      round === 1 ? 'Already?' : 'Break time is not billable.';
    resumeButton.textContent = fresh ? 'Start shift' : 'Resume';
    pauseStats.innerHTML = fresh ? '' : [
      ['Round', round], ['Points', points.toLocaleString('en-US')], ['Time', clock(time)], ['Kills', kills],
    ].map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join('');
  }

  let careerResult: CareerResult | null = null;

  function fillResults(r: ScreenShowData): void {
    results.classList.remove('expanded');
    const details = query<HTMLButtonElement>(results, '[data-action="details"]');
    details.textContent = 'Details';
    details.setAttribute('aria-expanded', 'false');
    const shiftComplete = Boolean(r.shiftComplete);
    lastReview = returnLine({ ...r, round: r.round ?? 0 });
    const [charge, amount] = courtesyLine({ ...r, round: r.round ?? 0 });
    query<HTMLElement>(results, '.courtesy-name').textContent = charge;
    query<HTMLElement>(results, '.courtesy-value').textContent = amount;
    const isBossRush = r.mode === 'bossRush';
    const words = isBossRush ? bossRush.receipt : closingTime.receipt;
    shiftHeading.hidden = !shiftComplete;
    shiftHeading.textContent = isBossRush ? bossRush.receipt.heading : closingTime.receipt.shiftComplete;
    cashier.textContent = shiftComplete ? words.cashier : 'Cashier: YOU (deceased)';
    receiptStamp.textContent = shiftComplete && !r.clockedOut ? words.stampComplete : 'Clocked out';
    receiptThanks.innerHTML = shiftComplete ? words.thanks : deathThanks;
    query<HTMLElement>(receiptWearing, '.receipt-wearing-head').textContent = shiftComplete ? words.woreOnShift : outfitCfg.diedWearing;
    for (const section of deathSections) section.hidden = shiftComplete;
    receiptArt.innerHTML = isBossRush ? bossRushReceiptArtHtml() : receiptArtHtml();
    receiptArt.hidden = !shiftComplete;
    receiptReturn.innerHTML = isBossRush ? bossRushSlipHtml() : returnSlipHtml();
    receiptReturn.hidden = !shiftComplete;
    overtimeCoupon.innerHTML = overtimeCouponHtml(closingTime.overtime, isBossRush ? [bossRush.receipt.overtimeLine] : []);
    overtimeCoupon.hidden = !(shiftComplete && !r.clockedOut);
    results.classList.toggle('won', shiftComplete);
    const bossRushWinChoice = isBossRush && shiftComplete && !r.clockedOut;
    results.classList.toggle('boss-rush-win', bossRushWinChoice);
    for (const button of resultButtons) {
      const action = button.dataset.action;
      if (bossRushWinChoice) {
        // Boss Rush victory: explicit immediate choices (Stay for overtime, Play again, Details, Quit to menu) — no extra Clock out gate.
        button.hidden = action === 'clockOut';
        button.classList.toggle('primary', action === 'overtime');
        if (action === 'mainMenu') button.textContent = bossRush.receipt.quitLabel;
      } else {
        const choice = action === 'clockOut' || action === 'overtime';
        button.hidden = choice !== (shiftComplete && !r.clockedOut);
        button.classList.toggle('primary', action === 'clockOut' || action === 'playAgain');
        if (action === 'mainMenu') button.textContent = 'Main menu';
      }
    }
    const nowDate = new Date();
    receiptDate.textContent = `${nowDate.toLocaleDateString('en-US')} ${pad2(nowDate.getHours())}:${pad2(nowDate.getMinutes())}`;
    const lines = receiptLinesFor(r);
    const secondary = new Set(['  Box cutter', 'Bosses defeated', 'Second Chance']);
    receiptLines.innerHTML = lines
      .map(([label, value]) => `<div class="receipt-line${secondary.has(label) ? ' receipt-extra' : ''}"><span>${label.replace(/^ {2}/, '&nbsp;&nbsp;')}</span><i></i><span>${value}</span></div>`)
      .join('');
    receiptWearing.hidden = !r.wearing; // (older summaries have none)
    wearingRail.set(Object.entries(r.wearing ?? {}).map(([slot, id]) => ({ slot, id })));
    receiptTotal.textContent = (r.pointsEarned ?? 0).toLocaleString('en-US');
    const review = evaluatePerformance(r);
    evalTitle.textContent = review.title;
    evalRating.textContent = review.rating;
    evalComment.textContent = review.comment;
    const source = r.killedBy;
    const incident = getDeathReport(source ? { ...source, boss: source.boss ?? undefined } : null);
    incidentCause.textContent = incident.cause;
    incidentTip.textContent = incident.tip;
    if (!careerResult) {
      receiptCareer.textContent = '';
      receiptCareer.classList.remove('show');
    } else {
      receiptCareer.classList.add('show');
      if (!careerResult.saved) {
        receiptCareer.textContent = 'DEBUG RUN · RECORDS NOT SAVED';
      } else if (careerResult.newRecords.length) {
        receiptCareer.textContent = `NEW RECORD · ${careerResult.newRecords.join(' · ').toUpperCase()}`;
      } else {
        const totals = careerResult.snapshot.totals;
        receiptCareer.textContent = `CAREER SHIFT #${totals.runs} · ${totals.kills.toLocaleString('en-US')} TOTAL KILLS`;
      }
    }
    // A barcode: bars of random widths (different every receipt).
    let bars = '';
    for (let i = 0; i < 46; i++) bars += `<span style="width:${1 + Math.floor(Math.random() * 3)}px;margin-right:${1 + Math.floor(Math.random() * 2)}px"></span>`;
    barcode.innerHTML = bars;
  }

  function fillStats(data: ScreenShowData = {}): void {
    const totals = data.totals ?? {};
    const bests = data.bests ?? {};
    const recent = data.recentRuns ?? [];
    const empty = !((totals.runs ?? 0) > 0);
    for (const button of recordTabs) button.hidden = empty;
    query<HTMLButtonElement>(stats, '[data-action="clearStats"]').hidden = empty;
    selectRecord(0);
    statsEmpty.classList.toggle('hidden', !empty);
    statsContent.classList.toggle('hidden', empty);
    if (empty) return;
    const [rating, memo] = (totals.wins ?? 0) > 0 || (bests.round ?? 0) >= 15
      ? ['Exceptional', 'Your productivity has made several positions redundant.']
      : (bests.round ?? 0) >= 5 || (totals.kills ?? 0) >= 100
        ? ['Satisfactory', 'Management has elected to retain your services.']
        : ['In training', 'Please make a greater effort to remain alive.'];
    query<HTMLElement>(query<HTMLElement>(stats, '.evaluation'), 'b').textContent = rating;
    query<HTMLElement>(query<HTMLElement>(stats, '.evaluation'), 'span').textContent = memo;
    statsTotals.innerHTML = statCards([
      ['Shifts worked', (totals.runs ?? 0).toLocaleString('en-US')],
      ['Zombies cleared', (totals.kills ?? 0).toLocaleString('en-US')],
      ['Time employed', clock(totals.timeAlive ?? 0)],
      [closingTime.stats.wins, (totals.wins ?? 0).toLocaleString('en-US')],
      ['Headshots', (totals.headshotKills ?? 0).toLocaleString('en-US')],
      ['Box cutter', (totals.meleeKills ?? 0).toLocaleString('en-US')],
      ['Lifetime accuracy', percent(totals.accuracy)],
      ['Points earned', (totals.pointsEarned ?? 0).toLocaleString('en-US')],
      ['Points spent', (totals.pointsSpent ?? 0).toLocaleString('en-US')],
    ]);
    statsBests.innerHTML = statCards([
      ['Highest round', bests.round ?? 0],
      ['Longest shift', clock(bests.timeAlive ?? 0)],
      ['Most kills', bests.kills ?? 0],
      ['Most headshots', bests.headshotKills ?? 0],
      ['Most points', (bests.pointsEarned ?? 0).toLocaleString('en-US')],
      ['Best accuracy', bests.accuracy === null || bests.accuracy === undefined ? '—' : percent(bests.accuracy)],
      [closingTime.stats.fastestWin, bests.fastestWin == null ? closingTime.stats.noWin : clock(bests.fastestWin)],
    ]);
    // Extra modes: Boss Rush records alongside each Arena Survival best (none of these touch the whole mall's bests),
    // and each mode's badge beside its round in the recent list.
    const br = data.bossRush ?? {};
    statsArenas.innerHTML = statCards([
      [`${bossRush.stats.title} · ${bossRush.stats.fastestClear}`, br.fastestClear != null ? clock(br.fastestClear) : bossRush.stats.noClear],
      [bossRush.stats.clears, (br.clears ?? 0).toLocaleString('en-US')],
      [bossRush.stats.bestRound, (br.bestRound ?? 0) > 0 ? (br.bestRound ?? 0) : '—'],
      ...arenas.list.map(({ id, name }): readonly [string, string | number] => {
        const best = data.arenas?.[id]?.best ?? 0;
        return [name, best > 0 ? arenas.menu.best(best) : arenas.menu.noBest];
      }),
    ]);
    const modeMark = (run: Partial<CareerRecentRun>): string => (run.mode === 'bossRush'
      ? ` <span class="stats-arena">${bossRush.name}</span>`
      : arenaById(run.arena) ? ` <span class="stats-arena">${arenaById(run.arena)?.name ?? ''}</span>` : '');
    statsRecent.innerHTML = recent.map((run) => {
      const date = run.endedAt ? new Date(run.endedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unknown';
      // A won shift carries a mark beside its round (and the row a class, for the style).
      const wonInfo = run.mode === 'bossRush' ? bossRush.stats : closingTime.stats;
      const won = run.won ? ` <span class="stats-won" title="${wonInfo.wonTitle}">${wonInfo.wonMark}</span>` : '';
      return `<tr class="stats-run${run.won ? ' won' : ''}"><td>${date}</td><td><b>${run.round ?? 0}</b>${won}${modeMark(run)}</td><td>${clock(run.timeAlive ?? 0)}</td><td>${run.kills ?? 0}</td><td>${percent(run.accuracy)}</td></tr>`;
    }).join('');
  }

  const api: ScreensController = {
    get current() {
      return current;
    },

    // Should the title flyover be drawn behind? (the title itself, or submenus / books opened from it)
    get showsFlyover() {
      return current === 'title' || current === 'runMode' || current === 'arenaMode' || current === 'employeeFile' || current === 'stats' || current === 'locker' || current === 'guide' || current === 'challenges'
        || (current === 'help' && (helpReturn === 'title' || helpReturn === 'employeeFile'));
    },

    on(action, fn) {
      handlers[action] = (event) => fn(event as ScreensEventMap[typeof action]);
    },

    show(name, data) {
      if (name === 'title') {
        recruiting.textContent = lastReview ?? hiringLine();
        lastReview = null;
      }
      if (name === 'pause' || name === 'results') handlers.cue?.(name === 'pause' ? 'menuPunch' : 'menuPrint');
      const leaving = current && name !== current && bookOf(current) ? current : null;
      const leavingBook = leaving ? bookOf(leaving) : null;
      if (leavingBook) leavingBook.close();
      for (const [key, node] of Object.entries(screens)) if (node) node.classList.toggle('hidden', key !== name);
      for (const [button, timer] of armed) {
        clearTimeout(timer);
        button.textContent = button.dataset.label ?? '';
        button.classList.remove('armed');
      }
      armed.clear();
      cursor.hide();
      current = name ?? null;
      startRequested = false;
      if (name === 'pause') fillPause(data);
      if (name === 'results') {
        fillResults(data ?? {});
        results.scrollTop = 0;
        receiptGuardUntil = now() + menuFeel.receiptGuardSeconds * 1000;
      }
      if (name === 'help') helpReturn = data?.from ?? 'title';
      if (name === 'stats') { stats.scrollTop = 0; fillStats(data); }
      cursor.set(0, { show: false });
      if (name === 'runMode' || name === 'arenaMode') {
        const buttons = buttonsOf(name);
        const focus = Math.max(0, name === 'arenaMode'
          ? buttons.findIndex((b) => b.dataset.arena === preferredArena)
          : buttons.findIndex((b) => (preferredArena ? b.dataset.action === 'extraModes' : b.dataset.action === preferredMode)));
        cursor.set(focus, { show: false });
        buttons[focus].focus({ preventScroll: true });
      }
      if (name === 'help') helpGrid.scrollTop = 0;
      if (name === 'employeeFile') {
        const buttons = buttonsOf('employeeFile');
        const focus = leaving ? Math.max(0, buttons.findIndex((b) => b.dataset.action === leaving)) : 0;
        cursor.set(focus, { show: false });
        buttons[focus]?.focus({ preventScroll: true });
      }
      if (name === 'results') buttonsOf(name)[0]?.focus?.({ preventScroll: true });
      const openingBook = name ? bookOf(name) : null;
      if (openingBook) openingBook.open();
      if (leaving && name === 'title') {
        const back = maybeQuery<HTMLButtonElement>(title, `[data-action="${leaving}"]`) ?? maybeQuery<HTMLButtonElement>(title, '[data-action="employeeFile"]');
        if (back) {
          back.focus();
          cursor.set(Math.max(0, buttonsOf('title').indexOf(back)), { show: false }); // (the pad cursor comes back to it too)
        }
      }
    },

    // A mode was confirmed on the chooser and play has not started yet (ui/runStart.js lets that pointer lock through).
    get startRequested() {
      return startRequested;
    },

    // The mode the chooser focuses: the one chosen last time (unknown ids are ignored).
    setRunMode(mode) {
      if (typeof mode === 'string' && chooserModeIds.includes(mode)) preferredMode = mode;
      markPreferredMode();
    },

    // The arena chosen last (an id from config/arenas.ts), or null when the last run was Directed / Classic / Boss Rush: the chooser then
    // focuses Extra Modes, and the arena list this arena. Unknown ids count as none.
    setArenaChoice(id) {
      preferredArena = typeof id === 'string' && arenaById(id) ? id : null;
      markPreferredMode();
    },
    get arenaPreview() {
      if (current === 'runMode') {
        const anyHovered = document.body.classList.contains('menu-keys') ? null : runMode.querySelector<HTMLElement>('[data-action]:hover');
        if (anyHovered) return anyHovered.dataset.action === bossRush.id ? bossRush.id : null;
        const btn = runMode.querySelector<HTMLElement>('[data-action="bossRush"]');
        const focused = (btn && document.activeElement === btn) ? btn : runMode.querySelector<HTMLElement>('[data-action="bossRush"]:focus');
        return focused ? bossRush.id : null;
      }
      if (current !== 'arenaMode') return null;
      const hovered = document.body.classList.contains('menu-keys') ? null : arenaMode.querySelector<HTMLElement>('[data-arena]:hover');
      const button = hovered ?? arenaMode.querySelector<HTMLElement>('[data-arena]:focus');
      return button?.dataset.arena ?? preferredArena ?? arenas.list[0].id;
    },
    get arenaChoice() {
      return preferredArena;
    },

    // Boss Rush record shown under the Boss Rush button on the chooser.
    setBossRushBest(record = null) {
      const fastestClear = record?.fastestClear;
      bossRushBestNode.hidden = fastestClear == null;
      bossRushBestNode.textContent = fastestClear == null ? '' : bossRush.menu.fastestClear(clock(fastestClear));
    },

    setFade(opacity) {
      for (const fade of fades) fade.style.opacity = String(opacity);
    },

    // Save & Quit's slot on the title (game/saveGame.ts peek()): { round } shows "Continue · Round N" and makes Play ask
    // twice (it discards the save); null hides it.
    /** A line under the title's menu (the save slot's notice: game/saveGame.ts takeNotice); null hides it. */
    setTitleNote(text) {
      titleNote.hidden = !text;
      titleNote.textContent = text ?? '';
    },

    setContinue(saved) {
      continueButton.hidden = !saved;
      const label = saved?.mode === 'bossRush' ? bossRush.name : arenaById(saved?.arena)?.name; // (a saved Boss Rush or arena run names its mode)
      continueButton.textContent = saved ? `Continue · Round ${saved.round}${label ? ` · ${label}` : ''}` : 'Continue';
      playButton.classList.toggle('primary', !saved);
      if (saved) playButton.dataset.confirm = 'New shift? Your save is discarded';
      else delete playButton.dataset.confirm;
    },

    setCareerResult(result) {
      careerResult = result;
    },

    // The controller, once per tick while a screen is up (main.js). Reads the ui* ACTIONS through core/menuNav.js.
    padNav(input) {
      if (!current) return;
      const currentBook = bookOf(current);
      if (currentBook) return currentBook.padNav(input);
      const nav = menuNav.read(input, TICK);
      // A controller in use: the cursor shows straight away (where it is; the receipt isn't scrolled to the buttons).
      if (input.device === 'gamepad' && !cursor.shown) cursor.set(cursor.index, { show: true, scroll: false });
      if (current === 'stats' && nav.tab && !recordTabs[0].hidden) {
        const active = recordTabs.findIndex((button) => button.getAttribute('aria-pressed') === 'true');
        const next = (active + nav.tab + recordTabs.length) % recordTabs.length;
        handlers.cue?.('pageTurn');
        selectRecord(next);
        cursor.set(next, { show: true });
      }
      if (nav.x || nav.y) {
        const focused = buttonsOf(current).findIndex((button) => button === document.activeElement);
        if (focused >= 0 && focused !== cursor.index) cursor.set(focused, { show: false });
        cursor.move(nav.x, nav.y);
      }
      const page = current === 'stats' ? statsContent : current === 'help' ? helpGrid : screenNode(current);
      scrollPage(page, nav.scroll);
      const shortcuts = current === 'title' || current === 'pause';
      if (nav.back) {
        if (current === 'runMode') return backFromMode();
        if (current === 'arenaMode') return backFromArena();
        if (current === 'employeeFile') return backFromFile();
        if (current === 'help') return api.show(helpReturn);
        if (current === 'stats') return emit('statsBack', true);
        if (current === 'pause') return emit('resume', true);
      }
      if (nav.start) {
        if (current === 'pause') return emit('resume', true);
        if (current === 'title') return continueButton.hidden ? api.show('runMode') : emit('continue', true);
      }
      if (shortcuts && nav.option) return emit('settings', true);
      if (shortcuts && nav.option2) return emit('controls', true);
      if (nav.confirm && cursor.current) {
        cursor.show();
        const keyboard = input.device === 'keyboard';
        press(cursor.current, !keyboard, keyboard);
      }
    },
  };
  return api;
}
