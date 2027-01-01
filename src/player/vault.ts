// Deliberate, fixed-tick vaults over opt-in Box3 obstacles. We raise before crossing the
// near edge, travel above the top, then lower beyond the far edge. Every segment is
// checked with the full standing cylinder; no collider is disabled, even briefly.
//
// Forgiving to trigger (the controller does the timing, see controller.ts):
//   - ahead(): is a vaultable obstacle on your path within feel.vault.magnetRange? A jump press then
//     waits (up to magnetSeconds) until you're in reach and vaults, instead of jumping early.
//   - a jump that started a moment ago (airGraceSeconds) can still turn into a vault in the air.
//   - if the straight-ahead landing is blocked (e.g. a wall right behind a bench), it tries a few
//     slightly angled paths (directionSearchDegrees) over the SAME obstacle before giving up.
// Never sideways (docs/archive/vault-notes.md): a counter vault goes along your movement and only over a counter you are looking at;
// a rail is climbed straight over only when you run and look nearly straight at it (feel.vault.ledge).
//   - preview(): would pressing jump right now end in a vault? (drives the HUD "Vault" prompt)
//   - lastResult: why the last attempt failed or "vaulted" (handy when testing in the console).
import * as THREE from 'three';
import { feel } from '../config/feel.ts';
import { colliderSignature, overlapsSolid, rampHeightAt } from '../world/collision.ts';
import type { PlayerStats } from './stats.ts';

const DEG_TO_RAD = Math.PI / 180;
const ease = (t: number): number => t * t * (3 - 2 * t);

/** A world collider box, optionally tagged as vaultable or as a balcony rail. */
export interface VaultCollider extends THREE.Box3 {
  vaultable?: boolean;
  ledge?: boolean;
  ignoreShots?: boolean;
}

/** A walkable ramp stored on the collider list (world/collision.ts). */
export interface VaultRamp {
  axis: 'x' | 'z';
  origin: number;
  dir: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  points: [number, number][];
  enabled?: boolean;
}

/** The shared collider array plus its ramps and change counter. */
export interface ColliderList extends Array<VaultCollider> {
  ramps?: VaultRamp[];
  version?: number;
}

/** One shootable body's hitbox (a live combat body can block a vault path or landing). */
export interface VaultBodyHitbox {
  part?: string;
  box: THREE.Box3;
}

/** A live combat body that can block a vault's path or landing. */
export interface VaultBody {
  isAlive: boolean;
  ignoreVault?: boolean;
  hitboxes: readonly VaultBodyHitbox[];
}

/** The minimum body contract for blocksVault. */
export type VaultBlockingBody = Pick<VaultBody, 'isAlive' | 'ignoreVault'>;

/** The player fields the vault reads and writes. */
export interface VaultPlayer {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  moveWish: { x: number; z: number };
  moveStrength: number | null;
  yaw: number;
  grounded: boolean;
  timeSinceGrounded: number;
  jumpBuffer: number;
  airborneWithMomentum: boolean;
  stance: string;
  meleeBusy: boolean;
  timeSinceJump: number;
  jumpFloorY: number;
  vaultHold: number;
  dropVelocity: { x: number; z: number } | null;
  fallBase: number | null;
  stats: Pick<PlayerStats, 'vaultMaxHeight' | 'vaultMomentumRetention'>;
}

/** Why a vault attempt failed, or the obstacle a forecast found. */
export interface VaultFailure {
  reason: string;
}

/** An obstacle ahead on the vault path, with its near/far crossing distances. */
export interface VaultCandidate {
  box: VaultCollider;
  near: number;
  far: number;
  dx?: number;
  dz?: number;
}

export type VaultObstacleResult = VaultCandidate | VaultFailure;

/** A full timed vault over one obstacle. */
export interface VaultState {
  box: VaultCollider;
  near: number;
  far: number;
  start: THREE.Vector3;
  dx: number;
  dz: number;
  speed: number;
  top: number;
  landingDistance: number;
  liftTime: number;
  crossTime: number;
  lowerTime: number;
  time: number;
  landingY: number;
  duration: number;
  ledge?: boolean;
  dropSpeed?: number | null;
  exitSpeed?: number;
}

