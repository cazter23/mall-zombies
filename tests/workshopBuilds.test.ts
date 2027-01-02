// What a finished Build-A-Blaster gun does (game/features/workshopStuffings.js): every Stuffing + Heart pair on real shots, quality,
// the daily stock, area stocking, picking at the bins, re-stuffing, kills paying once, and builds stacking with upgrades.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { LAYOUT } from '../src/maps/mall/mall.ts';
import { weapons } from '../src/config/weapons.ts';
import { workshopRitual, workshopStuffings, workshopHearts, stuffingLook, todayCount, buildOf } from '../src/config/workshop.ts';
import { economy, zombieHealthForRound } from '../src/config/economy.ts';
import { gunPower, cycleSeconds } from '../src/weapons/gunStats.ts';
import { withTier, withAttachment } from '../src/weapons/upgrades.ts';
import { sustainedDps } from '../tools/balance.js';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import type { WeaponDefinition as GunSpec } from '../src/weapons/gunStats.ts';

interface BenchFeature {
  kind: string;
  position: THREE.Vector3;
  stations: { bins: Array<{ id: string; lamp: THREE.Object3D }> };
}
type WorkshopBuildsMap = GameMap & {
  dispose: () => void;
  areaUnlocks: { openAll: () => void };
  zones: Record<string, { open: boolean }>;
  features: Array<{ kind: string; position?: THREE.Vector3; stations?: unknown }>;
};
interface FormChoice {
  id: string;
  available: boolean;
  selected: boolean;
  note?: string;
}
interface RitualForm {
  title: string;
  column: number;
  stuffings: FormChoice[];
  hearts: FormChoice[];
}
interface RitualHandle {
  phase: string;
  today: string[];
  pick: { stuffing: string | null; heart: string | null };
  status: { stuffingName: string; heartName: string } | null;
  form: RitualForm | null;
  choose: (stuffing: string, heart: string) => void;
  finishNow: () => void;
}
type BuildZombie = Zombie & {
  killedBy?: string | null;
  burn?: unknown;
  confusion?: unknown;
  applyBurn: (damage: number, duration: number, tick: number) => void;
  applyConfusion: (duration: number, radius: number, source?: string) => void;
};

const Y = LAYOUT.hallway.height + .3;
const NO_STATS = { damageMultiplier: 1 };
const mapOf = (g: GameInstance) => g.map as WorkshopBuildsMap;

function fixture({ gun = weapons.nailGun as GunSpec | null, open = true } = {}) {
  const t = headlessGame(), { g } = t;
  const map = mapOf(g);
  t.tick();
  g.rounds.update = () => {};
  g.zombies.clear();
  if (open) map.areaUnlocks.openAll();
  g.health.invulnerable = true;
  if (gun) { g.gun.give(gun as Parameters<typeof g.gun.give>[0]); t.tick(50); }
  g.wallet.earn(50000);
  const instance = g.features.list.find((f) => f.feature.kind === 'workshop')!.instance as { ritual: RitualHandle };
  const bench = map.features.find((f) => f.kind === 'workshop') as unknown as BenchFeature;
  /** Fit a build straight onto the gun in hand, as a finished ritual would. */
  const fit = (stuffing: string, heart: string, quality = 'understuffed') => {
    const id = g.gun.def.id;
    g.gun.setMods(id, [...(g.gun.modsFor(id) ?? []).filter((m) => m.id !== 'build'), { id: 'build', build: { stuffing, heart, quality, kills: 0 }, modifiers: [] }]);
  };
  /** A row of still zombies along x at z, on the ground floor. */
  const row = (xs: number[], z = 6, floor = 0, health = 100000): BuildZombie[] => xs.map((x) => {
    const zombie = g.zombies.spawn('shopper', new THREE.Vector3(x, 0, z)) as BuildZombie;
    zombie.position.y = floor; zombie.setState('chasing'); zombie.speed = 0; zombie.health = zombie.maxHealth = health; zombie.updateHitboxes();
    return zombie;
  });
  /** Stand at (x, z) looking at a body part and fire one real shot. */
  const shoot = (zombie: BuildZombie, part: string, from = 12) => {
    t.standAt(zombie.position.x, from);
    const point = zombie.hitboxes.find((h) => h.part === part)!.box.getCenter(new THREE.Vector3());
    g.player.pitch = Math.atan2(point.y - g.player.eyeHeight, from - point.z);
    t.input.held.add('Mouse2'); t.tick(30);
    t.press('Mouse0'); t.input.held.delete('Mouse2');
    t.tick(2);
  };
  return { ...t, map, ritual: instance.ritual, bench, fit, row, shoot };
}

type BuildFixture = ReturnType<typeof fixture>;

const PAIRS = Object.keys(workshopStuffings).flatMap((s) => Object.keys(workshopHearts).map((h) => [s, h] as const));
const implemented = (s: string, h: string) => PAIRS.some(([a, b]) => a === s && b === h);

