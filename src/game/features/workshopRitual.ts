// =============================================================================
// THE BUILD-A-BLASTER RITUAL (built by game/features/workshop.js, never by createGame).
// Pack-a-Punch is a wait; this is a job. The player hands a gun over at the bench and fights for it:
//   idle     hold interact at the bench: the order form opens, already filled in (game/features/workshopOrderForm.js). Confirm and
//            the gun in your hand leaves the loadout; your other gun, or the Courtesy Loaner, comes up.
//   running  the gun rides the conveyor. Kills in the room fill the gauge AND take secondsPerKill off the clock; maxSeconds ends it.
//   ready    the gantry carries it to the Naming Booth, then it comes back to your hand by itself with its build. It only waits at
//            the booth (collect it there) when taking it would cost you a gun: you bought a second gun meanwhile.
// Doors stay open. Kills only count inside the room, and only there are spawns steered to the Returns Chute. The chute comes
// out of the round's normal budget (zombies.steerSpawns changes WHERE, rounds still decides how many), so the room can't be
// farmed and rounds still end.
//
// DOM-free: it listens and announces on g.events (game/events.js lists the 'ritual*' events), and main.js reads .status for
// the HUD. Its only runtime objects are the gun on the conveyor and the steered spawns: reset() clears both.
//
// The form offers today's stuffings: each round reopens todayCount bins, at random, from what is stocked (owning an area stocks its
// stuffing); the bins in the shop light up to match. A gun that already has a build can be re-stuffed for the lower price.
//
//   stations (from the map feature): { rooms: [rects], lever, booth, chute: [spawn markers], path: [Vector3...], bins: [{ id, position, lamp }], hearts: [{ id, position }] }
// =============================================================================

import { buildWeaponDisplay } from '../../weapons/models/index.js';
import { buildModifiers } from '../../weapons/upgrades.ts';
import { weapons } from '../../config/weapons.ts';
import { workshopRitual as cfg, workshopStuffings, stuffingById, workshopHearts, heartBlockReason, workshopNames, todayCount, buildOf, comboName, qualityFor, nextQualityFor, stageFor, paLine } from '../../config/workshop.ts';
import type { WorkshopQualityConfig, WorkshopStageConfig, WorkshopStuffingConfig } from '../../config/workshop.ts';
import * as THREE from 'three';
import { createOrderForm } from './workshopOrderForm.ts';
import type { OrderFormController, OrderFormView } from './workshopOrderForm.ts';
import { gunBusyReason } from '../interactions.ts';
import type { InteractionItem, InteractionsController } from '../interactions.ts';
import type { EventBus } from '../events.ts';
import type { Pricing } from '../pricing.ts';
import type { Wallet } from '../wallet.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';
import type { WeaponDefinition } from '../../weapons/gunStats.ts';
import type { ZombieManager, ZombieSpawnPoint } from '../../zombies/zombieManager.ts';
import type { InputController } from '../../core/input.ts';

export interface WorkshopRoomRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export interface WorkshopBin {
  id: string;
  position: THREE.Vector3;
  lamp: THREE.Object3D;
}

export interface WorkshopHeartSpot {
  id: string;
  position: THREE.Vector3;
}

export interface WorkshopTank {
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  fluff: THREE.InstancedMesh;
  height: number;
  mouth: THREE.Vector3;
  fluffCount: number;
}

export interface WorkshopArm {
  group: THREE.Group;
  cable: THREE.Mesh;
  claw: THREE.Group;
  railY: number;
  minX: number;
  maxX: number;
}

export interface WorkshopStations {
  rooms: readonly WorkshopRoomRect[];
  lever: THREE.Vector3;
  booth: THREE.Vector3;
  chute: readonly ZombieSpawnPoint[];
  path: readonly THREE.Vector3[];
  bins: readonly WorkshopBin[];
  hearts: readonly WorkshopHeartSpot[];
  tank: WorkshopTank;
  belt: THREE.Texture;
  arm: WorkshopArm;
  leverHandle: THREE.Object3D;
  leverAngles: { up: number; down: number };
  flap: THREE.Object3D;
  bulbs: THREE.InstancedMesh;
  chuteMouth?: THREE.Vector3;
  lamps?: THREE.PointLight[];
}

