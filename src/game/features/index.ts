// =============================================================================
// MAP FEATURES: the things in a map the player interacts with, other than doors.
// A map lists them as data in `map.features` ([{ kind, name, zone, position, normal, ...kind's own fields }]);
// this registry turns each into its game objects (displays, buy prompts, anything that ticks).
// A NEW KIND (claw machine, fitting room, vendor kiosk, hazard switch, power switch...) =
//   1. a module here exporting build(feature, ctx) -> optional { update(dt), reset() }
//   2. one line in `builders` below
//   3. entries with that `kind` in the map's features list
// createGame never changes for a new kind.
//
// ctx (from createGame, built after its core event wiring, so a feature's listeners run after payouts/stats):
//   { scene, map, events, pricing, interactions, gun, player, stats, wallet, health, zombies, rounds, state, warranty, wardrobe,
//     colliders, effects, sound, input, shootables, aimAssist, secondChance, equipment, closing, skins, lostFound, returnQuest, surfaces }
//     (surfaces: game/surfaceSlows.ts, where a feature reports a floor slow on the player)
// =============================================================================

import type * as THREE from 'three';
import { buildWallBuy } from './wallBuy.ts';
import { buildAmmoCache } from './ammoCache.ts';
import { buildUpgradeDesk } from './upgradeDesk.ts';
import { buildAttachmentCounter } from './attachmentCounter.ts';
import { buildWorkshop } from './workshop.ts';
import { buildHorror } from './horror.ts';
import { buildWardrobeRack, buildWardrobeMachine } from './wardrobeFixtures.ts';
import { buildClawMachine } from './clawMachine.ts';
import { buildKiosk } from './kiosk.ts';
import { buildNightSafe } from './nightSafe.ts';
import { buildEscapeVan } from './escapeVan.ts';
import { buildReturnsDesk } from './returnsDesk.ts';
import { buildFountainHazard } from './fountainHazard.ts';
import { buildFryerHazard } from './fryerHazard.ts';
import { buildSprinklerHazard } from './sprinklerHazard.ts';
import { buildPaLureHazard } from './paLureHazard.ts';
import { buildProjectorHazard } from './projectorHazard.ts';
import { buildLostProperty } from './lostProperty.ts';
import { buildRefundSign } from './refundSign.ts';
import type { EventBus, GameEventMap } from '../events.ts';
import type { Pricing } from '../pricing.ts';
import type { InteractionsController, InteractionItem } from '../interactions.ts';
import type { PlayerGun, PlayerGunTarget } from '../../weapons/playerGun.ts';
import type { PlayerController } from '../../player/controller.ts';
import type { PlayerStats } from '../../player/stats.ts';
import type { Wallet } from '../wallet.ts';
import type { PlayerHealth } from '../../player/health.ts';
import type { ZombieManager } from '../../zombies/zombieManager.ts';
import type { RoundsController } from '../rounds.ts';
import type { Zombie } from '../../zombies/zombie.ts';
import type { WarrantyController } from '../warranty.ts';
import type { WardrobeController } from '../wardrobe.ts';
import type { ColliderList } from '../../world/collision.ts';
import type { SoundStage } from '../soundStage.ts';
import type { InputController } from '../../core/input.ts';
import type { AimAssistController } from '../../weapons/aimAssist.ts';
import type { SecondChanceController } from '../secondChance.ts';
import type { EquipmentController } from '../equipment.ts';
import type { ClosingTimeController } from '../closingTime.ts';
import type { SkinsController } from '../skins.ts';
import type { LostFoundController } from '../lostFound.ts';
import type { ReturnQuestController } from '../returnQuest.ts';
import type { SurfaceSlows } from '../surfaceSlows.ts';

/** One map feature entry (the common fields every kind shares; a kind's own fields ride along). */
export interface FeatureData {
  kind?: string;
  name?: string;
  zone?: string;
  position?: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  arena?: string;
  weapon?: string;
  attachment?: string;
  item?: string;
  sites?: readonly { zone: string }[];
}

/** What a feature builder may return: any subset of the lifecycle hooks. */
export interface FeatureInstance {
  update?(dt: number): void;
  reset?(): void;
  serialize?(): unknown;
  restore?(data: unknown): void;
}

/** A map's zones as feature builders read them. */
export interface FeatureZone {
  label: string;
  open: boolean;
}

/** One arena's group as arena features read it. */
export interface FeatureArena {
  group: THREE.Group;
  [key: string]: unknown;
}