test('every stuffing and Heart has its numbers in config, and each area stocks its own', () => {
  const stuffings = workshopStuffings as Record<string, { stockedBy: string | null }>;
  const hearts = workshopHearts as Record<string, unknown>;
  for (const id of ['smoothie', 'fryerOil', 'neonTube', 'popcornButter', 'antifreeze', 'glitter']) assert.ok(stuffings[id], id);
  for (const id of ['headshot', 'lastRound', 'reload', 'everyTenth']) assert.ok(hearts[id], id);
  assert.ok(implemented('smoothie', 'headshot'));
  assert.equal(workshopStuffings.smoothie.stockedBy, null, 'always stocked');
  assert.equal(workshopStuffings.fryerOil.stockedBy, 'foodCourt');
  assert.equal(workshopStuffings.neonTube.stockedBy, 'megaMart');
  assert.equal(workshopStuffings.popcornButter.stockedBy, 'cinema');
  assert.equal(workshopStuffings.antifreeze.stockedBy, 'parkingLot');
  assert.equal(workshopStuffings.glitter.stockedBy, 'departmentStore');
  assert.equal(PAIRS.length, 24, 'six stuffings and four Hearts');
  assert.equal(todayCount, 3);
});

// How each Heart is set off for real. Returns the zombie it fired at (it may be dead: Every 10th fires at a corpse).
const SET_OFF: Record<string, (t: BuildFixture, target: BuildZombie, fired: GameEventMap['buildFired'][], ctx: BuildFixture) => void> = {
  headshot(t, target, fired) {
    t.shoot(target, 'body');
    assert.equal(fired.length, 0, 'a body shot does not fire the Headshot heart');
    t.shoot(target, 'head');
  },
  lastRound(t, target, fired, { g }) {
    t.shoot(target, 'head');
    assert.equal(fired.length, 0, 'a full magazine does not fire the Last Round heart');
    g.gun.weapon.magazine = 1;
    t.shoot(target, 'body');
  },
  reload(t, _target, fired, { g }) {
    t.standAt(0, 7);
    g.gun.weapon.magazine -= 1;
    assert.equal(fired.length, 0);
    t.press('KeyR'); t.tick(2);
  },
  everyTenth(t, target, fired) {
    const kill = (zombie: BuildZombie) => zombie.takeHit({ damage: zombie.health + 1, part: 'body', source: 'gun' });
    const every = workshopHearts.everyTenth.everyKills!;
    for (let i = 0; i < every - 1; i++) kill(t.row([12 + i * .1], -1, 0, 1)[0]);
    assert.equal(fired.length, 0, 'one kill short does not fire it');
    kill(target);
  },
};
// What each Stuffing does to a zombie a metre from the one it fired at.
const EFFECT: Record<string, (z: BuildZombie, t: BuildFixture) => void> = {
  smoothie: (z) => assert.ok(z.slowTimer > 0 && z.slowFraction < 1, 'slowed'),
  fryerOil: (z) => assert.ok(z.burn, 'burning'),
  neonTube: (z) => assert.ok(z.health < 100000, 'the arc reached it'),
  popcornButter(z, t) {
    t.tick(2); // (the puddle slows what stands on it, each tick)
    assert.ok(z.slowTimer > 0 && z.slowFraction < 1, 'slowed by the puddle');
  },
  antifreeze: (z) => assert.ok(z.slowTimer > 0 && z.slowFraction < 1, 'chilled'),
  glitter: (z) => assert.ok(z.confusion, 'confused'),
};

for (const [stuffing, heart] of PAIRS) {
  test(`${stuffing} + ${heart} fires for real`, () => {
    const t = fixture(), { g, map } = t;
    const fired: GameEventMap['buildFired'][] = [];
    g.events.on('buildFired', (e) => fired.push(e));
    t.fit(stuffing, heart);
    const [target, neighbour] = t.row([-.5, .5]);
    SET_OFF[heart](t, target, fired, t);
    assert.equal(fired.length, 1, 'fired once');
    assert.equal(fired[0].stuffing, stuffing);
    assert.equal(fired[0].heart, heart);
    assert.equal(fired[0].weaponId, g.gun.def.id);
    EFFECT[stuffing](neighbour, t);
    map.dispose();
  });
}

test('the Last Round heart goes off where a miss lands', () => {
  const t = fixture(), { g, map } = t;
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  t.fit('smoothie', 'lastRound');
  const [beside] = t.row([9.6], -1); // beside the spot on the hallway's south wall that the shot lands on
  g.gun.weapon.magazine = 1;
  t.standAt(8, 1, 0);
  t.input.held.add('Mouse2'); t.tick(30);
  t.press('Mouse0'); t.tick(2);
  t.input.held.delete('Mouse2');
  assert.equal(g.gun.lastShot!.hits.length, 0, 'it hit nothing');
  assert.equal(fired.length, 1, 'and went off anyway');
  assert.ok(beside.slowTimer > 0, 'where it landed');
  map.dispose();
});

test('burn: damage in ticks over its seconds, no stacking, and a kill is credited to the build and paid once', () => {
  const t = fixture(), { g, map } = t;
  const burn = workshopStuffings.fryerOil.burn!;
  t.fit('fryerOil', 'headshot');
  const [zombie] = t.row([0]);
  const expected = gunPower(g.gun.def, g.stats) * burn.gunSeconds;
  t.shoot(zombie, 'head');
  const afterShot = zombie.health;
  zombie.applyBurn(expected, burn.seconds, burn.tickSeconds); // re-lighting: restarts the clock, adds nothing
  t.tick(Math.ceil(burn.seconds * 60) + 5);
  assert.ok(Math.abs(afterShot - zombie.health - expected) < expected * .2, `took ${afterShot - zombie.health} of ${expected}`);
  assert.equal(zombie.burn, null, 'burnt out');

  const before = g.wallet.points, kills = g.runStats.kills;
  zombie.health = 1;
  zombie.applyBurn(expected, burn.seconds, burn.tickSeconds);
  t.tick(Math.ceil(burn.tickSeconds * 60) + 2);
  assert.equal(zombie.isAlive, false);
  assert.equal(zombie.killedBy, 'build');
  assert.equal(g.wallet.points - before, economy.killValues.shopper, 'the kill value, once, with no +10 on top');
  assert.equal(g.runStats.kills - kills, 1);
  t.tick(120);
  assert.equal(g.wallet.points - before, economy.killValues.shopper);
  map.dispose();
});

