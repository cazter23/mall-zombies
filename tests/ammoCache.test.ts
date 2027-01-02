// The ammo cache (vending machine, game/ammoCache.js + the one in the real mall's Food Court). The mall
// draws textures on <canvas>: a do-nothing one stands in for the browser's.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ammoCacheItem, ammoScreenText, buildAmmoCache } from '../src/game/features/ammoCache.ts';
import type { AmmoCacheScreen, AmmoScreenText } from '../src/game/features/ammoCache.ts';
import { featuresOf } from '../src/game/features/index.ts';
import { createInteractions } from '../src/game/interactions.ts';
import type { InteractionInput, InteractionPlayer, InteractionWallet, InteractionItem, InteractionsController } from '../src/game/interactions.ts';
import type { Pricing } from '../src/game/pricing.ts';
import { Weapon } from '../src/weapons/weapon.ts';
import type { WeaponDefinition } from '../src/weapons/gunStats.ts';
import { weapons } from '../src/config/weapons.ts';
import { economy } from '../src/config/economy.ts';
import { feel } from '../src/config/feel.ts';
import { overlapsSolid } from '../src/world/collision.ts';
import { createNavigation } from '../src/zombies/navigation.ts';
import { zombieTypes } from '../src/config/zombies.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

const ctx: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
  get: (target, key: string) => (key in target ? target[key] : (target[key] = () => ctx)),
  set: (target, key: string, value: unknown) => { target[key] = value; return true; },
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) } as unknown as Document;
const { buildMall, LAYOUT } = await import('../src/maps/mall/mall.ts');

const dt = 1 / feel.simulation.tickRate;

interface AmmoCacheSpot {
  zone: string;
  position: THREE.Vector3;
  normal?: THREE.Vector3;
  screen?: AmmoCacheScreen;
}

// A stand-in for the player's loadout: the gun in hand.
const loadout = (def: WeaponDefinition) => ({ def, weapon: new Weapon(def, { reloadSpeed: 1 }) });
const cacheAt: AmmoCacheSpot = { zone: 'foodCourt', position: new THREE.Vector3() };

test('Atrium and Cinema machines refill through real interactions, respect ownership, and reset with the run', async () => {
  const { headlessGame } = await import('./helpers/headlessGame.ts');
  const t = headlessGame(), { g } = t;
  t.tick(); g.rounds.update = () => {}; g.zombies.clear();
  g.wallet.earn(10000);
  try {
    const caches = featuresOf(g.map, 'ammoCache') as AmmoCacheSpot[];
    assert.deepEqual(caches.map(c => c.zone), ['foodCourt', 'atrium', 'cinema']);
    for (const zone of ['atrium', 'cinema']) {
      const cache = caches.find(c => c.zone === zone)!, p = cache.position;
      const floorY = zone === 'cinema' ? g.map.navigation!.floors![1] : 0;
      // The front stand spot must be usable by both players and pursuing zombies.
      const stand = new THREE.Vector3(p.x, floorY, p.z - 1.2);
      assert.equal(overlapsSolid(stand, .35, 1.8, g.colliders, .3), false, `${zone}: clear approach`);
      const item = ammoCacheItem({ cache, zones: g.map.zones, gun: g.gun, price: 400 });
      g.gun.weapon.magazine = 1; g.gun.weapon.reserve = 0;
      assert.equal(item.available(), false, `${zone}: locked`);
      g.map.areaUnlocks!.unlock(zone); t.tick(120);
      const nav = createNavigation(g.colliders, zombieTypes.shopper, g.map.navigation);
      nav.update(dt, stand);
      const source = zone === 'cinema' ? [-31, -1] : [30, 20];
      assert.ok(Number.isFinite(nav.distanceToTarget(source[0], source[1], floorY)), `${zone}: zombies can reach the front`);
      g.player.teleport({ position: stand, yaw: Math.PI }); g.player.pitch = 0; t.tick();
      assert.equal(g.interactions.prompt?.kind, 'ammoCache');
      const expectedCost = g.pricing.priceOf('ammoCache', g.gun.def.id);
      assert.equal(g.interactions.prompt!.cost, expectedCost);
      const before = g.wallet.points;
      t.press('KeyF', 40);
      assert.equal(before - g.wallet.points, expectedCost);
      assert.equal(g.gun.weapon.isFull, true);
      assert.notEqual(g.interactions.prompt?.kind, 'ammoCache');
      const body = g.colliders.find(b => b.containsPoint(new THREE.Vector3(p.x, floorY + 1, p.z + .4)));
      assert.ok(body, `${zone}: solid body at the correct floor`);
      assert.equal(body.min.y, floorY);
      assert.ok(body.max.y > floorY + 2.1);
    }
    g.resetRun();
    assert.equal(g.map.zones.atrium.open, false);
    assert.equal(g.map.zones.cinema.open, false);
  } finally { disposeMap(g.map); }
});

