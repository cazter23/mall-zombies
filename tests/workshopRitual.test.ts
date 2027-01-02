// The Build-A-Blaster ritual in the real game (game/features/workshopRitual.js): handing a gun over, the Courtesy Loaner, the gauge,
// kills speeding it up, the maximum time, the gun coming back by itself, and the Returns Chute taking its zombies from the round's budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, snapshot } from './helpers/headlessGame.ts';
import { LAYOUT } from '../src/maps/mall/mall.ts';
import { weapons } from '../src/config/weapons.ts';
import { workshopRitual as cfg, buildOf, qualityFor } from '../src/config/workshop.ts';
import { economy, zombieCountForRound } from '../src/config/economy.ts';
import { withTier } from '../src/weapons/upgrades.ts';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import type { HeadlessGameRun } from './helpers/headlessGame.ts';

interface RoomRect { minX: number; maxX: number; minZ: number; maxZ: number }
interface BenchFeature {
  kind: string;
  position: THREE.Vector3;
  stations: {
    rooms: RoomRect[];
    path: THREE.Vector3[];
    lever: { x: number; y: number; z: number };
    booth: { x: number; y: number; z: number };
    chute: Array<{ position: THREE.Vector3 }>;
  };
}
type WorkshopMap = GameMap & {
  dispose: () => void;
  areaUnlocks: { openAll: () => void };
  zones: Record<string, { open: boolean }>;
  features: Array<{ kind: string; position?: THREE.Vector3; stations?: BenchFeature['stations'] }>;
};
interface RitualStatus {
  kills: number;
  secondsLeft: number;
  quality: { id: string };
  next: { id: string } | null;
}
interface RitualHandle {
  phase: string;
  steering: boolean;
  status: RitualStatus | null;
  form: { cost: number; canAfford: boolean; shortfall: number } | null;
  choose: (stuffing: string, heart: string) => void;
  finishNow: () => void;
}
type BurnZombie = Zombie & {
  dropHeight: number;
  applyBurn: (damage: number, duration: number, tick: number) => void;
  respawnAt: (position: THREE.Vector3, yaw: number) => void;
};

const Y = LAYOUT.hallway.height + .3;
const mapOf = (g: GameInstance) => g.map as WorkshopMap;
const promptOf = (g: GameInstance) => g.interactions.prompt;

import type { WeaponDefinition } from '../src/weapons/gunStats.ts';
function fixture({ guns = [weapons.nailGun], points = 10000, liveRounds = false }: { guns?: WeaponDefinition[]; points?: number; liveRounds?: boolean } = {}) {
  const t = headlessGame(), { g } = t;
  const map = mapOf(g);
  t.tick();
  if (!liveRounds) g.rounds.update = () => {};
  g.zombies.clear();
  map.areaUnlocks.openAll();
  g.health.invulnerable = true;
  for (const def of guns) g.gun.give(def);
  t.tick(50);
  g.wallet.earn(points);
  const bench = map.features.find((f) => f.kind === 'workshop') as unknown as BenchFeature;
  const ritual = (g.features.list.find((f) => f.feature.kind === 'workshop')!.instance as { ritual: RitualHandle }).ritual;
  const face = (spot: { y: number }, x: number, z: number, yaw: number) => {
    g.player.teleport({ position: new THREE.Vector3(x, spot.y - (spot.y - Y), z), yaw });
    g.player.pitch = 0;
    t.tick();
  };
  const hold = () => { t.press('KeyF', 20); t.tick(); };
  return {
    ...t, map, bench, ritual,
    /** Stand at the bench and hold interact. */
    atBench() { face(bench.position, bench.position.x, bench.position.z - 1, Math.PI); },
    /** Hold interact at the bench: the order form opens. */
    openForm() { this.atBench(); hold(); },
    /** A real order: form filled with this, opened at the bench, confirmed. */
    startRitual(stuffing = 'smoothie', heart = 'headshot') { ritual.choose(stuffing, heart); this.openForm(); t.press('KeyF'); t.tick(); },
    finish() { ritual.finishNow(); t.tick(); },
    /** Stand by the lever (scenery now: a spot in the hall). */
    atLever() { const s = bench.stations.lever; face(s, s.x - 1, s.z, -Math.PI / 2); },
    atBooth() { const s = bench.stations.booth; face(s, s.x - 1, s.z, -Math.PI / 2); },
    /** Wait for it to come back; if it waits at the booth (it would cost you a gun), collect it there. */
    collect() { t.tick(Math.ceil(cfg.catchUpSeconds * 60) + 3); if (ritual.phase === 'ready') { this.atBooth(); hold(); } },
    away() { g.player.teleport({ position: new THREE.Vector3(0, 0, 12), yaw: 0 }); t.tick(); },
    /** A zombie dying at a spot (killed by a hazard, like any non-gun kill). */
    killAt(x: number, y: number, z: number) {
      const zombie = g.zombies.spawn('shopper', new THREE.Vector3(x, 0, z))!;
      zombie.position.y = y; zombie.setState('chasing');
      zombie.takeHit({ damage: zombie.health + 1, part: 'body', source: 'hazard' });
      return zombie;
    },
  };
}

