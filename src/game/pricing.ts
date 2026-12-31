// =============================================================================
// PRICING: the one place a price is decided (createGame makes one: g.pricing).
// Base prices live in config/economy.ts; this applies any active discount on top (Flash Sales:
// "25-50% off one category"), so every buyable shows and charges the same, current price.
//
//   priceOf('door', areaId)        economy.doors[areaId] (destination, independent of entrance)
//   priceOf('weapon', gunId)       economy.wallBuys[gunId].weapon
//   priceOf('ammo', gunId)         economy.wallBuys[gunId].ammo
//   priceOf('ammoCache')           economy.ammoCache.price
//   priceOf('secondChance')        economy.secondChance.price
//   priceOf('tier', tierId)        economy.upgrades.tiers[tierId] (Extended Warranty: deluxe / premium / platinum)
//   priceOf('melee', tierId)       economy.upgrades.melee[tierId] (box cutter tiers: sharpened / pro)
//   priceOf('attachment', id)     economy.upgrades.attachments[id]
//   priceOf('wardrobe', id)      economy.wardrobe[id]
//   priceOf('wearOMatic', id)    economy.wardrobe[id] x economy.wearOMatic.markup (the arenas' WEAR-O-MATIC)
//   priceOf('claw', 'grab')        economy.claw.grab (GRAB-A-GUN; the Discount Code excludes this category: config/bosses.ts)
//   priceOf('closing', id)       economy.closing[id] (closing duties)
//   basePriceOf(category, id)      original shelf price before a discount (same validation/source)
//   setDiscount(category, 0.25)    25% off everything in that category (0 = none); rounded to the nearest
//                                  economy.discountRoundTo (10)
//   setItemDiscount(category, id, 0.7)  70% off that ONE id (a Doorbuster: game/flashSales.js); 0 = none. The bigger of
//                                  the category's and the item's discount applies, then the coupon and voucher as always
//   discountOf(category, id?)      the discount in force (with an id: the bigger of category and item); itemDiscountOf
//   reset()                        no discounts (a new run)
// An unknown category or id is an error (a typo shouldn't make something free).
// =============================================================================

import { economy } from '../config/economy.ts';
import type { WallBuyConfig } from '../config/economy.ts';
import { upgrades } from '../config/upgrades.js';
import type { BossVoucherConfig } from '../config/bosses.ts';

export type PriceCategory =
  | 'door'
  | 'weapon'
  | 'ammo'
  | 'ammoCache'
  | 'tier'
  | 'workshop'
  | 'attachment'
  | 'wardrobe'
  | 'wearOMatic'
  | 'claw'
  | 'kiosk'
  | 'closing'
  | 'hazard'
  | 'secondChance';

/** A category or per-item discount (fraction off, 0..1). */
export interface PriceDiscount {
  category: PriceCategory;
  id?: string;
  fraction: number;
}

/** A boss voucher applied after categories, coupons and item discounts. */
export type PriceVoucher = Pick<BossVoucherConfig, 'fraction' | 'pointsInstead'> & Partial<Omit<BossVoucherConfig, 'fraction' | 'pointsInstead'>>;

/** The Employee Discount coupon, applied after category sales. */
export interface PriceCoupon {
  fraction: number;
  maxSaving: number;
}

/** Callbacks configuring how a held voucher expires and pays out. */
export interface VoucherOptions {
  eligible?: (voucher: PriceVoucher) => boolean;
  onPoints?: (points: number) => void;
}

/** Options supplied to createPricing. */
export interface PricingOptions {
  getPriceMultiplier?: () => number;
}

/** Plain-data pricing state saved by Save & Quit. */
export interface PricingSnapshot {
  discounts: [string, number][];
  itemDiscounts?: [string, [string, number][]][];
  voucher: PriceVoucher | null;
}

/** Every price the player pays, with discounts, coupons and vouchers applied. */
export interface Pricing {
  readonly voucher: PriceVoucher | null;
  isVoucherMapEligible?: (voucher: PriceVoucher) => boolean;
  clearVoucher(): void;
  configureVouchers(options: VoucherOptions): void;
  setVoucher(value: PriceVoucher): boolean;
  spendVoucher(category: string, id?: string | null, paid?: number): void;
  update(): void;
  basePriceOf(category: string, id?: string | null): number;
  priceOf(category: string, id?: string | null): number;
  setCoupon(value: PriceCoupon): void;
  clearCoupon(): void;
  setDiscount(category: string, fraction: number): void;
  setItemDiscount(category: string, id: string, fraction: number): void;
  itemDiscountOf(category: string, id?: string | null): number;
  discountOf(category: string, id?: string | null): number;
  serialize(): PricingSnapshot;
  restore(data: PricingSnapshot): void;
  reset(): void;
}