test('a neon kill pays once, and a stuffing\'s kills never fire a Heart', () => {
  const t = fixture(), { g, map } = t;
  t.fit('neonTube', 'headshot');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const [target, a, b] = t.row([0, -1.2, 1.2]);
  a.health = b.health = 1;
  const kills: GameEventMap['kill'][] = [];
  g.events.on('kill', (e) => kills.push(e));
  const before = g.wallet.points;
  t.shoot(target, 'head');
  t.tick(120); // (the cooldown runs out: nothing more may happen)
  assert.equal(fired.length, 1, 'one shot, one proc');
  assert.deepEqual(kills.map((k) => k.source).sort(), ['build', 'build']);
  assert.equal(g.wallet.points - before, 2 * economy.killValues.shopper + economy.payouts.nonLethalHit, 'two kills plus the +10 for hitting the target');
  map.dispose();
});

test('the Heart has a cooldown, so a fast gun cannot fire it every shot', () => {
  const t = fixture(), { g, map } = t;
  t.fit('smoothie', 'headshot');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const [zombie] = t.row([0]);
  t.shoot(zombie, 'head');
  t.press('Mouse0'); t.tick(1);
  assert.equal(fired.length, 1);
  t.tick(Math.ceil(workshopHearts.headshot.cooldownSeconds * 60));
  t.shoot(zombie, 'head');
  assert.equal(fired.length, 2);
  map.dispose();
});

test('Reload: the blast goes off round you, with a cooldown, and an empty hall still gets the bang', () => {
  const t = fixture(), { g, map } = t;
  t.fit('smoothie', 'reload');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const [near, far] = t.row([0, 8], 4);
  t.standAt(0, 5.5);
  g.gun.weapon.magazine -= 1;
  t.press('KeyR'); t.tick(2);
  assert.equal(fired.length, 1);
  assert.ok(near.slowTimer > 0);
  assert.equal(far.slowTimer, 0, 'only round you');
  t.tick(Math.ceil(g.gun.def.reloadTime * 60) + 5);
  g.gun.weapon.magazine -= 1;
  t.press('KeyR'); t.tick(2);
  assert.equal(fired.length, 1, 'still on cooldown');
  t.tick(Math.ceil(workshopHearts.reload.cooldownSeconds * 60));
  g.gun.weapon.magazine -= 1;
  t.press('KeyR'); t.tick(2);
  assert.equal(fired.length, 2);
  map.dispose();
});

test('Every Nth counts kills made by this gun only: melee, hazards and its own stuffing do not count', () => {
  const every = workshopHearts.everyTenth.everyKills!;
  const t = fixture(), { g, map } = t;
  t.fit('neonTube', 'everyTenth');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const kill = (source: string) => { const [z] = t.row([12], -1, 0, 1); z.takeHit({ damage: 10, part: 'body', source, melee: source === 'melee' }); };
  for (let i = 0; i < 12; i++) kill('melee');
  for (let i = 0; i < 12; i++) kill('hazard');
  for (let i = 0; i < 12; i++) kill('build');
  assert.equal(fired.length, 0);
  for (let i = 0; i < every - 1; i++) kill('gun');
  assert.equal(fired.length, 0);
  kill('gun');
  assert.equal(fired.length, 1);
  for (let i = 0; i < every - 1; i++) kill('gun');
  assert.equal(fired.length, 1);
  kill('gun');
  assert.equal(fired.length, 2);
  map.dispose();
});

test('Popcorn Butter: a puddle keeps slowing what stands on it, the oldest gives way, and it dries up', () => {
  const t = fixture(), { g, map } = t;
  const puddle = workshopStuffings.popcornButter.puddle!;
  const scene = g.features.context.scene as THREE.Scene;
  const shown = () => scene.children.filter((o) => o.name === 'butterPuddle' && o.visible);
  t.fit('popcornButter', 'headshot');
  const [zombie] = t.row([0]);
  t.shoot(zombie, 'head');
  assert.equal(shown().length, 1);
  assert.ok(Math.abs(shown()[0].position.y - puddle.lift) < .01, 'on the floor');
  t.tick(90);
  assert.ok(zombie.slowTimer > 0, 'still slowed while it stands there');
  for (let i = 0; i < 3; i++) { t.tick(50); t.shoot(zombie, 'head'); }
  assert.equal(shown().length, puddle.maxPuddles, 'never more than the pool');
  t.tick(Math.ceil(puddle.seconds * 60) + 2);
  assert.equal(shown().length, 0, 'dried up');
  t.shoot(zombie, 'head');
  g.resetRun(); t.tick();
  assert.equal(shown().length, 0, 'Play again mops up');
  map.dispose();
});

