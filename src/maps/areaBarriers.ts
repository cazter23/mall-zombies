// Spatial queries belong to the map interface. Ownership stays in areaUnlocks;
// temporary encounters receive the physical shutters only (never escalator gates).
import type * as THREE from 'three';

export interface AreaQueryRoom {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface AreaQuerySpawnPoint {
  zone: string;
  position: THREE.Vector3;
}

export interface AreaQueryDoor {
  barrier: { kind?: string };
  connectsZones?: readonly string[];
}

export interface AreaQueryMap<TDoor extends AreaQueryDoor = AreaQueryDoor> {
  cullAreas?: readonly AreaQueryRoom[];
  zones: Record<string, { open: boolean }>;
  spawnPoints: readonly AreaQuerySpawnPoint[];
  doors: readonly TDoor[];
}

export interface AreaQueries<TDoor extends AreaQueryDoor = AreaQueryDoor> {
  areaAt(point: THREE.Vector3): string | null;
  barriersAround(areaOrPoint: string | THREE.Vector3 | null): TDoor[];
}

export const zoneForRoom = (id: string): string =>
  ['level2', 'shoePer', 'workshop', 'workshopHall'].includes(id)
    ? 'upstairs'
    : id.startsWith('cinema')
      ? 'cinema'
      : id;

export function createAreaQueries<TDoor extends AreaQueryDoor>(
  map: AreaQueryMap<TDoor>,
): AreaQueries<TDoor> {
  function areaAt(point: THREE.Vector3): string | null {
    const rooms = (map.cullAreas ?? []).filter(
      (r) =>
        point.x >= r.minX &&
        point.x <= r.maxX &&
        point.z >= r.minZ &&
        point.z <= r.maxZ &&
        point.y >= (r.minY ?? -Infinity) &&
        point.y <= (r.maxY ?? Infinity) &&
        map.zones[zoneForRoom(r.id)]?.open,
    );
    // Upper-storey rooms win over a tall ground-floor room with overlapping bounds.
    rooms.sort(
      (a, b) =>
        (b.minY ?? -Infinity) - (a.minY ?? -Infinity) ||
        (a.maxX - a.minX) * (a.maxZ - a.minZ) - (b.maxX - b.minX) * (b.maxZ - b.minZ),
    );
    if (rooms.length) return zoneForRoom(rooms[0].id);
    return (
      map.spawnPoints
        .filter((p) => map.zones[p.zone]?.open)
        .sort(
          (a, b) =>
            a.position.distanceToSquared(point) - b.position.distanceToSquared(point),
        )[0]?.zone ?? null
    );
  }
  return {
    areaAt,
    barriersAround(areaOrPoint: string | THREE.Vector3 | null): TDoor[] {
      const area =
        typeof areaOrPoint === 'string'
          ? areaOrPoint
          : areaOrPoint
            ? areaAt(areaOrPoint)
            : null;
      if (area === null) return [];
      return map.doors.filter(
        (d) => d.barrier.kind === 'shutter' && d.connectsZones?.includes(area),
      );
    },
  };
}