test('the bench charges the live price, takes the gun in hand and brings up your other gun', () => {
  const t = fixture({ guns: [weapons.nailGun] }), { g, map, ritual } = t;
  assert.deepEqual(g.gun.slots, ['stapleGun', 'nailGun']);
  ritual.choose('smoothie', 'headshot');
  t.atBench();
  assert.equal(promptOf(g)?.id, 'orderForm');
  assert.equal(promptOf(g)!.priceLabel, economy.upgrades.workshop.ritual.toLocaleString('en-US'), 'the ticket shows the price');
  const before = g.wallet.points;
  let started: GameEventMap['ritualStart'] | null = null;
  g.events.on('ritualStart', (e) => { started = e; });
  t.press('KeyF', 20);
  assert.equal(g.wallet.points, before, 'opening the form is free');
  assert.equal(ritual.form!.cost, economy.upgrades.workshop.ritual);
  t.press('KeyF'); t.tick();
  assert.equal(g.wallet.points, before - economy.upgrades.workshop.ritual);
  assert.equal(ritual.phase, 'running');
  assert.deepEqual(g.gun.slots, ['stapleGun']);
  assert.equal(g.gun.def.id, 'stapleGun');
  assert.equal(g.gun.isLoaner, false, 'no loaner for a player with a second gun');
  assert.equal(g.gun.away!.def.id, 'nailGun');
  assert.equal(started!.gunId, 'nailGun');
  assert.equal(started!.loaner, false);
  map.dispose();
});

test('a player with one gun gets the Courtesy Loaner, cannot upgrade it, and it goes back at collection', () => {
  const t = fixture({ guns: [] }), { g, map, ritual } = t;
  const startingGun = g.gun.weapon;
  t.startRitual();
  assert.equal(ritual.phase, 'running');
  assert.deepEqual(g.gun.slots, ['stapleGun'], 'lent a Staple Gun');
  assert.equal(g.gun.isLoaner, true);
  assert.equal(g.gun.def.name, cfg.loaner.name);
  assert.notEqual(g.gun.weapon, startingGun, 'the loaner is its own gun');
  t.tick(30);
  assert.equal(g.gun.isSwitching, false);
  // Nothing can be bought for it.
  const desk = map.features.find((f) => f.kind === 'upgradeDesk')!;
  g.player.teleport({ position: new THREE.Vector3(desk.position!.x, 0, desk.position!.z - 1), yaw: Math.PI }); t.tick();
  assert.notEqual(promptOf(g)?.kind, 'tier', 'no warranty on a loaner');
  t.finish();
  assert.equal(ritual.phase, 'ready');
  t.collect();
  assert.equal(ritual.phase, 'idle');
  assert.deepEqual(g.gun.slots, ['stapleGun']);
  assert.equal(g.gun.isLoaner, false);
  assert.equal(g.gun.weapon, startingGun, 'your own gun came back');
  assert.ok(buildOf(g.gun.modsFor('stapleGun') ?? []));
  assert.equal(g.gun.def.name, weapons.stapleGun.name);
  map.dispose();
});

