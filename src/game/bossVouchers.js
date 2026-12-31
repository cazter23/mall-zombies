import { bossVouchers } from '../config/bosses.ts';
import { nextTier } from '../weapons/upgrades.ts';

// Eligibility is checked each live tick, at drop time (map eligibility), and immediately at pickup. Prices and consumption stay in pricing.
export function configureBossVouchers({ pricing, wallet, map, gun, state }) {
  const mapEligible = (voucher) => {
    if (!voucher) return true;
    // Sealed exits (Boss Rush / Arena Survival): a door voucher can never open any area on this map.
    if (voucher.category === 'door') return !map.areaUnlocks?.sealed;
    if (voucher.category === 'tier') {
      // Sealed arena with no reachable Customer Service desk: a tier voucher has nowhere to be spent.
      return (map.features ?? []).some(f => f.kind === 'upgradeDesk' && (!map.areaUnlocks?.sealed || map.zones[f.zone]?.open));
    }
    return true;
  };
  pricing.isVoucherMapEligible = mapEligible;
  pricing.configureVouchers({
    onPoints: amount => { if (!state.over) wallet.earn(amount); },
    eligible(voucher) {
      if (!mapEligible(voucher)) return false;
      // (All areas already open in Standard: a door voucher has nothing left to open, so it pays its points instead.)
      if (voucher.category === 'door') return Object.keys(map.zones).some(id => !map.zones[id].open);
      if (voucher.category === 'tier') {
        // (a gun handed over at Build-A-Blaster comes back: the voucher still has a use)
        return gun.slots.some(id => voucher.ids.includes(nextTier(gun.modsFor(id))))
          || (!!gun.away && voucher.ids.includes(nextTier(gun.away.mods)));
      }
      return true;
    },
  });
  return bossVouchers;
}
