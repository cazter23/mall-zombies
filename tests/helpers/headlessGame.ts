// A REAL game (game/createGame.ts) running in Node: real input, map, player, guns, zombies, rounds,
// points and buyables. Only the browser parts are stand-ins: the HUD and sound record what they were
// asked to do, the viewmodel (the gun drawn in your hands) does nothing, and <canvas> is a no-op.
//
//   const t = headlessGame()
//   t.g            the game (createGame's return value)
//   t.tick(n)      n fixed ticks
//   t.press(code, ticks)  hold a key/button for `ticks` ticks (a fresh press, like a real one)
//   t.standAt(x, z, yawDeg, pitch)  put the player somewhere, looking somewhere
//   t.hud.calls    [name, ...args] for every HUD call; t.sounds = sound names played
import * as THREE from 'three';
import { feel } from '../../src/config/feel.ts';
import type {
  CreateGameOptions,
  GameDeathState,
  GameHud,
  GameInstance,
  GameRunSummary,
  GameSound,
  GameViewmodel,
} from '../../src/game/createGame.ts';
import type { Input as InputClass } from '../../src/core/input.ts';
import type { ClawStatus } from '../../src/game/features/clawMachine.ts';
import type { KioskStatus } from '../../src/game/features/kiosk.ts';
import type { EquipmentStatus } from '../../src/game/equipment.ts';
import type { InteractionPrompt } from '../../src/game/interactions.ts';

// Browser globals the game touches: <canvas> (map textures) and event listeners (core/input.ts).
type CanvasContextShim = Record<PropertyKey, unknown>;
type GlobalBrowserShims = {
  document?: {
    createElement?: () => { width: number; height: number; getContext: () => CanvasContextShim };
    addEventListener?: (...args: unknown[]) => void;
    [key: string]: unknown;
  };
  window?: {
    addEventListener?: (...args: unknown[]) => void;
    [key: string]: unknown;
  };
};

const noop = (): void => {};
const ctx: CanvasContextShim = new Proxy<CanvasContextShim>({}, {
  get: (target, key) => (key in target ? target[key] : (target[key] = () => ctx)),
  set: (target, key, value) => { target[key] = value; return true; },
});
const globals = globalThis as unknown as GlobalBrowserShims;
globals.document ??= {};
globals.document.createElement ??= () => ({ width: 0, height: 0, getContext: () => ctx });
globals.document.addEventListener ??= noop;
globals.window ??= { addEventListener: noop };

const { createGame } = await import('../../src/game/createGame.ts');
const { createEffects } = await import('../../src/fx/effects.ts');
const { createContactShadows } = await import('../../src/fx/contactShadows.ts');
const { createPowerUpView } = await import('../../src/fx/powerUpView.ts');
const { createClosingKeyView } = await import('../../src/fx/closingKeyView.ts');
const { PRICE_CATEGORIES } = await import('../../src/game/pricing.ts');
const { Input } = await import('../../src/core/input.ts');

export const dt: number = 1 / feel.simulation.tickRate;

export type HudCall = [string, ...unknown[]];

export interface HudRecorder extends GameHud {
  readonly calls: HudCall[];
}

export interface HeadlessSound extends GameSound {
  play(name: string | undefined): null;
  unlock(): void;
}

export type HeadlessGameOptions = Partial<CreateGameOptions>;

export interface HeadlessGameRun {
  g: GameInstance;
  hud: HudRecorder;
  sounds: Array<string | undefined>;
  input: InputClass;
  tick(n?: number): void;
  press(code: string, ticks?: number): void;
  standAt(x: number, z: number, yawDeg?: number, pitch?: number): void;
}

export interface GameSnapshot {
  over: boolean;
  death: GameDeathState;
  won: boolean;
  winPending: boolean;
  winSummary: Readonly<GameRunSummary> | null;
  overtimeFrom: number | null;
  closing: {
    checklist: Array<[string, boolean, number | null]>;
    keys: string[];
    pickups: Array<[string, ...number[]]>;
    markers: string[];
    validated: boolean;
    closingRound: number | null;
    lastCustomerDefeated: boolean;
    readyToLeave: boolean;
  };
  points: number;
  totalEarned: number;
  totalSpent: number;
  powerUps: {
    progress: number;
    drops: number;
    pickup: string | null;
    lastWasJackpot: boolean;
    effects: string[];
  };
  round: number;
  started: boolean;
  zones: Record<string, boolean>;
  doors: Array<[string, boolean]>;
  guns: string[];
  inHand: string;
  wardrobe: GameInstance['wardrobe']['status'];
  secondChance: GameInstance['secondChance']['status'];
  mods: string[][];
  ammo: [number, number];
  health: number;
  armour: readonly number[];
  stats: Record<string, unknown>;
  runStats: {
    kills: number;
    headshotKills: number;
    meleeKills: number;
    shots: number;
    hits: number;
    time: number;
  };
  zombies: number;
  zombiesInWorld: number;
  features: Array<string | undefined>;
  clawMachine: (ClawStatus & { grab: boolean; display: boolean }) | null;
  equipment: EquipmentStatus & { thrown: number; inAir: number };
  kiosk: KioskStatus | null;
  interactPrompt: InteractionPrompt | null;
  reloading: boolean;
  discounts: number[];
  position: number[];
  yaw: number;
}