test('kills fill the gauge only in the room, and the kill count sets the quality', () => {
  const t = fixture(), { g, map, ritual, bench } = t;
  t.startRitual();
  const hall = bench.stations.rooms[1], shop = bench.stations.rooms[0];
  const [x, z] = [(hall.minX + hall.maxX) / 2 + 5, hall.maxZ - 1];
  t.killAt(0, 0, 4); // downstairs in the hallway, under the slab
  t.killAt(0, Y, 2); // on the Promenade
  assert.equal(ritual.status!.kills, 0, 'kills outside the room do not count');
  t.killAt(x, Y, z);
  t.killAt((shop.minX + shop.maxX) / 2, Y, 8); // the storefront is part of the room
  assert.equal(ritual.status!.kills, 2);
  for (let i = 0; i < 8; i++) t.killAt(x, Y, z);
  assert.equal(ritual.status!.kills, 10);
  assert.equal(ritual.status!.quality.id, 'extraStuffed');
  assert.equal(ritual.status!.next!.id, 'overstuffed');
  t.finish();
  t.killAt(x, Y, z);
  assert.equal(ritual.status!.kills, 10, 'the tank is sealed once the ritual ends');
  t.collect();
  const build = buildOf(g.gun.modsFor('nailGun') ?? [])!;
  assert.equal(typeof build.name, 'string');
  assert.deepEqual({ ...build, name: undefined }, { name: undefined, stuffing: 'smoothie', heart: 'headshot', quality: 'extraStuffed', kills: 10, confirmed: 0 });
  map.dispose();
});

test('quality thresholds run Understuffed, Regular, Extra Stuffed, Overstuffed', () => {
  assert.deepEqual([0, 3, 4, 8, 9, 14, 15, 40].map((k) => qualityFor(k).id), ['understuffed', 'understuffed', 'regular', 'regular',
    'extraStuffed', 'extraStuffed', 'overstuffed', 'overstuffed']);
  assert.deepEqual(cfg.qualities.map((q) => q.minKills), [0, 4, 9, 15]);
  assert.equal(cfg.maxSeconds, 30);
});

test('the maximum time ends it, and the gun comes back to you by itself, even on the other side of the mall', () => {
  const t = fixture(), { g, map, ritual, tick } = t;
  t.startRitual();
  let ready: GameEventMap['ritualReady'] | null = null;
  let collected: GameEventMap['ritualCollect'] | null = null;
  g.events.on('ritualReady', (e) => { ready = e; });
  g.events.on('ritualCollect', (e) => { collected = e; });
  t.away();
  assert.equal(ritual.phase, 'running', 'doors stay open: leaving does not stop it');
  tick(Math.ceil(cfg.maxSeconds * 60));
  assert.equal(ritual.phase, 'ready');
  assert.equal(ready!.reason, 'time');
  assert.equal(ready!.quality.id, 'understuffed');
  assert.deepEqual(g.gun.slots, ['stapleGun'], 'still on its way');
  tick(Math.ceil(cfg.catchUpSeconds * 60) + 3);
  assert.equal(ritual.phase, 'idle');
  assert.ok(collected, 'collected without going back');
  t.tick(30);
  assert.equal(g.gun.def.id, 'nailGun', 'and in your hand');
  map.dispose();
});

test('the conveyor carries the gun through every stage and it reaches the end of the belt', () => {
  const t = fixture(), { g, map, ritual, bench, tick } = t;
  const scene = g.features.context.scene as THREE.Scene;
  t.startRitual();
  const gunOnBelt = scene.getObjectByName('ritualGun')!;
  assert.ok(gunOnBelt, 'the gun is on the conveyor');
  assert.ok(gunOnBelt.position.distanceTo(bench.stations.path[0]) < .1);
  const stages: string[] = [];
  g.events.on('ritualStage', ({ stage }) => stages.push(stage.id));
  tick(Math.ceil(cfg.maxSeconds * 30));
  const middle = gunOnBelt.position.clone();
  assert.ok(middle.distanceTo(bench.stations.path[0]) > 2, 'it moved along the belt');
  tick(Math.ceil(cfg.maxSeconds * 30) + 2);
  assert.deepEqual(stages, cfg.stages.slice(1).map((s) => s.id));
  tick(Math.ceil(cfg.catchUpSeconds * 60) - 4);
  assert.ok(gunOnBelt.position.distanceTo(bench.stations.path.at(-1)!) < .3, 'over the lane to the booth');
  tick(8);
  assert.equal(scene.getObjectByName('ritualGun'), undefined, 'gone once it is back in your hands');
  assert.ok(ritual.status === null);
  map.dispose();
});

