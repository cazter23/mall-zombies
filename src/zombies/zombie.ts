// =============================================================================
// ZOMBIE
// One zombie: state machine, movement, hitboxes. Runs on the fixed tick.
// Implements the "shootable" interface from weapons/hitscan.ts, so the staple
// gun (headshots, hit markers, splatter) works on it with no extra code.
//
// States:
//   spawning -> rises out of the floor (can already be shot)
//   chasing  -> follows the flow field toward the player (along its own lane), then near the
//               player walks to its own surround slot (assigned by the manager), stops there
//   windup   -> nearly in reach (no wall between): arms raised (the telegraph) while still
//               stepping straight at the player at full speed
//              (the last attack.slamSeconds of it are the slam coming down)
//   swing    -> the slam lands as this starts: the player is hit only if still in reach and in front;
//               then a short follow-through
//   (back to chasing, with a recovery before it may attack again: long after a hit, short after a miss)
//   Types with `winded` (Mall Walker) are winded after every swing instead: they stand panting
//   (no attacks), then follow slowly for a moment (windedTimer; still the 'chasing' state)
//   Types with `charge` (Cart Pusher), from chasing with a clear, wide lane at mid range:
//   chargeTelegraph -> stands rattling its cart, turning to aim; the direction LOCKS at the end
//   charging        -> straight line at charge speed; hits the player once (damage + knockback) ->
//   chargeRecover   -> stands a moment, then chasing again
//   crashed         -> the cart's nose hit something or it ran out of charge: stunned, takes extra damage
//   Mascots (type.mascot), still 'chasing': at half health the helmet pops (mascotHeadOff), it shakes (mascotRage),
//   then rushes. Captain Coupon (mascot.reclaim) first walks back for his helmet (mascotSeek) and puts it on (mascotLift).
//   dead     -> tips over, lies there, sinks away, then `removed` is set
// =============================================================================

import * as THREE from 'three';
import { feel } from '../config/feel.ts';
import { zombieConfusion, zombieCrowd, zombieSoundCues } from '../config/zombies.ts';
import type { ZombieSoundConfig, ZombieTypeConfig } from '../config/zombies.ts';
import { workshopStuffings } from '../config/workshop.ts';
import { moveAndCollide } from '../world/collision.ts';
import { createZombieModel } from './zombieModel.js';
import { applyZombieRim } from './zombieRim.js';
import { isObserved } from './observation.ts';
import { applyCartHitboxes } from './cartPose.ts';
import { updateConfusion } from './confusion.ts';
import type { HitPart } from '../weapons/gunStats.ts';
import type { TargetHitInput, TargetHitResult, TargetHitbox } from '../weapons/hitscan.ts';
import type { ColliderList } from '../player/vault.ts';

/** The zombie states a zombie moves through (bosses add their own, e.g. 'speechless'). */
export type ZombieState =
  | 'spawning'
  | 'chasing'
  | 'windup'
  | 'swing'
  | 'chargeTelegraph'
  | 'charging'
  | 'chargeRecover'
  | 'crashed'
  | 'dead'
  | 'speechless'
  | (string & {});

/** A zombie type: the normal config entry plus the optional boss/Last Customer fields. */
export type ZombieType = ZombieTypeConfig & {
  boss?: boolean;
  eldritch?: boolean;
  slowStrength?: number;
  damageFloor?: number;
  returnRequired?: boolean;
};

/** A 2D point in the crowd/navigation space. */
export interface ZombiePoint2 {
  x: number;
  z: number;
}

/** Anything with a world position (for distance checks). */
export interface ZombiePositioned {
  position: THREE.Vector3;
}

/** A body the zombie's melee can reach and hit. */
export interface ZombieBody extends ZombiePositioned {
  height: number;
}

/** The player fields the zombie AI reads. */
export interface ZombiePlayerTarget extends ZombieBody {
  getAim?(origin: THREE.Vector3, direction: THREE.Vector3): void;
  camera?: THREE.Camera | { aspect?: number } | null;
  velocity?: THREE.Vector3;
}

/** The pathfinding API the zombie AI uses. */
export interface ZombieNavigation {
  layerOf(y?: number): number;
  update(dt: number, target: THREE.Vector3): void;
  distanceToTarget(x: number, z: number, y?: number): number;
  directionTo(
    from: { x: number; y?: number; z: number },
    target: { x: number; y?: number; z: number },
    out: { x: number; z: number },
    options?: { laneOffset?: number; laneFade?: number; lookAhead?: number },
  ): boolean;
  isWalkableAt(x: number, z: number, y?: number): boolean;
  clearLine(x0: number, z0: number, x1: number, z1: number, y?: number): boolean;
  computeNow?(target: THREE.Vector3): void;
  markDirty?(): void;
  directionAway?(from: THREE.Vector3, out: { x: number; z: number }, options?: { lookAhead?: number }): boolean;
  rampAt?(x: number, y: number, z: number): unknown;
  reachablePoints?(y: number): { x: number; y: number; z: number }[];
  pathTo(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): { x: number; y: number; z: number }[] | null;
}

/** What a zombie hit changes about the damage roll. */
export interface ZombieImpact {
  flinch?: number;
  knockback?: number;
  hitstopSeconds?: number;
  deathImpulse?: number;
  [key: string]: unknown;
}

/** What a zombie's takeHit receives. */
export interface ZombieHitInput extends TargetHitInput {
  damage: number;
  part: HitPart;
  impact?: ZombieImpact | null;
}

/** What a zombie's takeHit reports. */
export interface ZombieHitResult extends TargetHitResult {
  killed: boolean;
  feedback: string;
}

/** Input passed to the boss hit hook. */
export interface ZombieBeforeHitInput {
  damage: number;
  part: HitPart;
  source: string;
  melee: boolean;
  direction: THREE.Vector3 | { x: number; y: number; z: number } | null;
  point: THREE.Vector3 | null;
  weaponId: string | null;
  mechanic: boolean;
}

/** What the boss hit hook can change. */
export interface ZombieBeforeHitResult {
  damageMultiplier?: number;
  feedback?: string;
  onApplied?: (info: { damage: number; part: HitPart; source: string; point: THREE.Vector3 | null }) => void;
}

/** Boss hook consulted before damage is applied. */
export type ZombieBeforeHitHook = (input: ZombieBeforeHitInput) => ZombieBeforeHitResult | null;

/** Boss hook that keeps extra (oriented) hitboxes in sync. */
export type ZombieExtraHitboxesHook = (baseY: number) => void;

/** Behavior hook that can take over a zombie's tick. */
export type ZombieControlHook = (dt: number, ctx: ZombieUpdateContext) => boolean;

/** What a zombie's tick reads and reports into. */
export interface ZombieUpdateContext {
  nav: ZombieNavigation;
  player: ZombiePlayerTarget;
  colliders: ColliderList;
  zombies: readonly Zombie[];
  canAttack: boolean;
  onPlayerHit: (damage: number, zombie: Zombie, knockback?: ZombiePoint2 | null) => void;
  onSound?: ((name: string, volume: number, emitter: Zombie, def: ZombieSoundConfig) => void) | null;
  deferHitboxes?: boolean;
}

/** The subset of the tick context that playing a sound needs. */
export interface ZombieSoundContext {
  player: ZombiePositioned;
  onSound?: ((name: string, volume: number, emitter: Zombie, def: ZombieSoundConfig) => void) | null;
}

/** Where a zombie sound came from (the zombie or its position). */
export type ZombieSoundEmitter = Zombie | { position: THREE.Vector3 };

/** The hold state an area effect or boss can put on a zombie. */
export interface ZombieHold {
  source: ZombiePositioned & { isAlive: boolean; removed?: boolean };
  seconds: number;
  point: THREE.Vector3;
}

/** Stagger tuning for staggerAway. */
export interface ZombieStaggerTuning {
  seconds: number;
  knockback: number;
  drag: number;
}

/** One active buff. */
export interface ZombieBuff {
  seconds: number;
  speed: number;
  damage: number;
}

/** One active burn. */
export interface ZombieBurn {
  perTick: number;
  tickSeconds: number;
  nextTick: number;
  left: number;
  weaponId: string | null;
  source: string;
}

/** One active confusion dose. */
export interface ZombieConfusion {
  left: number;
  damage: number;
  target: Zombie | null;
  retarget: number;
  weaponId: string | null;
  source: string;
}

/** A hitbox as shots see it. */
export interface ZombieHitbox extends TargetHitbox {
  part: HitPart;
  box: THREE.Box3;
  localBox?: THREE.Box3 | null;
  toLocal?: THREE.Matrix4;
  toWorld?: THREE.Matrix4;
}

/** A Mascot's fallen helmet. */
export interface MascotHelmet {
  landing: THREE.Vector3;
  rest: THREE.Vector3;
  gone: boolean;
  setReach(fraction: number): void;
  update(dt: number, target: THREE.Vector3): void;
  dispose(): void;
}

/** The model handle a Zombie owns. */
export interface ZombieModel {
  root: THREE.Group;
  hasBag?: boolean;
  releaseHead?(zombie: Zombie): MascotHelmet;
  updateHitboxes?(zombie: Zombie): ZombieHitbox[];
  beginReclaim?(zombie: Zombie): void;
  finishReclaim?(): void;
  dropReclaim?(): void;
  update(frameTime: number, zombie: Zombie, alpha: number): void;
  dispose(): void;
}

