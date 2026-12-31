// =============================================================================
// ZOMBIE MANAGER
// Owns every zombie: spawning at the map's spawn markers, the shared flow-field
// navigation, handing out surround slots near the player, ticking each zombie,
// keeping zombies from overlapping each other or the player (never through
// walls), adding/removing them from the shootables list, and death effects.
// Waves (how many, how often, which type) are decided by game/rounds.ts, which calls spawn(typeId).
// =============================================================================

import * as THREE from 'three';
import { createTankDeaths } from './tankDeath.js';
import { setBakedGeometryCacheLimit, flushBakedGeometryCache } from './shopperBake.js';
import { perf } from '../config/performance.js';
import { feel } from '../config/feel.js';
import { mascotGold, mascotGoldTypes, mascotTypes, zombieTypes, zombieCrowd, zombieFailsafe, zombieSpawn } from '../config/zombies.ts';
import type { MascotVariantId, ZombieSoundConfig } from '../config/zombies.ts';
import { pickMascotVariant as pickMascotVariantImpl } from './mascotVariants.js';
import { bossTypes, bossSpectacle } from '../config/bosses.ts';
import type { BossId } from '../config/bosses.ts';
import { economy, zombieHealthFor, maxAliveForRound } from '../config/economy.ts';
import type { ZombieMixTypeId } from '../config/economy.ts';
import { createNavigation } from './navigation.js';
import { overlapsSolid } from '../world/collision.js';
import { castShot } from '../weapons/hitscan.ts';
import type { ShootableTarget } from '../weapons/hitscan.ts';
import type { ColliderList } from '../player/vault.ts';
import { Zombie } from './zombie.ts';
import type {
  MascotHelmet,
  ZombieBody,
  ZombieNavigation,
  ZombiePlayerTarget,
  ZombiePoint2,
  ZombieSoundEmitter,
  ZombieStaggerTuning,
  ZombieType,
  ZombieUpdateContext,
} from './zombie.ts';

const UP = new THREE.Vector3(0, 1, 0);
const pickMascotVariant = pickMascotVariantImpl as (round: number, zone?: string | null) => MascotVariantId;

/** A spawn marker from the map: its zone decides when it is open. */
export interface ZombieSpawnPoint {
  name?: string;
  zone: string;
  position: THREE.Vector3;
}

/** The player fields the manager reads. */
export interface ZombieManagerPlayer extends ZombiePlayerTarget {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  height: number;
}

/** Optional splatter tweaks. */
export interface ZombieSplatOptions {
  flesh?: boolean;
  speedScale?: number;
  direction?: { x: number; y: number; z: number } | null;
}

/** The visual effects the manager calls (fx/effects.js). */
export interface ZombieManagerEffects {
  splat(position: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[] | undefined, count?: number, options?: ZombieSplatOptions): void;
  pool(x: number, z: number, y: number): void;
  confetti(position: THREE.Vector3, normal: THREE.Vector3, spec: unknown): void;
}

/** Multi-floor navigation settings from the map. */
export interface ZombieManagerNavigationOptions {
  floors?: readonly number[];
  links?: readonly unknown[];
  queue?: string;
}

/** Options for one spawn. */
export interface ZombieSpawnOptions {
  variant?: MascotVariantId | null;
  gold?: boolean | null;
  nearest?: boolean;
  fanOwner?: Zombie | null;
  noRewards?: boolean;
  healthMultiplier?: number;
  spawnPoints?: readonly ZombieSpawnPoint[] | null;
}

/** Options supplied to createZombieManager. */
export interface ZombieManagerOptions {
  scene: THREE.Scene;
  colliders: ColliderList;
  player: ZombieManagerPlayer;
  shootables: ShootableTarget[];
  effects: ZombieManagerEffects;
  spawnPoints: readonly ZombieSpawnPoint[];
  isZoneOpen?: (zone: string) => boolean;
  getRound: () => number;
  getRounds?: (() => { lastShoppers?: boolean } | null | undefined) | null;
  getHealthRound?: (typeId: string, round: number) => number;
  getHealthMultiplier?: (typeId: string) => number;
  canAttack: () => boolean;
  onPlayerHit: (damage: number, zombie: Zombie, knockback?: ZombiePoint2 | null) => void;
  onKill?: ((zombie: Zombie) => void) | null;
  onHeadPop?: ((zombie: Zombie, info: { headshot: boolean; source: string }) => void) | null;
  onReclaim?: ((zombie: Zombie) => void) | null;
  onGold?: ((zombie: Zombie) => void) | null;
  onSound?: ((name: string, volume: number, emitter: ZombieSoundEmitter | null, def: ZombieSoundConfig | null) => void) | null;
  navigation?: ZombieManagerNavigationOptions | undefined;
}

/** Tuning for staggering every nearby zombie (e.g. revive shockwave). */
export interface ZombieStaggerNearbyTuning extends ZombieStaggerTuning {
  levelTolerance: number;
  radius: number;
}

