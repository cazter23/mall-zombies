import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Raycaster, Vector3, type Group, type Mesh } from 'three';
import { createRoomCulling, type CullArea, type CullPortal } from '../src/fx/roomCulling.ts';
import { headlessGame, snapshot, dt, type HeadlessGameRun } from './helpers/headlessGame.ts';
import { economy } from '../src/config/economy.ts';
import { feel } from '../src/config/feel.ts';
import { bossVouchers } from '../src/config/bosses.ts';
import { powerUps } from '../src/config/powerUps.ts';
import { wardrobeItems, statBetter } from '../src/config/wardrobe.ts';
import { hasStatNumber } from '../src/config/effectWords.ts';
import { weapons } from '../src/config/weapons.ts';
import { zombieTypes } from '../src/config/zombies.ts';
import { aimAssist as assistCfg } from '../src/config/controls.ts';
import { createAim } from '../src/weapons/aim.ts';
import { createAimAssist } from '../src/weapons/aimAssist.ts';
import { hitDamage } from '../src/weapons/gunStats.ts';
import { withTier } from '../src/weapons/upgrades.ts';
import { overlapsSolid } from '../src/world/collision.ts';
import type { GameInstance, GameMap, GameMapFeature } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';

interface FittingSlotItem { id: string; selected: boolean; worn: boolean }
interface FittingView { slot: string; slots: Array<{ id: string; items: FittingSlotItem[] }> }
interface WardrobeFeature extends GameMapFeature {
  kind: string;
  zone: string;
  item?: string;
  showpiece?: boolean;
  position: Vector3;
  normal: Vector3;
}
type WardrobeMap = GameMap & {
  dispose: () => void;
  cinema: { floorY: number };
  features: WardrobeFeature[];
  cullAreas: CullArea[];
  cullPortals: CullPortal[];
};
interface FittingRoomInstance { view: FittingView }

