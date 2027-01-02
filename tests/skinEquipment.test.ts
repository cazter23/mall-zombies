import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, snapshot, dt, type HeadlessGameRun } from './helpers/headlessGame.ts';
import type { GameInstance } from '../src/game/createGame.ts';
import type { ZombieLike } from '../src/game/events.ts';
import { createSkinSave } from '../src/game/skinSave.ts';
type SkinSave = ReturnType<typeof createSkinSave>;
import { skins, skinStorage, skinContrast, locker } from '../src/config/skins.ts';
import { weapons, melee } from '../src/config/weapons.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { gunStyle } from '../src/config/gunStyle.ts';
import { workshopStuffings, workshopRitual } from '../src/config/workshop.ts';
import { createViewmodel } from '../src/weapons/viewmodel.ts';
import { buildWeaponDisplay } from '../src/weapons/models/index.ts';
import { receiptLinesFor } from '../src/ui/screens.ts';

type GunId = keyof typeof skins;
type DisposableMap = GameInstance['map'] & { dispose?: () => void; areaUnlocks?: { openAll: () => void } };
type StandardMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
type WorkshopInstance = { ritual: { choose: (s: string, h: string) => void; phase: string; finishNow: () => void } };
type WallBuyFeature = { kind: string; weapon?: string; position: THREE.Vector3; normal: THREE.Vector3 };
const mockZombie: ZombieLike = { type: { id: 'shopper' }, position: new THREE.Vector3(), isAlive: false };

function memory() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
}
function unlock(save: SkinSave, gunId: GunId) {
  const skin = skins[gunId][0];
  save.record(gunId, skin.id, skin.challenge!.count, true);
  assert.equal(save.equip(gunId, skin.id), true);
}
function game(context: TestContext, storage: ReturnType<typeof memory>) {
  const scene = new THREE.Scene();
  const save = createSkinSave({ storage });
  let g: GameInstance | undefined;
  const viewmodel = createViewmodel(Object.values(weapons), melee.boxCutter, { skinFor: (id: string) => g?.skins.skinFor(id) });
  const run = headlessGame({ scene, skinSave: save, saveStorage: storage, viewmodel });
  g = run.g;
  const map = g.map as DisposableMap;
  context.after(() => map.dispose?.());
  const camera = new THREE.PerspectiveCamera();
  return { ...run, save, scene, viewmodel,
    held(name: string) {
      viewmodel.update(dt, camera, { weapon: g!.gun.weapon, shownDef: g!.gun.shownDef, aimAmount: 0, player: g!.player });
      const meshes: StandardMesh[] = [];
      viewmodel.scene.traverseVisible((node) => { if (node instanceof THREE.Mesh && node.name === name) meshes.push(node as StandardMesh); });
      return meshes[0]?.material.color.getHex();
    },
  };
}

