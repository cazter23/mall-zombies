// =============================================================================
// GRAB-A-GUN, the claw machine (map feature kind 'clawMachine'; numbers in config/clawMachine.ts; the plan:
// docs/archive/claw-machine-plan.md). The mystery box, but you work it:
//   idle      hold interact to pay (g.pricing 'claw' 'grab'). Three capsules fall into the pit, one per lane, each named on
//             the screen and the ticket.
//   sweeping  the claw travels across the lanes and back. PRESS interact once (an `instant` item: a timed press can't wait
//             for a hold) and it drops on the lane it's over. Nothing pressed after autoDropSeconds: it drops by itself.
//             The capsule under it at that moment IS the prize: nothing after the press changes it.
//   lifting   liftSeconds of claw going down, up and over to the chute (for show).
//   ready     the gun sits in the chute for takeSeconds: hold interact to take it, or it's gone.
//   closed    after a plush or the site's last grab: out of service until the next 'roundStart' (see below).
// Then it's idle again. You keep moving and shooting the whole time; walking away never hangs it (it drops and times out).
//
// THE RELOCATION RULE: each site has cfg.stock grabs. From the third, a plush (Sunny) may take one lane (cfg.plushChance by
// grab number). Land on him: the grab's ACTUAL charge comes back (wallet.refund: not income) and it closes, with the next
// site picked right then. Sell out: it closes once that last prize is taken or gone. At the next 'roundStart' it reopens at
// that site (a random OTHER site whose zone is open, for a sell-out), or restocks where it stands if no other site is open.
// It never moves during a grab and never into a locked area. Every run starts at the first site, which waits for its zone.
// No cabinet ever moves: every site's cabinet is always there, dust-sheeted while the machine is elsewhere.
//
// The prize pool: the wall guns (never the Staple Gun: the Courtesy Loaner relies on it never being bought again). A gun you
// CARRY comes up REFURBISHED, named with a free attachment for one of its empty slots ("Nail Gun + Grip Tape"): taking it refills
// that gun and fits the attachment, in hand or not, and the attachment counts as owned for the run (free refits). A carried gun
// with no empty slot that fits, and a gun away at Build-A-Blaster, are left out of that grab. Things can change between the roll
// and the take, so the take checks again (takeOutcome): a gun bought meanwhile becomes a refill (plus its spare attachment if that
// slot is free), a Refurbished gun no longer carried (replaced, or handed to Build-A-Blaster) comes as a plain copy. A Refurbished
// take never replaces a fitted attachment, and waits while the gun in hand is switching, reloading, bursting or charging.
//
// THE SHOW (cfg.show, all visual or sound, never the prize): the prongs open on the way down and close on the capsule, which swings
// on the way up (it nearly slips; it never does), the chute flap swings as the prize lands, a tick as the claw crosses into each
// lane (it helps with timing), the motor, a jingle, a fanfare, Sunny's slide whistle, and a hum from the live machine (an emitter
// it adds to map.ambience that follows it, silent while it's closed). Its own sounds fade with distance. The idle screen cycles
// attract lines; the PA picks one line of each list.
//
// DOM-free: it announces on g.events ('clawGrab', 'clawDrop', 'clawPrize', 'clawClosed', 'clawMoved'), main.js reads .status.
// Its only runtime objects are the capsules and claw (each cabinet's rig) and the won gun's display in the chute; reset()
// clears them and puts the machine back at the first site.
//
// feature: { kind: 'clawMachine', name, zone, position, normal, sites: [{ id, zone, cabinet: { position, normal, screen, rig } }] }
//   (zone/position/normal: the first site's, where every run starts)
//
//   rollCapsules(pool, plushChance, random) -> one entry per lane: a pool entry, PLUSH, or null if the pool ran dry
//   sweepPosition(t, period) -> 0..1 across the lanes;  laneAt(position) -> lane index;  sweepSeconds(grabNumber) -> period
//   plushChanceFor(grabNumber), prizePool(gun) -> [{ id, weight, capsule, attachments?, spares }], describeCarried(def, mods)
//   takeOutcome(gun, prize) -> { kind: 'new' | 'refill' | 'refurbish', attachment }
// =============================================================================