test('a busy room finishes it sooner: each kill in the room takes time off the clock', () => {
  const t = fixture(), { map, ritual, bench } = t;
  t.startRitual();
  const left = ritual.status!.secondsLeft;
  const hall = bench.stations.rooms[1];
  for (let i = 0; i < 5; i++) t.killAt((hall.minX + hall.maxX) / 2 + 5, Y, hall.maxZ - 1);
  assert.ok(Math.abs(left - ritual.status!.secondsLeft - 5 * cfg.secondsPerKill) < .05, `${left} -> ${ritual.status!.secondsLeft}`);
  t.killAt(0, Y, 2); // outside: no help
  assert.ok(Math.abs(left - ritual.status!.secondsLeft - 5 * cfg.secondsPerKill) < .05);
  for (let i = 0; i < 40 && ritual.phase === 'running'; i++) t.killAt((hall.minX + hall.maxX) / 2 + 5, Y, hall.maxZ - 1);
  t.tick();
  assert.equal(ritual.phase, 'ready', 'enough kills finish it outright');
  assert.ok(ritual.status!.kills >= cfg.qualities.at(-1)!.minKills, 'and a room that busy is Overstuffed by then');
  map.dispose();
});

test('the bench takes one gun at a time, and the booth only asks when taking the gun would cost you one', () => {
  const t = fixture(), { g, map } = t;
  const lever = (map.features.find((f) => f.kind === 'workshop') as unknown as BenchFeature).stations.lever;
  g.player.teleport({ position: new THREE.Vector3(lever.x - 1, Y, lever.z), yaw: -Math.PI / 2 }); t.tick();
  assert.equal(promptOf(g), null, 'the lever is scenery now');
  t.atBooth();
  assert.equal(promptOf(g), null, 'nothing to collect before a ritual');
  t.startRitual();
  t.atBench();
  assert.equal(promptOf(g), null, 'the bench is busy');
  t.finish();
  t.atBench();
  assert.equal(promptOf(g), null, 'still busy until it is back');
  t.atBooth();
  t.tick(Math.ceil(cfg.catchUpSeconds * 60) + 3);
  assert.equal(t.ritual.phase, 'idle', 'it came back without a prompt');
  t.tick(30);
  t.atBench();
  assert.equal(promptOf(g)?.id, 'orderForm', 'free again');
  assert.match(promptOf(g)!.title!, /Re-stuff/, 'and this gun now has a build');
  map.dispose();
});

test('a player who cannot afford it can still look, gets a refusal, and can order once they can', () => {
  const t = fixture({ points: 0 }), { g, map, ritual } = t;
  g.wallet.spend(g.wallet.points);
  t.openForm();
  assert.ok(ritual.form, 'the form opens anyway');
  assert.equal(ritual.form.canAfford, false);
  assert.equal(ritual.form.shortfall, economy.upgrades.workshop.ritual);
  t.press('KeyF'); t.tick();
  assert.equal(ritual.phase, 'idle', 'no points, no ritual');
  assert.ok(ritual.form, 'the form stays open');
  assert.ok(t.sounds.includes('denied'));
  g.wallet.earn(economy.upgrades.workshop.ritual);
  t.press('KeyF'); t.tick();
  assert.equal(ritual.phase, 'running');
  assert.equal(g.wallet.points, 0);
  t.finish();
  t.collect();
  assert.equal(g.wallet.points, 0, 'getting it back costs nothing');
  map.dispose();
});

test('a bench discount reaches the ritual price', () => {
  const t = fixture(), { g, map } = t;
  g.pricing.setDiscount('workshop', .5);
  t.ritual.choose('smoothie', 'headshot');
  t.openForm();
  assert.equal(t.ritual.form!.cost, g.pricing.priceOf('workshop', 'ritual'));
  assert.ok(t.ritual.form!.cost < economy.upgrades.workshop.ritual);
  map.dispose();
});