const holdTicks = Math.ceil(feel.interact.holdSeconds / dt) + 1;
const near = (actual: number, expected: number, label: string) => assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: ${actual} vs ${expected}`);
const mapOf = (g: GameInstance) => g.map as WardrobeMap;
const promptOf = (g: GameInstance) => g.interactions.prompt;

function scenario(t: TestContext): HeadlessGameRun {
  const game = headlessGame();
  t.after(() => mapOf(game.g).dispose());
  game.tick();
  game.g.rounds.update = () => {};
  game.g.zombies.clear();
  return game;
}

function standAt(game: HeadlessGameRun, spot: WardrobeFeature, floor = spot.zone === 'upstairs' || spot.zone === 'cinema' ? mapOf(game.g).cinema.floorY : 0) {
  const position = spot.position.clone().addScaledVector(spot.normal, 0.8).setY(floor);
  const yaw = Math.atan2(spot.normal.x, spot.normal.z);
  game.g.player.teleport({ position, yaw });
  game.tick();
  return position;
}

function collect(game: HeadlessGameRun, id: string) {
  assert.equal(game.g.powerUps.debugDrop(id), true);
  game.g.powerUps.update(dt);
  assert.equal(game.g.powerUps.pickup, null);
}

function assertFactors(stats: Record<string, unknown>, base: Record<string, unknown>, worn: Record<string, string | null>) {
  const expected: Record<string, number> = {};
  for (const [key, val] of Object.entries(base)) if (typeof val === 'number') expected[key] = val;
  for (const id of Object.values(worn).filter((v): v is string => !!v)) {
    for (const [key, factor] of Object.entries(wardrobeItems[id].factors)) expected[key] *= factor;
  }
  for (const key of Object.keys(expected)) {
    if (key !== 'health') near(stats[key] as number, expected[key], key);
  }
}

const roomOf = (game: HeadlessGameRun, name: string) => game.g.features.list.find(({ feature }) => feature.name === name);

// Hold interact at a fitting room's mirror: the picker opens. Returns the room's instance ({ picker, view }).
function openPicker(game: HeadlessGameRun, feature: WardrobeFeature): FittingRoomInstance {
  standAt(game, feature);
  assert.equal(promptOf(game.g)!.kind, 'fittingRoom', feature.name);
  game.press('KeyF', holdTicks);
  assert.equal(game.g.state.menu, 'fittingRoom', feature.name);
  return game.g.features.list.find((built) => built.feature === feature)!.instance as unknown as FittingRoomInstance;
}

// Put `id` on through the open picker with real key presses. Returns the presses spent inside its slot (move + confirm).
function choose(game: HeadlessGameRun, room: FittingRoomInstance, id: string) {
  const { slot } = wardrobeItems[id];
  for (let i = 0; room.view.slot !== slot; i++) {
    assert.ok(i < 4, `slot ${slot} reachable`);
    game.press('KeyD');
  }
  const items = room.view.slots.find((s) => s.id === slot)!.items;
  const from = items.findIndex((item) => item.selected);
  const to = items.findIndex((item) => item.id === id);
  const down = (to - from + items.length) % items.length;
  let presses = 0;
  for (let i = 0; i < Math.min(down, items.length - down); i++, presses++) game.press(down <= items.length - down ? 'KeyS' : 'KeyW');
  if (!items[to].worn) { game.press('KeyF'); presses++; }
  return presses;
}

test('all 12 racks sell through mall input with words on the ticket, owned racks swap back for free, and it all resets with the run', (t) => {
  const game = scenario(t), { g } = game;
  const map = mapOf(g);
  const racks = map.features.filter((f) => f.kind === 'wardrobeRack') as WardrobeFeature[];
  const rooms = map.features.filter((f) => f.kind === 'fittingRoom') as WardrobeFeature[];
  assert.equal(racks.length, 12);
  assert.equal(rooms.length, 0);
  const base = { ...g.stats };
  standAt(game, racks[0]);
  assert.notEqual(promptOf(g)?.kind, 'wardrobe', 'locked area');
  g.debug.run('doors');
  const upstairsRack = racks.find((r) => r.zone === 'upstairs')!;
  standAt(game, upstairsRack, 0);
  assert.notEqual(promptOf(g)?.id, upstairsRack.item, 'floor below cannot buy');

  standAt(game, racks[0]);
  assert.equal(promptOf(g)!.canAfford, false);
  const poor = g.wallet.points;
  game.press('KeyF', holdTicks);
  assert.equal(g.wallet.points, poor);
  assert.equal(g.wardrobe.owns(racks[0].item!), false);
  assert.equal(promptOf(g)!.denied, true);

  g.wallet.earn(20000);
  const purchases: GameEventMap['purchase'][] = [];
  g.events.on('purchase', (p) => purchases.push(p));
  const changes: GameEventMap['wardrobeChange'][] = [];
  g.events.on('wardrobeChange', (p) => changes.push(p));
  for (const rack of racks) {
    const id = rack.item!;
    const { slot, ticket } = wardrobeItems[id];
    const position = standAt(game, rack);
    assert.equal(overlapsSolid(position, feel.player.radius, feel.player.height, g.colliders, 0), false, rack.name);
    const previous = g.wardrobe.wearing(slot);
    const prompt = promptOf(g)!;
    assert.equal(prompt.id, id, rack.name);
    assert.equal(prompt.kind, 'wardrobe');
    assert.equal(prompt.cost, (economy.wardrobe as unknown as Record<string, number>)[id]);
    const terms = prompt.detail!.split(' · ');
    assert.equal(terms[0], ticket, 'the joke line first');
    assert.ok(prompt.detailLines!.length >= 2, `${id}: an upside and a downside`);
    assert.ok(prompt.detailLines!.some((l) => l.good) && prompt.detailLines!.some((l) => !l.good), id);
    for (const { text } of prompt.detailLines!) {
      assert.ok(terms.includes(text), `${id}: "${text}" on the ticket`);
      assert.ok(!/\d/.test(text), `${id}: "${text}" shows a number`);
    }
    assert.equal(terms.at(-1), previous ? `Replaces ${wardrobeItems[previous].name}` : `${slot[0].toUpperCase()}${slot.slice(1)} slot`);
    const before = g.wallet.points;
    game.press('KeyF', holdTicks);
    assert.equal(before - g.wallet.points, (economy.wardrobe as unknown as Record<string, number>)[id]);
    assert.equal(g.wardrobe.owns(id), true);
    assert.equal(g.wardrobe.wearing(slot), id);
    assert.deepEqual(changes.at(-1), { slot, worn: id, removed: previous });
    assert.deepEqual(purchases.at(-1), { kind: 'wardrobe', id, label: wardrobeItems[id].name, cost: (economy.wardrobe as unknown as Record<string, number>)[id] });
    assertFactors(g.stats as unknown as Record<string, unknown>, base as unknown as Record<string, unknown>, g.wardrobe.status.worn);
    assert.notEqual(promptOf(g)?.id, id, 'worn rack stops offering itself while worn');
  }
  assert.equal(g.wardrobe.status.owned.length, 12);
  assert.equal(g.wardrobe.wear('nope'), false);
  assert.equal(g.wardrobe.wear(g.wardrobe.wearing('head')!), false, 'already on');

  // Re-visiting an already-owned rack that isn't currently worn swaps back into it for free.
  const swapRack = racks.find((r) => r.item === 'paperHat')!;
  assert.notEqual(g.wardrobe.wearing('head'), 'paperHat');
  const pointsBeforeSwap = g.wallet.points;
  const purchasesBeforeSwap = purchases.length;
  standAt(game, swapRack);
  assert.equal(promptOf(g)?.id, 'paperHat');
  assert.equal(promptOf(g)?.cost, 0);
  assert.equal(promptOf(g)?.priceLabel, 'Free');
  assert.equal(promptOf(g)?.verb, 'wear');
  game.press('KeyF', holdTicks);
  assert.equal(g.wardrobe.wearing('head'), 'paperHat');
  assert.equal(g.wallet.points, pointsBeforeSwap, 'swapping on an owned rack is free');
  assert.equal(purchases.length, purchasesBeforeSwap, 'free swap does not emit a purchase');
  assertFactors(g.stats as unknown as Record<string, unknown>, base as unknown as Record<string, unknown>, g.wardrobe.status.worn);

  g.resetRun();
  const fresh = headlessGame();
  t.after(() => mapOf(fresh.g).dispose());
  assert.deepEqual(snapshot(g), snapshot(fresh.g));
});

test('Apparel Flash Sales require an available rack and stack with a coupon and Discount Code; swapping on an owned rack spends neither', (t) => {
  const game = scenario(t), { g } = game;
  const map = mapOf(g);
  const groups = economy.flashSales.groups;
  economy.flashSales.groups = groups.filter(({ id }) => id === 'apparel');
  t.after(() => { economy.flashSales.groups = groups; });
  assert.equal(g.flashSales.startNow(), false, 'all racks locked');
  g.debug.run('doors');
  assert.equal(g.flashSales.startNow(), true);
  assert.equal(g.flashSales.active!.id, 'apparel');
  assert.match((game.hud.calls.find(([method, pa]) => method === 'showAnnouncement' && (pa as { text: string }).text.startsWith('Apparel'))![1] as { text: string }).text, /off/);
  g.wardrobe.buy('paperHat');
  g.wardrobe.buy('aviators');

  const rack = map.features.find((f) => f.item === 'goldCard') as WardrobeFeature;
  const base = economy.wardrobe.goldCard;
  const sale = Math.round(base * (1 - g.flashSales.active!.discount) / 10) * 10;
  const coupon = powerUps.types.employeeDiscount;
  const afterCoupon = sale - Math.min(coupon.maxSaving!, Math.floor(sale * coupon.fraction! / 10) * 10);
  const expected = afterCoupon - Math.floor(afterCoupon * bossVouchers.discountCode.fraction / 10) * 10;
  g.wallet.earn(1000);
  g.pricing.setVoucher(bossVouchers.discountCode);
  collect(game, 'employeeDiscount');

  const wallet = g.wallet.points;
  const paperHatRack = map.features.find((f) => f.item === 'paperHat') as WardrobeFeature;
  standAt(game, paperHatRack);
  assert.equal(promptOf(g)?.priceLabel, 'Free');
  assert.equal(promptOf(g)?.owned, true, 'owned rack reports owned: true during Apparel Flash Sales');
  game.press('KeyF', holdTicks);
  assert.equal(g.wardrobe.wearing('head'), 'paperHat');
  assert.equal(g.wallet.points, wallet, 'free');
  assert.equal(g.pricing.voucher, bossVouchers.discountCode);
  assert.ok(g.powerUps.effects.some((e) => e.id === 'employeeDiscount'));
  standAt(game, rack);
  assert.equal(promptOf(g)!.owned, false, 'unowned rack reports owned: false');
  assert.equal(promptOf(g)!.cost, expected);
  const before = g.wallet.points;
  game.press('KeyF', holdTicks);
  assert.equal(before - g.wallet.points, expected);
  assert.equal(g.pricing.voucher, null);
  assert.ok(!g.powerUps.effects.some((e) => e.id === 'employeeDiscount'));
  assert.equal(g.pricing.priceOf('wardrobe', 'goldCard'), sale);

  for (const id of Object.keys(wardrobeItems)) g.wardrobe.buy(id);
  g.flashSales.update(economy.flashSales.durationSeconds);
  assert.equal(g.pricing.priceOf('wardrobe', 'goldCard'), base);
  assert.equal(g.flashSales.startNow(), false, 'all racks owned');
});

test('clothing stacks with live incentives, caps health and sprint, and scales zombie hits and knockback but not a fall', (t) => {
  const game = scenario(t), { g } = game;
  const { stats, player, wardrobe } = g;
  const base = { ...stats };
  const shift = powerUps.types.shiftBonus;
  const loss = powerUps.types.lossPrevention;
  wardrobe.buy('cardigan');
  near(stats.maxHealth, base.maxHealth * 1.35, 'Cardigan capacity');
  assert.equal(stats.health, base.health);
  stats.health = stats.maxHealth;

  collect(game, 'shiftBonus');
  collect(game, 'lossPrevention');
  wardrobe.buy('sandwichBoard');
  near(stats.health, base.health, 'removing Cardigan clamps health');
  wardrobe.buy('hiVisVest');
  wardrobe.buy('foamFinger');
  wardrobe.buy('fannyPack');
  wardrobe.buy('lightUpSneakers');
  for (const id of ['cardigan', 'sandwichBoard', 'foamFinger']) assert.equal(wardrobe.wear(id), true);
  near(stats.reloadSpeed, base.reloadSpeed * (shift.reloadMultiplier ?? 1) * 0.9, 'shift bonus and finger');
  near(stats.sprintSpeed, base.sprintSpeed * (shift.speedMultiplier ?? 1) * 1.1, 'shift bonus and shoes');
  near(stats.meleeDamageMultiplier, base.meleeDamageMultiplier * (loss.damageMultiplier ?? 1) * 1.5, 'loss prevention and finger');
  g.powerUps.update(120);
  assertFactors(stats as unknown as Record<string, unknown>, base as unknown as Record<string, unknown>, wardrobe.status.worn);

  player.onFall!({ drop: 6, damage: 10 });
  near(stats.health, base.health - 10, 'a board does not cushion a fall');
  player.velocity.set(0, 0, 0);
  g.events.emit('playerHit', { zombie: null as unknown as Zombie, damage: 40, knockback: { x: 6, z: -4 } });
  near(stats.health, base.health - 10 - 32, 'Sandwich Board: a Shopper hit is 32');
  assert.deepEqual(player.velocity.toArray(), [3, 0, -2]);
  wardrobe.wear('hiVisVest');
  g.events.emit('playerHit', { zombie: null as unknown as Zombie, damage: 40 });
  near(stats.health, base.health - 10 - 32 - 48, 'Hi-Vis Vest: a Shopper hit is 48 (three still down you)');
  player.onFall!({ drop: 6, damage: 5 });
  near(stats.health, base.health - 10 - 32 - 48 - 5, 'nor does a vest worsen one');
});

test('ticket lines are words only: each factor has a direction and one line, sizes come from the fixed bands, and no player-facing text carries a number', (t) => {
  const game = scenario(t), { g } = game;
  const { stats, wardrobe } = g;
  for (const [id, item] of Object.entries(wardrobeItems)) {
    for (const stat of Object.keys(item.factors)) {
      assert.ok(['higher', 'lower'].includes(statBetter[stat]), `${id}: ${stat} has a direction`);
      assert.ok(stat in stats, `${id}: ${stat} is a declared stat`);
      assert.equal(item.lines.filter((l) => l.effect === stat).length, 1, `${id}: exactly one line for ${stat}`);
    }
    for (const line of item.lines) assert.ok(line.effect! in item.factors, `${id}: a line for a factor it has`);
    assert.equal(item.lines.length, Object.keys(item.factors).length, id);
    assert.ok(item.ticket && Number.isInteger(item.color) && item.icon, `${id}: joke line, colour and icon`);
  }
  assert.equal(new Set(Object.values(wardrobeItems).map(i => i.color)).size, 12, 'a signature colour each');
  assert.equal(new Set(Object.values(wardrobeItems).map(i => i.icon)).size, 12, 'an icon each');

  const texts = (id: string) => wardrobe.statLines(id).map((l) => l.text);
  assert.deepEqual(wardrobe.statLines('cardigan'), [
    { stat: 'maxHealth', good: true, text: 'Noticeably more health' },
    { stat: 'regenRate', good: true, text: 'Heals noticeably faster' },
    { stat: 'switchSpeed', good: false, text: 'Swaps weapons a little slower' },
  ]);
  assert.deepEqual(texts('hiVisVest'), ['Reloads noticeably faster', "Your own blasts can't hurt you", 'Zombie hits hurt noticeably more']);
  assert.equal(wardrobe.ticketDetail('hiVisVest'), `${wardrobeItems.hiVisVest.ticket} · Reloads noticeably faster · Your own blasts can't hurt you · Zombie hits hurt noticeably more · Torso slot`);
  for (const id of Object.keys(wardrobeItems)) {
    for (const line of wardrobe.statLines(id)) assert.ok(!hasStatNumber(line.text) && !/\d/.test(line.text), `${id}: "${line.text}"`);
    assert.ok(!hasStatNumber(wardrobe.ticketDetail(id)), id);
    // an upside is a factor that moves its stat the good way
    for (const line of wardrobe.statLines(id)) {
      const factor = wardrobeItems[id].factors[line.stat];
      assert.equal(line.good, (factor > 1) === (statBetter[line.stat] === 'higher'), `${id}: ${line.stat}`);
    }
    assert.ok(wardrobe.statLines(id).some((l) => l.good) && wardrobe.statLines(id).some((l) => !l.good), `${id}: an upside and a downside`);
  }

  // Running incentives change the stats but not the words: the lines are about the item.
  collect(game, 'shiftBonus');
  const before = texts('lightUpSneakers');
  assert.deepEqual(before, ['Sprints a little faster', 'Slides a little slower']);
  const quick = stats.sprintSpeed;
  wardrobe.buy('lightUpSneakers');
  near(stats.sprintSpeed, quick * 1.1, 'the item still does what its words say');
  assert.deepEqual(texts('lightUpSneakers'), [], 'nothing changes for what you wear');
  assert.deepEqual(wardrobe.wornLines('lightUpSneakers').map((l) => l.text), before, 'the pause screen says the same words');
  assert.deepEqual(texts('orthopedicWalkers'), ['Sprints noticeably longer', 'Sprint recovers much sooner', 'Sprints a little slower']);
  wardrobe.buy('hiVisVest');
  assert.deepEqual(texts('sandwichBoard'), ['Zombie hits hurt noticeably less', 'Shoved much less', 'Strafes noticeably slower']);
  assert.ok(wardrobe.ticketDetail('sandwichBoard').endsWith('Replaces Hi-Vis Vest'));
});