import * as THREE from 'three';
import { clawMachine as cfg } from '../../config/clawMachine.ts';
import { weapons } from '../../config/weapons.ts';
import { buildWeaponDisplay } from '../../weapons/models/index.js';
import { attachmentById, attachmentFits, attachmentsOf, tierById, tierOf, withAttachment } from '../../weapons/upgrades.ts';
import type { UpgradeMod } from '../../weapons/upgrades.ts';
import { upgrades } from '../../config/upgrades.ts';
import { buildOf, paLine } from '../../config/workshop.ts';
import { unlockAttachment } from './attachmentCounter.ts';
import { createClawSunny } from './clawSunny.ts';
import type { ClawSunnyController } from './clawSunny.ts';
import { gunBusyReason } from '../interactions.ts';
import type { InteractionItem, InteractionPurchase, InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { PlayerGun, PlayerGunTarget } from '../../weapons/playerGun.ts';
import type { WeaponDefinition } from '../../weapons/gunStats.ts';
import type { EventBus, PaAnnouncement } from '../events.ts';
import type { Wallet } from '../wallet.ts';

export type ClawPhase = 'idle' | 'sweeping' | 'lifting' | 'ready' | 'closed';
export type ClawClosedReason = 'plush' | 'soldOut';

interface ClawRig {
  group: THREE.Group;
  laneU: readonly number[];
  chuteU: number;
  chute: { position: THREE.Vector3; normal: THREE.Vector3 };
  flap: THREE.Object3D;
  readonly clawU: number;
  readonly clawDrop: number;
  readonly clawOpen: number;
  readonly live: boolean;
  setCapsule(lane: number, color: number | null): void;
  carry(lane: number): void;
  setClaw(u: number, drop: number, open?: number, sway?: number): void;
  setFlap(open: number): void;
  setLive(live: boolean): void;
  reset(): void;
}

export interface ClawScreenText {
  title?: string;
  lines?: string[];
  dots?: (number | null)[];
  highlight?: number | null;
  note?: string;
  tone?: string;
}

interface ClawScreen {
  show(text: ClawScreenText): void;
}

export interface ClawCabinet {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  screen: ClawScreen;
  rig: ClawRig;
}

export interface ClawSite {
  id: string;
  zone: string;
  cabinet: ClawCabinet;
}

export interface ClawMachineFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3 | null;
  sites: readonly ClawSite[];
}

interface ClawEffects {
  confetti(position: THREE.Vector3, normal: THREE.Vector3, config: { colors: number[]; count: number; speed: number; size: number }): void;
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[] | undefined, count: number): void;
}

interface ClawSound {
  play(name: string, options?: { volume?: number }): unknown;
}

interface ClawSoundStage {
  play(name: string, options: { position: THREE.Vector3; def: { profile: string; maxDistance: number } }): unknown;
}

interface ClawNavPoint {
  x: number;
  y: number;
  z: number;
}

interface ClawNavigation {
  pathTo(from: ClawNavPoint, to: ClawNavPoint): ClawNavPoint[] | null;
}

export interface ClawMachineContext {
  scene: THREE.Object3D;
  map: { zones: Record<string, { open: boolean; label: string }>; ambience?: unknown[] };
  events: EventBus;
  pricing: Pricing;
  interactions: InteractionsController;
  gun: PlayerGun;
  wallet: Pick<Wallet, 'refund' | 'earn'>;
  state: { over: boolean; machineLockdown?: boolean };
  sound?: ClawSound | null;
  soundStage?: ClawSoundStage | null;
  player?: { position: THREE.Vector3 } | null;
  zombies?: { nav: ClawNavigation } | null;
  shootables: PlayerGunTarget[];
  effects?: ClawEffects | null;
}

/** The plush's capsule. */
export const PLUSH: ClawPlushCapsule = Object.freeze({ plush: true, id: null, capsule: 'plush' });

export interface ClawPrizeCapsule {
  id: string;
  weight: number;
  capsule: string;
  refurbished: string | null;
  spare: string | null;
}

export interface ClawPlushCapsule {
  plush: true;
  id: null;
  capsule: 'plush';
}

export type ClawCapsule = ClawPrizeCapsule | ClawPlushCapsule;
export type ClawCapsuleSlot = ClawCapsule | null;

interface ClawPoolEntry {
  id: string;
  weight: number;
  capsule: string;
  spares?: readonly string[];
  attachments?: readonly string[];
}

const isPlush = (capsule: ClawCapsule): capsule is ClawPlushCapsule => 'plush' in capsule;
const isPrizeCapsule = (capsule: ClawCapsule): capsule is ClawPrizeCapsule => !isPlush(capsule);

/**
 * Draw one capsule per lane by weight from `pool` ([{ id, weight, ... }]), with no repeats in one grab. With chance
 * `plushChance` one random lane holds the plush instead. `random` is Math.random or a seeded stand-in. A lane the pool
 * can't fill (fewer guns than lanes) stays null. A drawn gun gets its attachment now (nothing after the press is random):
 * `refurbished` (a carried gun: one of its free-slot attachments) and `spare` (any that fits: used if you buy the gun meanwhile).
 */
const HIGH_CAPSULES = new Set(['purple', 'gold', 'rainbow']);