test('gun purchases mid-ritual: the finished gun takes the loaner, a free slot, a bought copy, or the gun in hand', () => {
  // Loaner + a bought gun: the build replaces the loaner.
  let t = fixture({ guns: [] }), { g, map } = t;
  t.startRitual(); t.tick(30);
  g.gun.give(weapons.nailGun); t.tick(30);
  assert.deepEqual(g.gun.slots, ['stapleGun', 'nailGun']);
  t.finish(); t.collect(); t.tick(30);
  assert.deepEqual([...g.gun.slots].sort(), ['nailGun', 'stapleGun']);
  assert.equal(g.gun.def.id, 'stapleGun', 'the finished gun comes up in your hand');
  assert.ok(buildOf(g.gun.modsFor('stapleGun') ?? []));
  assert.equal(g.gun.isLoaner, false);
  map.dispose();

  // Two guns, one handed over, one bought: a full loadout, so the gun in hand goes (the same rule as a wall buy).
  t = fixture({ guns: [weapons.nailGun] }); ({ g, map } = t);
  t.startRitual(); t.tick(30);
  g.gun.give(weapons.foamDartBlaster); t.tick(30);
  assert.deepEqual(g.gun.slots, ['stapleGun', 'foamDartBlaster']);
  t.finish();
  let waiting: GameEventMap['ritualWaiting'] | null = null;
  g.events.on('ritualWaiting', (e) => { waiting = e; });
  t.tick(Math.ceil(cfg.catchUpSeconds * 60) + 3 + 60);
  assert.equal(t.ritual.phase, 'ready', 'it would cost you a gun, so it waits at the booth');
  assert.match(waiting!.pa.text, /Foam Dart Blaster/, 'and the PA says why');
  t.atBooth();
  assert.match(promptOf(g)!.detail!, /Replaces your Foam Dart Blaster/, 'the ticket warns you first');
  t.press('KeyF', 20); t.tick(30);
  assert.deepEqual([...g.gun.slots].sort(), ['nailGun', 'stapleGun'], 'the Foam Dart Blaster was in hand, so it went');
  assert.equal(g.gun.def.id, 'nailGun');
  map.dispose();

  // Bought the same gun again: the finished gun replaces the copy, never two of one gun.
  t = fixture({ guns: [weapons.nailGun] }); ({ g, map } = t);
  t.startRitual(); t.tick(30);
  g.gun.give(weapons.nailGun); t.tick(30);
  assert.deepEqual(g.gun.slots, ['stapleGun', 'nailGun']);
  t.finish(); t.collect(); t.tick(30);
  assert.deepEqual([...g.gun.slots].sort(), ['nailGun', 'stapleGun']);
  assert.ok(buildOf(g.gun.modsFor('nailGun') ?? []), 'the finished one, not the copy');
  map.dispose();
});

test('a loaner replaced by a bought gun does not cost you anything at collection', () => {
  const t = fixture({ guns: [] }), { g, map } = t;
  t.startRitual(); t.tick(30);
  g.gun.give(weapons.nailGun); t.tick(30);
  g.gun.give(weapons.foamDartBlaster); t.tick(30); // hand is the nail gun; the loaner stays in the other slot
  assert.deepEqual(g.gun.slots, ['stapleGun', 'foamDartBlaster']);
  assert.equal(g.gun.def.id, 'foamDartBlaster');
  t.finish(); t.collect(); t.tick(30);
  assert.deepEqual([...g.gun.slots].sort(), ['foamDartBlaster', 'stapleGun']);
  assert.equal(g.gun.isLoaner, false);
  assert.equal(g.gun.def.id, 'stapleGun');
  assert.equal(g.gun.def.name, weapons.stapleGun.name, 'your own Staple Gun, not the loaner');
  map.dispose();
});

test('upgrades stay on the gun while it is away, and it comes back loaded with its reserve untouched', () => {
  const t = fixture({ guns: [weapons.nailGun] }), { g, map } = t;
  const mods = withTier(weapons.nailGun, [], 'deluxe');
  g.gun.setMods('nailGun', mods);
  g.gun.weapon.magazine = 3;
  const reserve = g.gun.weapon.reserve;
  t.startRitual();
  t.finish();
  t.collect(); t.tick(30);
  assert.equal(g.gun.def.id, 'nailGun');
  assert.deepEqual((g.gun.modsFor('nailGun') ?? []).map((m) => m.id), ['tier', 'build']);
  assert.equal(g.gun.weapon.magazine, g.gun.def.magazineSize);
  assert.equal(g.gun.weapon.reserve, reserve);
  map.dispose();
});

