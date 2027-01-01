// Temporary employee benefits and detonated clearance effects. Damage is deferred until
// update where secondary kills could otherwise invalidate the shot currently being resolved.
import * as THREE from 'three';
import { INSTANT_KILL_DAMAGE } from '../weapons/gunStats.ts';
import { PRICE_CATEGORIES } from './pricing.ts';
import type { Pricing } from './pricing.ts';
import { zombieCountForRound } from '../config/economy.ts';
import type { PowerUpConfig, PowerUpStaggerConfig } from '../config/powerUps.ts';
import type { EventBus, ZombieLike } from './events.ts';
import type { PlayerStats } from '../player/stats.ts';
import type { Wallet } from './wallet.ts';
import type { TargetHitInput, TargetHitResult } from '../weapons/hitscan.ts';
import type { ZombieStaggerTuning } from '../zombies/zombie.ts';

/** One incentive type's config entry, with the fields these effects read (config/powerUps.ts). */
export interface IncentiveTypeDef {
  seconds?: number;
  charges?: number;
  radius?: number;
  reloadMultiplier?: number;
  switchMultiplier?: number;
  speedMultiplier?: number;
  damageMultiplier?: number;
  healing?: number;
  healPerSecond?: number;
  pointsMultiplier?: number;
  bossDamageMultiplier?: number;
  fraction?: number;
  maxSaving?: number;
  targetRadius?: number;
  targets?: number;
  behindMeters?: number;
  slowSeconds?: number;
  slowFraction?: number;
  attractRadius?: number;
  crossRadius?: number;
  giveUpSeconds?: number;
  shoveRadius?: number;
  shovePulseSeconds?: number;
  shoveStagger?: PowerUpStaggerConfig;
  stagger?: PowerUpStaggerConfig;
  holdWhileQuiet?: boolean;
  bonus?: { perRoundZombie: number; roundTo: number };
  bossDamageFraction?: number;
  points?: number;
  ammoFraction?: number;
  damage?: number;
  healthFraction?: number;
  color?: number;
  killExtension?: number;
  maxSeconds?: number;
  [key: string]: unknown;
}

/** Store-Wide Clearance's bonus numbers (config/powerUps.ts types.storeWideClearance.bonus). */
export interface ClearanceBonusDef {
  bonus: { perRoundZombie: number; roundTo: number };
}

/** A zombie as the incentive effects read it (the real zombie manager's zombies). */
export interface IncentiveZombie {
  position: THREE.Vector3;
  isAlive: boolean;
  state?: string | null;
  removed?: boolean;
  noRewards?: boolean;
  type?: {
    boss?: boolean;
    charge?: { crashDamageTakenMultiplier?: number };
    damageFloor?: number;
  } | null;
  health?: number;
  maxHealth?: number;
  damageTakenMultiplier?: number;
  vulnerableTimer?: number;
  vulnerableMultiplier?: number;
  rungUpTimer?: number;
  rungUpMultiplier?: number;
  detour?: { x: number; z: number } | null;
  takeHit?(hit: TargetHitInput): TargetHitResult;
  staggerAway?(origin: { x: number; z: number }, tuning: ZombieStaggerTuning): boolean;
  applySlow?(seconds: number, fraction: number, kind?: string | null): void;
}

/** An active temporary benefit or target mark. */
export interface IncentiveEffect {
  id: string;
  position: THREE.Vector3;
  remaining: number;
  elapsed: number;
  charges?: number;
  radius?: number;
  bossReward?: boolean;
  modifiers?: Record<string, number>;
  healing?: number;
  targets?: IncentiveZombie[];
  held?: boolean;
  pulse?: number;
  crossed?: Set<IncentiveZombie>;
  drawnFor?: Map<IncentiveZombie, number>;
}

/** The gun fields the incentive effects read. */
export interface IncentiveGun {
  readonly slots: readonly string[];
  weaponFor(slotId: string): { reserve: number; readonly reserveCap: number } | null;
}

/** The player fields the incentive effects read. */
export interface IncentivePlayer {
  position: THREE.Vector3;
  yaw?: number;
  isSprinting?: boolean;
}