type BasePriceFn = (id: string | null | undefined) => number | undefined;

function ownValue<T>(record: object, id: string | null | undefined): T | undefined {
  if (id == null || !Object.hasOwn(record, id)) return undefined;
  return (record as Record<string, T>)[id];
}

const BASE: Record<PriceCategory, BasePriceFn> = {
  door: (id) => ownValue<number>(economy.doors, id),
  weapon: (id) => ownValue<WallBuyConfig>(economy.wallBuys, id)?.weapon,
  ammo: (id) => ownValue<WallBuyConfig>(economy.wallBuys, id)?.ammo,
  ammoCache: (id) => {
    const wallBuy = ownValue<WallBuyConfig>(economy.wallBuys, id);
    return id && wallBuy
      ? Math.round((wallBuy.ammo * economy.ammoCache.markup) / economy.discountRoundTo) * economy.discountRoundTo
      : economy.ammoCache.price;
  },
  // A tier ('deluxe'), a Warranty Renewal ('renewal1'..), or moving a warranty on file onto the gun in hand ('transfer:premium': a share of that tier's price).
  tier: (id) => {
    const tier = ownValue<number>(economy.upgrades.tiers, id);
    if (tier !== undefined) return tier;
    const renewal = /^renewal(\d+)$/.exec(id ?? '');
    if (renewal) return economy.upgrades.renewals[Number(renewal[1]) - 1];
    const transfer = /^transfer:(\w+)$/.exec(id ?? '');
    if (transfer) {
      const transferTier = ownValue<number>(economy.upgrades.tiers, transfer[1]);
      if (transferTier !== undefined) return Math.round(transferTier * upgrades.transfer.feeFraction);
    }
    return undefined;
  },
  workshop: (id) => ownValue<number>(economy.upgrades.workshop, id),
  attachment: (id) => ownValue<number>(economy.upgrades.attachments, id),
  wardrobe: (id) => ownValue<number>(economy.wardrobe, id),
  // The WEAR-O-MATIC (arena survival): the same item's shelf price plus the convenience fee.
  wearOMatic: (id) => {
    const price = ownValue<number>(economy.wardrobe, id);
    return price !== undefined
      ? Math.round((price * economy.wearOMatic.markup) / economy.discountRoundTo) * economy.discountRoundTo
      : undefined;
  },
  claw: (id) => ownValue<number>(economy.claw, id), // GRAB-A-GUN ('grab': the pay step only)
  kiosk: (id) => ownValue<number>(economy.kiosk, id),
  closing: (id) => ownValue<number>(economy.closing, id),
  hazard: (id) => ownValue<number>(economy.hazards, id), // Environmental hazards (config/hazards.js)
  secondChance: () => economy.secondChance.price,
};

export const PRICE_CATEGORIES: readonly PriceCategory[] = Object.keys(BASE) as PriceCategory[];