/** The map fields feature builders read. */
export interface FeatureMap {
  id: string;
  zones: Record<string, FeatureZone>;
  features?: readonly FeatureData[];
  arenaFeatures?: readonly FeatureData[];
  arenas?: Record<string, FeatureArena | undefined>;
  arena?: string | null;
  areaUnlocks?: { readonly sealed?: boolean } | null;
  cinema?: { presentation?: { setOverdrive?(active: boolean, elapsed?: number): void } | null } | null;
}

/** The visual effects seam features call. */
export interface FeatureEffects {
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number, options?: { width?: number; seconds?: number; flicker?: number }): void;
  flash(point: THREE.Vector3, color: number, options?: { size?: number; seconds?: number; opacity?: number }): void;
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[] | undefined, count?: number, options?: { flesh?: boolean; speedScale?: number; direction?: { x: number; y: number; z: number } | null }): void;
  confetti(point: THREE.Vector3, normal: THREE.Vector3, config: { colors: readonly number[]; count: number; speed: number; size: number }): void;
}

/** The sound seam features call. */
export interface FeatureSound {
  play(name: string, options?: Record<string, unknown>): unknown;
}

/** The live game state features read. */
export interface FeatureState {
  over: boolean;
  won: boolean;
  menu: string | null;
  closingQuest: boolean;
  showClosingGuidance: boolean;
  machineLockdown: boolean;
}

/** The context every feature builder is given (g.features.context). */
export interface FeatureBuildContext {
  scene: THREE.Object3D;
  map: FeatureMap;
  events: EventBus<GameEventMap>;
  pricing: Pricing;
  interactions: InteractionsController;
  gun: PlayerGun;
  player: PlayerController;
  stats: PlayerStats;
  wallet: Wallet;
  health: PlayerHealth;
  zombies: ZombieManager;
  rounds: RoundsController<Zombie>;
  state: FeatureState;
  warranty: WarrantyController;
  wardrobe: WardrobeController;
  colliders: ColliderList;
  effects: FeatureEffects;
  sound: FeatureSound;
  soundStage: SoundStage;
  input: InputController;
  shootables: PlayerGunTarget[];
  aimAssist: AimAssistController;
  secondChance: SecondChanceController;
  equipment: EquipmentController;
  closing: ClosingTimeController;
  skins: SkinsController;
  lostFound: LostFoundController;
  returnQuest: ReturnQuestController;
  surfaces: SurfaceSlows;
}

/** A builder: takes one map feature entry and the game context, and returns its live instance (or null). */
export type FeatureBuilder = {
  bivarianceHack(feature: FeatureData, ctx: FeatureBuildContext): FeatureInstance | null | void;
}['bivarianceHack'];

/** The registry of feature kinds -> builders. */
export interface FeatureRegistry {
  readonly [kind: string]: FeatureBuilder;
}

const builders: FeatureRegistry = {
  wallBuy: buildWallBuy, // buy a gun off the wall, or its ammo once you own it
  ammoCache: buildAmmoCache, // RESTOCK-O-MATIC: refill the gun in your hand
  upgradeDesk: buildUpgradeDesk, // Customer Service: the next Extended Warranty tier for the gun in your hand
  attachmentCounter: buildAttachmentCounter, // a store's attachment: fit it to the gun in your hand
  workshop: buildWorkshop,
  wardrobeRack: buildWardrobeRack,
  wardrobeMachine: buildWardrobeMachine, // WEAR-O-MATIC (arena survival only): every Wardrobe item, plus a convenience fee, and a free change
  horror: buildHorror, // the horror layer: lights die and the power cuts out as the rounds climb (visual only)
  clawMachine: buildClawMachine, // GRAB-A-GUN: pay, time the drop, take the gun from the chute
  kiosk: buildKiosk,
  fountainHazard: buildFountainHazard, // Grand Atrium fountain breaker switch (docs/archive/hazards-plan.md)
  fryerHazard: buildFryerHazard, // Food Court Corn Dog Corral fryer valve switch (docs/archive/hazards-plan.md)
  sprinklerHazard: buildSprinklerHazard, // Main Hallway south fire alarm pull switch (docs/archive/hazards-plan.md)
  paLureHazard: buildPaLureHazard, // Service Corridor west wall paging panel switch (docs/archive/hazards-plan.md)
  projectorHazard: buildProjectorHazard, // Sunset Cinema Screen 1 south wall arc-lamp rheostat switch
  nightSafe: buildNightSafe,
  escapeVan: buildEscapeVan,
  returnsDesk: buildReturnsDesk,
  lostProperty: buildLostProperty, // one piece of lost property to find and log (config/lostFound.ts)
  refundSign: buildRefundSign, // a NO REFUNDS floor sign to shoot: step 1 of the Return to Sender quest (config/returnQuest.ts)
};