/** The zombie manager returned by createZombieManager. */
export interface ZombieManager {
  zombies: Zombie[];
  nav: ZombieNavigation;
  readonly aliveCount: number;
  staggerNearby(player: ZombieBody, tuning: ZombieStaggerNearbyTuning): void;
  setSpawnBlocker(fn: ((x: number, y: number, z: number, radius: number) => boolean) | null): void;
  steerSpawns(points: readonly ZombieSpawnPoint[] | null, options?: { dropHeight?: number; onDrop?: ((zombie: Zombie) => void) | null }): void;
  playTankDeath(zombie: Zombie, mouth: THREE.Vector3): void;
  spawn(typeId?: string, at?: THREE.Vector3 | null, options?: ZombieSpawnOptions): Zombie | null;
  dismissFans(owner: Zombie, seconds: number): void;
  clearBosses(): void;
  clearNonBosses(options?: { puff?: boolean }): void;
  clear(): void;
  update(dt: number): void;
  render(frameTime: number, alpha: number): void;
}

interface TankDeathsController {
  start(zombie: Zombie, mouth: THREE.Vector3): void;
  has(zombie: Zombie): boolean;
  remove(zombie: Zombie): void;
  update(dt: number): void;
  render(alpha: number): void;
  clear(): void;
}

interface HelmetEntry {
  helmet: MascotHelmet;
  round: number;
  owner: Zombie;
}

interface SurroundSlot {
  x: number;
  z: number;
  ring: number;
  angle: number;
}

interface SurroundCandidate {
  z: Zombie | null;
  d: number;
}

/**
 * @param scene        three.js scene to add zombie models to
 * @param colliders    shared world collider list (walls, props, shutter, ...)
 * @param player       PlayerController (the target)
 * @param shootables   shared list the gun shoots at; zombies are added/removed here
 * @param effects      fx (splatter, dust)
 * @param spawnPoints  map markers: [{ name, zone, position }]
 * @param isZoneOpen   (zoneId) => boolean; zombies only spawn in zones the player has opened
 * @param getRound     () => current round number (for health scaling)
 * @param getHealthMultiplier optional () => extra health multiplier for every spawn (Closing Time's overtime; 1 otherwise)
 * @param canAttack    () => false once the player is dead
 * @param onPlayerHit  (damage, zombie) => apply a landed zombie hit to the player
 * @param onKill       optional (zombie) => called when a zombie dies (run stats, later points)
 * @param onHeadPop    optional (zombie, { headshot, source }) => the Mascot's helmet came off
 * @param onReclaim    optional (zombie) => Captain Coupon put his helmet back on
 * @param onGold       optional (zombie) => an Employee of the Month (a gold Mascot) just spawned
 * @param onSound      optional (name, volume, emitter, def) => play a zombie sound FROM `emitter` (the zombie, or { position });
 *                     def = its config/zombies.js sounds entry (profile, maxDistance). game/soundStage.js places it.
 * @param navigation   optional { floors, links } for maps with more than one floor (zombies/navigation.js)
 */