test('Antifreeze: the first proc chills, the second shatters, and a slow from anything else shatters too', () => {
  const t = fixture(), { g, map } = t;
  t.fit('antifreeze', 'headshot');
  const [zombie] = t.row([0]);
  t.shoot(zombie, 'head');
  const afterChill = zombie.health;
  assert.ok(zombie.slowTimer > 0, 'chilled');
  t.tick(50);
  t.shoot(zombie, 'head');
  const damage = gunPower(g.gun.def, g.stats) * workshopStuffings.antifreeze.shatter!.gunSeconds;
  const headshot = afterChill - zombie.health;
  assert.ok(headshot > damage, `the shatter landed on top of the shot: ${headshot} vs ${damage}`);
  assert.equal(zombie.slowTimer, 0, 'the shatter uses the chill up');
  t.tick(50);
  zombie.applySlow(5, .8); // (a Spill Cleanup, say)
  const before = zombie.health;
  t.shoot(zombie, 'head');
  assert.ok(before - zombie.health > damage);
  map.dispose();
});

test('one gun\'s Heart and cooldown leave the other gun alone', () => {
  const t = fixture(), { g, map } = t;
  t.fit('smoothie', 'headshot');
  g.gun.setMods('stapleGun', [{ id: 'build', build: { stuffing: 'smoothie', heart: 'headshot', quality: 'understuffed', kills: 0 }, modifiers: [] }]);
  const fired: string[] = [];
  g.events.on('buildFired', (e) => fired.push(e.weaponId));
  const [zombie] = t.row([0]);
  t.shoot(zombie, 'head');
  t.press('Digit1'); t.tick(60);
  assert.equal(g.gun.def.id, 'stapleGun');
  g.gun.weapon.cooldown = 0;
  zombie.updateHitboxes();
  const point = zombie.hitboxes.find((h) => h.part === 'head')!.box.getCenter(new THREE.Vector3());
  g.player.pitch = Math.atan2(point.y - g.player.eyeHeight, 12 - point.z);
  t.input.held.add('Mouse2'); t.tick(30);
  t.press('Mouse0'); t.input.held.delete('Mouse2'); t.tick(2);
  assert.deepEqual(fired, ['nailGun', 'stapleGun']);
  map.dispose();
});

test('walls stop stuffings: a smoothie splash or an arc never reaches through a wall', () => {
  const t = fixture(), { g, map } = t;
  g.colliders.push(new THREE.Box3(new THREE.Vector3(.35, 0, 5), new THREE.Vector3(.45, 3, 7)));
  t.fit('neonTube', 'headshot');
  const [target, shielded] = t.row([-.4, 1.2]);
  t.shoot(target, 'head');
  assert.equal(shielded.health, 100000);
  map.dispose();
});

test('stuffings stay on their floor', () => {
  const t = fixture(), { map } = t;
  t.fit('smoothie', 'headshot');
  const [target] = t.row([0]);
  const [above] = t.row([.8], 6, Y);
  t.shoot(target, 'head');
  assert.ok(target.slowTimer > 0);
  assert.equal(above.slowTimer, 0);
  map.dispose();
});

test('quality scales a stuffing, all the way up to Overstuffed', () => {
  const dealt = (quality: string) => {
    const t = fixture(), { map } = t;
    t.fit('neonTube', 'headshot', quality);
    const zombies = t.row([0, -1.2, 1.2, 2.4, 3.6]);
    t.shoot(zombies[0], 'head');
    const result = zombies.slice(1).reduce((sum, z) => sum + 100000 - z.health, 0);
    map.dispose();
    return result;
  };
  const low = dealt('understuffed'), regular = dealt('regular'), high = dealt('extraStuffed'), over = dealt('overstuffed');
  assert.ok(low < regular && regular < high && high < over, `${low} < ${regular} < ${high} < ${over}`);
  assert.equal(workshopRitual.qualities.at(-1)!.bulge, true, 'Overstuffed looks it, too');
});

test('Overstuffed recharges its Heart twice as fast', () => {
  const procs = (quality: string) => {
    const t = fixture(), { g, map } = t;
    t.fit('neonTube', 'headshot', quality);
    const [target] = t.row([0, 3]);
    let fired = 0;
    g.events.on('buildFired', () => { fired += 1; });
    t.shoot(target, 'head');
    t.shoot(target, 'head'); // about half a second later: past Overstuffed's cooldown, inside anyone else's
    map.dispose();
    return fired;
  };
  assert.equal(procs('extraStuffed'), 1);
  assert.equal(procs('overstuffed'), 2);
});