export function rollCapsules(pool: readonly ClawPoolEntry[], plushChance = 0, random: () => number = Math.random, lanes: number = cfg.lanes, { guaranteeHigh = false }: { guaranteeHigh?: boolean } = {}): ClawCapsuleSlot[] {
  const plushLane = plushChance > 0 && random() < plushChance ? Math.floor(random() * lanes) : -1;
  const left = pool.filter((p) => p.weight > 0);
  const out: ClawCapsuleSlot[] = [];
  const drawFrom = (candidates: readonly ClawPoolEntry[]): ClawPrizeCapsule | null => {
    const total = candidates.reduce((sum, p) => sum + p.weight, 0);
    if (!(total > 0)) return null;
    let roll = random() * total;
    let index = 0;
    while (index < candidates.length - 1 && roll >= candidates[index].weight) roll -= candidates[index++].weight;
    const chosen = candidates[index];
    const poolIdx = left.indexOf(chosen);
    if (poolIdx !== -1) left.splice(poolIdx, 1);
    const { attachments = null, spares = [], ...entry } = chosen;
    const pick = (list: readonly string[] | null | undefined): string | null => (list?.length ? list[Math.floor(random() * list.length)] : null);
    return { ...entry, refurbished: pick(attachments), spare: pick(spares) };
  };
  let guaranteedLane = -1;
  if (guaranteeHigh && left.some((p) => HIGH_CAPSULES.has(p.capsule))) {
    const openLanes: number[] = [];
    for (let i = 0; i < lanes; i++) if (i !== plushLane) openLanes.push(i);
    if (openLanes.length) guaranteedLane = openLanes[Math.floor(random() * openLanes.length)];
  }
  for (let lane = 0; lane < lanes; lane++) {
    if (lane === plushLane) { out.push(PLUSH); continue; }
    if (lane === guaranteedLane) {
      const highs = left.filter((p) => HIGH_CAPSULES.has(p.capsule));
      out.push(drawFrom(highs.length ? highs : left));
      continue;
    }
    out.push(drawFrom(left));
  }
  return out;
}

/** Where the claw is across the lanes at `t` seconds into a sweep: 0 (first lane's edge) .. 1 (last lane's edge) and back. */
export function sweepPosition(t: number, period: number): number {
  const phase = ((t % period) + period) % period / period;
  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
}

/** The lane under the claw at a sweep position (each lane is an equal share of the travel). */
export const laneAt = (position: number, lanes: number = cfg.lanes): number => Math.min(lanes - 1, Math.max(0, Math.floor(position * lanes)));

/** One trip there and back, on this site's `grabNumber`-th grab (1 = the first): quicker each grab, down to minSeconds. */
export function sweepSeconds(grabNumber: number): number {
  const { firstSeconds, stepSeconds, minSeconds } = cfg.sweep;
  return Math.max(minSeconds, firstSeconds - stepSeconds * (grabNumber - 1));
}

/** The chance a plush is in the pit on this site's `grabNumber`-th grab. */
export const plushChanceFor = (grabNumber: number): number => cfg.plushChance[Math.min(cfg.plushChance.length, grabNumber) - 1] ?? 0;

const ATTACHMENT_IDS: string[] = Object.keys(upgrades.attachments);
const weaponsById: Record<string, WeaponDefinition> = weapons;
/** The attachments that fit this gun (by its config entry), and of those, the ones whose slot is empty in `mods`. */
const fitting = (id: string): string[] => ATTACHMENT_IDS.filter((a) => attachmentFits(weaponsById[id], a));
const freeFor = (id: string, mods: readonly UpgradeMod[]): string[] => fitting(id).filter((a) => !attachmentsOf(mods)[attachmentById(a).slot]);

export interface ClawPrizePoolGun {
  readonly away: { readonly def: { readonly id: string } } | null;
  owns(id: string): boolean;
  modsFor(id: string): readonly UpgradeMod[] | null;
}

/**
 * The guns a grab can offer you right now: every prize gun, never the Staple Gun or one at Build-A-Blaster. A gun you carry is
 * offered Refurbished (`attachments`: the ones it could come with), or not at all if no empty slot fits. `spares`: every
 * attachment that fits the gun (a late change at the take may need one).
 */
export function prizePool(gun: ClawPrizePoolGun): ClawPoolEntry[] {
  const pool: ClawPoolEntry[] = [];
  for (const [id, prize] of Object.entries(cfg.prizes)) {
    if (!weaponsById[id] || id === 'stapleGun' || gun.away?.def.id === id) continue;
    const entry: ClawPoolEntry = { id, weight: prize.weight, capsule: prize.capsule, spares: fitting(id) };
    if (gun.owns(id)) {
      const free = freeFor(id, gun.modsFor(id) ?? []);
      if (!free.length) continue; // carried with nothing that fits: not offered this grab
      entry.attachments = free;
    }
    pool.push(entry);
  }
  return pool;
}

export type ClawTakeOutcome =
  | { kind: 'new'; attachment: null }
  | { kind: 'refill'; attachment: null }
  | { kind: 'refurbish'; attachment: string };

/**
 * What taking `prize` gives you NOW (the loadout may have changed since the roll):
 *   'new'        not carried (any more): the gun, a plain copy (gun.give: a free slot, or it replaces the gun in hand)
 *   'refurbish'  carried, and the attachment's slot is still empty: a full refill plus that attachment
 *   'refill'     carried with that slot filled meanwhile (never replaced), or nothing to fit: a full refill
 */
export function takeOutcome(gun: Pick<ClawPrizePoolGun, 'owns' | 'modsFor'>, prize: ClawPrizeCapsule): ClawTakeOutcome {
  const { id } = prize;
  if (!gun.owns(id)) return { kind: 'new', attachment: null };
  const free = freeFor(id, gun.modsFor(id) ?? []);
  const attachment = prize.refurbished ?? prize.spare; // (rolled Refurbished: only its own; a gun bought meanwhile: its spare)
  return attachment && free.includes(attachment) ? { kind: 'refurbish', attachment } : { kind: 'refill', attachment: null };
}

