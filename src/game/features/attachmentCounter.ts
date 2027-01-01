// =============================================================================
// ATTACHMENT COUNTER (map feature kind 'attachmentCounter'): one attachment on a store's counter
// (config/upgrades.ts). Hold the interact button in front of it to fit it to the gun in your hand, price from
// g.pricing ('attachment'). First purchase unlocks free refits across compatible guns for the run.
// Replaces the gun's current slot. No prompt while its area is
// closed, while switching/reloading/bursting/charging, if already fitted, or if ineffective (the Extended
// Nozzle on the Nail Gun). The counter itself is map geometry (mall/props.js attachmentDisplay).
//
// feature: { kind: 'attachmentCounter', name, zone, attachment (id), position (the buy spot), normal }
// =============================================================================

import * as THREE from 'three';
import { upgrades } from '../../config/upgrades.ts';
import { attachmentById, attachmentFits, attachmentLines, attachmentsOf, withAttachment } from '../../weapons/upgrades.ts';
import { gunBusyReason } from '../interactions.ts';
import type { InteractionDetailLine, InteractionItem, InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';

export interface AttachmentCounterFeature {
  kind?: string;
  name?: string;
  zone: string;
  attachment: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
}

export interface AttachmentCounterContext {
  map: { zones: Record<string, { open: boolean }> };
  gun: PlayerGun;
  pricing: Pricing;
  interactions: InteractionsController;
}

const inventories = new WeakMap<object, Set<string>>();
function inventoryFor(gun: object): Set<string> {
  let inventory = inventories.get(gun);
  if (!inventory) {
    inventory = new Set<string>();
    inventories.set(gun, inventory);
  }
  return inventory;
}
export const ownsAttachment = (gun: object, id: string): boolean => inventoryFor(gun).has(id);
/** Count an attachment as owned for the run (free refits), as if bought here: GRAB-A-GUN's Refurbished prizes. */
export const unlockAttachment = (gun: object, id: string): void => { inventoryFor(gun).add(id); };
/** Save & Quit (game/saveGame.ts): the attachments owned this run, as a list. */
export const ownedAttachments = (gun: object): string[] => [...inventoryFor(gun)];

export function buildAttachmentCounter(spot: AttachmentCounterFeature, { map, gun, pricing, interactions }: AttachmentCounterContext): { reset(): void } {
  interactions.add(attachmentCounterItem({ spot, zones: map.zones, gun, pricing }));
  return { reset() { inventoryFor(gun).clear(); } };
}

export interface AttachmentCounterItemOptions {
  spot: { zone: string; attachment: string; position: THREE.Vector3 };
  zones: Record<string, { open: boolean }>;
  gun: PlayerGun;
  pricing: Pricing;
}

export function attachmentCounterItem({ spot, zones, gun, pricing }: AttachmentCounterItemOptions): InteractionItem {
  const id = spot.attachment;
  const attachment = attachmentById(id);
  const owned = inventoryFor(gun);
  const mods = () => gun.modsFor(gun.def.id) ?? [];
  const fitted = (): boolean => attachmentsOf(mods())[attachment.slot] === id;
  return {
    get label() {
      return `${attachment.name} on the ${gun.def.name}`;
    },
    get verb() { return owned.has(id) ? 'refit' : 'fit'; },
    get owned() { return owned.has(id); },
    title: attachment.name,
    get detail() {
      const current = attachmentsOf(mods())[attachment.slot];
      return `${owned.has(id) ? 'Owned this run · Free refit' : 'Unlocks for this run'} · ${current ? `Replaces ${attachmentById(current).name}` : `${upgrades.attachmentSlots[attachment.slot].name} slot`} · ${attachmentLines(id).map((line) => line.text).join(' · ')}`;
    },
    get detailLines(): readonly InteractionDetailLine[] {
      return attachmentLines(id).map(({ text, good }): InteractionDetailLine => ({ text, good }));
    }, // (the HUD colours each upside and downside)
    kind: 'attachment',
    id,
    get cost() {
      return owned.has(id) ? 0 : pricing.priceOf('attachment', id);
    },
    get blocked() { return gunBusyReason(gun); },
    position: spot.position,
    available: () => zones[spot.zone].open && !gun.isLoaner && attachmentFits(gun.def.base, id) && !fitted(),
    use: () => {
      const gunId = gun.def.id;
      gun.setMods(gunId, withAttachment(gun.def.base, mods(), id));
      owned.add(id);
    },
  };
}
