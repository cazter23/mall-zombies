// =============================================================================
// SECOND CHANCE: one automatic self-revive per run, sold at Customer Service (game/features/upgradeDesk.js, the window
// opposite Sharpening; price: g.pricing 'secondChance').
//
//   status     'available' (not bought) | 'held' (bought, waiting) | 'used' (spent this run: it cannot be bought again)
//   buy()      the desk has charged for it: now held
//   redeem()   called by createGame's onPlayerDeath on a lethal hit. Held: the player is back at full health where they stand
//              (health.revive, with feel.health.secondChance.protectionSeconds of damage immunity), nearby zombies are shoved
//              back (zombies.staggerNearby), and it returns true = the run goes on. Otherwise false = the death stands.
//   reset()    Play again: available again
//
// Announces 'secondChance' { status } (game/events.ts) on every change; the HUD tag and the PA line are listeners in createGame.
// =============================================================================

import { feel } from '../config/feel.ts';
import type { EventBus, SecondChanceStatus } from './events.ts';
import type { PlayerHealth } from '../player/health.ts';
import type { ZombieBody } from '../zombies/zombie.ts';
import type { ZombieManager } from '../zombies/zombieManager.ts';

/** Plain-data Second Chance state saved by Save & Quit. */
export interface SecondChanceSnapshot {
  status: SecondChanceStatus;
}

/** Options supplied to createSecondChance. */
export interface SecondChanceOptions {
  health: Pick<PlayerHealth, 'revive'>;
  zombies: Pick<ZombieManager, 'staggerNearby'>;
  player: ZombieBody;
  events: EventBus;
}

/** The Second Chance controller returned by createSecondChance. */
export interface SecondChanceController {
  readonly status: SecondChanceStatus;
  buy(): void;
  redeem(): boolean;
  serialize(): SecondChanceSnapshot;
  restore(data: SecondChanceSnapshot): void;
  reset(): void;
}

export function createSecondChance({ health, zombies, player, events }: SecondChanceOptions): SecondChanceController {
  let status: SecondChanceStatus = 'available';

  function set(next: SecondChanceStatus): void {
    if (status === next) return;
    status = next;
    events.emit('secondChance', { status });
  }

  return {
    get status() {
      return status;
    },

    buy() {
      set('held');
    },

    redeem() {
      if (status !== 'held') return false;
      const { protectionSeconds, shove } = feel.health.secondChance;
      health.revive(protectionSeconds);
      zombies.staggerNearby(player, shove);
      set('used');
      return true;
    },

    // Save & Quit (game/saveGame.ts): held / used carry over (the 'secondChance' event redraws the HUD tag).
    serialize() {
      return { status };
    },
    restore(data) {
      // A revive spent before the save is not redeemed again: 'used' comes back without its announcement (the PA line),
      // and the tag is switched off through 'available'.
      if (data.status === 'used') {
        set('available');
        status = 'used';
        return;
      }
      set(data.status);
    },

    reset() {
      set('available');
    },
  };
}