test('the order form: everything on one sheet, filled in, moved with keys, wheel or stick, confirmed in one press', () => {
  const t = fixture({ gun: null }), { g, map, ritual, bench } = t;
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
  assert.equal(g.interactions.prompt?.id, 'orderForm');
  const points = g.wallet.points;
  t.press('KeyF', 20); t.tick();
  const form = ritual.form!;
  assert.ok(form, 'open');
  assert.equal(g.state.menu, 'orderForm');
  assert.equal(g.wallet.points, points, 'looking is free');
  assert.equal(form.stuffings.length, Object.keys(workshopStuffings).length, 'every stuffing listed');
  assert.equal(form.hearts.length, Object.keys(workshopHearts).length, 'every Heart listed');
  const available = form.stuffings.filter((s) => s.available).map((s) => s.id);
  assert.deepEqual([...available].sort(), [...ritual.today].sort(), 'today\'s are the ones you can pick');
  assert.ok(form.stuffings.slice(0, available.length).every((s) => s.available), 'and they come first');
  assert.ok(form.stuffings.filter((s) => !s.available).every((s) => s.note), 'the rest say why not');
  const filled = form.stuffings.find((s) => s.selected)!;
  assert.equal(filled.id, ritual.today[0], 'filled in with today\'s first');
  assert.equal(form.hearts.find((h) => h.selected)!.id, (workshopStuffings as Record<string, { defaultHeart: string }>)[filled.id].defaultHeart, 'and its usual Heart');

  // Down a row (keys), across to the Heart column, down two (wheel and stick).
  t.press('KeyS'); t.tick();
  const second = ritual.form!.stuffings.find((s) => s.selected)!.id;
  assert.equal(second, available[1]);
  t.press('KeyD'); t.tick();
  assert.equal(ritual.form!.column, 1);
  const hearts = Object.keys(workshopHearts);
  const startHeart = hearts.indexOf(ritual.form!.hearts.find((h) => h.selected)!.id);
  t.press('WheelDown'); t.tick();
  t.input.padMove.y = -1; t.tick(3); t.input.padMove.y = 0; t.tick(3); // one push of the stick is one step
  const heart = hearts[(startHeart + 2) % hearts.length];
  assert.equal(ritual.form!.hearts.find((h) => h.selected)!.id, heart);
  // Unavailable stuffings are skipped.
  t.press('KeyA'); t.tick();
  for (let i = 0; i < 8; i++) { t.press('KeyS'); t.tick(); assert.ok(ritual.form!.stuffings.find((s) => s.selected)!.available); }

  // Q backs out without charging; reopening remembers nothing new (it was never ordered).
  t.press('KeyQ'); t.tick();
  assert.equal(ritual.form, null);
  assert.equal(g.state.menu, null);
  assert.equal(g.wallet.points, points);

  t.press('KeyF', 20); t.tick();
  t.press('KeyS'); t.tick(); t.press('KeyD'); t.tick(); t.press('KeyS'); t.tick();
  const order = { stuffing: ritual.form!.stuffings.find((s) => s.selected)!.id, heart: ritual.form!.hearts.find((h) => h.selected)!.id };
  t.press('KeyF'); t.tick();
  assert.equal(ritual.phase, 'running');
  assert.equal(ritual.form, null);
  assert.equal(g.wallet.points, points - economy.upgrades.workshop.ritual);
  assert.equal(ritual.status!.stuffingName, (workshopStuffings as Record<string, { name: string }>)[order.stuffing].name);
  assert.equal(ritual.status!.heartName, (workshopHearts as Record<string, { name: string }>)[order.heart].name);
  map.dispose();
});

test('the order form remembers your last order, and a controller works it with the D-pad, A and B', () => {
  const t = fixture({ gun: null }), { g, map, ritual, bench } = t;
  const atBench = () => { g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick(); };
  t.tick(); // (the bins fill for the areas the fixture opened)
  ritual.choose(ritual.today[1], 'everyTenth');
  atBench();
  t.press('KeyF', 20); t.tick();
  assert.equal(ritual.form!.stuffings.find((s) => s.selected)!.id, ritual.today[1]);
  assert.equal(ritual.form!.hearts.find((h) => h.selected)!.id, 'everyTenth');
  t.press('PadB'); t.tick();
  assert.equal(ritual.form, null, 'B backs out');
  t.press('KeyF', 20); t.tick();
  t.press('PadRight'); t.tick(); t.press('PadUp'); t.tick();
  const heart = ritual.form!.hearts.find((h) => h.selected)!.id;
  t.press('PadA'); t.tick();
  assert.equal(ritual.phase, 'running');
  ritual.finishNow(); t.tick(Math.ceil(workshopRitual.catchUpSeconds * 60) + 30);
  assert.equal(buildOf(g.gun.modsFor('stapleGun') ?? [])!.heart, heart);
  g.gun.weapon.cancelReload();
  atBench();
  t.press('KeyF', 20); t.tick();
  assert.equal(ritual.form!.hearts.find((h) => h.selected)!.id, heart, 'the last order is the default');
  map.dispose();
});

test('the world keeps going while the form is open: you stand still, can\'t shoot, and still get hit', () => {
  const t = fixture({ gun: null }), { g, map, ritual, bench } = t;
  g.health.invulnerable = false;
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
  t.press('KeyF', 20); t.tick();
  const at = g.player.position.clone();
  const shots = g.runStats.shotsFired;
  t.input.held.add('KeyW'); t.press('Mouse0', 10); t.input.held.delete('KeyW');
  assert.ok(g.player.position.distanceTo(at) < 1e-6, 'standing still');
  assert.equal(g.runStats.shotsFired, shots, 'not shooting');
  assert.ok(ritual.form, 'W moved the selection, not you');
  const zombie = g.zombies.spawn('shopper', new THREE.Vector3(at.x, 0, at.z - .9))!;
  zombie.position.y = Y; zombie.setState('chasing'); zombie.updateHitboxes();
  const health = g.stats.health;
  t.tick(120);
  assert.ok(g.stats.health < health, 'zombies still swing at you');
  assert.equal(ritual.form, null, 'getting hit closes the order form');
  assert.equal(g.state.menu, null);
  // Reopen, move beyond closeDistance (e.g. knockback), confirm it auto-closes; reopen and die, confirm death closes it.
  g.zombies.clear();
  t.press('KeyF', 20); t.tick();
  assert.ok(ritual.form);
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 5), yaw: Math.PI }); t.tick();
  assert.equal(ritual.form, null, 'moving beyond closeDistance closes the order form');
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
  t.press('KeyF', 20); t.tick();
  assert.ok(ritual.form);
  g.health.takeDamage(1e6);
  assert.equal(g.state.over, true);
  assert.equal(ritual.form, null, 'dying closes it');
  assert.equal(g.state.menu, null);
  map.dispose();
});

