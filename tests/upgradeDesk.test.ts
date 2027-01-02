// The Customer Service desk (map feature 'upgradeDesk', game/features/upgradeDesk.js): Extended Warranty
// tiers for the gun in your hand, bought one at a time in the REAL game, and the desk itself in the REAL mall
// (where it is, that one LAYOUT entry moves it, solid and too tall to climb).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { featuresOf } from '../src/game/features/index.ts';
import { economy } from '../src/config/economy.ts';
import { weapons } from '../src/config/weapons.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { tierOf, renewalsOf } from '../src/weapons/upgrades.ts';
import { createMapKit } from '../src/world/mapKit.ts';
import { createMallProps } from '../src/maps/mall/props.ts';
import { LAYOUT } from '../src/maps/mall/mall.ts';
import { overlapsSolid } from '../src/world/collision.ts';
import type { GameInstance, GameMap, GameMapFeature } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';

type DeskMap = GameMap & {
  dispose: () => void;
  doors: Array<{ id: string; open: () => void }>;
};
interface DeskFeature extends GameMapFeature {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  zone: string;
}
const promptOf = (g: GameInstance) => g.interactions.prompt;

// A real game in the hallway, in front of the desk, with points to spend.
function atDesk() {
  const t = headlessGame();
  const { g } = t;
  t.tick(1);
  g.zombies.clear();
  g.rounds.update = () => {};
  (g.map as DeskMap).doors.find((d) => d.id === 'startShutter')!.open();
  t.tick(120);
  const desk = featuresOf(g.map, 'upgradeDesk')[0] as DeskFeature;
  const stand = () => t.standAt(desk.position.x, desk.position.z - 1.4, 180);
  const bought: GameEventMap['purchase'][] = [];
  g.events.on('purchase', (p) => bought.push(p));
  return { t, g, desk, stand, bought, buy: () => { stand(); t.press('KeyF', 30); } };
}

test('the mall has ONE Customer Service booth: hallway north wall, between the start doorway and the elevator', () => {
  const { g } = headlessGame();
  const desks = featuresOf(g.map, 'upgradeDesk') as DeskFeature[];
  assert.equal(desks.length, 1);
  const [desk] = desks;
  assert.equal(desk.zone, 'hallway');
  assert.deepEqual(desk.normal.toArray(), [0, 0, -1], 'faces into the hallway');
  assert.ok(desk.position.x > 2 && desk.position.x < LAYOUT.elevator.centerX - 1.1, 'clear of the doorway and the elevator');
  assert.ok(desk.position.z > 3.5 && desk.position.z < 5, 'at the booth window, in front of the north wall');
});

test('moving the desk = changing LAYOUT.serviceDesk (the prop, its collider and its buy spot all follow)', () => {
  const before = LAYOUT.serviceDesk.center;
  try {
    LAYOUT.serviceDesk.center = -9; // somewhere else on the same wall
    const { g } = headlessGame();
    const desk = featuresOf(g.map, 'upgradeDesk')[0] as DeskFeature;
    assert.equal(desk.position.x, -9);
    const body = { position: new THREE.Vector3(-9, 0, 5.5) };
    assert.ok(overlapsSolid(body.position, 0.3, 1, g.colliders, 0.05), 'its collider moved with it');
    assert.ok(!overlapsSolid(new THREE.Vector3(7, 0, 5.5), 0.3, 1, g.colliders, 0.05), 'nothing left at the old spot');
  } finally {
    LAYOUT.serviceDesk.center = before;
  }
});

test('the booth is solid from the wall to the counter (full height), nobody gets inside, and you can stand right in front of it', () => {
  const { g, desk } = atDesk();
  const x = desk.position.x;
  for (const z of [5.1, 5.5, 5.9]) assert.ok(overlapsSolid(new THREE.Vector3(x, 0, z), 0.3, 1, g.colliders, 0.05), `solid at z ${z}`);
  const top = Math.max(...g.colliders.filter((c) => c.containsPoint(new THREE.Vector3(x, 0.5, 5.5))).map((c) => c.max.y));
  assert.ok(top >= 2.5, `booth collider ${top} m: a full-height block, not a counter you can climb`);
  assert.ok(!overlapsSolid(new THREE.Vector3(x, 0, desk.position.z - 0.6), 0.35, 1.8, g.colliders, 0.05), 'room for the player at the counter');
});