export function createZombieManager({
  scene,
  colliders,
  player,
  shootables,
  effects,
  spawnPoints,
  isZoneOpen = () => true,
  getRound,
  getRounds = null,
  getHealthRound = (typeId: string, round: number): number => round,
  getHealthMultiplier = (): number => 1,
  canAttack,
  onPlayerHit,
  onKill = null,
  onHeadPop = null,
  onReclaim = null,
  onGold = null,
  onSound = null,
  navigation = undefined,
}: ZombieManagerOptions): ZombieManager {
  // Every zombie type shares one grid for now; sized for the shopper.
  const base = zombieTypes.shopper;
  const nav = createNavigation(colliders, { radius: base.radius, height: base.height }, navigation as Parameters<typeof createNavigation>[2]) as ZombieNavigation;
  const zombies: Zombie[] = [];
  let spawnClock = 0;
  const lastSpawnAt = new Map<ZombieSpawnPoint, number>();
  // Zombie sounds go through here: the same sound never stacks within soundMinGapSeconds,
  // so a group of Mall Walkers squeaks like a group, not a wall of noise. The cues you must not miss (profile 'cue' or
  // 'boss': a charge, an attack winding up, a getaway) skip the gap. `emitter` is the zombie (or { position }) it comes from.
  let soundClock = 0;
  const lastSoundAt = new Map<string, number>();
  function playZombieSound(name: string, volume: number, emitter: ZombieSoundEmitter | null = null, def: ZombieSoundConfig | null = null): void {
    if (!onSound) return;
    const cue = def?.profile === 'cue' || def?.profile === 'boss';
    const minGap = def?.minGap ?? zombieCrowd.soundMinGapSeconds;
    if (!cue && soundClock - (lastSoundAt.get(name) ?? -Infinity) < minGap) return;
    lastSoundAt.set(name, soundClock);
    onSound(name, volume, emitter, def);
  }
  const ctx: ZombieUpdateContext = { nav, player, colliders, zombies, canAttack: true, onPlayerHit, onSound: playZombieSound };
  const scratch = new THREE.Vector3();
  let steered: readonly ZombieSpawnPoint[] | null = null; // spawn markers tried before the map's own (Build-A-Blaster's Returns Chute), or null
  let chuteDrop = 0, onChuteDrop: ((zombie: Zombie) => void) | null = null;
  let spawnBlocker: ((x: number, y: number, z: number, radius: number) => boolean) | null = null; // optional from bossDirector's encounter coordinator

  // Hard safety checks first. A rising zombie reserves its full ground-level body,
  // and a rescue ignores only the zombie being relocated. No safe point => retry later.
  // `nearest`: the safe point with the shortest route to the player, no dice (a debug spawn "near you").
  function pickSpawnPoint(type: ZombieType, ignoredZombie: Zombie | null = null, points: readonly ZombieSpawnPoint[] = spawnPoints, nearest = false): ZombieSpawnPoint | null {
    const candidates: { point: ZombieSpawnPoint; cost: number }[] = [];
    for (const point of points) {
      if (!isZoneOpen(point.zone)) continue;
      const p = point.position;
      if (Math.hypot(p.x - player.position.x, p.z - player.position.z) < zombieCrowd.minSpawnDistance) continue;
      if (!type.boss && spawnBlocker?.(p.x, p.y, p.z, type.radius + zombieSpawn.clearanceGap)) continue;
      const cost = nav.distanceToTarget(p.x, p.z, p.y);
      if (!Number.isFinite(cost)) continue;
      const occupied = zombies.some((z) => {
        if (z === ignoredZombie || !z.isAlive) return false;
        // Actors on another floor, above or below that body, do not occupy the point.
        if (z.position.y >= p.y + type.height || z.position.y + z.type.height <= p.y) return false;
        const clearance = type.radius + z.type.radius + zombieSpawn.clearanceGap;
        return Math.hypot(p.x - z.position.x, p.z - z.position.z) < clearance;
      });
      if (!occupied) candidates.push({ point, cost });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.cost - b.cost);
    if (nearest) return candidates[0].point;
    // The field includes wall penalties: cost is a route ranking, not literal walking meters.
    const maxCost = candidates[0].cost + zombieSpawn.neighbourhoodCostAllowance;
    const neighbourhood = candidates.filter((c) => c.cost <= maxCost);
    const ready = neighbourhood.filter(({ point }) =>
      spawnClock - (lastSpawnAt.get(point) ?? -Infinity) >= zombieSpawn.reuseCooldownSeconds,
    );
    // Relax cooldowns inside the neighbourhood, never player distance or body clearance.
    const pool = ready.length > 0 ? ready : neighbourhood;
    const count = Math.random() < zombieSpawn.nearbyChance
      ? Math.min(pool.length, zombieSpawn.nearestCount) : pool.length;
    return pool[Math.floor(Math.random() * count)].point;
  }

  // Walk / jog / run, picked by chance from the round's row in type.gaitsByRound.
  function pickGaitSpeed(type: ZombieType, round: number): number {
    if (!type.gaitsByRound) return type.speed;
    let row = type.gaitsByRound[0];
    for (const r of type.gaitsByRound) if (round >= r.fromRound) row = r;
    let roll = Math.random();
    for (const gait of Object.keys(type.gaits!)) {
      const chance = row[gait as keyof typeof row] ?? 0;
      if (roll < chance) return type.gaits![gait]!;
      roll -= chance;
    }
    return type.speed;
  }

  const tankDeaths = createTankDeaths() as TankDeathsController;
  function onZombieDeath(zombie: Zombie): void {
    if (zombie.returned) {
      if (onKill) onKill(zombie);
      return;
    }
    // A final burst of splatter from the chest, carrying the killing blow's directional momentum.
    scratch.copy(zombie.position);
    scratch.y += zombie.type.hitbox.bodyTop! * 0.75;
    if (zombie.type.boss) {
      effects.confetti(scratch, UP, bossSpectacle.death);
      if (onKill) onKill(zombie);
      return;
    }
    effects.splat(scratch, UP, zombie.type.splatColors, zombie.type.deathSplatCount, {
      flesh: !zombie.type.plastic,
      speedScale: zombie.deathImpulse ?? 1,
      direction: zombie.lastHitDir ?? null,
    });
    if (!zombie.type.plastic) effects.pool(zombie.position.x, zombie.position.z, zombie.position.y); // (red splatter only)
    if (onKill) onKill(zombie);
  }

  // Mascots' fallen helmets: on the floor until the round ends, whatever became of the body. Each knows its owner, so
  // Captain Coupon can come back for his (and the cap never sweeps up a helmet he still means to fetch).
  const helmets: HelmetEntry[] = []; // [{ helmet, round, owner }]
  const helmetRay = new THREE.Vector3();
  function keepHelmet(zombie: Zombie, { helmet, headshot, source }: { helmet: MascotHelmet; headshot: boolean; source: string }): void {
    const { leftHelmets } = zombie.type.mascot!;
    // It lands short of any wall in the way, or it would sit half inside it for the rest of the round.
    scratch.copy(zombie.position).setY(zombie.position.y + leftHelmets.rayHeight);
    helmetRay.copy(helmet.landing).setY(scratch.y).sub(scratch);
    const length = helmetRay.length();
    if (length > 1e-3) {
      const { worldHit, end } = castShot(scratch, helmetRay.normalize(), length, colliders, []);
      if (worldHit) helmet.setReach(Math.max(0, (end.distanceTo(scratch) - leftHelmets.wallMargin) / length));
    }
    helmets.push({ helmet, round: getRound(), owner: zombie });
    zombie.mascotHelmet = helmet;
    // Over the cap: the oldest helmet nobody is coming back for goes (the oldest of all if every one is wanted).
    while (helmets.length > leftHelmets.max) {
      const i = helmets.findIndex(({ owner }) => !owner.mascotWantsHelmet);
      helmets.splice(Math.max(0, i), 1)[0].helmet.dispose();
    }
    if (onHeadPop) onHeadPop(zombie, { headshot, source });
  }
  // Captain Coupon picked his helmet up ('lift': it is in his hands, off the floor) or has it on again ('done').
  function reclaimHelmet(zombie: Zombie, phase: 'lift' | 'done'): void {
    if (phase === 'lift') {
      const i = helmets.findIndex(({ owner, helmet }) => owner === zombie && helmet === zombie.mascotHelmet);
      if (i !== -1) helmets.splice(i, 1)[0].helmet.dispose();
    } else if (onReclaim) onReclaim(zombie);
  }
  function updateHelmets(dt: number): void {
    const round = getRound();
    for (let i = helmets.length - 1; i >= 0; i--) {
      if (helmets[i].round === round) helmets[i].helmet.update(dt, player.position);
      else helmets.splice(i, 1)[0].helmet.dispose();
    }
  }

  const stepTol = feel.movement.stepTolerance;
  const trial = new THREE.Vector3();

  // Move `pos` by (mx, mz) only if that doesn't put the body inside a wall or prop.
  // Returns true if it moved. (A crowd must never shove anyone through a wall.)
  function shoveIfClear(pos: THREE.Vector3, mx: number, mz: number, radius: number, height: number): boolean {
    trial.set(pos.x + mx, pos.y, pos.z + mz);
    if (overlapsSolid(trial, radius, height, colliders, stepTol)) return false;
    pos.x = trial.x;
    pos.z = trial.z;
    return true;
  }

  // Push the player out of any zombie they're overlapping, so zombies are solid to walk into.
  // If the player is pinned against a wall, the zombie is pushed back instead.
  function keepPlayerOutOfZombies(): void {
    const p = player.position;
    for (const z of zombies) {
      if (!z.isAlive || z.state === 'spawning') continue;
      const verticalOverlap = p.y < z.position.y + z.type.height && p.y + player.height > z.position.y;
      if (!verticalOverlap) continue;
      let dx = p.x - z.position.x;
      let dz = p.z - z.position.z;
      let d = Math.hypot(dx, dz);
      const minD = z.type.radius + feel.player.radius;
      if (d >= minD) continue;
      if (d < 1e-4) {
        dx = 1; // exactly on top of each other: pick any direction
        dz = 0;
        d = 0;
      }
      const len = Math.hypot(dx, dz);
      const push = minD - d;
      const nx = dx / len;
      const nz = dz / len;
      if (!shoveIfClear(p, nx * push, nz * push, feel.player.radius, player.height)) {
        if (!z.frozen && !z.hold) shoveIfClear(z.position, -nx * push, -nz * push, z.type.radius, z.type.height);
      }
    }
  }

  // Hard rule after moving: no two zombies overlap. Each gives way half (or all, if the other is
  // against a wall). Spacing steering keeps this rare; this catches what it can't (doorways, crowds).
  function resolveZombieOverlaps(): void {
    const minSpacing = zombieCrowd.minSpacing;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < zombies.length; i++) {
        const a = zombies[i];
        if (!a.isAlive || a.state === 'spawning') continue;
        for (let j = i + 1; j < zombies.length; j++) {
          const b = zombies[j];
          if (!b.isAlive || b.state === 'spawning') continue;
          // (One above or below the other, on another floor: they are not in each other's way.)
          if (b.position.y >= a.position.y + a.type.height || b.position.y + b.type.height <= a.position.y) continue;
          let dx = b.position.x - a.position.x;
          let dz = b.position.z - a.position.z;
          let d = Math.hypot(dx, dz);
          if (d >= minSpacing) continue;
          if (d < 1e-4) {
            dx = Math.random() - 0.5;
            dz = Math.random() - 0.5;
            d = Math.hypot(dx, dz);
          }
          const nx = dx / d;
          const nz = dz / d;
          const overlap = minSpacing - Math.min(d, minSpacing);
          const half = overlap / 2;
          const aCanMove = !a.frozen && (!a.hold || (!b.hold && !b.frozen));
          const bCanMove = !b.frozen && (!b.hold || (!a.hold && !a.frozen));
          const aMoved = aCanMove && shoveIfClear(a.position, -nx * half, -nz * half, a.type.radius, a.type.height);
          const bMoved = bCanMove && shoveIfClear(b.position, nx * (aMoved ? half : overlap), nz * (aMoved ? half : overlap), b.type.radius, b.type.height);
          if (!bMoved && aMoved) shoveIfClear(a.position, -nx * half, -nz * half, a.type.radius, a.type.height);
        }
      }
    }
  }

  // --- Failsafe: stuck / lost zombies ------------------------------------------------
  // A zombie that fell out of the world, or that's far from the player and has barely moved (or
  // can't reach them) for a while, rises again at a fresh spawn point. It keeps its health and
  // nobody gets points, so a round can't hang on one wedged zombie. Zombies near the player
  // (crowding, attacking) are never touched.
  function rescueStuckZombies(dt: number): void {
    const fs = zombieFailsafe;
    for (const z of zombies) {
      if (!z.isAlive || z.state === 'spawning') continue;
      if ((z.frozen || z.hold || z.controlled) && z.position.y >= fs.fallOutHeight) {
        z.stuckTimer = 0; z.stuckFrom.x = z.position.x; z.stuckFrom.z = z.position.z; continue;
      }
      if (z.position.y < fs.fallOutHeight) {
        rescue(z);
        continue;
      }
      z.stuckTimer += dt;
      if (z.stuckTimer < fs.checkSeconds) continue;
      const moved = Math.hypot(z.position.x - z.stuckFrom.x, z.position.z - z.stuckFrom.z);
      // (Near on the map but a floor above or below is not near: nobody is crowding or attacking from there.)
      const far = z.distanceTo(player) > fs.ignoreWithinMeters || Math.abs(z.position.y - player.position.y) > z.type.height;
      const unreachable = nav.distanceToTarget(z.position.x, z.position.z, z.position.y) === Infinity;
      if (far && (moved < fs.minMoveMeters || unreachable)) rescue(z);
      z.stuckTimer = 0;
      z.stuckFrom.x = z.position.x;
      z.stuckFrom.z = z.position.z;
    }
  }

  function rescue(z: Zombie): void {
    const point = pickSpawnPoint(z.type, z);
    if (!point) return; // nowhere better right now: try again at the next check
    const yaw = Math.atan2(-(player.position.x - point.position.x), -(player.position.z - point.position.z));
    z.respawnAt(point.position, yaw);
    lastSpawnAt.set(point, spawnClock);
    z.stuckTimer = 0;
    z.stuckFrom.x = z.position.x;
    z.stuckFrom.z = z.position.z;
    scratch.copy(z.position);
    scratch.y += 0.05;
    effects.splat(scratch, UP, zombieCrowd.spawnDustColors, zombieCrowd.spawnDustCount);
  }

  // --- Surround slots -------------------------------------------------------------
  // Rings of spots around the player (inner ring at arm's length). Zombies near the player
  // (with a clear line to them) each claim one, so a crowd fans out around you instead of
  // queueing behind each other. A zombie keeps its slot while it stays free and valid.
  const slotPoint = { x: 0, z: 0 };
  const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
  let playerStillTime = 0; // seconds the player has been (nearly) standing still
  // Preallocated containers reused at 60 Hz to avoid per-tick Map/Set/object churn.
  const surroundSlots = new Map<number, SurroundSlot>();
  const surroundSlotPool: SurroundSlot[] = [];
  const surroundCandidates: SurroundCandidate[] = [];
  const surroundCandPool: SurroundCandidate[] = [];
  const surroundTaken = new Set<number>();
  const compareCandidates = (a: SurroundCandidate, b: SurroundCandidate): number => a.d - b.d;

  function assignSurroundSlots(dt: number): void {
    const crowd = zombieCrowd;
    const p = player.position;
    const contact = base.radius + feel.player.radius + crowd.contactGap;

    // How far around the player a zombie may go: only its own side while the player keeps moving,
    // widening to the full circle once they've stood still for a moment.
    const playerSpeed = Math.hypot(player.velocity.x, player.velocity.z);
    playerStillTime = playerSpeed < crowd.playerStillSpeed ? playerStillTime + dt : 0;
    const wrap = Math.max(0, Math.min(1, (playerStillTime - crowd.wrapAfterStillSeconds) / crowd.wrapSeconds));
    const sector = (crowd.surroundSectorDegrees + (180 - crowd.surroundSectorDegrees) * wrap) * (Math.PI / 180);

    // Build this tick's valid slots (walkable, and no wall between the player and the slot).
    surroundSlots.clear();
    let poolIdx = 0;
    for (let ring = 0; ring < crowd.surroundRings; ring++) {
      const radius = contact + ring * crowd.surroundRingSpacing;
      const count = Math.max(1, Math.floor((2 * Math.PI * radius) / crowd.surroundSlotSpacing));
      const stagger = (ring % 2) * (Math.PI / count); // rings offset so outer zombies stand in the gaps
      for (let k = 0; k < count; k++) {
        const angle = stagger + (k * 2 * Math.PI) / count;
        slotPoint.x = p.x + Math.cos(angle) * radius;
        slotPoint.z = p.z + Math.sin(angle) * radius;
        if (!nav.isWalkableAt(slotPoint.x, slotPoint.z, p.y)) continue;
        if (!nav.clearLine(p.x, p.z, slotPoint.x, slotPoint.z, p.y)) continue;
        let slotObj = surroundSlotPool[poolIdx];
        if (!slotObj) surroundSlotPool[poolIdx] = slotObj = { x: 0, z: 0, ring: 0, angle: 0 };
        poolIdx++;
        slotObj.x = slotPoint.x; slotObj.z = slotPoint.z; slotObj.ring = ring; slotObj.angle = angle;
        surroundSlots.set(ring * 1000 + k, slotObj);
      }
    }

    // Who's close enough to take a slot? Nearest first, so the front of the crowd gets the inner ring.
    surroundCandidates.length = 0;
    let candIdx = 0;
    const playerLayer = nav.layerOf(p.y);
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      z.slot = null;
      if (!z.isAlive || z.type.boss || z.state === 'spawning') continue;
      const d = z.distanceTo(player);
      if (d > crowd.surroundRadius) continue;
      if (nav.layerOf(z.position.y) !== playerLayer) continue; // (a zombie on another floor takes the route to you, not a slot)
      if (!nav.clearLine(z.position.x, z.position.z, p.x, p.z, p.y)) continue;
      let entry = surroundCandPool[candIdx];
      if (!entry) surroundCandPool[candIdx] = entry = { z: null, d: 0 };
      candIdx++;
      entry.z = z; entry.d = d;
      surroundCandidates.push(entry);
    }
    surroundCandidates.sort(compareCandidates);

    surroundTaken.clear();
    for (let i = 0; i < surroundCandidates.length; i++) {
      const z = surroundCandidates[i].z!;
      // Only slots on my side of the player (the sector widens when the player stands still).
      const bearing = Math.atan2(z.position.z - p.z, z.position.x - p.x);
      // Innermost ring with a free slot on my side (inner rings fill first, so zombies close in).
      let freeRing = Infinity;
      for (const [k, s] of surroundSlots) {
        if (!surroundTaken.has(k) && s.ring < freeRing && Math.abs(wrapAngle(s.angle - bearing)) <= sector) freeRing = s.ring;
      }
      if (freeRing === Infinity) {
        z.slotKey = null;
        continue; // nothing free on my side: follow the route with spacing (bunching up behind)
      }
      // Keep my slot if it's still there, on my side, nobody nearer took it, and nothing's free further in.
      const prev = z.slotKey !== null ? surroundSlots.get(z.slotKey) : null;
      let key = prev && !surroundTaken.has(z.slotKey!) && Math.abs(wrapAngle(prev.angle - bearing)) <= sector && prev.ring <= freeRing ? z.slotKey! : null;
      if (key === null) {
        // Otherwise the free slot on that ring, on my side, closest to me.
        let best = Infinity;
        for (const [k, s] of surroundSlots) {
          if (surroundTaken.has(k) || s.ring !== freeRing || Math.abs(wrapAngle(s.angle - bearing)) > sector) continue;
          const d = Math.hypot(s.x - z.position.x, s.z - z.position.z);
          if (d < best) {
            best = d;
            key = k;
          }
        }
      }
      if (key === null) {
        z.slotKey = null;
        continue; // all slots taken: just follow the route with spacing
      }
      surroundTaken.add(key);
      const s = surroundSlots.get(key)!;
      if (!z._slotPoint) z._slotPoint = { x: 0, z: 0 };
      z._slotPoint.x = s.x;
      z._slotPoint.z = s.z;
      z.slot = z._slotPoint;
      z.slotKey = key;
    }
    for (let i = 0; i < zombies.length; i++) if (!zombies[i].slot) zombies[i].slotKey = null;
  }

  let updating = false; // true while update() walks the zombie list

  function removeActor(index: number): void {
    const [zombie] = zombies.splice(index, 1);
    zombie.clearBossEffects();
    zombie.model.dispose();
    const target = shootables.indexOf(zombie);
    if (target !== -1) shootables.splice(target, 1);
  }

  return {
    zombies,
    nav,

    get aliveCount() {
      return zombies.reduce((n, z) => n + (z.isAlive ? 1 : 0), 0);
    },

    staggerNearby(player: ZombieBody, tuning: ZombieStaggerNearbyTuning): void {
      const origin = player.position;
      for (const zombie of zombies) {
        if (!zombie.isAlive || zombie.type.boss || zombie.state === 'spawning') continue;
        const { x, y, z } = zombie.position;
        if (Math.abs(y - origin.y) > tuning.levelTolerance || Math.hypot(x - origin.x, z - origin.z) > tuning.radius) continue;
        if (!zombie.wallBetween(player, colliders)) zombie.staggerAway(origin, tuning);
      }
    },

    setSpawnBlocker(fn: ((x: number, y: number, z: number, radius: number) => boolean) | null): void {
      spawnBlocker = fn;
    },

    // Steer new spawns to these markers ({ zone, position }) while they are usable; null = back to normal. Only WHERE
    // changes: rounds still decides how many, so this adds no zombies. A failsafe rescue ignores it.
    steerSpawns(points: readonly ZombieSpawnPoint[] | null, { dropHeight = 0, onDrop = null }: { dropHeight?: number; onDrop?: ((zombie: Zombie) => void) | null } = {}): void {
      steered = points;
      chuteDrop = dropHeight;
      onChuteDrop = onDrop;
    },

    // A corpse flies into `mouth` (Build-A-Blaster's Stuffing Tank) instead of lying where it fell.
    playTankDeath(zombie: Zombie, mouth: THREE.Vector3): void {
      tankDeaths.start(zombie, mouth);
    },

    // Spawn one zombie of `typeId` at a good spawn point (or at `at`, a Vector3, if given).
    // Returns the zombie, or null if no spawn point is usable right now. `spawnPoints` optionally restricts safe selection
    // to those markers (booked bosses and parking backup); it never falls back outside that list.
    // Options: `variant` = the Mascot costume to wear (otherwise picked here, see below); `gold` = true / false for an
    // Employee of the Month or not (otherwise rolled here); `nearest` = the safe spawn point closest to the player
    // instead of a random nearby one (debug); `fanOwner` / `healthMultiplier` = a boss's summoned fan (no rewards, never
    // past the round's max alive, never out of the chute).
    spawn(typeId = 'shopper', at: THREE.Vector3 | null = null, { variant = null, gold = null, nearest = false, fanOwner = null, noRewards = false, healthMultiplier = 1, spawnPoints: requestedPoints = null }: ZombieSpawnOptions = {}): Zombie | null {
      setBakedGeometryCacheLimit(perf.shopperBake?.lruEntries ?? 256);
      if (fanOwner && zombies.filter(z => z.isAlive).length >= maxAliveForRound(getRound())) return null;
      const cap = economy.zombieMix[typeId as ZombieMixTypeId]?.maxAlive;
      if (cap && zombies.filter(z => z.isAlive && z.type.id === typeId).length >= cap) typeId = 'shopper';
      let type: ZombieType = bossTypes[typeId as BossId] ?? zombieTypes[typeId as keyof typeof zombieTypes];
      const chute = type.boss || fanOwner || requestedPoints ? null : steered;
      const chutePoint = at || !chute ? null : pickSpawnPoint(type, null, chute, nearest);
      const point = at ? null : chutePoint || pickSpawnPoint(type, null, requestedPoints ?? spawnPoints, nearest);
      const basePos = at ?? point?.position;
      if (!basePos) return null;
      const position = basePos.clone();
      const yaw = Math.atan2(-(player.position.x - position.x), -(player.position.z - position.z));
      const round = getRound();
      // A Mascot's costume, now the spot is known: a costume's home zones make it likelier there (no bias out of the
      // Returns Chute or at an explicit spot). Every costume shares the Mascot's size, so the spot suits them all.
      // Then, from mascotGold.fromRound, maybe the gold version of it: never while another one is alive.
      if (type.mascot) {
        const costume: MascotVariantId = variant ?? pickMascotVariant(round, point && !chutePoint ? point.zone : null);
        const golden = (gold ?? (round >= mascotGold.fromRound && Math.random() < mascotGold.chance))
          && !zombies.some((z) => z.isAlive && z.type.gold);
        type = golden ? mascotGoldTypes[costume] : mascotTypes[costume];
      }
      const speed = pickGaitSpeed(type, round);
      // Overtime (game/closingTime.js) and per-mode boss curves (game/runRules.ts) scale zombie and boss HP at spawn time.
      const extra = getHealthMultiplier(typeId);
      const healthRound = getHealthRound(typeId, round);
      const health = extra === 1 ? zombieHealthFor(typeId, healthRound) * healthMultiplier : Math.round(zombieHealthFor(typeId, healthRound) * healthMultiplier * extra);
      // Which Shopper look it wears (zombie.lookSeed): ONE draw per spawn, whatever the look turns out to be (building it
      // never touches Math.random: zombieModel.js), so seeded tests stay put when a look changes.
      const lookSeed = Math.floor(Math.random() * 2147483646) + 1;
      const zombie = new Zombie({ type, health: type.gold ? Math.round(health * mascotGold.healthMultiplier) : health, position, yaw, speed, round, lookSeed });
      zombie.fanOwner = fanOwner;
      zombie.noRewards = Boolean(fanOwner || noRewards);
      zombie.onDeath = onZombieDeath;
      zombie.onHeadPop = keepHelmet;
      if (type.mascot) zombie.onReclaim = reclaimHelmet;
      zombie.stuckTimer = 0; // failsafe bookkeeping (see rescueStuckZombies)
      zombie.stuckFrom = { x: position.x, z: position.z };
      scene.add(zombie.model.root);
      zombies.push(zombie);
      shootables.push(zombie);
      if (point) lastSpawnAt.set(point, spawnClock);
      if (type.gold) onGold?.(zombie);
      // Out of the Returns Chute: it falls out of the hatch rather than rising through the floor (no dust).
      if (point && chute?.includes(point)) {
        zombie.dropHeight = chuteDrop;
        zombie.updateHitboxes();
        onChuteDrop?.(zombie);
        return zombie;
      }
      // Floor-tile dust as it breaks through.
      scratch.copy(position);
      scratch.y += 0.05;
      effects.splat(scratch, UP, zombieCrowd.spawnDustColors, zombieCrowd.spawnDustCount);
      return zombie;
    },

    dismissFans(owner: Zombie, seconds: number): void {
      for (const z of zombies) if (z.fanOwner === owner && z.isAlive) {
        z.leaveTimer = seconds;
        z.controlled = true;
        z.control = (dt, ctx) => { z.standStill(dt, ctx); return true; };
        if (seconds === 0) z.removed = true;
      }
    },

    // Mid-update (the boss's own blow killed you) the array is being walked: splicing it would skip the next zombie's tick and
    // dispose the boss's model under its own update. So there the boss only leaves the shootables and is swept at the end.
    clearBosses(): void {
      for (let i = zombies.length - 1; i >= 0; i--) {
        if (!zombies[i].type.boss) continue;
        tankDeaths.remove(zombies[i]);
        if (!updating) { removeActor(i); continue; }
        zombies[i].removed = true;
        const target = shootables.indexOf(zombies[i]);
        if (target !== -1) shootables.splice(target, 1);
      }
    },

    // Boss Rush (`bossEndsWave`): dismiss all remaining non-boss fodder immediately with a clean puff, no kill credit.
    clearNonBosses({ puff = true }: { puff?: boolean } = {}): void {
      for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (z.type.boss) continue;
        if (puff && z.isAlive && effects) {
          scratch.copy(z.position);
          scratch.y += 0.9;
          effects.splat(scratch, UP, zombieCrowd.spawnDustColors, 10);
        }
        tankDeaths.remove(z);
        if (!updating) { removeActor(i); continue; }
        z.removed = true;
        const target = shootables.indexOf(z);
        if (target !== -1) shootables.splice(target, 1);
      }
    },

    // Remove every zombie immediately (debug).

    clear(): void {
      tankDeaths.clear();
      for (let i = zombies.length - 1; i >= 0; i--) removeActor(i);
      lastSpawnAt.clear();
      spawnClock = 0;
      for (const { helmet } of helmets) helmet.dispose();
      helmets.length = 0;
      setBakedGeometryCacheLimit(0);
      flushBakedGeometryCache();
    },

    // Fixed-tick update.
    update(dt: number): void {
      updating = true; // (clearBosses mid-update only marks; the sweep below removes)
      spawnClock += dt;
      soundClock += dt;
      nav.update(dt, player.position);
      ctx.canAttack = canAttack();
      ctx.deferHitboxes = true; // manager refreshes every alive zombie's hitboxes once below, after overlap shoves
      assignSurroundSlots(dt);
      for (const z of zombies) {
        if (z.leaveTimer !== undefined) {
          z.leaveTimer -= dt;
          if (z.leaveTimer <= 1e-9) z.removed = true;
        }
        if (!z.removed) z.update(dt, ctx);
      }
      tankDeaths.update(dt);
      updateHelmets(dt);
      resolveZombieOverlaps();
      keepPlayerOutOfZombies();
      rescueStuckZombies(dt);
      // With economy.rounds.lastShoppers.speedUp (off by default), the last shoppers of a round speed up to their type's
      // fastest gait. (Not bosses; types without gaits keep their one speed.)
      if (economy.rounds.lastShoppers.speedUp && getRounds?.()?.lastShoppers) {
        for (const z of zombies) {
          if (!z.isAlive || z.type.boss || !z.type.gaits) continue;
          const fastSpeed = z.type.gaits.run ?? z.type.gaits.jog ?? z.speed;
          if (z.speed < fastSpeed) z.speed = fastSpeed;
        }
      }
      // The shoves above move zombies after they placed their hitboxes: move the hitboxes too,
      // or a shot at a shoved zombie's head could miss what you see.
      for (const z of zombies) if (z.isAlive) z.updateHitboxes();

      // Clean up corpses that have finished sinking.
      for (let i = zombies.length - 1; i >= 0; i--) {
        const z = zombies[i];
        if (!z.removed) continue;
        removeActor(i);
      }
      updating = false;
    },

    // Every rendered frame: animate and interpolate the models.
    render(frameTime: number, alpha: number): void {
      for (const z of zombies) if (!tankDeaths.has(z)) z.model.update(frameTime, z, alpha);
      tankDeaths.render(alpha);
    },
  };
}
