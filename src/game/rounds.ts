// =============================================================================
// ROUNDS (waves)
// COD-style round flow, on the fixed tick:
//   active -> zombies spawn one at a time (count, pace and max-alive from
//             economy.ts) until the round's quota is out; when every zombie
//             is dead the round is over
//   break  -> the round number goes up IMMEDIATELY (banner + counter), a pause
//             (the shopping window: economy.rounds.breakSeconds), then the new round's zombies
//             start trickling in. endBreak() cuts it short (the player "clocks in": game/clockIn.js)
// Zombie health and gait mix scale with the round (see the zombie manager). Each spawn's TYPE comes
// from economy.zombieMix (Mall Walkers from round 4); the first time a type shows up in a run,
// onTypeIntro fires (the "Mall Walkers have entered the building" banner).
// Mascot costumes (zombies/mascotVariants.ts): the manager picks which costume a Mascot wears. In a costume's
// unlock round its debut is forced here: the round's first Mascot wears it, and if no Mascot has come by the
// Mascot's introSpawnIndex, that spawn is one. A costume's first appearance after the type's own fires onVariantIntro.
// =============================================================================

import type * as THREE from 'three';
import {
  economy,
  zombieCountForRound,
  spawnDelayForRound,
  maxAliveForRound,
  zombieTypeForRound,
} from '../config/economy.ts';
import type { MascotVariantId, ZombieTypeId } from '../config/zombies.ts';
import { mascotDebutIn } from '../zombies/mascotVariants.ts';
import { DEFAULT_RUN_RULES } from './runRules.ts';
import type { RunRules } from './runRules.ts';
import type { RoundDiscardReason, WaveEndingEvent } from './events.ts';

/** A round's flow state. */
export type RoundsState = 'idle' | 'active' | 'break';

/** The parts of a spawned zombie that rounds reads. */
export interface RoundsZombie {
  type?: {
    id?: string;
    variant?: string;
    boss?: boolean;
  };
  isAlive: boolean;
  position: THREE.Vector3;
}

/** Options passed through to the zombie manager's spawn(). */
export interface RoundsSpawnOptions {
  variant?: MascotVariantId | null;
  noRewards?: boolean;
  [key: string]: unknown;
}

/** Options for a boss's reserved backup spawn. */
export interface RoundsBackupOptions extends RoundsSpawnOptions {
  ignoreQuota?: boolean;
}

/** The zombie manager methods rounds uses. */
export interface RoundsZombies<Z extends RoundsZombie = RoundsZombie> {
  readonly aliveCount: number;
  readonly zombies: readonly Z[];
  spawn(typeId: ZombieTypeId, at?: THREE.Vector3 | null, options?: RoundsSpawnOptions): Z | null | undefined;
  clear(): void;
  clearNonBosses?(options?: { puff?: boolean }): void;
}

/** Options supplied to createRounds. */
export interface RoundsOptions<Z extends RoundsZombie = RoundsZombie> {
  zombies: RoundsZombies<Z>;
  onRoundStart?: ((round: number) => void) | null;
  onTypeIntro?: ((typeId: string, zombie: Z) => void) | null;
  onVariantIntro?: ((variant: string, zombie: Z) => void) | null;
  onRoundDiscard?: ((reason: RoundDiscardReason) => void) | null;
  onWaveEnding?: ((data: WaveEndingEvent) => void) | null;
  getRules?: () => Readonly<RunRules>;
}

/** Options for one fixed-tick update. */
export interface RoundsUpdateOptions {
  allowAmbient?: boolean;
}

/** Plain-data rounds state saved by Save & Quit. */
export interface RoundsSnapshot {
  round: number;
  seenTypes: readonly string[];
  seenVariants: readonly string[];
}

/** The rounds controller returned by createRounds. */
export interface RoundsController<Z extends RoundsZombie = RoundsZombie> {
  readonly round: number;
  readonly state: RoundsState;
  readonly started: boolean;
  readonly quota: number;
  readonly remainingToSpawn: number;
  readonly lastShoppers: boolean;
  readonly remainingInWave: number;
  readonly inBreak: boolean;
  readonly breakRemaining: number;
  spawnBackup(typeId: ZombieTypeId, options?: RoundsBackupOptions): Z | null;
  endBreak(lead?: number): number | null;
  start(): void;
  update(dt: number, canFinish?: boolean, options?: RoundsUpdateOptions): void;
  startOvertime(): void;
  skipRound(): void;
  jumpTo(n: number): void;
  serialize(): RoundsSnapshot;
  restore(data: RoundsSnapshot): void;
  reset(): void;
}

