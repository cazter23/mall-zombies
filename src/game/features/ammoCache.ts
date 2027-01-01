// =============================================================================
// AMMO CACHE (map feature kind 'ammoCache'): the RESTOCK-O-MATIC vending machine (its body is map geometry,
// mall/restockMachine.js). Hold the interact button next to it to refill the gun in your hand
// (magazine + reserve, any gun, including the staple gun that has no wall buy) for one flat price
// (g.pricing 'ammoCache'). Only works once its area is open, and not when the gun in hand is already full.
//
// feature: { kind: 'ammoCache', name, zone, position (the buy spot), normal, screen? }
//   screen (optional): the machine's live display ({ show({ title, line, note, tone }) }): this feature keeps it
//   showing the gun in your hand, its ammo and the price (only redrawn when the words change).
//
//   buildAmmoCache(feature, ctx)   registers the buyable (game/features/index.ts calls this)
//   ammoCacheItem({ cache, zones, gun, price }) -> an item for interactions.add()
//     cache  { zone, position }       the feature
//     zones  the map's zone table     { [zoneId]: { open } }
//     gun    the player's loadout     (gun.def.name, gun.weapon.isFull / refill())
//     price  points (a number, or a function returning one)
// =============================================================================

import * as THREE from 'three';
import { closingTime } from '../../config/closingTime.ts';
import type { Pricing } from '../pricing.ts';
import type { InteractionItem, InteractionsController } from '../interactions.ts';

export interface AmmoScreenText {
  title: string;
  line: string;
  note: string;
  tone: string;
}

export interface AmmoCacheScreen {
  show(text: AmmoScreenText): void;
}

export interface AmmoCacheWeapon {
  readonly isFull: boolean;
  readonly magazine: number;
  readonly reserve: number;
  refill(): void;
}

export interface AmmoCacheGun {
  readonly def: { readonly id: string; readonly name?: string };
  readonly weapon: AmmoCacheWeapon;
}

const gunName = (gun: AmmoCacheGun): string => gun.def.name ?? gun.def.id;

export interface AmmoCacheFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  screen?: AmmoCacheScreen | null;
  arena?: string;
}

export interface AmmoCacheState {
  machineLockdown?: boolean;
}

export interface AmmoCacheContext {
  map: {
    zones: Record<string, { open: boolean }>;
    areaUnlocks?: { readonly sealed?: boolean } | null;
  };
  gun: AmmoCacheGun;
  pricing: Pricing;
  interactions: InteractionsController;
  state?: AmmoCacheState | null;
}

const isReturnsGun = (gun: AmmoCacheGun): boolean => gun.def.id === closingTime.returnsDesk.weaponId;
const returnsOnly = (gun: AmmoCacheGun, sealed = false): boolean => !sealed && isReturnsGun(gun);

export function buildAmmoCache(cache: AmmoCacheFeature, { map, gun, pricing, interactions, state = null }: AmmoCacheContext): { update(): void; reset(): void } | null {
  const sealed = (): boolean => Boolean(map.areaUnlocks?.sealed);
  const locked = (): boolean => Boolean(state?.machineLockdown);
  const price = (): number => (isReturnsGun(gun) ? pricing.priceOf('closing', 'returnsAmmo') : pricing.priceOf('ammoCache', gun.def.id));
  const onSale = (): boolean => (isReturnsGun(gun) ? pricing.discountOf('closing', 'returnsAmmo') : pricing.discountOf('ammoCache', gun.def.id)) > 0;
  interactions.add(ammoCacheItem({ cache, zones: map.zones, gun, price, sealed, locked }));
  if (!cache.screen) return null;
  const screen = cache.screen;
  const refresh = (): void => screen.show(ammoScreenText({ gun, price: price(), sale: onSale(), sealed: sealed(), locked: locked() }));
  refresh();
  return { update: refresh, reset: refresh }; // (features tick only while playing: the screen is cheap, it only redraws on a change)
}

// What the machine's screen says: the gun in hand, its ammo, and either FULL or the price.
export function ammoScreenText({ gun, price, sale = false, sealed = false, locked = false }: { gun: AmmoCacheGun; price: number; sale?: boolean; sealed?: boolean; locked?: boolean }): AmmoScreenText {
  const w = gun.weapon;
  const name = gunName(gun).toUpperCase();
  if (locked) return { title: name, line: 'LOCKDOWN', note: 'Loss Prevention', tone: '#ff5d6c' };
  if (returnsOnly(gun, sealed)) return { title: name, ...closingTime.returnsDesk.screen };
  if (w.isFull) return { title: name, line: 'FULL', note: `${w.magazine} / ${w.reserve}`, tone: '#7dffb0' };
  return { title: name, line: `${price} PTS`, note: `${w.magazine} / ${w.reserve}${sale ? '  SALE' : ''}`, tone: sale ? '#ffd23f' : '#ff9f43' };
}

export interface AmmoCacheItemOptions {
  cache: { zone: string; position: THREE.Vector3 };
  zones: Record<string, { open: boolean }>;
  gun: AmmoCacheGun;
  price: number | (() => number);
  sealed?: boolean | (() => boolean);
  locked?: boolean | (() => boolean);
}

export function ammoCacheItem({ cache, zones, gun, price, sealed = false, locked = false }: AmmoCacheItemOptions): InteractionItem {
  const isSealed = (): boolean => (typeof sealed === 'function' ? sealed() : Boolean(sealed));
  const isLocked = (): boolean => (typeof locked === 'function' ? locked() : Boolean(locked));
  return {
    get label() {
      return `Ammo · ${gunName(gun)}`; // shows which gun it's for
    },
    get blocked() {
      if (isLocked()) return 'Locked down by Loss Prevention';
      return returnsOnly(gun, isSealed()) ? closingTime.returnsDesk.redirect : null;
    },
    get priceLabel() {
      if (isLocked()) return 'LOCKED';
      return returnsOnly(gun, isSealed()) ? closingTime.returnsDesk.name : null;
    },
    verb: 'buy',
    detail: 'Refills the held weapon’s magazine and reserve',
    kind: 'ammoCache',
    get id() {
      return gun.def.id; // the gun being refilled
    },
    get cost() {
      return typeof price === 'function' ? price() : price;
    },
    position: cache.position,
    available: () => zones[cache.zone].open && (isLocked() || returnsOnly(gun, isSealed()) || !gun.weapon.isFull),
    use: () => gun.weapon.refill(),
  };
}