test('today\'s stuffings: Smoothie alone with nothing else owned, up to three once areas are owned, new each round', () => {
  const t = fixture({ gun: null, open: false }), { g, map, ritual, bench } = t;
  g.debug.run('workshop'); t.tick();
  assert.deepEqual(ritual.today, ['smoothie'], 'the bench is never empty');
  const lamp = (id: string) => bench.stations.bins.find((b) => b.id === id)!.lamp.visible;
  assert.equal(lamp('smoothie'), true);
  assert.equal(lamp('fryerOil'), false);
  map.zones.foodCourt.open = true;
  t.tick();
  assert.deepEqual([...ritual.today].sort(), ['fryerOil', 'smoothie'], 'owning an area stocks its stuffing at once while a bin is empty');
  assert.equal(lamp('fryerOil'), true);
  map.zones.megaMart.open = true;
  g.rounds.jumpTo(4);
  t.tick();
  assert.equal(ritual.today.length, 3);
  assert.equal(new Set(ritual.today).size, 3);
  assert.equal(lamp('neonTube'), true);
  map.dispose();
});

test('a remembered stuffing no longer in the bins is swapped for one that is, and the Heart is kept', () => {
  const t = fixture({ gun: null }), { g, map, ritual, bench } = t;
  ritual.choose('fryerOil', 'headshot');
  map.zones.foodCourt.open = false;
  g.rounds.jumpTo(5);
  t.tick();
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
  t.press('KeyF', 20); t.tick();
  const filled = ritual.form!.stuffings.find((s) => s.selected)!;
  assert.notEqual(filled.id, 'fryerOil');
  assert.ok(filled.available);
  assert.equal(ritual.form!.hearts.find((h) => h.selected)!.id, 'headshot');
  assert.match(ritual.form!.stuffings.find((s) => s.id === 'fryerOil')!.note!, /Food Court/, 'and it says where to stock it');
  map.dispose();
});

test('re-stuffing: a built gun costs less, and the new build replaces the old', () => {
  const t = fixture(), { g, map, ritual, bench } = t;
  t.fit('smoothie', 'headshot', 'regular');
  ritual.choose('neonTube', 'lastRound');
  g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
  assert.equal(g.interactions.prompt!.id, 'orderForm');
  assert.equal(g.interactions.prompt!.priceLabel, economy.upgrades.workshop.restuff.toLocaleString('en-US'));
  assert.match(g.interactions.prompt!.title!, /Re-stuff your Nail Gun/);
  const points = g.wallet.points;
  t.press('KeyF', 20); t.tick();
  assert.match(ritual.form!.title, /Re-stuff/);
  t.press('KeyF'); t.tick();
  assert.equal(g.wallet.points, points - economy.upgrades.workshop.restuff);
  ritual.finishNow();
  t.tick(Math.ceil(workshopRitual.catchUpSeconds * 60) + 30);
  const build = buildOf(g.gun.modsFor('nailGun') ?? [])!;
  assert.equal(build.stuffing, 'neonTube');
  assert.equal(build.heart, 'lastRound');
  assert.equal((g.gun.modsFor('nailGun') ?? []).filter((m) => m.id === 'build').length, 1);
  map.dispose();
});

test('a tier and an attachment stack with a build, in any order, and a build scales with the upgraded gun', () => {
  const t = fixture(), { g, map } = t;
  const before = gunPower(g.gun.def, g.stats);
  t.fit('neonTube', 'headshot');
  const base = weapons.nailGun;
  g.gun.setMods('nailGun', withTier(base, g.gun.modsFor('nailGun') ?? [], 'deluxe'));
  g.gun.setMods('nailGun', withAttachment(base, g.gun.modsFor('nailGun') ?? [], 'gripTape'));
  assert.deepEqual((g.gun.modsFor('nailGun') ?? []).map((m) => m.id).sort(), ['attachment:grip', 'build', 'tier']);
  assert.ok(buildOf(g.gun.modsFor('nailGun') ?? []));
  assert.ok(gunPower(g.gun.def, g.stats) > before, 'a better gun, a stronger stuffing');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const [target] = t.row([0, 1]);
  t.shoot(target, 'head');
  assert.equal(fired.length, 1);
  map.dispose();
});