/**
 * @param zombies       zombie manager (spawn, aliveCount, clear)
 * @param onRoundStart  (round) => void   the round number just went up: show the "ROUND 3" banner
 *                                        (happens at the START of the break before that round)
 * @param onTypeIntro   (typeId, zombie) => void   a zombie type spawned for the first time this run
 * @param onVariantIntro (variant, zombie) => void a Mascot costume's first appearance this run (not the Mascot's very
 *                                        first: that one is the type's own intro)
 * @param onWaveEnding  ({ round, remaining }) => void wave has no pending spawns and <= 2 zombies alive
 */
export function createRounds<Z extends RoundsZombie = RoundsZombie>({
  zombies,
  onRoundStart = null,
  onTypeIntro = null,
  onVariantIntro = null,
  onRoundDiscard = null,
  onWaveEnding = null,
  getRules = (): Readonly<RunRules> => DEFAULT_RUN_RULES,
}: RoundsOptions<Z>): RoundsController<Z> {
  const cfg = economy.rounds;
  let started = false;
  let round = 0;
  let state: RoundsState = 'idle';
  let roundQuota = 0; // total regular spawns planned for this round
  let toSpawn = 0; // zombies still to spawn this round
  let spawnTimer = 0;
  let breakTimer = 0;
  let spawnedThisRound = 0;
  let waveEndingEmitted = false;
  const seenTypes = new Set<string>(); // zombie types that have spawned this run
  const seenVariants = new Set<string>(); // Mascot costumes that have spawned this run

  function countFor(n: number): number {
    const r = getRules();
    if (r.roundCountFlat !== null) return Math.max(0, Math.round(r.roundCountFlat));
    return Math.max(0, Math.round(zombieCountForRound(n) * r.roundCountScale));
  }
  const breakDelay = (): number => getRules().breakSeconds ?? cfg.breakSeconds;
  const firstDelay = (): number => getRules().firstRoundDelay ?? cfg.firstRoundDelay;

  // The costume debuting this round that hasn't appeared yet (so the round's next Mascot must wear it), or null.
  function pendingDebut(): MascotVariantId | null {
    const id = mascotDebutIn(round);
    return id && !seenVariants.has(id) ? id : null;
  }

  // The type of the next spawn. In the first round a special type can appear, its
  // introSpawnIndex-th spawn is forced to be one (if none has come yet), so it always shows up.
  function nextType(): ZombieTypeId {
    for (const [typeId, mix] of Object.entries(economy.zombieMix)) {
      if (!seenTypes.has(typeId as ZombieTypeId) && round >= mix.fromRound! && spawnedThisRound >= mix.introSpawnIndex!) return typeId as ZombieTypeId;
    }
    // A costume's debut works the same way. The forced spawn still rolls its dice (and ignores them), so every
    // other spawn of the round is what it would have been: the Mascot's share is unchanged.
    const roll = Math.random();
    if (pendingDebut() && spawnedThisRound >= economy.zombieMix.mascot.introSpawnIndex!) return 'mascot';
    return zombieTypeForRound(round, roll);
  }

  // Announce round n now; its zombies start spawning after `delay` seconds.
  function announce(n: number, delay: number): void {
    round = n;
    roundQuota = countFor(n);
    toSpawn = roundQuota;
    spawnedThisRound = 0;
    waveEndingEmitted = false;
    if (delay > 0) {
      state = 'break';
      breakTimer = delay;
    } else {
      state = 'active';
    }
    spawnTimer = 0;
    if (onRoundStart) onRoundStart(n);
  }

  // reason: 'overtime' (Stay for overtime) or 'debug' (skipRound / jumpTo). Listeners that delete what a wave left
  // behind read it (game/powerUps.ts keeps an earned boss reward through the overtime transition).
  function discardWave(reason: RoundDiscardReason): void {
    zombies.clear();
    onRoundDiscard?.(reason);
  }

  return {
    get round() {
      return round;
    },
    get state() {
      return state;
    },
    get started() {
      return started;
    },
    get quota() {
      return roundQuota;
    },
    get remainingToSpawn() {
      return toSpawn;
    },
    // The last shoppers of the round (economy.rounds.lastShoppers): nothing left to spawn and only a few alive.
    // Disabled when `bossEndsWave` is true (ambient fodder trickles continuously and vanishes when the boss dies).
    get lastShoppers() {
      if (getRules().bossEndsWave) return false;
      return state === 'active' && toSpawn === 0 && zombies.aliveCount > 0 && zombies.aliveCount <= cfg.lastShoppers.count;
    },
    get remainingInWave() {
      return toSpawn + zombies.aliveCount;
    },

    // Reserved reinforcements spend the existing wave budget unless `ignoreQuota` is set (or runRules.allowBackupOverflow).
    // Overflow/fallback spawns marked `noRewards` never steal from the regular reward-paying wave quota (`toSpawn`).
    // Failed safe spawns and a full living cap keep the request pending in the encounter.
    spawnBackup(typeId: ZombieTypeId, options: RoundsBackupOptions = {}) {
      const { ignoreQuota = getRules().allowBackupOverflow, ...spawnOptions } = options;
      if (state !== 'active' || (!ignoreQuota && toSpawn <= 0) || zombies.aliveCount >= maxAliveForRound(round)) return null;
      const spendQuota = toSpawn > 0 && !spawnOptions.noRewards;
      const zombie = zombies.spawn(typeId, null, spawnOptions);
      if (!zombie) return null;
      if (spendQuota) toSpawn -= 1;
      spawnedThisRound += 1;
      // (As a wave spawn does: the type that actually arrived, and the zombie itself for the guide's first sighting.)
      const arrived = zombie.type?.id ?? typeId;
      if (!seenTypes.has(arrived)) { seenTypes.add(arrived); onTypeIntro?.(arrived, zombie); }
      return zombie;
    },

    // True during the pause before a round's zombies arrive (the HUD blinks the counter).
    get inBreak() {
      return state === 'break';
    },

    // Seconds left of the current break (0 outside one).
    get breakRemaining() {
      return state === 'break' ? Math.max(0, breakTimer) : 0;
    },

    // Cut the current break short: the zombies come in `lead` seconds (or when the break would have ended anyway,
    // whichever is sooner). Returns the seconds skipped, or null outside a break.
    endBreak(lead = 0) {
      if (state !== 'break') return null;
      const before = Math.max(0, breakTimer);
      breakTimer = Math.min(before, Math.max(0, lead));
      return before - breakTimer;
    },

    // Kick off round 1 (call when the player first starts playing).
    start() {
      if (started) return;
      started = true;
      announce(1, firstDelay());
    },

    update(dt: number, canFinish = true, { allowAmbient = true }: RoundsUpdateOptions = {}) {
      const rules = getRules();
      if (state === 'active') {
        spawnTimer -= dt;
        if (rules.bossEndsWave) {
          // Boss-driven wave: when the boss(es) are gone, dismiss remaining fodder and advance straight to the break
          // (or immediately into an ambush round with zero break when `bossAmbushRounds` includes round + 1).
          if (canFinish) {
            toSpawn = 0;
            zombies.clearNonBosses?.({ puff: true });
            const nextRound = round + 1;
            const ambushNext = Boolean(rules.bossAmbushRounds?.includes(nextRound));
            announce(nextRound, ambushNext ? 0 : breakDelay());
            return;
          }
          // Otherwise keep a steady ambient crowd trickling in while the boss fight is live.
          const cap = rules.ambientFodderCap ?? 8;
          const maxAlive = Math.max(maxAliveForRound(round), cap + (rules.bossMaxConcurrent ?? 1) + 4);
          const nonBossAlive = zombies.zombies.filter((z) => z.isAlive && !z.type?.boss).length;
          if (allowAmbient && cap > 0 && nonBossAlive < cap && spawnTimer <= 0 && zombies.aliveCount < maxAlive) {
            const requestedType = nextType();
            const debut = requestedType === 'mascot' ? pendingDebut() : null;
            const spawned = debut ? zombies.spawn(requestedType, null, { variant: debut }) : zombies.spawn(requestedType);
            if (spawned) {
              const arrivedType = spawned.type?.id ?? requestedType;
              spawnedThisRound += 1;
              const firstOfType = !seenTypes.has(arrivedType);
              if (firstOfType) {
                seenTypes.add(arrivedType);
                if (onTypeIntro) onTypeIntro(arrivedType, spawned);
              }
              const variant = spawned.type?.variant;
              if (variant && !seenVariants.has(variant)) {
                seenVariants.add(variant);
                if (!firstOfType && onVariantIntro) onVariantIntro(variant, spawned);
              }
              spawnTimer = rules.ambientSpawnSeconds ?? spawnDelayForRound(round);
            } else {
              spawnTimer = cfg.spawnRetrySeconds;
            }
          }
          return;
        }
        if (toSpawn > 0 && spawnTimer <= 0 && zombies.aliveCount < maxAliveForRound(round)) {
          const requestedType = nextType();
          const debut = requestedType === 'mascot' ? pendingDebut() : null;
          const spawned = debut ? zombies.spawn(requestedType, null, { variant: debut }) : zombies.spawn(requestedType);
          if (spawned) {
            const arrivedType = spawned.type?.id ?? requestedType;
            toSpawn -= 1;
            spawnedThisRound += 1;
            const firstOfType = !seenTypes.has(arrivedType);
            if (firstOfType) {
              seenTypes.add(arrivedType);
              if (onTypeIntro) onTypeIntro(arrivedType, spawned);
            }
            const variant = spawned.type?.variant;
            if (variant && !seenVariants.has(variant)) {
              seenVariants.add(variant);
              if (!firstOfType && onVariantIntro) onVariantIntro(variant, spawned);
            }
            spawnTimer = spawnDelayForRound(round);
          } else {
            spawnTimer = cfg.spawnRetrySeconds; // no usable spawn point right now: try again shortly
          }
        }
        if (!waveEndingEmitted && !getRules().bossEndsWave && roundQuota > 0 && toSpawn === 0 && zombies.aliveCount > 0 && zombies.aliveCount <= cfg.lastShoppers.count) {
          waveEndingEmitted = true;
          if (onWaveEnding) onWaveEnding({ round, remaining: zombies.aliveCount });
        }
        // Round over: the next round number goes up right away, then the short break.
        if (canFinish && toSpawn === 0 && zombies.aliveCount === 0) announce(round + 1, breakDelay());
      } else if (state === 'break') {
        breakTimer -= dt;
        if (breakTimer <= 0) {
          state = 'active';
          spawnTimer = 0; // the first zombie of the round comes right as the break ends
        }
      }
    },

    // Stay for overtime (createGame's stayForOvertime). A win in the break, when the announced round has spawned
    // nothing yet: overtime continues with THAT round after a fresh full break, so no round is skipped (nothing is
    // discarded and the round is not announced a second time). A win with a wave live: the wave is discarded and the
    // next round is announced.
    startOvertime() {
      if (state === 'break') {
        breakTimer = breakDelay();
        return;
      }
      discardWave('overtime');
      announce(round + 1, breakDelay());
    },

    // Debug: end the current round right now and jump straight into the next one (no break).
    skipRound() {
      if (!started) return this.start();
      discardWave('debug');
      announce(round + 1, 0);
    },

    // Debug: clear the zombies and jump straight to round `n` (no break).
    jumpTo(n: number) {
      if (!started) started = true;
      discardWave('debug');
      announce(Math.max(1, Math.round(n)), 0);
    },

    // New run: back to "not started" (round 1 begins when play starts).
    // Save & Quit (game/saveGame.ts). A save is always the START of a round, so it keeps only the round number and what this
    // run has already seen; restore() puts the run at the start of that round's break (the full break, no 'roundStart': the
    // systems that roll on it restore their own rolls).
    serialize() {
      return { round, seenTypes: [...seenTypes], seenVariants: [...seenVariants] };
    },
    restore(data: RoundsSnapshot) {
      started = true;
      round = data.round;
      roundQuota = countFor(round);
      toSpawn = roundQuota;
      spawnedThisRound = 0;
      waveEndingEmitted = false;
      const ambush = Boolean(getRules().bossAmbushRounds?.includes(round));
      const delay = ambush ? 0 : (round === 1 ? firstDelay() : breakDelay());
      state = delay > 0 ? 'break' : 'active';
      breakTimer = delay;
      spawnTimer = 0;
      seenTypes.clear();
      for (const id of data.seenTypes) seenTypes.add(id);
      seenVariants.clear();
      for (const id of data.seenVariants) seenVariants.add(id);
    },

    reset() {
      started = false;
      round = 0;
      state = 'idle';
      roundQuota = 0;
      toSpawn = 0;
      spawnTimer = 0;
      breakTimer = 0;
      spawnedThisRound = 0;
      waveEndingEmitted = false;
      seenTypes.clear();
      seenVariants.clear();
    },
  };
}