test('limits: no item raises jump, vault height or walk speed, and the fastest outfit still sprints slower than a Cart charge', () => {
  const fastest: Record<string, number> = {};
  for (const [id, item] of Object.entries(wardrobeItems)) {
    for (const stat of ['jumpVelocity', 'vaultMaxHeight', 'walkSpeed']) assert.ok((item.factors[stat] ?? 1) <= 1, `${id} raises ${stat}`);
    for (const factor of Object.values(item.factors)) assert.ok(factor > 0, id);
    assert.ok(Object.values(item.factors).some(f => f !== 1), id);
    fastest[item.slot] = Math.max(fastest[item.slot] ?? 1, item.factors.sprintSpeed ?? 1);
  }
  const top = feel.movement.sprintSpeed * Object.values(fastest).reduce((a, b) => a * b, 1);
  assert.ok(top < zombieTypes.cartPusher.charge.speed, `sprint ${top} vs the Cart's ${zombieTypes.cartPusher.charge.speed}`);
  assert.ok(top > feel.movement.sprintSpeed, 'and something does make you faster');
});

test("'regenStart' fires once each time health begins to climb back", (t) => {
  const game = scenario(t), { g } = game;
  let starts = 0;
  g.events.on('regenStart', () => starts++);
  game.tick(30);
  assert.equal(starts, 0, 'nothing to heal');
  const delayTicks = Math.ceil(g.stats.regenDelay / dt) + 2;
  g.events.emit('playerHit', { zombie: null as unknown as Zombie, damage: 40 });
  game.tick(delayTicks - 10);
  assert.equal(starts, 0, 'still waiting');
  game.tick(12);
  assert.equal(starts, 1);
  game.tick(60);
  assert.equal(starts, 1, 'once, not every tick');
  g.events.emit('playerHit', { zombie: null as unknown as Zombie, damage: 10 });
  game.tick(delayTicks);
  assert.equal(starts, 2, 'a new hit, a new recovery');
  game.tick(60 * 30);
  assert.equal(g.stats.health, g.stats.maxHealth);
  g.wardrobe.buy('cardigan'); // (a bigger maximum leaves a gap to fill)
  game.tick(2);
  assert.equal(starts, 3);
});

