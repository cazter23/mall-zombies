// =============================================================================
// FLASH SALES & DOORBUSTERS (config/economy.ts):
//   - Category Flash Sales discount one group of prices ("25-50% off"), teased `teaserSeconds` ahead on the PA.
//   - Doorbusters discount ONE specific unowned item you can get to in time steeply ("65-75% off") for a short burst.
//     BUYING it sells it out (the sale ends, 'sold') and brings a small rush of extra zombies from open-zone spawn
//     markers near it, through the zombie manager. A Doorbuster you let pass costs you nothing.
// Timing is PLAY time (only ticked while running, not paused or dead). Prices go through pricing (`setDiscount` /
// `setItemDiscount`), so HUD tickets, prompts, coupons, and purchases all agree and restore cleanly on end/reset.
//
// EVENTS (game/events.ts):
//   'flashSaleSoon'  { kind, id, label, categories, target, seconds, pa }
//   'flashSaleStart' { kind, id, label, categories, target, discount, seconds, pa }
//   'flashSaleEnd'   { kind, id, label, reason: 'expired' | 'sold' | 'reset' | 'cancelled', pa }
// =============================================================================

import type * as THREE from 'three';
import { economy } from '../config/economy.ts';
import type { FlashSalesConfig, FlashSaleGroupConfig, FlashSaleTextPaConfig, FlashSaleDiscountRange } from '../config/economy.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { upgrades } from '../config/upgrades.ts';
import { wardrobeItems } from '../config/wardrobe.ts';
import { kiosk as kioskConfig } from '../config/kiosk.ts';
import { featuresOf } from './features/index.ts';
import { ownsAttachment } from './features/attachmentCounter.ts';
import { attachmentFits } from '../weapons/upgrades.ts';
import { zoneForRoom } from '../maps/areaBarriers.js';
import { pickPaLine, paRandom } from './announcer.ts';
import type { EventBus, FlashSaleKind, FlashSaleEndReason, PaAnnouncement, PurchaseEvent } from './events.ts';
import type { Pricing } from './pricing.ts';
import type { WardrobeController } from './wardrobe.ts';
import type { PlayerGun } from '../weapons/playerGun.ts';
import type { WarrantyController } from './warranty.ts';
import type { EquipmentController } from './equipment.ts';
import type { PlayerHealth } from '../player/health.ts';
import type { ZombieSpawnPoint } from '../zombies/zombieManager.ts';

/** A plain world position (metres). */
export interface FlashSalePoint {
  x: number;
  y: number;
  z: number;
}

/** The zone shape sale eligibility and markers read. */
export interface FlashSaleZone {
  label: string;
  open: boolean;
}

/** The door shape sale eligibility and markers read. */
export interface FlashSaleMapDoor {
  id: string;
  label?: string;
  position: THREE.Vector3;
  isOpen: boolean;
  connectsZones?: readonly string[];
  barrier?: { collider?: THREE.Box3 | null } | null;
}

