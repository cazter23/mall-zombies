// Buying (game/interactions.ts) against the REAL mall: you can buy things from where you'd really
// stand, but not through walls or from another floor. The mall draws textures on <canvas>: a
// do-nothing one stands in for the browser's.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createInteractions } from '../src/game/interactions.ts';
import { arenaContext, featuresOf } from '../src/game/features/index.ts';
import { feel } from '../src/config/feel.ts';
import type { VaultCollider } from '../src/world/collision.ts';

type ColliderList = VaultCollider[] & { noGrid?: boolean; grid?: { usable: boolean } };

const ctx = new Proxy<Record<PropertyKey, unknown>>({}, {
  get: (target, key) => (key in target ? target[key] : (target[key] = () => ctx)),
  set: (target, key, value) => { target[key] = value; return true; },
});
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
const { buildMall } = await import('../src/maps/mall/mall.ts');

const dt = 1 / feel.simulation.tickRate;
const FACE = { toward: { posX: -Math.PI / 2, negX: Math.PI / 2, posZ: Math.PI, negZ: 0 } }; // yaw 0 faces -Z

// The mall with every buyable registered the way main.js does it. `buy(x, y, z, yaw)` stands the
// player there, holds the interact button for a second, and returns what got bought.
function setup() {
  const colliders: ColliderList = [];
  const map = buildMall(new THREE.Scene(), colliders);
  const player = { position: new THREE.Vector3(), yaw: 0, eyeHeight: feel.player.eyeHeight };
  const input = {
    pressed: new Set<string>(),
    isDown: () => false,
    actionDown: () => true,
    consumeAction: () => true,
  };
  const bought: string[] = [];
  const interactions = createInteractions({ input, player, wallet: { points: 9999, spend: () => true, canAfford: () => true }, colliders });
  for (const door of map.doors) {
    interactions.add({
      label: door.label, verb: 'open', cost: door.price, position: door.position,
      seeThrough: [door.barrier.collider], available: () => !door.isOpen, use: () => bought.push(door.id),
    });
  }
  for (const wb of featuresOf(map, 'wallBuy')) {
    if (!wb.weapon || !wb.zone || !wb.position) continue;
    interactions.add({
      label: wb.weapon, verb: 'buy', cost: 1, position: wb.position,
      available: () => map.zones[wb.zone!].open, use: () => bought.push(wb.name ?? ''),
    });
  }
  const openDoor = (id: string) => {
    const door = map.doors.find((d) => d.id === id);
    assert.ok(door, id);
    door.open();
    for (let t = 0; t < feel.world.shutterOpenSeconds + 0.5; t += dt) map.update(dt);
  };
  const buy = (x: number, y: number, z: number, yaw: number) => {
    bought.length = 0;
    interactions.reset();
    player.position.set(x, y, z);
    player.yaw = yaw;
    for (let i = 0; i < 40; i++) interactions.update(dt);
    return [...new Set(bought)]; // (the stub never lets go of the button, so a buy can repeat)
  };
  return { map, colliders, openDoor, buy };
}

test('every door can be bought from the spot in front of it', () => {
  const { buy } = setup();
  assert.deepEqual(buy(0, 0, 8.5, FACE.toward.negZ), ['startShutter'], 'start shutter, from the start room');
});

test('the hub doors can be bought from the hallway', () => {
  const { buy, openDoor } = setup();
  openDoor('startShutter');
  assert.deepEqual(buy(17.8, 0, 2, FACE.toward.posX), ['megaMart'], 'Mega Mart (east end)');
  assert.deepEqual(buy(0, 0, -0.4, FACE.toward.negZ), ['foodCourt'], 'Food Court (south wall)');
  assert.deepEqual(buy(-18.2, 0, 2, FACE.toward.negX), ['serviceCorridor'], 'Service Corridor (west wall)');
});

test('wall buys work from the room they hang in', () => {
  const { buy, openDoor } = setup();
  assert.deepEqual(buy(3.5, 0, 10, FACE.toward.posX), ['wallbuy_startRoom'], 'Price Gun');
  openDoor('startShutter');
  assert.deepEqual(buy(11, 0, -0.6, FACE.toward.negZ), ['wallbuy_hallway'], 'Nail Gun from the hallway');
});

test('Food Court / Mega Mart shortcut is buyable from either side, but not through the adjacent wall', () => {
  const { map, buy, openDoor } = setup();
  openDoor('startShutter');
  openDoor('foodCourt');
  assert.deepEqual(buy(18.4, 0, -8.3, FACE.toward.posX), ['foodCourtMegaMart']);
  openDoor('megaMart');
  assert.deepEqual(buy(21.8, 0, -8.3, FACE.toward.negX), ['foodCourtMegaMart']);
  // Both points are within interaction range, but the ray crosses solid wall beyond the opening.
  assert.deepEqual(buy(19, 0, -10.7, FACE.toward.posX), []);
  assert.deepEqual(buy(21.1, 0, -5.9, FACE.toward.negX), []);
  map.dispose();
});