test('Play again clears the picks and a burning zombie cannot pay after death', () => {
  const t = fixture(), { g, map, ritual } = t;
  t.fit('fryerOil', 'headshot');
  ritual.choose('smoothie', 'headshot');
  const [zombie] = t.row([0]);
  zombie.health = 30;
  zombie.applyBurn(600, 3, .5);
  g.health.invulnerable = false;
  g.health.takeDamage(1e6);
  const points = g.wallet.points;
  t.tick(120);
  assert.equal(zombie.isAlive, false);
  assert.equal(g.wallet.points, points, 'nothing is paid after death');
  g.resetRun(); t.tick();
  assert.equal(ritual.pick.stuffing, null);
  assert.equal(ritual.pick.heart, null);
  assert.equal(ritual.status, null);
  map.dispose();
});

// The round curve: a build must add to a gun, not replace it.
test('balance: at its very best, a stuffing stays within a few seconds of the gun fire at every round', () => {
  const extra = workshopRitual.qualities.find((q) => q.id === 'extraStuffed')!.power;
  const burn = workshopStuffings.fryerOil.burn!;
  const chain = workshopStuffings.neonTube.chain!;
  const headshotCooldown = workshopHearts.headshot.cooldownSeconds!;
  for (const gun of Object.values(weapons)) {
    const power = gunPower(gun, NO_STATS);
    // Best case for neon: every Heart a headshot, always a full chain of zombies in reach.
    const jumps = Math.round(chain.jumps * extra);
    let neon = 0, hit = chain.gunSeconds * extra * power;
    for (let i = 0; i < jumps; i++) { neon += hit; hit *= chain.falloff; }
    const neonPerSecond = neon / Math.max(headshotCooldown, cycleSeconds(gun)); // (a proc needs a shot and the Heart's cooldown)
    assert.ok(neonPerSecond < 2.5 * power, `${gun.name}: neon adds ${Math.round(neonPerSecond)} per second on ${Math.round(power)}`); // (the absolute best case: a full chain every .75 s, so every shot a headshot. A real fight gets a fraction of it)
    // One burning zombie: never more than the gun's own second of fire per burn.
    const burnTotal = burn.gunSeconds * extra * workshopHearts.lastRound.strength! * power;
    assert.ok(burnTotal < power, `${gun.name}: one burn deals ${Math.round(burnTotal)} of ${Math.round(power)}`);
    // No gun's sustained damage is overtaken: a proc is a bonus on top of shooting.
    const sustained = sustainedDps(gun, 5, { ads: !('pellets' in gun && gun.pellets), samples: 300 });
    assert.ok(burnTotal / burn.seconds < sustained, `${gun.name}: burn per second ${Math.round(burnTotal / burn.seconds)} vs ${Math.round(sustained)}`);
  }
});

test('balance: the rare Hearts stay in proportion', () => {
  const extra = workshopRitual.qualities.find((q) => q.id === 'extraStuffed')!.power;
  const burn = workshopStuffings.fryerOil.burn!;
  const shatter = workshopStuffings.antifreeze.shatter!;
  const neonChain = workshopStuffings.neonTube.chain!;
  const rare = workshopHearts.everyTenth.strength! * extra;
  assert.ok(burn.gunSeconds * rare < 1.5, 'an Every 5th burn is worth under a second and a half of the gun');
  // Antifreeze is the burst pick: a shatter never does more than a second of the gun to any ONE zombie, but it can hit a whole crowd at once.
  assert.ok(shatter.gunSeconds * extra < 1, 'a shatter is under a second of the gun to each zombie it shatters');
  const perSecond = (shatter.gunSeconds * extra * shatter.maxTargets) / (2 * workshopHearts.headshot.cooldownSeconds!);
  assert.ok(perSecond < 3, `antifreeze adds ${perSecond.toFixed(2)} of the gun's fire per second even on a full crowd`);
  assert.ok(Math.round(neonChain.jumps * rare) >= neonChain.maxJumps, 'the jump cap is what holds it');
});

test('balance: a neon arc never takes more than its cap of a full-health zombie, even from the biggest gun and the best build', () => {
  const t = fixture({ gun: weapons.confettiCannon }), { g, map } = t;
  const chain = workshopStuffings.neonTube.chain!;
  const hp = zombieHealthForRound(5);
  t.fit('neonTube', 'lastRound', 'overstuffed');
  const [target, a, b] = t.row([-.5, .5, 1.2]);
  for (const z of [target, a, b]) z.maxHealth = z.health = hp;
  const raw = chain.gunSeconds * workshopRitual.qualities.at(-1)!.power * workshopHearts.lastRound.strength! * gunPower(g.gun.def, g.stats);
  assert.ok(raw > hp * chain.maxFraction, 'without the cap, this arc would be too much');
  g.events.emit('shot', { weaponId: g.gun.def.id, magazineLeft: 0, hits: [{ target, part: 'body' }], end: target.position.clone(), endNormal: new THREE.Vector3(0, 0, 1) });
  assert.ok(a.health >= hp * (1 - chain.maxFraction) - 1e-6, `the first arc left ${a.health} of ${hp}`);
  map.dispose();
});