test('the cache refills the gun in hand, whichever gun it is, for the flat price', () => {
  for (const def of [weapons.stapleGun, weapons.priceGun, weapons.nailGun]) {
    const gun = loadout(def);
    const item = ammoCacheItem({ cache: cacheAt, zones: { foodCourt: { open: true } }, gun, price: () => economy.ammoCache.price });
    assert.equal(item.available(), false, `${def.name}: full = nothing to buy`);
    gun.weapon.magazine = 1;
    gun.weapon.reserve = 3;
    assert.equal(item.available(), true, `${def.name}: low`);
    assert.equal(item.cost, economy.ammoCache.price);
    assert.ok(item.label.includes(def.name), 'the prompt says which gun it is for');
    item.use({} as Parameters<typeof item.use>[0]);
    assert.equal(gun.weapon.magazine, def.magazineSize);
    assert.equal(gun.weapon.reserve, def.startingReserve);
    assert.equal(item.available(), false, 'full again');
  }
});

test('the cache follows the gun in hand and only works once its area is open', () => {
  const zones = { foodCourt: { open: false } };
  const gun = loadout(weapons.stapleGun);
  gun.weapon.magazine = 0;
  const item = ammoCacheItem({ cache: cacheAt, zones, gun, price: 400 });
  assert.equal(item.available(), false, 'its area is still closed');
  zones.foodCourt.open = true;
  assert.equal(item.available(), true);
  assert.ok(item.label.includes('Staple Gun'));
  Object.assign(gun, loadout(weapons.nailGun)); // switched guns
  assert.ok(item.label.includes('Nail Gun'), 'the label follows the gun in hand');
  assert.equal(item.available(), false, 'the new gun is full');
  assert.equal(item.cost, 400, 'a plain number price works too');
});

// --- the real mall ---

function setupMall() {
  const colliders: THREE.Box3[] = [];
  const map = buildMall(new THREE.Scene(), colliders);
  const gun = loadout(weapons.stapleGun);
  gun.weapon.magazine = 2;
  gun.weapon.reserve = 5;
  const player: InteractionPlayer = { position: new THREE.Vector3(), yaw: 0, eyeHeight: feel.player.eyeHeight };
  const input = { pressed: new Set<string>(), isDown: () => false, actionDown: () => true, consumeAction: () => true } as unknown as InteractionInput;
  const wallet = { spend: () => true, canAfford: () => true } as unknown as InteractionWallet;
  const interactions = createInteractions({ input, player, wallet, colliders });
  for (const cache of featuresOf(map, 'ammoCache') as AmmoCacheSpot[]) interactions.add(ammoCacheItem({ cache, zones: map.zones, gun, price: 1 }));
  const open = (id: string) => {
    map.doors.find((d) => d.id === id)!.open();
    for (let t = 0; t < feel.world.shutterOpenSeconds + 0.5; t += dt) map.update(dt);
  };
  // Stand at (x, z), facing yaw, hold the button for a second, and say whether the gun got refilled.
  const tryBuy = (x: number, z: number, yaw: number) => {
    gun.weapon.magazine = 2;
    gun.weapon.reserve = 5;
    interactions.reset();
    player.position.set(x, 0, z);
    player.yaw = yaw;
    for (let i = 0; i < 40; i++) interactions.update(dt);
    return gun.weapon.magazine === weapons.stapleGun.magazineSize;
  };
  return { map, colliders, open, tryBuy };
}

// Yaw that looks AT a machine whose front faces `normal` (i.e. along -normal; yaw 0 looks along -Z, the look direction is (-sin, -cos)).
const yawToward = (normal: THREE.Vector3) => Math.atan2(normal.x, normal.z);