/** The room-culling box shape a door's tag probe reads. */
export interface FlashSaleCullArea {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

/** The area unlocks the sale map reads. */
export interface FlashSaleMapAreaUnlocks {
  readonly sealed?: boolean;
  destination(door: FlashSaleMapDoor): string | null;
}

/** The map feature entry shape sales read. */
export interface FlashSaleFeature {
  kind: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  weapon?: string;
  attachment?: string;
  item?: string;
  sites?: readonly { zone: string }[];
  [key: string]: unknown;
}

/** A zombie spawn marker sales read. */
export interface FlashSaleSpawnPoint {
  name?: string;
  zone: string;
  position: THREE.Vector3;
}

/** The map fields Flash Sales read. */
export interface FlashSaleMap {
  zones?: Record<string, FlashSaleZone | undefined>;
  doors?: readonly FlashSaleMapDoor[];
  areaUnlocks?: FlashSaleMapAreaUnlocks | null;
  cullAreas?: readonly FlashSaleCullArea[];
  areaAt?: (point: THREE.Vector3) => string | null;
  spawnPoints?: readonly FlashSaleSpawnPoint[];
  features?: readonly FlashSaleFeature[];
}

/** The feature registry shape sales read. */
export interface FlashSaleFeatures {
  instanceOf?(kind: 'kiosk'): FlashSaleKiosk | null | undefined;
  instanceOf?(kind: 'clawMachine'): FlashSaleClawMachine | null | undefined;
  instanceOf?(kind: string): unknown;
}

/** The gun fields sales read. */
export interface FlashSaleGun {
  readonly def?: { readonly id: string; readonly base?: WeaponDefinition } | null;
  readonly inactiveSlot?: { readonly def: { readonly base: WeaponDefinition } } | null;
  readonly slots?: readonly string[];
  readonly away?: { readonly def: { readonly id: string } } | null;
  owns(id: string): boolean;
}

/** The warranty fields sales read. */
export interface FlashSaleWarranty {
  offer(gunId: string): unknown;
}

/** The wardrobe fields sales read. */
export interface FlashSaleWardrobe {
  owns(id: string): boolean;
}

/** The equipment fields sales read. */
export interface FlashSaleEquipment {
  readonly pockets?: Record<string, { id: string | null; count: number } | undefined>;
}

/** The health fields sales read. */
export interface FlashSaleHealth {
  readonly armour: readonly number[];
  readonly maxArmourLayers: number;
}

/** A kiosk cart slot as sales read it. */
export interface FlashSaleKioskSite {
  id?: string;
  zone: string;
  where: string;
  cart?: {
    position: THREE.Vector3;
    normal?: THREE.Vector3 | null;
    slots?: readonly { position: THREE.Vector3 }[];
  } | null;
}

/** The kiosk status sales read. */
export interface FlashSaleKioskStatus {
  open: boolean;
  hiding?: boolean;
  pick?: string | null;
  stock: readonly string[];
}

/** The Kiosk Kevin instance sales read. */
export interface FlashSaleKiosk {
  readonly status: FlashSaleKioskStatus;
  readonly site?: FlashSaleKioskSite | null;
}

/** The claw machine site sales read. */
export interface FlashSaleClawSite {
  zone: string;
  cabinet: { position: THREE.Vector3; normal?: THREE.Vector3 | null };
}

/** The GRAB-A-GUN instance sales read. */
export interface FlashSaleClawMachine {
  readonly status?: { open?: boolean } | null;
  readonly site?: FlashSaleClawSite | null;
}

/** One buy position of a Doorbuster item. */
export interface FlashSaleTargetPosition {
  position: FlashSalePoint;
  normal: FlashSalePoint | null;
}

/** A Doorbuster item as plain data (what a sale keeps). */
export interface FlashSaleTargetPlain {
  category: string;
  id: string;
  itemLabel: string;
  itemPhrase: string;
  zone: string;
  area: string;
  zoneLabel: string;
  position: FlashSalePoint | null;
  [key: string]: unknown;
}

/** A Doorbuster candidate: one unowned / reachable item with its buy spots. */
export interface FlashSaleTarget extends FlashSaleTargetPlain {
  position: FlashSalePoint;
  positions: FlashSaleTargetPosition[];
}

/** Options for saleEligibility. */
export interface FlashSaleEligibilityOptions {
  map: FlashSaleMap;
  gun: FlashSaleGun;
  warranty: FlashSaleWarranty;
  wardrobe: FlashSaleWardrobe;
  kiosk?: FlashSaleKiosk | null;
  features?: FlashSaleFeatures | null;
}

/** Options for doorbusterCandidates. */
export interface FlashSaleDoorbusterOptions {
  map: FlashSaleMap;
  gun: FlashSaleGun;
  wardrobe?: FlashSaleWardrobe | null;
  kiosk?: FlashSaleKiosk | null;
  equipment?: FlashSaleEquipment | null;
  health?: FlashSaleHealth | null;
}

/** The buy spots collectSaleSpots reads. */
export interface FlashSaleCollectOptions {
  map: FlashSaleMap;
  features?: FlashSaleFeatures | null;
  gun: FlashSaleGun;
  warranty?: FlashSaleWarranty | null;
  wardrobe?: FlashSaleWardrobe | null;
  equipment?: FlashSaleEquipment | null;
  health?: FlashSaleHealth | null;
}

/** What collectSaleSpots needs to know about a sale or teaser. */
export interface FlashSaleSelection {
  kind?: FlashSaleKind;
  soon?: boolean;
  categories?: readonly string[];
  target?: { category: string; id: string } | null;
}

/** One point a sale marks (a minimap dot or a 3D tag). */
export interface SaleSpot {
  x: number;
  y: number;
  z: number;
  normal: FlashSalePoint | null;
  category: string;
  id: string;
  zone: string;
  doorbuster: boolean;
  soon: boolean;
}

/** The fields of the common active / pending sale state. */
export interface FlashSaleState {
  kind: FlashSaleKind;
  id: string;
  label: string;
  categories: string[];
  target: FlashSaleTargetPlain | null;
  remaining: number;
  duration: number;
}

/** A category sale / teaser waiting to go live. */
export interface FlashSaleCategoryState extends FlashSaleState {
  kind: 'category';
  group: FlashSaleGroupConfig;
}

/** A Doorbuster waiting to go live. */
export interface FlashSaleDoorbusterState extends FlashSaleState {
  kind: 'doorbuster';
  target: FlashSaleTargetPlain;
}

/** A pending teaser (category or Doorbuster). */
export type FlashSalePendingState = FlashSaleCategoryState | FlashSaleDoorbusterState;

/** A live category Flash Sale. */
export interface FlashSaleActiveCategoryState extends FlashSaleCategoryState {
  discount: number;
  previous: number[];
}

/** A live Doorbuster. */
export interface FlashSaleActiveDoorbusterState extends FlashSaleDoorbusterState {
  discount: number;
  previous: number;
}

/** A live sale (category or Doorbuster). */
export type FlashSaleActiveState = FlashSaleActiveCategoryState | FlashSaleActiveDoorbusterState;

/** Save & Quit's saved pending teaser. */
export interface FlashSaleSnapshotPending {
  kind: FlashSaleKind;
  id: string;
  label: string;
  categories: string[];
  target: FlashSaleTargetPlain | null;
  remaining: number;
  duration: number;
}

/** Save & Quit's saved active sale. */
export interface FlashSaleSnapshotActive extends FlashSaleSnapshotPending {
  discount: number;
  previous: number | number[];
}

/** Plain-data Flash Sales state saved by Save & Quit. */
export interface FlashSaleSnapshot {
  untilNext: number;
  pending: FlashSaleSnapshotPending | null;
  active: FlashSaleSnapshotActive | null;
}

/** How a sale is picked: a category, a Doorbuster, or either. */
export type FlashSaleMode = 'category' | 'doorbuster' | 'any';

/** Reachability test target (a candidate or its saved plain target). */
export interface FlashSaleReachable {
  position: FlashSalePoint | null;
  positions?: readonly FlashSaleTargetPosition[];
}

/** Options supplied to createFlashSales. */
export interface FlashSalesOptions {
  events: EventBus;
  pricing: Pricing;
  random?: () => number;
  lineRandom?: () => number;
  config?: FlashSalesConfig;
  eligible?: (group: FlashSaleGroupConfig) => boolean;
  doorbusters?: () => FlashSaleTarget[];
  reachable?: (target: FlashSaleTarget) => boolean;
  getRound?: () => number;
  onRushSpawn?: ((points: readonly FlashSaleSpawnPoint[] | null, target: FlashSaleTargetPlain) => unknown) | null;
  canSpawnRush?: () => boolean;
  nearSpawnPoints?: ((target: FlashSaleTargetPlain) => readonly FlashSaleSpawnPoint[] | null) | null;
}

/** The Flash Sales controller returned by createFlashSales (g.flashSales). */
export interface FlashSaleController {
  readonly active: FlashSaleActiveState | null;
  readonly pending: FlashSalePendingState | null;
  readonly timeUntilNext: number;
  update(dt: number): void;
  startNow(mode?: FlashSaleMode): boolean;
  teaseNow(mode?: FlashSaleMode): boolean;
  clearRush(): void;
  serialize(): FlashSaleSnapshot;
  restore(data: FlashSaleSnapshot): void;
  reset(): void;
}

const NO_THE_ZONES = new Set(['megaMart', 'cinema', 'departmentStore', 'parkingLot']);
const HAZARD_PRICING_ID: Record<string, string> = {
  fountainHazard: 'fountain',
  fryerHazard: 'fryer',
  sprinklerHazard: 'sprinklers',
  paLureHazard: 'paLure',
  projectorHazard: 'projector',
};
const HAZARD_KINDS = Object.keys(HAZARD_PRICING_ID);
const NUMBER_WORDS = new Map<number, string>([[1, 'one second'], [5, 'five seconds'], [10, 'ten seconds'], [15, 'fifteen seconds'], [20, 'twenty seconds']]);

const leadWords = (seconds: number): string => NUMBER_WORDS.get(Math.round(seconds)) ?? `${Math.ceil(seconds)} seconds`;
const zoneLabelOf = (map: FlashSaleMap, zoneId: string): string => map.zones?.[zoneId]?.label ?? zoneId;
const areaPhrase = (map: FlashSaleMap, zoneId: string): string => {
  const label = zoneLabelOf(map, zoneId);
  return NO_THE_ZONES.has(zoneId) ? label : `the ${label}`;
};
const capitalize = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
const weaponsById: Record<string, WeaponDefinition | undefined> = weapons;
const weaponById = (id: string): WeaponDefinition | undefined => weaponsById[id];
const saleFeatures = (map: FlashSaleMap, kind: string): FlashSaleFeature[] => featuresOf<FlashSaleFeature>(map, kind);
const hasNumberPrice = (record: object, id: string): boolean => typeof (record as Record<string, unknown>)[id] === 'number';
const wallBuyWeaponPrice = (id: string): unknown => economy.wallBuys[id as keyof typeof economy.wallBuys]?.weapon;
// A shutter has no wall normal: its tag would sit inside the shutter. Point it at the bought side instead: probe a little
// way out along the collider's thin axis on both sides, and take the side inside a culling room of an open area (or null).
function doorNormal(map: FlashSaleMap, door: FlashSaleMapDoor): FlashSalePoint | null {
  const box = door.barrier?.collider;
  if (!box || !map.cullAreas) return null;
  const alongX = box.max.x - box.min.x < box.max.z - box.min.z;
  const reach = economy.flashSales.worldTag.doorProbe;
  for (const sign of [1, -1]) {
    const x = door.position.x + (alongX ? sign * reach : 0);
    const z = door.position.z + (alongX ? 0 : sign * reach);
    const inOpenRoom = map.cullAreas.some((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ
      && door.position.y >= (r.minY ?? -Infinity) && door.position.y <= (r.maxY ?? Infinity) && map.zones?.[zoneForRoom(r.id)]?.open);
    if (inOpenRoom) return alongX ? { x: sign, y: 0, z: 0 } : { x: 0, y: 0, z: sign };
  }
  return null;
}
// An attachment is only of use if it fits a gun you carry (the counter refuses one that fits the gun in hand).
const fitsCarriedGun = (gun: FlashSaleGun | null | undefined, id: string): boolean =>
  [gun?.def, gun?.inactiveSlot?.def].some((def) => Boolean(def?.base && attachmentFits(def.base, id)));

/**
 * Is a normal Flash Sale group worth discounting right now?
 */
export function saleEligibility({ map, gun, warranty, wardrobe, kiosk, features = null }: FlashSaleEligibilityOptions): (group: FlashSaleGroupConfig) => boolean {
  // ...and it must mark something you can walk up to and buy right now: the very spots the sale's tags will mark
  // (collectSaleSpots). A sale on nothing is 45 seconds of PA for no one. GRAB-A-GUN is the stated exception
  // (config/economy.ts); Kevin's cart has its own rule below.
  return (group) => worthIt(group) && (group.id === 'claw' || group.id === 'kiosk'
    || collectSaleSpots({ map, features, gun, warranty, wardrobe }, { categories: group.categories }).length > 0);
  function worthIt(group: FlashSaleGroupConfig): boolean {
    if (group.id === 'doors') return map.areaUnlocks
      ? Object.keys(economy.doors).some((id) => !map.zones?.[id]?.open)
      : (map.doors ?? []).some((d) => !d.isOpen);
    if (group.id === 'weapons') return saleFeatures(map, 'wallBuy').some((w) => !gun.owns(w.weapon ?? ''));
    if (group.id === 'tiers') return (gun.slots ?? []).some((id) => warranty.offer(id));
    if (group.id === 'attachments') return saleFeatures(map, 'attachmentCounter').some((s) => !ownsAttachment(gun, s.attachment ?? ''));
    if (group.id === 'apparel') return saleFeatures(map, 'wardrobeRack').some((r) => Boolean(map.zones?.[r.zone]?.open && !wardrobe.owns(r.item ?? '')))
      || (saleFeatures(map, 'wardrobeMachine').some((m) => Boolean(map.zones?.[m.zone]?.open))
        && Object.keys(wardrobeItems).some((id) => !wardrobe.owns(id)));
    if (group.id === 'claw' && map.areaUnlocks?.sealed) {
      return saleFeatures(map, 'clawMachine').some((c) => (c.sites ?? [c]).some((s) => s.zone ? Boolean(map.zones?.[s.zone]?.open) : false));
    }
    if (group.id === 'kiosk') {
      const status = kiosk?.status;
      return Boolean(status?.open && !status.hiding);
    }
    return true;
  }
}

function isKioskProductFull(id: string, kiosk: FlashSaleKiosk | null | undefined, equipment: FlashSaleEquipment | null | undefined, health: FlashSaleHealth | null | undefined): boolean {
  const product = kioskConfig.products[id];
  if (!product) return Boolean(health && health.armour.length >= health.maxArmourLayers);
  if (!equipment) return false;
  const pocket = equipment.pockets?.[product.pocket];
  const target = (product.charges ?? 1) + Number(kiosk?.status?.pick === id);
  return pocket !== undefined && pocket.id === id && pocket.count >= target;
}

/**
 * Enumerate specific unowned / reachable items eligible for a Doorbuster right now.
 * Each candidate: { category, id, itemLabel, itemPhrase, zone, area, zoneLabel, position, positions }.
 */
export function doorbusterCandidates({ map, gun, wardrobe, kiosk, equipment = null, health = null }: FlashSaleDoorbusterOptions): FlashSaleTarget[] {
  const out: FlashSaleTarget[] = [];
  const zones = map.zones ?? {};

  // 1. Unowned wall guns in open areas.
  const weaponsById = new Map<string, FlashSaleTarget>();
  for (const w of saleFeatures(map, 'wallBuy')) {
    if (!zones[w.zone]?.open) continue;
    const weaponId = w.weapon;
    if (!weaponId) continue;
    const def = weaponById(weaponId);
    if (!def || def.clawOnly || typeof wallBuyWeaponPrice(weaponId) !== 'number') continue;
    if (gun.owns(weaponId) || gun.away?.def.id === weaponId) continue;
    let entry = weaponsById.get(weaponId);
    if (!entry) {
      const defName = def.name ?? weaponId;
      const created: FlashSaleTarget = {
        category: 'weapon', id: weaponId, itemLabel: defName, itemPhrase: `the ${defName}`,
        zone: w.zone, zoneLabel: zoneLabelOf(map, w.zone), area: areaPhrase(map, w.zone),
        position: w.position, positions: [],
      };
      entry = created;
      weaponsById.set(weaponId, created);
      out.push(created);
    }
    entry.positions.push({ position: w.position, normal: w.normal ?? null });
  }

  // 2. Closed doors / area unlocks adjacent to an owned area.
  const areaUnlocks = map.areaUnlocks;
  if (areaUnlocks) {
    const byDest = new Map<string, FlashSaleMapDoor[]>();
    for (const d of map.doors ?? []) {
      const dest = areaUnlocks.destination(d);
      if (!dest || !hasNumberPrice(economy.doors, dest)) continue;
      let group = byDest.get(dest);
      if (!group) byDest.set(dest, group = []);
      group.push(d);
    }
    for (const [dest, doors] of byDest) {
      const primary = doors[0];
      const openZone = primary.connectsZones?.find((z) => zones[z]?.open) ?? map.areaAt?.(primary.position) ?? 'startRoom';
      const destLabel = zoneLabelOf(map, dest);
      const isEscalator = doors.every((d) => d.id === 'escalatorRepair');
      const itemLabel = isEscalator ? 'Promenade Escalator' : `${destLabel} shutter`;
      out.push({
        category: 'door', id: dest, itemLabel, itemPhrase: `the ${itemLabel}`,
        zone: openZone, zoneLabel: zoneLabelOf(map, openZone), area: areaPhrase(map, openZone),
        position: primary.position, positions: doors.map((d) => ({ position: d.position, normal: doorNormal(map, d) })),
      });
    }
  } else {
    for (const d of map.doors ?? []) {
      if (d.isOpen || typeof d.id !== 'string' || !hasNumberPrice(economy.doors, d.id)) continue;
      const openZone = d.connectsZones?.find((z) => zones[z]?.open) ?? 'startRoom';
      const label = d.label ?? d.id;
      out.push({
        category: 'door', id: d.id, itemLabel: label, itemPhrase: `the ${label}`,
        zone: openZone, zoneLabel: zoneLabelOf(map, openZone), area: areaPhrase(map, openZone),
        position: d.position, positions: [{ position: d.position, normal: doorNormal(map, d) }],
      });
    }
  }

  // 3. Unowned attachments in open stores.
  for (const s of saleFeatures(map, 'attachmentCounter')) {
    if (!zones[s.zone]?.open) continue;
    const attachmentId = s.attachment;
    if (!attachmentId) continue;
    const def = upgrades.attachments[attachmentId];
    if (!def || !hasNumberPrice(economy.upgrades.attachments, attachmentId)) continue;
    if (ownsAttachment(gun, attachmentId) || !fitsCarriedGun(gun, attachmentId)) continue;
    out.push({
      category: 'attachment', id: attachmentId, itemLabel: def.name, itemPhrase: `the ${def.name}`,
      zone: s.zone, zoneLabel: zoneLabelOf(map, s.zone), area: areaPhrase(map, s.zone),
      position: s.position, positions: [{ position: s.position, normal: s.normal ?? null }],
    });
  }

  // 4. Unowned apparel in open areas.
  if (wardrobe) {
    for (const r of saleFeatures(map, 'wardrobeRack')) {
      if (!zones[r.zone]?.open) continue;
      const itemId = r.item;
      if (!itemId) continue;
      const def = wardrobeItems[itemId];
      if (!def || !hasNumberPrice(economy.wardrobe, itemId)) continue;
      if (wardrobe.owns(itemId)) continue;
      out.push({
        category: 'wardrobe', id: itemId, itemLabel: def.name, itemPhrase: `the ${def.name}`,
        zone: r.zone, zoneLabel: zoneLabelOf(map, r.zone), area: areaPhrase(map, r.zone),
        position: r.position, positions: [{ position: r.position, normal: r.normal ?? null }],
      });
    }
  }

  // 5. Kiosk Kevin's stocked items while his cart is open and not hiding.
  const kStatus = kiosk?.status;
  const kioskSite = kiosk?.site;
  if (kStatus?.open && !kStatus.hiding && kioskSite && zones[kioskSite.zone]?.open) {
    kStatus.stock.forEach((productId, slotIndex) => {
      if (!hasNumberPrice(economy.kiosk, productId)) return;
      if (isKioskProductFull(productId, kiosk, equipment, health)) return;
      const name = kioskConfig.products[productId]?.name ?? kioskConfig.bubbleWrap.name;
      const slotPos = kioskSite.cart?.slots?.[slotIndex]?.position ?? kioskSite.cart?.position;
      if (!slotPos) return;
      out.push({
        category: 'kiosk', id: productId, itemLabel: name, itemPhrase: `Kevin's ${name}`,
        zone: kioskSite.zone, zoneLabel: zoneLabelOf(map, kioskSite.zone), area: kioskSite.where,
        position: slotPos, positions: [{ position: slotPos, normal: kioskSite.cart?.normal ?? null }],
      });
    });
  }

  return out;
}

/**
 * Nearest open-zone spawn markers to a world position (`targetPos`), preferring the same floor level.
 */
// At most `limit` of them, and only those within `maxDistance` metres (another floor counts 4x), so early in a run, when
// only a few markers are open, the rush does not come from across the mall; the single nearest is kept if none is that close.
export function nearOpenSpawnPoints(map: FlashSaleMap | null | undefined, targetPos: FlashSalePoint | null | undefined, limit = economy.flashSales.doorbuster.rush.nearestMarkers,
  maxDistance = economy.flashSales.doorbuster.rush.maxMarkerDistance): FlashSaleSpawnPoint[] {
  if (!map?.spawnPoints?.length || !targetPos) return [];
  const zones = map.zones ?? {};
  const away = (p: FlashSaleSpawnPoint): number => Math.hypot(p.position.x - targetPos.x, p.position.z - targetPos.z, (p.position.y - targetPos.y) * 4);
  const sorted = map.spawnPoints.filter((p) => zones[p.zone]?.open).sort((a, b) => away(a) - away(b));
  if (!sorted.length) return [];
  const close = sorted.filter((p) => away(p) <= maxDistance).slice(0, Math.max(1, limit));
  return close.length ? close : sorted.slice(0, 1);
}

/**
 * All currently usable buy spots that match an active sale OR pending teaser. DOM-free so both minimap and 3D tags
 * mark the exact same items and drop items immediately once bought or shut.
 */
export function collectSaleSpots({ map, features, gun, warranty, wardrobe, equipment = null, health = null }: FlashSaleCollectOptions, sale: FlashSaleSelection | null | undefined): SaleSpot[] {
  if (!map || !sale) return [];
  const zones = map.zones ?? {};
  const soon = !!sale.soon;
  const spots: SaleSpot[] = [];
  const push = (pos: FlashSalePoint | null | undefined, normal: FlashSalePoint | null | undefined, category: string, id: string, zone: string, doorbuster = false): void => {
    if (!pos) return;
    spots.push({ x: pos.x, y: pos.y, z: pos.z, normal: normal ?? null, category, id, zone, doorbuster, soon });
  };

  if (sale.kind === 'doorbuster' && sale.target) {
    const kiosk = features?.instanceOf?.('kiosk');
    const candidates = doorbusterCandidates({ map, gun, wardrobe, kiosk, equipment, health });
    const match = candidates.find((c) => c.category === sale.target?.category && c.id === sale.target?.id);
    if (!match) return [];
    for (const p of match.positions) push(p.position, p.normal, match.category, match.id, match.zone, true);
    return spots;
  }

  const cats = new Set(sale.categories ?? []);
  if (!cats.size) return [];

  if (cats.has('door')) {
    for (const d of map.doors ?? []) {
      const dest = map.areaUnlocks ? map.areaUnlocks.destination(d) : (d.isOpen ? null : d.id);
      if (!dest) continue;
      const openZone = d.connectsZones?.find((z) => zones[z]?.open) ?? map.areaAt?.(d.position) ?? 'startRoom';
      push(d.position, doorNormal(map, d), 'door', dest, openZone);
    }
  }
  if (cats.has('weapon') || cats.has('ammo')) {
    for (const f of saleFeatures(map, 'wallBuy')) {
      const weaponId = f.weapon;
      if (!zones[f.zone]?.open || !weaponId || !weaponById(weaponId) || weaponById(weaponId)?.clawOnly) continue;
      const owned = gun?.owns?.(weaponId) || gun?.away?.def.id === weaponId;
      if (cats.has('weapon') && !owned) push(f.position, f.normal, 'weapon', weaponId, f.zone);
      if (cats.has('ammo') && gun?.owns?.(weaponId)) push(f.position, f.normal, 'ammo', weaponId, f.zone);
    }
  }
  if (cats.has('ammoCache')) {
    for (const f of saleFeatures(map, 'ammoCache')) {
      if (zones[f.zone]?.open) push(f.position, f.normal, 'ammoCache', 'ammoCache', f.zone);
    }
  }
  if (cats.has('tier') && warranty && (gun.slots ?? []).some((id) => warranty.offer(id))) {
    for (const f of saleFeatures(map, 'upgradeDesk')) {
      if (zones[f.zone]?.open) push(f.position, f.normal, 'tier', 'tier', f.zone);
    }
  }
  if (cats.has('attachment')) {
    for (const f of saleFeatures(map, 'attachmentCounter')) {
      if (zones[f.zone]?.open && !ownsAttachment(gun, f.attachment ?? '') && fitsCarriedGun(gun, f.attachment ?? '')) push(f.position, f.normal, 'attachment', f.attachment ?? '', f.zone);
    }
  }
  if (cats.has('wardrobe') && wardrobe) {
    for (const f of saleFeatures(map, 'wardrobeRack')) {
      if (zones[f.zone]?.open && !wardrobe.owns(f.item ?? '')) push(f.position, f.normal, 'wardrobe', f.item ?? '', f.zone);
    }
  }
  // The arenas' WEAR-O-MATIC (its feature is in map.features only while its arena is on): worth a sale while anything is unbought.
  if (cats.has('wearOMatic') && wardrobe && Object.keys(wardrobeItems).some((id) => !wardrobe.owns(id))) {
    for (const f of saleFeatures(map, 'wardrobeMachine')) {
      if (zones[f.zone]?.open) push(f.position, f.normal, 'wearOMatic', 'wearOMatic', f.zone);
    }
  }
  if (cats.has('claw')) {
    const claw = features?.instanceOf?.('clawMachine');
    if (claw?.status?.open && claw.site && zones[claw.site.zone]?.open) {
      push(claw.site.cabinet.position, claw.site.cabinet.normal ?? null, 'claw', 'grab', claw.site.zone);
    }
  }
  if (cats.has('kiosk')) {
    const kiosk = features?.instanceOf?.('kiosk');
    if (kiosk?.status?.open && !kiosk.status.hiding && kiosk.site && zones[kiosk.site.zone]?.open && kiosk.site.cart) {
      push(kiosk.site.cart.position, kiosk.site.cart.normal ?? null, 'kiosk', 'kiosk', kiosk.site.zone);
    }
  }
  if (cats.has('hazard')) {
    for (const kind of HAZARD_KINDS) {
      for (const f of saleFeatures(map, kind)) {
        if (zones[f.zone]?.open) push(f.position, f.normal, 'hazard', HAZARD_PRICING_ID[kind], f.zone);
      }
    }
  }
  return spots;
}

/**
 * Can you get to a Doorbuster item in time? True when any of its buy spots is within `maxRoute` of you by route.
 * `routeCost(position)` = the zombie nav field's route cost from that spot to the player (createGame: zombies.nav
 * distanceToTarget, metres plus a little extra near walls, so this errs on the near side; Infinity = no way there).
 */
export function reachableInTime(target: FlashSaleReachable, routeCost: (point: FlashSalePoint) => number, maxRoute: number): boolean {
  const spots = target.positions?.length ? target.positions.map((p) => p.position) : [target.position];
  return spots.some((p) => {
    if (!p) return false;
    return routeCost(p) <= maxRoute;
  });
}

// What a sale keeps of a Doorbuster target (plain data, so it saves): no live map objects.
const plainTarget = (t: FlashSaleTarget): FlashSaleTargetPlain => ({
  category: t.category, id: t.id, itemLabel: t.itemLabel, itemPhrase: t.itemPhrase, zone: t.zone, area: t.area,
  zoneLabel: t.zoneLabel, position: t.position ? { x: t.position.x, y: t.position.y, z: t.position.z } : null,
});

// Is this 'purchase' ({ kind, id, areaId }) the Doorbuster's item? A door is bought by its destination (areaId).
const boughtTarget = (target: FlashSaleTargetPlain, purchase: PurchaseEvent): boolean => purchase.kind === target.category
  && (purchase.id === target.id || (target.category === 'door' && purchase.areaId === target.id));

type Offer =
  | { kind: 'category'; group: FlashSaleGroupConfig }
  | { kind: 'doorbuster'; target: FlashSaleTarget };

export function createFlashSales({
  events,
  pricing,
  random = Math.random,
  lineRandom = paRandom, // which teaser line the PA reads: cosmetic, so it never takes a draw from `random` (the sales themselves)
  config = economy.flashSales,
  eligible = () => true,
  doorbusters = () => [],
  reachable = () => true, // (target) => can the player get there in time (createGame: reachableInTime)
  getRound = () => 1,
  onRushSpawn = null,
  canSpawnRush = () => true,
  nearSpawnPoints = null,
}: FlashSalesOptions): FlashSaleController {
  let active: FlashSaleActiveState | null = null;
  let pending: FlashSalePendingState | null = null;
  let untilNext = config.firstDelaySeconds;
  // The shoppers who saw you buy the Doorbuster: { remaining, timer, points, target }. It outlives the sale (buying the
  // item ends it) and goes on until every one has spawned; a discarded round, Play again or a load drops it.
  let rush: { remaining: number; timer: number; points: readonly FlashSaleSpawnPoint[] | null; target: FlashSaleTargetPlain } | null = null;

  // Buying the Doorbuster's item sells it out: the rush starts and the sale ends ('sold'), its price back to normal.
  events.on('purchase', (purchase) => {
    if (active?.kind !== 'doorbuster' || !boughtTarget(active.target, purchase)) return;
    startRush(active.target);
    end('sold');
  });
  const between = (min: number, max: number): number => min + (max - min) * random();

  function pickDiscount(range: FlashSaleDiscountRange = config.discounts): number {
    const { min, max, step } = range;
    const steps = Math.round((max - min) / step);
    return Math.round((min + step * Math.min(steps, Math.floor(random() * (steps + 1)))) * 1000) / 1000;
  }

  function doorbusterAllowed(ignoreRound = false): boolean {
    const db = config.doorbuster;
    if (!db?.enabled || !(db.weight > 0)) return false;
    return ignoreRound || getRound() >= (db.fromRound ?? 1);
  }

  function pickDoorbusterTarget(): FlashSaleTarget | null {
    const pool = doorbusters().filter(reachable);
    if (!pool.length) return null;
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
  }

  function eligibleGroups(): FlashSaleGroupConfig[] {
    return (config.groups ?? []).filter((g) => g.weight > 0 && eligible(g));
  }

  function pickOffer({ mode = 'any', ignoreRound = false }: { mode?: FlashSaleMode; ignoreRound?: boolean } = {}): Offer | null {
    if (mode === 'category') {
      const options = eligibleGroups();
      const total = options.reduce((sum, g) => sum + g.weight, 0);
      if (!total) return null;
      let roll = random() * total;
      for (const g of options) {
        roll -= g.weight;
        if (roll < 0) return { kind: 'category', group: g };
      }
      return { kind: 'category', group: options[options.length - 1] };
    }
    if (mode === 'doorbuster') {
      if (!doorbusterAllowed(ignoreRound)) return null;
      const target = pickDoorbusterTarget();
      return target ? { kind: 'doorbuster', target } : null;
    }

    const groups = eligibleGroups();
    const dbTargets = doorbusterAllowed(ignoreRound) ? doorbusters().filter(reachable) : [];
    const dbWeight = dbTargets.length ? config.doorbuster.weight : 0;
    const total = groups.reduce((sum, g) => sum + g.weight, 0) + dbWeight;
    if (!total) return null;

    let roll = random() * total;
    for (const g of groups) {
      roll -= g.weight;
      if (roll < 0) return { kind: 'category', group: g };
    }
    if (dbWeight > 0) {
      const target = dbTargets[Math.min(dbTargets.length - 1, Math.floor(random() * dbTargets.length))];
      return { kind: 'doorbuster', target };
    }
    return groups.length ? { kind: 'category', group: groups[groups.length - 1] } : null;
  }

  const sayCategory = (template: FlashSaleTextPaConfig, discount: number): PaAnnouncement => ({
    kicker: template.kicker,
    text: template.text.replace('{pct}', String(Math.round(discount * 100))),
  });

  const sayDoorbuster = (template: FlashSaleTextPaConfig, target: FlashSaleTargetPlain, discount = 0, lead = ''): PaAnnouncement => ({
    kicker: template.kicker,
    text: template.text
      .replace('{Item}', capitalize(target.itemPhrase ?? `the ${target.itemLabel}`))
      .replace('{item}', target.itemPhrase ?? `the ${target.itemLabel}`)
      .replace('{area}', target.area)
      .replace('{pct}', String(Math.round(discount * 100)))
      .replace('{lead}', lead),
  });

  const sayTeaser = (offer: Offer, leadSec: number): PaAnnouncement => {
    const lead = leadWords(leadSec);
    if (offer.kind === 'doorbuster') return sayDoorbuster(config.doorbuster.teaser, offer.target, 0, lead);
    const t: { kicker: string; lines?: readonly string[]; text?: string } = config.teaser ?? economy.flashSales.teaser; // (a test's small config may leave the words out)
    const template = t.lines?.length ? pickPaLine([...t.lines], lineRandom) : t.text ?? '';
    return { kicker: t.kicker, text: template.replace('{lead}', lead).replace('{label}', offer.group.label) };
  };

  function beginTeaser(offer: Offer): boolean {
    const lead = config.teaserSeconds ?? 0;
    if (lead <= 0) return goLive(offer);
    if (offer.kind === 'doorbuster') {
      const { target } = offer;
      pending = {
        kind: 'doorbuster',
        id: 'doorbuster',
        label: `${target.itemLabel} (${target.zoneLabel})`,
        categories: [target.category],
        target: plainTarget(target),
        remaining: lead,
        duration: lead,
      };
    } else {
      const { group } = offer;
      pending = {
        kind: 'category',
        id: group.id,
        label: group.label,
        categories: group.categories,
        target: null,
        remaining: lead,
        duration: lead,
        group,
      };
    }
    events.emit('flashSaleSoon', {
      kind: pending.kind, id: pending.id, label: pending.label, categories: pending.categories,
      target: pending.target, seconds: lead, pa: sayTeaser(offer, lead),
    });
    return true;
  }

  function startRush(target: FlashSaleTargetPlain): void {
    const db = config.doorbuster;
    if (!db?.rush || !onRushSpawn) return;
    const round = Math.max(1, getRound());
    const fromRound = db.fromRound ?? 1;
    const count = Math.min(db.rush.maxCount, db.rush.baseCount + Math.floor(Math.max(0, round - fromRound) * db.rush.perRound));
    if (count <= 0) return;
    const points = nearSpawnPoints ? nearSpawnPoints(target) : null;
    rush = { remaining: count, timer: 0, points, target };
    stepRush(0);
  }

  function stepRush(dt: number): void {
    if (!rush || rush.remaining <= 0) return;
    rush.timer -= dt;
    if (rush.timer > 0) return;
    const db = config.doorbuster.rush;
    if (canSpawnRush() && onRushSpawn) {
      const spawned = onRushSpawn(rush.points, rush.target);
      if (spawned) {
        rush.remaining -= 1;
        rush.timer = db.spawnIntervalSeconds;
        if (rush.remaining <= 0) rush = null;
        return;
      }
    }
    rush.timer = db.retrySeconds;
  }

  function goLive(offer: Offer): boolean {
    if (offer.kind === 'doorbuster') {
      const db = config.doorbuster;
      const discount = pickDiscount(db.discounts);
      const { target } = offer;
      const previous = pricing.itemDiscountOf ? pricing.itemDiscountOf(target.category, target.id) : 0;
      const serializedTarget = plainTarget(target);
      active = {
        kind: 'doorbuster',
        id: 'doorbuster',
        label: `${target.itemLabel} (${target.zoneLabel})`,
        categories: [target.category],
        target: serializedTarget,
        discount,
        duration: db.durationSeconds,
        remaining: db.durationSeconds,
        previous,
      };
      pricing.setItemDiscount(target.category, target.id, discount);
      events.emit('flashSaleStart', {
        kind: 'doorbuster', id: active.id, label: active.label, categories: active.categories,
        target: active.target, discount, seconds: db.durationSeconds, pa: sayDoorbuster(db.start, serializedTarget, discount),
      });
      return true; // (no rush yet: the shoppers come when you buy it, see the 'purchase' listener above)
    }

    const { group } = offer;
    const discount = pickDiscount(config.discounts);
    active = {
      kind: 'category',
      id: group.id,
      label: group.label,
      categories: group.categories,
      target: null,
      discount,
      duration: config.durationSeconds,
      remaining: config.durationSeconds,
      previous: group.categories.map((c) => pricing.discountOf(c)),
      group,
    };
    group.categories.forEach((c) => pricing.setDiscount(c, discount));
    events.emit('flashSaleStart', {
      kind: 'category', id: group.id, label: group.label, categories: group.categories,
      target: null, discount, seconds: config.durationSeconds, pa: sayCategory(group.start, discount),
    });
    return true;
  }

  function confirmAndGoLive(wasPending: FlashSalePendingState): boolean {
    if (wasPending.kind === 'doorbuster') {
      const exact = doorbusterAllowed(true) && doorbusters().find(
        (c) => c.category === wasPending.target.category && c.id === wasPending.target.id,
      );
      if (exact) return goLive({ kind: 'doorbuster', target: exact });
    } else if (wasPending.group && eligible(wasPending.group)) {
      return goLive({ kind: 'category', group: wasPending.group });
    }
    const fallback = pickOffer({ mode: 'any' });
    if (fallback) return goLive(fallback);
    untilNext = config.retrySeconds;
    events.emit('flashSaleEnd', {
      kind: wasPending.kind, id: wasPending.id, label: wasPending.label, reason: 'cancelled', pa: null,
    });
    return false;
  }

  function end(reason: FlashSaleEndReason): void {
    const sale = active;
    if (!sale) return;
    if (sale.kind === 'doorbuster') {
      pricing.setItemDiscount(sale.target.category, sale.target.id, sale.previous ?? 0);
    } else {
      sale.categories.forEach((c, i) => pricing.setDiscount(c, sale.previous[i]));
    }
    active = null; // (a rush already under way carries on: it belongs to the shoppers, not the sale)
    untilNext = between(config.gapSeconds.min, config.gapSeconds.max);
    const pa = sale.kind === 'doorbuster'
      ? sayDoorbuster(reason === 'sold' ? config.doorbuster.sold : config.doorbuster.end, sale.target, sale.discount)
      : sayCategory(sale.group.end, sale.discount);
    events.emit('flashSaleEnd', { kind: sale.kind, id: sale.id, label: sale.label, reason, pa });
  }

  return {
    get active() {
      return active;
    },
    get pending() {
      return pending;
    },
    get timeUntilNext() {
      if (active) return 0;
      if (pending) return Math.max(0, pending.remaining);
      return Math.max(0, untilNext);
    },

    update(dt) {
      if (!config.enabled) return;
      stepRush(dt);
      if (active) {
        active.remaining -= dt;
        if (active.remaining <= 0) end('expired');
        return;
      }
      if (pending) {
        pending.remaining -= dt;
        if (pending.remaining <= 0) {
          const was = pending;
          pending = null;
          confirmAndGoLive(was);
        }
        return;
      }
      untilNext -= dt;
      if (untilNext <= 0) {
        const offer = pickOffer({ mode: 'any' });
        if (!offer) {
          untilNext = config.retrySeconds;
          return;
        }
        beginTeaser(offer);
      }
    },

    /** Debug: start a sale immediately. `mode`: 'category' (default, existing tests/key), 'doorbuster', or 'any'. */
    startNow(mode = 'category') {
      if (active) return false;
      const offer = pickOffer({ mode, ignoreRound: mode === 'doorbuster' });
      if (!offer) return false;
      pending = null;
      return goLive(offer);
    },

    /** Debug: start the PA teaser warning immediately for 'category' (default), 'doorbuster', or 'any'. */
    teaseNow(mode = 'category') {
      if (active || pending) return false;
      const offer = pickOffer({ mode, ignoreRound: mode === 'doorbuster' });
      if (!offer) return false;
      return beginTeaser(offer);
    },

    clearRush() {
      rush = null;
    },

    serialize() {
      return {
        untilNext,
        pending: pending && {
          kind: pending.kind, id: pending.id, label: pending.label, categories: pending.categories,
          target: pending.target, remaining: pending.remaining, duration: pending.duration,
        },
        active: active && {
          kind: active.kind, id: active.id, label: active.label, categories: active.categories,
          target: active.target, discount: active.discount, remaining: active.remaining,
          duration: active.duration, previous: active.previous,
        },
      };
    },

    restore(data) {
      rush = null;
      untilNext = data.untilNext;
      pending = null;
      if (data.pending) {
        if (data.pending.kind === 'doorbuster' && data.pending.target) {
          pending = { ...data.pending, kind: 'doorbuster', target: data.pending.target };
        } else if (data.pending.kind !== 'doorbuster') {
          const group = config.groups.find((g) => g.id === data.pending?.id);
          if (group) pending = { ...data.pending, kind: 'category', label: group.label, categories: group.categories, group };
        }
      }
      active = null;
      if (data.active) {
        if (data.active.kind === 'doorbuster' && data.active.target && typeof data.active.previous === 'number') {
          active = { ...data.active, kind: 'doorbuster', target: data.active.target, previous: data.active.previous };
        } else if (data.active.kind !== 'doorbuster' && Array.isArray(data.active.previous)) {
          const group = config.groups.find((g) => g.id === data.active?.id);
          if (group) {
            active = {
              kind: 'category', id: group.id, label: group.label, categories: group.categories, target: null,
              discount: data.active.discount, duration: data.active.duration ?? config.durationSeconds,
              remaining: data.active.remaining, previous: data.active.previous, group,
            };
          }
        }
      }
    },

    reset() {
      rush = null;
      pending = null;
      if (active) end('reset');
      untilNext = config.firstDelaySeconds;
    },
  };
}