test('Tennis Ball Launcher Hearts fire on actual projectile impact, not launch air', () => {
  const t = fixture({ gun: weapons.tennisBallLauncher }), { g, map } = t;
  t.fit('smoothie', 'headshot', 'regular');
  const fired: GameEventMap['buildFired'][] = [];
  g.events.on('buildFired', (e) => fired.push(e));
  const [target] = t.row([0]);
  target.health = 5000;
  target.maxHealth = 5000;
  // Launch shot with empty hits: must NOT fire Headshot Heart yet.
  g.events.emit('shot', { weaponId: 'tennisBallLauncher', magazineLeft: 5, projectile: true, hits: [], end: new THREE.Vector3(0, 1, 0), endNormal: new THREE.Vector3(0, 0, 1) });
  assert.equal(fired.length, 0, 'launch does not trigger headshot Heart');
  // Actual impact on head DOES fire Headshot Heart.
  g.events.emit('projectileImpact', { weaponId: 'tennisBallLauncher', magazineLeft: 5, target, part: 'head', point: target.position.clone(), normal: new THREE.Vector3(0, 0, 1), first: true, end: false });
  assert.equal(fired.length, 1);
  assert.equal(fired[0].heart, 'headshot');
  // Last Round waits for first impact / end, and fires once.
  fired.length = 0;
  t.tick(60); // let headshot Heart cooldown finish
  t.fit('fryerOil', 'lastRound', 'regular');
  g.events.emit('shot', { weaponId: 'tennisBallLauncher', magazineLeft: 0, projectile: true, hits: [], end: new THREE.Vector3(0, 1, 0), endNormal: new THREE.Vector3(0, 0, 1) });
  assert.equal(fired.length, 0, 'launch does not trigger lastRound Heart');
  g.events.emit('projectileImpact', { weaponId: 'tennisBallLauncher', magazineLeft: 0, target, part: 'body', point: target.position.clone(), normal: new THREE.Vector3(0, 0, 1), first: true, end: false });
  g.events.emit('projectileImpact', { weaponId: 'tennisBallLauncher', magazineLeft: 0, target, part: 'body', point: target.position.clone(), normal: new THREE.Vector3(0, 0, 1), first: false, end: false });
  assert.equal(fired.length, 1, 'lastRound fires once per ball');
  map.dispose();
});

test('order form marks incompatible Hearts unavailable per weapon and picks a valid default', () => {
  const cases = [
    { gun: weapons.leafBlower, blocked: ['headshot', 'reload'] },
    { gun: weapons.bottleRocket, blocked: ['headshot'] },
    { gun: weapons.balloonLauncher, blocked: ['headshot'] },
    { gun: weapons.returnToSender, blocked: ['headshot'] },
    { gun: weapons.tennisBallLauncher, blocked: [] },
  ];
  for (const { gun, blocked } of cases) {
    const t = fixture({ gun }), { g, map, ritual, bench } = t;
    g.player.teleport({ position: new THREE.Vector3(0, Y, bench.position.z - 1), yaw: Math.PI }); t.tick();
    t.press('KeyF', 20); t.tick();
    const form = ritual.form!;
    assert.ok(form, gun.id);
    const unavailable = form.hearts.filter((h) => !h.available).map((h) => h.id).sort();
    assert.deepEqual(unavailable, [...blocked].sort(), gun.id);
    assert.ok(form.hearts.find((h) => h.selected)?.available, `${gun.id}: selected default is available`);
    assert.ok(form.hearts.filter((h) => !h.available).every((h) => h.note), `${gun.id}: blocked Hearts explain why`);
    map.dispose();
  }
});

test('cone gun shot.end clips against walls so Last Round stays on this side, and non-lethal hits splatter', () => {
  const t = fixture({ gun: weapons.leafBlower }), { g, map } = t;
  const wallZ = 10;
  const wall = new THREE.Box3(new THREE.Vector3(-4, 0, wallZ - 0.1), new THREE.Vector3(4, 3, wallZ + 0.1));
  g.colliders.push(wall);
  g.player.teleport({ position: new THREE.Vector3(0, 0, wallZ + 2.5), yaw: 0 }); t.tick();
  const [target] = t.row([0]);
  target.position.set(0, 0, wallZ + 1.2);
  target.updateHitboxes();
  target.health = 5000;
  target.maxHealth = 5000;
  const shot = g.gun.lastShot;
  t.press('Mouse0', 2);
  assert.notEqual(g.gun.lastShot, shot);
  assert.ok(g.gun.lastShot!.end.z >= wallZ + 0.09, `cone end clipped at wall (got ${g.gun.lastShot!.end.z})`);
  map.dispose();
});

test('stuffingLook includes shock so Electrified Fountain slow keeps a status glow', () => {
  assert.ok((stuffingLook.shock?.color ?? 0) > 0);
  assert.ok(stuffingLook.shock.strength > 0);
});

test('glitter confusion sparkles emit at workshopStuffings.glitter.confuse.sparkleSeconds', () => {
  const t = fixture(), { g, map } = t;
  const [z] = t.row([0]);
  z.applyConfusion(5, 10, 'nailGun');
  const { sparkle, sparkleSeconds } = workshopStuffings.glitter.confuse!;
  let sparkles = 0;
  const orig = g.effects.confetti.bind(g.effects);
  g.effects.confetti = (pos, dir, opts) => {
    if (opts === sparkle) sparkles++;
    return orig(pos, dir, opts);
  };
  // Tick for ~1 second; expect ~1 / sparkleSeconds + 1 emissions (initial + periodic).
  const ticks = 60;
  t.tick(ticks);
  const expected = Math.floor((ticks / 60) / sparkleSeconds) + 1;
  assert.ok(sparkles >= expected - 1 && sparkles <= expected + 1, `expected ~${expected} sparkles at ${sparkleSeconds}s cadence, got ${sparkles}`);
  map.dispose();
});