test('the real mall has the RESTOCK-O-MATIC just inside the Food Court door, on its north wall', () => {
  const { map } = setupMall();
  assert.equal(featuresOf(map, 'ammoCache').length, 3);
  const cache = featuresOf(map, 'ammoCache')[0] as AmmoCacheSpot & { screen: AmmoCacheScreen };
  assert.equal(cache.zone, 'foodCourt');
  const door = LAYOUT.foodCourtDoorway;
  assert.ok(cache.position.x > door.maxX && cache.position.x < door.maxX + 4, 'right beside the door, on the east side');
  assert.ok(cache.position.z < -2.3 && cache.position.z > -4.5, 'against the north wall (the hallway south wall)');
  assert.deepEqual(cache.normal!.toArray(), [0, 0, -1], 'faces south, into the room');
  assert.ok(cache.screen && typeof cache.screen.show === 'function', 'it has a live screen');
});

test('the cache can be bought from in front of it, but not before its door, nor through the wall', () => {
  const { map, open, tryBuy } = setupMall();
  const cache = featuresOf(map, 'ammoCache')[0] as AmmoCacheSpot;
  const p = cache.position;
  const facing = yawToward(cache.normal!); // looking at it (the direction opposite its front)
  open('startShutter');
  assert.equal(tryBuy(p.x, p.z - 1.2, facing), false, 'the Food Court is still closed');
  open('foodCourt');
  assert.equal(tryBuy(p.x, p.z - 1.2, facing), true, 'standing in front of it');
  assert.equal(tryBuy(p.x, p.z - 1.2, facing + Math.PI), false, 'with your back to it');
  assert.equal(tryBuy(p.x, p.z - 6, facing), false, 'too far away');
  // In the hallway, on the other side of the wall behind it, facing it and well within range.
  assert.equal(tryBuy(p.x, -1.0, 0), false, 'through the wall from the hallway');
  assert.equal(tryBuy(p.x, 0.5, 0), false, 'or from further back');
});

test('opening the service shortcut unlocks the cache, preserving its front-only access', () => {
  const { map, open, tryBuy } = setupMall();
  const cache = featuresOf(map, 'ammoCache')[0] as AmmoCacheSpot;
  const p = cache.position;
  const facing = yawToward(cache.normal!);
  open('startShutter');
  open('serviceCorridor');
  assert.equal(tryBuy(p.x, p.z - 1.2, facing), false, 'Food Court still locked');
  open('serviceCorridorFoodCourt');
  assert.equal(map.zones.foodCourt.open, true);
  assert.equal(tryBuy(p.x, p.z - 1.2, facing), true, 'the same buy spot');
  assert.equal(tryBuy(p.x, -1.0, 0), false, 'no purchase through the wall from the hallway');
  map.dispose();
});

test('the machine is solid and too tall to climb; its front is open floor zombies can reach, and the door lane stays clear', () => {
  const { map, colliders, open } = setupMall();
  const cache = featuresOf(map, 'ammoCache')[0] as AmmoCacheSpot;
  const p = cache.position;
  const inside = new THREE.Vector3(p.x - 0.3, 1.0, p.z + 0.4);
  const body = colliders.find((b) => b.containsPoint(inside));
  assert.ok(body, 'a collider where the machine stands');
  assert.ok(body.max.y >= 2.0, 'taller than a jump peak (about 1.05m) plus a step-up');
  assert.ok(overlapsSolid(new THREE.Vector3(inside.x, 0, inside.z), 0.35, 1.8, colliders, 0.3), 'you cannot stand in it');
  // The door lane and the way along the wall to the east bench stay open.
  const door = LAYOUT.foodCourtDoorway;
  assert.ok(body.min.x > door.maxX + 0.5, 'clear of the door lane');
  open('startShutter');
  open('foodCourt');
  const shopper = zombieTypes.shopper;
  const nav = createNavigation(colliders, { radius: shopper.radius, height: shopper.height });
  const front = new THREE.Vector3(p.x, 0, p.z - 1.2);
  nav.update(dt, front);
  assert.ok(Number.isFinite(nav.distanceToTarget(0, -8)), 'the middle of the Food Court reaches the machine front');
  assert.ok(Number.isFinite(nav.distanceToTarget(0, -3.5)), 'and so does the spot just inside the door');
});

