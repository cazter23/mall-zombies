// =============================================================================
// INTERACTIONS (buying things)
// Anything the player can buy or use by holding the interact button (F / X):
// doors now, wall buys next. Each tick it picks the buyable the player is near
// and facing, shows its prompt, and buys it once the button has been held for
// feel.interact.holdSeconds (COD-style "Hold F"). Not enough points: a red
// prompt and a "denied" buzz, nothing spent.
//
// An interactable is a plain object:
//   label        'Security Shutter'
//   verb         'open' (shown in the prompt)
//   cost         points (number)
//   title/detail optional shelf-ticket heading and explanation (strings or getters); label remains the purchase-event text
//   priceLabel   optional text instead of the number on the ticket (a free action: "Free")
//   quiet        optional: use() isn't a purchase (it opens a menu): no 'purchase' sound or event.
//                Read AFTER use(), like blocked: a feature may turn out to be a paid sale only once its use() has run.
//   blocked      optional text (string or getter): shown on the ticket instead of being bought, and refused like too few points
//   position     THREE.Vector3 the player interacts with (distance + facing are measured to it)
//   seeThrough   optional [Box3]: solids that don't block the line of sight to it (a door's own shutter)
//   available()  false once it can't be used any more (an opened door)
//   use(purchase) do the thing (points are already spent). purchase = { label, cost, kind, id }: cost is what was ACTUALLY
//                charged (after any sale or coupon), for a feature that may give it back (GRAB-A-GUN's plush). Most ignore it.
//   instant      optional: fires on the PRESS, with no hold (GRAB-A-GUN's claw drop is a timed press). Still needs a fresh press
//                while looking at it, and on controller X it never turns into a reload.
//   kind, id     optional, for the 'purchase' event ('door' / 'weapon' / 'ammo' / 'ammoCache', the thing's id);
//                read BEFORE use(), like the label (buying a gun turns its prompt into "<Gun> ammo")
//
// Reaching it takes: within feel.interact.range of the player's EYE in 3D (so a floor above or below
// is out of reach), roughly facing it, and a clear line from the eye to it (no wall or ceiling in the
// way, so a gun on the far side of a wall can't be bought through it).
//
// Controller X is both interact and reload (COD): near a buyable, holding it buys,
// a quick tap still reloads. Any button bound to both is handled that way.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../config/feel.ts';
import { bindings } from '../config/controls.ts';
import { PRICE_CATEGORIES } from './pricing.ts';
import { raycastColliders } from '../world/colliderGrid.ts';
import type { GridColliderList } from '../world/colliderGrid.ts';
import type { ActionName } from '../core/input.ts';

const DEG_TO_RAD = Math.PI / 180;

/** One line of ticket detail; `good` says whether the HUD colours it as an upside. */
export interface InteractionDetailLine {
  text: string;
  good: boolean;
  [key: string]: unknown;
}

/** The fields of a carried gun that decide whether a mod can run right now. */
export interface BusyGunState {
  isSwitching?: boolean;
  def?: { id?: string } | null;
  weapon?: {
    isReloading?: boolean;
    isBursting?: boolean;
    isCharging?: boolean;
  } | null;
}

/** What the player pays and what use() is told about it. */
export interface InteractionPurchase {
  label: string;
  cost: number;
  kind: string;
  id: string | null;
  areaId?: string;
  openedDoorIds?: string[];
}

/** A door-like use() result that announces the opened area and barriers. */
export interface InteractionAreaResult {
  areaId: string;
  openedDoorIds?: string[];
}

/** An interactable buy spot / prompt item. */
export interface InteractionItem {
  label: string;
  verb: string;
  cost: number;
  title?: string;
  detail?: string;
  detailLines?: readonly InteractionDetailLine[] | null;
  priceLabel?: string | null;
  quiet?: boolean | null;
  blocked?: string | null;
  owned?: boolean;
  free?: boolean | null;
  position: THREE.Vector3;
  seeThrough?: readonly THREE.Box3[];
  available(): boolean;
  use(purchase: InteractionPurchase): unknown;
  instant?: boolean;
  priority?: number;
  holdSeconds?: number | null;
  kind?: string;
  id?: string | null;
  pricingId?: string | null;
}

/** A live unbought price-priced item (for incentive need weighting). */
export interface InteractionBuyable {
  kind: string;
  cost: number;
}

/** The HUD's shelf-ticket view of the focused item. */
export interface InteractionPrompt {
  label: string;
  title: string;
  verb: string;
  kind: string;
  id: string | null;
  pricingId: string | null;
  detail: string;
  detailLines: readonly InteractionDetailLine[] | null;
  owned: boolean;
  free: boolean | null;
  priceLabel: string | null;
  instant: boolean;
  blocked: string | null;
  shortfall: number;
  cost: number;
  canAfford: boolean;
  progress: number;
  denied: boolean;
  sale?: boolean;
  originalCost?: number;
}

/** A solid box the interaction sight ray tests. */
export interface InteractionCollider extends THREE.Box3 {
  ignoreShots?: boolean;
}