/** "Platinum Rivet Rifle with 2 attachments", '"Gerald" (Nail Gun)': what taking a prize would cost you. */
export function describeCarried(def: WeaponDefinition, mods: readonly UpgradeMod[] = []): string {
  const tier = tierOf(mods);
  const name = `${tier === 'standard' ? '' : `${tierById(tier).name} `}${def.name}`;
  const fitted = Object.keys(attachmentsOf(mods)).length;
  const build = buildOf(mods)?.name;
  const withParts = fitted ? `${name} with ${fitted} attachment${fitted === 1 ? '' : 's'}` : name;
  return build ? `"${build}" (${withParts})` : withParts;
}

const weaponName = (id: string): string => weaponsById[id].name ?? id;
const capsuleColor = (capsule: ClawCapsuleSlot): number | null => (!capsule ? null : isPlush(capsule) ? cfg.plush.color : cfg.capsules[capsule.capsule].color);
const prizeName = (capsule: ClawCapsuleSlot): string => (!capsule ? 'Empty' : isPlush(capsule) ? cfg.plush.name
  : capsule.refurbished ? `${weaponName(capsule.id)} + ${attachmentById(capsule.refurbished).name}` : weaponName(capsule.id));

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

export interface ClawGrab {
  number: number;
  capsules: ClawCapsuleSlot[];
  paid: number;
  t: number;
  period: number;
  lane: number | null;
  prize: ClawCapsuleSlot;
  timer: number;
}

export interface ClawStatus {
  siteId: string;
  zone: string;
  area: string;
  open: boolean;
  phase: ClawPhase;
  stock: number;
}

export interface ClawMachineSnapshot {
  siteId: string;
  grabsHere: number;
  dryStreak?: number;
  stock: number;
  refund?: number;
}

export interface ClawMachineController {
  readonly phase: ClawPhase;
  readonly site: ClawSite;
  readonly grab: ClawGrab | null;
  readonly stock: number;
  readonly nextSite: ClawSite | null;
  readonly display: THREE.Group | null;
  readonly sites: readonly ClawSite[];
  readonly lane: number | null;
  readonly status: ClawStatus;
  readonly sunny: ClawSunnyController;
  forcePlush(): void;
  moveNow(siteId?: string | null): ClawSite | null;
  update(dt: number): void;
  serialize(): ClawMachineSnapshot;
  restore(data: ClawMachineSnapshot): void;
  reset(): void;
}