test('buying tiers at the desk: one at a time, charged from pricing, gun in hand only, no ammo refill, nothing past Platinum', () => {
  const { t, g, buy, bought, stand } = atDesk();
  g.wallet.earn(20_000);
  g.gun.weapon.magazine = 3;
  let points = g.wallet.points;
  for (const [tierId, name] of [['deluxe', 'Deluxe'], ['premium', 'Premium'], ['platinum', 'Platinum']] as const) {
    buy();
    assert.equal(tierOf(g.gun.modsFor('stapleGun') ?? []), tierId);
    assert.equal(points - g.wallet.points, economy.upgrades.tiers[tierId], `${tierId} price`);
    assert.deepEqual(bought.at(-1), { label: `Staple Gun → ${name}`, cost: economy.upgrades.tiers[tierId], kind: 'tier', id: tierId });
    points = g.wallet.points;
  }
  assert.equal(g.gun.weapon.magazine, 3, 'buying a tier does NOT refill the magazine');
  assert.equal(g.gun.def.magazineSize, Math.round(weapons.stapleGun.magazineSize * upgrades.tiers.at(-1)!.effects.magazine!), 'but the magazine is bigger now');
  assert.equal(g.gun.def.damage, weapons.stapleGun.damage * upgrades.tiers.at(-1)!.effects.damage!);
  stand();
  t.tick(2);
  assert.equal(promptOf(g)!.label, 'Staple Gun → Renewal 1', 'past Platinum the desk sells Warranty Renewals');
  g.wallet.earn(150_000);
  points = g.wallet.points;
  for (let n = 1; n <= upgrades.renewals.max; n++) {
    buy();
    assert.equal(renewalsOf(g.gun.modsFor('stapleGun') ?? []), n, `renewal ${n} bought`);
    assert.equal(points - g.wallet.points, economy.upgrades.renewals[n - 1], `renewal ${n} price`);
    points = g.wallet.points;
  }
  stand();
  t.tick(2);
  assert.notEqual(promptOf(g)?.kind, 'tier', 'no gun prompt once every renewal is bought');
  buy();
  assert.equal(g.wallet.points, points, 'and nothing more to pay');
});

test('the desk upgrades the gun IN HAND; each carried gun keeps its own tier; a Flash Sale discounts tiers', () => {
  const { t, g, buy } = atDesk();
  g.wallet.earn(20_000);
  g.gun.give(weapons.priceGun); t.tick(40);
  g.pricing.setDiscount('tier', 0.5);
  const before = g.wallet.points;
  buy();
  assert.equal(before - g.wallet.points, economy.upgrades.tiers.deluxe / 2, 'sale price');
  assert.equal(tierOf(g.gun.modsFor('priceGun') ?? []), 'deluxe');
  assert.equal(tierOf(g.gun.modsFor('stapleGun') ?? []), 'standard', 'the other gun is untouched');
  t.press('Digit1', 1); t.tick(40); // switch to the staple gun
  assert.equal(g.gun.def.id, 'stapleGun');
  const desk = featuresOf(g.map, 'upgradeDesk')[0] as DeskFeature;
  t.standAt(desk.position.x, desk.position.z - 1.4, 180);
  t.tick(2);
  assert.equal(promptOf(g)!.label, 'Staple Gun → Deluxe', 'the prompt follows the gun in hand');
});

