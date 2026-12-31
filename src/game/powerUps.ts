// Earned dynamic drops. No DOM/WebGL: the optional view only receives state.
import * as THREE from 'three';
import { powerUps as defaults } from '../config/powerUps.js';
import { bossVouchers } from '../config/bosses.ts';
import type { BossRewardId, BossVoucherConfig, BossVoucherId } from '../config/bosses.ts';
import { createFloorPickups } from './floorPickups.js';
import { createIncentiveEffects } from './incentiveEffects.js';
import { DEFAULT_RUN_RULES } from './runRules.ts';
import type { RunRules } from './runRules.ts';
import type { EventBus, PaAnnouncement, ZombieLike } from './events.ts';
import type { PlayerStats } from '../player/stats.ts';
import type { Wallet } from './wallet.ts';
import type { Pricing } from './pricing.ts';
import type { ColliderList } from '../player/vault.ts';

/** Every incentive id in config/powerUps.js. */
export type PowerUpId = keyof typeof defaults.types;

/** A pickup's id: an incentive or a boss's reward (voucher / spill cleanup). */
export type PowerUpPickupId = PowerUpId | BossRewardId;

/** An incentive's tier. */
export type PowerUpTier = 'common' | 'jackpot';

/** A per-type need curve (need-weighted common selection). */
export interface PowerUpNeedConfig {
  startBelowFraction?: number;
  maxAtFraction?: number;
  maxMultiplier?: number;
  minRatio?: number;
  idealRatio?: number;
  maxRatio?: number;
  excludeKinds?: readonly string[];
}

/** A PA announcement attached to an incentive. */
export interface PowerUpPaLine {
  kicker: string;
  text: string;
}

/** One incentive's config entry. */
export interface PowerUpTypeDef {
  tier: string;
  name: string;
  weight: number;
  sound: string;
  pa: PowerUpPaLine;
  magazineFraction?: number;
  need?: PowerUpNeedConfig;
  [key: string]: unknown;
}

/** The incentive config (config/powerUps.js). */
export type PowerUpConfig = typeof defaults;

/** A dropped incentive/voucher waiting on clear floor. */
export interface PowerUpPickup {
  id: PowerUpPickupId;
  position: THREE.Vector3;
  remaining: number;
  age: number;
  bossReward?: boolean;
}

/** A queued reward outside the meter (a boss's or an Employee of the Month's). */
export interface PowerUpOwedReward {
  id: PowerUpPickupId;
  position: THREE.Vector3;
}

/** An active temporary benefit or target mark (from game/incentiveEffects.js). */
export interface PowerUpEffect {
  id: string;
  position: THREE.Vector3;
  remaining: number;
  elapsed: number;
  charges?: number;
  radius?: number;
  bossReward?: boolean;
  modifiers?: Record<string, number>;
  healing?: number;
  targets?: ZombieLike[];
  held?: boolean;
  pulse?: number;
  [key: string]: unknown;
}

/** The Employee of the Hour meter snapshot emitted on 'powerUpMeter'. */
export interface PowerUpMeterState {
  progress: number;
  round: number;
  unlocked: boolean;
  available: boolean;
  capped: boolean;
  nearFull: boolean;
  dropped: number;
  maxPerRound: number;
  silent: boolean;
}

/** Options for a meter snapshot (silent = no near-full chime). */
export interface PowerUpMeterOptions {
  silent?: boolean;
}

/** Plain-data power-up state saved by Save & Quit. */
export interface PowerUpsSnapshot {
  round: number;
  earned: number;
  threshold: number;
  dropped: number;
  lastType: string | null;
  lastWasJackpot: boolean;
  rotation: string[];
  jackpotRotation: string[];
  owed: { id: PowerUpPickupId; position: number[] }[];
}

/** The floor pickup helpers powerUps uses. */
export interface FloorPickupApi {
  findPosition(at: THREE.Vector3): THREE.Vector3 | null;
  clearLine(a: THREE.Vector3, b: THREE.Vector3): boolean;
  reached(player: PowerUpPlayer, position: THREE.Vector3): boolean;
}

