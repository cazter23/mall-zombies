// =============================================================================
// UPGRADE DESK (map feature kind 'upgradeDesk'): Customer Service. Hold the interact button at the counter
// to buy what game/warranty.js offers for the gun in your hand: normally the NEXT Extended Warranty tier (config/upgrades.ts)
// Standard -> Deluxe -> Premium -> Platinum, then Warranty Renewals; or, when a replaced gun left a warranty on file, moving it onto this
// gun for a share of its price. Prices come from g.pricing ('tier'). No prompt while switching guns, on the loaner, before its area is open,
// or once nothing is left to sell. Buying does NOT refill ammo: the bigger magazine fills on the next reload or ammo buy.
// The desk's body is map geometry (mall/props.js serviceDesk).
// Two more windows share the counter: Sharpening (the box cutter tiers, meleeDeskItem) on one side and SECOND CHANCE on the other
// (secondChanceItem: the one self-revive per run, game/secondChance.js, g.pricing 'secondChance').
//
// feature: { kind: 'upgradeDesk', name, zone, position (the buy spot), normal, meleePosition, secondChancePosition }
// =============================================================================

import * as THREE from 'three';
import { renewalLines, tierById, tierLines, tierOf } from '../../weapons/upgrades.ts';
import { gunBusyReason } from '../interactions.ts';
import type { InteractionDetailLine, InteractionItem, InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';
import type { WarrantyController, WarrantyOffer } from '../warranty.ts';
import type { SecondChanceController } from '../secondChance.ts';

export interface UpgradeDeskFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  secondChancePosition?: THREE.Vector3 | null;
}

export interface UpgradeDeskContext {
  map: { zones: Record<string, { open: boolean }> };
  player: { position: THREE.Vector3 };
  gun: PlayerGun;
  pricing: Pricing;
  interactions: InteractionsController;
  warranty: Pick<WarrantyController, 'offer' | 'accept'>;
  secondChance: Pick<SecondChanceController, 'status' | 'buy'>;
}

type OfferLike =
  | { kind: 'transfer'; tier: string; pricingId?: string }
  | { kind: 'tier'; tier: string; pricingId?: string }
  | { kind: 'renewal'; count: number; pricingId?: string };

export function buildUpgradeDesk(desk: UpgradeDeskFeature, { map, player, gun, pricing, interactions, warranty, secondChance }: UpgradeDeskContext): null {
  interactions.add(upgradeDeskItem({ desk, zones: map.zones, gun, pricing, warranty }));
  const secondChancePosition = desk.secondChancePosition;
  if (secondChancePosition) {
    interactions.add(secondChanceItem({ desk: { zone: desk.zone, position: desk.position, secondChancePosition }, zones: map.zones, player, pricing, secondChance }));
  }
  return null; // nothing to tick or reset (gun upgrades live on the carried guns, Second Chance in game/secondChance.js)
}

/** What the offer is called: 'Deluxe', 'Renewal 2', 'Premium (on file)'. */
const nameOf = (offer: OfferLike): string => (offer.kind === 'renewal' ? `Renewal ${offer.count}` : offer.kind === 'transfer' ? `${tierById(offer.tier).name} (on file)` : tierById(offer.tier).name);

/** What the offer does, in words (config/upgrades.ts `lines`): a tier, a renewal, or the tier on file being moved. */
const linesOf = (offer: OfferLike) => (offer.kind === 'renewal' ? renewalLines() : tierLines(offer.tier));

export interface UpgradeDeskItemOptions {
  desk: { zone: string; position: THREE.Vector3 };
  zones: Record<string, { open: boolean }>;
  gun: PlayerGun;
  pricing: Pricing;
  warranty: Pick<WarrantyController, 'offer' | 'accept'>;
}

export function upgradeDeskItem({ desk, zones, gun, pricing, warranty }: UpgradeDeskItemOptions): InteractionItem {
  const offer = (): WarrantyOffer | null => warranty.offer(gun.def.id);
  const shown = (): OfferLike => offer() ?? { kind: 'tier', tier: 'platinum' }; // (the label while nothing is for sale)
  const mods = () => gun.modsFor(gun.def.id) ?? [];
  return {
    get label() {
      return `${gun.def.name} → ${nameOf(shown())}`;
    },
    verb: 'upgrade',
    get title() {
      const now = tierById(tierOf(mods())).name;
      return shown().kind === 'transfer' ? `Move your ${nameOf(shown())} warranty here` : `${now} → ${nameOf(shown())}`;
    },
    get detail() {
      const o = shown();
      const words = linesOf(o).map((line) => line.text);
      return `${tierById(tierOf(mods())).name} → ${nameOf(o)} warranty · ${words.length ? words.join(' · ') : 'Keeps your warranty'} · Ammo not included`;
    },
    get detailLines(): readonly InteractionDetailLine[] {
      return linesOf(shown()).map(({ text, good }): InteractionDetailLine => ({ text, good }));
    }, // (the HUD colours each line)
    kind: 'tier',
    get id() {
      return offer()?.pricingId ?? null; // what is being bought, for pricing
    },
    get cost() {
      return pricing.priceOf('tier', offer()?.pricingId);
    },
    get blocked() { return gunBusyReason(gun); },
    position: desk.position,
    available: () => zones[desk.zone].open && !gun.isSwitching && !gun.isLoaner && offer() !== null,
    use: () => {
      const current = offer();
      if (current) warranty.accept(gun.def.id, current);
    },
  };
}

/**
 * The desk's Second Chance window (game/secondChance.js), priced through g.pricing ('secondChance'). The ticket stays up once
 * bought or used and says why it can't be bought again (a refusal, nothing spent), so the one-per-run limit is never a mystery.
 */
export function secondChanceItem({ desk, zones, player, pricing, secondChance }: {
  desk: { zone: string; position: THREE.Vector3; secondChancePosition: THREE.Vector3 };
  zones: Record<string, { open: boolean }>;
  player: { position: THREE.Vector3 };
  pricing: Pricing;
  secondChance: Pick<SecondChanceController, 'status' | 'buy'>;
}): InteractionItem {
  return {
    label: 'Second Chance',
    verb: 'buy',
    detail: 'Automatically revives you once this run',
    kind: 'secondChance',
    get cost() {
      return pricing.priceOf('secondChance');
    },
    get blocked() {
      if (secondChance.status === 'held') return 'Already held';
      return secondChance.status === 'used' ? 'Used this run' : null;
    },
    position: desk.secondChancePosition,
    // Only on its own side of the booth: when the gun window has nothing to offer (a loaner in hand, mid switch), this ticket
    // must not take over the middle of the counter.
    available: () => zones[desk.zone].open
      && player.position.distanceToSquared(desk.secondChancePosition) < player.position.distanceToSquared(desk.position),
    use: () => secondChance.buy(),
  };
}