test('Play again mid-ritual: nothing survives, and the game equals a fresh one', () => {
  for (const finish of [false, true]) {
    const t = fixture({ guns: [] }), { g, map, ritual } = t;
    const scene = g.features.context.scene as THREE.Scene;
    t.startRitual();
    if (finish) t.finish();
    g.resetRun();
    t.tick();
    assert.equal(ritual.phase, 'idle');
    assert.equal(ritual.status, null);
    assert.equal(g.gun.away, null);
    assert.equal(g.gun.isLoaner, false);
    assert.deepEqual(g.gun.slots, ['stapleGun']);
    assert.equal(scene.getObjectByName('ritualGun'), undefined);
    assert.equal(buildOf(g.gun.modsFor('stapleGun') ?? []), null);
    map.dispose();
  }
});

test('dying mid-ritual: the ritual stops with the run, and Play again starts clean', () => {
  const t = fixture({ guns: [] }), { g, map, ritual } = t;
  t.startRitual();
  g.health.invulnerable = false;
  g.health.takeDamage(1e6);
  assert.equal(g.state.over, true);
  const elapsed = ritual.status!.secondsLeft;
  t.tick(120);
  assert.equal(ritual.status!.secondsLeft, elapsed, 'the clock stops at death');
  g.resetRun();
  t.tick();
  assert.equal(ritual.phase, 'idle');
  assert.deepEqual(g.gun.slots, ['stapleGun']);
  const fresh = headlessGame();
  assert.deepEqual(snapshot(g).guns, snapshot(fresh.g).guns);
  map.dispose(); mapOf(fresh.g).dispose();
});

test('the Returns Chute: spawns steer to it only while a ritual runs and you are in the room', () => {
  const t = fixture(), { g, map, ritual, bench } = t;
  const chutes = bench.stations.chute.map((c) => c.position);
  const atChute = (z: Zombie) => chutes.some((p) => Math.hypot(p.x - z.position.x, p.z - z.position.z) < .01) && z.position.y === Y;
  // No ritual: never.
  g.player.teleport({ position: new THREE.Vector3(1, Y, 14), yaw: 0 }); t.tick();
  for (let i = 0; i < 12; i++) { const z = g.zombies.spawn()!; assert.ok(z); assert.equal(atChute(z), false); g.zombies.clear(); t.tick(); }
  t.startRitual();
  g.player.teleport({ position: new THREE.Vector3(1, Y, 14), yaw: 0 }); t.tick();
  for (let i = 0; i < 6; i++) { const z = g.zombies.spawn()!; assert.ok(atChute(z), `spawned at ${z.position.toArray()}`); g.zombies.clear(); t.tick(); }
  // Left the room: back to normal, and it comes back with you.
  g.player.teleport({ position: new THREE.Vector3(14, Y, 2), yaw: 0 }); t.tick();
  for (let i = 0; i < 12; i++) { const z = g.zombies.spawn()!; assert.equal(atChute(z), false); g.zombies.clear(); t.tick(); }
  g.player.teleport({ position: new THREE.Vector3(1, Y, 14), yaw: 0 }); t.tick();
  assert.ok(atChute(g.zombies.spawn()!));
  g.zombies.clear();
  // Finished: back to normal for good.
  t.finish();
  g.player.teleport({ position: new THREE.Vector3(1, Y, 14), yaw: 0 }); t.tick();
  for (let i = 0; i < 12; i++) { const z = g.zombies.spawn()!; assert.equal(atChute(z), false); g.zombies.clear(); t.tick(); }
  assert.equal(ritual.phase, 'ready');
  map.dispose();
});

test('standing on the chute falls back to normal spawns instead of dropping one on your head', () => {
  const t = fixture(), { g, map, bench } = t;
  t.startRitual();
  const p = bench.stations.chute[1].position;
  g.player.teleport({ position: new THREE.Vector3(p.x, Y, p.z - .6), yaw: 0 }); t.tick();
  const z = g.zombies.spawn()!;
  assert.ok(z, 'still spawns');
  assert.ok(Math.hypot(z.position.x - g.player.position.x, z.position.z - g.player.position.z) >= 4, 'never on top of the player');
  map.dispose();
});