/** The incentive benefit controller powerUps owns. */
export interface PowerUpBenefits {
  readonly active: PowerUpEffect[];
  useful(id: string): boolean;
  start(id: string, position: THREE.Vector3, bossReward?: boolean): boolean;
  detonateClearance(position: THREE.Vector3): void;
  stripModifiers<T extends object>(targetStats: T): T;
  cleanSpill(position: THREE.Vector3): boolean;
  clearBossRewards(): void;
  update(dt: number): void;
  reset(reason?: string): void;
  dispose(): void;
}

export interface PowerUpPlayer {
  position: THREE.Vector3;
  prevPosition?: THREE.Vector3 | null;
  yaw?: number;
  isSprinting?: boolean;
}

export interface PowerUpWeapon {
  def: { magazineSize: number };
  readonly reserveCap: number;
  magazine: number;
  reserve: number;
  readonly isReloading: boolean;
  readonly isShellReload: boolean;
}

export interface PowerUpGun {
  readonly slots: readonly string[];
  readonly weapon: PowerUpWeapon;
  weaponFor(slotId: string): PowerUpWeapon;
  restock(magazineFraction: number): void;
}

export interface PowerUpZombies {
  zombies: readonly ZombieLike[];
}

export interface PowerUpRunState {
  over: boolean;
  mode?: string | null;
  assisted?: boolean;
  [key: string]: unknown;
}

export interface PowerUpBuyable {
  kind: string;
  cost: number;
}

export interface PowerUpInteractions {
  buyables?(): readonly PowerUpBuyable[];
}

export interface PowerUpView {
  update(pickup: PowerUpPickup | null, dt?: number, effects?: readonly PowerUpEffect[]): void;
  dispose(): void;
}

/** Options supplied to createPowerUps. */
export interface PowerUpsOptions {
  events: EventBus;
  player: PowerUpPlayer;
  gun: PowerUpGun;
  zombies: PowerUpZombies;
  colliders: ColliderList;
  state: PowerUpRunState;
  stats: PlayerStats;
  pricing?: Pricing | null;
  wallet?: Pick<Wallet, 'points' | 'earn'> | null;
  interactions?: PowerUpInteractions | null;
  config?: PowerUpConfig;
  random?: () => number;
  view?: PowerUpView | null;
  areaAt?: ((point: THREE.Vector3) => string | null) | null;
  getRules?: () => Readonly<RunRules>;
}

/** The power-up controller returned by createPowerUps. */
export interface PowerUpsController {
  readonly pickup: PowerUpPickup | null;
  readonly effects: PowerUpEffect[];
  readonly progress: number;
  readonly dropsThisRound: number;
  readonly round: number;
  readonly available: boolean;
  readonly lastWasJackpot: boolean;
  cleanSpill(position: THREE.Vector3): void;
  stripEffectModifiers<T extends object>(targetStats: T): T;
  debugDrop(id: string, at?: THREE.Vector3): boolean;
  update(dt: number): void;
  serialize(): PowerUpsSnapshot;
  restore(data: PowerUpsSnapshot): void;
  reset(): void;
  dispose(): void;
}

