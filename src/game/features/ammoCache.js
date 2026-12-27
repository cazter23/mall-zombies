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
//   buildAmmoCache(feature, ctx)   registers the buyable (game/features/index.js calls this)
//   ammoCacheItem({ cache, zones, gun, price }) -> an item for interactions.add()
//     cache  { zone, position }       the feature
//     zones  the map's zone table     { [zoneId]: { open } }
//     gun    the player's loadout     (gun.def.name, gun.weapon.isFull / refill())
//     price  points (a number, or a function returning one)
// =============================================================================

import { closingTime } from '../../config/closingTime.js';

const isReturnsGun = (gun) => gun.def.id === closingTime.returnsDesk.weaponId;
const returnsOnly = (gun, sealed = false) => !sealed && isReturnsGun(gun);

export function buildAmmoCache(cache, { map, gun, pricing, interactions, state = null }) {
  const sealed = () => Boolean(map.areaUnlocks?.sealed);
  const locked = () => Boolean(state?.machineLockdown);
  const price = () => (isReturnsGun(gun) ? pricing.priceOf('closing', 'returnsAmmo') : pricing.priceOf('ammoCache', gun.def.id));
  const onSale = () => (isReturnsGun(gun) ? pricing.discountOf('closing', 'returnsAmmo') : pricing.discountOf('ammoCache', gun.def.id)) > 0;
  interactions.add(ammoCacheItem({ cache, zones: map.zones, gun, price, sealed, locked }));
  if (!cache.screen) return null;
  const refresh = () => cache.screen.show(ammoScreenText({ gun, price: price(), sale: onSale(), sealed: sealed(), locked: locked() }));
  refresh();
  return { update: refresh, reset: refresh }; // (features tick only while playing: the screen is cheap, it only redraws on a change)
}

// What the machine's screen says: the gun in hand, its ammo, and either FULL or the price.
export function ammoScreenText({ gun, price, sale = false, sealed = false, locked = false }) {
  const w = gun.weapon;
  const name = gun.def.name.toUpperCase();
  if (locked) return { title: name, line: 'LOCKDOWN', note: 'Loss Prevention', tone: '#ff5d6c' };
  if (returnsOnly(gun, sealed)) return { title: name, ...closingTime.returnsDesk.screen };
  if (w.isFull) return { title: name, line: 'FULL', note: `${w.magazine} / ${w.reserve}`, tone: '#7dffb0' };
  return { title: name, line: `${price} PTS`, note: `${w.magazine} / ${w.reserve}${sale ? '  SALE' : ''}`, tone: sale ? '#ffd23f' : '#ff9f43' };
}

export function ammoCacheItem({ cache, zones, gun, price, sealed = false, locked = false }) {
  const isSealed = () => (typeof sealed === 'function' ? sealed() : Boolean(sealed));
  const isLocked = () => (typeof locked === 'function' ? locked() : Boolean(locked));
  return {
    get label() {
      return `Ammo · ${gun.def.name}`; // shows which gun it's for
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