test('a full round played through a ritual: the chute adds no zombies and the round still ends', () => {
  const t = fixture({ liveRounds: true }), { g, map, ritual, bench, tick } = t;
  g.rounds.jumpTo(3);
  const round = g.rounds.round;
  const budget = zombieCountForRound(round);
  t.startRitual();
  g.player.teleport({ position: new THREE.Vector3(2, Y, 24), yaw: 0 }); t.tick();
  const chutes = bench.stations.chute.map((c) => c.position);
  const seen = new Set<Zombie>();
  let viaChute = 0;
  for (let i = 0; i < 60 * 240 && g.rounds.round === round; i++) {
    tick();
    if (i % 3) continue;
    for (const z of g.zombies.zombies) {
      if (seen.has(z)) continue;
      seen.add(z);
      if (chutes.some((p) => Math.hypot(p.x - z.position.x, p.z - z.position.z) < .01)) viaChute++;
    }
    // A perfect marksman: everything that has finished rising dies where it stands.
    for (const z of [...g.zombies.zombies]) if (z.isAlive && z.state !== 'spawning') z.takeHit({ damage: z.health + 1, part: 'body', source: 'hazard' });
  }
  assert.equal(g.rounds.round, round + 1, 'the round ended');
  assert.equal(seen.size, budget, 'exactly the round\'s budget spawned');
  assert.ok(viaChute > 0, `${viaChute} came through the chute`);
  assert.ok(['running', 'ready', 'idle'].includes(ritual.phase), 'it may well have finished and come back by now');
  map.dispose();
});

test('the debug command puts you at the bench', () => {
  const t = headlessGame(), { g } = t;
  const map = mapOf(g);
  t.tick();
  assert.equal(map.zones.upstairs.open, false);
  g.debug.run('workshop');
  t.tick();
  assert.equal(map.zones.upstairs.open, true);
  assert.equal(promptOf(g)?.id, 'orderForm');
  map.dispose();
});

test('a burn that finishes after the player dies adds nothing to the gauge', () => {
  const t = fixture(), { g, map, ritual, bench } = t;
  t.startRitual();
  const { x, z } = bench.stations.lever;
  t.atLever();
  const zombie = g.zombies.spawn('shopper', new THREE.Vector3(x - 3, 0, z)) as BurnZombie;
  zombie.position.y = Y;
  zombie.setState('chasing');
  zombie.applyBurn(zombie.health * 2, 1, .1);
  g.health.invulnerable = false;
  g.health.takeDamage(g.stats.maxHealth * 2);
  assert.equal(g.state.over, true);
  t.tick(90);
  assert.equal(zombie.isAlive, false);
  assert.equal(ritual.status!.kills, 0);
  map.dispose();
});

test('a chute zombie sent back by the failsafe rises from the floor like any other', () => {
  const t = fixture(), { g, map, ritual } = t;
  t.startRitual();
  t.atLever();
  assert.equal(ritual.steering, true);
  const zombie = g.zombies.spawn('shopper') as BurnZombie;
  assert.equal(zombie.dropHeight, cfg.chuteDropHeight);
  zombie.respawnAt(new THREE.Vector3(0, 0, 12), 0);
  assert.equal(zombie.dropHeight, 0);
  map.dispose();
});

test('the Birth Certificate has a word about the Courtesy Loaner, and only if you had one', () => {
  const notes = (t: HeadlessGameRun) => t.hud.calls.filter((c) => c[0] === 'showCertificate').map((c) => (c[1] as { note: string }).note);
  const finish = (t: ReturnType<typeof fixture>) => { t.finish(); t.collect(); };

  const returned = fixture({ guns: [] });
  returned.startRitual();
  assert.equal(returned.g.gun.isLoaner, true);
  assert.equal((returned.g.gun.def as typeof returned.g.gun.def & { loaner?: boolean }).loaner, true, 'the gun model shows the security tag');
  finish(returned);
  assert.deepEqual(notes(returned), [cfg.loanerNotes.returned]);
  returned.map.dispose();

  const none = fixture({ guns: [weapons.nailGun] });
  none.startRitual();
  finish(none);
  assert.deepEqual(notes(none), ['']);
  none.map.dispose();
});

