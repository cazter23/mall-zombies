// =============================================================================
// MINIMAP PLAN: the mall directory's floor plan, worked out once from the map (DOM-free, so tests read it headless), and
// what changes during a run (which areas are bought, which shutters are shut and what they cost, where Kevin's cart is,
// where a dropped key lies). ui/minimap.js draws it; config/minimap.ts says what goes on it.
// Everything comes from map data: the rooms are the culling rooms (map.cullAreas) listed per floor in the map's `minimap`,
// shutters are drawn as their doorway's culling portal, escalators and stairs are the walkable ramps, and the places are
// map.features by kind. A new area, door or feature shows up on the map without touching this file.
// Never on it: zombies, bosses, lost property, quest steps (config/minimap.ts).
// =============================================================================

import type * as THREE from 'three';
import { minimap as config } from '../config/minimap.ts';
import type { MinimapIndexGroupConfig } from '../config/minimap.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { zoneForRoom } from '../maps/areaBarriers.js';
import { collectSaleSpots } from './flashSales.ts';
import type { FlashSaleEquipment, FlashSaleFeatures, FlashSaleGun, FlashSaleHealth, FlashSalePendingState, FlashSaleSelection, FlashSaleState, FlashSaleWarranty, FlashSaleWardrobe } from './flashSales.ts';

/** An axis-aligned rectangle on the floor plan. */
export interface MinimapRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** One room listed on a minimap floor. */
export interface MinimapFloorRoomConfig {
  id: string;
  label: string;
  below?: number;
  rooms: readonly string[];
}

/** The map's `minimap` data block. */
export interface MinimapSpec {
  floors: readonly MinimapFloorRoomConfig[];
  shapes?: Record<string, MinimapRect | undefined>;
  voids?: readonly (MinimapRect & { floor: string })[];
}

/** One room-culling area the minimap reads. */
export interface MinimapCullArea extends MinimapRect {
  id: string;
  minY?: number;
  maxY?: number;
}

/** One room-culling portal the minimap reads. */
export interface MinimapCullPortal extends MinimapRect {
  a: string;
  b: string;
  minY: number;
  maxY: number;
  door?: string | null;
}

/** The door shape the minimap plan and state read. */
export interface MinimapMapDoor {
  id: string;
  position: THREE.Vector3;
  isOpen: boolean;
  barrier?: { kind?: unknown; collider?: THREE.Box3 | null; [key: string]: unknown } | null;
}

/** One map feature the minimap places. */
export interface MinimapFeature {
  kind: string;
  zone: string;
  position: THREE.Vector3;
  weapon?: string;
  [key: string]: unknown;
}

/** The map fields the minimap plan and state read. */
export interface MinimapMap {
  minimap?: MinimapSpec | null;
  cullAreas?: readonly MinimapCullArea[];
  cullPortals?: readonly MinimapCullPortal[];
  zones: Record<string, { label: string; open: boolean } | undefined>;
  doors: readonly MinimapMapDoor[];
  spawnPoints?: readonly { zone: string; position: THREE.Vector3 }[];
  features?: readonly MinimapFeature[];
  areaUnlocks?: { readonly sealed?: boolean; destination(door: MinimapMapDoor): string | null } | null;
  areaAt?: (point: THREE.Vector3) => string | null;
}

/** The walkable ramp fields the floor plan reads. */
export interface MinimapRampInput {
  axis: 'x' | 'z';
  dir: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  points: readonly [number, number][];
}

/** The collider list fields the plan reads. */
export interface MinimapColliders {
  readonly ramps?: readonly MinimapRampInput[];
}

/** One room drawn on a floor. */
export interface MinimapRoom extends MinimapRect {
  id: string;
  zone: string;
}

/** One area name printed on a floor. */
export interface MinimapFloorLabel {
  zone: string;
  text: string;
  x: number;
  z: number;
  width: number;
}

/** One escalator or stair drawn on a floor. */
export interface MinimapFloorRamp extends MinimapRect {
  axis: 'x' | 'z';
  dir: number;
  ramp: MinimapRampInput;
}

/** One floor of the directory. */
export interface MinimapFloor {
  id: string;
  label: string;
  index: number;
  rooms: MinimapRoom[];
  bounds: MinimapRect;
  labels: MinimapFloorLabel[];
  voids: MinimapRect[];
  ramps: MinimapFloorRamp[];
}