export const FEATURE_KINDS = Object.keys(builders);

type BuiltInstance<T> = [Exclude<T, null | void>] extends [never] ? FeatureInstance : Exclude<T, null | void>;

/** The concrete instance type each known feature kind builds. */
export interface FeatureInstanceMap {
  wallBuy: BuiltInstance<ReturnType<typeof buildWallBuy>>;
  ammoCache: BuiltInstance<ReturnType<typeof buildAmmoCache>>;
  upgradeDesk: BuiltInstance<ReturnType<typeof buildUpgradeDesk>>;
  attachmentCounter: BuiltInstance<ReturnType<typeof buildAttachmentCounter>>;
  workshop: BuiltInstance<ReturnType<typeof buildWorkshop>>;
  wardrobeRack: BuiltInstance<ReturnType<typeof buildWardrobeRack>>;
  wardrobeMachine: BuiltInstance<ReturnType<typeof buildWardrobeMachine>>;
  horror: BuiltInstance<ReturnType<typeof buildHorror>>;
  clawMachine: BuiltInstance<ReturnType<typeof buildClawMachine>>;
  kiosk: BuiltInstance<ReturnType<typeof buildKiosk>>;
  fountainHazard: BuiltInstance<ReturnType<typeof buildFountainHazard>>;
  fryerHazard: BuiltInstance<ReturnType<typeof buildFryerHazard>>;
  sprinklerHazard: BuiltInstance<ReturnType<typeof buildSprinklerHazard>>;
  paLureHazard: BuiltInstance<ReturnType<typeof buildPaLureHazard>>;
  projectorHazard: BuiltInstance<ReturnType<typeof buildProjectorHazard>>;
  nightSafe: BuiltInstance<ReturnType<typeof buildNightSafe>>;
  escapeVan: BuiltInstance<ReturnType<typeof buildEscapeVan>>;
  returnsDesk: BuiltInstance<ReturnType<typeof buildReturnsDesk>>;
  lostProperty: BuiltInstance<ReturnType<typeof buildLostProperty>>;
  refundSign: BuiltInstance<ReturnType<typeof buildRefundSign>>;
}

export interface BuiltFeature {
  feature: FeatureData;
  instance: FeatureInstance;
}

export interface FeatureSet {
  list: BuiltFeature[];
  context: FeatureBuildContext;
  /** The first built instance of a kind (Kiosk Kevin, the claw machine...), or undefined if the map has none. */
  instanceOf<K extends string>(kind: K): K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K] | undefined : FeatureInstance | undefined;
  /** Every built instance of a kind, in map order. */
  instancesOf<K extends string>(kind: K): K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K][] : FeatureInstance[];
  update(dt: number): void;
  reset(): void;
  serialize(): Record<string, unknown>;
  restore(data: Record<string, unknown>): void;
}

/**
 * Build every feature of a map. Returns { list, context, instanceOf(kind), instancesOf(kind), update(dt), reset(), serialize(), restore(data) }:
 * list = the built features ({ feature, instance }), update/reset run each feature's own hooks (if it has any).
 * An unknown or missing kind is an error (a typo in map data shouldn't silently vanish).
 * `kinds` defaults to the registry above (tests pass their own).
 */