// Records every call; every method exists and returns undefined.
function recorder(): HudRecorder {
  const calls: HudCall[] = [];
  const proxy = new Proxy<Record<PropertyKey, unknown>>({}, {
    get: (_t, name) => (name === 'calls' ? calls : (...args: unknown[]) => {
      if (typeof name === 'string') calls.push([name, ...args]);
    }),
  });
  return proxy as unknown as HudRecorder;
}

export function headlessGame(options: HeadlessGameOptions = {}): HeadlessGameRun {
  const hud = recorder();
  const sounds: Array<string | undefined> = [];
  const sound: HeadlessSound = { play: (name) => { sounds.push(name); return null; }, unlock: noop };
  const viewmodel: GameViewmodel = {
    fire: noop, dryFire: noop, jolt: noop, reset: noop,
    getMuzzleWorldPosition: (out) => out.set(0, 1.5, 0),
  };
  const input = new Input({});
  const g = createGame({
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    input,
    hud,
    sound,
    viewmodel,
    views: { createEffects, createContactShadows, createPowerUpView, createClosingKeyView },
    ...options,
  });
  g.state.forceRun = true; // play without pointer lock
  const tick = (n = 1): void => { for (let i = 0; i < n; i++) g.update(dt); };
  return {
    g,
    hud,
    sounds,
    input,
    tick,
    press(code: string, ticks = 1): void {
      input.pressed.add(code);
      input.held.add(code);
      tick(ticks);
      input.held.delete(code);
    },
    standAt(x: number, z: number, yawDeg = 0, pitch = 0): void {
      g.player.teleport({ position: new THREE.Vector3(x, 0, z), yaw: (yawDeg * Math.PI) / 180 });
      g.player.pitch = pitch;
      tick(1);
    },
  };
}

/** What a run "is": everything Play again must put back. Two equal snapshots = the same game state. */
export function snapshot(g: GameInstance): GameSnapshot {
  const round = (n: number): number => Math.round(n * 1000) / 1000;
  const claw = g.features.instanceOf('clawMachine');
  const kiosk = g.features.instanceOf('kiosk');
  return {
    over: g.state.over,
    death: { ...g.death },
    // The win: both flags, the frozen win summary and the first overtime round.
    won: g.state.won,
    winPending: g.state.winPending,
    winSummary: g.winSummary,
    overtimeFrom: g.overtimeFrom,
    // Closing Time: every line (ticked, its count once its key is held), the keys held and the keys on the floor.
    closing: {
      checklist: g.closing.checklist.map(({ bossId, done, count }) => [bossId, done, count ?? null]),
      keys: g.closing.checklist.filter(({ bossId }) => g.closing.hasKey(bossId)).map(({ bossId }) => bossId),
      pickups: g.closing.pickups.map(({ bossId, position }) => [bossId, ...position.toArray().map(round)]),
      markers: Object.keys(g.closing.markers),
      validated: g.closing.validated,
      closingRound: g.closing.closingRound,
      lastCustomerDefeated: g.closing.lastCustomerDefeated,
      readyToLeave: g.closing.readyToLeave,
    },
    points: g.wallet.points,
    totalEarned: g.wallet.totalEarned,
    totalSpent: g.wallet.totalSpent,
    powerUps: {
      progress: round(g.powerUps.progress), drops: g.powerUps.dropsThisRound,
      pickup: g.powerUps.pickup?.id ?? null, lastWasJackpot: g.powerUps.lastWasJackpot,
      effects: g.powerUps.effects.map((e) => e.id),
    },
    round: g.rounds.round,
    started: g.rounds.started,
    zones: Object.fromEntries(Object.entries(g.map.zones).map(([id, z]) => [id, z.open])),
    doors: g.map.doors.map((d) => [d.id, d.isOpen]),
    guns: g.gun.slots,
    inHand: g.gun.def.id,
    wardrobe: g.wardrobe.status,
    secondChance: g.secondChance.status, // (the one self-revive: not held, and buyable again)
    mods: g.gun.slots.map((id) => g.gun.modsFor(id)?.map((m) => m.id) ?? []),
    ammo: [g.gun.weapon.magazine, g.gun.weapon.reserve],
    health: round(g.health.fraction),
    armour: g.health.armour,
    // Every field of the stats object (a stray one left by a perk would show up here too).
    stats: Object.fromEntries(Object.entries(g.stats).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v])),
    runStats: {
      kills: g.runStats.kills, headshotKills: g.runStats.headshotKills, meleeKills: g.runStats.meleeKills,
      shots: g.runStats.shotsFired, hits: g.runStats.shotsHit, time: round(g.runStats.timeAlive),
    },
    zombies: g.shootables.length,
    zombiesInWorld: g.zombies.zombies.length,
    features: g.features.list.map(({ feature }) => feature.name),
    // GRAB-A-GUN: where it is, what it's doing, and whether a grab or a prize in the chute is left over.
    clawMachine: claw ? { ...claw.status, grab: !!claw.grab, display: !!claw.display } : null,
    // Kiosk Kevin's equipment: both pockets, whether a throw is under way, and anything thrown still out.
    equipment: { ...g.equipment.status, thrown: g.equipment.live.length, inAir: g.throwables.list.length },
    kiosk: kiosk?.status ?? null,
    interactPrompt: g.interactions.prompt,
    reloading: g.gun.weapon.isReloading,
    discounts: PRICE_CATEGORIES.map((c) => g.pricing.discountOf(c)),
    position: g.player.position.toArray().map(round),
    yaw: round(g.player.yaw),
  };
}