/** One shutter doorway on the plan. */
export interface MinimapShutter extends MinimapRect {
  id: string;
  door: MinimapMapDoor;
  floor: number;
  x: number;
  z: number;
}

/** One doorway gap in the plan's walls. */
export interface MinimapOpening extends MinimapRect {
  floor: number;
  door: string | null;
  zones: string[];
  across: 'x' | 'z';
}

/** One store-index entry (places of the same kind and name in one area share it). */
export interface MinimapIndexEntry {
  kind: string;
  name: string;
  zone: string;
  area: string;
  floor: number;
  count: number;
  n?: number;
}

/** One store-index group. */
export interface MinimapIndexGroup {
  id: string;
  title: string;
  entries: MinimapIndexEntry[];
}

/** One place shown on the plan and in the store index. */
export interface MinimapPlace {
  kind: string;
  x: number;
  z: number;
  floor: number;
  zone: string;
  area: string;
  label: string | null;
  name: string;
  entry?: MinimapIndexEntry;
  n?: number | null;
}

/** The fixed floor plan built once from the map. */
export interface MinimapPlan {
  floors: MinimapFloor[];
  shutters: MinimapShutter[];
  openings: MinimapOpening[];
  places: MinimapPlace[];
  index: MinimapIndexGroup[];
  floorAt(y: number): number;
  zoneLabel(zone: string): string;
}

/** One dot on the board (you, Kevin, the claw, a key). */
export interface MinimapMarker {
  x: number;
  z: number;
  floor: number;
}

/** One sale marker on the board. */
export interface MinimapSaleMarker extends MinimapMarker {
  category: string;
  id: string;
  zone: string;
  doorbuster: boolean;
  soon: boolean;
}

/** One shutter as currently shown (shut ones only, with the price to open it). */
export interface MinimapStateShutter extends MinimapShutter {
  price: number | null;
}

/** What the board shows right now. */
export interface MinimapState {
  you: { x: number; z: number; yaw: number; floor: number; area: string | null };
  open: Set<string>;
  shutters: MinimapStateShutter[];
  sales: MinimapSaleMarker[];
  kevin: (MinimapMarker & { area: string }) | null;
  claw: (MinimapMarker & { area: string; zone: string }) | null;
  keys: MinimapMarker[];
}

/** The game fields minimapState reads. */
export interface MinimapGameState {
  map: MinimapMap;
  player: { position: THREE.Vector3; yaw: number };
  pricing: { priceOf(category: string, id?: string | null): number };
  features?: FlashSaleFeatures | null;
  flashSales?: { readonly active?: FlashSaleState | null; readonly pending?: FlashSalePendingState | null } | null;
  gun: FlashSaleGun;
  warranty?: FlashSaleWarranty | null;
  wardrobe?: FlashSaleWardrobe | null;
  equipment?: FlashSaleEquipment | null;
  health?: FlashSaleHealth | null;
  closing?: { readonly pickups?: readonly { position: THREE.Vector3 }[] } | null;
}

const rect = ({ minX, maxX, minZ, maxZ }: MinimapRect): MinimapRect => ({ minX, maxX, minZ, maxZ });
const area = (r: MinimapRect): number => (r.maxX - r.minX) * (r.maxZ - r.minZ);
const weaponsById: Record<string, WeaponDefinition | undefined> = weapons;
const weaponName = (id: string | undefined): string | undefined => (id ? weaponsById[id]?.name : undefined);