test('equipped base coats appear in hand, on a real wall purchase and on YOUR conveyor gun; walls stay factory issue', context => {
  const storage = memory();
  const save = createSkinSave({ storage });
  unlock(save, 'stapleGun'); unlock(save, 'priceGun');
  const t = game(context, storage), { g } = t;
  t.tick(); g.rounds.update = () => {}; g.zombies.clear();
  assert.equal(t.held('stapleHousing'), skins.stapleGun[0].palette.body);
  const wb = (g.map.features ?? []).find((f) => f.kind === 'wallBuy' && f.weapon === 'priceGun') as unknown as WallBuyFeature | undefined;
  assert.ok(wb);
  const position = wb.position.clone().addScaledVector(wb.normal, 1); position.y = 0;
  g.player.teleport({ position, yaw: Math.atan2(wb.normal.x, wb.normal.z) });
  g.wallet.earn(10000); t.tick();
  assert.equal(g.interactions.prompt?.id, 'priceGun');
  t.press('KeyF', 30); t.tick(40);
  assert.equal(g.gun.def.id, 'priceGun');
  // The first coloured display mesh is the body on every gun; compare actual held surfaces by colour.
  t.held('unused');
  const held: Array<number | undefined> = [];
  t.viewmodel.scene.traverseVisible((node) => { if (node instanceof THREE.Mesh) held.push((node.material as THREE.MeshStandardMaterial).color?.getHex()); });
  assert.ok(held.includes(skins.priceGun[0].palette.body));
  const wall = buildWeaponDisplay(weapons.priceGun);
  const wallColors: number[] = [];
  wall.traverse((node) => { if (node instanceof THREE.Mesh) wallColors.push((node.material as THREE.MeshStandardMaterial).color.getHex()); });
  assert.ok(wallColors.includes(weapons.priceGun.viewmodel.bodyColor));
  assert.ok(!wallColors.includes(skins.priceGun[0].palette.body));
  (g.map as DisposableMap).areaUnlocks?.openAll();
  const wsEntry = g.features.list.find((f) => f.feature.kind === 'workshop');
  assert.ok(wsEntry);
  const bench = wsEntry.feature as unknown as { position: THREE.Vector3 };
  const ritual = (wsEntry.instance as unknown as WorkshopInstance).ritual;
  g.player.teleport({ position: new THREE.Vector3(bench.position.x, Number(g.map.zones.upstairs.floorY ?? 6.3), bench.position.z - 1), yaw: Math.PI });
  ritual.choose('smoothie', 'headshot'); t.tick(); t.press('KeyF', 20); t.press('KeyF'); t.tick();
  assert.equal(ritual.phase, 'running');
  const display = t.scene.getObjectByName('ritualGun');
  assert.ok(display);
  const conveyorColors: number[] = [];
  display.traverse((node) => { if (node instanceof THREE.Mesh) conveyorColors.push((node.material as THREE.MeshStandardMaterial).color.getHex()); });
  assert.ok(conveyorColors.includes(skins.priceGun[0].palette.body));
  ritual.finishNow(); t.tick(Math.ceil(workshopRitual.catchUpSeconds / dt) + 3); t.tick(40);
  assert.equal(g.gun.def.id, 'priceGun');
  t.held('unused');
  const builtColors: Array<number | undefined> = [];
  t.viewmodel.scene.traverseVisible((node) => { if (node instanceof THREE.Mesh) builtColors.push((node.material as THREE.MeshStandardMaterial).color?.getHex()); });
  assert.ok(builtColors.includes(skins.priceGun[0].palette.body));
  assert.ok(t.viewmodel.scene.getObjectByName('buildPatch'));
});

test('locked, unknown, wrong-gun and malformed equipped saves safely fall back to Default', context => {
  for (const equipped of [{ stapleGun: 'night-shift' }, { stapleGun: 'unknown' }, { stapleGun: 'carbon-copy' }, { stapleGun: 123 }, null]) {
    const storage = memory();
    storage.setItem(skinStorage.key, JSON.stringify({ version: skinStorage.version, equipped, progress: {}, unlocked: {} }));
    const t = game(context, storage);
    assert.equal(t.g.skins.skinFor('stapleGun'), 'default');
    assert.equal(t.held('stapleHousing'), weapons.stapleGun.viewmodel.bodyColor);
    assert.equal(t.save.equip('stapleGun', 'night-shift'), false);
    assert.equal(t.save.equip('stapleGun', 'unknown'), false);
    assert.equal(t.save.equip('unknown', 'default'), false);
  }
});

test('equipped choices survive Play again and a new game on the same storage; defaults can replace them', context => {
  const storage = memory(), save = createSkinSave({ storage });
  unlock(save, 'stapleGun'); unlock(save, 'rivetRifle');
  const t = game(context, storage);
  t.g.gun.give(weapons.rivetRifle); t.tick(40);
  assert.equal(t.held('receiver'), skins.rivetRifle[0].palette.body);
  t.g.resetRun();
  const fresh = game(context, storage);
  assert.deepEqual(snapshot(t.g), snapshot(fresh.g));
  assert.deepEqual(t.g.skins.serialize(), fresh.g.skins.serialize());
  assert.deepEqual(t.g.challenges.snapshot(), fresh.g.challenges.snapshot());
  assert.equal(t.held('stapleHousing'), skins.stapleGun[0].palette.body);
  assert.equal(t.save.equip('stapleGun', 'default'), true);
  t.g.resetRun();
  assert.equal(t.held('stapleHousing'), weapons.stapleGun.viewmodel.bodyColor);
  assert.equal(game(context, storage).g.skins.skinFor('stapleGun'), 'default');
});