/** Result of planning a vault: a plan, or the reason it cannot work. */
export interface VaultPlanResult {
  plan?: VaultState;
  reason?: string | null;
  ledge?: boolean;
}

/** Options for ahead() and tryStart(). */
export interface VaultAheadOptions {
  magnet?: boolean;
}

/** The vault controller returned by createVault. */
export interface VaultController {
  readonly active: boolean;
  readonly progress: number | null;
  lastResult: string;
  ahead(options?: VaultAheadOptions): boolean;
  preview(): boolean;
  tryStart(options?: VaultAheadOptions): boolean;
  update(dt: number): void;
  reset(): void;
}

/** Options supplied to createVault. */
export interface VaultOptions {
  player: VaultPlayer;
  colliders: ColliderList;
  getBodies?: () => readonly VaultBody[];
}

interface Crossing {
  near: number;
  far: number;
  approach: number;
  over: [number, number] | null;
}

interface VaultTravel {
  reason?: string;
  dx?: number;
  dz?: number;
  speed?: number;
  exitSpeed?: number;
  contact?: VaultCollider;
  ledgeOnly?: boolean;
}

interface VaultReadiness {
  reason?: string;
  floorY?: number;
}

interface UnderInfo {
  box: number;
  ramp: number;
  top: number;
}

// Ray interval through the footprint, optionally expanded for the player's radius. `over` is straight over the face the ray
// enters by (a unit vector into the box), `approach` the ray's share along it (1 = head-on).
function crossing(position: THREE.Vector3, dx: number, dz: number, box: THREE.Box3, padding = 0): Crossing | null {
  let near = -Infinity;
  let far = Infinity;
  let approach = 0;
  let over: [number, number] | null = null;
  const axes: readonly (readonly ['x' | 'z', number])[] = [['x', dx], ['z', dz]];
  for (const [axis, direction] of axes) {
    const minAxis = axis === 'x' ? box.min.x : box.min.z;
    const maxAxis = axis === 'x' ? box.max.x : box.max.z;
    const posAxis = axis === 'x' ? position.x : position.z;
    const low = minAxis - padding;
    const high = maxAxis + padding;
    if (Math.abs(direction) < 1e-6) {
      if (posAxis < low || posAxis > high) return null;
      continue;
    }
    const a = (low - posAxis) / direction;
    const b = (high - posAxis) / direction;
    const entry = Math.min(a, b);
    if (entry > near) {
      near = entry;
      approach = Math.abs(direction);
      over = axis === 'x' ? [Math.sign(direction), 0] : [0, Math.sign(direction)];
    }
    far = Math.min(far, Math.max(a, b));
  }
  return far > Math.max(0, near) ? { near, far, approach, over } : null;
}

/** Does this live body block a vault's path or landing? Not a dead one, and never one flagged ignoreVault (Sunny). */
export const blocksVault = (body: VaultBlockingBody): boolean => body.isAlive && !body.ignoreVault;

// Why a straight vault can fail that a slightly turned path might get round (searchPlan): the landing side, not the approach.
// (Not 'not looking where it would take you': turning the path toward your view to rescue that was a sideways vault. docs/archive/vault-notes.md)
const LANDING_REASONS = new Set(['no floor to land on', 'no room to start', 'path or landing blocked']);