test('the debug command gives every item without undressing you, and marks the run assisted', (t) => {
  const game = scenario(t), { g } = game;
  g.wardrobe.buy('glasses');
  assert.equal(g.state.assisted, false);
  assert.equal(g.debug.resolve('KeyH', true)!.id, 'wardrobe');
  assert.equal(g.debug.run('wardrobe'), 'Gave 11 Wardrobe items');
  assert.equal(g.state.assisted, true);
  assert.equal(g.wardrobe.status.owned.length, 12);
  assert.equal(g.wardrobe.wearing('head'), 'glasses', 'what you wore stays on');
  assert.deepEqual(Object.values(g.wardrobe.status.worn).filter(Boolean).length, 4, 'empty slots get dressed');
  assert.equal(g.debug.run('wardrobe'), 'You already own every Wardrobe item');
  assert.equal(g.wallet.totalSpent, 0);
});

test('the Aviators strengthen controller aim assist (rotational follow) and nothing for a mouse', () => {
  const follow = (multiplier: number, device: 'gamepad' | 'mouse' = 'gamepad') => {
    const box = new Box3(new Vector3(-0.3, 0, -6.3), new Vector3(0.3, 1.8, -5.7));
    const target = { isAlive: true, state: 'chase', hitboxes: [{ part: 'body', box }] };
    const player = {
      stats: { aimAssistMultiplier: multiplier }, yaw: 0, pitch: 0, viewKick: 0, clampPitch() {},
      getAim(origin: Vector3, direction: Vector3) { origin.set(0, 1.8 * assistCfg.chestHeightFraction, 0); direction.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); },
    };
    const input = { device, padMove: { x: 1, y: 0 }, padLook: { x: 0, y: 0 } } as Parameters<typeof createAimAssist>[0]['input'];
    const assist = createAimAssist({ player, input, shootables: [target], colliders: [] });
    const aim = { amount: 0, justStartedAiming: false };
    assist.update(dt, aim);
    box.translate(new Vector3(0.2, 0, 0));
    assist.update(dt, aim);
    return player.yaw;
  };
  const plain = follow(1);
  assert.ok(Math.abs(plain) > 1e-4, 'the aim follows the target');
  near(follow(1.2) / plain, 1.2, 'x1.2');
  assert.equal(follow(1.2, 'mouse'), 0);
});