export function buildFeatures(map: FeatureMap, ctx: FeatureBuildContext, kinds: FeatureRegistry = builders): FeatureSet {
  const list: BuiltFeature[] = [];
  // ARENA SURVIVAL: an arena's own features (map.arenaFeatures, each with `arena`) are built here once, like the rest, with
  // arenaContext: their prompts only while that arena is on, their scene objects in its (hidden otherwise) group.
  const all = [...new Set([...(map.features ?? []), ...(map.arenaFeatures ?? [])])];
  for (const feature of all) {
    const kind = feature.kind;
    const build = kind !== undefined && Object.hasOwn(kinds, kind) ? kinds[kind] : null; // (not inherited names like 'toString')
    if (!build) {
      throw new Error(`map "${map.id}": feature "${feature.name ?? '?'}" has unknown kind "${feature.kind}" (${Object.keys(kinds).join(', ')})`);
    }
    list.push({ feature, instance: build(feature, feature.arena ? arenaContext(map, feature, ctx) : ctx) ?? {} });
  }
  // A feature that saves run state is saved under its NAME, so its name must be there and be its own.
  const savingNames = new Set<string>();
  for (const { feature, instance } of list) {
    if (!instance.serialize) continue;
    if (!feature.name) throw new Error(`map "${map.id}": a "${feature.kind}" feature saves run state, so it needs a name`);
    if (savingNames.has(feature.name)) throw new Error(`map "${map.id}": two features named "${feature.name}" (one saves run state: names must differ)`);
    savingNames.add(feature.name);
  }
  function instanceOf<K extends string>(kind: K): K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K] | undefined : FeatureInstance | undefined {
    const found = list.find(({ feature }) => feature.kind === kind)?.instance;
    return found as K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K] | undefined : FeatureInstance | undefined;
  }
  function instancesOf<K extends string>(kind: K): K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K][] : FeatureInstance[] {
    const found = list.filter(({ feature }) => feature.kind === kind).map(({ instance }) => instance);
    return found as K extends keyof FeatureInstanceMap ? FeatureInstanceMap[K][] : FeatureInstance[];
  }
  return {
    list,
    context: ctx, // what every feature was given (for tests / debugging)
    instanceOf,
    instancesOf,
    update(dt) {
      for (const { instance } of list) instance.update?.(dt);
    },
    reset() {
      for (const { instance } of list) instance.reset?.();
    },
    // Save & Quit (game/saveGame.ts): each feature with run state worth keeping has serialize() / restore(data); the data
    // is keyed by the feature's NAME, so adding, removing or reordering other features does not disturb a save (renaming
    // a saving feature does: bump config/save.ts). A feature missing from the save keeps its fresh state.
    // (Saves written before November 2026 were keyed by place in map.features: restore still reads a numeric key as
    // that place. That fallback can go with the next save version bump.)
    serialize() {
      const out: Record<string, unknown> = {};
      for (const { feature, instance } of list) {
        if (!instance.serialize || feature.name === undefined) continue;
        out[feature.name] = instance.serialize();
      }
      return out;
    },
    restore(data) {
      list.forEach(({ feature, instance }, i) => {
        if (!instance.restore) return;
        const saved = feature.name !== undefined && Object.hasOwn(data, feature.name) ? data[feature.name] : data[i];
        if (saved !== undefined) instance.restore(saved);
      });
    },
  };
}

/**
 * What an arena-only feature is built with: the same context, but every item it adds to `interactions` is available only while
 * its arena is on (map.arena), and what it adds to `scene` goes into the arena's own group (shown only while it is on). Wrapped
 * items are tracked in a WeakMap so `interactions.remove(item)` resolves and removes the wrapped entry seamlessly.
 */
export function arenaContext(map: FeatureMap, feature: FeatureData, ctx: FeatureBuildContext): FeatureBuildContext {
  const arenaId = feature.arena;
  if (!arenaId) throw new Error(`map "${map.id}": feature "${feature.name ?? '?'}" has no arena`);
  const arena = map.arenas?.[arenaId];
  if (!arena) throw new Error(`map "${map.id}": feature "${feature.name ?? '?'}" is for unknown arena "${arenaId}"`);
  const live = (): boolean => map.arena === arenaId;
  const proxies = new WeakMap<InteractionItem, InteractionItem>();
  const gate = (item: InteractionItem): InteractionItem => new Proxy(item, {
    get(target, prop, receiver) {
      if (prop === 'available') return () => live() && target.available();
      return Reflect.get(target, prop, receiver);
    },
  });
  const interactions: InteractionsController = Object.create(ctx.interactions, {
    add: {
      value: (item: InteractionItem) => {
        const wrapped = gate(item);
        proxies.set(item, wrapped);
        return ctx.interactions.add(wrapped);
      },
    },
    remove: {
      value: (item: InteractionItem) => {
        const target = proxies.get(item) ?? item;
        proxies.delete(item);
        return ctx.interactions.remove(target);
      },
    },
  });
  return { ...ctx, interactions, scene: arena.group };
}

/** A map's features of one kind (handy for tests and debug tools). */
export function featuresOf<T = FeatureData>(map: { features?: readonly FeatureData[] }, kind: string): T[] {
  return (map.features ?? []).filter((f) => f.kind === kind) as T[];
}