test('the Platinum purchase frame and a switch to a Platinum gun have no stale desk prompt', () => {
  const { t, g, buy, stand } = atDesk();
  g.wallet.earn(20_000);
  buy(); buy();
  stand();
  const before = g.wallet.points;
  t.input.pressed.add('KeyF');
  t.input.held.add('KeyF');
  // Stop on the purchase tick: another tick would clear the stale focus and hide the bug.
  for (let ticks = 0; tierOf(g.gun.modsFor('stapleGun') ?? []) !== 'platinum' && ticks < 30; ticks++) t.tick();
  t.input.held.delete('KeyF');
  assert.equal(tierOf(g.gun.modsFor('stapleGun') ?? []), 'platinum');
  assert.equal(before - g.wallet.points, economy.upgrades.tiers.platinum);
  assert.equal(promptOf(g)?.label, 'Staple Gun → Renewal 1', 'safe to render immediately after buying the final tier: the next offer, not the tier just bought');

  g.gun.give(weapons.priceGun); t.tick(40);
  stand();
  assert.equal(promptOf(g)!.label, 'Price Gun → Deluxe');
  t.press('Digit1'); // interactions run before gun switching in this tick
  assert.equal(promptOf(g), null, 'safe to render the first switching frame');
  t.tick(40);
  assert.equal(g.gun.def.id, 'stapleGun');
  assert.equal(promptOf(g)!.label, 'Staple Gun → Renewal 1', 'a Platinum gun is offered a Renewal, not a tier');
  t.press('Digit2'); t.tick(40); stand();
  assert.equal(promptOf(g)!.label, 'Price Gun → Deluxe', 'the other gun remains upgradeable');
});

test('no prompt before the hallway is open, mid weapon switch, or facing away; Play again resets every tier', () => {
  const t = headlessGame();
  const { g } = t;
  t.tick(1);
  g.zombies.clear(); g.rounds.update = () => {};
  const desk = featuresOf(g.map, 'upgradeDesk')[0] as DeskFeature;
  t.standAt(desk.position.x, desk.position.z - 1.4, 180); t.tick(2);
  assert.equal(promptOf(g), null, 'the hallway is still closed');
  (g.map as DeskMap).doors.find((d) => d.id === 'startShutter')!.open(); t.tick(120);
  t.standAt(desk.position.x, desk.position.z - 1.4, 0); t.tick(2);
  assert.equal(promptOf(g), null, 'back to the desk');
  g.gun.give(weapons.priceGun); // starts a switch
  t.standAt(desk.position.x, desk.position.z - 1.4, 180); t.tick(1);
  assert.equal(promptOf(g), null, 'mid switch');
  t.tick(40);
  assert.equal(promptOf(g)!.verb, 'upgrade');
  g.wallet.earn(5000);
  t.press('KeyF', 30);
  assert.equal(tierOf(g.gun.modsFor('priceGun') ?? []), 'deluxe');
  g.resetRun(); t.tick(1);
  assert.deepEqual(g.gun.modsFor('stapleGun'), []);
});

test('Customer Service blocks warranty purchase while reloading with unified busy text', () => {
  const t = headlessGame();
  const { g } = t;
  const map = g.map as DeskMap;
  t.tick(1);
  g.zombies.clear(); g.rounds.update = () => {};
  const desk = featuresOf(g.map, 'upgradeDesk')[0] as DeskFeature;
  map.doors.find((d) => d.id === 'startShutter')!.open(); t.tick(120);
  g.gun.weapon.magazine = 1;
  g.gun.weapon.startReload();
  t.standAt(desk.position.x, desk.position.z - 1.4, 180); t.tick(2);
  assert.equal(promptOf(g)?.blocked, 'Busy · Finish reloading first');
  g.wallet.earn(5000);
  t.press('KeyF', 30);
  assert.deepEqual(g.gun.modsFor('stapleGun'), [], 'cannot buy warranty while reloading');
  map.dispose();
});

test('both service signs face the customer directly above their buy spots on every wall', () => {
  for (const along of ['x', 'z'] as const) {
    for (const facing of [-1, 1] as const) {
      const group = new THREE.Group();
      const kit = createMapKit(group, []);
      const desk = createMallProps(kit).serviceDesk({ along, facing, center: 7, wallAt: 6 });
      assert.equal(kit.colliders.length, 1);
      for (const [name, spot] of [['service_warranty', desk.position], ['service_second_chance', desk.secondChancePosition]] as const) {
        const sign = group.getObjectByName(name)!;
        assert.ok(sign.getWorldDirection(new THREE.Vector3()).dot(desk.normal) > .999);
        assert.ok(Math.abs(sign.position[along] - spot[along]) < 1e-6);
        assert.ok(sign.position.y > spot.y);
      }
      kit.dispose();
    }
  }
});