/** The input fields the interaction system reads. */
export interface InteractionInput {
  pressed: Set<string>;
  isDown(code: string): boolean;
  actionDown(action: ActionName): boolean;
  consumeAction(action: ActionName): boolean;
}

/** The player fields the interaction system reads. */
export interface InteractionPlayer {
  position: THREE.Vector3;
  yaw: number;
  eyeHeight?: number;
}

/** The wallet fields the interaction system reads. */
export interface InteractionWallet {
  points: number;
  spend(cost: number): boolean;
  canAfford(cost: number): boolean;
}

/** The sound system the interaction system calls. */
export interface InteractionSound {
  play(name: string): unknown;
}

/** Options supplied to createInteractions. */
export interface InteractionsOptions {
  input: InteractionInput;
  player: InteractionPlayer;
  wallet: InteractionWallet;
  sound?: InteractionSound | null;
  onReloadTap?: (() => void) | null;
  onPurchase?: ((purchase: InteractionPurchase) => void) | null;
  colliders?: readonly InteractionCollider[];
}

/** The buying controller returned by createInteractions. */
export interface InteractionsController {
  add(item: InteractionItem): InteractionItem;
  remove(item: InteractionItem): void;
  buyables(): InteractionBuyable[];
  readonly prompt: InteractionPrompt | null;
  update(dt: number): void;
  reset(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAreaResult(value: unknown): value is InteractionAreaResult {
  return isRecord(value) && typeof value.areaId === 'string' && value.areaId.length > 0;
}

/** Why a gun-modifying interaction can't run right now (null = ready). Pass `weaponId` when only that gun matters (GRAB-A-GUN refurbish). */
export function gunBusyReason(gun: BusyGunState | null | undefined, weaponId: string | null = null): string | null {
  if (!gun) return null;
  if (gun.isSwitching) return 'Busy · Finish switching weapons first';
  if (weaponId !== null && gun.def?.id !== weaponId) return null;
  if (gun.weapon?.isReloading) return 'Busy · Finish reloading first';
  if (gun.weapon?.isBursting) return 'Busy · Finish firing first';
  if (gun.weapon?.isCharging) return 'Busy · Finish charging first';
  return null;
}
const eye = new THREE.Vector3();
const toItem = new THREE.Vector3();
const sightRay = new THREE.Ray();

export function createInteractions({
  input,
  player,
  wallet,
  sound = null,
  onReloadTap = null,
  onPurchase = null,
  colliders = [],
}: InteractionsOptions): InteractionsController {
  const cfg = feel.interact;
  const items: InteractionItem[] = [];
  // Buttons bound to both interact and reload (controller X): tap = reload, hold = buy.
  const sharedCodes = bindings.interact.filter((code) => bindings.reload.includes(code));

  let focused: InteractionItem | null = null; // the interactable the prompt is about, or null
  let holdTime = 0; // seconds the button has been held for the focused item
  let armed = false; // the hold started while looking at it (walking up while holding doesn't buy)
  let sharedHeld = false; // a shared (interact + reload) button press is being watched
  let sharedUsed = false; // ...and it already bought (or tried to buy) something
  let deniedTimer = 0; // > 0: show the "not enough points" state

  // Is there nothing solid between the player's eye and the item? (Low counters etc. count: only
  // boxes the ray really crosses. Invisible walk-blockers that bullets ignore don't.)
  function hasClearLine(item: InteractionItem): boolean {
    toItem.subVectors(item.position, eye);
    const d = toItem.length();
    const maxDist = d - 0.05;
    if (maxDist <= 0) return true;
    sightRay.set(eye, toItem.divideScalar(d));
    const seeThrough = item.seeThrough;
    return !raycastColliders(colliders as GridColliderList, sightRay, maxDist, null, {
      ignoreShots: true,
      skipContainingOrigin: true,
      anyHit: true,
      skipBox: seeThrough?.length ? (box) => seeThrough.includes(box) : null,
    });
  }

  // Is this item within reach, roughly in front of the player, and in plain sight?
  function canReach(item: InteractionItem): boolean {
    eye.set(player.position.x, player.position.y + (player.eyeHeight ?? feel.player.eyeHeight), player.position.z);
    if (eye.distanceTo(item.position) > cfg.range) return false;
    const dx = item.position.x - player.position.x;
    const dz = item.position.z - player.position.z;
    const d = Math.hypot(dx, dz);
    if (d >= cfg.facingFreeDistance) {
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      if ((dx * fx + dz * fz) / d < Math.cos(cfg.maxAngleDegrees * DEG_TO_RAD)) return false;
    }
    return hasClearLine(item);
  }

  // Nearest reachable, still-available item.
  function findFocus(): InteractionItem | null {
    let best: InteractionItem | null = null;
    let bestD = Infinity;
    for (const item of items) {
      if (!item.available() || !canReach(item)) continue;
      const d = Math.hypot(item.position.x - player.position.x, item.position.z - player.position.z);
      if (!best || (item.priority ?? 0) > (best.priority ?? 0) || ((item.priority ?? 0) === (best.priority ?? 0) && d < bestD)) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  function tryBuy(item: InteractionItem): void {
    if (item.blocked) {
      deniedTimer = cfg.deniedSeconds;
      if (sound) sound.play('denied');
      return;
    }
    // What is being bought, as it is NOW (use() can change it: a bought gun's prompt becomes its ammo, an owned rack becomes free/quiet).
    const purchase: InteractionPurchase = { label: item.label, cost: item.cost, kind: item.kind ?? 'other', id: item.id ?? null };
    if (wallet.spend(purchase.cost)) {
      const result = item.use(purchase);
      if (isAreaResult(result)) {
        purchase.areaId = result.areaId;
        purchase.openedDoorIds = result.openedDoorIds;
      }
      const quiet = Boolean(item.quiet); // after use(): the Returns Desk records whether this use was its paid ammo sale
      if (!quiet && sound) sound.play('purchase');
      if (!quiet && onPurchase) onPurchase(purchase);
    } else {
      deniedTimer = cfg.deniedSeconds;
      if (sound) sound.play('denied');
    }
  }

  return {
    add(item) {
      items.push(item);
      return item;
    },

    remove(item) {
      const index = items.indexOf(item);
      if (index !== -1) items.splice(index, 1);
      if (focused === item) { focused = null; holdTime = 0; armed = false; }
    },

    // Live unbought point-priced items (read-only snapshot for incentive need weighting).
    buyables() {
      const list: InteractionBuyable[] = [];
      for (const item of items) {
        if (!item.available() || item.quiet || item.blocked || item.owned) continue;
        const kind = item.kind;
        if (!kind || !PRICE_CATEGORIES.some((category) => category === kind)) continue;
        const cost = item.cost;
        if (typeof cost === 'number' && Number.isFinite(cost) && cost > 0) list.push({ kind, cost });
      }
      return list;
    },

    // HUD ticket: null, or label/title/detail, kind/id, live cost/shortfall, canAfford, progress 0..1, denied.
    get prompt() {
      // Buying or switching guns can invalidate focus after this tick's interaction update.
      // Recheck before reading dynamic prices (the final tier has no next price).
      if (!focused || !focused.available()) return null;
      return {
        label: focused.label,
        title: focused.title ?? focused.label,
        verb: focused.verb,
        kind: focused.kind ?? 'other', // 'door' | 'weapon' | ... (a pricing category when it is one)
        id: focused.id ?? null,
        pricingId: focused.pricingId ?? focused.id ?? null,
        detail: focused.detail ?? '',
        detailLines: focused.detailLines ?? null, // optional [{ text, good }]: which detail terms are upsides (the Wardrobe)
        owned: focused.owned ?? false,
        free: focused.free ?? null,
        priceLabel: focused.priceLabel ?? null, // shown instead of the number ("Free")
        instant: focused.instant ?? false, // a press, not a hold
        blocked: focused.blocked ?? null,
        shortfall: Math.max(0, focused.cost - wallet.points),
        cost: focused.cost,
        canAfford: wallet.canAfford(focused.cost),
        progress: armed ? Math.min(1, holdTime / (focused.holdSeconds ?? cfg.holdSeconds)) : 0,
        denied: deniedTimer > 0,
      };
    },

    // Fixed tick, after the player moves and before the gun (it may swallow a shared reload press).
    update(dt) {
      deniedTimer = Math.max(0, deniedTimer - dt);
      const next = findFocus();
      if (next !== focused) {
        focused = next;
        holdTime = 0;
        armed = false;
      }

      // A shared button (controller X) pressed near a buyable: hide the press from the gun for now.
      // If it's let go before a purchase goes through, it was a reload tap after all.
      let sharedPressedNow = false;
      if (focused && sharedCodes.some((code) => input.pressed.has(code))) {
        for (const code of sharedCodes) input.pressed.delete(code);
        sharedHeld = true;
        sharedUsed = false;
        sharedPressedNow = true;
      }
      if (sharedHeld && !sharedCodes.some((code) => input.isDown(code))) {
        sharedHeld = false;
        if (!sharedUsed && onReloadTap) onReloadTap();
      }

      // Nothing to buy: leave the presses alone (controller X must still reach the gun as reload).
      if (!focused) return;

      const pressedNow = input.consumeAction('interact') || sharedPressedNow;
      // An instant item: the fresh press itself is the purchase (no hold, no progress bar). On a shared button (controller X)
      // it counts as used, so letting go doesn't reload.
      if (focused.instant) {
        armed = false;
        holdTime = 0;
        if (pressedNow) {
          tryBuy(focused);
          if (sharedHeld) sharedUsed = true;
        }
        return;
      }
      if (pressedNow) armed = true;
      if (armed && input.actionDown('interact')) {
        holdTime += dt;
        if (holdTime >= (focused.holdSeconds ?? cfg.holdSeconds)) {
          tryBuy(focused);
          if (sharedHeld) sharedUsed = true; // this press bought something: no reload on release
          armed = false; // let go and press again to retry
          holdTime = 0;
        }
      } else {
        armed = false;
        holdTime = 0;
      }
    },

    reset() {
      focused = null;
      holdTime = 0;
      armed = false;
      sharedHeld = false;
      sharedUsed = false;
      deniedTimer = 0;
    },
  };
}