export interface WorkshopFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  stations: WorkshopStations;
}

export interface WorkshopSound {
  play(name: string, options?: { volume?: number }): unknown;
}

interface WorkshopSoundStage {
  play(name: string, options: { position: THREE.Vector3; def: { profile: string; maxDistance: number }; volume?: number }): unknown;
}

export interface WorkshopRitualContext {
  bench: WorkshopFeature;
  map: { zones: Record<string, { open: boolean; label: string }> };
  gun: PlayerGun;
  pricing: Pricing;
  interactions: InteractionsController;
  events: EventBus;
  player: { position: THREE.Vector3 };
  zombies: Pick<ZombieManager, 'steerSpawns'>;
  rounds: { readonly round: number };
  scene: THREE.Object3D;
  state: { over: boolean; menu: string | null };
  input: InputController;
  wallet: Pick<Wallet, 'spend' | 'canAfford' | 'points'>;
  sound?: WorkshopSound | null;
  skins?: { skinFor(gunId: string): string } | null;
}

export type RitualPhase = 'idle' | 'running' | 'ready';
export type RitualFinishReason = 'lever' | 'time';

interface RitualOrder {
  gunId: string;
  gunName: string;
  name: string | null;
  restuff: boolean;
  stuffing: string;
  heart: string;
  elapsed: number;
  kills: number;
  stage: WorkshopStageConfig;
  reason: RitualFinishReason | null;
  quality: WorkshopQualityConfig | null;
  loaner?: boolean;
}

interface RitualPick {
  stuffing: string | null;
  heart: string | null;
}

type RitualOrderSnapshot = Omit<RitualOrder, 'stage' | 'quality'> & {
  stage: null;
  quality: null;
  finished: boolean;
};

export interface WorkshopRitualSnapshot {
  phase: RitualPhase;
  riding: number;
  catchFrom: number;
  pick: RitualPick;
  today: string[];
  namesUsed: string[];
  order: RitualOrderSnapshot | null;
}

export interface WorkshopRitualStatus {
  progress: number;
  waiting: string | null;
  phase: Exclude<RitualPhase, 'idle'>;
  stuffingName: string;
  heartName: string;
  gunName: string;
  stage: string;
  kills: number;
  quality: WorkshopQualityConfig;
  next: WorkshopQualityConfig | null;
  secondsLeft: number;
}

export interface WorkshopRitualController {
  readonly phase: RitualPhase;
  readonly gunPosition: THREE.Vector3 | null;
  readonly stuffingColor: number | null;
  readonly steering: boolean;
  readonly today: string[];
  readonly pick: RitualPick;
  choose(stuffing: string | null, heart: string | null): void;
  readonly form: OrderFormView | null;
  readonly orderForm: OrderFormController;
  finishNow(): void;
  readonly status: WorkshopRitualStatus | null;
  update(dt: number): void;
  serialize(): WorkshopRitualSnapshot;
  restore(data: WorkshopRitualSnapshot): void;
  reset(): void;
}

interface MeasuredPath {
  points: readonly THREE.Vector3[];
  lengths: number[];
  total: number;
}

const weaponsById: Record<string, WeaponDefinition> = weapons;
const requireStuffing = (id: string): WorkshopStuffingConfig => {
  const stuffing = stuffingById(id);
  if (!stuffing) throw new Error(`workshop: unknown stuffing "${id}"`);
  return stuffing;
};
const asLoaner = (def: WeaponDefinition, name: string): WeaponDefinition & { name: string; loaner: true } => ({ ...def, name, loaner: true }); // (loaner: the gun model shows the security tag)
const scratch = new THREE.Vector3();

/** The point `fraction` of the way along a polyline ({ points, lengths, total }). */
function pointAlong({ points, lengths, total }: MeasuredPath, fraction: number, out: THREE.Vector3): THREE.Vector3 {
  let left = Math.max(0, Math.min(1, fraction)) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) return out.lerpVectors(points[i], points[i + 1], lengths[i] > 0 ? left / lengths[i] : 0);
    left -= lengths[i];
  }
  return out.copy(points[points.length - 1]);
}