test('Continue restores the run coat and unlock receipt, flushes mastery, and matches the round-start state exactly', context => {
  const storage = memory(), save = createSkinSave({ storage });
  unlock(save, 'stapleGun');
  save.record('priceGun', 'red-tag', skins.priceGun[0].challenge!.count - 1); save.flush();
  const t = game(context, storage), { g } = t;
  t.tick();
  g.events.emit('kill', { weaponId: 'priceGun', zombie: mockZombie, headshot: false, melee: false });
  g.events.emit('kill', { weaponId: 'nailGun', zombie: mockZombie, headshot: false, melee: false });
  g.rounds.jumpTo(2); t.tick();
  const atStart = g.saveGame.serializeNow();
  assert.equal(g.saveSteps.includes('skins'), true);
  assert.equal(g.saveSteps.includes('challenges'), true);
  assert.equal(g.saveGame.saveAndQuit(), true);
  assert.equal(createSkinSave({ storage }).progress('nailGun', 'aftermarket'), 1, 'runSaved flushes progress');
  // A later locker choice affects the next Play, not the saved run.
  const lockerSave = createSkinSave({ storage }); lockerSave.equip('stapleGun', 'default');
  const resumed = game(context, storage);
  assert.equal(resumed.g.skins.skinFor('stapleGun'), 'default');
  assert.equal(resumed.g.saveGame.load(), true);
  assert.deepEqual(resumed.g.saveGame.serializeNow(), atStart);
  assert.equal(resumed.held('stapleHousing'), skins.stapleGun[0].palette.body);
  assert.deepEqual(resumed.g.challenges.earned, [{ gunId: 'priceGun', skinId: 'red-tag' }]);
  assert.equal(resumed.save.progress('nailGun', 'aftermarket'), 1);
  resumed.g.resetRun();
  const fresh = game(context, storage);
  assert.deepEqual(snapshot(resumed.g), snapshot(fresh.g));
  assert.deepEqual(resumed.g.skins.serialize(), fresh.g.skins.serialize());
  assert.deepEqual(resumed.g.challenges.snapshot(), fresh.g.challenges.snapshot());
});

test('receipt names only skins unlocked during this run, and combines multiple unlocks on one line', context => {
  const storage = memory(), t = game(context, storage), { g } = t;
  const receipt = () => g.death.summary ? receiptLinesFor(g.death.summary).filter(([label]) => label === locker.receiptLabel) : [];
  t.save.record('stapleGun', 'night-shift', skins.stapleGun[0].challenge!.count - 1);
  t.save.record('priceGun', 'red-tag', skins.priceGun[0].challenge!.count - 1);
  g.events.emit('kill', { weaponId: 'stapleGun', zombie: mockZombie, headshot: false, melee: false });
  g.events.emit('kill', { weaponId: 'priceGun', zombie: mockZombie, headshot: false, melee: false });
  g.health.takeDamage(10000);
  assert.deepEqual(receipt(), [[locker.receiptLabel, 'Night Shift · Red Tag']]);
  g.resetRun(); g.health.takeDamage(10000);
  assert.deepEqual(receipt(), []);
});

