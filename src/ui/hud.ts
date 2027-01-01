// =============================================================================
// HUD
// Plain HTML on top of the canvas: crosshair + hit marker, health and stamina
// bars, ammo counter, points (+ pop-ups), round counter and banner, reload
// prompt, buy prompt (with hold progress). The menus (title, pause, results receipt) are
// ui/screens.js, created here and exposed as hud.screens.
// =============================================================================

import { feel } from '../config/feel.ts';
import { closingTime } from '../config/closingTime.ts';
import { createScreens } from './screens.ts';
import { createIncentiveHud, incentiveIconSvg } from './incentiveHud.ts';
import { powerUps } from '../config/powerUps.ts';
import { createRitualHud } from './ritualHud.ts';
import { createOrderFormView } from './orderForm.ts';
import { createFittingRoomView } from './fittingRoomPicker.ts';
import { createBagMarker } from './bagMarker.ts';
import { createBirthCertificate } from './birthCertificate.ts';
import { gunLabel, buildOf, stuffingById } from '../config/workshop.ts';
import { tierById, tierOf } from '../weapons/upgrades.ts';
import { createAnnouncements } from './announcements.ts';
import { ui } from '../config/ui.ts';
import { gunSkin, skinNotices } from '../config/skins.ts';
import { weapons } from '../config/weapons.ts';
import { upgrades } from '../config/upgrades.ts';
import { iconSvg } from './outfitIcons.ts';
import { wardrobeLook } from '../config/wardrobe.ts';
import { createOutfitRail } from './outfitRail.ts';
import { createBossFlashView } from './bossFlash.ts';
import { createNoticeHistory } from './noticeHistory.ts';
import { boutCardEmblemSvg } from './boutCardArt.ts';
import { createChallengeTracker } from './challengeTracker.ts';
import type { ChallengeTracker } from './challengeTracker.ts';
import type { EventBus, PaAnnouncement } from '../game/events.ts';
import type { NoticeHistory } from './noticeHistory.ts';
import type { BirthCertificateFields } from './birthCertificate.ts';
import type { IncentiveHudStatus } from './incentiveHud.ts';
import type { OrderFormLabels } from './orderForm.ts';
import type { OrderFormView } from '../game/features/workshopOrderForm.ts';
import type { FittingRoomPickerView } from '../game/features/fittingRoomPicker.ts';
import type { WorkshopRitualStatus } from '../game/features/workshopRitual.ts';
import type { ClawStatus } from '../game/features/clawMachine.ts';
import type { BagMarkerStatus } from './bagMarker.ts';
import type { Locker } from './locker.ts';
import type { GuideScreen } from './guide.ts';
import type { ChallengeBoard } from './challengeBoard.ts';
import type { ScreenShowData, ScreensController } from './screens.ts';
import type { UpgradeTier } from '../weapons/upgrades.ts';
import type { MinimapController } from './minimap.ts';
import type { WorkshopBuildConfig } from '../config/workshop.ts';
import type { ClosingTimeChecklistEntry, ClosingTimeMarker } from '../game/closingTime.ts';
import type { EquipmentStatus } from '../game/equipment.ts';
import type { FlashSaleActiveState, FlashSalePendingState } from '../game/flashSales.ts';
import type { InteractionPrompt } from '../game/interactions.ts';
import type { PriceVoucher } from '../game/pricing.ts';
import type { ClockInPrompt } from '../game/clockIn.ts';
import type { PlayerGunHud } from '../weapons/playerGun.ts';

export interface HudWeaponDefinition {
  id: string;
  name?: string;
  fuel?: unknown;
  modList?: readonly { id: string; build?: WorkshopBuildConfig }[];
}

export interface HudWeapon {
  def: HudWeaponDefinition;
  magazine: number;
  reserve: number;
  isReloading?: boolean;
  reloadTimer?: number;
  reloadDuration?: number;
  fuel?: { locked?: boolean } | null;
}

export interface HudSecondary {
  def: HudWeaponDefinition;
  mods?: readonly { id: string; build?: WorkshopBuildConfig }[] | null;
  weapon: { magazine: number; reserve: number };
  index: number;
}

export interface UpgradeRowBuild {
  color: number;
  accent: number | null;
  label: string;
}

export interface UpgradeRowSlot {
  name: string;
  fitted: boolean;
}

export interface UpgradeRowInfo {
  renewals: number;
  build: UpgradeRowBuild | null;
  slots: readonly UpgradeRowSlot[];
}

export interface HudBoutCard {
  kicker?: string;
  title?: string;
  subtitle?: string;
  tagline?: string;
  accent?: string;
  code?: string;
  theme?: string;
  badge?: string;
  stamp?: string;
  overtime?: boolean;
  glitch?: boolean;
  seconds?: number;
}

export interface HudBossType {
  id: string;
  name?: string;
  title?: string;
  barNotice?: string | null;
  barSymbol?: string;
  eldritch?: boolean;
  damageFloor?: number;
  speechlessNotice?: string;
  phaseNotices?: Readonly<Record<number, string>>;
}

export interface HudBoss {
  type: HudBossType;
  maxHealth: number;
  health: number;
  introTimer: number;
  introDuration: number;
  phaseShiftTimer: number;
  enraged?: boolean;
  bossBarState?: { notice: string; tone?: 'guard' | 'warn' | 'exposed' } | null;
  eldritchPhase?: number;
  state?: string | null;
  followers?: number;
}

export interface CreateHudOptions {
  locker?: Locker | null;
  guide?: GuideScreen | null;
  challenges?: ChallengeBoard | null;
  onIncentiveReady?: (() => void) | null;
}

export interface HudScopeLook {
  ring?: string;
  glass?: string;
  reticle?: string;
  stars?: string;
}

export interface HudController extends PlayerGunHud {
  readonly element: HTMLDivElement;
  readonly screens: ScreensController;
  readonly history: NoticeHistory;
  readonly challengeTracker: ChallengeTracker;
  readonly supportsAnnouncementHooks: true;
  minimap?: MinimapController | null;
  setUiScale(value: number): void;
  setTextSize(value: number): void;
  setBosses(list: readonly HudBoss[] | null | undefined): void;
  setBoss(zombie: HudBoss | null): void;
  connectEvents(events: EventBus): void;
  setPowerUps(status: IncentiveHudStatus | null): void;
  setIncentiveMeterEnabled(on: boolean): void;
  setRitual(status: WorkshopRitualStatus | null): void;
  setOrderForm(view: OrderFormView | null, labels: OrderFormLabels): void;
  setFittingRoom(view: FittingRoomPickerView | null, labels: OrderFormLabels): void;
  setBagDrop(status: BagMarkerStatus | null): void;
  setOvertime(active: boolean): void;
  setClosing(lines: readonly ClosingTimeChecklistEntry[] | null, markers: Readonly<Record<string, ClosingTimeMarker | null | undefined>>): void;
  showCertificate(fields: BirthCertificateFields): void;
  setFpsVisible(visible: boolean): void;
  setChallengeTrackerEnabled(on: boolean): void;
  setFps(fps: number): void;
  setDimmed(dimmed: boolean): void;
  setDead(dead: boolean): void;
  setPoints(value: number): void;
  pointsPopup(amount: number, style?: string | null): void;
  setRound(n: number): void;
  showAnnouncement(message: PaAnnouncement, hooks?: { onStart?: () => void } | null): boolean | void;
  showRoundBanner(n: number, label?: string | null): void;
  setRoundFlashing(flashing: boolean): void;
  setOccupancy(count?: number | null, inBreak?: boolean): void;
  setClockIn(prompt: ClockInPrompt | null, button?: string | null): void;
  showResults(r: ScreenShowData): void;
  hideResults(): void;
  setVoucher(voucher: PriceVoucher | null): void;
  setSecondChance(held: boolean): void;
  setHealth(fraction: number, regenWait?: number | null): void;
  setCrosshair(gapPx: number, aimAmount: number): void;
  setCharge(progress: number): void;
  setScope(opacity: number, look?: HudScopeLook | null): void;
  setSpeedLines(opacity: number): void;
  setHurt(strength: number): void;
  showHitMarker(marker?: { headshot?: boolean; killed?: boolean; feedback?: string }): void;
  showDamageDirection(angleDeg: number): void;
  setAmmoTier(tier: UpgradeTier | null | undefined): void;
  setUpgradeRow(info: UpgradeRowInfo | null): void;
  setSecondaryAmmo(secondary?: HudSecondary | null, switchKey?: string | null): void;
  setAmmo(weapon: HudWeapon, reloadLabel?: string | undefined, secondary?: HudSecondary | null, switchKey?: string | null): void;
  setPockets(status: EquipmentStatus | null, keys?: { lethal?: string | undefined; tactical?: string | undefined }): void;
  setArmour(count: number): void;
  setVaultPrompt(show: boolean, button?: string | undefined): void;
  setFlashSale(sale: FlashSaleActiveState | null, pending?: FlashSalePendingState | null): void;
  setObjective(text: string | null): void;
  setClawMachine(status: ClawStatus | null, seconds?: number): void;
  setInteract(info: InteractionPrompt | null, button?: string | undefined): void;
  showBoutCard(card: HudBoutCard | null): void;
  setSprint(fraction: number, exhausted: boolean, active?: boolean): void;
  dispose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | null = null): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function query<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`hud: missing ${selector}`);
  return node;
}

function gunLabelFor(def: HudWeaponDefinition): string {
  return gunLabel({ name: def.name ?? '', modList: def.modList ?? null });
}

