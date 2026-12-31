// =============================================================================
// WALLET (points)
// The player's points: earned by hitting/killing zombies, spent on doors and
// weapons. Every change can notify a listener (the HUD shows "+60" pop-ups).
// =============================================================================

import { economy } from '../config/economy.ts';
import type { KillValueTypeId } from '../config/economy.ts';
import type { ZombieLike } from './events.ts';

/** Plain-data wallet state saved by Save & Quit. */
export interface WalletSnapshot {
  points: number;
  totalEarned: number;
  totalSpent: number;
}

/** Callbacks and defaults supplied to createWallet. */
export interface WalletOptions {
  onChange?: ((amount: number, points: number, style?: string | null) => void) | null;
  getMultiplier?: (() => number) | null;
  getStartingPoints?: () => number;
}

/** The player's points and every change to them. */
export interface Wallet extends WalletSnapshot {
  canAfford(cost: number): boolean;
  earn(amount: number, style?: string | null): void;
  award(amount: number, style?: string | null): void;
  spend(cost: number): boolean;
  refund(amount: number): void;
  lose(amount: number): number;
  recover(amount: number): void;
  serialize(): WalletSnapshot;
  restore(data: WalletSnapshot): void;
  reset(): void;
}

export function createWallet({ onChange = null, getMultiplier = null, getStartingPoints = () => economy.startingPoints }: WalletOptions = {}): Wallet {
  return {
    points: getStartingPoints(),
    totalEarned: 0, // for the results screen
    totalSpent: 0, // for this run's receipt / persistent career record

    canAfford(cost) {
      return this.points >= cost;
    },

    earn(amount, style) {
      if (amount <= 0) return;
      this.points += amount;
      this.totalEarned += amount;
      if (onChange) onChange(amount, this.points, style);
    },

    // Run-facing payouts (combat hits/kills, incentive bonuses, quest payouts) route here so active
    // multipliers like Commission Day apply once without altering direct wallet adjustments or tests.
    award(amount, style) {
      if (amount <= 0) return;
      const mult = getMultiplier ? getMultiplier() : 1;
      this.earn(Math.round(amount * mult), style);
    },

    // Returns true and deducts if affordable; false (and nothing changes) if not.
    spend(cost) {
      if (!this.canAfford(cost)) return false;
      this.points -= cost;
      this.totalSpent += cost;
      if (onChange) onChange(-cost, this.points);
      return true;
    },

    // Give back (part of) a payment: the points return and it no longer counts as spent. NOT income: totalEarned doesn't move,
    // so the results screen and the career stats see neither the payment nor the refund. (GRAB-A-GUN's plush refunds
    // exactly what that grab charged.) Never more than was ever spent.
    refund(amount) {
      const back = Math.min(amount, this.totalSpent);
      if (!(back > 0)) return;
      this.points += back;
      this.totalSpent -= back;
      if (onChange) onChange(back, this.points);
    },

    // A Shoplifter's theft (game/shoplifting.js): points taken, never more than you have. Neither spending nor income: totalSpent and
    // totalEarned don't move. Returns what was actually taken.
    lose(amount) {
      const taken = Math.max(0, Math.min(Math.floor(amount), this.points));
      if (!taken) return 0;
      this.points -= taken;
      if (onChange) onChange(-taken, this.points);
      return taken;
    },

    // Stolen points recovered (the Shoplifter killed before it got away): back as they were, not income.
    recover(amount) {
      if (!(amount > 0)) return;
      this.points += amount;
      if (onChange) onChange(amount, this.points);
    },

    // Save & Quit (game/saveGame.js): the wallet as plain data, and back.
    serialize() {
      return { points: this.points, totalEarned: this.totalEarned, totalSpent: this.totalSpent };
    },
    restore(data) {
      Object.assign(this, data);
      if (onChange) onChange(0, this.points);
    },

    reset() {
      this.points = getStartingPoints();
      this.totalEarned = 0;
      this.totalSpent = 0;
      if (onChange) onChange(0, this.points);
    },
  };
}

/** The reward-eligible target shape pointsForHit reads (a zombie or practice dummy). */
export type PointsTarget = Pick<ZombieLike, 'type' | 'noRewards'>;

/** Input to pointsForHit (a hit or kill event, plus an optional apparel kill-pay multiplier). */
export interface PointsForHitInput {
  target: PointsTarget;
  killed: boolean;
  headshot?: boolean;
  melee?: boolean;
  killPayMultiplier?: number;
}

/**
 * COD-style points for one hit on a zombie: +10 for a hit that doesn't kill; a kill pays the
 * zombie's kill value plus a headshot or melee bonus. Returns 0 for non-zombies (practice dummies).
 */
export function pointsForHit({ target, killed, headshot, melee, killPayMultiplier = 1 }: PointsForHitInput): number {
  if (!target.type || target.noRewards) return 0; // only reward-eligible zombies pay, including hit bonuses
  const p = economy.payouts;
  if (!killed) return p.nonLethalHit;
  let points = economy.killValues[target.type.id as KillValueTypeId] ?? 0;
  // Apparel boosts base kill credit, with combat bonuses added afterward.
  if (killPayMultiplier !== 1) points = Math.round(points * killPayMultiplier / p.nonLethalHit) * p.nonLethalHit;
  if (melee) points += p.meleeKillBonus;
  else if (headshot) points += p.headshotKillBonus;
  return points;
}
