// =============================================================================
// ENCOUNTER COORDINATION: transient, owner-scoped spawn exclusions and
// critical-action reservations shared across concurrent bosses (e.g. Overtime)
// and spawn/backup/rescue placement. Cleared on dispose, death, discard, reset.
// =============================================================================

function pointToSegmentDistSqXZ(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

function zoneContainsPoint(zone, x, y, z, padRadius = 0) {
  const tol = zone.floorTolerance ?? 1.4;
  if (zone.floorY !== undefined && Math.abs(y - zone.floorY) > tol) return false;
  const r = (zone.radius ?? 0) + padRadius;
  if (zone.kind === 'capsule') {
    return pointToSegmentDistSqXZ(x, z, zone.ax, zone.az, zone.bx, zone.bz) <= r * r;
  }
  if (zone.kind === 'circle') {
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

export function createEncounterCoordinator() {
  let clock = 0;
  const spawnZones = new Map(); // owner -> [{ kind, ..., expiresAt }]
  const criticals = new Map(); // owner -> { owner, kind, expiresAt, checkCompatible }
  const waitQueue = []; // [owner, ...] FIFO fairness for denied critical actions

  function prune() {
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

  function pruneQueue() {
    for (let i = waitQueue.length - 1; i >= 0; i--) {
      if (criticals.has(waitQueue[i])) waitQueue.splice(i, 1);
    }
  }

  function enqueue(owner) {
    if (!waitQueue.includes(owner)) waitQueue.push(owner);
  }

  function removeFromQueue(owner) {
    const i = waitQueue.indexOf(owner);
    if (i >= 0) waitQueue.splice(i, 1);
  }

  function compatibleWith(a, b) {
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
      const out = [];
      for (const [owner, zones] of spawnZones) {
        for (const z of zones) out.push({ owner, ...z });
      }
      return out;
    },

    update(dt) {
      clock += Math.max(0, dt);
      prune();
    },

    /** Replace all spawn-exclusion zones held by `owner`. Each zone gets `expiresAt = clock + ttl`. */
    setSpawnZones(owner, zones, ttlSeconds = 2.0) {
      prune();
      if (!zones || zones.length === 0) {
        spawnZones.delete(owner);
        return;
      }
      const expiresAt = clock + Math.max(0.05, ttlSeconds);
      spawnZones.set(owner, zones.map((z) => ({ ...z, expiresAt })));
    },

    /** Release all spawn-exclusion zones held by `owner`. */
    clearSpawnZones(owner) {
      spawnZones.delete(owner);
    },

    /** True when `(x, y, z)` with actor `radius` falls inside any active spawn-exclusion reservation. */
    isSpawnBlocked(x, y, z, radius = 0) {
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
    requestCritical(owner, plan) {
      prune();
      const ttl = Math.max(0.05, plan.duration ?? 2.0);
      const candidate = {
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
    renewCritical(owner, ttlSeconds) {
      const entry = criticals.get(owner);
      if (!entry) return false;
      entry.expiresAt = Math.max(entry.expiresAt, clock + Math.max(0.05, ttlSeconds));
      return true;
    },

    /** True if another boss currently holds a critical-action reservation. */
    hasOtherCritical(owner) {
      prune();
      for (const otherOwner of criticals.keys()) {
        if (otherOwner !== owner) return true;
      }
      return false;
    },

    /** Release a critical-action reservation held by `owner`. */
    releaseCritical(owner) {
      criticals.delete(owner);
      removeFromQueue(owner);
    },

    /** Release everything owned by `owner` (idempotent; safe on defeat, death, discard, vanish). */
    releaseOwner(owner) {
      spawnZones.delete(owner);
      criticals.delete(owner);
      removeFromQueue(owner);
    },

    reset() {
      clock = 0;
      spawnZones.clear();
      criticals.clear();
      waitQueue.length = 0;
    },
  };
}