/** The fixed floor plan, or null for a map without a `minimap`. */
export function buildMinimapPlan(map: MinimapMap, colliders: MinimapColliders = {}): MinimapPlan | null {
  const spec = map.minimap;
  if (!spec) return null;
  const culling = new Map((map.cullAreas ?? []).map((room) => [room.id, room]));

  // Which floor a height is on: the first floor whose `below` it is under (the last floor has none).
  const floorAt = (y: number): number => {
    const i = spec.floors.findIndex((floor) => floor.below === undefined || y < floor.below);
    return i < 0 ? spec.floors.length - 1 : i;
  };

  const floors: MinimapFloor[] = spec.floors.map((floor, index) => {
    const rooms: MinimapRoom[] = floor.rooms.map((id) => {
      const shape = spec.shapes?.[id] ?? culling.get(id);
      if (!shape) throw new Error(`minimap: floor "${floor.id}" lists room "${id}", which is not a culling room`);
      return { id, zone: zoneForRoom(id), ...rect(shape) };
    });
    const bounds = rooms.reduce((b, r) => ({
      minX: Math.min(b.minX, r.minX), maxX: Math.max(b.maxX, r.maxX), minZ: Math.min(b.minZ, r.minZ), maxZ: Math.max(b.maxZ, r.maxZ),
    }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
    // One name per area per floor, on its biggest room.
    const labels: MinimapFloorLabel[] = [];
    for (const zone of new Set(rooms.map((r) => r.zone))) {
      const biggest = rooms.filter((r) => r.zone === zone).sort((a, b) => area(b) - area(a))[0];
      labels.push({ zone, text: map.zones[zone]?.label ?? zone, x: (biggest.minX + biggest.maxX) / 2, z: (biggest.minZ + biggest.maxZ) / 2,
        width: biggest.maxX - biggest.minX });
    }
    return {
      id: floor.id, label: floor.label, index, rooms, bounds, labels,
      voids: (spec.voids ?? []).filter((v) => v.floor === floor.id).map(rect),
      // Escalators and stairs join the floors, so each is drawn on every floor it touches.
      ramps: (colliders.ramps ?? []).filter((ramp) => {
        const heights = ramp.points.map(([, y]) => y);
        return floorAt(Math.min(...heights)) <= index && index <= floorAt(Math.max(...heights));
      }).map((ramp) => ({ ...rect(ramp), axis: ramp.axis, dir: ramp.dir, ramp })),
    };
  });

  // Shutters: drawn as their doorway (its culling portal, or a small square at the door if it has none).
  const portals = new Map<string, MinimapCullPortal>((map.cullPortals ?? []).filter((p) => p.door).map((p) => [p.door as string, p]));
  const shutters: MinimapShutter[] = map.doors.filter((door) => door.barrier?.kind === 'shutter').map((door) => {
    const portal = portals.get(door.id);
    const p = door.position;
    const shape = portal ? rect(portal) : { minX: p.x - 0.8, maxX: p.x + 0.8, minZ: p.z - 0.8, maxZ: p.z + 0.8 };
    return { id: door.id, door, floor: floorAt(portal ? portal.minY + 0.5 : p.y - 1.5), x: (shape.minX + shape.maxX) / 2, z: (shape.minZ + shape.maxZ) / 2, ...shape };
  });

  // Doorways (culling portals that are gaps in a wall, not holes in a floor): the floor plan's walls are broken there.
  const zoneOfRoom = (id: string): string => zoneForRoom(id);
  const openings: MinimapOpening[] = (map.cullPortals ?? []).filter((p) => Math.min(p.maxX - p.minX, p.maxZ - p.minZ) < 1.2).map((p) => ({
    ...rect(p), floor: floorAt(p.minY + 0.5), door: p.door ?? null, zones: [zoneOfRoom(p.a), zoneOfRoom(p.b)],
    across: p.maxX - p.minX < p.maxZ - p.minZ ? 'x' : 'z', // (the thin axis: the wall's thickness)
  }));

  // Places: map features of the kinds config/minimap.ts lists. Kevin's carts and GRAB-A-GUN are multi-site features (shown live).
  // The escape van is left off in sealed arena modes where Closing Time is disabled.
  // Each gets a number in the store index; places of one kind with the same name in the same area share it (the eight
  // attachment counters are one entry).
  const zoneLabel = (zone: string): string => map.zones[zone]?.label ?? zone;
  const places: MinimapPlace[] = [];
  for (const feature of map.features ?? []) {
    const look = config.places[feature.kind];
    if (!look || feature.kind === 'kiosk' || feature.kind === 'clawMachine') continue;
    if (feature.kind === 'escapeVan' && map.areaUnlocks?.sealed) continue;
    const p = feature.position;
    const gun = look.label === 'weapon' ? weaponName(feature.weapon) ?? null : null;
    places.push({
      kind: feature.kind, x: p.x, z: p.z, floor: floorAt(p.y), zone: feature.zone, area: zoneLabel(feature.zone),
      label: gun, name: gun ?? look.name ?? look.legend,
    });
  }
  const groups: MinimapIndexGroup[] = [];
  const indexConfig = config.index as readonly (MinimapIndexGroupConfig & { id?: string })[];
  for (const [i, group] of indexConfig.entries()) {
    const members = places.filter((place) => group.kinds.includes(place.kind))
      .sort((a, b) => a.floor - b.floor || a.x - b.x || a.z - b.z);
    const entries: MinimapIndexEntry[] = [];
    for (const place of members) {
      let entry = entries.find((e) => e.kind === place.kind && e.name === place.name && e.zone === place.zone);
      if (!entry) {
        entry = { kind: place.kind, name: place.name, zone: place.zone, area: place.area, floor: place.floor, count: 0 };
        entries.push(entry);
      }
      entry.count++;
      place.entry = entry;
    }
    if (entries.length) groups.push({ id: group.id ?? `group${i}`, title: group.title, entries });
  }
  let n = 0;
  for (const group of groups) for (const entry of group.entries) entry.n = ++n;
  for (const place of places) place.n = place.entry?.n ?? null;
  return { floors, shutters, openings, places, index: groups, floorAt, zoneLabel };
}

/**
 * What the board shows right now. `g` = the game (createGame), `guidance` = the run shows Closing Time help (Directed).
 * Returns { you: { x, z, yaw, floor, area }, open: Set of bought zones, shutters: [{ ...shutter, price }] (shut ones only),
 *           kevin: { x, z, floor, area } | null, claw: { x, z, floor, area, zone } | null, keys: [{ x, z, floor }] }.
 */
export function minimapState(plan: MinimapPlan, g: MinimapGameState, { guidance = false }: { guidance?: boolean } = {}): MinimapState {
  const { map, player } = g;
  const open = new Set(Object.keys(map.zones).filter((id) => map.zones[id]?.open));
  const shutters: MinimapStateShutter[] = [];
  for (const shutter of plan.shutters) {
    if (shutter.door.isOpen) continue;
    const destination = map.areaUnlocks?.destination(shutter.door) ?? null; // (null: neither side bought, or both)
    shutters.push({ ...shutter, price: destination ? g.pricing.priceOf('door', destination) : null });
  }
  const features = g.features;
  const kiosk = (features?.instanceOf?.('kiosk') ?? null) as { status?: { open?: boolean } | null; site?: { zone: string; cart?: { position: THREE.Vector3 } | null } | null } | null;
  const kioskSite = kiosk?.site ?? null;
  const cart = kiosk?.status?.open ? kioskSite?.cart?.position ?? null : null;
  const clawInst = (features?.instanceOf?.('clawMachine') ?? null) as { site?: { zone: string; cabinet?: { position: THREE.Vector3 } | null } | null } | null;
  const clawSite = clawInst?.site ?? null;
  const clawPos = clawSite?.cabinet?.position ?? null;
  const claw = clawPos && clawSite
    ? { x: clawPos.x, z: clawPos.z, floor: plan.floorAt(clawPos.y + 0.1), area: plan.zoneLabel(clawSite.zone), zone: clawSite.zone }
    : null;
  const flashSales = g.flashSales;
  const activeSale = flashSales?.active ?? (flashSales?.pending ? { ...flashSales.pending, soon: true } : null);
  const saleSelection: FlashSaleSelection | null = activeSale;
  const sales: MinimapSaleMarker[] = activeSale
    ? collectSaleSpots({
      map,
      features,
      gun: g.gun,
      warranty: g.warranty,
      wardrobe: g.wardrobe,
      equipment: g.equipment,
      health: g.health,
    }, saleSelection).map((spot) => ({
      x: spot.x,
      z: spot.z,
      floor: plan.floorAt(spot.y + 0.1),
      category: spot.category,
      id: spot.id,
      zone: spot.zone,
      doorbuster: spot.doorbuster,
      soon: spot.soon,
    }))
    : [];
  return {
    you: {
      x: player.position.x, z: player.position.z, yaw: player.yaw, floor: plan.floorAt(player.position.y + 0.1),
      area: (() => { const zone = map.areaAt?.(player.position); return zone ? plan.zoneLabel(zone) : null; })(),
    },
    open,
    shutters,
    sales,
    kevin: cart && kioskSite ? { x: cart.x, z: cart.z, floor: plan.floorAt(cart.y), area: plan.zoneLabel(kioskSite.zone) } : null,
    claw,
    keys: guidance ? (g.closing?.pickups ?? []).map(({ position }) => ({ x: position.x, z: position.z, floor: plan.floorAt(position.y) })) : [],
  };
}