export function createPricing({ getPriceMultiplier = () => 1 }: PricingOptions = {}): Pricing {
  const discounts = new Map<string, number>(); // category -> fraction off (0..1)
  const itemDiscounts = new Map<string, Map<string, number>>(); // category -> Map(id -> fraction off (0..1))
  let voucher: PriceVoucher | null = null;
  let voucherOptions: VoucherOptions = {};
  let coupon: PriceCoupon | null = null; // One employee coupon, applied after category sales.

  function check(category: string): asserts category is PriceCategory {
    if (!Object.hasOwn(BASE, category)) throw new Error(`pricing: unknown category "${category}" (${PRICE_CATEGORIES.join(', ')})`);
  }

  function basePriceOf(category: string, id?: string | null): number {
    check(category);
    const raw = BASE[category](id);
    if (typeof raw !== 'number') throw new Error(`pricing: no ${category} price for "${id}"`);
    const mult = getPriceMultiplier();
    if (mult === 1) return raw;
    const step = economy.discountRoundTo;
    return Math.max(0, Math.round((raw * mult) / step) * step);
  }

  function applies(category: string, id?: string | null): boolean {
    return Boolean(voucher && !voucher.excludedCategories?.includes(category)
      && (!voucher.category || voucher.category === category)
      && (!voucher.ids || (id != null && voucher.ids.includes(id))));
  }
  function update(): void {
    if (!voucher || !voucherOptions.eligible || voucherOptions.eligible(voucher)) return;
    const value = voucher;
    voucher = null;
    voucherOptions.onPoints?.(value.pointsInstead);
  }

  return {
    get voucher() { return voucher; },
    clearVoucher() { voucher = null; },
    configureVouchers(options) { voucherOptions = options; },
    setVoucher(value) {
      if (voucher) return false;
      voucher = value;
      update();
      return true;
    },
    // `paid`: what the purchase cost. A free refit (paid 0) is not a discounted payment, so a part-price voucher (Discount Code)
    // survives it; a full-price-off voucher (fraction 1: Master Key, Signed Approval) is the one that makes things free.
    spendVoucher(category, id, paid = Infinity) {
      if (voucher && applies(category, id) && (paid > 0 || voucher.fraction >= 1)) voucher = null;
      update();
    },
    update,
    basePriceOf, // crossed-out shelf price; uses the same source and validation as the charged price
    priceOf(category, id) {
      const base = basePriceOf(category, id);
      const off = Math.max(discounts.get(category) ?? 0, id != null ? (itemDiscounts.get(category)?.get(id) ?? 0) : 0);
      const step = economy.discountRoundTo;
      const salePrice = off > 0 ? Math.round((base * (1 - off)) / step) * step : base;
      const couponPrice = coupon ? salePrice - Math.min(coupon.maxSaving, Math.floor(salePrice * coupon.fraction / step) * step) : salePrice;
      return applies(category, id) ? couponPrice - Math.min(voucher!.maxSaving ?? Infinity,
        Math.floor(couponPrice * voucher!.fraction / step) * step) : couponPrice;
    },

    setCoupon(value) { coupon = value; },
    clearCoupon() { coupon = null; },

    setDiscount(category, fraction) {
      check(category);
      if (!(fraction >= 0 && fraction <= 1)) throw new Error(`pricing: discount must be 0..1, got ${fraction}`);
      if (fraction === 0) discounts.delete(category);
      else discounts.set(category, fraction);
    },

    setItemDiscount(category, id, fraction) {
      check(category);
      if (typeof id !== 'string' || !id) throw new Error(`pricing: item id must be a non-empty string, got ${id}`);
      if (!(fraction >= 0 && fraction <= 1)) throw new Error(`pricing: discount must be 0..1, got ${fraction}`);
      if (fraction === 0) {
        const byId = itemDiscounts.get(category);
        if (byId) {
          byId.delete(id);
          if (byId.size === 0) itemDiscounts.delete(category);
        }
        return;
      }
      basePriceOf(category, id);
      let byId = itemDiscounts.get(category);
      if (!byId) itemDiscounts.set(category, byId = new Map());
      byId.set(id, fraction);
    },

    itemDiscountOf(category, id) {
      check(category);
      return id != null ? (itemDiscounts.get(category)?.get(id) ?? 0) : 0;
    },

    discountOf(category, id = null) {
      check(category);
      const categoryOff = discounts.get(category) ?? 0;
      const itemOff = id != null ? (itemDiscounts.get(category)?.get(id) ?? 0) : 0;
      return Math.max(categoryOff, itemOff);
    },

    // Save & Quit (game/saveGame.js): the discounts in force (a Flash Sale's included), and the boss voucher (not the coupon: see restore).
    serialize() {
      return {
        discounts: [...discounts],
        itemDiscounts: [...itemDiscounts].map(([category, byId]): [string, [string, number][]] => [category, [...byId]]),
        voucher,
      };
    },
    restore(data) {
      discounts.clear();
      for (const [category, fraction] of data.discounts) discounts.set(category, fraction);
      itemDiscounts.clear();
      for (const [category, entries] of data.itemDiscounts ?? []) {
        if (!entries?.length) continue;
        itemDiscounts.set(category, new Map(entries));
      }
      voucher = data.voucher;
      // The coupon belongs to a running Employee Discount, and running incentives are not kept over a save
      // (game/powerUps.ts): restoring it alone would leave nothing to ever take it off again.
      coupon = null;
    },

    reset() {
      voucher = null;
      discounts.clear();
      itemDiscounts.clear();
      coupon = null;
    },
  };
}
