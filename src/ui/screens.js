// =============================================================================
// SCREENS: the menus around a run (plain DOM over the canvas).
//   'title'    the main menu: logo + Play / Statistics / Settings / Controls over a live 3D flyover of the mall
//              (main.js renders it with ui/titleCamera.js while this screen is up)
//   'runMode' Directed / Classic choice over the title flyover (config/closingTime.ts modes). The remembered mode is focused
//              (setRunMode). A mode button emits 'startRun' and the chooser STAYS UP until play really starts: `startRequested`
//              is true from that press until the next show() (ui/runStart.js). Its third choice, Extra Modes, opens:
//   'arenaMode' the arenas (config/arenas.js): one button each with its line and best round (setArenaBests); an arena button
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
// padNav(input): the shared controller model (core/menuNav.js + ui/menuFocus.js): D-pad / left stick moves to the nearest
// button that way (skipping hidden and greyed ones), A presses, B backs (Resume on the pause screen), the right stick or a
// held trigger scrolls the screen (the receipt), Start = Resume on the pause screen and Play (or Continue, with a save) on
// the title, Y = Settings and X = Controls on the title and pause screens. With a controller in use the cursor shows at once.
// The hint lines are data-hint (ui/glyphs.js): the buttons of the device used last.
// setFade(0..1): a black fade over the title flyover (between camera shots).
// =============================================================================

import { economy } from '../config/economy.ts';
import { gunSkin, locker as lockerCfg } from '../config/skins.js';
import { challengeBoard as boardCfg } from '../config/challengeBoard.js';
import { guide as guideCfg } from '../config/guide.js';
import { closingTime } from '../config/closingTime.ts';
import { arenas, arenaById } from '../config/arenas.js';
import { bossRush } from '../config/bossRush.ts';
import { receiptArtHtml, returnSlipHtml, bossRushReceiptArtHtml, bossRushSlipHtml, overtimeCouponHtml } from './receiptArt.js';
import { createOutfitRail } from './outfitRail.js';
import { outfitRail as outfitCfg } from '../config/wardrobe.js';
import { menuFeel } from '../config/settings.js';
import { survivorLine } from '../config/workshop.js';
import { getDeathReport } from '../config/deathReports.js';
import { createFocusList, menuNav, scrollPage, TICK } from './menuFocus.js';
import { hintHtml, glyphHtml } from './glyphs.js';
import { sunny, courtesyLine, returnLine, hiringLine, modeSigns } from './sunny.js';

export { getDeathReport };

const hintLine = (id) => `<p class="pad-hint" data-hint="${id}">${hintHtml(id)}</p>`;

function el(tag, className, html) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

const pad2 = (n) => String(n).padStart(2, '0');
const clock = (seconds) => `${Math.floor(seconds / 60)}:${pad2(Math.floor(seconds % 60))}`;

/** The lines above the receipt's total: [label, value]. "Survived by" only appears if you named a gun at Build-A-Blaster. */
export function receiptLinesFor(r) {
  const lines = [
    ['Shift length', clock(r.timeAlive)],
    ['Rounds survived', r.round],
    ['Zombies cleared', r.kills],
    ['  Headshots', r.headshotKills],
    ['  Box cutter', r.meleeKills],
    ['Bosses defeated', r.bossesDefeated ?? 0],
    ['Accuracy', `${Math.round(r.accuracy * 100)}%`],
  ];
  if (r.mode === 'bossRush') lines.unshift([bossRush.receipt.label, bossRush.receipt.value]);
  else if (arenaById(r.arena)) lines.unshift([arenas.receiptLabel, arenaById(r.arena).name]); // (arena survival: first, it names the arena)
  if (r.closingDone != null) lines.push([closingTime.title, closingTime.receiptProgress(r.closingDone, Object.keys(closingTime.lines).length)]);
  if (r.won && !r.shiftComplete) {
    lines.push([closingTime.receipt.clockedOut, `Round ${r.winRound} · ${clock(r.winTime)}`]);
    lines.push([closingTime.receipt.overtimeRounds, r.overtimeRounds ?? 0]);
  }
  if (r.survivedBy?.length) lines.push(['Survived by', r.survivedBy.map(survivorLine).join(' and ')]);
  if (r.skinsUnlocked?.length) lines.push([lockerCfg.receiptLabel, lockerCfg.receiptNames(r.skinsUnlocked.map(({ gunId, skinId }) => gunSkin(gunId, skinId)?.name).filter(Boolean))]);
  if (r.secondChanceUsed) lines.push(['Second Chance', 'Used']);
  return lines;
}