const weaponsById: Record<string, { name?: string } | undefined> = weapons;

function clearTimer(timer: ReturnType<typeof setTimeout> | null): void {
  if (timer !== null) clearTimeout(timer);
}

export function createHud({ locker = null, guide = null, challenges = null, onIncentiveReady = null }: CreateHudOptions = {}): HudController {
  const hud = el('div', 'hud');
  const eyewear = el('div', 'wardrobe-eyewear');
  eyewear.setAttribute('aria-hidden', 'true');
  hud.append(eyewear);
  let fringeTimer: ReturnType<typeof setTimeout> | null = null;
  const wardrobeKeys: Record<string, string> = { head: 'wardrobeHead', torso: 'wardrobeTorso', feet: 'wardrobeFeet', accessory: 'wardrobeAccessory' };
  const history = createNoticeHistory();
  const phoneFlash = createBossFlashView();
  hud.append(phoneFlash.element);
  const incentives = createIncentiveHud({ onNearFull: () => onIncentiveReady?.() });
  hud.append(incentives.element);
  const ritualTicket = createRitualHud();
  hud.append(ritualTicket.element);
  const orderFormView = createOrderFormView();
  const fittingRoomView = createFittingRoomView();
  const bagMarker = createBagMarker();
  hud.append(bagMarker.element);
  const certificate = createBirthCertificate();
  hud.append(certificate.element);

  // Red glow around the screen edges when hurt (under everything else in the HUD).
  const hurt = el('div', 'hurt');
  hud.append(hurt);
  let lastHurt = -1;

  // Restart a CSS animation without a synchronous layout reflow (uses Web Animations API when available).
  function restartCssClass(node: HTMLElement, cls: string): void {
    if (node.classList.contains(cls)) {
      if (typeof node.getAnimations === 'function') {
        for (const a of node.getAnimations({ subtree: true })) {
          a.currentTime = 0;
          a.play();
        }
      }
    } else {
      node.classList.add(cls);
    }
  }

  // Poppy Corn's butter on the screen ('mascotPopBlast' with butter): greasy blobs that fade away.
  const butter = el('div', 'butter-splat');
  butter.addEventListener('animationend', () => butter.classList.remove('show'));
  hud.append(butter);
  let butterAlt = false;
  function splatButter(seconds: number): void {
    butterAlt = !butterAlt;
    butter.style.animationDuration = `${seconds}s`;
    butter.classList.toggle('alt', butterAlt);
    butter.classList.add('show');
  }

  // Cartoon speed lines at the screen edges while sprinting.
  const speedLines = el('div', 'speed-lines');
  hud.append(speedLines);
  let lastSpeed = -1;

  // A scoped gun's eyepiece (weapons/scope.js; the Stargazer 3000): the view through a telescope, a circle of faintly tinted glass in a dark
  // ring, with a star-chart reticle (fine cross hairs, mil dots and a constellation). Under the hit marker; its colours come from the gun's
  // scope.look (setScope). Drawn once; only its opacity changes.
  const scopeView = el('div', 'scope-view');
  const constellation: [number, number][] = [[-52, 30], [-40, 44], [-27, 40], [-18, 54], [-30, 62], [-44, 60]];
  scopeView.innerHTML = `<div class="scope-glass"><svg viewBox="-100 -100 200 200" aria-hidden="true">
    <g class="scope-hairs">
      <line x1="-96" y1="0" x2="-40" y2="0" stroke-width="2"/><line x1="40" y1="0" x2="96" y2="0" stroke-width="2"/>
      <line x1="0" y1="40" x2="0" y2="96" stroke-width="2"/><line x1="0" y1="-96" x2="0" y2="-40" stroke-width="2"/>
      <line x1="-40" y1="0" x2="-3" y2="0" stroke-width="0.45"/><line x1="3" y1="0" x2="40" y2="0" stroke-width="0.45"/>
      <line x1="0" y1="3" x2="0" y2="40" stroke-width="0.45"/><line x1="0" y1="-40" x2="0" y2="-3" stroke-width="0.45"/>
    </g>
    <g class="scope-dots">${[-30, -15, 15, 30].map((d) => `<circle cx="${d}" cy="0" r="0.9"/><circle cx="0" cy="${d}" r="0.9"/>`).join('')}<circle cx="0" cy="0" r="0.55"/></g>
    <g class="scope-stars"><polyline fill="none" stroke-width="0.25" points="${constellation.map(([x, y]) => `${x},${y}`).join(' ')}"/>
      ${constellation.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 0.9 : 1.3}"/>`).join('')}
      <circle cx="58" cy="-48" r="0.8"/><circle cx="66" cy="-36" r="0.6"/><circle cx="47" cy="-62" r="0.7"/></g>
  </svg></div>`;
  hud.append(scopeView);
  let lastScope = -1;
  let lastScopeLook: unknown = null;

  // Crosshair: four lines around a gap that shows the current spread cone,
  // plus a precise dot that fades in while aiming down sights.
  const crosshair = el('div', 'crosshair');
  const crosshairLines = el('div', 'ch-lines');
  for (const side of ['top', 'bottom', 'left', 'right']) crosshairLines.append(el('span', `ch-line ch-${side}`));
  const crosshairDot = el('div', 'ch-dot');
  // A charge ring round the crosshair (the Barcode Scanner's scan): fills clockwise as the scan completes, then is gone (setCharge).
  const crosshairCharge = el('div', 'ch-charge');
  crosshair.append(crosshairLines, crosshairDot, crosshairCharge);
  let lastCharge = -1;
  hud.append(crosshair);
  let lastGap = -1;
  let lastAim = -1;

  // Hit marker: four little ticks around the crosshair that flash on a hit.
  const hitMarker = el('div', 'hitmarker');
  for (let i = 0; i < 4; i++) hitMarker.append(el('span'));
  hud.append(hitMarker);
  // In-game forms sit above the scope glass, crosshair and hit marker.
  hud.append(orderFormView.element, fittingRoomView.element);
  let hitMarkerTimeout: ReturnType<typeof setTimeout> | null = null;

  // Damage direction indicator: COD Zombies-style curved red neon arc centered around the crosshair.
  const damageIndicators = el('div', 'damage-indicators');
  hud.append(damageIndicators);

  // Small prompt under the crosshair ("Reload", "No ammo").
  const prompt = el('div', 'prompt');
  hud.append(prompt);

  // "[Space] Vault": shown when pressing jump now would vault (feel.vault; player/vault.ts preview()).
  const vaultPrompt = el('div', 'vault-prompt');
  hud.append(vaultPrompt);
  let lastVaultKey = '';

  // Buy prompt below that ("Hold F to open Security Shutter  500"), with a hold-progress bar.
  const interact = el('div', 'interact');
  const interactText = el('div', 'interact-text');
  const interactTitle = el('strong', 'interact-title');
  const interactPrice = el('div', 'interact-price');
  const interactOriginal = el('s', 'interact-original');
  const interactCost = el('span', 'cost');
  interactPrice.append(interactOriginal, interactCost);
  const interactDetail = el('div', 'interact-detail');
  const interactAction = el('div', 'interact-action');
  const interactButton = el('kbd');
  const interactHold = el('span'); interactHold.textContent = 'Hold';
  interactAction.append(interactButton, interactHold);
  const interactStatus = el('div', 'interact-status');
  interactText.append(interactAction, interactTitle, interactPrice, interactDetail, interactStatus);
  const interactBar = el('div', 'interact-bar');
  const interactFill = el('div', 'interact-fill');
  interactBar.append(interactFill);
  interact.append(interactText, interactBar);
  hud.append(interact);
  let lastInteractKey = '';
  let lastInteractDetail = '';
  const hudBottomRight = el('div', 'hud-bottom-right');
  const purchaseStamp = el('div', 'purchase-stamp');
  purchaseStamp.setAttribute('role', 'status');
  let purchaseTimer: ReturnType<typeof setTimeout> | null = null;
  interface Toast {
    element: HTMLDivElement;
    show(content: string | readonly Node[], seconds: number): void;
    hide(): void;
  }
  function makeToast(className: string, titleText: string): Toast {
    const box = el('div', className);
    box.setAttribute('role', 'status');
    box.hidden = true;
    const title = el('strong');
    title.textContent = titleText;
    const text = el('span');
    box.append(title, text);
    let timer: ReturnType<typeof setTimeout> | null = null;
    return {
      element: box,
      show(content, seconds) {
        clearTimer(timer);
        if (typeof content === 'string') text.textContent = content;
        else text.replaceChildren(...content);
        box.hidden = false;
        timer = setTimeout(() => { box.hidden = true; }, seconds * 1000);
      },
      hide() {
        clearTimer(timer);
        timer = null;
        box.hidden = true;
      },
    };
  }
  const skinToast = makeToast('skin-unlock-toast', skinNotices.toastTitle);
  const discoveryToast = makeToast('skin-unlock-toast incentive-discovery-toast', powerUps.meter.newDiscoveryLabel);
  // Boss Rush theatrical bout card: kinetic 1986 broadcast / arcade title slam with bespoke SVG emblem & themed accents.
  const boutCard = el('div', 'bout-card');
  boutCard.setAttribute('role', 'status');
  const boutWatermark = el('div', 'bout-card-watermark');
  boutWatermark.setAttribute('aria-hidden', 'true');
  const boutSheen = el('div', 'bout-card-sheen');
  boutSheen.setAttribute('aria-hidden', 'true');
  const boutEmblem = el('div', 'bout-card-emblem');
  boutEmblem.setAttribute('aria-hidden', 'true');
  const boutCopy = el('div', 'bout-card-copy');
  const boutTop = el('div', 'bout-card-top');
  const boutBadge = el('span', 'bout-card-badge');
  const boutKicker = el('span', 'bout-card-kicker');
  boutTop.append(boutBadge, boutKicker);
  const boutTitle = el('div', 'bout-card-title');
  const boutSub = el('div', 'bout-card-sub');
  const boutTagline = el('div', 'bout-card-tagline');
  boutCopy.append(boutTop, boutTitle, boutSub, boutTagline);
  const boutStamp = el('div', 'bout-card-stamp');
  boutStamp.hidden = true;
  const boutBar = el('div', 'bout-card-bar');
  boutBar.setAttribute('aria-hidden', 'true');
  boutCard.append(boutWatermark, boutSheen, boutEmblem, boutCopy, boutStamp, boutBar);
  hud.append(boutCard);
  let boutCardTimer: ReturnType<typeof setTimeout> | null = null;
  function clearNotices() {
    announcements.clear();
    skinToast.hide();
    discoveryToast.hide();
    clearTimer(purchaseTimer);
    purchaseStamp.classList.remove('show');
    roundBanner.classList.remove('show');
    clearTimer(boutCardTimer);
    boutCardTimer = null;
    boutCard.classList.remove('show', 'overtime', 'glitch');
    butter.classList.remove('show');
    certificate.hide();
    damageIndicators.replaceChildren();
  }

  // Bottom-right, above the ammo: points, with "+60" pop-ups floating up from it.
  const points = el('div', 'points');
  const pointsValue = el('div', 'points-value');
  const pointsLabel = el('span', 'hud-label'); pointsLabel.textContent = 'Store credit';
  const pointsHorizon = el('div', 'points-horizon');
  pointsHorizon.setAttribute('aria-hidden', 'true');
  points.append(pointsLabel, pointsValue, pointsHorizon);
  let lastPoints: number | null = null;
  // Ring buffer of reusable .points-pop elements so automatic fire never creates/destroys DOM nodes mid-combat.
  const POINTS_POOL_SIZE = 12;
  const pointsPool = Array.from({ length: POINTS_POOL_SIZE }, () => {
    const pop = el('div', 'points-pop');
    pop.hidden = true;
    pop.addEventListener('animationend', () => {
      pop.classList.remove('show', 'gold-card');
      pop.hidden = true;
    });
    points.append(pop);
    return { el: pop, alt: false };
  });
  let pointsPoolCursor = 0;

  // Top-left: the round number (flashes during the break between rounds).
  const roundCounter = el('div', 'round-counter');
  const roundLabel = el('span', 'hud-label'); roundLabel.textContent = 'Round';
  const roundValue = el('strong', 'round-value');
  const roundHorizon = el('div', 'round-horizon');
  roundHorizon.setAttribute('aria-hidden', 'true');
  let lastRound: number | null = null;
  for (const display of [pointsValue, roundValue]) {
    display.addEventListener('animationend', () => display.classList.remove('tick'));
  }
  const occupancyCounter = el('div', 'round-occupancy');
  let lastOccupancy: string | number | null | undefined = 'break'; // (what it shows now: 'break' or the count)
  occupancyCounter.textContent = 'CLOSED FOR RESTOCK';
  occupancyCounter.classList.add('closed');
  const overtimeTag = el('div', 'overtime-tag');
  overtimeTag.textContent = closingTime.overtimeTag;
  overtimeTag.hidden = true;
  roundCounter.append(roundLabel, roundValue, roundHorizon, occupancyCounter, overtimeTag);
  hud.append(roundCounter);
  const objectiveLine = el('div', 'hud-objective');
  objectiveLine.hidden = true;
  let lastObjectiveKey: string | null = null;
  // Under the round box, during the break: "[I] Hold to clock in" with a fill bar (its own element, so it doesn't blink
  // with the counter).
  const clockIn = el('div', 'clock-in');
  const clockInText = el('div', 'clock-in-text');
  const clockInKey = document.createElement('kbd');
  const clockInLabel = el('span', 'clock-in-label'); clockInLabel.textContent = 'Hold to clock in';
  clockInText.append(clockInKey, clockInLabel);
  const clockInBar = el('div', 'clock-in-bar');
  const clockInFill = el('div', 'clock-in-fill');
  clockInBar.append(clockInFill);
  clockIn.append(clockInText, clockInBar);
  hud.append(clockIn);
  let lastClockInKey = '';
  // Middle of the screen: "ROUND 3" announcement when a round starts.
  const roundBanner = el('div', 'round-banner');
  roundBanner.style.setProperty('--round-seconds', `${ui.roundSeconds}s`);
  roundBanner.addEventListener('animationend', (event) => {
    if (event.target !== roundBanner || event.pseudoElement) return;
    roundBanner.classList.remove('show');
  });
  hud.append(roundBanner);

  const bossBarStack = el('div', 'boss-bar-stack');
  bossBarStack.hidden = true;
  interface BossBarSlot {
    update(zombie: HudBoss | null): void;
    dispose(): void;
  }
  function createBossBarSlot(): BossBarSlot {
    const bar = el('section', 'boss-bar');
    bar.hidden = true;
    const kicker = el('div', 'boss-kicker');
    kicker.hidden = true;
    const warning = el('span', 'boss-warning');
    warning.textContent = '!';
    warning.setAttribute('aria-hidden', 'true');
    const notice = el('span', 'boss-notice');
    kicker.append(warning, notice);
    const name = el('strong', 'boss-name');
    const title = el('span', 'hud-label');
    const healthWrap = el('div', 'boss-health-wrap');
    const healthTrail = el('div', 'boss-health-trail');
    healthTrail.setAttribute('aria-hidden', 'true');
    const health = el('progress', 'boss-health');
    healthWrap.append(healthTrail, health);
    bar.append(kicker, name, title, healthWrap);
    bossBarStack.append(bar);
    let displayed: HudBoss | null = null;
    let lastHp = -1;
    let lastNotice: string | null = null;
    let chunkTimer: ReturnType<typeof setTimeout> | null = null;
    return {
      update(zombie) {
        if (zombie !== displayed) {
          displayed = zombie;
          lastHp = -1;
          lastNotice = null;
          clearTimer(chunkTimer);
          bar.classList.remove('chunk-flash');
          bar.hidden = !zombie;
          bar.setAttribute('data-boss', zombie?.type.id ?? '');
          bar.classList.toggle('boss-bar-janitor', zombie?.type.id === 'janitor');
          kicker.hidden = !zombie?.type.barNotice;
          if (zombie) {
            warning.textContent = zombie.type.barSymbol ?? '!';
            notice.textContent = zombie.type.barNotice ?? '';
            lastNotice = notice.textContent;
            name.textContent = zombie.type.name ?? '';
            title.textContent = zombie.type.title ?? '';
            health.setAttribute('aria-label', `${zombie.type.name} health`);
            health.max = zombie.maxHealth;
            if (healthTrail.style) healthTrail.style.width = '100%';
          }
        }
        if (zombie) {
          const entering = zombie.introTimer > 0 && zombie.introDuration > 0;
          const shifting = zombie.phaseShiftTimer > 0;
          const tone = (!entering && !shifting) ? (zombie.bossBarState?.tone ?? null) : null;
          bar.classList.toggle('entering', entering);
          bar.classList.toggle('phase-shift', shifting);
          bar.classList.toggle('enraged', Boolean(zombie.enraged));
          bar.classList.toggle('tone-guard', tone === 'guard');
          bar.classList.toggle('tone-warn', tone === 'warn');
          bar.classList.toggle('tone-exposed', tone === 'exposed');
          const hp = entering
            ? Math.round(zombie.maxHealth * (1 - zombie.introTimer / zombie.introDuration))
            : Math.max(0, zombie.health - (zombie.type.damageFloor ?? 0));
          if (hp !== lastHp) {
            const dropFrac = lastHp > hp && zombie.maxHealth > 0 ? (lastHp - hp) / zombie.maxHealth : 0;
            lastHp = hp;
            health.value = hp;
            const pct = zombie.maxHealth > 0 ? Math.max(0, Math.min(100, (hp / zombie.maxHealth) * 100)) : 0;
            if (healthTrail.style) healthTrail.style.width = `${pct.toFixed(1)}%`;
            if (!entering && dropFrac >= 0.08) {
              bar.classList.add('chunk-flash');
              clearTimer(chunkTimer);
              chunkTimer = setTimeout(() => bar.classList.remove('chunk-flash'), 420);
            }
          }
          let nextNotice = zombie.bossBarState?.notice ?? (zombie.eldritchPhase !== undefined ? zombie.type.phaseNotices?.[zombie.eldritchPhase] : undefined) ?? zombie.type.barNotice ?? '';
          if (zombie.type.speechlessNotice && zombie.state === 'speechless') nextNotice = zombie.type.speechlessNotice;
          else if (zombie.followers !== undefined && !zombie.bossBarState?.notice) nextNotice = `${zombie.type.barNotice}: ${Math.floor(zombie.followers)}%`;
          if (entering) nextNotice = zombie.type.eldritch ? 'SIGNAL OVERRIDE · DESCENDING' : 'ENTERING THE ATRIUM';
          else if (shifting) {
            nextNotice = zombie.type.eldritch
              ? ((zombie.eldritchPhase ?? 0) >= 3 ? 'PHASE 3 · FULL TRANSMITTER POWER' : 'PHASE 2 · SIGNAL WIDENING')
              : 'PHASE 2 · OVERTIME SHIFT';
          }
          kicker.hidden = !nextNotice;
          if (nextNotice !== lastNotice) {
            lastNotice = nextNotice;
            notice.textContent = nextNotice;
          }
        }
      },
      dispose() {
        clearTimer(chunkTimer);
        chunkTimer = null;
      },
    };
  }
  const bossSlots: BossBarSlot[] = [createBossBarSlot()];
  hud.append(bossBarStack);

  // A small intercom unit: permanent station identification above the current message.
  const announceBanner = el('div', 'announce-banner');
  announceBanner.style.animationDuration = `${ui.announcementSeconds}s`;
  const announceSpeaker = el('div', 'pa-speaker');
  announceSpeaker.setAttribute('aria-hidden', 'true');
  const announceDisplay = el('div', 'pa-display');
  const announceHeader = el('div', 'pa-header');
  const announceStation = el('span', 'pa-station');
  announceStation.textContent = 'SG · Public address';
  const announceIndicator = el('span', 'pa-indicator');
  announceIndicator.textContent = ''; // the existing lamp indicates transmission
  announceIndicator.setAttribute('aria-hidden', 'true');
  announceHeader.append(announceStation, announceIndicator);
  const announceKicker = el('div', 'announce-kicker');
  const announceText = el('div', 'announce-text');
  announceDisplay.append(announceHeader, announceKicker, announceText);
  announceBanner.append(announceSpeaker, announceDisplay);
  announceBanner.setAttribute('role', 'status');
  const announcements = createAnnouncements({
    show({ kicker = '', text, flavor = false }, seconds) {
      announceBanner.setAttribute('data-flavor', String(flavor));
      announceKicker.hidden = !kicker || kicker.toLowerCase() === 'galleria public address';
      announceBanner.style.animationDuration = `${seconds}s`;
      announceKicker.textContent = kicker;
      announceText.textContent = text;
      restartCssClass(announceBanner, 'show');
    },
    hide() { announceBanner.classList.remove('show'); },
  });
  hud.append(announceBanner);

  // Top middle: the Flash Sale running now ("FLASH SALE · Wall guns 30% OFF · 0:32").
  const saleTag = el('div', 'sale-tag');
  hud.append(saleTag);
  let lastSaleKey = '';
  // Under it: where GRAB-A-GUN is while it's open (game/features/clawMachine.js status).
  const clawTag = el('div', 'sale-tag claw-tag');
  hud.append(clawTag);
  let lastClawSiteId: string | null = null;
  let clawTimer: number | null = null; // seconds of play left on the banner (null = not showing)

  // Bottom-right: ammo counter.
  const ammo = el('div', 'ammo');
  // (left of the count: Kiosk Kevin's two equipment pockets, game/equipment.js; setPockets fills them)
  ammo.innerHTML = `
    <div class="ammo-secondary" hidden>
      <span class="ammo-secondary-pip"></span>
      <kbd class="ammo-secondary-key"></kbd>
      <span class="ammo-secondary-name"></span>
      <span class="ammo-secondary-sep">·</span>
      <span class="ammo-secondary-ammo"></span>
    </div>
    <div class="ammo-row">
      <div class="pockets">
        <div class="pocket empty" data-pocket="lethal"><i class="pocket-icon"></i><b class="pocket-count"></b><kbd class="pocket-key"></kbd></div>
        <div class="pocket empty" data-pocket="tactical"><i class="pocket-icon"></i><b class="pocket-count"></b><kbd class="pocket-key"></kbd></div>
      </div>
      <div class="ammo-count"><span class="ammo-pouch">${iconSvg('pack')}</span><span class="ammo-mag"></span><span class="ammo-reserve"></span></div>
    </div>
    <div class="ammo-name"></div>
    <div class="ammo-reload-bar" hidden><i class="ammo-reload-fill"></i></div>
    <div class="ammo-tier"></div>
    <div class="ammo-upgrades"></div>
  `;
  const ammoSecondary = query<HTMLElement>(ammo, '.ammo-secondary');
  ammoSecondary.hidden = true;
  ammoSecondary.addEventListener('animationend', () => ammoSecondary.classList.remove('switched'));
  const ammoSecondaryPip = query<HTMLElement>(ammo, '.ammo-secondary-pip');
  const ammoSecondaryKey = query<HTMLElement>(ammo, '.ammo-secondary-key');
  const ammoSecondaryName = query<HTMLElement>(ammo, '.ammo-secondary-name');
  const ammoSecondaryAmmo = query<HTMLElement>(ammo, '.ammo-secondary-ammo');
  let lastSecondaryKey = '';
  let lastActiveGunId: string | null = null;
  const ammoPouch = query<HTMLElement>(ammo, '.ammo-pouch');
  const ammoMag = query<HTMLElement>(ammo, '.ammo-mag');
  const ammoReserve = query<HTMLElement>(ammo, '.ammo-reserve');
  const ammoName = query<HTMLElement>(ammo, '.ammo-name');
  const ammoReloadBar = query<HTMLElement>(ammo, '.ammo-reload-bar');
  const ammoReloadFill = query<HTMLElement>(ammo, '.ammo-reload-fill');
  const ammoTier = query<HTMLElement>(ammo, '.ammo-tier');
  const ammoUpgrades = query<HTMLElement>(ammo, '.ammo-upgrades');
  ammoMag.addEventListener('animationend', () => ammoMag.classList.remove('kick'));
  let lastMag: number | null = null;
  let lastReloadPct = -1;
  let lastUpgradeKey: string | null = null;
  let lastTierKey: string | null = null;
  hudBottomRight.append(purchaseStamp, points, ammo);
  hud.append(hudBottomRight);
  let lastAmmoKey = '';
  type PocketKey = 'lethal' | 'tactical';
  interface PocketView { node: HTMLElement; count: HTMLElement; key: HTMLElement; }
  const pocketViews: Partial<Record<PocketKey, PocketView>> = {};
  for (const node of ammo.querySelectorAll<HTMLElement>('.pocket')) {
    const pocket = node.dataset.pocket;
    if (pocket === 'lethal' || pocket === 'tactical') {
      pocketViews[pocket] = { node, count: query<HTMLElement>(node, '.pocket-count'), key: query<HTMLElement>(node, '.pocket-key') };
    }
  }
  let lastPocketKey = '';

  // Bottom-left: health bar on top, stamina (sprint) bar underneath.
  const vitals = el('div', 'vitals');
  const health = el('div', 'health');
  const healthTrail = el('div', 'health-trail');
  healthTrail.setAttribute('aria-hidden', 'true');
  const healthFill = el('div', 'health-fill');
  health.setAttribute('aria-label', 'Health');
  health.setAttribute('role', 'meter');
  health.setAttribute('aria-valuemin', '0'); health.setAttribute('aria-valuemax', '100');
  const regen = el('span', 'wardrobe-regen');
  regen.setAttribute('aria-hidden', 'true');
  health.append(healthTrail, healthFill, regen);
  let lastRegen = -1;
  const sprint = el('div', 'sprint');
  const sprintFill = el('div', 'sprint-fill');
  sprint.setAttribute('aria-label', 'Stamina');
  sprint.setAttribute('role', 'meter');
  sprint.setAttribute('aria-valuemin', '0'); sprint.setAttribute('aria-valuemax', '100');
  sprint.append(sprintFill);
  // The outfit rail (ui/outfitRail.ts): four price tags over the health bar, empty silhouettes from round 1.
  const outfitRail = createOutfitRail({ variant: 'hud' });
  const secondChance = el('div', 'second-chance');
  secondChance.hidden = true;
  secondChance.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M6 1h4v5h5v4h-5v5H6v-5H1V6h5z"/></svg>Second Chance';
  const armour = el('div', 'armour-layers'); // Bubble Wrap layers (Kiosk Kevin)
  let lastArmourCount = 0;
  vitals.append(secondChance, outfitRail.el, armour, health, sprint);
  hud.append(vitals);

  // FPS counter (Settings > Graphics), top right.
  const fpsCounter = el('div', 'fps');
  const fpsValue = el('span', 'fps-value');
  const fpsUnit = el('span', 'fps-unit');
  fpsUnit.textContent = 'FPS';
  fpsCounter.append(fpsValue, fpsUnit);
  hud.append(fpsCounter);
  let lastFps = -1;
  let lastFpsBand = 0; // 0 = normal (>=55), 1 = warn (30..54), 2 = low (<30)

  // Flowing lanes keep growing rewards/PA copy clear of other tickets and bosses.
  const checklist = el('div', 'closing-boxes');
  checklist.hidden = true;
  checklist.setAttribute('role', 'group');
  checklist.setAttribute('aria-label', closingTime.title);
  const closingLines: { id: string; box: HTMLElement; marker: ReturnType<typeof createBagMarker> }[] = Object.entries(closingTime.lines).map(([id, { duty }]) => {
    const box = el('span', 'closing-box');
    box.title = duty;
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-label', duty);
    box.setAttribute('aria-readonly', 'true');
    checklist.append(box);
    return { id, box, marker: createBagMarker() };
  });
  // Under the round box: the pinned challenges, for a few seconds when one moves (ui/challengeTracker.js; off unless turned on in Settings).
  const challengeTracker = createChallengeTracker();
  const leftStack = el('div', 'hud-left-stack');
  leftStack.append(roundCounter, objectiveLine, checklist, challengeTracker.element, clockIn, incentives.element, ritualTicket.element);
  const topStack = el('div', 'hud-top-stack');
  topStack.append(bossBarStack, roundBanner, ...closingLines.map(({ marker }) => marker.element), bagMarker.element);
  const rightStack = el('div', 'hud-right-stack');
  rightStack.append(saleTag, clawTag, announceBanner, skinToast.element, discoveryToast.element, certificate.element);
  hud.append(leftStack, topStack, rightStack);
  // A workshop order starts below any active boss display. Measure its real
  // height, including wrapped names and the player's chosen text size.
  const updateOrderTop = () => hud.style.setProperty('--hud-order-top', `${Math.ceil(topStack.offsetTop + topStack.offsetHeight + 12)}px`);
  const topStackResizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(updateOrderTop) : null;
  topStackResizeObserver?.observe(topStack);
  // The menus around a run (title / pause / results receipt): ui/screens.js.
  const screens = createScreens({ locker, guide, challenges });
  document.body.append(hud);

  let lastHealth = -1;
  let lastFraction = -1;
  let lastExhausted: boolean | null = null;
  let lastSprintActive: boolean | undefined;
  let lastFull: boolean | null = null;
  let uiScale = 1, textSize = 1;
  const refreshTextLayout = () => document.documentElement.classList.toggle('ui-expanded', uiScale * textSize > 1.35);
  let lastOrderOpen = false;
  let lastFittingOpen = false;
  let lastRoundFlashing = false;
  let lastSecondChance = false;
  let lastClosingNull = true;
  let lastDimmed = false;
  let lastDead = false;
  let hitMarkerAlt = false;
  let ammoKickAlt = false;
  let disposed = false;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  function scheduleTimer(fn: () => void, ms: number): void {
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
  }

  return {
    element: hud,
    // The title / pause / results screens (ui/screens.js): show(), on(action), padNav(), current.
    screens,
    history,

    dispose() {
      if (disposed) return;
      disposed = true;
      topStackResizeObserver?.disconnect();
      clearTimer(boutCardTimer);
      boutCardTimer = null;
      clearTimer(fringeTimer);
      fringeTimer = null;
      clearTimer(hitMarkerTimeout);
      hitMarkerTimeout = null;
      clearTimer(purchaseTimer);
      purchaseTimer = null;
      for (const timer of pendingTimers) clearTimer(timer);
      pendingTimers.clear();
      for (const slot of bossSlots) slot.dispose();
      skinToast.hide();
      discoveryToast.hide();
      hud.remove();
    },

    setUiScale(value) { uiScale = value; document.documentElement.style.setProperty('--ui-scale', String(value)); refreshTextLayout(); },
    setTextSize(value) { textSize = value; document.documentElement.style.setProperty('--ui-text-scale', String(value)); refreshTextLayout(); },

    setBosses(list) {
      const bosses = Array.isArray(list) ? list.filter(Boolean) : [];
      bossBarStack.hidden = bosses.length === 0;
      while (bossSlots.length < bosses.length) bossSlots.push(createBossBarSlot());
      for (let i = 0; i < bossSlots.length; i++) bossSlots[i].update(bosses[i] ?? null);
    },

    setBoss(zombie) {
      this.setBosses(zombie ? [zombie] : []);
    },

    // Peripheral feedback listens to the existing event bus; no purchase callbacks in gameplay.
    connectEvents(events) {
      phoneFlash.connect(events);
      events.on('skinUnlocked', ({ gunId, skinId }) => {
        const skin = gunSkin(gunId, skinId);
        if (!skin) return;
        skinToast.show(skin.shared ? skinNotices.toastShared(skin.name) : skinNotices.toastText(weaponsById[gunId]?.name ?? gunId, skin.name), skinNotices.toastSeconds);
      });
      events.on('incentiveDiscovered', ({ id, name, found, total }) => {
        const icon = el('span', 'incentive-toast-icon');
        icon.innerHTML = incentiveIconSvg(id);
        const label = el('span');
        label.textContent = `${name} · ${found}/${total}`;
        discoveryToast.show([icon, label], powerUps.meter.discoveryToastSeconds);
      });
      events.on('powerUpMeter', (meter) => {
        incentives.setMeter(meter);
      });
      events.on('purchase', ({ label, kind, id, cost }) => {
        clearTimer(purchaseTimer);
        purchaseStamp.textContent = kind === 'fittingRoom' ? `Changed into ${label}`
          : kind === 'workshop' || kind === 'ritual' ? label : `${kind === 'attachment' && cost === 0 ? 'Refitted' : 'Purchased'}: ${kind === 'attachment' ? (id !== null ? upgrades.attachments[id]?.name : undefined) ?? label : label}`;
        restartCssClass(purchaseStamp, 'show');
        purchaseTimer = setTimeout(() => purchaseStamp.classList.remove('show'), ui.purchaseSeconds * 1000);
      });
      events.on('wardrobeChange', ({ slot, worn }) => {
        outfitRail.setSlot(slot, worn);
        hud.dataset[wardrobeKeys[slot]] = worn ?? '';
        if (slot === 'head') eyewear.classList.remove('headshot');
        if (slot === 'accessory') lastAmmoKey = '';
      });
      events.on('outfitPulse', ({ id, slot }) => {
        outfitRail.pulse(slot);
        if (id === 'glasses') {
          clearTimer(fringeTimer);
          eyewear.classList.add('headshot');
          fringeTimer = setTimeout(() => eyewear.classList.remove('headshot'), wardrobeLook.headshotFringeSeconds * 1000);
        }
      });
      events.on('runReset', () => {
        outfitRail.clear();
        for (const key of Object.values(wardrobeKeys)) delete hud.dataset[key];
        clearTimer(fringeTimer);
        eyewear.classList.remove('headshot');
        lastAmmoKey = '';
        lastSecondaryKey = '';
        lastActiveGunId = null;
        ammoSecondary.hidden = true;
        ammoSecondary.classList.remove('show');
        ammoSecondary.classList.remove('switched');
        lastArmourCount = 0;
        armour.replaceChildren();
      });
      events.on('runReset', clearNotices);
      events.on('runReset', () => {
        history.clear();
        incentives.reset();
        lastObjectiveKey = null;
        clawTimer = null;
        lastClawSiteId = null;
        clawTag.classList.remove('show');
      });
      events.on('runReset', () => { overtimeTag.hidden = true; });
      events.on('playerDeath', clearNotices);
      events.on('mascotPopBlast', ({ butter: buttered, butterSeconds }) => {
        if (buttered) splatButter(butterSeconds);
      });
    },

    setPowerUps(status) {
      incentives.update(status);
    },

    setIncentiveMeterEnabled(on) {
      incentives.setEnabled(on);
    },

    // Build-A-Blaster's order ticket: null hides it (game/features/workshopRitual.js status).
    setRitual(status) {
      ritualTicket.update(status);
    },

    // Build-A-Blaster's order form: null hides it. labels = button names for the device in use.
    setOrderForm(view, labels) {
      const open = !!view;
      if (open || lastOrderOpen) orderFormView.update(view, labels);
      if (open !== lastOrderOpen) {
        lastOrderOpen = open;
        hud.classList.toggle('menu-open', open); // (no crosshair over the form)
      }
    },

    // The fitting-room picker: null hides it (game/features/fittingRoomPicker.js view). Same labels as the order form.
    setFittingRoom(view, labels) {
      const open = !!view;
      if (open || lastFittingOpen) fittingRoomView.update(view, labels);
      if (open !== lastFittingOpen) {
        lastFittingOpen = open;
        hud.classList.toggle('fitting-open', open);
      }
    },

    // A dropped shopping bag's direction: null hides it (game/bagDrops.js status).
    setBagDrop(status) {
      bagMarker.update(status);
    },

    setOvertime(active) {
      if (overtimeTag.hidden === active) overtimeTag.hidden = !active;
    },

    setClosing(lines, markers) {
      const isNull = lines === null;
      if (isNull && lastClosingNull) return;
      lastClosingNull = isNull;
      checklist.hidden = isNull;
      for (const [index, { id, box, marker }] of closingLines.entries()) {
        marker.update(lines ? markers[id] ?? null : null);
        if (!lines) continue;
        const { duty, done, count, needed } = lines[index];
        const progress = count == null ? '' : closingTime.lineProgress(count, needed ?? 0);
        const text = [done ? '✓' : '', progress].filter(Boolean).join(' ');
        const checked = String(done);
        if (box.textContent !== text || box.getAttribute('aria-checked') !== checked) {
          box.setAttribute('aria-checked', checked);
          box.setAttribute('aria-label', progress ? `${duty} ${progress}` : duty);
          box.classList.toggle('has-progress', Boolean(progress));
          box.textContent = text;
        }
      }
    },

    // The Birth Certificate, at collection: { name, gunName, combo, stuffing, heart, quality, kills, round, remark, note }.
    showCertificate(fields) {
      history.addCertificate({ ...fields });
      certificate.show(fields);
    },

    setFpsVisible(visible) {
      fpsCounter.classList.toggle('show', visible);
    },

    /** The pinned challenges under the round counter (main.js connects it to the events: connectChallengeTracker). */
    challengeTracker,
    setChallengeTrackerEnabled(on) { challengeTracker.setEnabled(on); },

    // Whole frames per second; only touches the DOM when the number changes.
    setFps(fps) {
      if (fps === lastFps) return;
      lastFps = fps;
      fpsValue.textContent = String(fps);
      const band = fps < 30 ? 2 : fps < 55 ? 1 : 0;
      if (band !== lastFpsBand) {
        lastFpsBand = band;
        fpsCounter.classList.toggle('warn', band === 1);
        fpsCounter.classList.toggle('low', band === 2);
      }
    },

    // While a menu is up the combat HUD fades out.
    setDimmed(dimmed) {
      const next = !!dimmed;
      if (next === lastDimmed) return;
      lastDimmed = next;
      hud.classList.toggle('dimmed', next);
      if (next) clearNotices();
    },

    // Dead: hide the combat HUD (crosshair, ammo, prompts).
    setDead(dead) {
      const next = !!dead;
      if (next === lastDead) return;
      lastDead = next;
      hud.classList.toggle('dead', next);
      if (next) clearNotices();
    },

    // --- Points ---
    setPoints(value) {
      if (value === lastPoints) return;
      pointsValue.textContent = value.toLocaleString('en-US');
      if (lastPoints !== null && value > lastPoints) pointsValue.classList.add('tick');
      lastPoints = value;
    },

    // A "+60" (or "-500") that floats up from the points counter and fades out (pooled, compositor-only).
    pointsPopup(amount, style) {
      if (amount === 0) return;
      const slot = pointsPool[pointsPoolCursor];
      pointsPoolCursor = (pointsPoolCursor + 1) % POINTS_POOL_SIZE;
      const pop = slot.el;
      slot.alt = !slot.alt;
      const gold = style === 'goldCard' && amount > 0;
      pop.className = `points-pop ${amount > 0 ? 'gain' : 'spend'}${gold ? ' gold-card' : ''} show${slot.alt ? ' alt' : ''}`;
      pop.textContent = `${amount > 0 ? '+' : '-'}${Math.abs(amount)}${gold ? ' ★' : ''}`;
      pop.style.setProperty('--pop-x', `${-Math.round(Math.random() * 40)}px`); // scatter via transform, zero layout
      pop.hidden = false;
    },

    // --- Rounds ---
    setRound(n) {
      if (lastRound === n) return;
      if (n > 0 && lastRound !== null) roundValue.classList.add('tick');
      lastRound = n;
      roundValue.textContent = n > 0 ? String(n).padStart(2, '0') : '—';
    },

    // A PA-style announcement: { kicker, text, priority?, ifQuiet? }. Queue/preempt rather than overwrite.
    // Returns false when an `ifQuiet` line was dropped because another one is up (it is not archived either).
    supportsAnnouncementHooks: true,
    showAnnouncement(message, hooks = null) {
      if (!message.archiveOnly && announcements.push(message, hooks) === false) return false;
      history.addMessage(message);
      return true;
    },

    showRoundBanner(n, label = null) {
      roundBanner.textContent = label ?? `Round ${n}`;
      restartCssClass(roundBanner, 'show');
    },

    // The counter blinks during the break between rounds.
    setRoundFlashing(flashing) {
      const next = !!flashing;
      if (next === lastRoundFlashing) return;
      lastRoundFlashing = next;
      roundCounter.classList.toggle('flashing', next);
    },

    // Retail store occupancy / wave progress tracker.
    // Called every frame; only touches the DOM when the text changes.
    setOccupancy(count, inBreak = false) {
      const key: string | number | null | undefined = inBreak ? 'break' : count;
      if (key === lastOccupancy) return;
      lastOccupancy = key;
      if (inBreak) {
        occupancyCounter.textContent = 'CLOSED FOR RESTOCK';
        occupancyCounter.classList.add('closed');
      } else if (typeof count === 'number' && count >= 0) {
        occupancyCounter.textContent = `STORE OCCUPANCY: ${count}`;
        occupancyCounter.classList.remove('closed');
      } else {
        occupancyCounter.textContent = '';
        occupancyCounter.classList.remove('closed');
      }
    },

    // The shopping window's "Clock in" prompt: { progress 0..1 } (game/clockIn.ts) or null, and the button's name.
    setClockIn(prompt, button = 'I') {
      const key = prompt ? (button ?? '') : '';
      if (key !== lastClockInKey) {
        lastClockInKey = key;
        clockIn.classList.toggle('show', !!prompt);
        if (prompt) clockInKey.textContent = String(button ?? '');
      }
      if (prompt) clockInFill.style.width = `${Math.round(prompt.progress * 100)}%`;
    },

    // Death: the run's receipt ({ timeAlive (s), round, pointsEarned, kills, headshotKills, meleeKills, accuracy 0..1 }).
    showResults(r) {
      hud.classList.add('dimmed');
      screens.show('results', r);
    },

    hideResults() {
      if (screens.current === 'results') screens.show(null);
    },

    // Called every frame; only touches the DOM when something changed.
    setVoucher(voucher) {
      let ticket = hud.querySelector<HTMLElement>('.boss-voucher');
      if (!ticket) {
        ticket = document.createElement('div');
        ticket.className = 'boss-voucher';
        rightStack.insertBefore(ticket, announceBanner);
      }
      ticket.hidden = !voucher;
      ticket.textContent = voucher ? `Voucher: ${voucher.name}` : '';
    },

    setSecondChance(held) {
      const next = !!held;
      if (next === lastSecondChance) return;
      lastSecondChance = next;
      secondChance.hidden = !next;
    },

    setHealth(fraction, regenWait = null) {
      const tick = regenWait == null ? -1 : Math.round(regenWait * 20) / 20;
      if (tick !== lastRegen) {
        regen.style.setProperty('--regen', String(Math.max(0, tick)));
        regen.classList.toggle('ready', tick === 1);
        lastRegen = tick;
      }
      const rounded = Math.round(Math.max(0, Math.min(1, fraction)) * 200) / 200;
      if (rounded !== lastHealth) {
        const snapTrail = lastHealth < 0 || rounded > lastHealth;
        healthTrail.classList.toggle('snap', snapTrail);
        healthTrail.style.transform = `scaleX(${rounded})`;
        healthFill.style.transform = `scaleX(${rounded})`;
        health.classList.toggle('critical', rounded > 0 && rounded <= .3);
        health.setAttribute('aria-valuenow', String(Math.round(rounded * 100)));
        lastHealth = rounded;
      }
    },

    // gapPx: distance from screen center to the inner end of each line (the spread cone's edge).
    // aimAmount: 0 = hip (lines), 1 = fully aimed (dot only).
    setCrosshair(gapPx, aimAmount) {
      const gap = Math.round(Math.max(feel.effects.crosshairMinGap, gapPx) * 2) / 2;
      if (gap !== lastGap) {
        crosshair.style.setProperty('--gap', `${gap}px`);
        lastGap = gap;
      }
      const aim = Math.round(aimAmount * 50) / 50;
      if (aim !== lastAim) {
        eyewear.style.setProperty('--wardrobe-aim', String(aim));
        crosshairLines.style.opacity = String(1 - aim);
        crosshairDot.style.opacity = String(aim);
        lastAim = aim;
      }
    },

    // 0..1: how far a charging gun's scan has filled (the Barcode Scanner); 0 hides the ring.
    setCharge(progress) {
      const rounded = Math.round(progress * 40) / 40;
      if (rounded === lastCharge) return;
      crosshairCharge.style.setProperty('--charge', String(rounded));
      crosshairCharge.classList.toggle('active', rounded > 0);
      crosshairCharge.classList.toggle('full', rounded >= 1);
      lastCharge = rounded;
    },

    // 0..1: how far a scoped gun's eyepiece fills the view (weapons/scope.js scopeOverlay); `look` = its scope.look colours.
    // The crosshair fades out as the eyepiece comes in (the reticle replaces it).
    setScope(opacity, look = null) {
      const rounded = Math.round(opacity * 50) / 50;
      if (look && look !== lastScopeLook) {
        scopeView.style.setProperty('--scope-ring', String(look.ring));
        scopeView.style.setProperty('--scope-glass', String(look.glass));
        scopeView.style.setProperty('--scope-reticle', String(look.reticle));
        scopeView.style.setProperty('--scope-stars', String(look.stars));
        lastScopeLook = look;
      }
      if (rounded === lastScope) return;
      scopeView.style.opacity = String(rounded);
      scopeView.classList.toggle('active', rounded > 0);
      crosshair.style.opacity = String(1 - rounded);
      lastScope = rounded;
    },

    // 0..1 opacity of the sprint speed lines.
    setSpeedLines(opacity) {
      const rounded = Math.round(opacity * 50) / 50;
      if (rounded === lastSpeed) return;
      speedLines.style.opacity = String(rounded);
      speedLines.classList.toggle('active', rounded > 0);
      lastSpeed = rounded;
    },

    // 0..1 strength of the red hurt edges.
    setHurt(strength) {
      const rounded = Math.round(strength * 100) / 100;
      if (rounded === lastHurt) return;
      hurt.style.opacity = String(rounded);
      lastHurt = rounded;
    },

    // A shot connected. Headshots get a bigger yellow marker; weakpoints/exposed get cyan; guarded gets muted grey; kills get red.
    showHitMarker({ headshot = false, killed = false, feedback = 'normal' } = {}) {
      hitMarkerAlt = !hitMarkerAlt;
      const weak = !headshot && (feedback === 'weakpoint' || feedback === 'exposed');
      const guarded = !headshot && !killed && feedback === 'guarded';
      hitMarker.className = `hitmarker show${hitMarkerAlt ? ' alt' : ''}${headshot ? ' head' : ''}${weak ? ' weakpoint' : ''}${guarded ? ' guarded' : ''}${killed ? ' kill' : ''}`;
      clearTimer(hitMarkerTimeout);
      hitMarkerTimeout = setTimeout(() => { hitMarker.className = 'hitmarker'; }, feel.effects.hitMarkerSeconds * 1000);
    },

    // Damage direction indicator: show a curved neon red arc at angleDeg (0° = front, 90° = right, 180° = behind, 270° = left).
    showDamageDirection(angleDeg) {
      if (typeof angleDeg !== 'number' || Number.isNaN(angleDeg)) return;
      const normalized = ((angleDeg % 360) + 360) % 360;
      const arc = el('div', 'damage-arc');
      arc.setAttribute('data-angle', String(Math.round(normalized)));
      if (arc.style?.setProperty) {
        arc.style.setProperty('--damage-angle', `${normalized}deg`);
      }
      if (arc.style) {
        arc.style.transform = `translate(-50%, -50%) rotate(${normalized}deg)`;
      }
      const wedge = el('div', 'damage-arc-wedge');
      arc.append(wedge);
      damageIndicators.append(arc);
      const onEnd = () => arc.remove();
      if (arc.addEventListener) {
        arc.addEventListener('animationend', onEnd, { once: true });
      }
      scheduleTimer(onEnd, 700);
    },

    // The held gun's Extended Warranty tier under its name ({ id, name, color } from config/upgrades.ts),
    // in the tier's color. Standard shows nothing. Called every frame; only touches the DOM on a change.
    setAmmoTier(tier) {
      const key = tier ? tier.id : '';
      if (key === lastTierKey) return;
      lastTierKey = key;
      const show = !!tier && tier.id !== 'standard';
      ammoTier.classList.toggle('show', show);
      if (!show) {
        ammoName.style.removeProperty('--tier-color');
        return;
      }
      const hex = `#${tier.color.toString(16).padStart(6, '0')}`;
      ammoTier.textContent = tier.name;
      ammoTier.dataset.tier = tier.id; // (Platinum shimmers: retail.css)
      ammoTier.style.color = hex;
      ammoName.style.setProperty('--tier-color', hex);
    },

    // The held gun's upgrades as a row of chips under its name, so you never need to inspect it: Warranty Renewals (gold stars), the Build-A-Blaster
    // build (a swatch in the stuffing's colour and its quality) and one pip per attachment slot (lit when fitted). Called every frame; only touches the DOM on a change.
    // info: { renewals, build: { color, label } | null, slots: [{ name, fitted }] }
    // build.accent: the Heart's colour (config/gunStyle.js heart), a second dot after the stuffing's swatch.
    setUpgradeRow(info) {
      const key = info ? `${info.renewals}|${info.build?.color}|${info.build?.accent}|${info.build?.label}|${info.slots.map((x) => (x.fitted ? 1 : 0)).join('')}` : '';
      if (key === lastUpgradeKey) return;
      lastUpgradeKey = key;
      const chips: HTMLElement[] = [];
      const chipOf = (className: string, text?: string): HTMLElement => { const chip = el('span', className); if (text) chip.textContent = text; return chip; };
      if (info?.renewals) chips.push(chipOf('upgrade-chip upgrade-stars', '★'.repeat(info.renewals)));
      if (info?.build) {
        const chip = chipOf('upgrade-chip upgrade-build', info.build.label);
        chip.style.setProperty('--swatch', `#${info.build.color.toString(16).padStart(6, '0')}`);
        if (info.build.accent !== null) chip.style.setProperty('--accent', `#${info.build.accent.toString(16).padStart(6, '0')}`); // the Heart's badge colour
        chips.push(chip);
      }
      if (info?.slots.some((x) => x.fitted)) {
        const pips = chipOf('upgrade-chip upgrade-pips');
        for (const slot of info.slots) {
          const pip = el('i', slot.fitted ? 'on' : '');
          pip.title = slot.name;
          pips.append(pip);
        }
        chips.push(pips);
      }
      ammoUpgrades.replaceChildren(...chips);
      ammoUpgrades.classList.toggle('show', chips.length > 0);
    },

    // Called every frame with the inactive secondary weapon (or null if only 1 gun is carried).
    setSecondaryAmmo(secondary = null, switchKey = null) {
      if (!secondary) {
        if (lastSecondaryKey === 'none') return;
        lastSecondaryKey = 'none';
        ammoSecondary.hidden = true;
        ammoSecondary.classList.remove('show');
        ammoSecondary.classList.remove('switched');
        return;
      }

      const secDef = secondary.def;
      const secWeapon = secondary.weapon;
      const secMods = secondary.mods ?? [];
      const secName = gunLabelFor(secDef);
      // (loaded / spare, like the main count: a full magazine with nothing spare is not an empty gun)
      const secAmmoCount = secDef.fuel ? `${secWeapon.magazine} fuel` : `${secWeapon.magazine}/${secWeapon.reserve}`;
      const tierId = tierOf(secMods);
      const build = buildOf(secMods);
      const stuffingColor = build ? (stuffingById(build.stuffing)?.color ?? null) : null;
      const tierObj = tierId !== 'standard' ? tierById(tierId) : null;
      const tierColor = tierObj?.color ?? null;
      const pipColor = stuffingColor !== null
        ? `#${stuffingColor.toString(16).padStart(6, '0')}`
        : tierColor !== null
          ? `#${tierColor.toString(16).padStart(6, '0')}`
          : '';

      const rawKey = switchKey ?? (secondary.index === 0 ? '1' : '2');
      const keyText = String(rawKey).startsWith('[') ? String(rawKey) : `[${rawKey}]`;

      const cacheKey = `${secDef.id}|${secName}|${secAmmoCount}|${keyText}|${pipColor}`;
      if (cacheKey === lastSecondaryKey) return;
      lastSecondaryKey = cacheKey;

      ammoSecondaryKey.textContent = keyText;
      ammoSecondaryName.textContent = secName;
      ammoSecondaryAmmo.textContent = secAmmoCount;

      if (pipColor) {
        ammoSecondaryPip.style.display = 'inline-block';
        ammoSecondaryPip.style.backgroundColor = pipColor;
      } else {
        ammoSecondaryPip.style.display = 'none';
      }

      ammoSecondary.hidden = false;
      ammoSecondary.classList.add('show');
    },

    // Called every frame with the held weapon; only touches the DOM when something changed.
    // `reloadLabel`: the reload button for the device in use ("R", "X", "□").
    // `secondary`: carried gun not in hand { def, mods, weapon, index } or null.
    // `switchKey`: button label for switching weapons ("2", "1", "Y", "△").
    setAmmo(weapon, reloadLabel = 'R', secondary = undefined, switchKey = null) {
      if (secondary !== undefined) {
        this.setSecondaryAmmo(secondary, switchKey);
      }

      const sameGun = lastActiveGunId === weapon.def.id;
      if (lastActiveGunId && !sameGun && secondary) {
        restartCssClass(ammoSecondary, 'switched');
      }
      lastActiveGunId = weapon.def.id;

      const reloading = Boolean(weapon.isReloading);
      const reloadDuration = weapon.reloadDuration ?? 0;
      const reloadTimer = weapon.reloadTimer ?? 0;
      const reloadPct = reloading && reloadDuration > 0
        ? Math.round(Math.max(0, Math.min(1, 1 - reloadTimer / reloadDuration)) * 100) / 100
        : -1;
      if (reloadPct !== lastReloadPct) {
        lastReloadPct = reloadPct;
        ammoReloadBar.hidden = reloadPct < 0;
        if (reloadPct >= 0) ammoReloadFill.style.transform = `scaleX(${reloadPct})`;
      }

      const name = gunLabelFor(weapon.def);
      const tank = weapon.def.fuel ? (weapon.fuel?.locked ? 'dry' : 'tank') : null; // a gun with a fuel tank (the Leaf Blower): its level is the count, no reserve
      const key = `${name}|${weapon.magazine}|${weapon.reserve}|${weapon.isReloading}|${reloadLabel}|${tank}`;
      if (key === lastAmmoKey) return;
      lastAmmoKey = key;
      if (sameGun && lastMag !== null && weapon.magazine < lastMag) {
        ammoKickAlt = !ammoKickAlt;
        ammoMag.classList.toggle('alt', ammoKickAlt);
        ammoMag.classList.add('kick');
      }
      lastMag = weapon.magazine;
      ammoPouch.classList.toggle('show', !tank && hud.dataset.wardrobeAccessory === 'fannyPack');
      ammoMag.textContent = String(weapon.magazine);
      ammoReserve.textContent = tank ? ' fuel' : ` / ${weapon.reserve}`;
      ammoName.textContent = name;
      ammo.classList.toggle('low', weapon.magazine <= feel.effects.lowAmmoThreshold);

      let text = '';
      if (tank) text = tank === 'dry' ? 'Out of fuel' : '';
      else if (weapon.isReloading) text = 'Reloading...';
      else if (weapon.magazine === 0 && weapon.reserve === 0) text = 'No ammo';
      else if (weapon.magazine === 0) text = `Press ${reloadLabel} to reload`;
      prompt.textContent = text;
    },

    // Kiosk Kevin's pockets beside the ammo: `status` = g.equipment.status ({ lethal: { id, name, count }, tactical }) or null
    // (dead: hidden); `keys` = { lethal, tactical } button labels for the device in use. An empty pocket is a faint outline.
    setPockets(status, keys = {}) {
      const key = status ? (['lethal', 'tactical'] as const).map((p) => `${status[p].id}:${status[p].count}:${keys[p] ?? ''}`).join('|') : 'none';
      if (key === lastPocketKey) return;
      lastPocketKey = key;
      for (const pocket of ['lethal', 'tactical'] as const) {
        const view = pocketViews[pocket];
        if (!view) continue;
        const held = status?.[pocket];
        const empty = !held || !held.id || held.count <= 0;
        view.node.classList.toggle('empty', empty);
        view.node.dataset.item = held && !empty ? held.id ?? '' : '';
        view.node.title = held && !empty ? `${held.count} ${held.name}` : `${pocket === 'lethal' ? 'Lethal' : 'Tactical'} pocket: empty`;
        view.count.textContent = held && !empty ? String(held.count) : '';
        view.key.textContent = keys[pocket] ?? '';
      }
      query<HTMLElement>(ammo, '.pockets').hidden = !status;
    },

    setArmour(count) {
      if (count === lastArmourCount) return;
      const before = lastArmourCount;
      lastArmourCount = count;
      armour.setAttribute('aria-label', `Bubble Wrap: ${count} layers`);
      // Kept layers, then (fewer than before) the ones just used up, bursting (retail.css armour-pop), or (more) the new ones growing in.
      const layers = Array.from({ length: count }, (_, i) => el('span', i >= before ? 'armour-layer added' : 'armour-layer'));
      const popped = Array.from({ length: Math.max(0, before - count) }, () => el('span', 'armour-layer popping'));
      armour.replaceChildren(...layers, ...popped);
      if (popped.length) scheduleTimer(() => popped.forEach((span) => span.remove()), 340);
    },

    // Vault prompt: shown while `show`; `button` = the jump button for the device ("Space", "A", "✕").
    setVaultPrompt(show, button = 'Space') {
      const key = show ? button : '';
      if (key === lastVaultKey) return;
      lastVaultKey = key;
      vaultPrompt.classList.toggle('show', show);
      if (show) vaultPrompt.innerHTML = `<kbd>${button}</kbd> Vault`;
    },

    // The running Flash Sale (or pending teaser) or null. Only touches the DOM when text or visual state changes.
    setFlashSale(sale, pending = null) {
      const shown = sale ?? pending;
      const isDoorbuster = shown?.kind === 'doorbuster';
      const isSoon = !sale && !!pending;
      const text = sale
        ? `${isDoorbuster ? 'Doorbuster' : 'Flash sale'} · ${sale.label} ${Math.round(sale.discount * 100)}% off · ${Math.ceil(sale.remaining)}s`
        : pending
          ? `${isDoorbuster ? 'Doorbuster soon' : 'Flash sale soon'} · ${pending.label} · ${Math.ceil(pending.remaining)}s`
          : '';
      const key = `${isDoorbuster ? 'D' : 'S'}${isSoon ? '!' : ''}:${text}`;
      if (key === lastSaleKey) return;
      lastSaleKey = key;
      saleTag.classList.toggle('show', !!shown);
      saleTag.classList.toggle('soon', isSoon);
      saleTag.classList.toggle('doorbuster', !!shown && isDoorbuster);
      saleTag.textContent = text;
    },

    // The initial run objective: gone once the hallway is bought.
    setObjective(text) {
      if (text === lastObjectiveKey) return;
      lastObjectiveKey = text;
      objectiveLine.textContent = text ?? '';
      objectiveLine.hidden = !text;
    },

    // GRAB-A-GUN's whereabouts: shown for ui.clawBannerSeconds of PLAY when the machine opens or moves (`seconds` = play
    // time since the last call: main.js passes 0 while paused, so the banner waits for you).
    setClawMachine(status, seconds = 0) {
      if (!status?.open) {
        lastClawSiteId = null;
        clawTimer = null;
        clawTag.classList.remove('show');
        return;
      }
      if (status.siteId !== lastClawSiteId) {
        lastClawSiteId = status.siteId;
        clawTimer = ui.clawBannerSeconds;
        clawTag.classList.add('show');
      } else if (clawTimer !== null) {
        clawTimer -= seconds;
        if (clawTimer <= 0) {
          clawTimer = null;
          clawTag.classList.remove('show');
        }
      }
      if (clawTimer !== null) clawTag.textContent = `GRAB-A-GUN · ${status.area} · ${status.stock} left`;
    },

    // Buy prompt: null hides it, else { label, verb, cost, canAfford, progress, denied, sale }.
    // (`sale`: true while a Flash Sale has discounted this price: the cost turns green with a SALE mark.)
    // `button` is the interact button for the device in use ("F", "X", "□").
    setInteract(info, button = 'F') {
      const key = info
        ? JSON.stringify([info.blocked, info.title, info.label, info.verb, info.detail, info.kind, info.cost, info.originalCost, info.shortfall, info.canAfford, info.denied, info.free, button, info.progress.toFixed(2), !!info.sale])
        : '';
      if (key === lastInteractKey) return;
      lastInteractKey = key;
      interact.classList.toggle('show', !!info);
      if (!info) return;
      interactTitle.textContent = info.title ?? info.label;
      // (an instant, free action like the claw's drop shows no price: the "[F] Press" badge says it all)
      interactCost.textContent = info.priceLabel
        ?? (info.instant && !info.cost ? '' : info.owned ? 'Owned · Free' : info.cost.toLocaleString('en-US'));
      const isFree = !info.blocked && !info.sale && (info.owned || (info.cost === 0 && info.free !== false && interactCost.textContent !== ''));
      interact.classList.toggle('free', isFree);
      interact.classList.toggle('holding', !info.instant && info.progress > 0);
      interactOriginal.hidden = !info.sale || !(info.originalCost !== undefined && info.originalCost > info.cost);
      interactOriginal.textContent = `${(info.originalCost ?? info.cost).toLocaleString('en-US')}`;
      // Ordinary purchases need one line. Keep the terms only where they affect an upgrade decision.
      const detail = ['attachment', 'workshop', 'ritual', 'tier', 'wardrobe', 'wardrobeMachine', 'armory', 'zombiePen', 'galleryRound', 'claw', 'clawAction', 'secondChance', 'kiosk', 'hazard'].includes(info.kind) ? info.detail ?? '' : '';
      if (detail !== lastInteractDetail) {
        lastInteractDetail = detail;
        // (detailLines: the Wardrobe's generated stat lines, each an upside or a downside)
        const tone = new Map((info.detailLines ?? []).map(({ text, good }) => [text, good ? ' interact-good' : ' interact-bad']));
        interactDetail.replaceChildren(...detail.split(' · ').filter(Boolean).map(term => {
          const line = el('span', `${term.includes('→') ? 'interact-term interact-change' : 'interact-term'}${tone.get(term) ?? ''}`);
          line.textContent = term;
          return line;
        }));
      }
      interactButton.textContent = button;
      interactHold.textContent = info.instant ? 'Press' : 'Hold';
      interactStatus.textContent = info.blocked ?? (!info.canAfford ? `Need ${(info.shortfall ?? 0).toLocaleString('en-US')} more` : '');
      interact.classList.toggle('cant', !info.canAfford || !!info.blocked);
      interact.classList.toggle('sale', !!info.sale);
      interact.classList.toggle('denied', info.denied);
      interactBar.hidden = !!info.instant;
      interactFill.style.transform = `scaleX(${info.progress})`;
    },

    showBoutCard(card) {
      clearTimer(boutCardTimer);
      boutCardTimer = null;
      if (!card) {
        boutCard.classList.remove('show', 'overtime', 'glitch');
        delete boutCard.dataset.theme;
        return;
      }
      boutWatermark.textContent = card.code ?? '';
      boutWatermark.hidden = !card.code;
      boutEmblem.innerHTML = boutCardEmblemSvg(card.theme ?? 'overtime');
      boutBadge.textContent = card.badge ?? '';
      boutBadge.hidden = !card.badge;
      boutKicker.textContent = card.kicker ?? '';
      boutTitle.textContent = card.title ?? '';
      boutSub.textContent = card.subtitle ?? '';
      boutSub.hidden = !card.subtitle;
      boutTagline.textContent = card.tagline ?? '';
      boutTagline.hidden = !card.tagline;
      boutStamp.textContent = card.stamp ?? '';
      boutStamp.hidden = !card.stamp;
      if (card.theme) boutCard.dataset.theme = card.theme;
      else delete boutCard.dataset.theme;
      if (card.accent) boutCard.style.setProperty('--bout-accent', card.accent);
      else boutCard.style.removeProperty('--bout-accent');
      boutCard.classList.toggle('overtime', Boolean(card.overtime));
      boutCard.classList.toggle('glitch', Boolean(card.glitch));
      boutCard.classList.remove('show');
      void boutCard.offsetWidth;
      boutCard.classList.add('show');
      const seconds = card.seconds ?? 3.1;
      boutCardTimer = setTimeout(() => {
        boutCardTimer = null;
        boutCard.classList.remove('show');
      }, seconds * 1000);
    },

    setSprint(fraction, exhausted, active) {
      const rounded = Math.round(fraction * 200) / 200;
      if (rounded !== lastFraction) {
        sprintFill.style.transform = `scaleX(${rounded})`;
        sprint.setAttribute('aria-valuenow', String(Math.round(rounded * 100)));
        lastFraction = rounded;
      }
      if (exhausted !== lastExhausted) {
        sprint.classList.toggle('exhausted', exhausted);
        lastExhausted = exhausted;
      }
      if (active !== lastSprintActive) {
        sprint.classList.toggle('active', !!active);
        lastSprintActive = active;
      }
      const full = fraction >= 1 && !active;
      if (full !== lastFull) {
        sprint.classList.toggle('full', full);
        lastFull = full;
      }
    },
  };
}