// A body must read against every stuffing patch and warranty tier: directly (contrast with that colour), or through the dark rim round the patch,
// the tag and the collar (contrast with the rim ink, which itself contrasts with every one of them).
test('every configured skin body reads against all six stuffings and every warranty tier, directly or through the dark rim', () => {
  const luminance = (hex: number) => {
    const rgb = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(channel => {
      const value = channel / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const ratio = (x: number, y: number) => { const a = luminance(x), b = luminance(y); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
  assert.equal(Object.keys(skins).length, Object.keys(weapons).length, 'every gun has its skins');
  assert.equal(Object.keys(workshopStuffings).length, 6);
  for (const other of [...Object.values(workshopStuffings), ...upgrades.tiers]) {
    assert.ok(ratio(gunStyle.rim.color, other.color) >= skinContrast.minimum, `the rim ink stands out from ${other.name}`);
  }
  // What the rim opens up: a cream body, which fails against Popcorn Butter and Platinum directly, reads through the rim.
  assert.ok(ratio(0xf3e3b8, 0xfff2b8) < skinContrast.minimum && ratio(0xf3e3b8, gunStyle.rim.color) >= skinContrast.minimum);
  for (const [gunId, entries] of Object.entries(skins)) for (const skin of entries) {
    assert.equal(entries.length, 5); assert.deepEqual(entries.map(entry => entry.slot), [1, 2, 3, 4, 5]); // (4 and 5: the Closing Time rewards)
    assert.ok(Number.isInteger(skin.palette.body));
    for (const other of [...Object.values(workshopStuffings), ...upgrades.tiers]) {
      const direct = ratio(skin.palette.body, other.color);
      const throughRim = Math.min(ratio(skin.palette.body, gunStyle.rim.color), ratio(gunStyle.rim.color, other.color));
      assert.ok(Math.max(direct, throughRim) >= skinContrast.minimum, `${gunId}/${skin.name} vs ${other.name}: ${direct} direct, ${throughRim} through the rim`);
    }
  }
});

test('equip writes win over stale storage for that gun while preserving another writer\'s progress and choices', () => {
  const storage = memory(), first = createSkinSave({ storage });
  unlock(first, 'stapleGun'); unlock(first, 'rivetRifle');
  const second = createSkinSave({ storage });
  second.record('nailGun', 'aftermarket', 212); second.flush();
  first.equip('stapleGun', 'default');
  const loaded = createSkinSave({ storage });
  assert.equal(loaded.equippedFor('stapleGun'), 'default');
  assert.equal(loaded.equippedFor('rivetRifle'), 'carbon-copy');
  assert.equal(loaded.progress('nailGun', 'aftermarket'), 212);
});

// --- Review fix: a skinned model is built when its gun is first held in that skin, not at start-up --------------------

test('only default gun models exist at start; a skin is built once on first use and wears the sleeves already on', context => {
  const storage = memory();
  const save = createSkinSave({ storage });
  unlock(save, 'stapleGun');
  const t = game(context, storage), { g } = t;
  const count = (name: string) => { let n = 0; t.viewmodel.scene.traverse((node) => { if (node instanceof THREE.Mesh && node.name === name) n += 1; }); return n; };
  const sleeves = () => {
    const worn = new Map<string, THREE.Material | THREE.Material[]>();
    t.viewmodel.scene.traverseVisible((node) => { if (node instanceof THREE.Mesh && node.userData.sleevePart) worn.set(node.userData.sleevePart, node.material); });
    return worn;
  };
  // (Only the gun in hand is in the viewmodel scene, so there is one housing at a time: weapons/viewmodel.js.)
  const housing = (): StandardMesh => {
    let found: StandardMesh | null = null;
    t.viewmodel.scene.traverse((node) => { if (node instanceof THREE.Mesh && node.name === 'stapleHousing') found ??= node as StandardMesh; });
    assert.ok(found);
    return found;
  };
  assert.equal(count('stapleHousing'), 1);
  assert.equal(housing().material.color.getHex(), weapons.stapleGun.viewmodel.bodyColor, 'no skinned twin before the gun is held');
  t.viewmodel.setSleeves('cardigan'); // put on before the skinned model exists
  t.tick(); g.rounds.update = () => {}; g.zombies.clear();
  assert.equal(t.held('stapleHousing'), skins.stapleGun[0].palette.body);
  assert.equal(count('stapleHousing'), 1, 'the skinned twin took the place of the default model in the scene');
  const twin = housing();
  const onSkin = sleeves();
  assert.ok(onSkin.size > 0, 'the staple gun model has sleeve parts');

  g.gun.give(weapons.priceGun); t.tick(60); // (a default-look gun: its sleeves were styled by the first scan)
  t.held('unused');
  const onDefault = sleeves();
  let compared = 0;
  for (const [part, material] of onSkin) {
    if (!onDefault.has(part)) continue;
    compared += 1;
    assert.equal(material, onDefault.get(part), part + ' wears the cardigan on the late-built model');
  }
  assert.ok(compared > 0, 'both models share at least one sleeve part');

  t.viewmodel.setSleeves(null);
  t.held('unused');
  const bare = sleeves();
  for (const [part, material] of onDefault) if (bare.has(part)) assert.notEqual(bare.get(part), material, part + ' goes back to bare');

  assert.equal(count('stapleHousing'), 0, 'the staple gun left the scene with the Price Gun in hand');
  t.press('Digit1'); t.tick(60); // (slot 1: back to the staple gun)
  t.held('unused');
  assert.equal(housing(), twin, 'the twin is built once: holding the gun again shows the same model');
});