export function evaluatePerformance(r = {}) {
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

export function createScreens({ locker = null, guide = null, challenges = null, now = () => performance.now() } = {}) {
  const books = { locker, guide, challenges }; // screens that own their DOM, preview and pad navigation (ui/locker.js, ui/guide.js, ui/challengeBoard.js)
  const handlers = {};
  const emit = (action, pad = false) => handlers[action]?.({ pad });

  // --- Title -----------------------------------------------------------------------
  const title = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <div class="directory-brand" aria-hidden="true">
        <svg class="directory-sun" viewBox="0 0 120 80"><defs><clipPath id="sun-disc"><circle cx="60" cy="39" r="35" /></clipPath></defs><g clip-path="url(#sun-disc)" fill="currentColor"><path d="M20 0h80v40H20zM20 45h80v6H20zM20 56h80v5H20zM20 66h80v4H20zM20 75h80v3H20z" /></g></svg>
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
  const recruiting = title.querySelector('.hiring').querySelector('span');
  let lastReview = null;
  // EMPLOYEE FILE: groups the reference & meta-progression screens off the title so the directory stays uncluttered.
  const employeeFile = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <h1>Employee file</h1>
      <p class="fine-print">This will go on your permanent record.</p>
      <div class="menu-list">
        <button class="menu-btn" data-action="help" type="button">How to play</button>
        <button class="menu-btn" data-action="stats" type="button">Statistics</button>
        ${challenges ? `<button class="menu-btn" data-action="challenges" type="button">${boardCfg.menu}</button>` : ''}
        <button class="menu-btn" data-action="guide" type="button">${guideCfg.menu}</button>
        <button class="menu-btn" data-action="fileBack" type="button">Back</button>
      </div>
      ${hintLine('runMode')}
    </div>
  `);
  const modeCfg = closingTime.modes;
  const modeIds = modeCfg.list.map(({ id }) => id);
  const chooserModeIds = [...modeIds, bossRush.id];
  const arenaCfg = arenas.menu;
  let preferredMode = modeCfg.default; // focused on the chooser and drawn as its primary button (setRunMode: the remembered choice)
  let preferredArena = null; // the arena chosen last (setArenaChoice): Extra Modes is focused instead, and this arena inside it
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
        <p id="${bossRush.id}-description">${bossRush.menu.description} <small hidden class="arena-best boss-rush-best" data-boss-rush-best="1">${bossRush.menu.noBest}</small></p>
        <button class="menu-btn" data-action="extraModes" aria-describedby="extraModes-description" type="button">${arenaCfg.label}</button>
        <p id="extraModes-description">${arenaCfg.description}</p>
        <button class="menu-btn" data-action="modeBack" type="button">${modeCfg.back}</button>
      </div>
      ${hintLine('runMode')}
    </div>
    ${modeSigns()}
  `);
  // EXTRA MODES (config/arenas.js): arena survival, one button per arena with its line and the best round filed in it.
  const arenaMode = el('div', 'screen title-screen launch hidden', `
    <div class="title-fade"></div>
    <div class="title-shade"></div>
    <div class="title-panel">
      <h1>${arenaCfg.title}</h1>
      <p class="fine-print">Please use the nearest available exit. Good luck.</p>
      <div class="menu-list">${arenas.list.map(({ id, name, description }) => `
        <button class="menu-btn" data-action="arena" data-arena="${id}" aria-describedby="arena-${id}-description" type="button">${name}</button>
        <p id="arena-${id}-description">${description} <small hidden class="arena-best" data-arena-best="${id}">${arenaCfg.noBest}</small></p>`).join('')}
        <button class="menu-btn" data-action="arenaBack" type="button">${arenaCfg.back}</button>
      </div>
      ${hintLine('runMode')}
    </div>
  `);
  const arenaButtons = [...arenaMode.querySelectorAll('[data-action="arena"]')];
  const bossRushBestNode = runMode.querySelector('.boss-rush-best');
  function markPreferredMode() {
    for (const id of chooserModeIds) runMode.querySelector(`[data-action="${id}"]`).classList.toggle('primary', !preferredArena && id === preferredMode);
    runMode.querySelector('[data-action="extraModes"]').classList.toggle('primary', !!preferredArena);
    for (const button of arenaButtons) button.classList.toggle('primary', button.dataset.arena === preferredArena);
  }
  markPreferredMode();
  const fades = [title, runMode, arenaMode, employeeFile].map((screen) => screen.querySelector('.title-fade'));
  function backFromMode() {
    api.show('title');
    buttonsOf('title')[0].focus({ preventScroll: true });
  }
  function backFromFile() {
    api.show('title');
    const buttons = buttonsOf('title');
    const index = Math.max(0, buttons.findIndex((b) => b.dataset.action === 'employeeFile'));
    cursor.set(index, { show: cursor.shown });
    buttons[index].focus({ preventScroll: true });
  }
  // Back from the arena list: the run-mode screen, its cursor on Extra Modes.
  function backFromArena() {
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
  const loadout = pause.querySelector('[data-action="loadout"]');
  const shiftInfo = pause.querySelector('.shift-info');
  const pauseNotices = pause.querySelector('[data-action="notices"]');
  function expandLoadout(open) {
    loadout.setAttribute('aria-expanded', String(open));
    shiftInfo.hidden = pauseNotices.hidden = !open;
    if (!open) {
      pauseNotices.classList.remove('focused');
      for (const node of shiftInfo.querySelectorAll('.focused')) node.classList.remove('focused');
    }
  }
  const pauseKicker = pause.querySelector('.pause-kicker');
  const pauseTitle = pause.querySelector('.pause-title');
  const pauseStats = pause.querySelector('.pause-stats');
  const pauseOutfit = pause.querySelector('.pause-outfit');
  const pauseClosing = pause.querySelector('.pause-closing');
  const closingList = pause.querySelector('.closing-list');
  const pauseRail = createOutfitRail({ variant: 'pause' });
  pauseOutfit.append(pauseRail.el);
  const resumeButton = pause.querySelector('[data-action="resume"]');
  const saveQuitButton = pause.querySelector('[data-action="saveQuit"]');
  const saveNote = pause.querySelector('.save-note');
  const continueButton = title.querySelector('[data-action="continue"]');
  continueButton.hidden = true; // (until setContinue finds a save)
  const playButton = title.querySelector('[data-action="play"]');
  const titleNote = title.querySelector('.title-note');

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
  const shiftHeading = results.querySelector('.receipt-shift-heading');
  const cashier = results.querySelector('.receipt-cashier');
  const receiptStamp = results.querySelector('.receipt-stamp');
  const receiptThanks = results.querySelector('.receipt-thanks');
  const receiptArt = results.querySelector('.receipt-art');
  const receiptReturn = results.querySelector('.receipt-return'); // (ui/receiptArt.js: only on a win)
  const overtimeCoupon = results.querySelector('.receipt-coupon');
  const deathSections = results.querySelectorAll('.receipt-review, .receipt-incident, .receipt-death-rule');
  const resultButtons = [...results.querySelectorAll('[data-action]')];
  const receiptDate = results.querySelector('.receipt-date');
  const receiptLines = results.querySelector('.receipt-lines');
  const receiptWearing = results.querySelector('.receipt-wearing');
  const wearingRail = createOutfitRail({ variant: 'receipt' });
  receiptWearing.append(wearingRail.el);
  receiptWearing.querySelector('.receipt-wearing-head').textContent = outfitCfg.diedWearing;
  const receiptTotal = results.querySelector('.receipt-total-value');
  const barcode = results.querySelector('.receipt-barcode');
  const evalTitle = results.querySelector('.receipt-eval-title');
  const evalRating = results.querySelector('.receipt-eval-rating');
  const evalComment = results.querySelector('.receipt-eval-comment');
  const incidentCause = results.querySelector('.receipt-incident-cause');
  const incidentTip = results.querySelector('.receipt-incident-tip');
  const receiptCareer = results.querySelector('.receipt-career');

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

  // --- Statistics ------------------------------------------------------------------
  const stats = el('div', 'screen stats-screen hidden', `
    <div class="card stats-card">
      <div class="letterhead">Sunset Galleria · Personnel</div>
      <h1 class="stats-title">Employee record</h1>
      ${sunny('file')}
      <div class="stats-empty">Finish a shift to see your record.</div>
      <div class="record-tabs">
        ${['Career', 'Bests', 'Modes', 'Recent'].map((text, i) =>
          `<button class="menu-btn" type="button" data-action="recordTab" data-record="${i}">${text}</button>`).join('')}
      </div>
      <div class="stats-content">
        <section class="record-page">
          <div class="stats-grid stats-totals"></div>
          <div class="evaluation"><b></b><span></span></div>
        </section>
        <section class="record-page">
          <div class="stats-grid stats-bests"></div>
        </section>
        <section class="record-page">
          <div class="stats-grid stats-arenas"></div>
        </section>
        <section class="record-page">
          <div class="ledger-scroll"><table class="shift-ledger"><thead><tr><th scope="col">Filed</th><th scope="col">Round</th><th scope="col">Shift length</th><th scope="col">Cleared</th><th scope="col">Accuracy</th></tr></thead><tbody class="stats-recent"></tbody></table></div>
        </section>
      </div>
      <div class="menu-list menu-row">
        <button class="menu-btn danger" data-action="clearStats" data-confirm="Clear records? Press again" type="button">Clear records</button>
        <button class="menu-btn primary" data-action="statsBack" type="button">Back</button>
      </div>
      ${hintLine('stats')}
    </div>
  `);
  const recordTabs = [...stats.querySelectorAll('[data-record]')];
  const recordPages = [...stats.querySelectorAll('.record-page')];
  function selectRecord(index) {
    recordTabs.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(i === Number(index)));
      recordPages[i].hidden = i !== Number(index);
    });
  }
  const statsEmpty = stats.querySelector('.stats-empty');
  const statsContent = stats.querySelector('.stats-content');
  const statsTotals = stats.querySelector('.stats-totals');
  const statsBests = stats.querySelector('.stats-bests');
  const statsRecent = stats.querySelector('.stats-recent');
  const statsArenas = stats.querySelector('.stats-arenas');

  const screens = { title, runMode, arenaMode, employeeFile, pause, results, help, stats, ...(locker ? { locker: locker.element } : {}), ...(guide ? { guide: guide.element } : {}),
    ...(challenges ? { challenges: challenges.element } : {}) };
  for (const node of Object.values(screens)) document.body.append(node);
  let current = null;
  let helpReturn = 'title'; // where Back on the help page goes

  // Buttons: click (or A) runs the action. A "confirm" button needs a second press within a few seconds.
  const armed = new Map(); // button -> timeout id
  let receiptGuardUntil = 0; // (config/settings.js menuFeel.receiptGuardSeconds)
  // `keyed`: a key pressed the focused button (the browser's click with no mouse behind it).
  function press(button, pad, keyed = false) {
    if (button.disabled || button.hidden) return;
    if (current === 'results' && (pad || keyed) && now() < receiptGuardUntil) return; // (a stray press from the fight)
    const confirmText = button.dataset.confirm;
    if (confirmText && !armed.has(button)) {
      const label = button.textContent;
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
      clearTimeout(armed.get(button));
      armed.delete(button);
      button.textContent = button.dataset.label;
      button.classList.remove('armed');
    }
    const action = button.dataset.action;
    if (['resume', 'directed', 'classic', bossRush.id, 'arena', 'continue', 'playAgain'].includes(action)) handlers.cue?.('menuPunch');
    else if (['help', 'stats', 'recordTab', 'challenges', 'guide', 'settings'].includes(action)) handlers.cue?.('pageTurn');
    else handlers.cue?.(/back$|^mainMenu$/i.test(action) ? 'menuBack' : 'menuScan');
    if (action === 'loadout') return expandLoadout(shiftInfo.hidden);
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
      return handlers.startRun?.({ mode: action, arena: null, pad });
    }
    if (action === 'arena') {
      startRequested = true; // (as above: the arena list stays up until play starts)
      return handlers.startRun?.({ mode: null, arena: button.dataset.arena, pad });
    }
    if (action === 'help') return api.show('help', { from: current });
    if (action === 'back') return api.show(helpReturn);
    emit(action, pad);
  }
  for (const node of Object.values(screens)) {
    node.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', (event) => {
      event.stopPropagation();
      press(button, false, event.detail === 0);
    }));
  }

  const buttonsOf = (name) => [...screens[name].querySelectorAll('[data-action]')].filter((b) => !b.hidden && !b.disabled);
  // The controller cursor (ui/menuFocus.js) over the current screen's buttons (the books keep their own).
  const cursor = createFocusList({ items: () => (current && !books[current] ? buttonsOf(current) : []) });

  const percent = (value) => `${Math.round((value ?? 0) * 100)}%`;
  const statCards = (items) => items.map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join('');

  function fillPause({ fresh = false, round = 0, points = 0, time = 0, kills = 0, outfit = [], canSave = null, closing = [], arena = null } = {}) {
    pauseClosing.hidden = closing === null;
    closingList.innerHTML = closing === null ? '' : Object.values(closingTime.lines).map(({ duty, key }, index) => {
      const { done, count, needed } = closing[index] ?? {};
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
    pause.querySelector('.break-note').textContent = fresh ? 'Please clock in before screaming.' :
      kills >= 100 ? 'Please wash your hands before returning to work.' :
      round === 1 ? 'Already?' : 'Break time is not billable.';
    resumeButton.textContent = fresh ? 'Start shift' : 'Resume';
    pauseStats.innerHTML = fresh ? '' : [
      ['Round', round], ['Points', points.toLocaleString('en-US')], ['Time', clock(time)], ['Kills', kills],
    ].map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join('');
  }

  function fillResults(r) {
    results.classList.remove('expanded');
    const details = results.querySelector('[data-action="details"]');
    details.textContent = 'Details';
    details.setAttribute('aria-expanded', 'false');
    const shiftComplete = Boolean(r.shiftComplete);
    lastReview = returnLine(r);
    const [charge, amount] = courtesyLine(r);
    results.querySelector('.courtesy-name').textContent = charge;
    results.querySelector('.courtesy-value').textContent = amount;
    const isBossRush = r.mode === 'bossRush';
    const words = isBossRush ? bossRush.receipt : closingTime.receipt;
    shiftHeading.hidden = !shiftComplete;
    shiftHeading.textContent = isBossRush ? bossRush.receipt.heading : closingTime.receipt.shiftComplete;
    cashier.textContent = shiftComplete ? words.cashier : 'Cashier: YOU (deceased)';
    receiptStamp.textContent = shiftComplete && !r.clockedOut ? words.stampComplete : 'Clocked out';
    receiptThanks.innerHTML = shiftComplete ? words.thanks : deathThanks;
    receiptWearing.querySelector('.receipt-wearing-head').textContent = shiftComplete ? words.woreOnShift : outfitCfg.diedWearing;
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
    const now = new Date();
    receiptDate.textContent = `${now.toLocaleDateString('en-US')} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const lines = receiptLinesFor(r);
    const secondary = new Set(['  Box cutter', 'Bosses defeated', 'Second Chance']);
    receiptLines.innerHTML = lines
      .map(([label, value]) => `<div class="receipt-line${secondary.has(label) ? ' receipt-extra' : ''}"><span>${label.replace(/^ {2}/, '&nbsp;&nbsp;')}</span><i></i><span>${value}</span></div>`)
      .join('');
    receiptWearing.hidden = !r.wearing; // (older summaries have none)
    wearingRail.set(Object.entries(r.wearing ?? {}).map(([slot, id]) => ({ slot, id })));
    receiptTotal.textContent = r.pointsEarned.toLocaleString('en-US');
    const review = evaluatePerformance(r);
    evalTitle.textContent = review.title;
    evalRating.textContent = review.rating;
    evalComment.textContent = review.comment;
    const incident = getDeathReport(r.killedBy);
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

  function fillStats(data = {}) {
    const totals = data.totals ?? {};
    const bests = data.bests ?? {};
    const recent = data.recentRuns ?? [];
    const empty = !(totals.runs > 0);
    for (const button of recordTabs) button.hidden = empty;
    stats.querySelector('[data-action="clearStats"]').hidden = empty;
    selectRecord(0);
    statsEmpty.classList.toggle('hidden', !empty);
    statsContent.classList.toggle('hidden', empty);
    if (empty) return;
    const [rating, memo] = totals.wins > 0 || bests.round >= 15
      ? ['Exceptional', 'Your productivity has made several positions redundant.']
      : bests.round >= 5 || totals.kills >= 100
        ? ['Satisfactory', 'Management has elected to retain your services.']
        : ['In training', 'Please make a greater effort to remain alive.'];
    stats.querySelector('.evaluation').querySelector('b').textContent = rating;
    stats.querySelector('.evaluation').querySelector('span').textContent = memo;
    statsTotals.innerHTML = statCards([
      ['Shifts worked', totals.runs.toLocaleString('en-US')],
      [closingTime.stats.wins, (totals.wins ?? 0).toLocaleString('en-US')],
      ['Time employed', clock(totals.timeAlive)],
      ['Zombies cleared', totals.kills.toLocaleString('en-US')],
      ['Headshots', totals.headshotKills.toLocaleString('en-US')],
      ['Box cutter', totals.meleeKills.toLocaleString('en-US')],
      ['Lifetime accuracy', percent(totals.accuracy)],
      ['Points earned', totals.pointsEarned.toLocaleString('en-US')],
      ['Points spent', totals.pointsSpent.toLocaleString('en-US')],
    ]);
    statsBests.innerHTML = statCards([
      ['Highest round', bests.round],
      ['Longest shift', clock(bests.timeAlive)],
      ['Most kills', bests.kills],
      ['Most headshots', bests.headshotKills],
      ['Most points', bests.pointsEarned.toLocaleString('en-US')],
      ['Best accuracy', bests.accuracy === null ? '—' : percent(bests.accuracy)],
      [closingTime.stats.fastestWin, bests.fastestWin == null ? closingTime.stats.noWin : clock(bests.fastestWin)],
    ]);
    // Extra modes: Boss Rush records alongside each Arena Survival best (none of these touch the whole mall's bests),
    // and each mode's badge beside its round in the recent list.
    const br = data.bossRush ?? {};
    statsArenas.innerHTML = statCards([
      [`${bossRush.stats.title} · ${bossRush.stats.fastestClear}`, br.fastestClear != null ? clock(br.fastestClear) : bossRush.stats.noClear],
      [bossRush.stats.clears, (br.clears ?? 0).toLocaleString('en-US')],
      [bossRush.stats.bestRound, br.bestRound > 0 ? br.bestRound : '—'],
      ...arenas.list.map(({ id, name }) => {
        const best = data.arenas?.[id]?.best ?? 0;
        return [name, best > 0 ? arenas.menu.best(best) : arenas.menu.noBest];
      }),
    ]);
    const modeMark = (run) => (run.mode === 'bossRush'
      ? ` <span class="stats-arena">${bossRush.name}</span>`
      : arenaById(run.arena) ? ` <span class="stats-arena">${arenaById(run.arena).name}</span>` : '');
    statsRecent.innerHTML = recent.map((run) => {
      const date = run.endedAt ? new Date(run.endedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unknown';
      // A won shift carries a mark beside its round (and the row a class, for the style).
      const wonInfo = run.mode === 'bossRush' ? bossRush.stats : closingTime.stats;
      const won = run.won ? ` <span class="stats-won" title="${wonInfo.wonTitle}">${wonInfo.wonMark}</span>` : '';
      return `<tr class="stats-run${run.won ? ' won' : ''}"><td>${date}</td><td><b>${run.round}</b>${won}${modeMark(run)}</td><td>${clock(run.timeAlive)}</td><td>${run.kills}</td><td>${percent(run.accuracy)}</td></tr>`;
    }).join('');
  }

  let careerResult = null;

  const api = {
    get current() {
      return current;
    },

    // Should the title flyover be drawn behind? (the title itself, or submenus / books opened from it)
    get showsFlyover() {
      return current === 'title' || current === 'runMode' || current === 'arenaMode' || current === 'employeeFile' || current === 'stats' || current === 'locker' || current === 'guide' || current === 'challenges'
        || (current === 'help' && (helpReturn === 'title' || helpReturn === 'employeeFile'));
    },

    on(action, fn) {
      handlers[action] = fn;
    },

    show(name, data) {
      if (name === 'title') {
        recruiting.textContent = lastReview ?? hiringLine();
        lastReview = null;
      }
      if (name === 'pause' || name === 'results') handlers.cue?.(name === 'pause' ? 'menuPunch' : 'menuPrint');
      const leaving = books[current] && name !== current ? current : null;
      if (leaving) books[leaving].close();
      for (const [key, node] of Object.entries(screens)) node.classList.toggle('hidden', key !== name);
      for (const [button, timer] of armed) {
        clearTimeout(timer);
        button.textContent = button.dataset.label;
        button.classList.remove('armed');
      }
      armed.clear();
      cursor.hide();
      current = name ?? null;
      startRequested = false;
      if (name === 'pause') fillPause(data);
      if (name === 'results') {
        fillResults(data);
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
      if (name === 'employeeFile') {
        const buttons = buttonsOf('employeeFile');
        const focus = leaving ? Math.max(0, buttons.findIndex((b) => b.dataset.action === leaving)) : 0;
        cursor.set(focus, { show: false });
        buttons[focus]?.focus({ preventScroll: true });
      }
      if (name === 'results') buttonsOf(name)[0]?.focus?.({ preventScroll: true });
      if (books[name]) books[name].open();
      if (leaving && name === 'title') {
        const back = title.querySelector(`[data-action="${leaving}"]`) ?? title.querySelector('[data-action="employeeFile"]');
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
      if (chooserModeIds.includes(mode)) preferredMode = mode;
      markPreferredMode();
    },

    // The arena chosen last (an id from config/arenas.js), or null when the last run was Directed / Classic / Boss Rush: the chooser then
    // focuses Extra Modes, and the arena list this arena. Unknown ids count as none.
    setArenaChoice(id) {
      preferredArena = arenaById(id) ? id : null;
      markPreferredMode();
    },
    get arenaPreview() {
      if (current === 'runMode') {
        const anyHovered = document.body.classList.contains('menu-keys') ? null : runMode.querySelector('[data-action]:hover');
        if (anyHovered) return anyHovered.dataset.action === bossRush.id ? bossRush.id : null;
        const btn = runMode.querySelector('[data-action="bossRush"]');
        const focused = (btn && document.activeElement === btn) ? btn : runMode.querySelector('[data-action="bossRush"]:focus');
        return focused ? bossRush.id : null;
      }
      if (current !== 'arenaMode') return null;
      const hovered = document.body.classList.contains('menu-keys') ? null : arenaMode.querySelector('[data-arena]:hover');
      const button = hovered ?? arenaMode.querySelector('[data-arena]:focus');
      return button?.dataset.arena ?? preferredArena ?? arenas.list[0].id;
    },
    get arenaChoice() {
      return preferredArena;
    },

    // Boss Rush record shown under the Boss Rush button on the chooser.
    /** @param {unknown} [record] */
    setBossRushBest(record = null) {
      if (!bossRushBestNode) return;
      if (record?.fastestClear != null) {
        bossRushBestNode.hidden = false;
        const extra = record.bestRound > bossRush.rules.victoryRound ? ` · ${bossRush.menu.bestRound(record.bestRound)}` : '';
        bossRushBestNode.textContent = `${bossRush.menu.fastestClear(clock(record.fastestClear))}${extra}`;
      } else if (record?.bestRound > 0) {
        bossRushBestNode.hidden = false;
        bossRushBestNode.textContent = bossRush.menu.bestRound(record.bestRound);
      } else {
        bossRushBestNode.hidden = true;
        bossRushBestNode.textContent = bossRush.menu.noBest;
      }
    },

    // The best round filed in each arena (game/careerStats.ts snapshot().arenas: { [id]: { best } }, or { [id]: round }): shown
    // under each arena's line.
    setArenaBests(bests = {}) {
      for (const node of arenaMode.querySelectorAll('[data-arena-best]')) {
        const entry = bests[node.dataset.arenaBest];
        const round = typeof entry === 'number' ? entry : entry?.best;
        node.hidden = !(round > 0);
        node.textContent = round > 0 ? arenaCfg.best(round) : arenaCfg.noBest;
      }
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
      if (books[current]) return books[current].padNav(input);
      const nav = menuNav.read(input, TICK);
      // A controller in use: the cursor shows straight away (where it is; the receipt isn't scrolled to the buttons).
      if (input.device === 'gamepad' && !cursor.shown) cursor.set(cursor.index, { show: true, scroll: false });
      if (current === 'stats' && nav.tab && !recordTabs[0].hidden) {
        const active = recordTabs.findIndex(button => button.getAttribute('aria-pressed') === 'true');
        const next = (active + nav.tab + recordTabs.length) % recordTabs.length;
        handlers.cue?.('pageTurn');
        selectRecord(next);
        cursor.set(next, { show: true });
      }
      if (nav.x || nav.y) {
        const focused = buttonsOf(current).indexOf(document.activeElement);
        if (focused >= 0 && focused !== cursor.index) cursor.set(focused, { show: false });
        cursor.move(nav.x, nav.y);
      }
      scrollPage(screens[current], nav.scroll); // (the receipt, a long pause card, the record)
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