function measured(points: readonly THREE.Vector3[]): MeasuredPath {
  const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]));
  return { points, lengths, total: lengths.reduce((a, b) => a + b, 0) };
}

export function createWorkshopRitual({ bench, map, gun, pricing, interactions, events, player, zombies, rounds, scene, state, input, wallet, sound, skins }: WorkshopRitualContext): WorkshopRitualController {
  const { stations } = bench;
  const path = measured(stations.path);
  // While it runs the gun only rides the belt (the path's first, level stretch); the gantry trip to the booth comes after.
  const beltSegments = path.lengths.findIndex((_, i) => stations.path[i + 1].y !== stations.path[0].y);
  const beltShare = path.lengths.slice(0, beltSegments < 0 ? path.lengths.length : beltSegments).reduce((a, b) => a + b, 0) / path.total;
  let phase: RitualPhase = 'idle'; // 'idle' | 'running' | 'ready'
  let order: RitualOrder | null = null; // { gunId, gunName, restuff, elapsed, kills, stage, reason, quality }
  let riding = 0; // how far along the belt the gun is drawn (0..1)
  let catchFrom = 0; // where it was when the order finished
  let display: THREE.Object3D | null = null; // the gun on the conveyor
  let steering = false;
  let pick: RitualPick = { stuffing: null, heart: null }; // the last order, which the form opens with
  let today: string[] = []; // the stuffing ids in the bins this round
  const namesUsed = new Set<string>(); // this run's names: no two guns share one until the list runs out
  let waitingSaid = false;

  const currentOrder = (): RitualOrder => {
    if (!order) throw new Error('workshop ritual: no order in progress');
    return order;
  };

  function newName(): string {
    const free = workshopNames.filter((name) => !namesUsed.has(name));
    const pool = free.length ? free : workshopNames;
    const name = pool[Math.floor(Math.random() * pool.length)];
    namesUsed.add(name);
    return name;
  }

  const stocked = (): string[] => Object.keys(workshopStuffings).filter((id) => {
    const zone = requireStuffing(id).stockedBy;
    return zone === null || map.zones[zone].open;
  });

  function setToday(ids: string[]): void {
    today = ids;
    for (const bin of stations.bins) bin.lamp.visible = today.includes(bin.id);
  }

  function rollToday(): void {
    const pool = stocked();
    const chosen: string[] = [];
    while (chosen.length < todayCount && pool.length) chosen.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    setToday(chosen);
  }

  // A newly stocked stuffing doesn't wait for the next round if a bin is still empty.
  function fillEmptyBins(): void {
    if (today.length >= todayCount) return;
    const extra = stocked().filter((id) => !today.includes(id));
    if (extra.length) setToday([...today, ...extra.slice(0, todayCount - today.length)]);
  }

  const inside = (p: { x: number; y: number; z: number }): boolean => stations.rooms.some((r) => p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ
    && p.y >= r.minY && p.y <= r.maxY);

  function steer(on: boolean): void {
    if (on === steering) return;
    steering = on;
    zombies.steerSpawns(on ? stations.chute : null, { dropHeight: cfg.chuteDropHeight, onDrop: () => events.emit('chuteDrop') });
  }

  function showGun(def: WeaponDefinition): void {
    const model: THREE.Object3D = buildWeaponDisplay(def, skins?.skinFor(def.id));
    model.name = 'ritualGun';
    model.scale.setScalar(cfg.gunScale);
    riding = 0;
    pointAlong(path, 0, model.position);
    scene.add(model);
    scene.userData.applyMetalSheen?.(model);
    display = model;
  }

  function hideGun(): void {
    if (!display) return;
    const shown = display;
    const owned = new Set<{ dispose?: () => void }>();
    shown.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry && !mesh.geometry.userData?.shared) owned.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of materials) {
        owned.add(m);
        for (const value of Object.values(m)) {
          if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
            const texture = value as THREE.Texture;
            if (!texture.userData?.shared && !texture.userData?.sharedSkinPattern && !texture.userData?.sharedEnvMap) owned.add(texture);
          }
        }
      }
    });
    shown.removeFromParent();
    for (const resource of owned) resource.dispose?.();
    display = null;
  }

  const hasBuild = (): boolean => buildOf(gun.modsFor(gun.def.id)) !== null;

  function start(): void {
    const def = gun.def;
    const gunName = def.name ?? def.id;
    const restuff = hasBuild();
    const name = buildOf(gun.modsFor(def.id))?.name ?? null; // a re-stuffed gun keeps its name
    const stuffing = pick.stuffing, heart = pick.heart;
    if (!stuffing || !heart) throw new Error('workshop ritual: cannot start without a complete order');
    order = { gunId: def.id, gunName, name, restuff, stuffing, heart,
      elapsed: 0, kills: 0, stage: cfg.stages[0], reason: null, quality: null };
    pick = { stuffing: order.stuffing, heart: order.heart }; // next time the form opens with this
    const loaner = gun.slots.length === 1;
    gun.handOver(asLoaner(weaponsById[cfg.loaner.weapon], cfg.loaner.name));
    order.loaner = loaner;
    phase = 'running';
    showGun(def);
    const pa = paLine(restuff ? cfg.pa.restuff : cfg.pa.start, { gun: gunName, name: name ?? '' });
    events.emit('ritualStart', { gunId: def.id, gunName, loaner, restuff, pa });
  }

  function finish(reason: RitualFinishReason): void {
    const o = currentOrder();
    phase = 'ready';
    catchFrom = riding;
    o.reason = reason;
    const quality = qualityFor(o.kills);
    o.quality = quality;
    steer(false);
    const pa = paLine(o.name ? cfg.pa.readyAgain : cfg.pa.ready, { gun: o.gunName, name: o.name ?? '' });
    events.emit('ritualReady', { gunId: o.gunId, kills: o.kills, quality, reason, pa });
  }

  function collect(): void {
    const o = currentOrder();
    const name = o.name ?? newName();
    const away = gun.away;
    if (!away) throw new Error('workshop ritual: no gun away at collection');
    const confirmed = buildOf(away.mods)?.confirmed ?? 0; // a re-stuffed gun keeps its record
    const quality = o.quality ?? qualityFor(o.kills);
    const build = { name, stuffing: o.stuffing, heart: o.heart, quality: quality.id, kills: o.kills, confirmed };
    const note = !o.loaner ? '' : gun.hasLoaner ? cfg.loanerNotes.returned : cfg.loanerNotes.lost;
    const stuffing = requireStuffing(o.stuffing);
    const modifiers = buildModifiers(away.def.base, stuffing.color, quality.gun); // its shots streak in the stuffing's colour; the quality powers the gun up
    gun.collect((mods) => [...mods.filter((m) => m.id !== 'build'), { id: 'build', build, modifiers }]);
    hideGun();
    const certificate = {
      name, gunName: o.gunName, combo: comboName(build), stuffing: stuffing.name, heart: workshopHearts[o.heart].name,
      quality: quality.name, kills: o.kills, round: rounds.round, remark: cfg.remarks[quality.id], note,
    };
    const pa = paLine(o.name ? cfg.pa.collectAgain : cfg.pa.collect, { gun: o.gunName, name });
    const { gunId } = o;
    phase = 'idle';
    order = null;
    waitingSaid = false;
    events.emit('ritualCollect', { gunId, build, certificate, pa });
  }

  // The order form: everything on one sheet at the bench.
  const stockNote = (id: string): string => {
    const zone = requireStuffing(id).stockedBy;
    return zone && !map.zones[zone].open ? `Stocked once ${map.zones[zone].label} is open` : 'Not in today\'s bins';
  };
  const heartList = (): { id: string; available: boolean; note: string | null }[] => {
    const ids = Object.keys(workshopHearts);
    const items = ids.map((id) => {
      const note = heartBlockReason(id, gun.def);
      return { id, available: note === null, note };
    });
    return [...items.filter((h) => h.available), ...items.filter((h) => !h.available)];
  };
  const form = createOrderForm({
    input, state, wallet, events, sound, player, position: bench.position,
    label: () => `${hasBuild() ? 'Re-stuff' : 'Stuff'} your ${gun.def.name ?? gun.def.id}`,
    price: () => pricing.priceOf('workshop', hasBuild() ? 'restuff' : 'ritual'),
    options: () => {
      const ids = Object.keys(workshopStuffings);
      const listed = [...ids.filter((id) => today.includes(id)), ...ids.filter((id) => !today.includes(id))];
      return {
        stuffings: listed.map((id) => ({ id, available: today.includes(id), note: today.includes(id) ? null : stockNote(id) })),
        hearts: heartList(),
      };
    },
    defaults: () => {
      const stuffing = pick.stuffing !== null && today.includes(pick.stuffing) ? pick.stuffing : today[0] ?? null;
      const availableHearts = heartList().filter((h) => h.available).map((h) => h.id);
      const usual = stuffing ? stuffingById(stuffing)?.defaultHeart : undefined;
      const heart = pick.heart !== null && availableHearts.includes(pick.heart) ? pick.heart
        : usual !== undefined && availableHearts.includes(usual) ? usual
        : availableHearts[0] ?? null;
      return { stuffing, heart };
    },
    onOrder: (stuffing, heart) => {
      pick = { stuffing, heart };
      start();
    },
  });
  const benchReady = (): boolean => phase === 'idle' && map.zones[bench.zone].open && !gun.isLoaner;

  const orderItem: InteractionItem = {
    get label() { return `${hasBuild() ? 'Re-stuff' : 'Stuff'} your ${gun.def.name ?? gun.def.id}`; },
    get title() { return this.label; },
    detail: 'Opens the order form',
    kind: 'ritual',
    id: 'orderForm',
    verb: 'order',
    cost: 0,
    get priceLabel() { return pricing.priceOf('workshop', hasBuild() ? 'restuff' : 'ritual').toLocaleString('en-US'); },
    free: false,
    quiet: true,
    get blocked() { return gunBusyReason(gun); },
    position: bench.position,
    available: benchReady,
    use: () => form.open(),
  };
  interactions.add(orderItem);

  // Done, and back at the booth: it comes back to you by itself, unless taking it would cost you a gun.
  const arrived = (): boolean => phase === 'ready' && riding >= 1;
  const canHandBack = (): boolean => !gun.collectReplaces && !gunBusyReason(gun);
  const collectItem: InteractionItem = {
    get label() { return `${currentOrder().gunName} collected`; },
    get title() { return `Collect your ${currentOrder().gunName}`; },
    get detail() {
      const o = currentOrder();
      const quality = o.quality ?? qualityFor(o.kills);
      return `${quality.name} · Replaces your ${gun.collectReplaces}`;
    },
    kind: 'ritual',
    id: 'collect',
    verb: 'collect',
    cost: 0,
    priceLabel: 'Free',
    get blocked() { return gunBusyReason(gun); },
    position: stations.booth,
    available: () => arrived() && !!gun.collectReplaces,
    use: collect,
  };
  interactions.add(collectItem);

  rollToday();
  events.on('roundStart', rollToday);
  events.on('playerDeath', () => form.close());
  events.on('kill', ({ zombie }) => {
    if (state.over || zombie.noRewards || phase !== 'running' || !inside(zombie.position)) return; // (a burn can outlive the player)
    const o = currentOrder();
    const before = qualityFor(o.kills);
    o.kills += 1;
    o.elapsed += cfg.secondsPerKill; // a busy room finishes it sooner
    const quality = qualityFor(o.kills);
    events.emit('ritualKill', { zombie, kills: o.kills, quality });
    if (quality !== before) events.emit('ritualQuality', { quality, pa: cfg.pa.qualities[quality.id] });
  });

  function resetRitual(): void {
    phase = 'idle';
    order = null;
    riding = 0;
    pick = { stuffing: null, heart: null };
    waitingSaid = false;
    form.reset();
    namesUsed.clear();
    rollToday();
    steer(false);
    hideGun();
  }

  return {
    get phase() { return phase; },
    get gunPosition() { return display?.position ?? null; }, // the gun on the conveyor (the arm follows it)
    get stuffingColor() { return order ? requireStuffing(order.stuffing).color : null; },
    get steering() { return steering; },
    get today() { return today; },
    get pick() { return pick; },
    /** Fill the next order form with this (tests and debugging; the form itself remembers your last order). */
    choose(stuffing, heart) { pick = { stuffing, heart }; },
    /** The order form's state for ui/orderForm.js (null while closed), and the form itself. */
    get form() { return form.view; },
    orderForm: form,
    /** End the running ritual now, as if the clock ran out (tests and debugging). */
    finishNow() { if (phase === 'running') finish('time'); },

    /** For the HUD: null with nothing on order. */
    get status() {
      if (phase === 'idle') return null;
      const o = currentOrder();
      return {
        progress: phase === 'running' ? Math.min(1, o.elapsed / cfg.maxSeconds) : 1,
        waiting: arrived() && gun.collectReplaces ? gun.collectReplaces : null,
        phase,
        stuffingName: requireStuffing(o.stuffing).name,
        heartName: workshopHearts[o.heart].name,
        gunName: o.gunName,
        stage: o.stage.label,
        kills: o.kills,
        quality: o.quality ?? qualityFor(o.kills),
        next: nextQualityFor(o.kills),
        secondsLeft: Math.max(0, cfg.maxSeconds - o.elapsed),
      };
    },

    update(dt) {
      fillEmptyBins();
      form.update(dt);
      if (phase === 'idle') return;
      if (phase === 'running') {
        const o = currentOrder();
        steer(inside(player.position)); // run from the room and the zombies go back to finding you the normal way
        o.elapsed += dt;
        const fraction = Math.min(1, o.elapsed / cfg.maxSeconds);
        const stage = stageFor(fraction);
        if (stage !== o.stage) {
          o.stage = stage;
          events.emit('ritualStage', { stage, pa: cfg.pa.stages[stage.id] });
        }
        riding = fraction * beltShare;
        if (o.elapsed >= cfg.maxSeconds) finish('time');
      } else {
        riding = Math.min(1, riding + (dt * (1 - catchFrom)) / cfg.catchUpSeconds); // (from wherever it was: always catchUpSeconds to the booth)
      }
      if (display) {
        pointAlong(path, riding, scratch);
        display.position.copy(scratch);
      }
      if (arrived()) {
        if (canHandBack()) collect();
        else if (gun.collectReplaces && !waitingSaid) {
          const o = currentOrder();
          waitingSaid = true;
          events.emit('ritualWaiting', { gunId: o.gunId, pa: paLine(cfg.pa.waiting, { gun: gun.collectReplaces }) });
        }
      }
    },

    // Save & Quit (game/saveGame.ts): an order in progress (its gun is saved as the gun away, game/playerGun.ts), the form's
    // last pick, today's bins and the names already given. Stage and quality are config objects: saved by what decides them.
    serialize() {
      return {
        phase, riding, catchFrom, pick: { ...pick }, today: [...today], namesUsed: [...namesUsed],
        order: order && { ...order, stage: null, quality: null, finished: order.quality !== null },
      };
    },
    restore(data) {
      resetRitual();
      pick = { ...data.pick };
      setToday([...data.today]);
      for (const name of data.namesUsed) namesUsed.add(name);
      const away = gun.away;
      if (data.phase === 'idle' || !data.order || !away) return;
      const { finished, ...saved } = data.order;
      order = { ...saved, stage: stageFor(Math.min(1, saved.elapsed / cfg.maxSeconds)), quality: finished ? qualityFor(saved.kills) : null };
      phase = data.phase;
      riding = data.riding;
      catchFrom = data.catchFrom;
      showGun(away.def);
      riding = data.riding; // (showGun starts it at the belt's start)
      if (display) pointAlong(path, riding, display.position);
    },

    reset() {
      resetRitual();
    },
  };
}