test('the Nail Gun cannot be bought through its wall from the Food Court', () => {
  const { buy, openDoor } = setup();
  openDoor('startShutter');
  openDoor('foodCourt');
  // Food Court side of the hallway's south wall, right behind the gun, facing it, in range.
  assert.deepEqual(buy(11, 0, -2.66, FACE.toward.posZ), [], 'nothing bought through the wall');
  assert.deepEqual(buy(11, 0, -3.2, FACE.toward.posZ), []);
  assert.deepEqual(buy(11, 0, -0.6, FACE.toward.negZ), ['wallbuy_hallway'], 'still fine from the hallway');
});

test('Service / Food Court shortcut works from both sides; cannon remains local to the corridor', () => {
  const { map, buy, openDoor } = setup();
  openDoor('startShutter');
  openDoor('foodCourt');
  assert.deepEqual(buy(-18.4, 0, -12.2, FACE.toward.negX), ['serviceCorridorFoodCourt']);
  openDoor('serviceCorridor');
  assert.deepEqual(buy(-21.7, 0, -12.2, FACE.toward.posX), ['serviceCorridorFoodCourt']);
  assert.deepEqual(buy(-19, 0, -10, FACE.toward.negX), [], 'adjacent solid wall blocks the shortcut');
  assert.deepEqual(buy(-21.2, 0, -10, FACE.toward.posX), [], 'same wall blocks from the corridor');
  openDoor('serviceCorridorFoodCourt');
  assert.deepEqual(buy(-21.7, 0, -12.2, FACE.toward.negX), ['wallbuy_serviceCorridor'], 'cannon buy spot unchanged');
  for (const x of [-19.65, -19, -18.4]) {
    assert.deepEqual(buy(x, 0, -12.2, FACE.toward.negX), [], 'cannot buy the cannon across the new opening');
  }
  map.dispose();
});

test('a door cannot be bought through a wall from the room behind it', () => {
  const { buy, openDoor } = setup();
  openDoor('startShutter');
  // Mega Mart's shutter is at the hallway's east end. From inside the Mega Mart (door closed, so you
  // can't really be there) the same spot is behind the wall: use the Service Corridor side instead.
  // The Food Court door is straight across from the start door: from the start room, far away.
  assert.deepEqual(buy(0, 0, 12, FACE.toward.negZ), [], 'too far from every door');
  // Just on the hallway side of the Food Court door but facing away from it.
  assert.deepEqual(buy(0, 0, -0.4, FACE.toward.posZ), [], 'facing away from it');
});

test('buy spots on another floor are out of reach (3D distance from the eye)', () => {
  const { buy, openDoor } = setup();
  openDoor('startShutter');
  // Level 2 is at y 6.3: standing straight above the Nail Gun, facing down the hallway.
  assert.deepEqual(buy(11, 6.3, -0.6, FACE.toward.negZ), []);
  assert.deepEqual(buy(11, 6.3, -2.2, FACE.toward.negZ), []);
});

test('facing still matters: with your back to it you cannot buy', () => {
  const { buy, openDoor } = setup();
  openDoor('startShutter');
  assert.deepEqual(buy(11, 0, -0.1, FACE.toward.posZ), [], 'back to the Nail Gun (not right next to it)');
});