test('a Courtesy Loaner replaced by a bought gun is reported lost', () => {
  const t = fixture({ guns: [] }), { g, map } = t;
  t.startRitual();
  g.gun.give(weapons.nailGun); t.tick(50); // fills the free slot; the Loaner is still carried
  assert.equal(g.gun.hasLoaner, true);
  const swap = g.gun.slots.indexOf('stapleGun');
  t.press(swap === 0 ? 'Digit1' : 'Digit2'); t.tick(50);
  assert.equal(g.gun.isLoaner, true);
  const giveGun: (def: typeof weapons.nailGun) => void = (def) => g.gun.give(def);
  giveGun(weapons.rivetRifle as unknown as typeof weapons.nailGun); t.tick(50); // replaces the gun in hand: the Loaner
  assert.equal(g.gun.hasLoaner, false);
  t.finish(); t.collect();
  const [certificate] = t.hud.calls.filter((c) => c[0] === 'showCertificate');
  assert.equal((certificate[1] as { note: string }).note, cfg.loanerNotes.lost);
  map.dispose();
});

test('conveyor display disposes per-instance shimmer emissiveMap on hideGun without disposing shared geometries', () => {
  const t = fixture({ guns: [weapons.rivetRifle] }), { g, map } = t;
  const scene = g.features.context.scene as THREE.Scene;
  // Equip the Rivet Rifle's shimmer skin ('gold-standard') before starting the ritual.
  g.skins.skinFor = (id: string) => (id === 'rivetRifle' ? 'gold-standard' : 'default');
  t.startRitual();
  const gunOnBelt = scene.getObjectByName('ritualGun')!;
  assert.ok(gunOnBelt, 'ritual gun is on the conveyor');
  const emissiveMaps = new Set<THREE.Texture>();
  gunOnBelt.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial && m.emissiveMap?.isTexture) emissiveMaps.add(m.emissiveMap);
    }
  });
  assert.ok(emissiveMaps.size > 0, 'shimmer skin creates per-instance emissiveMap DataTexture');
  const disposedMaps: THREE.Texture[] = [];
  for (const tex of emissiveMaps) tex.addEventListener('dispose', () => disposedMaps.push(tex));
  t.finish();
  t.collect();
  assert.equal(disposedMaps.length, emissiveMaps.size, 'every shimmer emissiveMap is disposed when the conveyor hides the gun');

  // Also verify shared module-level geometry (Staple Gun) is NOT disposed when hidden on the conveyor.
  const t2 = fixture({ guns: [] });
  t2.startRitual();
  const stapleOnBelt = (t2.g.features.context.scene as THREE.Scene).getObjectByName('ritualGun')!;
  const sharedGeos = new Set<THREE.BufferGeometry>();
  stapleOnBelt.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.userData?.shared) sharedGeos.add(o.geometry); });
  assert.ok(sharedGeos.size > 0, 'stapleGun uses shared geometry');
  const disposedShared: THREE.BufferGeometry[] = [];
  for (const geo of sharedGeos) geo.addEventListener('dispose', () => disposedShared.push(geo));
  t2.finish();
  t2.collect();
  assert.equal(disposedShared.length, 0, 'shared module-level geometry is never disposed');
  map.dispose();
  t2.map.dispose();
});

test('playerGun.restore() clones saved mods so mid-round mutations never alias the saved snapshot', () => {
  const t = fixture({ guns: [] }), { g, map } = t;
  t.startRitual();
  t.finish();
  t.collect();
  const saved = g.gun.serialize();
  const savedBuild = buildOf(saved.slots[0].mods)!;
  assert.equal(savedBuild.confirmed, 0);
  g.gun.restore(saved, weapons);
  buildOf(g.gun.modsFor('stapleGun') ?? [])!.confirmed = (buildOf(g.gun.modsFor('stapleGun') ?? [])!.confirmed ?? 0) + 5;
  assert.equal(savedBuild.confirmed, 0, 'restored mods are cloned and do not mutate the saved snapshot');
  map.dispose();
});