test('the screen shows the gun in hand and its ammo: the price when it needs a refill, FULL when it does not, SALE on a discount', () => {
  const gun = loadout(weapons.nailGun);
  assert.deepEqual(ammoScreenText({ gun, price: 400 }), { title: 'NAIL GUN', line: 'FULL', note: `${gun.weapon.magazine} / ${gun.weapon.reserve}`, tone: '#7dffb0' });
  gun.weapon.magazine = 3;
  gun.weapon.reserve = 12;
  const need = ammoScreenText({ gun, price: 400 });
  assert.equal(need.line, '400 PTS');
  assert.equal(need.note, '3 / 12');
  assert.match(ammoScreenText({ gun, price: 200, sale: true }).note, /SALE$/);
  // Redraws only when the words change.
  const shown: AmmoScreenText[] = [];
  const screen: AmmoCacheScreen = { show: (text: AmmoScreenText) => { shown.push(text); } };
  const pricing = { priceOf: () => 400, discountOf: () => 0 } as unknown as Pricing;
  const interactions = { add: (it: InteractionItem) => it } as unknown as InteractionsController;
  const item = buildAmmoCache({ zone: 'foodCourt', position: new THREE.Vector3(), screen }, {
    map: { zones: { foodCourt: { open: true } } }, gun, pricing, interactions,
  })!;
  assert.equal(shown.length, 1, 'drawn once when built');
  item.update();
  assert.equal(shown.length, 2, 'the hook asks again each tick; the screen itself skips unchanged words');
  assert.equal(shown.at(-1)!.line, '400 PTS');
});

test('Return to Sender ammo redirects to the Returns Desk in whole-mall mode, but is buyable at RESTOCK-O-MATIC in sealed arenas', async () => {
  const { headlessGame } = await import('./helpers/headlessGame.ts');
  const t = headlessGame(), { g } = t;
  try {
    g.gun.give(weapons.returnToSender);
    t.tick(60);
    g.gun.weapon.magazine = 0;
    g.gun.weapon.reserve = 0;
    const mallCache = featuresOf(g.map, 'ammoCache')[0] as AmmoCacheSpot;
    g.map.areaUnlocks!.unlock(mallCache.zone);
    const mallItem = ammoCacheItem({ cache: mallCache, zones: g.map.zones, gun: g.gun, price: 400, sealed: false });
    assert.ok(mallItem.blocked, 'redirected in whole-mall mode');
    assert.equal(ammoScreenText({ gun: g.gun, price: 2500, sealed: false }).line, 'RETURNS DESK');

    for (const arenaId of ['cinema', 'parkingLot']) {
      g.setArena(arenaId);
      g.gun.give(weapons.returnToSender);
      t.tick(60);
      g.gun.weapon.magazine = 0;
      g.gun.weapon.reserve = 0;
      g.wallet.earn(10000);
      const cache = (featuresOf(g.map, 'ammoCache') as AmmoCacheSpot[]).find((c) => c.zone === arenaId)!;
      assert.ok(cache, `${arenaId}: has an open RESTOCK-O-MATIC`);
      const p = cache.position;
      const floorY = p.y > 4 ? g.map.navigation!.floors![1] : 0;
      g.player.teleport({
        position: new THREE.Vector3(p.x + cache.normal!.x * 1.1, floorY, p.z + cache.normal!.z * 1.1),
        yaw: Math.atan2(cache.normal!.x, cache.normal!.z),
      });
      g.player.pitch = 0;
      t.tick(2);
      const expectedCost = g.pricing.priceOf('closing', 'returnsAmmo');
      assert.equal(g.interactions.prompt?.kind, 'ammoCache', `${arenaId}: RESTOCK-O-MATIC prompt`);
      assert.equal(g.interactions.prompt!.blocked, null, `${arenaId}: not blocked`);
      assert.equal(g.interactions.prompt!.cost, expectedCost, `${arenaId}: charges returnsAmmo price`);
      assert.equal(ammoScreenText({ gun: g.gun, price: expectedCost, sealed: true }).line, `${expectedCost} PTS`);
      const before = g.wallet.points;
      t.press('KeyF', 40);
      assert.equal(before - g.wallet.points, expectedCost, `${arenaId}: paid returnsAmmo price`);
      assert.ok(g.gun.weapon.reserve > 0, `${arenaId}: refilled Return to Sender`);
    }
  } finally { disposeMap(g.map); }
});