// `areaAt(point)`: the map's area at a point (map.areaAt), for Store-Wide Clearance; null without one (it then uses its radius).
export function createPowerUps({
  events,
  player,
  gun,
  zombies,
  colliders,
  state,
  stats,
  pricing,
  wallet,
  interactions = null,
  config = defaults,
  random = Math.random,
  view = null,
  areaAt = null,
  getRules = (): Readonly<RunRules> => DEFAULT_RUN_RULES,
}: PowerUpsOptions): PowerUpsController {
  let round = 0;
  let earned = 0;
  let threshold: number;
  let dropped = 0;
  let lastType: string | null = null;
  let lastWasJackpot = false;
  let pickup: PowerUpPickup | null = null;
  let clock = 0;
  let lastKillAt = -Infinity;
  let pendingPosition: THREE.Vector3 | null = null;
  const bossRewards: PowerUpOwedReward[] = []; // rewards outside the meter, waiting for clear floor: a boss's, an Employee of the Month's
  let seen = new WeakSet<ZombieLike>();
  let rotation: string[] = [];
  let jackpotRotation: string[] = [];
  const types: Record<string, PowerUpTypeDef> = config.types;
  const allIds = (): string[] => Object.keys(types);
  const commonIds = (): string[] => allIds().filter(id => types[id].tier !== 'jackpot');
  const jackpotIds = (): string[] => allIds().filter(id => types[id].tier === 'jackpot');
  const { findPosition, clearLine, reached } = createFloorPickups(colliders, config) as FloorPickupApi;
  const nextThreshold = (): number => config.threshold.min + random() * (config.threshold.max - config.threshold.min);
  threshold = nextThreshold();

  function totalAmmoFraction(): number {
    let held = 0, cap = 0;
    for (const slotId of gun.slots) {
      const w = gun.weaponFor(slotId);
      const max = w.def.magazineSize + w.reserveCap;
      held += Math.min(max, w.magazine + w.reserve);
      cap += max;
    }
    return cap > 0 ? held / cap : 1;
  }

  function deficitFactor(fraction: number, need: PowerUpNeedConfig): number {
    const startBelow = need.startBelowFraction!;
    const maxAt = need.maxAtFraction!;
    const span = startBelow - maxAt;
    if (span <= 0) return fraction <= maxAt ? need.maxMultiplier! : 1;
    const t = Math.max(0, Math.min(1, (startBelow - fraction) / span));
    return 1 + t * (need.maxMultiplier! - 1);
  }

  function proximityFactor(need: PowerUpNeedConfig): number {
    const points = wallet?.points ?? 0;
    const buyables = interactions?.buyables?.() ?? [];
    if (points <= 0 || !buyables.length) return 1;
    let best = 0;
    for (const item of buyables) {
      if (need.excludeKinds?.includes(item.kind) || item.cost <= 0) continue;
      const ratio = points / item.cost;
      const minRatio = need.minRatio!;
      const idealRatio = need.idealRatio!;
      const maxRatio = need.maxRatio!;
      if (ratio <= minRatio || ratio >= maxRatio) continue;
      const t = ratio <= idealRatio
        ? (ratio - minRatio) / Math.max(1e-6, idealRatio - minRatio)
        : (maxRatio - ratio) / Math.max(1e-6, maxRatio - idealRatio);
      if (t > best) best = t;
    }
    return 1 + best * (need.maxMultiplier! - 1);
  }

  const NEED_EVALUATORS: Record<string, (need: PowerUpNeedConfig) => number> = {
    paidBreak: (need) => deficitFactor(stats.maxHealth > 0 ? stats.health / stats.maxHealth : 1, need),
    stockroomDelivery: (need) => deficitFactor(totalAmmoFraction(), need),
    employeeDiscount: (need) => proximityFactor(need),
  };

  function effectiveWeight(id: string): number {
    const def = types[id];
    if (def.tier === 'jackpot') return def.weight; // need weights never increase jackpot odds
    const evaluate = def.need && NEED_EVALUATORS[id];
    if (!evaluate) return def.weight;
    const { minFactor, maxFactor } = config.needWeight;
    return def.weight * Math.max(minFactor, Math.min(maxFactor, evaluate(def.need!)));
  }

  function weightedPick(pool: readonly string[]): string | null {
    if (!pool.length) return null;
    let pick = random() * pool.reduce((sum: number, id: string) => sum + effectiveWeight(id), 0);
    for (const id of pool) {
      pick -= effectiveWeight(id);
      if (pick <= 0) return id;
    }
    return pool.at(-1)!;
  }

  function useful(id: string): boolean {
    if (!benefits.useful(id)) return false;
    if (id !== 'stockroomDelivery') return true;
    return gun.slots.some((slotId) => {
      const w = gun.weaponFor(slotId);
      const max = w.def.magazineSize + w.reserveCap;
      const canAdd = w.reserve < w.reserveCap || (w === gun.weapon && !w.isReloading && !w.isShellReload
        && w.magazine < Math.ceil(w.def.magazineSize * types.stockroomDelivery.magazineFraction!));
      return canAdd && w.magazine + w.reserve < max * config.nearFullFraction;
    });
  }

  function nextInBag(bag: string[], allOfTier: readonly string[], eligible: readonly string[]): string | null {
    // A weighted shuffled bag: finish eligible entries before replenishing it so
    // newly useful rewards join the next cycle rather than starving the others.
    if (!bag.some((id: string) => eligible.includes(id) && id !== lastType)) {
      bag.length = 0;
      bag.push(...allOfTier);
    }
    const pool = bag.filter((id: string) => eligible.includes(id) && id !== lastType);
    const id = weightedPick(pool);
    if (!id) return null;
    const idx = bag.indexOf(id);
    if (idx !== -1) bag.splice(idx, 1);
    return id;
  }

  function canRollJackpot(): boolean {
    const jp = config.jackpot;
    if (!jp || round < jp.firstRound || lastWasJackpot) return false;
    return jackpotIds().some(useful);
  }

  function chooseType(): string | null {
    const jackpots = canRollJackpot() ? jackpotIds().filter(useful) : [];
    if (jackpots.length && random() < config.jackpot!.chance) {
      return nextInBag(jackpotRotation, jackpotIds(), jackpots);
    }
    const commons = commonIds().filter(useful);
    if (!commons.length) return null; // wait rather than repeat when no other common is useful
    return nextInBag(rotation, commonIds(), commons);
  }

  // A reward outside the meter (an Employee of the Month's): weighted choice respecting the
  // jackpot round gate and no-consecutive-jackpot rule, without disturbing the meter's bag.
  function chooseRewardType(): string | null {
    const queuedJackpot = bossRewards.some(r => types[r.id]?.tier === 'jackpot')
      || (pickup ? types[pickup.id]?.tier === 'jackpot' : false);
    const jackpots = !queuedJackpot && canRollJackpot() ? jackpotIds().filter(useful) : [];
    if (jackpots.length && random() < config.jackpot!.chance) {
      return weightedPick(jackpots);
    }
    // A drop is promised, so with no common useful right now any common will do (an active one restarts). Never fall back
    // to the whole catalogue: that would let a jackpot past its firstRound and the no-two-in-a-row rule.
    const commons = commonIds().filter(useful);
    return weightedPick(commons.length ? commons : commonIds());
  }

  const benefits = createIncentiveEffects({ events, player, gun, zombies, stats, pricing, wallet, state, config, clearLine, findPosition, areaAt: areaAt as null, getRound: () => round }) as PowerUpBenefits;

  function isVoucherMapEligible(id: string): boolean {
    const voucher = bossVouchers[id as BossVoucherId];
    if (!voucher || !pricing?.isVoucherMapEligible) return true;
    return pricing.isVoucherMapEligible(voucher);
  }

  function collect(): void {
    const item = pickup!;
    const voucher: BossVoucherConfig | undefined = bossVouchers[item.id as BossVoucherId];
    const def = voucher ?? types[item.id];
    if (voucher && !pricing!.setVoucher(voucher)) return; // keep the pickup while the previous voucher is held
    pickup = null; // remove first: listeners cannot collect the same reward twice
    if (item.id === 'stockroomDelivery') gun.restock(types.stockroomDelivery.magazineFraction!);
    else if (item.id === 'storeWideClearance') benefits.detonateClearance(item.position);
    else if (!voucher && !benefits.start(item.id, item.position, item.bossReward)) {
      events.emit('powerUpExpire', { id: item.id });
      return;
    }
    events.emit('powerUpCollect', { id: item.id, name: def.name, pa: def.pa as PaAnnouncement, sound: def.sound });
  }

  function meterSnapshot({ silent = false }: PowerUpMeterOptions = {}): PowerUpMeterState {
    const unlocked = round >= config.firstRound;
    const available = unlocked && dropped < config.maxPerRound;
    const capped = unlocked && !available;
    const progress = unlocked ? Math.min(1, earned / threshold) : 0;
    const nearFull = available && progress >= (config.meter?.nearFullFraction ?? 0.8);
    return { progress, round, unlocked, available, capped, nearFull, dropped, maxPerRound: config.maxPerRound, silent };
  }
  const emitMeter = (opts?: PowerUpMeterOptions): void => events.emit('powerUpMeter', meterSnapshot(opts));

  const off = [
    events.on('roundStart', (event) => {
      round = event.round;
      dropped = 0;
      emitMeter({ silent: true });
    }),
    events.on('kill', ({ zombie, headshot, melee, source }) => {
      if (state.over || round < config.firstRound || dropped >= config.maxPerRound || pickup || pendingPosition) return;
      if ((source !== 'gun' && source !== 'melee') || !zombie?.type || zombie.noRewards || zombie.type.boss || seen.has(zombie)) return;
      seen.add(zombie);
      earned += melee ? config.credit.melee : headshot ? config.credit.headshot : config.credit.kill;
      if (clock - lastKillAt <= config.credit.multiKillSeconds) earned += config.credit.multiKillBonus;
      lastKillAt = clock;
      if (earned >= threshold) pendingPosition = zombie.position.clone();
      emitMeter();
    }),
    events.on('playerDeath', () => {
      pickup = null;
      pendingPosition = null;
      bossRewards.length = 0;
      benefits.reset('death');
      view?.update(null, 0);
    }),
    events.on('bossDefeated', ({ zombie, round: defeatedRound }) => {
      const rules = getRules();
      const ambushNext = Boolean(rules.bossAmbushRounds?.includes((defeatedRound ?? round) + 1));
      const reward = zombie.type!.reward as BossRewardId | undefined;
      if (reward) {
        const rewardId = reward;
        if (isVoucherMapEligible(rewardId)) {
          bossRewards.push({ id: rewardId, position: zombie.position.clone() });
        } else if (state?.mode !== 'bossRush' && !state?.over) {
          // Sealed Arena Survival (no bossClearBonus): silently award pointsInstead without spawning a useless pickup or PA line.
          const voucher = bossVouchers[rewardId as BossVoucherId];
          if (voucher && voucher.pointsInstead > 0) wallet!.earn(voucher.pointsInstead);
        }
        // In Boss Rush, skip map-ineligible vouchers (e.g. Kettle's Master Key) cleanly: Boss Rush already pays bossClearBonus + guaranteed stockroomDelivery.
      }
      if (rules.bossAmmoDrop) {
        const drop: PowerUpOwedReward = { id: 'stockroomDelivery', position: zombie.position.clone() };
        if (ambushNext) {
          // Entering a zero-break ambush round: clear any stale uncollected floor pickup (refunding a voucher)
          // and prioritize stockroomDelivery so the player is never starved behind an older drop.
          if (pickup && pickup.id !== 'stockroomDelivery') {
            const staleId = pickup.id;
            pickup = null;
            const voucher = bossVouchers[staleId as BossVoucherId];
            if (voucher && !state.over) wallet!.earn(voucher.pointsInstead);
            events.emit('powerUpExpire', { id: staleId, pointsInstead: voucher?.pointsInstead ?? 0 });
          }
          bossRewards.unshift(drop);
        } else {
          bossRewards.push(drop);
        }
      }
    }),
    // A zombie whose type promises a drop (zombie.type.guaranteedDrop: the Employee of the Month) leaves one at its body,
    // whatever killed it, through the same queue as a boss's reward: it never counts against maxPerRound or the meter.
    events.on('kill', ({ zombie }) => {
      if (state.over || !zombie?.type?.guaranteedDrop || zombie.noRewards) return;
      const id = chooseRewardType();
      if (id) bossRewards.push({ id: id as PowerUpPickupId, position: zombie.position.clone() });
    }),
    events.on('roundDiscard', ({ reason }: { reason?: string } = {}) => {
      // Stay for overtime discards the wave, not what a boss already paid out: its uncollected reward stays on the floor
      // (and one still waiting for clear floor stays queued). It is picked up, or it expires and a voucher pays its
      // pointsInstead, as always. A debug skip deletes it and pays nothing, as before.
      if (reason !== 'overtime') {
        bossRewards.length = 0;
        if (pickup?.bossReward) pickup = null;
      }
      benefits.clearBossRewards();
      view?.update(pickup, 0, benefits.active);
    }),
  ];

  const api: PowerUpsController = {
    get pickup() { return pickup; },
    get effects() { return benefits.active; },
    get progress() { return Math.min(1, earned / threshold); },
    get dropsThisRound() { return dropped; },
    get round() { return round; },
    get available() { return round >= config.firstRound && dropped < config.maxPerRound; },
    get lastWasJackpot() { return lastWasJackpot; },

    cleanSpill(position) {
      if (benefits.cleanSpill(position)) view?.update(pickup, 0, benefits.active);
    },

    stripEffectModifiers(targetStats) {
      return benefits.stripModifiers(targetStats);
    },

    // Explicit testing hook; cannot silently create a career-record-eligible run.
    debugDrop(id, at = player.position) {
      if (!Object.hasOwn(types, id)) throw new Error(`Unknown incentive: ${id}`);
      if (state.over) return false;
      const position = findPosition(at);
      if (!position) return false;
      state.assisted = true;
      pickup = { id: id as PowerUpPickupId, position, remaining: config.lifetime, age: 0 };
      pendingPosition = null;
      return true;
    },

    update(dt) {
      if (state.over) return;
      clock += dt;
      benefits.update(dt);
      while (!pickup && bossRewards.length) {
        const reward = bossRewards[0];
        if (!isVoucherMapEligible(reward.id)) {
          bossRewards.shift();
          continue;
        }
        const position = findPosition(reward.position) ?? findPosition(player.position);
        if (!position) break;
        bossRewards.shift();
        pickup = { id: reward.id, position, remaining: config.lifetime, age: 0, bossReward: true };
        lastWasJackpot = types[reward.id]?.tier === 'jackpot';
        events.emit('powerUpDrop', { id: reward.id, position: position.clone(), seconds: config.lifetime });
      }
      if (pendingPosition && !pickup && !bossRewards.length) {
        const position = findPosition(pendingPosition);
        const id = chooseType();
        pendingPosition = null;
        if (position && id) {
          pickup = { id: id as PowerUpPickupId, position, remaining: config.lifetime, age: 0 };
          earned = 0;
          threshold = nextThreshold();
          dropped += 1;
          lastType = id;
          lastWasJackpot = types[id]?.tier === 'jackpot';
          emitMeter();
          events.emit('powerUpDrop', { id, position: position.clone(), seconds: config.lifetime });
        }
      }
      if (pickup) {
        pickup.remaining -= dt;
        pickup.age += dt;
        if (pickup.remaining <= 0) {
          const id = pickup.id;
          pickup = null;
          // A boss voucher left on the floor because you were still holding another one: it pays its points instead of vanishing.
          const voucher = bossVouchers[id as BossVoucherId];
          if (voucher && !state.over) wallet!.earn(voucher.pointsInstead);
          events.emit('powerUpExpire', { id, pointsInstead: voucher?.pointsInstead ?? 0 });
        } else if (reached(player, pickup.position)) {
          collect();
        }
      }
      view?.update(pickup, dt, benefits.active);
    },

    // Save & Quit (game/saveGame.js): the drop meter and its rotation. Anything on the floor or running at the round's start is
    // not kept (a save restarts the round's break with no power-up out).
    // The exception is `owed`: a boss's reward (or an Employee of the Month's drop) on the floor or still waiting for clear
    // floor. The boss is often the wave's last kill, so the round flips, and the save is taken, before you can pick it up;
    // the boss stays defeated, so the save must not lose what it paid. On a load it falls again where it was.
    serialize() {
      const owed = [...(pickup?.bossReward ? [pickup] : []), ...bossRewards].map(({ id, position }) => ({ id, position: position.toArray() }));
      return {
        round, earned, threshold, dropped, lastType, lastWasJackpot,
        rotation: [...rotation], jackpotRotation: [...jackpotRotation], owed,
      };
    },
    restore(data) {
      ({ round, earned, threshold, dropped, lastType } = data);
      lastWasJackpot = Boolean(data.lastWasJackpot);
      rotation = [...(data.rotation ?? [])];
      jackpotRotation = [...(data.jackpotRotation ?? [])];
      bossRewards.length = 0;
      for (const { id, position } of data.owed ?? []) bossRewards.push({ id, position: player.position.clone().fromArray(position) }); // (none in an older save)
      emitMeter({ silent: true });
    },

    reset() {
      benefits.reset();
      round = 0;
      earned = 0;
      threshold = nextThreshold();
      dropped = 0;
      lastType = null;
      lastWasJackpot = false;
      rotation = [];
      jackpotRotation = [];
      lastKillAt = -Infinity;
      clock = 0;
      pickup = null;
      pendingPosition = null;
      bossRewards.length = 0;
      seen = new WeakSet<ZombieLike>();
      view?.update(null, 0);
      emitMeter({ silent: true });
    },

    dispose() {
      api.reset();
      off.forEach((unsubscribe) => unsubscribe());
      benefits.dispose();
      view?.dispose();
    },
  };
  return api;
}