test('Aviators speed both aim transitions and 3D Glasses only boost head hits', (t) => {
  const { g, input } = scenario(t);
  const def = g.gun.def;
  const aim = createAim({ def: def as Parameters<typeof createAim>[0]['def'], input, player: g.player });
  input.held.add('Mouse2');
  aim.update(def.ads!.seconds * 0.8);
  assert.ok(aim.amount < 1);
  aim.reset();
  g.wardrobe.buy('aviators');
  aim.update(def.ads!.seconds * 0.8);
  near(aim.amount, 1, 'ADS entry');
  input.held.delete('Mouse2');
  aim.update(def.ads!.seconds * 0.8);
  near(aim.amount, 0, 'ADS exit');
  const head = { part: 'head', distance: 2 };
  const body = { part: 'body', distance: 2 };
  const before = hitDamage(def, head, 0, g.stats);
  const bodyBefore = hitDamage(def, body, 0, g.stats);
  g.wardrobe.buy('glasses');
  near(hitDamage(def, head, 0, g.stats), before * 1.5, 'head bonus');
  assert.equal(hitDamage(def, body, 0, g.stats), bodyBefore);
});

test('Fanny Pack adds refill capacity to live ammo sources and preserves excess after a swap', (t) => {
  const game = scenario(t), { g } = game;
  const weapon = g.gun.weapon;
  const base = weapon.reserve;
  g.wardrobe.buy('fannyPack');
  const cap = Math.round(base * 1.25);
  assert.equal(weapon.reserveCap, cap);
  assert.equal(weapon.reserve, base);
  assert.equal(weapon.isFull, false);
  collect(game, 'stockroomDelivery');
  assert.equal(weapon.reserve, cap);

  const id = g.gun.def.id;
  g.gun.setMods(id, withTier(g.gun.def.base, [], 'platinum'));
  weapon.magazine = weapon.reserve = 0;
  game.tick();
  assert.equal(weapon.reserve, weapon.reserveCap, 'Platinum claim reads the current cap');
  weapon.reserve = 0;
  assert.equal(g.gun.handOver(weapons.stapleGun), true);
  assert.equal(g.gun.collect(), true);
  assert.equal(weapon.reserve, weapon.reserveCap, 'Build-A-Blaster return reads the current cap');
  const aboveBase = weapon.reserve;
  g.wardrobe.buy('goldCard');
  assert.ok(weapon.reserveCap < aboveBase);
  weapon.refill();
  assert.equal(weapon.reserve, aboveBase);
});

