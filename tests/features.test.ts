// Map features (game/features/): everything in a map the player interacts with besides doors, as data
// (map.features) built by kind. A new kind = a module + one registry line; createGame never changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { buildFeatures, featuresOf, FEATURE_KINDS, type FeatureBuildContext, type FeatureBuilder, type FeatureInstance, type FeatureMap } from '../src/game/features/index.ts';
import type { GameMapFeature } from '../src/game/createGame.ts';
import { weapons } from '../src/config/weapons.ts';
import { economy } from '../src/config/economy.ts';

const emptyCtx = {} as FeatureBuildContext;

test('the mall lists its wall buys, the ammo cache, the upgrade desk and the attachment counters as features, each fully described', () => {
  const { g } = headlessGame();
  assert.deepEqual(FEATURE_KINDS, ['wallBuy', 'ammoCache', 'upgradeDesk', 'attachmentCounter', 'workshop', 'wardrobeRack', 'wardrobeMachine', 'horror', 'clawMachine', 'kiosk', 'fountainHazard', 'fryerHazard', 'sprinklerHazard', 'paLureHazard', 'projectorHazard', 'nightSafe', 'escapeVan', 'returnsDesk', 'lostProperty', 'refundSign']);
  assert.equal(featuresOf(g.map, 'kiosk').length, 1, 'one fixed kiosk cart');
  assert.equal(featuresOf(g.map, 'clawMachine').length, 1, 'one machine (with several sites)');
  assert.equal(featuresOf(g.map, 'horror').length, 1);
  assert.equal(featuresOf(g.map, 'attachmentCounter').length, 8);
  assert.equal(featuresOf(g.map, 'upgradeDesk').length, 1);
  assert.deepEqual(featuresOf(g.map, 'wallBuy').map((w) => w.weapon), ['priceGun', 'nailGun', 'foamDartBlaster', 'confettiCannon', 'rivetRifle', 'coilNailer', 'barcodeScanner']);
  assert.equal(featuresOf(g.map, 'ammoCache').length, 3);
  const mapWithArena = g.map as typeof g.map & { arenaFeatures: readonly GameMapFeature[] };
  for (const f of [...(g.map.features ?? []), ...mapWithArena.arenaFeatures]) {
    assert.ok(f.kind && f.name && f.zone in g.map.zones && f.position?.isVector3 && f.normal?.isVector3, f.name);
  }
  // (arena survival's own features are built too, once, gated to their arena: tests/arenaModes.test.js)
  assert.equal(g.features.list.length, (g.map.features ?? []).length + mapWithArena.arenaFeatures.length, 'every feature was built');
});

test('an unknown kind is an error naming the feature; a map without features is fine', () => {
  const map: FeatureMap = { id: 'test', zones: {}, features: [{ kind: 'hazardSprinkler', name: 'sprinkler_1' }] };
  assert.throws(() => buildFeatures(map, emptyCtx), /sprinkler_1.*unknown kind "hazardSprinkler"/);
  assert.deepEqual(buildFeatures({ id: 'empty', zones: {} }, emptyCtx).list, []);
});

test('a new kind plugs in with its own update/reset hooks (what hazards will use)', () => {
  const ticks: Array<[string | undefined, number | string, unknown]> = [];
  const kinds: Record<string, FeatureBuilder> = {
    sprinkler: (feature, ctx) => ({
      update: (dt: number) => ticks.push([feature.name, dt, (ctx as unknown as { tag: string }).tag]),
      reset: () => ticks.push([feature.name, 'reset', undefined]),
    }),
  };
  const built = buildFeatures({ id: 'm', zones: {}, features: [{ kind: 'sprinkler', name: 'a' }, { kind: 'sprinkler', name: 'b' }] }, { tag: 'ctx' } as unknown as FeatureBuildContext, kinds);
  built.update(0.5);
  built.reset();
  assert.deepEqual(ticks, [['a', 0.5, 'ctx'], ['b', 0.5, 'ctx'], ['a', 'reset', undefined], ['b', 'reset', undefined]]);
});

test('a wall buy for a gun that does not exist yet is inert (no prompt, nothing on the wall)', () => {
  const added: unknown[] = [];
  const scene = new THREE.Scene();
  buildFeatures(
    { id: 'm', zones: { a: { label: 'A', open: true } }, features: [{ kind: 'wallBuy', name: 'x', zone: 'a', weapon: 'rayGun', position: new THREE.Vector3(), normal: new THREE.Vector3(1, 0, 0) }] },
    { scene, map: { id: 'm', zones: { a: { label: 'A', open: true } } }, gun: {}, pricing: {}, interactions: { add: (item: unknown) => { added.push(item); return item; } } } as unknown as FeatureBuildContext,
  );
  assert.equal(added.length, 0);
  assert.equal(scene.children.length, 0);
});

test('the real game: buy the Price Gun off its wall, then refill it at the RESTOCK-O-MATIC', () => {
  const t = headlessGame();
  const { g } = t;
  t.tick(1);
  g.wallet.earn(5000);
  t.standAt(3.5, 10, -90); // facing the start room's east wall
  t.press('KeyF', 30);
  t.tick(40);
  assert.deepEqual(g.gun.slots, ['stapleGun', 'priceGun']);
  assert.equal(g.gun.def.id, 'priceGun');
  for (const d of g.map.doors) d.open();
  t.tick(120);
  g.gun.weapon.magazine = 1;
  g.gun.weapon.reserve = 3;
  const before = g.wallet.points;
  const cache = featuresOf(g.map, 'ammoCache')[0];
  assert.ok(cache?.position);
  t.standAt(cache.position.x + 1.5, cache.position.z, 90); // facing the machine (west)
  t.press('KeyF', 30);
  assert.equal(g.gun.weapon.magazine, weapons.priceGun.magazineSize);
  assert.equal(before - g.wallet.points, g.pricing.priceOf('ammoCache', 'priceGun'));
});

