// =============================================================================
// ENCOUNTER COORDINATION: transient, owner-scoped spawn exclusions and
// critical-action reservations shared across concurrent bosses (e.g. Overtime)
// and spawn/backup/rescue placement. Cleared on dispose, death, discard, reset.
// =============================================================================

/** Fields shared by every boss spawn-exclusion zone. */
export interface BossSpawnZoneBase {
  floorTolerance?: number;
  floorY?: number;
}

/** A capsule (line segment + radius) spawn-exclusion zone. */
export interface BossCapsuleSpawnZone extends BossSpawnZoneBase {
  kind: 'capsule';
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius?: number;
}

/** A circular spawn-exclusion zone. */
export interface BossCircleSpawnZone extends BossSpawnZoneBase {
  kind: 'circle';
  x: number;
  z: number;
  radius?: number;
}

/** An axis-aligned box spawn-exclusion zone. */
export interface BossBoxSpawnZone extends BossSpawnZoneBase {
  kind: 'box';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A transient spawn-exclusion zone coordinated across concurrent bosses. */
export type BossSpawnZone = BossCapsuleSpawnZone | BossCircleSpawnZone | BossBoxSpawnZone;

/** An active spawn-exclusion zone (with its owner and expiry). */
export type ActiveBossSpawnZone = BossSpawnZone & {
  owner: unknown;
  expiresAt: number;
};

/** A critical-action reservation requested by a boss. */
export interface BossCriticalPlan {
  kind?: string;
  duration?: number;
  meta?: unknown;
  checkCompatible?: (other: BossCriticalEntry) => boolean;
}

/** An active critical-action reservation. */
export interface BossCriticalEntry {
  owner: unknown;
  kind: string;
  expiresAt: number;
  checkCompatible: ((other: BossCriticalEntry) => boolean) | null;
  meta: unknown;
}

/** Shared encounter coordination across concurrent bosses. */
export interface BossEncounterCoordinator {
  readonly clock: number;
  readonly activeCriticals: readonly BossCriticalEntry[];
  readonly activeZones: readonly ActiveBossSpawnZone[];
  update(dt: number): void;
  setSpawnZones(owner: unknown, zones: readonly BossSpawnZone[] | null | undefined, ttlSeconds?: number): void;
  clearSpawnZones(owner: unknown): void;
  isSpawnBlocked(x: number, y: number, z: number, radius?: number): boolean;
  requestCritical(owner: unknown, plan: BossCriticalPlan): boolean;
  renewCritical(owner: unknown, ttlSeconds: number): boolean;
  hasOtherCritical(owner: unknown): boolean;
  releaseCritical(owner: unknown): void;
  releaseOwner(owner: unknown): void;
  reset(): void;
}

type ActiveSpawnZone = BossSpawnZone & {
  expiresAt: number;
};

function pointToSegmentDistSqXZ(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

function zoneContainsPoint(zone: BossSpawnZone, x: number, y: number, z: number, padRadius = 0): boolean {
  const tol = zone.floorTolerance ?? 1.4;
  if (zone.floorY !== undefined && Math.abs(y - zone.floorY) > tol) return false;
  if (zone.kind === 'capsule') {
    const r = (zone.radius ?? 0) + padRadius;
    return pointToSegmentDistSqXZ(x, z, zone.ax, zone.az, zone.bx, zone.bz) <= r * r;
  }
  if (zone.kind === 'circle') {
    const r = (zone.radius ?? 0) + padRadius;
    const dx = x - zone.x;
    const dz = z - zone.z;
    return dx * dx + dz * dz <= r * r;
  }
  if (zone.kind === 'box') {
    return x >= zone.minX - padRadius && x <= zone.maxX + padRadius
      && z >= zone.minZ - padRadius && z <= zone.maxZ + padRadius;
  }
  return false;
}

export function createEncounterCoordinator(): BossEncounterCoordinator {
  let clock = 0;
  const spawnZones = new Map<unknown, ActiveSpawnZone[]>(); // owner -> [{ kind, ..., expiresAt }]
  const criticals = new Map<unknown, BossCriticalEntry>(); // owner -> { owner, kind, expiresAt, checkCompatible }
  const waitQueue: unknown[] = []; // [owner, ...] FIFO fairness for denied critical actions

  function prune(): void {
    for (const [owner, zones] of spawnZones) {
      const alive = zones.filter((z) => z.expiresAt > clock);
      if (alive.length > 0) spawnZones.set(owner, alive);
      else spawnZones.delete(owner);
    }
    let released = false;
    for (const [owner, entry] of criticals) {
      if (entry.expiresAt <= clock) {
        criticals.delete(owner);
        released = true;
      }
    }
    if (released) pruneQueue();
  }

  function pruneQueue(): void {
    for (let i = waitQueue.length - 1; i >= 0; i--) {
      if (criticals.has(waitQueue[i])) waitQueue.splice(i, 1);
    }
  }

  function enqueue(owner: unknown): void {
    if (!waitQueue.includes(owner)) waitQueue.push(owner);
  }

  function removeFromQueue(owner: unknown): void {
    const i = waitQueue.indexOf(owner);
    if (i >= 0) waitQueue.splice(i, 1);
  }

  function compatibleWith(a: BossCriticalEntry, b: BossCriticalEntry): boolean {
    if (a.checkCompatible && b.checkCompatible) {
      return Boolean(a.checkCompatible(b) && b.checkCompatible(a));
    }
    if (a.checkCompatible) return Boolean(a.checkCompatible(b));
    if (b.checkCompatible) return Boolean(b.checkCompatible(a));
    return false;
  }

  return {
    get clock() { return clock; },
    get activeCriticals() {
      prune();
      return [...criticals.values()];
    },
    get activeZones() {
      prune();
      const out: ActiveBossSpawnZone[] = [];
      for (const [owner, zones] of spawnZones) {
        for (const z of zones) out.push({ owner, ...z });
      }
      return out;
    },

    update(dt: number): void {
      clock += Math.max(0, dt);
      prune();
    },

    /** Replace all spawn-exclusion zones held by `owner`. Each zone gets `expiresAt = clock + ttl`. */
    setSpawnZones(owner: unknown, zones: readonly BossSpawnZone[] | null | undefined, ttlSeconds = 2.0): void {
      prune();
      if (!zones || zones.length === 0) {
        spawnZones.delete(owner);
        return;
      }
      const expiresAt = clock + Math.max(0.05, ttlSeconds);
      spawnZones.set(owner, zones.map((z): ActiveSpawnZone => ({ ...z, expiresAt })));
    },

    /** Release all spawn-exclusion zones held by `owner`. */
    clearSpawnZones(owner: unknown): void {
      spawnZones.delete(owner);
    },

    /** True when `(x, y, z)` with actor `radius` falls inside any active spawn-exclusion reservation. */
    isSpawnBlocked(x: number, y: number, z: number, radius = 0): boolean {
      prune();
      for (const zones of spawnZones.values()) {
        for (const zone of zones) {
          if (zoneContainsPoint(zone, x, y, z, radius)) return true;
        }
      }
      return false;
    },

    /**
     * Request a critical-action reservation (rush, wave, charge, taser, flash).
     * Grants immediately if compatible with all other active reservations and no earlier queued owner is waiting ahead.
     * Denied owners are queued FIFO so neither partner can starve the other.
     */
    requestCritical(owner: unknown, plan: BossCriticalPlan): boolean {
      prune();
      const ttl = Math.max(0.05, plan.duration ?? 2.0);
      const candidate: BossCriticalEntry = {
        owner,
        kind: plan.kind ?? 'critical',
        expiresAt: clock + ttl,
        checkCompatible: plan.checkCompatible ?? null,
        meta: plan.meta ?? null,
      };
      // If another owner is already ahead in the fairness queue and we don't already hold a slot, wait our turn.
      if (!criticals.has(owner) && waitQueue.length > 0 && waitQueue[0] !== owner) {
        enqueue(owner);
        return false;
      }
      for (const [otherOwner, other] of criticals) {
        if (otherOwner === owner) continue;
        if (!compatibleWith(candidate, other)) {
          enqueue(owner);
          return false;
        }
      }
      removeFromQueue(owner);
      criticals.set(owner, candidate);
      return true;
    },

    /** Extend an existing critical reservation held by `owner`. */
    renewCritical(owner: unknown, ttlSeconds: number): boolean {
      prune();
      const entry = criticals.get(owner);
      if (!entry) return false;
      entry.expiresAt = Math.max(entry.expiresAt, clock + Math.max(0.05, ttlSeconds));
      return true;
    },

    /** True if another boss currently holds a critical-action reservation. */
    hasOtherCritical(owner: unknown): boolean {
      prune();
      for (const otherOwner of criticals.keys()) {
        if (otherOwner !== owner) return true;
      }
      return false;
    },

    /** Release a critical-action reservation held by `owner`. */
    releaseCritical(owner: unknown): void {
      criticals.delete(owner);
      removeFromQueue(owner);
    },

    /** Release everything owned by `owner` (idempotent; safe on defeat, death, discard, vanish). */
    releaseOwner(owner: unknown): void {
      spawnZones.delete(owner);
      criticals.delete(owner);
      removeFromQueue(owner);
    },

    reset(): void {
      clock = 0;
      spawnZones.clear();
      criticals.clear();
      waitQueue.length = 0;
    },
  };
}