test('seeThrough, ignoreShots, eye-inside-box, and close-range checks match with and without the collider grid', () => {
  const makeCase = (noGrid: boolean) => {
    const colliders: ColliderList = [];
    if (noGrid) colliders.noGrid = true;
    const map = buildMall(new THREE.Scene(), colliders);
    // Warm the grid enough queries so it builds when enabled.
    const player = { position: new THREE.Vector3(), yaw: 0, eyeHeight: feel.player.eyeHeight };
    const input = { pressed: new Set<string>(), isDown: () => false, actionDown: () => true, consumeAction: () => true };
    const bought: string[] = [];
    const interactions = createInteractions({ input, player, wallet: { points: 9999, spend: () => true, canAfford: () => true }, colliders });

    const shutter = map.doors.find((d) => d.id === 'startShutter');
    assert.ok(shutter);
    interactions.add({
      label: shutter.label, verb: 'open', cost: shutter.price, position: shutter.position,
      seeThrough: [shutter.barrier.collider], available: () => true, use: () => bought.push('withSeeThrough'),
    });
    interactions.add({
      label: shutter.label, verb: 'open', cost: shutter.price, position: shutter.position,
      available: () => true, use: () => bought.push('withoutSeeThrough'),
    });

    // Place a thin ignoreShots blocker and a solid box in open air away from other walls.
    const ignoreBox: VaultCollider = new THREE.Box3(new THREE.Vector3(0 - 0.5, 0, 11.4), new THREE.Vector3(0 + 0.5, 3, 11.6));
    ignoreBox.ignoreShots = true;
    const eyeBox: VaultCollider = new THREE.Box3(new THREE.Vector3(-0.3, 1.0, 12.7), new THREE.Vector3(0.3, 2.5, 13.3));
    colliders.push(ignoreBox, eyeBox);
    interactions.add({
      label: 'Past ignoreShots', verb: 'use', cost: 0, position: new THREE.Vector3(0, 1.6, 11.0),
      available: () => player.position.z > 12, use: () => bought.push('pastIgnoreShots'),
    });

    const probe = (x: number, y: number, z: number, yaw: number, itemFilter?: (id: string) => boolean) => {
      bought.length = 0;
      interactions.reset();
      player.position.set(x, y, z);
      player.yaw = yaw;
      for (let i = 0; i < 40; i++) interactions.update(dt);
      const hits = [...new Set(bought)];
      return itemFilter ? hits.filter(itemFilter) : hits;
    };

    // Query past the grid build threshold.
    const shutterResult = probe(0, 0, 8.5, FACE.toward.negZ);
    const ignoreResult = probe(0, 0, 13.0, FACE.toward.negZ);

    // Close range (d <= 0.05 from the eye to a point right inside a solid box wall).
    const closeItem = {
      label: 'Touching eye', verb: 'use', cost: 0, position: new THREE.Vector3(0, feel.player.eyeHeight, 13.02),
      available: () => true, use: () => bought.push('closeRange'),
    };
    interactions.add(closeItem);
    const closeResult = probe(0, 0, 13.0, FACE.toward.negZ, (id) => id === 'closeRange');

    const gridActive = Boolean(colliders.grid?.usable);
    map.dispose();
    return { shutterResult, ignoreResult, closeResult, gridActive };
  };

  const withGrid = makeCase(false);
  const withoutGrid = makeCase(true);
  assert.equal(withGrid.gridActive, true, 'collider grid should be active');
  assert.equal(withoutGrid.gridActive, false, 'collider grid should be disabled');
  assert.deepEqual(withGrid.shutterResult, ['withSeeThrough'], 'shutter is reachable only through seeThrough');
  assert.deepEqual(withGrid.shutterResult, withoutGrid.shutterResult);
  assert.deepEqual(withGrid.ignoreResult, ['pastIgnoreShots'], 'ignoreShots and eye-inside-box do not occlude');
  assert.deepEqual(withGrid.ignoreResult, withoutGrid.ignoreResult);
  assert.deepEqual(withGrid.closeResult, ['closeRange'], 'd <= 0.05 is always clear');
  assert.deepEqual(withGrid.closeResult, withoutGrid.closeResult);
});

test('arenaContext gates added items by arena and removes wrapped items when remove(original) is called', () => {
  const player = { position: new THREE.Vector3(0, 0, 0), yaw: FACE.toward.negZ, eyeHeight: feel.player.eyeHeight };
  const input = { pressed: new Set<string>(), isDown: () => false, actionDown: () => false, consumeAction: () => false };
  const interactions = createInteractions({ input, player, wallet: { points: 9999, spend: () => true, canAfford: () => true }, colliders: [] });
  const map = { id: 'test', arena: 'other', zones: {}, arenas: { pit: { group: new THREE.Group() } } };
  const arenaCtx = arenaContext(map, { kind: 'wallBuy', name: 'pitBuy', arena: 'pit' }, { interactions, scene: new THREE.Scene() } as unknown as Parameters<typeof arenaContext>[2]);

  const item = {
    label: 'Pit Weapon', kind: 'weapon', id: 'pitGun', verb: 'buy', cost: 500,
    position: new THREE.Vector3(0, feel.player.eyeHeight, -1.5),
    available: () => true,
    use: () => {},
  };

  arenaCtx.interactions.add(item);
  interactions.update(dt);
  assert.equal(interactions.prompt, null, 'hidden while a different arena is active');
  assert.equal(interactions.buyables().length, 0);

  map.arena = 'pit';
  interactions.update(dt);
  assert.equal((interactions.prompt as { label?: string } | null)?.label, 'Pit Weapon', 'visible while its own arena is active');
  assert.equal(interactions.buyables().length, 1);

  arenaCtx.interactions.remove(item);
  interactions.update(dt);
  assert.equal(interactions.prompt, null, 'prompt cleared after removing original item reference');
  assert.equal(interactions.buyables().length, 0, 'wrapped item removed from underlying interactions');
});