/** Options supplied to createIncentiveEffects. */
export interface IncentiveEffectsOptions {
  events: EventBus;
  player: IncentivePlayer;
  gun: IncentiveGun;
  zombies: { readonly zombies: readonly IncentiveZombie[] };
  stats: PlayerStats;
  pricing?: Pricing | null;
  wallet?: Pick<Wallet, 'award'> | null;
  state: { over: boolean };
  config: PowerUpConfig;
  clearLine(a: THREE.Vector3, b: THREE.Vector3): boolean;
  findPosition(at: THREE.Vector3): THREE.Vector3 | null;
  areaAt?: ((point: THREE.Vector3) => string | null) | null;
  getRound?: () => number;
}

/** The incentive-effects controller returned by createIncentiveEffects. */
export interface IncentiveEffectsController {
  readonly active: IncentiveEffect[];
  useful(id: string): boolean;
  start(id: string, position: THREE.Vector3, bossReward?: boolean): boolean;
  detonateClearance(position: THREE.Vector3): void;
  stripModifiers(targetStats: PlayerStats): PlayerStats;
  cleanSpill(position: THREE.Vector3): boolean;
  clearBossRewards(): void;
  update(dt: number): void;
  reset(reason?: string): void;
  dispose(): void;
}

/** The numeric stats an incentive modifier may scale (config/powerUps.ts modifiers name only numeric stats). */
type NumericStatKey = { [K in keyof PlayerStats]: PlayerStats[K] extends number ? K : never }[keyof PlayerStats];

const PRICE_CATEGORY_NAMES: readonly string[] = PRICE_CATEGORIES;

/** Store-Wide Clearance's one flat credit in `round`: bonus.perRoundZombie x that round's wave size, rounded to bonus.roundTo. */
export function clearanceBonus(round: number, def: ClearanceBonusDef): number {
  const { perRoundZombie, roundTo } = def.bonus;
  return Math.round(perRoundZombie * zombieCountForRound(Math.max(1, round)) / roundTo) * roundTo;
}