test('Gold Card boosts rounded base credit for any kill source, with Commission Day and bonuses applied once', (t) => {
  const game = scenario(t), { g } = game;
  const makeKill = (source: string, part = 'body') => {
    const zombie = g.zombies.spawn('shopper', new Vector3(0, 0, 11)) as Zombie;
    const points = g.wallet.points;
    zombie.takeHit({ damage: zombie.health + 1, source, part, melee: source === 'melee' });
    return g.wallet.points - points;
  };
  assert.equal(makeKill('hazard'), 60);
  g.wardrobe.buy('goldCard');
  assert.equal(makeKill('hazard'), 80); // 60 x 1.25 = 75, paid in tens
  assert.equal(makeKill('gun', 'head'), 120);
  collect(game, 'commissionDay');
  // Base 60 * 1.25 (goldCard -> 80) + 70 (meleeKillBonus) = 150, doubled to 300 once via Commission Day.
  assert.equal(makeKill('melee'), 300);
  g.health.takeDamage(10000);
  assert.equal(makeKill('gun'), 0);
});

test('apparel displays clear the solid map and stay visible from their aisle views', (t) => {
  const game = scenario(t), { g } = game;
  g.debug.run('doors');
  game.tick(120);
  const camera = g.player.camera;
  const { group, cullAreas, cullPortals, features } = mapOf(g);
  const culling = createRoomCulling({ areas: cullAreas, portals: cullPortals, camera, isOpen: () => true });
  culling.tag(group);
  const ray = new Raycaster();
  ray.layers.enableAll();

  // (Showpieces are checked in tests/showpieces.test.js.)
  for (const spot of features.filter((f) => (f.kind === 'wardrobeRack' && !f.showpiece) || f.kind === 'fittingRoom') as WardrobeFeature[]) {
    const display = group.getObjectByName(spot.name!) as Group;
    const labels = display.children.filter((mesh) => (mesh as Mesh).geometry?.type === 'PlaneGeometry');
    assert.ok(labels.length > 0, spot.name);
    for (const mesh of display.children) {
      const bounds = new Box3().setFromObject(mesh).expandByScalar(-0.007);
      assert.ok(!g.colliders.some((solid) => bounds.intersectsBox(solid)), `${spot.name}: display intersects a solid`);
    }

    const right = new Vector3(spot.normal.z, 0, -spot.normal.x);
    const views = [[0.95, 0], [2.65, 0], [1.6, -0.82], [1.6, 0.82]];
    // Approach around the KNITS rack, within the locker corridor, and inside the Good Sports glass.
    if (spot.item === 'cardigan') views[1] = [2.1, -0.6];
    if (spot.item === 'staffLockers') views[1] = [1.67, 0];
    if (spot.item === 'foamFinger') views[3] = [1.6, 0.43];

    for (const [distance, side] of views) {
      camera.position.copy(spot.position).addScaledVector(spot.normal, distance).addScaledVector(right, side);
      camera.position.y += feel.player.eyeHeight - 1.4;
      camera.lookAt(labels.at(-1)!.position);
      culling.update();
      assert.ok(display.children.every((mesh) => camera.layers.test(mesh.layers)), `${spot.name}: room culls the display from its aisle`);
      for (const sign of labels) {
        const sight = sign.position.clone().sub(camera.position);
        ray.far = sight.length() - 0.007;
        ray.set(camera.position, sight.normalize());
        const blocker = ray.intersectObject(group, true).find((hit) => hit.object.type === 'Mesh' && hit.object.parent !== display);
        assert.ok(!blocker, `${spot.name}: label blocked by ${blocker?.object.name || 'mall scenery'}`);
      }
    }
  }
});