export function buildClawMachine(feature: ClawMachineFeature, { scene, map, events, pricing, interactions, gun, wallet, state, sound, soundStage = null, player, zombies = null, shootables = [], effects = null }: ClawMachineContext): ClawMachineController {
  const sites = feature.sites;
  let site = sites[0];
  let phase: ClawPhase = 'idle'; // 'idle' | 'sweeping' | 'lifting' | 'ready' | 'closed'
  let grab: ClawGrab | null = null; // { number, capsules, paid, t, period, lane, prize, timer }
  let grabsHere = 0; // grabs paid for at this site (sweep speed and plush odds)
  let dryStreak = 0; // consecutive Green/Blue grabs (pityGrabs guarantees a Purple+ capsule)
  let stock = cfg.stock; // grabs left at this site
  let closedReason: ClawClosedReason | null = null; // 'plush' | 'soldOut' while closed
  let nextSite: ClawSite | null = null; // after a plush: where it reopens (picked when he lands)
  let forcePlush = false; // debug: the next grab has a plush in it
  let display: THREE.Group | null = null; // the won gun, in the chute
  let flapTimer = Infinity; // seconds since the prize landed (the flap swings for cfg.show.flapSeconds)
  let lastLane: number | null = null; // the lane the claw was over last tick (a tick sound on each change)
  let attract = 0; // seconds on the idle screen (its lines take turns)
  const show = cfg.show;

  const currentGrab = (): ClawGrab => {
    if (!grab) throw new Error('claw machine: no grab in progress');
    return grab;
  };
  const currentPrize = (): ClawPrizeCapsule => {
    const prize = currentGrab().prize;
    if (!prize) throw new Error('claw machine: no prize to take');
    if (isPlush(prize)) throw new Error('claw machine: the plush is not a gun prize');
    return prize;
  };

  // The machine's own sounds, placed in 3D at the active cabinet via soundStage (with flat distance fallback for unit tests).
  function play(name: string): void {
    if (soundStage) {
      soundStage.play(name, { position: cabinet().position, def: { profile: 'body', maxDistance: show.soundRange } });
      return;
    }
    if (!sound) return;
    const d = player ? player.position.distanceTo(cabinet().position) : 0;
    const volume = Math.max(0, 1 - d / show.soundRange);
    if (volume > 0) sound.play(name, { volume });
  }

  // The live machine hums: an ambience emitter that follows it (game/ambience.js mixes it by distance and walls). Closed or not yet
  // reachable, its zone is none, so it's silent.
  const hum = {
    id: 'claw_hum', kind: 'clawHum', range: show.hum.range, gain: show.hum.gain,
    get zone() { return phase === 'closed' ? null : site.zone; },
    get position() { const p = cabinet().position; return [p.x, p.y, p.z]; },
  };
  if (Array.isArray(map.ambience)) map.ambience.push(hum);

  const cabinet = (): ClawCabinet => site.cabinet;
  const zoneOpen = (s: ClawSite = site): boolean => map.zones[s.zone].open;
  const lanePosition = (): number => sweepPosition(currentGrab().t, currentGrab().period);
  const currentLane = (): number => laneAt(lanePosition());
  const laneU = (position: number): number => {
    const { laneU: us } = cabinet().rig;
    const first = us[0] - (us[1] - us[0]) / 2; // the travel runs from the first lane's outer edge to the last's
    const last = us[us.length - 1] + (us[1] - us[0]) / 2;
    return first + (last - first) * position;
  };

  function showDisplay(id: string): void {
    const { chute } = cabinet().rig;
    const holder = new THREE.Group();
    holder.name = 'clawPrize';
    holder.position.copy(chute.position);
    holder.lookAt(chute.position.x + chute.normal.x, chute.position.y, chute.position.z + chute.normal.z);
    const model = buildWeaponDisplay(weaponsById[id]);
    model.rotation.y = Math.PI / 2; // lying along the tray, its side to you
    model.scale.setScalar(cfg.cabinet.prizeScale);
    holder.add(model);
    scene.add(holder);
    scene.userData.applyMetalSheen?.(holder);
    display = holder;
  }

  function hideDisplay(): void {
    if (!display) return;
    const hidden = display;
    const owned = new Set<{ dispose?: () => void }>();
    hidden.traverse((o) => {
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
    hidden.removeFromParent();
    for (const resource of owned) resource.dispose?.();
    display = null;
  }

  // Another site whose zone is open, at random (null: none). Uniform: easier to reason about and to test.
  function pickSite(): ClawSite | null {
    const options = sites.filter((s) => s !== site && zoneOpen(s));
    return options.length ? options[Math.floor(Math.random() * options.length)] : null;
  }

  // Live at `target` (or restocked where it stands), full stock, ready to pay. Only ever called while not mid-grab.
  function reopen(target: ClawSite | null): void {
    const moved = !!target && target !== site;
    if (moved && target) {
      cabinet().rig.setLive(false);
      cabinet().screen.show({ title: cfg.name, lines: ['', cfg.screen.away, ''], highlight: 1, note: '' });
      site = target;
      cabinet().rig.setLive(true);
    }
    cabinet().rig.reset();
    stock = cfg.stock;
    grabsHere = 0;
    closedReason = null;
    nextSite = null;
    phase = 'idle';
    const area = map.zones[site.zone].label;
    events.emit('clawMoved', { siteId: site.id, area, moved, pa: paLine(pick(moved ? cfg.pa.moved : cfg.pa.restocked), { area }) });
  }

  function close(reason: ClawClosedReason): void {
    phase = 'closed';
    closedReason = reason;
    nextSite = reason === 'plush' ? pickSite() : null; // (after a plush the next site is known now: Sunny will walk there)
    events.emit('clawClosed', { reason, siteId: site.id, nextSiteId: nextSite?.id ?? null, pa: pick(cfg.pa[reason]) });
  }

  function pay(purchase?: InteractionPurchase): void {
    grabsHere += 1;
    stock -= 1;
    const guaranteeHigh = cfg.pityGrabs > 0 && dryStreak >= cfg.pityGrabs;
    const capsules = rollCapsules(prizePool(gun), forcePlush ? 1 : plushChanceFor(grabsHere), Math.random, cfg.lanes, { guaranteeHigh });
    forcePlush = false;
    grab = { number: grabsHere, capsules, paid: purchase?.cost ?? 0, t: 0, period: sweepSeconds(grabsHere), lane: null, prize: null, timer: 0 };
    phase = 'sweeping';
    capsules.forEach((capsule, lane) => cabinet().rig.setCapsule(lane, capsuleColor(capsule)));
    lastLane = null;
    play('clawJingle');
    events.emit('clawGrab', {
      siteId: site.id,
      stock,
      capsules: capsules.map((c) => (!c ? null : isPlush(c) ? { plush: true } : { gunId: c.id, capsule: c.capsule, refurbished: c.refurbished })),
    });
  }

  function drop(reason: 'press' | 'time'): void {
    const g = currentGrab();
    g.lane = currentLane();
    g.prize = g.capsules[g.lane];
    g.timer = 0;
    phase = 'lifting';
    play('clawMotorDown');
    events.emit('clawDrop', { lane: g.lane, gunId: g.prize?.id ?? null, plush: !!g.prize && isPlush(g.prize), reason });
  }

  // The grab is over (prize taken, timed out, or none): ready for the next, or closed once the site is sold out.
  function finish(): void {
    hideDisplay();
    cabinet().rig.reset();
    grab = null;
    if (stock <= 0) close('soldOut');
    else phase = 'idle';
  }

  // A Refurbished take changes a carried gun's mods (setMods cancels a reload or burst), so like the attachment counter it waits
  // while the gun in hand is switching, reloading, bursting or charging.
  function take(): void {
    const g = currentGrab();
    const prize = g.prize;
    if (!prize) throw new Error('claw machine: no prize to take');
    if (isPlush(prize)) throw new Error('claw machine: the plush is not a gun prize');
    const { id } = prize;
    const outcome = takeOutcome(gun, prize); // (checked again now: see the header)
    if (outcome.kind === 'new') {
      gun.give(weaponsById[id]); // (the base gun: a free slot = added, else it replaces the gun in hand; never the loaner rule's Staple Gun)
    } else {
      if (outcome.kind === 'refurbish') {
        const def = gun.defOf(id);
        if (!def) throw new Error(`claw machine: no carried gun "${id}"`);
        gun.setMods(id, withAttachment(def.base, gun.modsFor(id) ?? [], outcome.attachment)); // (other mods, a build included, stay)
        unlockAttachment(gun, outcome.attachment); // owned for the run: refits are free, like a bought one
      }
      const weapon = gun.weaponFor(id);
      if (!weapon) throw new Error(`claw machine: no weapon for "${id}"`);
      weapon.refill(); // (after the attachment: a Jumbo Pack's bigger magazine comes full)
    }
    sound?.play('purchase');
    dryStreak = HIGH_CAPSULES.has(prize.capsule) ? 0 : dryStreak + 1;
    events.emit('clawPrize', { gunId: id, refurbished: outcome.attachment, outcome: outcome.kind });
    finish();
  }

  // Sunny: the money back (exactly what this grab charged, never the shelf price), and out of service.
  function landPlush(): void {
    if (!state.over) wallet.refund(currentGrab().paid);
    play('clawPlush');
    hideDisplay();
    cabinet().rig.reset();
    grab = null;
    close('plush');
    // ...and Sunny makes a run for the next site (picked just now), or walks a lap if there's nowhere else to go.
    sunny.start({ from: site, to: nextSite ?? site, floorOf, onPop: repick });
  }

  // SUNNY (game/features/clawSunny.js): he walks to where the machine will reopen. Popping him re-picks that site, among the other
  // open sites besides his (if there are any), as long as the machine hasn't reopened there already.
  const floorOf = (s: { id: string }): number => cfg.sites.find((x) => x.id === s.id)?.floorY ?? 0;
  function repick(walkingTo: { id: string }): void {
    if (phase !== 'closed' || nextSite !== walkingTo) return;
    const options = sites.filter((s) => s !== site && s !== walkingTo && zoneOpen(s));
    if (options.length) nextSite = options[Math.floor(Math.random() * options.length)];
  }
  const sunny: ClawSunnyController = createClawSunny({ scene, nav: zombies?.nav ?? null, shootables, effects, wallet, state, sound, soundStage, events });

  // The lift, for show: down with the prongs open, grip, up with the capsule swinging, over to the chute, let go.
  function updateLift(dt: number): void {
    const g = currentGrab();
    if (g.lane === null) throw new Error('claw machine: lifting with no lane');
    const lane = g.lane;
    const before = g.timer / cfg.liftSeconds;
    g.timer += dt;
    const f = Math.min(1, g.timer / cfg.liftSeconds);
    const { down, grip, up } = show.lift;
    const { rig } = cabinet();
    const over = rig.laneU[lane];
    const crossed = (at: number): boolean => before < at && f >= at;
    if (f < down) rig.setClaw(over, f / down, 0.3 + 0.7 * (f / down));
    else if (f < grip) {
      const closing = (f - down) / (grip - down);
      if (crossed(down)) play('clawGrab');
      if (closing >= 0.5 && g.prize) rig.carry(lane);
      rig.setClaw(over, 1, 1 - closing);
    } else {
      if (crossed(grip)) play('clawMotorUp');
      // The swing: grows to its worst just past `scare`, then settles over the chute.
      const t = g.timer;
      const fear = Math.max(0, 1 - Math.abs(f - show.wobble.scare) / 0.25);
      const sway = g.prize ? show.wobble.amplitude * (0.35 + fear) * Math.sin(t * show.wobble.hz * Math.PI * 2) * (1 - f) * 2 : 0;
      if (f < up) rig.setClaw(over, 1 - (f - grip) / (up - grip), 0, sway);
      else rig.setClaw(over + (rig.chuteU - over) * ((f - up) / (1 - up)), 0, 0, sway);
    }
    if (f < 1) return;
    const prize = g.prize;
    if (!prize) { finish(); return; }
    if (isPlush(prize)) { landPlush(); return; }
    rig.reset();
    phase = 'ready';
    g.timer = 0;
    showDisplay(prize.id);
    flapTimer = 0;
    play('chuteThunk');
    play('clawWin');
  }

  // --- The screen ---
  function screenText(): ClawScreenText {
    const text = cfg.screen;
    if (!zoneOpen()) return { title: cfg.name, lines: ['', 'CLOSED', ''], note: map.zones[site.zone].label.toUpperCase() };
    if (phase === 'closed') {
      const soldOut = closedReason === 'soldOut';
      return { title: cfg.name, lines: ['', soldOut ? text.soldOut : text.closed, ''], highlight: 1,
        note: soldOut ? text.soldOutNote : text.closedNote, tone: '#ff6b6b' };
    }
    if (phase === 'idle') {
      const price = pricing.priceOf('claw', 'grab');
      const lines = text.attract[Math.floor(attract / show.attractSeconds) % text.attract.length].map((l) => l.replace('{price}', String(price)));
      return { title: cfg.name, lines, highlight: lines.findIndex((l) => l.endsWith(' PTS')), note: `${stock} LEFT · ${text.idle}`,
        tone: pricing.discountOf('claw') > 0 ? '#ffd23f' : '#ff7ac4' };
    }
    const g = currentGrab();
    const lines = g.capsules.map((c) => prizeName(c).toUpperCase());
    const dots = g.capsules.map(capsuleColor);
    if (phase === 'sweeping') {
      return { title: text.sweeping, lines, dots, highlight: currentLane(), note: `${Math.ceil(Math.max(0, cfg.autoDropSeconds - g.t))}`, tone: '#7dffb0' };
    }
    if (phase === 'lifting') return { title: text.lifting, lines, dots, highlight: g.lane, note: '...', tone: '#ffd23f' };
    return { title: text.prize, lines: ['', prizeName(g.prize).toUpperCase(), ''], dots: [null, capsuleColor(g.prize), null], highlight: 1,
      note: `${Math.ceil(Math.max(0, cfg.takeSeconds - g.timer))}`, tone: '#7dffb0' };
  }
  const refreshScreen = (): void => cabinet().screen.show(screenText());

  // --- The three interactions, one per step (only one is ever available, all at the glass front) ---
  const replaces = (): string | null => {
    const prize = grab?.prize;
    if (!prize || isPlush(prize) || gun.owns(prize.id)) return null;
    if (gun.slots.length < 2) return null; // a free slot (with the Courtesy Loaner in hand too, like a wall buy)
    return describeCarried(gun.def, gun.modsFor(gun.def.id) ?? []);
  };
  const grabItem: InteractionItem = {
    label: cfg.name,
    title: `${cfg.name} · Win a gun`,
    get detail() {
      if (phase === 'closed') return '';
      const lucky = cfg.pityGrabs > 0 && dryStreak >= cfg.pityGrabs ? ' · Rare capsule guaranteed' : '';
      return `Three capsules · You choose when to drop · ${stock} left here${lucky}`;
    },
    get blocked() {
      if (state?.machineLockdown) return 'Locked down by Loss Prevention';
      return phase === 'closed' ? 'Out of service · Back next round' : null;
    },
    verb: 'play',
    kind: 'claw', // (the only claw step with a price: the drop and the take are free 'clawAction's)
    id: 'grab',
    get cost() { return pricing.priceOf('claw', 'grab'); },
    get position() { return cabinet().position; },
    available: () => (phase === 'idle' || phase === 'closed') && zoneOpen(),
    use: pay,
  };
  interactions.add(grabItem);
  const dropItem: InteractionItem = {
    get label() { return `Drop the claw · ${prizeName(currentGrab().capsules[currentLane()])}`; },
    get title() { return this.label; },
    get detail() { return currentGrab().capsules.map((c, lane) => `${lane === currentLane() ? '▸ ' : ''}${prizeName(c)}`).join(' · '); },
    verb: 'drop',
    kind: 'clawAction',
    id: 'drop',
    cost: 0,
    priceLabel: '',
    instant: true, // the press IS the drop: no hold
    quiet: true, // (not a purchase)
    get position() { return cabinet().position; },
    available: () => phase === 'sweeping',
    use: () => drop('press'),
  };
  interactions.add(dropItem);
  // The take ticket says what you'd get NOW (takeOutcome), not what was rolled.
  const outcomeName = (): string => {
    const prize = currentPrize();
    const { kind, attachment } = takeOutcome(gun, prize);
    return kind === 'refurbish' ? `${weaponName(prize.id)} + ${attachmentById(attachment).name}` : weaponName(prize.id);
  };
  const takeItem: InteractionItem = {
    get label() { return `${outcomeName()} won`; },
    get title() { return `Take the ${outcomeName()}`; },
    get detail() {
      const prize = currentPrize();
      const { kind, attachment } = takeOutcome(gun, prize);
      if (kind === 'refurbish') return `Refurbished · Refills your ${weaponName(prize.id)} · Fits ${attachmentById(attachment).name} free · Free refits this run`;
      if (kind === 'refill') return 'You have one · Refills it';
      const lost = replaces();
      return lost ? `Replaces your ${lost}` : 'Fills your free slot';
    },
    get blocked() {
      const prize = currentPrize();
      return takeOutcome(gun, prize).kind === 'refurbish' ? gunBusyReason(gun, prize.id) : null;
    },
    verb: 'take',
    kind: 'clawAction',
    id: 'take',
    cost: 0,
    priceLabel: 'Free',
    quiet: true,
    get position() { return cabinet().position; },
    available: () => phase === 'ready',
    use: take,
  };
  interactions.add(takeItem);

  // A closed machine reopens with the round (never mid-grab: it only closes once a grab is over).
  events.on('roundStart', () => {
    if (state.over || phase !== 'closed') return;
    reopen(nextSite ?? pickSite());
  });

  function setUp(): void {
    sunny.reset();
    hideDisplay();
    flapTimer = Infinity;
    lastLane = null;
    attract = 0;
    // A run starts at the first site whose zone is open, else the first site (which waits for its zone). In a whole-mall run
    // no site is open yet, so that is always the first; an arena run starts at the arena's own site.
    const start = sites.find((s) => zoneOpen(s)) ?? sites[0];
    for (const s of sites) {
      s.cabinet.rig.reset();
      s.cabinet.rig.setLive(s === start);
      if (s !== start) s.cabinet.screen.show({ title: cfg.name, lines: ['', cfg.screen.away, ''], highlight: 1, note: '' });
    }
    site = start;
    phase = 'idle';
    grab = null;
    grabsHere = 0;
    dryStreak = 0;
    stock = cfg.stock;
    closedReason = null;
    nextSite = null;
    forcePlush = false;
    refreshScreen();
  }
  setUp();

  return {
    get phase() { return phase; },
    get site() { return site; },
    get grab() { return grab; },
    get stock() { return stock; },
    get nextSite() { return nextSite; },
    get display() { return display; },
    sites,
    /** The lane under the claw right now (null unless sweeping). */
    get lane() { return phase === 'sweeping' ? currentLane() : null; },
    /** For the HUD: where the machine is and what it's doing (open = you can play it now or soon). */
    get status() {
      return { siteId: site.id, zone: site.zone, area: map.zones[site.zone].label, open: zoneOpen() && phase !== 'closed', phase, stock };
    },

    /** Sunny (game/features/clawSunny.js): .active, .target (his shootable), .shaking. */
    sunny,
    /** Debug: the next grab has a plush in one lane. */
    forcePlush() { forcePlush = true; },
    /**
     * Debug: move it now (to `siteId`, or a random other open site), restocked. Refused mid-grab (it never moves during one).
     * Returns the new site, or null.
     */
    moveNow(siteId: string | null = null): ClawSite | null {
      if (phase !== 'idle' && phase !== 'closed') return null;
      const target = siteId ? sites.find((s) => s.id === siteId) : pickSite();
      if (!target || !zoneOpen(target)) return null;
      reopen(target);
      return site;
    },

    // (features only tick while playing and alive: a grab freezes with the game, and death can't pay anyone)
    update(dt) {
      if (state.over) return;
      sunny.update(dt);
      if (phase === 'idle') attract += dt;
      if (phase === 'sweeping') {
        const g = currentGrab();
        g.t += dt;
        cabinet().rig.setClaw(laneU(lanePosition()), 0, 0.3);
        const lane = currentLane();
        if (lane !== lastLane) { if (lastLane !== null) play('clawTick'); lastLane = lane; } // a tick into each lane: something to time against
        if (g.t >= cfg.autoDropSeconds) drop('time');
      } else if (phase === 'lifting') {
        updateLift(dt);
      } else if (phase === 'ready') {
        const g = currentGrab();
        g.timer += dt;
        if (g.timer >= cfg.takeSeconds) finish(); // (no refund: you won it and walked away)
      }
      if (flapTimer < show.flapSeconds) { // the flap swings out as the prize lands, and back
        flapTimer += dt;
        cabinet().rig.setFlap(flapTimer >= show.flapSeconds ? 0 : Math.sin(Math.PI * flapTimer / show.flapSeconds)); // (exactly shut at the end)
      }
      refreshScreen();
    },

    // Save & Quit (game/saveGame.ts): where the machine stands and how much stock it has left. (A closed machine reopens at
    // 'roundStart', before the save is taken, so a save never holds a closed one; a grab under way is not kept.)
    serialize() {
      // A grab under way is not kept, so the save holds the machine as it was before it: that grab back in stock, and what it
      // charged to be handed back on a load (`refund`; the wallet's own save already has it spent), plus any spent tokens.
      if (grab) {
        return { siteId: site.id, grabsHere: grabsHere - 1, dryStreak, stock: stock + 1, refund: grab.paid };
      }
      return { siteId: site.id, grabsHere, dryStreak, stock };
    },
    restore(data) {
      setUp();
      const target = sites.find((s) => s.id === data.siteId);
      if (target && target !== site) {
        cabinet().rig.setLive(false);
        cabinet().screen.show({ title: cfg.name, lines: ['', cfg.screen.away, ''], highlight: 1, note: '' });
        site = target;
        cabinet().rig.setLive(true);
      }
      grabsHere = data.grabsHere;
      dryStreak = data.dryStreak ?? 0;
      stock = data.stock;
      const refund = data.refund ?? 0;
      if (refund > 0) wallet.refund(refund); // (the grab the save dropped: see serialize)
      // A save taken while the site's last grab was under way holds a sold-out machine (the grab itself is not kept): out of
      // service until the next round, as it would have been once that grab was over. (Never open with nothing left.)
      if (stock <= 0) {
        phase = 'closed';
        closedReason = 'soldOut';
      }
      refreshScreen();
    },

    reset: setUp,
  };
}
