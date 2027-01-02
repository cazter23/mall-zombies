// =============================================================================
// WALL BUY (map feature kind 'wallBuy'): employee equipment station.
// Hold interact to buy the gun, or (once you own it) to refill its ammo. Prices come from
// g.pricing ('weapon' / 'ammo'). Only in an opened area, and hidden when you own it with full ammo.
// A marker for a gun that doesn't exist yet in config/weapons.ts (or has no price) is inert, and so is one for a `clawOnly` gun.
//
// feature: { kind: 'wallBuy', name, zone, weapon (config/weapons.ts id), position, normal (out of the wall) }
// =============================================================================

import * as THREE from 'three';
import { feel } from '../../config/feel.ts';
import { weapons } from '../../config/weapons.ts';
import { economy } from '../../config/economy.ts';
import { ui } from '../../config/ui.ts';
import { buildWeaponDisplay } from '../../weapons/models/index.ts';
import { createWallBuyDisplay } from '../../world/wallBuy.ts';
import type { WeaponDefinition } from '../../weapons/gunStats.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';
import type { Pricing } from '../pricing.ts';
import type { InteractionItem, InteractionsController } from '../interactions.ts';

type WallBuyWeapon = WeaponDefinition & { readonly name: string };

const weaponsById: Record<string, WallBuyWeapon | undefined> = weapons;

export interface WallBuyFeature {
  kind?: string;
  name?: string;
  zone: string;
  weapon: string;
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface WallBuyContext {
  scene: THREE.Object3D;
  map: { zones: Record<string, { open: boolean }> };
  gun: PlayerGun;
  pricing: Pricing;
  interactions: InteractionsController;
}

export function buildWallBuy(wb: WallBuyFeature, { scene, map, gun, pricing, interactions }: WallBuyContext): null {
  const def = weaponsById[wb.weapon];
  if (!def || !Object.hasOwn(economy.wallBuys, wb.weapon) || !economy.wallBuys[wb.weapon as keyof typeof economy.wallBuys]) return null; // reserved spot for a future gun
  if (def.clawOnly) return null; // GRAB-A-GUN's guns are never on a wall, whatever a map or an economy entry says
  const owned = (): boolean => gun.owns(def.id);
  const item = {
    get label() {
      return owned() ? `${def.name} ammo` : def.name;
    },
    verb: 'buy',
    get detail() {
      return owned() ? 'Refills this weapon’s magazine and reserve' : ui.weaponRoles[def.id] ?? 'Weapon requisition';
    },
    get kind() {
      return owned() ? 'ammo' : 'weapon';
    },
    id: def.id,
    get cost() {
      return owned() ? pricing.priceOf('ammo', def.id) : pricing.priceOf('weapon', def.id);
    },
    position: wb.position,
    // Only in an opened area, and not when you already have it with full ammo.
    available: () => map.zones[wb.zone].open && !(owned() && gun.weaponFor(def.id)?.isFull === true),
    use: () => gun.give(def),
  } satisfies InteractionItem;
  const display = createWallBuyDisplay({
    position: wb.position,
    normal: wb.normal,
    name: def.name,
    offer: item,
    onSale: () => pricing.discountOf(item.kind, def.id) > 0,
    gunModel: buildWeaponDisplay(def),
    cfg: feel.world.wallBuyDisplay,
  });
  display.name = 'wallBuyDisplay';
  display.userData.roomProp = true; // (it never leaves its room: room culling may skip it with the room, fx/roomCulling.js tagProps)
  scene.add(display);
  scene.userData.applyMetalSheen?.(display);
  interactions.add(item);
  return null; // nothing to tick or reset (the gun and buyables reset themselves)
}