export function createVault({ player, colliders, getBodies = (): readonly VaultBody[] => [] }: VaultOptions): VaultController {
  const cfg = feel.vault;
  const sample = new THREE.Vector3();
  const previous = new THREE.Vector3();
  let state: VaultState | null = null;
  let magnetBox: VaultCollider | null = null; // the obstacle a held jump press is waiting for (ahead() sets it at the press)

  function clearAt(position: THREE.Vector3): boolean {
    // A resolved contact can round a few ulps inside the face.
    if (overlapsSolid(position, feel.player.radius, feel.player.height, colliders, 0, 1e-8)) return false;
    for (const body of getBodies()) {
      if (!blocksVault(body)) continue;
      for (const hitbox of body.hitboxes) {
        if (overlapsSolid(position, feel.player.radius, feel.player.height, [hitbox.box], 0, 0)) return false;
      }
    }
    return true;
  }

  // Require a supported landing at roughly the starting floor height, not a leap into a pit.
  function landingHeight(x: number, z: number, y: number): number {
    const r = feel.player.radius;
    let result = -Infinity;
    for (const box of colliders) {
      if (Math.abs(box.max.y - y) > cfg.landingHeightTolerance) continue;
      if (x - r < box.min.x || x + r > box.max.x || z - r < box.min.z || z + r > box.max.z) continue;
      result = Math.max(result, box.max.y);
    }
    return result;
  }

  function positionAt(plan: VaultState, time: number, out: THREE.Vector3): THREE.Vector3 {
    let distance: number;
    let y: number;
    if (time < plan.liftTime) {
      const t = time / plan.liftTime;
      distance = plan.near * t;
      y = plan.start.y + (plan.top - plan.start.y) * ease(t);
    } else if (time < plan.liftTime + plan.crossTime) {
      const t = (time - plan.liftTime) / plan.crossTime;
      distance = plan.near + (plan.far - plan.near) * t;
      y = plan.top;
    } else {
      const t = Math.min(1, (time - plan.liftTime - plan.crossTime) / plan.lowerTime);
      distance = plan.far + plan.landingDistance * t;
      y = plan.top + (plan.landingY - plan.top) * ease(t);
    }
    return out.set(plan.start.x + plan.dx * distance, y, plan.start.z + plan.dz * distance);
  }

  function pathClear(plan: VaultState, from: number, to: number): boolean {
    // Bound each sample by horizontal + vertical travel, sampling the actual raised path
    // rather than a straight chord that could cut through the obstacle's edge.
    const verticalSpeed = Math.max(
      (plan.top - plan.start.y) / plan.liftTime,
      (plan.top - plan.landingY) / plan.lowerTime,
    ) * 1.5; // maximum slope of smoothstep is 1.5
    const steps = Math.max(1, Math.ceil((to - from) * (plan.speed + verticalSpeed) / cfg.sweepStep));
    for (let i = 1; i <= steps; i++) {
      positionAt(plan, from + (to - from) * i / steps, sample);
      if (!clearAt(sample)) return false;
    }
    return true;
  }

  // The vaultable obstacle you'd cross going from `start` along (dx, dz), if one is within `maxReach`.
  // Returns { box, near, far } or { reason }.
  // A balcony rail ahead: you always climb STRAIGHT over it (along its normal), whatever angle you ran at it, so where you let
  // go, and so whether it is allowed, depends only on where along the rail you are. { box, near, far, dx, dz } or { reason }.
  function ledgeAhead(start: THREE.Vector3, floorY: number, dx: number, dz: number, box: VaultCollider): VaultObstacleResult {
    const thinX = box.max.x - box.min.x < box.max.z - box.min.z;
    const centre = thinX ? (box.min.x + box.max.x) / 2 : (box.min.z + box.max.z) / 2;
    const nx = thinX ? Math.sign(centre - start.x) : 0;
    const nz = thinX ? 0 : Math.sign(centre - start.z);
    if (dx * nx + dz * nz < Math.cos(cfg.ledge.maxApproachDegrees * DEG_TO_RAD)) return { reason: 'too steep an angle (along its long side)' };
    const height = box.max.y - floorY;
    if (height < cfg.minHeight || height > cfg.ledge.maxHeight) return { reason: 'wrong height' };
    const raw = crossing(start, nx, nz, box); // (null past either end of the rail)
    if (!raw || raw.near < 0) return { reason: 'nothing to vault ahead' };
    const expanded = crossing(start, nx, nz, box, feel.player.radius + cfg.clearance)!;
    return { box, near: Math.max(0, expanded.near), far: expanded.far, dx: nx, dz: nz };
  }

  // `only`: consider just this obstacle (a turned search path may dodge a blocked landing, never switch to another obstacle).
  // Every candidate must be one you are FACING (your view near straight over it), checked here, per obstacle, so the nearest
  // thing on your path that you are not looking at never hides the one you are (and is never vaulted instead).
  function findObstacle(
    start: THREE.Vector3,
    floorY: number,
    dx: number,
    dz: number,
    maxReach: number,
    ledgeOnly = false,
    only: VaultCollider | null = null,
  ): VaultObstacleResult {
    const minApproach = Math.cos(cfg.maxApproachDegrees * DEG_TO_RAD);
    let best: VaultCandidate | null = null;
    let reason = 'nothing to vault ahead';
    for (const box of colliders) {
      if (only && box !== only) continue;
      if (box.ledge) {
        const ledge = ledgeAhead(start, floorY, dx, dz, box);
        if ('reason' in ledge) {
          if (ledge.reason !== 'nothing to vault ahead') reason = ledge.reason;
        } else if (!facing(ledge.dx!, ledge.dz!, cfg.ledge.maxLookDegrees)) {
          reason = 'not facing it';
        } else if (ledge.near > maxReach) {
          reason = 'too far away';
        } else if (!best || ledge.near < best.near) {
          best = ledge;
        }
        continue;
      }
      if (!box.vaultable || ledgeOnly) continue;
      const raw = crossing(start, dx, dz, box);
      if (!raw || raw.near < 0) continue;
      const height = box.max.y - floorY;
      if (height < cfg.minHeight || height > (box.ledge ? cfg.ledge.maxHeight : player.stats.vaultMaxHeight)) {
        reason = 'wrong height';
        continue;
      }
      // maxDepth is the obstacle's THICKNESS straight through the face you enter (so a bench's length is refused), not the
      // longer diagonal an angled run takes through it: that made deep counters refuse angles the angle limit allows.
      if ((raw.far - raw.near) * raw.approach > cfg.maxDepth || raw.approach < minApproach) {
        reason = 'too steep an angle (along its long side)';
        continue;
      }
      // Looking along the counter (or away from it) while drifting into it never vaults it, whichever way you move.
      if (!facing(raw.over![0], raw.over![1], cfg.maxFaceDegrees)) {
        reason = 'not facing it';
        continue;
      }
      const expanded = crossing(start, dx, dz, box, feel.player.radius + cfg.clearance);
      if (!expanded) continue;
      if (expanded.near > maxReach) {
        reason = 'too far away';
        continue;
      }
      if (!best || expanded.near < best.near) best = { box, near: Math.max(0, expanded.near), far: expanded.far };
    }
    return best ?? { reason };
  }

  // What's under a standing circle at (x, z), looking down from `fromY`: the highest box top and the highest escalator (ramp)
  // height touching it. Another balcony rail doesn't count: it is a wall you'd stop at, not something you'd land on.
  function under(x: number, z: number, fromY: number, margin = 0): UnderInfo {
    const r = feel.player.radius + margin;
    let box = -Infinity;
    for (const b of colliders) {
      if (b.max.y >= fromY || b.ledge) continue;
      if (x + r <= b.min.x || x - r >= b.max.x || z + r <= b.min.z || z - r >= b.max.z) continue;
      box = Math.max(box, b.max.y);
    }
    let ramp = -Infinity;
    for (const q of colliders.ramps ?? []) {
      for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const) {
        const height: number | null = rampHeightAt(q, x + dx, z + dz);
        if (height !== null && height < fromY) ramp = Math.max(ramp, height);
      }
    }
    return { box, ramp, top: Math.max(box, ramp) };
  }

  // Is a balcony rail (other than the one being climbed) within `railMargin` of a standing circle at (x, z)?
  function railAt(x: number, z: number, climbed: VaultCollider): boolean {
    const reach = feel.player.radius + cfg.ledge.railMargin;
    return colliders.some((box) => box.ledge && box !== climbed && x + reach > box.min.x && x - reach < box.max.x && z + reach > box.min.z && z - reach < box.max.z);
  }

  // Where would you stand after landing at (x, z)? Bare floor, a bench or a counter (up to landingMaxY), or an escalator's walkway
  // (when the ramp is the highest thing there, not its side). Returns the surface height, or null (a kiosk, a lamp post, a fountain).
  function landingAt(x: number, z: number, fromY: number): number | null {
    // (checked a little wider than your body: the real fall, tick by tick, can end a few centimetres from the prediction)
    const { box, ramp, top } = under(x, z, fromY, cfg.ledge.landingMargin);
    if (!Number.isFinite(top)) return null;
    const onRamp = Number.isFinite(ramp) && ramp >= box - cfg.ledge.pathClearance;
    if (!onRamp && box > cfg.ledge.landingMaxY) return null;
    sample.set(x, top, z);
    return clearAt(sample) ? top : null;
  }

  // How far out to drop, straight out from the rail (the drop can't be steered: controller.dropVelocity). Tries landing spots from
  // the preferred distance outward, and takes the first one you can stand on whose whole fall line is clear: at every point on the
  // way down, nothing under you is higher than your feet will be then (no landing on a lamp post or an escalator's side), and no
  // other rail is in the way. Returns the outward speed, or null if nowhere along the line works.
  // The answer only depends on the map and WHERE YOU LET GO (the same point all the way along a straight run at the rail), and the
  // prompt asks every tick near a rail: cache it per 5 cm of that point, dropped whenever a door or shutter changes the colliders.
  const dropCache = new Map<string, number | null>();
  let dropCacheSignature = '';
  function chooseDrop(plan: VaultState): number | null {
    const signature: string = colliderSignature(colliders);
    if (signature !== dropCacheSignature) { dropCache.clear(); dropCacheSignature = signature; }
    const release = plan.far + plan.landingDistance;
    const key = `${Math.round((plan.start.x + plan.dx * release) * 20)},${Math.round((plan.start.z + plan.dz * release) * 20)},${Math.round(plan.top * 20)},${plan.dx},${plan.dz}`;
    if (!dropCache.has(key)) {
      if (dropCache.size > 4096) dropCache.clear();
      dropCache.set(key, findDrop(plan));
    }
    return dropCache.get(key)!;
  }

  function findDrop(plan: VaultState): number | null {
    const L = cfg.ledge;
    const g = feel.movement.gravity;
    const release = plan.far + plan.landingDistance;
    const at = (along: number): [number, number] => [plan.start.x + plan.dx * along, plan.start.z + plan.dz * along];
    if (railAt(...at(release), plan.box)) return null;
    const outs: number[] = [];
    for (let out = 0; out <= L.maxOut + 1e-6; out += L.landingStep) outs.push(out);
    outs.sort((a, b) => Math.abs(a - L.preferredOut) - Math.abs(b - L.preferredOut));
    for (const out of outs) {
      const landY = landingAt(...at(release + out), plan.top);
      if (landY === null || plan.start.y - landY < L.minDrop) continue; // (the escalator's top end, just under the balcony: not a drop)
      const seconds = Math.sqrt(2 * (plan.top - landY) / g);
      const steps = Math.max(1, Math.ceil(out / L.pathStep));
      let clear = true;
      for (let i = 0; i < steps && clear; i++) {
        const f = i / steps;
        const [x, z] = at(release + out * f);
        if (railAt(x, z, plan.box)) clear = false;
        else if (under(x, z, plan.top, L.landingMargin).top > plan.top - 0.5 * g * (f * seconds) ** 2 - L.pathClearance) clear = false;
      }
      if (clear) return out / seconds;
    }
    return null;
  }

  // A full vault plan from `start` (feet) heading (dx, dz) at `speed`, or { reason } it can't work.
  function makePlan(
    start: THREE.Vector3,
    floorY: number,
    dx: number,
    dz: number,
    speed: number,
    ledgeOnly = false,
    only: VaultCollider | null = null,
  ): VaultPlanResult {
    const found = findObstacle(start, floorY, dx, dz, cfg.reach, ledgeOnly, only);
    if (!('box' in found)) return found;
    if (found.box.ledge) return { ...makeLedgePlan(start, found.dx!, found.dz!, speed, found), ledge: true };
    // Horizontal speed never changes during a vault: the drop on the far side takes as long as covering
    // landingDistance at your speed (a quicker drop when you're fast), never a slowed-down minimum time.
    const landingDistance = cfg.landingDistance;
    const endDistance = found.far + landingDistance;
    const landingY = landingHeight(start.x + dx * endDistance, start.z + dz * endDistance, floorY);
    if (!Number.isFinite(landingY)) return { reason: 'no floor to land on' };
    const plan = {
      ...found, start: start.clone(), dx, dz, speed, landingY,
      top: Math.max(found.box.max.y + cfg.clearance, start.y),
      landingDistance,
      liftTime: Math.max(cfg.minLiftSeconds, found.near / speed),
      crossTime: (found.far - found.near) / speed,
      lowerTime: landingDistance / speed,
      time: 0,
    } as VaultState;
    plan.duration = plan.liftTime + plan.crossTime + plan.lowerTime;
    if (plan.duration > cfg.maxSeconds) return { reason: 'moving too slowly' };
    if (!clearAt(plan.start)) return { reason: 'no room to start' };
    if (!pathClear(plan, 0, plan.duration)) return { reason: 'path or landing blocked' };
    return { plan };
  }

  // Over a balcony rail: the usual lift and cross, then you let go in the air above the open floor (the controller's gravity
  // does the fall, and the landing hurts: feel.fall). Nothing is lowered, so `landingY` stays at the top.
  function makeLedgePlan(start: THREE.Vector3, dx: number, dz: number, speed: number, found: VaultCandidate): VaultPlanResult {
    const plan = {
      ...found, start: start.clone(), dx, dz, speed, ledge: true,
      top: Math.max(found.box.max.y + cfg.clearance, start.y),
      landingDistance: cfg.landingDistance,
      liftTime: Math.max(cfg.minLiftSeconds, found.near / speed),
      crossTime: (found.far - found.near) / speed,
      lowerTime: cfg.landingDistance / speed,
      time: 0,
    } as VaultState;
    plan.landingY = plan.top;
    plan.duration = plan.liftTime + plan.crossTime + plan.lowerTime;
    if (plan.duration > cfg.maxSeconds) return { reason: 'moving too slowly' };
    if (!clearAt(plan.start)) return { reason: 'no room to start' };
    if (!pathClear(plan, 0, plan.duration)) return { reason: 'path blocked' };
    plan.dropSpeed = chooseDrop(plan);
    if (plan.dropSpeed === null) return { reason: 'nowhere safe to drop' };
    return { plan };
  }

  // Collision removes velocity into the face. At contact use the held direction,
  // but only for that obstacle, and never bank the assisted speed on landing.
  function travel(floorY: number): VaultTravel {
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const wish = player.moveWish;
    const pushing = wish && Math.hypot(wish.x, wish.z) > 0.5;
    if (player.moveStrength != null && player.moveStrength < 0.2) return { reason: 'no movement input' };
    if (pushing && !facing(wish.x, wish.z)) return { reason: 'not moving forward' };
    if (speed >= cfg.minSpeed && (!pushing || facing(player.velocity.x / speed, player.velocity.z / speed)
      && (wish.x * player.velocity.x + wish.z * player.velocity.z) >= speed * 0.95)) {
      return { dx: player.velocity.x / speed, dz: player.velocity.z / speed, speed };
    }
    if (!pushing || !player.grounded) return { reason: 'moving too slowly' };
    const dx = wish.x, dz = wish.z;
    const contact = findObstacle(player.position, floorY, dx, dz, 0);
    if ('box' in contact && !contact.box.ledge) {
      return { dx, dz, speed: cfg.pushSpeed, exitSpeed: Math.min(speed, cfg.pushSpeed), contact: contact.box };
    }
    return { dx, dz, speed: cfg.ledge.pushSpeed, ledgeOnly: true };
  }

  // Intent: a vault only goes roughly where you are LOOKING (feel.vault.maxLookDegrees between your view and the direction
  // the vault would carry you). Your movement says whether and how fast; your view says you meant it. Checked against the
  // vault's own direction (after any angled search, and a rail's straight-over line), not your velocity, so strafing along a
  // counter, or a search path turned toward something you aren't facing, never vaults you sideways.
  // A second check (findObstacle, per obstacle): your view must also be near straight over the obstacle itself
  // (feel.vault.maxFaceDegrees), or looking along a counter while drifting into it diagonally (W+D) vaulted it.
  // A balcony rail (always climbed straight over, so its vault direction IS straight over) has one limit: ledge.maxLookDegrees.
  const facing = (dx: number, dz: number, degrees: number = cfg.maxLookDegrees): boolean => -Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz >= Math.cos(degrees * DEG_TO_RAD) - 1e-9;

  // Try straight ahead, then a few slightly angled paths (a blocked landing can often be dodged).
  // The turned paths only dodge a blocked LANDING of the obstacle straight ahead: never another obstacle (they used to pick up
  // the next counter along, 1 m away in HOFFMAN'S), and never a straight vault refused for anything else (too steep, too far,
  // wrong height, or not where you look: turning the path toward your view to rescue that was a sideways vault).
  function searchPlan(start: THREE.Vector3, floorY: number, t: VaultTravel, only: VaultCollider | null = null): VaultPlanResult {
    if (t.contact && only && only !== t.contact) return { reason: 'different obstacle' };
    const ahead = findObstacle(start, floorY, t.dx!, t.dz!, cfg.reach, t.ledgeOnly, only ?? t.contact);
    if (!('box' in ahead)) return { reason: ahead.reason };
    let firstReason: string | null = null;
    for (const degrees of cfg.directionSearchDegrees) {
      const a = degrees * DEG_TO_RAD;
      const dx = t.dx! * Math.cos(a) - t.dz! * Math.sin(a);
      const dz = t.dx! * Math.sin(a) + t.dz! * Math.cos(a);
      const result = makePlan(start, floorY, dx, dz, t.speed!, t.ledgeOnly, ahead.box);
      const plan = result.plan;
      if (plan && !facing(plan.dx, plan.dz, result.ledge ? cfg.ledge.maxLookDegrees : cfg.maxLookDegrees)) {
        firstReason ??= 'not looking where it would take you';
        if (degrees === 0) break;
        continue;
      }
      if (plan || result.ledge) return result; // (a rail is always climbed straight over: turning the path changes nothing)
      firstReason ??= result.reason!;
      if (degrees === 0 && !LANDING_REASONS.has(result.reason!)) break;
    }
    return { reason: firstReason };
  }

  // Can the player start a vault right now (grounded, or a moment into a jump)?
  function readiness(): VaultReadiness {
    if (state) return { reason: 'already vaulting' };
    if (player.stance !== 'stand') return { reason: 'not standing' };
    if (player.meleeBusy) return { reason: 'swinging the box cutter' };
    if (player.grounded) return { floorY: player.position.y };
    if (player.timeSinceJump < cfg.airGraceSeconds) return { floorY: player.jumpFloorY };
    return { reason: 'in the air' };
  }

  const projected = new THREE.Vector3();

  // Both the HUD and jump buffering use the same target, time budget and clearance checks.
  function forecast(only: VaultCollider | null = null): VaultState | null | undefined {
    const ready = readiness();
    if (ready.reason || !player.grounded) return null;
    const t = travel(ready.floorY!);
    if (t.reason) return null;
    const found = findObstacle(player.position, ready.floorY!, t.dx!, t.dz!, cfg.magnetRange, t.ledgeOnly, only ?? t.contact);
    if (!('box' in found)) return null;
    if (found.near <= cfg.reach) return searchPlan(player.position, ready.floorY!, t, found.box).plan;
    const closing = found.box.ledge ? Math.max(cfg.ledge.minClosing, t.dx! * found.dx! + t.dz! * found.dz!) : 1;
    const step = t.speed! / feel.simulation.tickRate;
    const advance = Math.ceil((found.near - cfg.reach) / (closing * step)) * step;
    if (advance > t.speed! * cfg.magnetSeconds) return null;
    projected.set(player.position.x + t.dx! * advance, player.position.y, player.position.z + t.dz! * advance);
    if (!clearAt(projected)) return null;
    return searchPlan(projected, ready.floorY!, t, found.box).plan;
  }

  return {
    get active() { return state !== null; },
    get progress() { return state ? state.time / state.duration : null; },
    lastResult: '', // why the last attempt failed, or 'vaulted' (for testing / the console)

    // Is a vaultable obstacle on your path within magnetRange (worth holding a jump press for)?
    // The press (magnet false) remembers WHICH obstacle; while the press is held ({ magnet: true }, here and in tryStart) only
    // that one counts, so running past the counter you pressed at never vaults the next one along instead.
    ahead({ magnet = false }: VaultAheadOptions = {}) {
      if (magnet && !magnetBox) return false;
      const plan = forecast(magnet ? magnetBox : null);
      if (!magnet) magnetBox = plan?.box ?? null;
      return !!plan;
    },

    preview() {
      return !!forecast(player.vaultHold > 0 ? magnetBox : null);
    },

    // { magnet: true }: a held jump press (controller.vaultHold), which only vaults the obstacle it was pressed at (ahead()).
    tryStart({ magnet = false }: VaultAheadOptions = {}) {
      if (magnet && !magnetBox) {
        this.lastResult = 'nothing to vault ahead';
        return false;
      }
      const ready = readiness();
      if (ready.reason) {
        this.lastResult = ready.reason;
        return false;
      }
      const t = travel(ready.floorY!);
      if (t.reason) {
        this.lastResult = t.reason;
        return false;
      }
      const result = searchPlan(player.position, ready.floorY!, t, magnet ? magnetBox : null);
      if (!result.plan) {
        this.lastResult = result.reason!;
        return false;
      }
      this.lastResult = 'vaulted';
      const plan = result.plan;
      plan.exitSpeed = t.exitSpeed ?? plan.speed;
      state = plan;
      previous.copy(player.position);
      player.grounded = false;
      player.timeSinceGrounded = feel.movement.coyoteTime;
      player.jumpBuffer = 0;
      player.airborneWithMomentum = true;
      return true;
    },

    update(dt: number) {
      if (!state) return;
      const plan = state;
      const nextTime = Math.min(plan.duration, plan.time + dt);
      const endDistance = plan.far + plan.landingDistance;
      const supported = plan.ledge || landingHeight(
        plan.start.x + plan.dx * endDistance, plan.start.z + plan.dz * endDistance, plan.landingY,
      ) === plan.landingY;
      // A moving body, closing door, or crowd shove cancels the motion at the last safe position.
      if (!supported || player.position.distanceTo(previous) > cfg.displacementTolerance || !pathClear(plan, plan.time, nextTime)) {
        state = null;
        player.grounded = false;
        player.timeSinceGrounded = feel.movement.coyoteTime;
        return;
      }
      positionAt(plan, nextTime, sample);
      player.velocity.subVectors(sample, player.position).divideScalar(dt);
      player.position.copy(sample);
      previous.copy(sample);
      plan.time = nextTime;
      if (plan.time >= plan.duration && plan.ledge) {
        // Let go over the edge: nearly straight down, falling from the floor you stood on.
        player.velocity.set(plan.dx * plan.dropSpeed!, 0, plan.dz * plan.dropSpeed!);
        player.dropVelocity = { x: player.velocity.x, z: player.velocity.z }; // (held for the whole drop: no steering)
        player.fallBase = plan.start.y;
        player.grounded = false;
        player.timeSinceGrounded = feel.movement.coyoteTime;
        state = null;
      } else if (plan.time >= plan.duration) {
        const keep = Math.max(0, Math.min(1, player.stats.vaultMomentumRetention));
        player.velocity.set(plan.dx * plan.exitSpeed! * keep, 0, plan.dz * plan.exitSpeed! * keep);
        player.grounded = true;
        player.timeSinceGrounded = 0;
        state = null;
      }
    },

    reset() { state = null; magnetBox = null; },
  };
}