// `areaAt(point)`: the map's area id for a point (map.areaAt), or null without one (Clearance then uses its radius).
// `getRound()`: the round now (Clearance's bonus grows with it).
export function createIncentiveEffects({ events, player, gun, zombies, stats, pricing, wallet, state, config, clearLine, findPosition,
  areaAt = null, getRound = () => 1 }: IncentiveEffectsOptions): IncentiveEffectsController {
  const effects = new Map<string, IncentiveEffect>();
  let bursts: THREE.Vector3[] = [];
  const typesById: Record<string, IncentiveTypeDef | undefined> = config.types;
  const typeDef = (id: string): IncentiveTypeDef => {
    const def = typesById[id];
    if (!def) throw new Error(`incentiveEffects: unknown incentive "${id}"`);
    return def;
  };
  const direct = (source: string | null | undefined): boolean => source === 'gun' || source === 'melee';
  const living = (): IncentiveZombie[] => (zombies.zombies ?? []).filter((z) => z.isAlive && z.state !== 'spawning' && !z.removed);
  const onFloorInRadius = (a: THREE.Vector3, b: THREE.Vector3, radius: number): boolean => Math.abs(a.y - b.y) <= config.floorTolerance
    && Math.hypot(a.x - b.x, a.z - b.z) <= radius;
  const near = (a: THREE.Vector3, b: THREE.Vector3, radius: number): boolean => onFloorInRadius(a, b, radius) && clearLine(a, b);
  const candidates = (radius: number): IncentiveZombie[] => living().filter((z) => !z.type?.boss && !z.noRewards && near(player.position, z.position, radius))
    .sort((a, b) => a.position.distanceToSquared(player.position) - b.position.distanceToSquared(player.position));

  // Spill Cleanup draws shoppers THROUGH the puddle: a non-boss zombie within attractRadius, with a clear line to it and the
  // puddle nearer than the player, walks to it first (zombie.detour); once it has stepped within crossRadius of the middle
  // it is done with this spill and chases as usual. A zombie on another floor, or behind a wall, is left alone.
  function lureThroughSpill(effect: IncentiveEffect, def: IncentiveTypeDef, dt: number): void {
    const crossed = effect.crossed ??= new Set<IncentiveZombie>();
    const drawnFor = effect.drawnFor ??= new Map<IncentiveZombie, number>(); // seconds each zombie has been drawn: past giveUpSeconds (something low in the way) it gives up
    for (const z of living()) {
      if (z.detour === effect.position) {
        const seconds = (drawnFor.get(z) ?? 0) + dt;
        drawnFor.set(z, seconds);
        if (seconds > (def.giveUpSeconds ?? 0)) crossed.add(z);
      }
      const mine = z.detour === effect.position;
      if (z.type?.boss || crossed.has(z)) { if (mine) z.detour = null; continue; }
      const toSpill = Math.hypot(z.position.x - effect.position.x, z.position.z - effect.position.z);
      if (toSpill <= (def.crossRadius ?? 0) && onFloorInRadius(z.position, effect.position, def.crossRadius ?? 0)) {
        crossed.add(z);
        if (mine) z.detour = null;
        continue;
      }
      const toPlayer = Math.hypot(z.position.x - player.position.x, z.position.z - player.position.z);
      const drawn = toSpill < toPlayer && near(effect.position, z.position, def.attractRadius ?? 0);
      if (drawn) z.detour = effect.position;
      else if (mine) z.detour = null;
    }
  }

  function end(id: string, reason = 'expired'): void {
    const effect = effects.get(id);
    if (!effect) return;
    effects.delete(id);
    if (id === 'spillCleanup') for (const z of zombies.zombies ?? []) if (z.detour === effect.position) z.detour = null;
    for (const [key, factor] of Object.entries(effect.modifiers ?? {})) stats[key as NumericStatKey] /= factor;
    if (id === 'blackFriday') stats.instantKill = false;
    if (id === 'employeeDiscount') pricing?.clearCoupon();
    events.emit('powerUpEnd', { id, reason });
  }

  function useful(id: string): boolean {
    if (effects.has(id)) return false;
    if (id === 'paidBreak') return !!stats && stats.health < stats.maxHealth;
    if (id === 'mysteryShopper') return candidates(typeDef(id).targetRadius ?? 0).length > 0;
    return true;
  }

  function start(id: string, position: THREE.Vector3, bossReward = false): boolean {
    const def = typeDef(id);
    end(id, 'replaced');
    const effect: IncentiveEffect = { id, position: position.clone(), remaining: def.seconds ?? 0, elapsed: 0, charges: def.charges, radius: def.radius, bossReward };
    if (id === 'shiftBonus') {
      effect.modifiers = {
        reloadSpeed: def.reloadMultiplier ?? 1,
        switchSpeed: def.switchMultiplier ?? 1,
        walkSpeed: def.speedMultiplier ?? 1,
        sprintSpeed: def.speedMultiplier ?? 1,
      };
    }
    if (id === 'lossPrevention') effect.modifiers = { meleeDamageMultiplier: def.damageMultiplier ?? 1 };
    if (id === 'paidBreak') effect.healing = def.healing;
    if (id === 'commissionDay') effect.modifiers = { pointsMultiplier: def.pointsMultiplier ?? 1 };
    if (id === 'blackFriday') {
      effect.modifiers = { bossDamageMultiplier: def.bossDamageMultiplier ?? 1 };
      stats.instantKill = true;
    }
    if (id === 'employeeDiscount') pricing?.setCoupon({ fraction: def.fraction ?? 0, maxSaving: def.maxSaving ?? 0 });
    if (id === 'mysteryShopper') {
      effect.targets = candidates(def.targetRadius ?? 0).slice(0, def.targets ?? 1);
      if (!effect.targets.length) return false;
    }
    if (id === 'spillCleanup') {
      const behind = player.position.clone();
      behind.x += Math.sin(player.yaw ?? 0) * (def.behindMeters ?? 0);
      behind.z += Math.cos(player.yaw ?? 0) * (def.behindMeters ?? 0);
      // Refuse to project through a wall; the pickup's safe floor is the fallback.
      const at = clearLine(player.position, behind) ? findPosition(behind) : null;
      effect.position.copy(at && clearLine(player.position, at) ? at : position);
    }
    for (const [key, factor] of Object.entries(effect.modifiers ?? {})) stats[key as NumericStatKey] *= factor;
    effects.set(id, effect);
    events.emit('powerUpStart', { ...effect, position: effect.position.clone() });
    return true;
  }

  function stagger(origin: THREE.Vector3, def: { radius?: number; stagger?: PowerUpStaggerConfig }, targets: readonly IncentiveZombie[] = living()): void {
    if (!def.stagger) return;
    for (const z of targets) if (z.isAlive && near(origin, z.position, def.radius ?? Infinity)) z.staggerAway?.(origin, def.stagger);
  }

  // Kills non-boss zombies in the pickup's area, on its floor (no area: within radius), using source `'clearance'` (no
  // per-kill payout), deals capped non-lethal damage to bosses there, and pays the single flat clearance bonus once.
  function detonateClearance(origin: THREE.Vector3): void {
    const def = typeDef('storeWideClearance');
    const area = areaAt?.(origin) ?? null;
    const inScope = area
      ? (p: THREE.Vector3): boolean => Math.abs(p.y - origin.y) <= config.floorTolerance && areaAt?.(p) === area
      : (p: THREE.Vector3): boolean => onFloorInRadius(origin, p, def.radius ?? 0);
    const bonus = def.bonus ? clearanceBonus(getRound(), { bonus: def.bonus }) : 0;
    const killedPositions: THREE.Vector3[] = [];
    let bossesHit = 0;
    for (const z of [...living()]) {
      if (!inScope(z.position)) continue;
      if (z.type?.boss) {
        const crashScale = z.state === 'crashed' ? (z.type.charge?.crashDamageTakenMultiplier ?? 1) : 1;
        // (Every multiplier zombie.takeHit applies, RUNG UP included, or the "wound" overshoots and kills the boss unpaid.)
        const scale = (z.damageTakenMultiplier ?? 1) * ((z.vulnerableTimer ?? 0) > 0 ? (z.vulnerableMultiplier ?? 1) : 1)
          * ((z.rungUpTimer ?? 0) > 0 ? (z.rungUpMultiplier ?? 1) : 1) * crashScale;
        const floor = Math.max(1, (z.type.damageFloor ?? 0) + 1);
        const maxAllowed = Math.max(0, ((z.health ?? 0) - floor) / Math.max(1, scale));
        const deal = Math.min(maxAllowed, ((z.maxHealth ?? 0) * (def.bossDamageFraction ?? 0)) / Math.max(1, scale));
        if (deal > 0) {
          z.takeHit?.({ damage: deal, part: 'body', source: 'clearance' });
          bossesHit += 1;
        }
      } else {
        const pos = z.position.clone();
        const result = z.takeHit?.({ damage: INSTANT_KILL_DAMAGE, part: 'body', source: 'clearance' });
        if (result?.killed) killedPositions.push(pos);
      }
    }
    wallet?.award(bonus);
    events.emit('clearanceDetonated', {
      position: origin.clone(),
      area,
      radius: area ? null : (def.radius ?? null),
      kills: killedPositions.length,
      bossesHit,
      positions: killedPositions,
      flatBonus: bonus,
    });
  }

  const off = [
    events.on('kill', ({ zombie, source }) => {
      if (state.over || zombie.noRewards) return;
      const mystery = effects.get('mysteryShopper');
      if (mystery?.targets?.includes(zombie)) {
        if (direct(source)) {
          wallet?.award(typeDef('mysteryShopper').points ?? 0);
          for (const id of gun.slots) {
            const weapon = gun.weaponFor(id);
            if (!weapon) continue;
            // Keep any rounds already held above the current cap.
            weapon.reserve = Math.max(weapon.reserve, Math.min(weapon.reserveCap,
              weapon.reserve + Math.ceil(weapon.reserveCap * (typeDef('mysteryShopper').ammoFraction ?? 0))));
          }
          events.emit('incentiveComplete', { id: mystery.id, text: `Mystery Shopper complete · +${typeDef('mysteryShopper').points ?? 0} & ammo` });
        }
        end(mystery.id, direct(source) ? 'completed' : 'targetLost');
      }
      if (!direct(source)) return;
      const shift = effects.get('shiftBonus');
      if (shift) {
        const def = typeDef('shiftBonus');
        shift.remaining = Math.min((def.maxSeconds ?? 0) - shift.elapsed, shift.remaining + (def.killExtension ?? 0));
      }
      const liquidation = effects.get('inventoryLiquidation');
      if (liquidation) {
        bursts.push(zombie.position.clone());
        if (liquidation.charges !== undefined && --liquidation.charges === 0) end(liquidation.id, 'spent');
      }
    }),
    events.on('hit', ({ target, melee }) => {
      if (state.over || !melee || !target?.type || target.noRewards) return;
      const loss = effects.get('lossPrevention');
      if (!loss) return;
      stagger(target.position, typeDef('lossPrevention'));
      if (loss.charges !== undefined && --loss.charges === 0) end(loss.id, 'spent');
    }),
    events.on('purchase', ({ kind, cost }) => {
      if (!state.over && cost > 0 && PRICE_CATEGORY_NAMES.includes(kind)) end('employeeDiscount', 'spent');
    }),
  ];

  return {
    get active() { return [...effects.values()]; },
    useful, start, detonateClearance,
    stripModifiers(targetStats) {
      for (const effect of effects.values()) {
        for (const [key, factor] of Object.entries(effect.modifiers ?? {})) targetStats[key as NumericStatKey] /= factor;
        if (effect.id === 'blackFriday') targetStats.instantKill = false;
      }
      return targetStats;
    },
    cleanSpill(position) {
      const spill = effects.get('spillCleanup');
      if (!spill || spill.radius === undefined || !near(position, spill.position, spill.radius)) return false;
      end(spill.id, 'mopped');
      return true;
    },
    clearBossRewards() {
      for (const effect of effects.values()) if (effect.bossReward) end(effect.id, 'roundDiscard');
    },
    update(dt) {
      let quiet: boolean | null = null; // (worked out once, only if a holdWhileQuiet benefit is running)
      for (const effect of [...effects.values()]) {
        const def = typeDef(effect.id);
        // A jackpot's clock waits while no zombie is up to fight (between waves, the round break, all spawns still rising).
        if (def.holdWhileQuiet) {
          if (quiet === null) quiet = living().length === 0;
          effect.held = quiet;
          if (quiet) continue;
        }
        const step = Math.min(dt, effect.remaining);
        effect.remaining -= dt;
        effect.elapsed += step;
        if (effect.id === 'paidBreak' && near(effect.position, player.position, def.radius ?? 0)) {
          const healing = effect.healing ?? 0;
          const heal = Math.max(0, Math.min(healing, (def.healPerSecond ?? 0) * step, stats.maxHealth - stats.health));
          stats.health += heal;
          effect.healing = healing - heal;
          if (effect.healing <= 0) { end(effect.id, 'spent'); continue; }
        }
        if (effect.id === 'spillCleanup') {
          for (const z of living()) if (near(effect.position, z.position, def.radius ?? 0)) z.applySlow?.(def.slowSeconds ?? 0, def.slowFraction ?? 1);
          lureThroughSpill(effect, def, step);
        }
        if (effect.id === 'lossPrevention') {
          effect.pulse = Math.max(0, (effect.pulse ?? 0) - dt);
          if (player.isSprinting && effect.pulse === 0) {
            stagger(player.position, { radius: def.shoveRadius, stagger: def.shoveStagger });
            effect.pulse = def.shovePulseSeconds ?? 0;
          }
        }
        if (effect.targets) {
          effect.targets = effect.targets.filter((z) => z.isAlive && !z.removed);
          if (!effect.targets.length) { end(effect.id, 'targetLost'); continue; }
        }
        if (effect.remaining <= 0) end(effect.id);
      }
      const pending = bursts;
      bursts = [];
      const def = typeDef('inventoryLiquidation');
      for (const position of pending) {
        events.emit('incentiveBurst', { position, radius: def.radius ?? 0, color: def.color ?? 0 });
        for (const z of living()) if (near(position, z.position, def.radius ?? 0)) {
          const burstDamage = Math.max(def.damage ?? 0, Math.round((z.maxHealth ?? 0) * (def.healthFraction ?? 0)));
          z.takeHit?.({ damage: burstDamage, part: 'body', source: 'incentive' });
        }
      }
    },
    reset(reason = 'reset') {
      for (const id of [...effects.keys()]) end(id, reason);
      bursts = [];
    },
    dispose() { this.reset(); off.forEach((fn) => fn()); },
  };
}