/** Options passed to a new Zombie. */
export interface ZombieOptions {
  type: ZombieType;
  health: number;
  position: THREE.Vector3;
  yaw: number;
  speed?: number;
  round?: number;
  lookSeed?: number | null;
}

const SLIP_ANGLE: number = workshopStuffings.popcornButter.puddle.slipAngle; // how far back a slipping zombie lies (radians)
const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
// One body wholly above or below the other (the Promenade over the Hallway): not in each other's way, whatever the map says.
const onAnotherFloor = (a: Zombie, b: Zombie): boolean => b.position.y >= a.position.y + a.type.height || b.position.y + b.type.height <= a.position.y;
const desired = { x: 0, z: 0 };
const reachRay = new THREE.Ray();
const reachHit = new THREE.Vector3();
const laneRay = new THREE.Ray();
// The periodic sounds (shuffle, groan, approach: config/zombies.js `sounds`) are timed by each zombie's own little random
// stream, never Math.random: a sound must not change what a seeded test (or a gait roll) gets next.
const PERIODIC_SOUNDS = ['shuffle', 'groan', 'approach'];
let soundSerial = 0;
function soundRandom(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Zombie {
  declare lookSeed: number | null;
  declare round: number;
  declare type: ZombieType;
  declare maxHealth: number;
  declare health: number;
  declare position: THREE.Vector3;
  declare prevPosition: THREE.Vector3;
  declare velocity: THREE.Vector3;
  declare yaw: number;
  declare prevYaw: number;
  declare speed: number;
  declare observed: boolean;
  declare observationHold: number;
  declare frozen: boolean;
  declare state: ZombieState;
  declare stateTime: number;
  declare flinchTimer: number;
  declare flinchDuration: number;
  declare flinchStrength: number;
  declare flinchPart: 'head' | 'body';
  declare flinchSide: number;
  declare hitstopTimer: number;
  declare staggerTimer: number;
  declare staggerDrag: number;
  declare slowTimer: number;
  declare slowFraction: number;
  declare slowKind: string | null;
  declare vulnerableTimer: number;
  declare vulnerableMultiplier: number;
  declare rungUpTimer: number;
  declare rungUpMultiplier: number;
  declare slipTimer: number;
  declare slipTotal: number;
  declare slipImmune: number;
  declare buffs: Map<object | string, ZombieBuff>;
  declare hold: ZombieHold | null;
  declare detour: { x: number; y: number; z: number } | null;
  declare control: ZombieControlHook | null;
  declare onBeforeHit: ZombieBeforeHitHook | null;
  declare updateExtraHitboxes: ZombieExtraHitboxesHook | null;
  declare bossBarState: { notice: string; tone?: 'guard' | 'warn' | 'exposed' } | null;
  declare damageTakenMultiplier: number;
  declare introTimer: number;
  declare introDuration: number;
  declare phaseShiftTimer: number;
  declare followers?: number;
  declare enraged?: boolean;
  declare eldritchPhase?: number;
  declare burn: ZombieBurn | null;
  declare confusion: ZombieConfusion | null;
  declare confusionImmune: number;
  declare dropHeight: number;
  declare deathImpulse: number;
  declare deathTwist: number;
  declare lastHitDir: { x: number; y: number; z: number } | null;
  declare attackCooldown: number;
  declare windupSeconds: number;
  declare windedTimer: number;
  declare chargeCooldown: number;
  declare chargeCheckTimer: number;
  declare chargeDir: { x: number; z: number };
  declare chargeLeft: number;
  declare killedByHeadshot: boolean;
  declare killedByMelee: boolean;
  declare killedByWeaponId: string | null;
  declare killedBy: string | null;
  declare killedAtDistance: number | null;
  declare killedAfterBounces: number | null;
  declare killedByProjectile: number | null;
  declare returned: boolean;
  declare firstWound: { weaponId: string | null; seconds: number } | null;
  declare woundedBy: Set<string>;
  declare removed: boolean;
  declare stepSoundTimer: number;
  declare huffSoundTimer: number;
  declare laneOffset: number;
  declare lookAhead: number;
  declare sideBias: number;
  declare swingHit: boolean;
  declare slot: ZombiePoint2 | null;
  declare slotKey: number | null;
  declare onDeath: ((zombie: Zombie) => void) | null;
  declare onHeadPop: ((zombie: Zombie, info: { helmet: MascotHelmet; headshot: boolean; source: string }) => void) | null;
  declare stuffedBy: string | null;
  declare mascotHeadOff: boolean;
  declare mascotDropAge: number | null;
  declare mascotWalkPhase: number;
  declare mascotRage: number;
  declare mascotSuitedSpeed: number;
  declare mascotHelmet: MascotHelmet | null;
  declare mascotSeek: number;
  declare mascotLift: number;
  declare mascotReclaims: number;
  declare mascotGaveUp: boolean;
  declare onReclaim: ((zombie: Zombie, phase: 'lift' | 'done') => void) | null;
  declare splatColors: readonly number[];
  declare hitboxes: ZombieHitbox[];
  declare model: ZombieModel;
  // Failsafe/manager bookkeeping.
  declare fanOwner: Zombie | null;
  declare noRewards: boolean;
  declare leaveTimer?: number;
  declare stuckTimer: number;
  declare stuckFrom: { x: number; z: number };
  declare _slotPoint?: ZombiePoint2;
  declare controlled?: boolean;
  declare skipGenericMelee?: boolean;
  // Optional boss/status view fields set by other systems.
  declare janitorDownPose?: number;
  declare janitorFallSide?: number;
  declare soundRng?: () => number;
  declare soundMuted?: Record<string, boolean>;
  declare soundTimers?: Record<string, number>;
  // `speed`: this zombie's gait speed in m/s (defaults to the type's base walk).
  // `round`: the round it spawned in (later rounds wind up their attacks faster).
  // `lookSeed`: which Shopper look it wears (zombies/shopperAppearance.js; the manager gives every spawn its own). Without
  // one the look is rolled from Math.random.
  constructor({ type, health, position, yaw, speed = type.speed, round = 1, lookSeed = null }: ZombieOptions) {
    this.lookSeed = lookSeed;
    this.round = round; // (a gun whose damage keeps up with the rounds reads it: weapons/gunStats.ts roundDamageScale)
    this.type = type;
    this.maxHealth = health;
    this.health = health;

    this.position = position.clone(); // feet
    this.prevPosition = position.clone();
    this.velocity = new THREE.Vector3();
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.speed = speed * (1 + (Math.random() * 2 - 1) * type.speedVariation);

    this.observed = false;
    this.observationHold = 0;
    this.frozen = false;
    this.state = 'spawning';
    this.stateTime = 0;
    this.flinchTimer = 0;
    this.flinchDuration = type.flinchSeconds;
    this.flinchStrength = 1;
    this.flinchPart = 'body';
    this.flinchSide = 1;
    this.hitstopTimer = 0;
    this.staggerTimer = 0;
    this.staggerDrag = 0;
    this.slowTimer = 0;
    this.slowFraction = 1;
    this.slowKind = null; // what slowed it ('smoothie', 'antifreeze', 'butter'...): only for how it looks (zombies/statusTint.js)
    this.vulnerableTimer = 0; // Smoothie: seconds it takes extra damage from everything
    this.vulnerableMultiplier = 1;
    this.rungUpTimer = 0; // Barcode Scanner: seconds it stays RUNG UP (game/rungUp.js): extra damage from everything, a kill bonus
    this.rungUpMultiplier = 1;
    this.slipTimer = 0; // Popcorn Butter: seconds it lies on the floor (headshots do extra); slipTotal = how long this fall is
    this.slipTotal = 0;
    this.slipImmune = 0; // seconds before it can slip again, so a puddle can't pin it down
    this.buffs = new Map(); // independent timers; strongest multiplier wins, never compounds
    this.hold = null; // { source, seconds, point }, independent of Mannequin observation
    this.detour = null; // { x, y, z } a point to walk through on the way to the player (Spill Cleanup: game/incentiveEffects.js)
    this.control = null; // behavior-owned function(dt, ctx): true when it handled movement
    this.onBeforeHit = null; // optional boss hook({ damage, part, source, melee, direction, point }) -> { damageMultiplier?, feedback?, onApplied? }
    this.updateExtraHitboxes = null; // optional boss hook(baseY) to keep oriented weakpoint boxes synced
    this.bossBarState = null; // optional { notice, tone?: 'guard' | 'warn' | 'exposed' } read by HUD boss bar
    this.damageTakenMultiplier = 1;
    this.introTimer = 0; // Boss Rush Grand Entrance: invulnerable dramatic arrival while boss bar fills 0 -> 100%
    this.introDuration = 0;
    this.phaseShiftTimer = 0; // Boss Rush 50% HP Phase 2 transition beat (80% damage resistance)
    this.burn = null; // Fryer Oil: { perTick, tickSeconds, nextTick, left, weaponId }, or null
    this.confusion = null; // Glitter: { left, damage, target, retarget, weaponId }, or null (zombies/confusion.ts)
    this.confusionImmune = 0; // seconds before it can be confused again
    this.dropHeight = 0; // > 0: it arrives by falling this far (the Returns Chute) rather than rising through the floor
    this.deathImpulse = 1;
    this.deathTwist = 0;
    this.lastHitDir = null;
    this.attackCooldown = 0; // seconds until it may start another attack
    const atk = type.attack;
    this.windupSeconds = Math.max(atk.minWindupSeconds, atk.windupSeconds - atk.windupShrinkPerRound * (round - 1));
    this.windedTimer = 0; // > 0 while winded after a swing (types with `winded`)
    // Charge (types with `charge`): cooldown, lane-check timer, the locked direction and how far is left.
    this.chargeCooldown = 0;
    this.chargeCheckTimer = Math.random() * (type.charge?.checkSeconds ?? 0);
    this.chargeDir = { x: 0, z: -1 };
    this.chargeLeft = 0;
    this.killedByHeadshot = false;
    this.killedByMelee = false;
    this.killedByWeaponId = null;
    // What the 'kill' event reports about the lethal hit and the first one (weapon skin role challenges read them; nothing pays by them):
    // distance = metres the lethal shot travelled (a ray to the hit, a ball's whole flight), bounces = a ball's bounces before it, or null;
    // firstWound = { weaponId, seconds }: what first took health off it and how long ago (its seconds run in update).
    // woundedBy = every weaponId (or, with none, the source: 'melee', 'hazard', 'equipment'...) that took health off it;
    // killedByProjectile = the id of the ball that made the lethal hit (weapons/ballistics.ts), else null.
    this.killedAtDistance = null;
    this.killedAfterBounces = null;
    this.killedByProjectile = null;
    this.firstWound = null;
    this.woundedBy = new Set();
    this.removed = false;
    // Chase sounds (types with `sounds`): random start so a group doesn't squeak in unison.
    this.stepSoundTimer = Math.random() * (type.sounds?.step?.interval ?? 0);
    this.huffSoundTimer = Math.random() * (type.sounds?.huff?.interval ?? 0); // set once the corpse has sunk away; the manager then deletes it

    // Crowd personality, so a horde doesn't move as one: its own lane beside the shared route,
    // how far down the route it looks, and which side it prefers to step around others.
    const crowd = zombieCrowd;
    this.laneOffset = (Math.random() * 2 - 1) * crowd.laneMaxOffset;
    this.lookAhead = crowd.lookAheadMin + Math.floor(Math.random() * (crowd.lookAheadMax - crowd.lookAheadMin + 1));
    this.sideBias = Math.random() < 0.5 ? -1 : 1;
    // Surround slot near the player, assigned each tick by the manager: { x, z } or null.
    this.swingHit = false; // did the last swing connect? (decides the recovery time)
    this.slot = null;
    this.slotKey = null;
    this.onDeath = null; // optional callback(zombie), set by the manager
    this.onHeadPop = null; // optional callback(zombie, { helmet, headshot, source }) for the Mascot, set by the manager
    this.stuffedBy = null; // the Build-A-Blaster gun whose stuffing last touched it (its kill counts for that gun)
    if (type.mascot) {
      this.mascotHeadOff = false;
      this.mascotDropAge = null;
      this.mascotWalkPhase = 0;
      this.mascotRage = 0; // seconds left of the warning before the rush
      this.mascotSuitedSpeed = this.speed; // (back to this when a helmet goes back on)
      this.mascotHelmet = null; // its fallen helmet (the manager's handle: { rest, gone }) while one lies on the floor
      // Captain Coupon (type.mascot.reclaim): seconds spent walking back to the helmet (-1 = not), seconds left of
      // putting it back on (0 = not), helmets put back so far, and whether he gave up on this one.
      this.mascotSeek = -1;
      this.mascotLift = 0;
      this.mascotReclaims = 0;
      this.mascotGaveUp = false;
      this.onReclaim = null; // optional callback(zombie, 'lift' | 'done'), set by the manager
    }

    // Shootable interface
    this.splatColors = type.splatColors;
    this.hitboxes = [
      { part: 'head', box: new THREE.Box3() },
      { part: 'body', box: new THREE.Box3() },
    ];

    if (type.cartHitbox) this.hitboxes.push({ part: 'body', box: new THREE.Box3() }); // the tipped cart (zombies/cartPose.ts)
    this.model = createZombieModel(type, { seed: lookSeed }) as ZombieModel;
    applyZombieRim(this.model.root, type); // (the soft edge glow: zombies/zombieRim.js)
    this.updateHitboxes();
  }

  get isAlive() {
    return this.state !== 'dead';
  }

  /** Winding up or landing a swing, or lining up / running a cart charge: an attack a shove would stop. */
  get isAttacking() {
    return this.state === 'windup' || this.state === 'swing' || this.state === 'chargeTelegraph' || this.state === 'charging';
  }

  get horizontalSpeed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  // Captain Coupon with his head off who still means to go back for it (his helmet must not be swept up meanwhile).
  get mascotWantsHelmet() {
    const reclaim = this.type.mascot?.reclaim;
    return !!reclaim && this.isAlive && this.mascotHeadOff && !this.mascotGaveUp && this.mascotReclaims < reclaim.maxReclaims;
  }

  setState(state: ZombieState): void {
    this.state = state;
    this.stateTime = 0;
  }

  // --- Shootable ---------------------------------------------------------------

  // `source`: what dealt the damage, for kill credit ('gun' by default, 'melee' for the box cutter,
  // later 'hazard' / 'effect'...). Read as zombie.killedBy by the 'kill' event (game/events.js).
  // `distance` / `bounces`: how far the shot travelled and a ball's bounces so far (reported on the kill only; they change no damage).
  takeHit({ damage, part, point = null, melee = false, source = melee ? 'melee' : 'gun', weaponId = null, direction = null, impact = null,
    distance = null, bounces = null, projectile = null, returnHit = false, mechanic = false }: ZombieHitInput): ZombieHitResult {
    if (!this.isAlive) return { killed: false, feedback: 'normal' };
    if (this.introTimer > 0 && !returnHit) return { killed: false, feedback: 'guarded' };
    if (!this.firstWound && damage > 0) this.firstWound = { weaponId, seconds: 0 };
    if (damage > 0) this.woundedBy.add(weaponId ?? source);
    const before = this.onBeforeHit?.({ damage, part, source, melee, direction, point, weaponId, mechanic }) ?? null;
    const beforeMul = before?.damageMultiplier ?? 1;
    damage *= beforeMul;
    damage *= this.damageTakenMultiplier;
    if (this.phaseShiftTimer > 0 && !returnHit) damage *= 0.2;
    if (this.vulnerableTimer > 0) damage *= this.vulnerableMultiplier; // (Smoothie: slowed zombies take more from everything)
    if (this.rungUpTimer > 0) damage *= this.rungUpMultiplier; // (Barcode Scanner: RUNG UP, more from everything)
    if (!this.type.boss && this.slipTimer > 0 && part === 'head') damage *= workshopStuffings.popcornButter.puddle.fallenHeadshotMultiplier; // (Popcorn Butter: non-bosses down)
    // A crashed Cart Pusher is wide open: hits do extra damage.
    if (this.state === 'crashed') damage *= this.type.charge!.crashDamageTakenMultiplier;
    const feedback = before?.feedback ?? (
      this.damageTakenMultiplier > 1.25 || this.state === 'crashed' ? 'exposed'
        : part === 'weakpoint' ? 'weakpoint'
          : (beforeMul < 0.85 || this.phaseShiftTimer > 0) ? 'guarded' : 'normal'
    );
    // The Last Customer can only cross her damage floor on an accepted return during Speechless.
    const returned = returnHit && (!this.type.returnRequired || this.state === 'speechless');
    this.health = Math.max(returned ? 0 : (this.type.damageFloor ?? -Infinity), this.health - damage);
    const flinchMul = (impact?.flinch ?? 1) * (part === 'head' || part === 'weakpoint' ? 1.35 : 1);
    this.flinchDuration = this.type.flinchSeconds * Math.min(1.6, Math.max(0.85, flinchMul * 0.85));
    this.flinchTimer = this.flinchDuration; // flinches, but an attack already winding up still comes
    this.flinchStrength = flinchMul;
    this.flinchPart = part === 'head' ? 'head' : 'body';
    this.flinchSide = -this.flinchSide;
    if (direction) {
      this.lastHitDir = { x: direction.x, y: direction.y ?? 0, z: direction.z };
    }
    if (this.health > 0) {
      const mascot = this.type.mascot;
      if (mascot && !this.mascotHeadOff && this.health <= this.maxHealth * mascot.healthFraction) {
        const helmet = this.model.releaseHead!(this);
        this.mascotHeadOff = true;
        this.mascotRage = mascot.rage.seconds; // (it speeds up when this runs out)
        if (this.state === 'windup' || this.state === 'swing') this.setState('chasing');
        this.updateHitboxes(); // the next shot can already hit the exposed head
        this.onHeadPop?.(this, { helmet, headshot: part === 'head', source });
      }
      // Physical stagger knockback & brief micro-hitstop on live chasing zombies
      if (!this.type.boss && impact && direction && this.state === 'chasing' && this.speed > 0) {
        const weight = mascot && !this.mascotHeadOff ? mascot.hitKnockbackScale : 1;
        const kb = (impact.knockback ?? 0) * (part === 'head' ? 1.25 : 1) * weight;
        if (kb > 0) {
          const len = Math.hypot(direction.x, direction.z) || 1;
          this.velocity.x += (direction.x / len) * kb;
          this.velocity.z += (direction.z / len) * kb;
        }
        if ((impact.hitstopSeconds ?? 0) > 0) {
          this.hitstopTimer = Math.max(this.hitstopTimer, impact.hitstopSeconds! * (part === 'head' ? 1.3 : 1));
        }
      }
      before?.onApplied?.({ damage, part, source, point });
      return { killed: !this.isAlive, feedback };
    }
    this.killedByHeadshot = part === 'head' && !melee;
    this.killedByMelee = melee;
    this.killedBy = source;
    this.killedByWeaponId = weaponId;
    this.killedAtDistance = distance;
    this.killedAfterBounces = bounces;
    this.killedByProjectile = projectile;
    this.returned = returned;
    this.deathImpulse = (impact?.deathImpulse ?? 1) * (this.killedByHeadshot ? 1.25 : 1);
    this.deathTwist = this.flinchSide * Math.min(0.42, 0.16 * this.deathImpulse);
    this.die();
    return { killed: true, feedback };
  }

  die(): void {
    this.slipTimer = 0;
    this.clearBossEffects();
    this.setState('dead');
    this.velocity.set(0, 0, 0);
    if (this.type.mascot) {
      this.mascotSeek = -1;
      if (this.mascotLift > 0) this.model.dropReclaim!(); // (killed with his helmet in his hands: it goes down with him)
      this.mascotLift = 0;
    }
    if (this.onDeath) this.onDeath(this);
  }

  /** 0..1: how far down it is while it slips (eases in as it falls and out as it gets up). The model and the hitboxes both read it. */
  get slipPose() {
    if (this.slipTimer <= 0) return 0;
    return Math.max(0, Math.min(1, (this.slipTotal - this.slipTimer) / 0.2, this.slipTimer / 0.3));
  }

  get speedMultiplier() { return Math.max(1, ...[...this.buffs.values()].map(b => b.speed)); }
  get damageMultiplier() { return Math.max(1, ...[...this.buffs.values()].map(b => b.damage)); }

  applyBuff(source: object | string, { seconds, speed = 1, damage = 1, allowBoss = false }: { seconds: number; speed?: number; damage?: number; allowBoss?: boolean }): boolean {
    if (!this.isAlive || (this.type.boss && !allowBoss)) return false;
    this.buffs.set(source, { seconds, speed, damage });
    return true;
  }

  applyHold(source: ZombieHold['source'], seconds: number, point: THREE.Vector3 = source.position): boolean {
    if (!this.isAlive || this.type.boss) return false;
    this.hold = { source, seconds, point };
    this.setState('chasing');
    this.chargeLeft = 0;
    this.velocity.x = this.velocity.z = 0;
    return true;
  }

  clearBossEffects() {
    this.hold = null;
    this.buffs.clear();
    this.onBeforeHit = null;
    this.updateExtraHitboxes = null;
    this.bossBarState = null;
  }

  // Interrupt attacks and charges without invoking damage or kill events.
  staggerAway(origin: { x: number; z: number }, { seconds, knockback, drag }: ZombieStaggerTuning): boolean {
    if (this.type.boss || !this.isAlive || this.state === 'spawning') return false;
    this.setState('chasing');
    this.staggerTimer = seconds;
    this.staggerDrag = drag;
    this.attackCooldown = Math.max(this.attackCooldown, seconds);
    this.chargeCooldown = Math.max(this.chargeCooldown, seconds);
    this.chargeLeft = 0;
    const dx = this.position.x - origin.x;
    const dz = this.position.z - origin.z;
    const length = Math.hypot(dx, dz);
    this.velocity.x = (length > 0 ? dx / length : Math.sin(this.yaw)) * knockback;
    this.velocity.z = (length > 0 ? dz / length : Math.cos(this.yaw)) * knockback;
    this.flinchTimer = seconds;
    this.flinchDuration = seconds;
    this.updateHitboxes();
    return true;
  }

  // Hitboxes are axis-aligned boxes that follow the zombie (and rise with it while spawning).
  applySlow(seconds: number, fraction: number, kind: string | null = null): void {
    if (!this.isAlive || this.state === 'spawning') return;
    if (this.type.boss) fraction = 1 - (1 - fraction) * (this.type.slowStrength ?? 1);
    if (this.slowTimer <= 0 || fraction <= this.slowFraction) this.slowKind = kind; // (the strongest slow decides how it looks)
    this.slowFraction = this.slowTimer > 0 ? Math.min(this.slowFraction, fraction) : fraction;
    this.slowTimer = Math.max(this.slowTimer, seconds);
  }

  // Smoothie: for `seconds` every hit on it does `multiplier` times the damage (the strongest wins, never compounds).
  applyVulnerable(seconds: number, multiplier: number): void {
    if (!this.isAlive || this.state === 'spawning') return;
    this.vulnerableMultiplier = this.vulnerableTimer > 0 ? Math.max(this.vulnerableMultiplier, multiplier) : multiplier;
    this.vulnerableTimer = Math.max(this.vulnerableTimer, seconds);
  }

  // Barcode Scanner: RUNG UP for `seconds`: every hit on it does `multiplier` times the damage, and a kill pays a bonus (game/rungUp.js).
  // A new beam restarts the clock (never shortens it). Not on a dead or still-rising zombie.
  applyRungUp(seconds: number, multiplier: number): boolean {
    if (!this.isAlive || this.state === 'spawning') return false;
    this.rungUpMultiplier = multiplier;
    this.rungUpTimer = Math.max(this.rungUpTimer, seconds);
    return true;
  }

  /** Is it RUNG UP right now (the Barcode Scanner mark)? */
  get isRungUp() { return this.isAlive && this.rungUpTimer > 0; }

  // Popcorn Butter: it slips and slides for `seconds` (steering lost, like a stagger, but it keeps its speed), flat on its back. Refused
  // for bosses (unless `allowBoss` is explicitly set by a boss's own weakpoint rupture), while rising, already down, or just got up.
  applySlip(seconds: number, drag: number, { allowBoss = false }: { allowBoss?: boolean } = {}): boolean {
    if ((this.type.boss && !allowBoss) || !this.isAlive || this.state === 'spawning' || this.slipTimer > 0 || this.slipImmune > 0) return false;
    this.setState('chasing');
    this.staggerTimer = this.slipTimer = this.slipTotal = seconds;
    this.staggerDrag = drag;
    this.attackCooldown = Math.max(this.attackCooldown, seconds);
    this.chargeCooldown = Math.max(this.chargeCooldown, seconds);
    this.chargeLeft = 0;
    this.updateHitboxes();
    return true;
  }

  // Glitter: for `seconds` it fights other zombies instead of you, hitting for `damage`. Refused while it rises, while a mannequin is frozen, and
  // for a while after the last dose. Returns whether it took. `weaponId`: the gun its kills belong to (weapon skins); `source`: what
  // its hits count as ('build': Build-A-Blaster's Glitter; 'equipment': Kiosk Kevin's Glitter Bomb).
  applyConfusion(seconds: number, damage: number, weaponId: string | null = null, source = 'build'): boolean {
    if (this.type.boss || !this.isAlive || this.state === 'spawning' || this.frozen || this.confusionImmune > 0) return false;
    this.confusion = { left: seconds, damage, target: null, retarget: 0, weaponId, source };
    this.setState('chasing'); // whatever it was doing to you, it has forgotten
    this.chargeLeft = 0;
    return true;
  }

  endConfusion(): void {
    this.confusion = null;
    this.confusionImmune = zombieConfusion.immuneSeconds;
    if (this.isAlive) this.setState('chasing');
  }

  // Antifreeze shatters a slowed zombie: the shatter uses the slow up.
  clearSlow(): void {
    this.slowTimer = 0;
    this.slowFraction = 1;
    this.slowKind = null;
  }

  // Burning: `damage` in total over `seconds`, paid in ticks through takeHit, so a kill counts like any other. A new burn
  // restarts the clock and never weakens one already burning. Burns don't stack: re-lighting a zombie doesn't add damage.
  // `weaponId`: the gun its kills belong to (weapon skins); `source`: what its ticks count as ('build': Fryer Oil; 'equipment':
  // Kiosk Kevin's Sparkler Cake). Both come from whichever burn supplies the damage (the stronger one).
  applyBurn(damage: number, seconds: number, tickSeconds: number, weaponId: string | null = null, source = 'build'): void {
    if (!this.isAlive || this.state === 'spawning') return;
    const perTick = (damage * tickSeconds) / seconds;
    const previous = this.burn;
    const keepPrevious = previous && previous.perTick > perTick;
    // A weaker refresh can extend the burn, but the stronger hit still supplies its damage.
    this.burn = {
      perTick: Math.max(perTick, previous?.perTick ?? 0),
      tickSeconds,
      nextTick: previous?.nextTick ?? tickSeconds,
      left: Math.max(seconds, previous?.left ?? 0),
      weaponId: keepPrevious ? previous.weaponId : weaponId,
      source: keepPrevious ? previous.source : source,
    };
  }

  updateBurn(dt: number): void {
    if (!this.burn) return;
    if (!this.isAlive) {
      this.burn = null;
      return;
    }
    this.burn.left -= dt;
    this.burn.nextTick -= dt;
    if (this.burn.nextTick <= 1e-9) {
      this.burn.nextTick += this.burn.tickSeconds;
      this.takeHit({ damage: this.burn.perTick, part: 'body', source: this.burn.source, weaponId: this.burn.weaponId });
    }
    if (this.burn && this.burn.left <= 1e-9) this.burn = null;
  }

  updateHitboxes(): void {
    if (this.type.mascot) {
      this.hitboxes = this.model.updateHitboxes!(this);
      return;
    }
    const p = this.position;
    const hb = this.type.hitbox;
    let rise = 0;
    if (this.state === 'spawning' && !this.type.eldritch) {
      const left = 1 - ease(Math.min(1, this.stateTime / this.type.spawnSeconds));
      rise = this.dropHeight > 0 ? this.dropHeight * left : -this.type.height * left;
    }
    const y = p.y + rise;
    // A zombie down on the butter lies back along its facing; Murray's authored sideways slip lies across his left hip.
    const downSide = this.janitorDownPose ?? 0;
    if (downSide > 0) {
      const sideSign = this.janitorFallSide ?? 1;
      // Local -X in -Z facing frame is (-cos(yaw), sin(yaw)) in world XZ.
      const sx = -Math.cos(this.yaw) * sideSign;
      const sz = Math.sin(this.yaw) * sideSign;
      const tilt = downSide * (Math.PI * 0.46);
      const headMid = (hb.headBottom! + hb.headTop!) / 2;
      const headOut = headMid * Math.sin(tilt);
      const headY = headMid * Math.cos(tilt) + downSide * 0.22;
      this.hitboxes[0].box.min.set(p.x + sx * headOut - hb.headHalfSize!, y + Math.max(0.08, headY - hb.headHalfSize!), p.z + sz * headOut - hb.headHalfSize!);
      this.hitboxes[0].box.max.set(p.x + sx * headOut + hb.headHalfSize!, y + headY + hb.headHalfSize!, p.z + sz * headOut + hb.headHalfSize!);
      const reach = hb.bodyTop! * Math.sin(tilt);
      const bodyBottom = hb.bodyBottom ?? 0;
      this.hitboxes[1].box.min.set(p.x - hb.bodyHalfWidth! + Math.min(0, sx * reach), y + bodyBottom, p.z - hb.bodyHalfWidth! + Math.min(0, sz * reach));
      this.hitboxes[1].box.max.set(p.x + hb.bodyHalfWidth! + Math.max(0, sx * reach), y + Math.max(bodyBottom + hb.bodyHalfWidth! * 2.2, hb.bodyTop! * Math.cos(tilt) + downSide * 0.25), p.z + hb.bodyHalfWidth! + Math.max(0, sz * reach));
    } else {
      const lean = this.slipPose * SLIP_ANGLE;
      const headMid = (hb.headBottom! + hb.headTop!) / 2, backX = Math.sin(this.yaw), backZ = Math.cos(this.yaw);
      const headY = lean ? headMid * Math.cos(lean) - headMid : 0, headBack = lean ? headMid * Math.sin(lean) : 0;
      this.hitboxes[0].box.min.set(p.x + backX * headBack - hb.headHalfSize!, y + hb.headBottom! + headY, p.z + backZ * headBack - hb.headHalfSize!);
      this.hitboxes[0].box.max.set(p.x + backX * headBack + hb.headHalfSize!, y + hb.headTop! + headY, p.z + backZ * headBack + hb.headHalfSize!);
      const reach = hb.bodyTop! * Math.sin(lean);
      const bodyBottom = hb.bodyBottom ?? 0;
      this.hitboxes[1].box.min.set(p.x - hb.bodyHalfWidth! + Math.min(0, backX * reach), y + bodyBottom, p.z - hb.bodyHalfWidth! + Math.min(0, backZ * reach));
      this.hitboxes[1].box.max.set(p.x + hb.bodyHalfWidth! + Math.max(0, backX * reach), y + Math.max(bodyBottom + hb.bodyHalfWidth! * 2, hb.bodyTop! * Math.cos(lean)), p.z + hb.bodyHalfWidth! + Math.max(0, backZ * reach));
    }
    if (this.type.cartHitbox) {
      // Slid onto its back: the cart stays upright (on the model's root) and the body is flat, so no leaned cart boxes.
      if (this.slipPose > 0) this.hitboxes[2].box.copy(this.hitboxes[1].box);
      else applyCartHitboxes(this, y); // the Cart Pusher leans: its boxes follow the pose
    }
    this.updateExtraHitboxes?.(y);
  }

  // --- Tick ----------------------------------------------------------------------

  /**
   * ctx: { nav, player, colliders, zombies,
   *        canAttack: boolean (false once the player is dead),
   *        onPlayerHit(damage, zombie),
   *        onSound(name, volume) (optional: a zombie sound, volume 0..1 by distance) }
   */
  update(dt: number, ctx: ZombieUpdateContext): void {
    this.prevPosition.copy(this.position);
    this.prevYaw = this.yaw;
    this.stateTime += dt;
    if (this.firstWound) this.firstWound.seconds += dt;
    if (this.type.mascot) {
      this.mascotWalkPhase += this.horizontalSpeed * dt * this.type.mascot.pose.radiansPerMeter;
      if (this.mascotHeadOff) {
        if (this.mascotDropAge === null) {
          this.playSound(this.type.sounds.headPop, ctx);
          this.playSound(this.type.sounds.howl, ctx);
        }
        this.mascotDropAge = (this.mascotDropAge ?? 0) + dt;
      }
    }
    this.flinchTimer = Math.max(0, this.flinchTimer - dt);
    this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.windedTimer = Math.max(0, this.windedTimer - dt);
    this.chargeCooldown = Math.max(0, this.chargeCooldown - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.slowTimer === 0) {
      this.slowFraction = 1;
      this.slowKind = null;
    }
    this.vulnerableTimer = Math.max(0, this.vulnerableTimer - dt);
    this.rungUpTimer = Math.max(0, this.rungUpTimer - dt);
    this.slipImmune = Math.max(0, this.slipImmune - dt);
    if (this.slipTimer > 0) {
      this.slipTimer = Math.max(0, this.slipTimer - dt);
      if (this.slipTimer === 0) this.slipImmune = workshopStuffings.popcornButter.puddle.slipImmuneSeconds;
    }
    this.updateBurn(dt);
    this.confusionImmune = Math.max(0, this.confusionImmune - dt);
    if (this.confusion) {
      this.confusion.left -= dt;
      if (this.confusion.left <= 0) this.endConfusion();
    }
    for (const [source, buff] of this.buffs) {
      buff.seconds -= dt;
      if (!ctx.canAttack || buff.seconds <= 1e-9) this.buffs.delete(source);
    }
    if (this.hold) {
      this.hold.seconds -= dt;
      if (!ctx.canAttack || !this.hold.source.isAlive || this.hold.source.removed || this.hold.seconds <= 1e-9) this.hold = null;
      else if (this.isAlive && this.state !== 'spawning') {
        this.standStill(dt, ctx);
        this.faceToward(this.hold.point, dt);
        if (!ctx.deferHitboxes) this.updateHitboxes();
        return;
      }
    }
    // Boss Rush Grand Entrance & external Phase 2 transition beats always gate custom control hooks.
    if (this.isAlive && (this.introTimer > 0 || this.phaseShiftTimer > 0)) {
      if (this.introTimer > 0) {
        this.introTimer = Math.max(0, this.introTimer - dt);
        if (this.state === 'spawning' && this.stateTime >= this.type.spawnSeconds) this.setState('chasing');
      } else {
        this.phaseShiftTimer = Math.max(0, this.phaseShiftTimer - dt);
        if (this.state === 'windup' || this.state === 'swing' || this.state === 'chargeTelegraph' || this.state === 'charging') {
          this.chargeLeft = 0;
          this.setState('chasing');
        }
      }
      if (!this.type.eldritch) this.standStill(dt, ctx);
      this.faceToward(ctx.player.position, dt);
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }

    if (this.isAlive && this.state !== 'spawning' && this.control?.(dt, ctx)) {
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }
    const attack = this.type.attack;
    const charge = this.type.charge;

    this.frozen = false;
    if (this.type.observation && this.isAlive && this.state !== 'spawning') {
      const wasObserved = this.observed;
      this.observed = ctx.canAttack && isObserved(this, ctx.player, ctx.colliders);
      if (this.observed) this.observationHold = this.type.observation.releaseSeconds;
      else this.observationHold = Math.max(0, this.observationHold - dt);
      if (wasObserved && !this.observed) this.playSound(this.type.sounds.release, ctx);
      this.frozen = this.observed || this.observationHold > 0;
      if (this.frozen && this.staggerTimer <= 0) {
        if (this.state === 'windup' || this.state === 'swing') {
          if (this.state === 'swing') this.attackCooldown = Math.max(this.attackCooldown, attack.recoverSeconds);
          this.setState('chasing');
        }
        this.velocity.x = this.velocity.z = 0;
        this.standStill(dt, ctx); // gravity continues, including on stairs
        if (!ctx.deferHitboxes) this.updateHitboxes();
        return;
      }
    }
    if (this.isAlive && this.staggerTimer > 0) {
      this.staggerTimer = Math.max(0, this.staggerTimer - dt);
      this.velocity.x *= Math.exp(-this.staggerDrag * dt);
      this.velocity.z *= Math.exp(-this.staggerDrag * dt);
      this.velocity.y = Math.max(this.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
      moveAndCollide(this.position, this.velocity, dt, this.type.radius, this.type.height, ctx.colliders, feel.movement.stepTolerance);
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }

    // The Mascot's warning: it stands and shakes, then rushes at full speed (Captain Coupon goes for his helmet instead).
    if (this.mascotRage > 0 && this.isAlive && this.state !== 'spawning') {
      this.mascotRage -= dt;
      if (this.mascotRage <= 0) {
        if (this.mascotWantsHelmet) this.mascotSeek = 0; // (updateReclaim gives up at once if the helmet has gone)
        else this.speed = this.type.mascot!.exposedSpeed;
      }
      if (!this.type.eldritch) this.standStill(dt, ctx);
      this.faceToward(ctx.player.position, dt);
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }
    if ((this.mascotSeek >= 0 || this.mascotLift > 0) && this.isAlive && this.state !== 'spawning') {
      this.updateReclaim(dt, ctx);
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }

    if (this.confusion && this.isAlive) {
      updateConfusion(this, dt, ctx);
      if (!ctx.deferHitboxes) this.updateHitboxes();
      return;
    }

    if (this.state === 'spawning') {
      this.faceToward(ctx.player.position, dt);
      if (this.stateTime >= this.type.spawnSeconds) this.setState('chasing');
    } else if (this.state === 'chasing') {
      const hitstopScale = this.hitstopTimer > 0 ? 0.15 : 1;
      this.chase(dt, ctx, this.windedSpeedScale() * hitstopScale);
      this.chaseSounds(dt, ctx);
      // Starts swinging on the way in (no stopping first), unless a wall is in the way or customMelee owns attacks.
      if (!this.skipGenericMelee && ctx.canAttack && this.attackCooldown <= 0 && this.inReach(ctx.player, attack.startRange) &&
          !this.wallBetween(ctx.player, ctx.colliders)) {
        this.setState('windup');
        this.playSound(this.type.sounds?.windup ?? zombieSoundCues.windup, ctx); // (the arms go up: heard from behind too)
      } else if (charge && ctx.canAttack && this.chargeCooldown <= 0) {
        // Cart Pusher: every so often, look for a clear, wide lane to the player at mid range.
        this.chargeCheckTimer -= dt;
        if (this.chargeCheckTimer <= 0) {
          this.chargeCheckTimer = charge.checkSeconds;
          if (this.canStartCharge(ctx.player, ctx.colliders)) {
            this.setState('chargeTelegraph');
            this.playSound(this.type.sounds?.telegraph, ctx);
          }
        }
      }
    } else if (this.state === 'chargeTelegraph' && charge) {
      this.standStill(dt, ctx);
      this.faceToward(ctx.player.position, dt, charge.telegraphTurnSpeed);
      if (this.stateTime >= charge.telegraphSeconds) {
        // Lock the direction it's FACING (it tracked you at a limited turn speed): a late sidestep dodges it.
        this.chargeDir.x = -Math.sin(this.yaw);
        this.chargeDir.z = -Math.cos(this.yaw);
        this.chargeLeft = Math.min(charge.maxMeters, this.distanceTo(ctx.player) + charge.overshootMeters);
        this.setState('charging');
      }
    } else if (this.state === 'charging') {
      this.updateCharge(dt, ctx);
    } else if (this.state === 'chargeRecover' && charge) {
      if (!this.type.eldritch) this.standStill(dt, ctx);
      this.faceToward(ctx.player.position, dt);
      if (this.stateTime >= charge.hitRecoverSeconds) this.endCharge();
    } else if (this.state === 'crashed' && charge) {
      this.standStill(dt, ctx);
      if (this.stateTime >= charge.crashSeconds) this.endCharge();
    } else if (this.state === 'windup') {
      this.chase(dt, ctx, attack.moveSpeedFraction, true);
      if (this.stateTime >= this.windupSeconds) {
        this.setState('swing');
        this.swingHit = ctx.canAttack && this.canHit(ctx.player) && !this.wallBetween(ctx.player, ctx.colliders);
        if (this.swingHit) ctx.onPlayerHit(attack.damage * this.damageMultiplier, this);
      }
    } else if (this.state === 'swing') {
      this.chase(dt, ctx, attack.moveSpeedFraction, true);
      if (this.stateTime >= attack.swingSeconds) {
        this.setState('chasing');
        // A miss gets retried almost straight away, so stepping back isn't a free reset.
        this.attackCooldown = this.swingHit ? attack.recoverSeconds : attack.missRecoverSeconds;
        const winded = this.type.winded;
        if (winded) {
          // Winded after every swing: stands panting (no attacks), then follows slowly for a moment.
          this.windedTimer = winded.standSeconds + winded.slowSeconds;
          this.attackCooldown = Math.max(this.attackCooldown, winded.standSeconds);
          this.playSound(this.type.sounds?.winded, ctx);
        }
      }
    } else if (this.state === 'dead') {
      const t = this.type;
      if (this.stateTime >= t.fallSeconds + t.corpseSeconds + t.sinkSeconds) this.removed = true;
    }

    if (this.isAlive && !ctx.deferHitboxes) this.updateHitboxes();
  }

  // --- Charge (Cart Pusher) -----------------------------------------------------------

  // Can it charge from here? The player at mid range, at about its own height, and a clear lane: three
  // horizontal rays at cart height (centre + both edges of a laneHalfWidth-wide lane), so walls, counters,
  // benches and stools all block it, and it never charges through a doorway it would only half fit.
  canStartCharge(player: ZombieBody, colliders: ColliderList): boolean {
    const charge = this.type.charge!;
    const d = this.distanceTo(player);
    if (d < charge.minRange || d > charge.maxRange) return false;
    if (Math.abs(player.position.y - this.position.y) > 0.5) return false;
    const dx = (player.position.x - this.position.x) / d;
    const dz = (player.position.z - this.position.z) / d;
    for (const side of [0, -1, 1]) {
      const ox = -dz * side * charge.laneHalfWidth;
      const oz = dx * side * charge.laneHalfWidth;
      if (this.rayBlocked(this.position.x + ox, this.position.z + oz, dx, dz, d, colliders)) return false;
    }
    return true;
  }

  // Does a horizontal ray at cart height from (x, z) along (dx, dz) hit a collider within `length`?
  rayBlocked(x: number, z: number, dx: number, dz: number, length: number, colliders: ColliderList): boolean {
    laneRay.origin.set(x, this.position.y + this.type.charge!.laneCheckHeight, z);
    laneRay.direction.set(dx, 0, dz);
    for (const box of colliders) {
      if (box.containsPoint(laneRay.origin)) continue;
      if (laneRay.intersectBox(box, reachHit) && reachHit.distanceTo(laneRay.origin) < length) return true;
    }
    return false;
  }

  // One tick of the charge: dead straight along the locked direction. Crashes when the cart's nose meets
  // something (or it gets stuck), skids out when the distance runs out, and hits the player at most once.
  updateCharge(dt: number, ctx: ZombieUpdateContext): void {
    const charge = this.type.charge!;
    const dir = this.chargeDir;
    const speed = Math.min(charge.speed * this.slowFraction, this.horizontalSpeed + charge.acceleration * dt);
    const step = speed * dt;
    if (this.rayBlocked(this.position.x, this.position.z, dir.x, dir.z, charge.noseReach + step, ctx.colliders)) {
      this.crash(ctx);
      return;
    }
    const startX = this.position.x;
    const startZ = this.position.z;
    this.velocity.x = dir.x * speed;
    this.velocity.z = dir.z * speed;
    this.velocity.y = Math.max(this.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
    moveAndCollide(this.position, this.velocity, dt, this.type.radius, this.type.height, ctx.colliders,
      feel.movement.stepTolerance);
    const moved = Math.hypot(this.position.x - startX, this.position.z - startZ);
    this.chargeLeft -= moved;
    this.faceDirection(dir.x, dir.z, dt, Infinity);

    if (ctx.canAttack && this.chargeCatches(ctx.player)) {
      ctx.onPlayerHit(charge.damage * this.damageMultiplier, this, { x: dir.x * charge.knockback, z: dir.z * charge.knockback });
      // A revive can interrupt the charge from inside the hit callback.
      if (this.state === 'charging') {
        this.velocity.set(0, 0, 0);
        this.setState('chargeRecover');
      }
    } else if (this.chargeLeft <= 0 || (this.stateTime > 0.2 && moved < step * 0.3)) {
      this.crash(ctx);
    }
  }

  // Is the player's body in the cart's path: ahead of it within the nose (+ padding) and within the
  // cart's width (+ padding) of its line? A sidestep of about a meter clears it.
  chargeCatches(player: ZombieBody): boolean {
    const charge = this.type.charge!;
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    if (player.position.y > this.position.y + this.type.height || player.position.y + player.height < this.position.y) return false;
    const along = dx * this.chargeDir.x + dz * this.chargeDir.z;
    const across = Math.abs(dx * this.chargeDir.z - dz * this.chargeDir.x);
    return along > -this.type.radius && along <= charge.noseReach + feel.player.radius + charge.hitPadding &&
      across <= charge.hitHalfWidth + feel.player.radius;
  }

  crash(ctx: ZombieUpdateContext): void {
    this.velocity.set(0, 0, 0);
    this.setState('crashed');
    this.playSound(this.type.sounds?.crash, ctx);
  }

  // Back to chasing after a charge (hit or crash): no charging again for a while.
  endCharge(): void {
    this.setState('chasing');
    this.chargeCooldown = this.type.charge!.cooldownSeconds;
  }

  // --- Reclaim (Captain Coupon) ------------------------------------------------------
  // After the pop and the shake he walks back to his fallen helmet (mascotHelmet.rest, kept on the floor by the
  // manager). Within reachRadius he stops and spends reclaimSeconds putting it back on, then he's suited again with
  // reclaimHealthFraction of his health. No attacks meanwhile. He gives up and rushes if the helmet is gone, if the
  // player stands guard by it, or after giveUpSeconds. Only maxReclaims times.
  updateReclaim(dt: number, ctx: ZombieUpdateContext): void {
    const reclaim = this.type.mascot!.reclaim!;
    if (this.mascotLift > 0) {
      this.standStill(dt, ctx);
      this.mascotLift = Math.max(0, this.mascotLift - dt);
      if (this.mascotLift === 0) this.finishReclaim();
      return;
    }
    const helmet = this.mascotHelmet;
    this.mascotSeek += dt;
    const p = ctx.player.position;
    const guarded = helmet && Math.hypot(p.x - helmet.rest.x, p.z - helmet.rest.z) <= reclaim.guardRadius;
    if (!helmet || helmet.gone || guarded || this.mascotSeek >= reclaim.giveUpSeconds) {
      this.giveUpHelmet();
      return;
    }
    const dx = helmet.rest.x - this.position.x;
    const dz = helmet.rest.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d <= reclaim.reachRadius) {
      this.standStill(dt, ctx);
      this.faceDirection(dx, dz, dt, Infinity);
      this.mascotSeek = -1;
      this.mascotLift = reclaim.reclaimSeconds;
      this.model.beginReclaim!(this); // (the helmet leaves the floor: it is in his hands now)
      this.onReclaim?.(this, 'lift');
      return;
    }
    this.walkToward(dx / d, dz / d, reclaim.walkSpeed * this.slowFraction, dt, ctx);
    this.chaseSounds(dt, ctx);
  }

  finishReclaim(): void {
    this.mascotHeadOff = false;
    this.mascotDropAge = null; // (a second pop plays its sounds again)
    this.mascotReclaims += 1;
    this.mascotHelmet = null;
    this.health = this.maxHealth * this.type.mascot!.reclaim!.reclaimHealthFraction;
    this.speed = this.mascotSuitedSpeed;
    this.model.finishReclaim!();
    this.setState('chasing');
    this.onReclaim?.(this, 'done');
  }

  // Back to the normal Mascot: the rush (his helmet stays where it lies, like anyone else's).
  giveUpHelmet(): void {
    this.mascotSeek = -1;
    this.mascotGaveUp = true;
    this.speed = this.type.mascot!.exposedSpeed;
  }

  // Straight at a spot (no route, no crowd: the helmet lies a step or two away, thrown short of walls).
  walkToward(dirX: number, dirZ: number, speed: number, dt: number, { colliders }: Pick<ZombieUpdateContext, 'colliders'>): void {
    let ax = dirX * speed - this.velocity.x;
    let az = dirZ * speed - this.velocity.z;
    const aLen = Math.hypot(ax, az);
    const maxChange = (this.type.mascot?.exposedAcceleration ?? this.type.acceleration ?? 12) * dt; // (a bare Mascot, or a fleeing Shoplifter)
    if (aLen > maxChange) {
      ax *= maxChange / aLen;
      az *= maxChange / aLen;
    }
    this.velocity.x += ax;
    this.velocity.z += az;
    this.velocity.y = Math.max(this.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
    moveAndCollide(this.position, this.velocity, dt, this.type.radius, this.type.height, colliders, feel.movement.stepTolerance);
    this.faceDirection(dirX, dirZ, dt);
  }

  // Stop where it stands (still falls if in the air): telegraphing, recovering, crashed.
  standStill(dt: number, { colliders }: Pick<ZombieUpdateContext, 'colliders'>): void {
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.velocity.y = Math.max(this.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
    moveAndCollide(this.position, this.velocity, dt, this.type.radius, this.type.height, colliders, feel.movement.stepTolerance);
  }

  // Walking speed while winded: 0 while standing panting, then slowSpeedFraction, then back to 1.
  windedSpeedScale(): number {
    const winded = this.type.winded;
    if (!winded || this.windedTimer <= 0) return 1;
    return this.windedTimer > winded.slowSeconds ? 0 : winded.slowSpeedFraction;
  }

  // Footstep squeaks and huffing while chasing (types with `sounds`), not while standing winded.
  chaseSounds(dt: number, ctx: ZombieUpdateContext): void {
    const sounds = this.type.sounds;
    if (!sounds || this.windedSpeedScale() === 0) return;
    if (sounds.step) {
      this.stepSoundTimer -= dt;
      if (this.stepSoundTimer <= 0) {
        this.stepSoundTimer += sounds.step.interval!;
        if (Math.random() < (sounds.step.chance ?? 1)) this.playSound(sounds.step, ctx);
      }
    }
    if (sounds.huff) {
      this.huffSoundTimer -= dt;
      if (this.huffSoundTimer <= 0) {
        this.huffSoundTimer += sounds.huff.interval!;
        this.playSound(sounds.huff, ctx);
      }
    }
    this.periodicSounds(dt, ctx);
  }

  // Shuffle, groan and approach ({ name, interval, jitter?, chance?, maxDistance, profile }): each on its own timer, a little
  // irregular (jitter: +/- that fraction of the interval) and starting at a random point, so a crowd never groans in step.
  // A Mascot's approach honk only while its helmet is on. Timed by the zombie's own random stream (see soundRandom).
  periodicSounds(dt: number, ctx: ZombieUpdateContext): void {
    const sounds = this.type.sounds;
    if (!sounds || !ctx.onSound) return;
    for (const key of PERIODIC_SOUNDS) {
      const def = sounds[key];
      if (!def) continue;
      const rng = (this.soundRng ??= soundRandom(++soundSerial));
      if (def.vocalChance !== undefined) {
        this.soundMuted ??= {};
        if (this.soundMuted[key] === undefined) this.soundMuted[key] = rng() >= def.vocalChance;
        if (this.soundMuted[key]) continue;
      }
      this.soundTimers ??= {};
      if (this.soundTimers[key] === undefined) this.soundTimers[key] = rng() * def.interval!;
      this.soundTimers[key] -= dt;
      if (this.soundTimers[key] > 0) continue;
      const jitter = def.jitter ?? 0;
      this.soundTimers[key] += def.interval! * (1 + (rng() * 2 - 1) * jitter);
      if (key === 'approach' && this.mascotHeadOff) continue;
      if (rng() < (def.chance ?? 1)) this.playSound(def, ctx);
    }
  }

  // Play a sound ({ name, maxDistance, profile }) through ctx.onSound: (name, volume by distance, this zombie, the entry).
  // The zombie goes along so the sound can come FROM it (game/soundStage.ts places it and follows it while it plays).
  playSound(sound: ZombieSoundConfig | null | undefined, ctx: ZombieSoundContext): void {
    if (!sound || !ctx.onSound) return;
    const volume = 1 - this.distanceTo(ctx.player) / sound.maxDistance!;
    if (volume > 0) ctx.onSound(sound.name, volume, this, sound);
  }

  // Move toward the player. `speedScale` slows the walking part (e.g. mid-attack); `facePlayer`
  // keeps it turned toward the player (locked on while attacking).
  chase(dt: number, { nav, player, colliders, zombies }: Pick<ZombieUpdateContext, 'nav' | 'player' | 'colliders' | 'zombies'>, speedScale = 1, facePlayer = false): void {
    speedScale *= this.slowFraction * this.speedMultiplier;
    const type = this.type;
    const crowd = zombieCrowd;
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const distToPlayer = Math.hypot(dx, dz);
    const sameFloor = nav.layerOf?.(this.position.y) === nav.layerOf?.(player.position.y);
    const contact = type.radius + feel.player.radius + crowd.contactGap;

    // 1) Where to go: mid-attack, straight at the player (braking only just before touching them);
    //    else my surround slot near the player if I have one; otherwise the route to the player,
    //    along my own lane (which fades out as I get close).
    desired.x = 0;
    desired.z = 0;
    let hasPath = false;
    let arrive = 0;
    if (facePlayer) {
      if (distToPlayer > 1e-4) {
        desired.x = dx / distToPlayer;
        desired.z = dz / distToPlayer;
        hasPath = true;
      }
      arrive = clamp01((distToPlayer - contact) / type.attack.closeInBrakeDistance);
    } else if (this.detour && sameFloor && distToPlayer > contact) {
      // A detour (a Spill Cleanup puddle): straight for it first, even before a surround slot (only attacking comes first).
      const tx = this.detour.x - this.position.x;
      const tz = this.detour.z - this.position.z;
      const toDetour = Math.hypot(tx, tz);
      if (toDetour > 1e-4) {
        desired.x = tx / toDetour;
        desired.z = tz / toDetour;
        hasPath = true;
      }
      arrive = 1;
    } else if (this.slot) {
      const sx = this.slot.x - this.position.x;
      const sz = this.slot.z - this.position.z;
      const toSlot = Math.hypot(sx, sz);
      if (toSlot > 0.05) {
        desired.x = sx / toSlot;
        desired.z = sz / toSlot;
        hasPath = true;
        this.circleAroundPlayer(player, contact, sx, sz, toSlot);
      }
      arrive = clamp01(toSlot / crowd.arriveDistance);
    } else if (!sameFloor || distToPlayer > contact) {
      const laneFade = clamp01((distToPlayer - crowd.surroundRadius) / crowd.laneFadeDistance);
      hasPath = nav.directionTo(this.position, player.position, desired, {
        laneOffset: this.laneOffset,
        laneFade,
        lookAhead: this.lookAhead,
      });
      // Horizontal proximity is irrelevant until the route has reached the player's floor.
      arrive = sameFloor ? clamp01((distToPlayer - contact) / crowd.arriveDistance) : 1;
    }
    // Never walk on into the player's body, whatever the slot says.
    if (hasPath && sameFloor && distToPlayer <= contact && desired.x * dx + desired.z * dz > 0) arrive = 0;

    // 2) Spacing: push away from nearby zombies, much harder the closer they are.
    let pushX = 0;
    let pushZ = 0;
    const sepR = crowd.separationRadius;
    for (const other of zombies) {
      if (other === this || !other.isAlive) continue;
      if (onAnotherFloor(this, other)) continue;
      const ox = this.position.x - other.position.x;
      const oz = this.position.z - other.position.z;
      const d = Math.hypot(ox, oz);
      if (d >= sepR || d < 1e-4) continue;
      const w = Math.min(crowd.maxSeparationPush, ((sepR - d) / (sepR - crowd.minSpacing)) ** 2);
      let px = (ox / d) * w;
      let pz = (oz / d) * w;
      if (other.hold && hasPath) {
        const back = px * desired.x + pz * desired.z;
        if (back < 0) {
          px -= desired.x * back;
          pz -= desired.z * back;
        }
      }
      pushX += px;
      pushZ += pz;
    }

    // 3) Queueing: if another zombie is close ahead on my way, slow down and step around it
    //    (to the side it isn't on) instead of shoving into its back.
    let walk = 1;
    let sideX = 0;
    let sideZ = 0;
    if (hasPath) {
      const coneCos = Math.cos((crowd.queueConeDegrees * Math.PI) / 180);
      let blocker = null;
      let blockerD = Infinity;
      for (const other of zombies) {
        if (other === this || !other.isAlive || onAnotherFloor(this, other)) continue;
        const ox = other.position.x - this.position.x;
        const oz = other.position.z - this.position.z;
        const d = Math.hypot(ox, oz);
        if (d >= crowd.queueDistance || d < 1e-4 || d >= blockerD) continue;
        if ((ox * desired.x + oz * desired.z) / d < coneCos) continue; // not ahead of me
        blocker = other;
        blockerD = d;
      }
      if (blocker) {
        const closeness = clamp01((crowd.queueDistance - blockerD) / (crowd.queueDistance - crowd.minSpacing));
        walk = blocker.hold ? 1 : 1 - crowd.queueSlowdown * closeness;
        const ox = blocker.position.x - this.position.x;
        const oz = blocker.position.z - this.position.z;
        // Which side of my path is it on? Step to the other side (or my preferred side if dead ahead).
        const cross = desired.x * oz - desired.z * ox;
        const side = Math.abs(cross) > 0.05 ? -Math.sign(cross) : this.sideBias;
        sideX = -desired.z * side * crowd.queueSidestep * closeness;
        sideZ = desired.x * side * crowd.queueSidestep * closeness;
      }
    }

    // 4) Combine: walking (slowed when arriving / queueing / attacking) + sidestep + spacing push.
    const walkSpeed = this.speed * speedScale * arrive * walk;
    let tx = (hasPath ? desired.x * walkSpeed : 0) + (sideX + pushX * crowd.separationStrength) * this.speed;
    let tz = (hasPath ? desired.z * walkSpeed : 0) + (sideZ + pushZ * crowd.separationStrength) * this.speed;
    const maxSpeed = this.speed * crowd.maxCrowdSpeed;
    const len = Math.hypot(tx, tz);
    if (len > maxSpeed) {
      tx *= maxSpeed / len;
      tz *= maxSpeed / len;
    }

    // 4) Accelerate toward it, then move with the same collision code as the player.
    let ax = tx - this.velocity.x;
    let az = tz - this.velocity.z;
    const aLen = Math.hypot(ax, az);
    const acceleration = this.mascotHeadOff ? type.mascot!.exposedAcceleration : type.acceleration;
    const maxChange = acceleration * dt;
    if (aLen > maxChange) {
      ax *= maxChange / aLen;
      az *= maxChange / aLen;
    }
    this.velocity.x += ax;
    this.velocity.z += az;
    this.velocity.y = Math.max(this.velocity.y - feel.movement.gravity * dt, -feel.movement.maxFallSpeed);
    moveAndCollide(this.position, this.velocity, dt, type.radius, type.height, colliders, feel.movement.stepTolerance);

    // 5) Face where I'm TRYING to go (not where shoves push me, which looked like skating sideways);
    //    face the player when attacking, settled in my slot, at arm's length, or with nowhere to go.
    if (facePlayer) this.faceToward(player.position, dt, type.attack.turnSpeed); // locked on mid-attack
    else if (!hasPath || arrive < 0.5 || (sameFloor && distToPlayer < contact * 2)) this.faceToward(player.position, dt);
    else this.faceDirection(desired.x, desired.z, dt);
  }

  // If the straight line to my slot passes through the player's body (slot on their far side),
  // walk around them instead: sideways around the circle toward the slot, keeping my distance.
  // Overwrites `desired` only when needed.
  circleAroundPlayer(player: ZombieBody, contact: number, sx: number, sz: number, toSlot: number): void {
    const px = player.position.x - this.position.x; // me -> player
    const pz = player.position.z - this.position.z;
    const t = clamp01((px * sx + pz * sz) / (toSlot * toSlot)); // closest point on my path to the player
    const gap = Math.hypot(px - sx * t, pz - sz * t);
    // Only when the player is in the way PARTWAY along the path (the slot is round their far
    // side). The last stretch into a slot never counts: inner-ring slots sit at arm's length.
    const lastStretch = t > zombieCrowd.circleLastStretch || toSlot < zombieCrowd.circleLastStretchMeters;
    if (lastStretch || gap >= contact + zombieCrowd.circleMargin) return; // the way is clear
    const r = Math.hypot(px, pz);
    if (r < 1e-4) return;
    const ox = -px / r; // player -> me (outward)
    const oz = -pz / r;
    if (!this.slot) return;
    // Go round the side the slot is on (cross product of player->me and player->slot).
    const slx = this.slot.x - player.position.x;
    const slz = this.slot.z - player.position.z;
    const side = ox * slz - oz * slx >= 0 ? 1 : -1;
    // Tangent around the player, plus a pull outward/inward to hold a ring just outside arm's reach.
    const keepRadius = contact + zombieCrowd.circleMargin;
    let dx = -oz * side + ox * (keepRadius - r);
    let dz = ox * side + oz * (keepRadius - r);
    const len = Math.hypot(dx, dz);
    desired.x = dx / len;
    desired.z = dz / len;
  }

  // Start over at another spot (the stuck-zombie failsafe): rise out of the floor again,
  // keeping its health.
  respawnAt(position: THREE.Vector3, yaw: number): void {
    if (this.mascotSeek >= 0) this.giveUpHelmet(); // (a rescued Coupon is too far from his helmet to go back for it)
    this.confusion = null;
    this.dropHeight = 0; // (a rescued zombie rises like any other, wherever it first came from)
    this.observed = this.frozen = false;
    this.observationHold = 0;
    this.position.copy(position);
    this.prevPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.slot = null;
    this.slotKey = null;
    this.attackCooldown = 0;
    this.windedTimer = 0;
    this.chargeCooldown = 0;
    this.staggerTimer = 0;
    this.setState('spawning');
    this.updateHitboxes();
  }

  distanceTo(player: ZombiePositioned): number {
    return Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
  }

  // Is the player within `range` (flat distance) and at a height the arms can reach?
  inReach(player: ZombieBody, range: number): boolean {
    if (this.distanceTo(player) > range) return false;
    const top = this.position.y + this.type.height;
    return player.position.y <= top && player.position.y + player.height >= this.position.y;
  }

  // Is a wall (or pillar, shutter...) between my reaching arms and the player's chest? Low things
  // like benches and counters don't count: the arms reach over them.
  wallBetween(player: ZombieBody, colliders: ColliderList): boolean {
    const reachY = this.position.y + this.type.attack.reachHeight;
    reachRay.origin.set(this.position.x, reachY, this.position.z);
    reachRay.direction.set(
      player.position.x - this.position.x,
      player.position.y + player.height * 0.6 - reachY,
      player.position.z - this.position.z,
    );
    const d = reachRay.direction.length();
    if (d < 1e-4) return false;
    reachRay.direction.divideScalar(d);
    for (const box of colliders) {
      if (box.ignoreShots || box.containsPoint(reachRay.origin)) continue;
      if (reachRay.intersectBox(box, reachHit) && reachHit.distanceTo(reachRay.origin) < d) return true;
    }
    return false;
  }

  // Is the player still in reach, roughly in front, and at a height the arms can reach?
  canHit(player: ZombieBody): boolean {
    const attack = this.type.attack;
    if (!this.inReach(player, attack.range)) return false;
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    const facing = (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / d; // cos(angle off-center)
    return facing >= Math.cos((attack.hitHalfAngleDegrees * Math.PI) / 180);
  }

  faceToward(point: { x: number; z: number }, dt: number, turnSpeed?: number): void {
    this.faceDirection(point.x - this.position.x, point.z - this.position.z, dt, turnSpeed);
  }

  // Turn (at most turnSpeed rad/s) so the model's -Z faces direction (dx, dz).
  faceDirection(dx: number, dz: number, dt: number, turnSpeed: number = this.mascotHeadOff ? this.type.mascot!.exposedTurnSpeed : this.type.turnSpeed): void {
    if (Math.abs(dx) + Math.abs(dz) < 1e-6) return;
    const target = Math.atan2(-dx, -dz);
    let diff = target - this.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const maxTurn = turnSpeed * dt;
    this.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }
}
