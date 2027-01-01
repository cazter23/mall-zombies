import { bossVouchers } from '../config/bosses.ts';
import type { BossVouchersConfig } from '../config/bosses.ts';
import { nextTier } from '../weapons/upgrades.ts';
import type { PlayerGun } from '../weapons/playerGun.ts';
import type { Pricing, PriceVoucher } from './pricing.ts';
import type { Wallet } from './wallet.ts';

/** The map fields boss voucher eligibility reads. */
export interface BossVouchersMap {
  areaUnlocks?: { readonly sealed?: boolean } | null;
  features?: readonly { kind?: unknown; zone?: unknown }[];
  zones: Record<string, { open: boolean }>;
}

/** Options supplied to configureBossVouchers. */
export interface BossVouchersOptions {
  pricing: Pricing;
  wallet: Pick<Wallet, 'earn'>;
  map: BossVouchersMap;
  gun: Pick<PlayerGun, 'slots' | 'modsFor' | 'away'>;
  state: { over: boolean };
}

// Eligibility is checked each live tick, at drop time (map eligibility), and immediately at pickup. Prices and consumption stay in pricing.
export function configureBossVouchers({ pricing, wallet, map, gun, state }: BossVouchersOptions): BossVouchersConfig {
  const mapEligible = (voucher: PriceVoucher): boolean => {
    if (!voucher) return true;
    // Sealed exits (Boss Rush / Arena Survival): a door voucher can never open any area on this map.
    if (voucher.category === 'door') return !map.areaUnlocks?.sealed;
    if (voucher.category === 'tier') {
      // Sealed arena with no reachable Customer Service desk: a tier voucher has nowhere to be spent.
      return (map.features ?? []).some((f) => f.kind === 'upgradeDesk' && (!map.areaUnlocks?.sealed || (typeof f.zone === 'string' && !!map.zones[f.zone]?.open)));
    }
    return true;
  };
  pricing.isVoucherMapEligible = mapEligible;
  pricing.configureVouchers({
    onPoints: (amount) => { if (!state.over) wallet.earn(amount); },
    eligible(voucher) {
      if (!mapEligible(voucher)) return false;
      // (All areas already open in Standard: a door voucher has nothing left to open, so it pays its points instead.)
      if (voucher.category === 'door') return Object.keys(map.zones).some((id) => !map.zones[id].open);
      if (voucher.category === 'tier') {
        // (a gun handed over at Build-A-Blaster comes back: the voucher still has a use)
        const ids = voucher.ids ?? [];
        return gun.slots.some((id) => {
          const next = nextTier(gun.modsFor(id) ?? []);
          return next !== null && ids.includes(next);
        })
          || (!!gun.away && ids.includes(nextTier(gun.away.mods) ?? ''));
      }
      return true;
    },
  });
  return bossVouchers;
}