test('inherited names are not feature kinds (toString / constructor are errors, not builders)', () => {
  for (const kind of ['toString', 'constructor', '__proto__']) {
    assert.throws(() => buildFeatures({ id: 'm', zones: {}, features: [{ kind, name: 'x' }] }, emptyCtx), /unknown kind/, kind);
  }
});

test('the real game gives features its systems, and ticks/resets them like the rest of the game', () => {
  const t = headlessGame();
  const { g } = t;
  const ctx = g.features.context as unknown as Record<string, unknown>;
  for (const [name, system] of Object.entries({ events: g.events, pricing: g.pricing, interactions: g.interactions, gun: g.gun, player: g.player, stats: g.stats, wallet: g.wallet, health: g.health, zombies: g.zombies, rounds: g.rounds, state: g.state, map: g.map, wardrobe: g.wardrobe })) {
    assert.equal(ctx[name], system, name);
  }
  // A probe feature (what a hazard would be): counts its ticks and resets.
  const probe = { ticks: 0, resets: 0, update() { this.ticks++; }, reset() { this.resets++; } };
  g.features.list.push({ feature: { kind: 'probe', name: 'probe' }, instance: probe });
  t.tick(10);
  assert.equal(probe.ticks, 10, 'ticks while playing');
  g.state.forceRun = false; t.tick(10);
  assert.equal(probe.ticks, 10, 'not while paused');
  g.state.forceRun = true;
  g.health.takeDamage(10_000); t.tick(10);
  assert.equal(probe.ticks, 10, 'not once dead');
  g.resetRun();
  assert.equal(probe.resets, 1, 'Play again resets it');
});

// Save & Quit keys each saving feature's run state by its NAME: a map that gains, loses or reorders features keeps the save.
type CounterInstance = FeatureInstance & { bump(): void; readonly count: number };
function savingKinds(): Record<string, FeatureBuilder> {
  const counter: FeatureBuilder = () => {
    let count = 0;
    const inst: CounterInstance = { bump() { count++; }, get count() { return count; }, serialize: () => ({ count }), restore(data) { count = (data as { count: number }).count; } };
    return inst;
  };
  return { counter, plain: () => ({}) };
}

test('feature saves are keyed by name: a reordered map with a new feature still restores each one', () => {
  const kinds = savingKinds();
  const before = buildFeatures({ id: 'm', zones: {}, features: [
    { kind: 'counter', name: 'claw' }, { kind: 'plain', name: 'sign' }, { kind: 'counter', name: 'kiosk' },
  ] }, emptyCtx, kinds);
  (before.list[0].instance as CounterInstance).bump();
  (before.list[2].instance as CounterInstance).bump(); (before.list[2].instance as CounterInstance).bump();
  const saved = JSON.parse(JSON.stringify(before.serialize()));
  assert.deepEqual(saved, { claw: { count: 1 }, kiosk: { count: 2 } });

  const after = buildFeatures({ id: 'm', zones: {}, features: [
    { kind: 'counter', name: 'newcomer' }, { kind: 'counter', name: 'kiosk' }, { kind: 'counter', name: 'claw' },
  ] }, emptyCtx, kinds);
  after.restore(saved);
  assert.equal(after.instanceOf('counter'), after.list[0].instance);
  assert.deepEqual(after.list.map(({ feature, instance }) => [feature.name, (instance as CounterInstance).count]), [['newcomer', 0], ['kiosk', 2], ['claw', 1]]);
});

test('a save from before names (keyed by place) still restores; a saving feature needs its own name', () => {
  const kinds = savingKinds();
  const built = buildFeatures({ id: 'm', zones: {}, features: [{ kind: 'plain', name: 'sign' }, { kind: 'counter', name: 'claw' }] }, emptyCtx, kinds);
  built.restore({ 1: { count: 5 } });
  assert.equal((built.list[1].instance as CounterInstance).count, 5);

  assert.throws(() => buildFeatures({ id: 'm', zones: {}, features: [{ kind: 'counter' }] }, emptyCtx, kinds), /saves run state, so it needs a name/);
  assert.throws(() => buildFeatures({ id: 'm', zones: {}, features: [{ kind: 'counter', name: 'x' }, { kind: 'counter', name: 'x' }] }, emptyCtx, kinds), /two features named "x"/);
  assert.doesNotThrow(() => buildFeatures({ id: 'm', zones: {}, features: [{ kind: 'plain', name: 'x' }, { kind: 'plain', name: 'x' }] }, emptyCtx, kinds), 'only saving features must be unique');
});

test("the mall's saving features (Build-A-Blaster, the claw machine, Kiosk Kevin) save under their names", () => {
  const { g } = headlessGame();
  assert.deepEqual(Object.keys(g.features.serialize()).sort(), ['buildABlaster', 'clawMachine', 'kioskKevin']);
});
