import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from './helpers/headlessGame.ts';
import { attachmentCounterItem } from '../src/game/features/attachmentCounter.ts';
import { weapons } from '../src/config/weapons.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { attachmentFits, attachmentLines, withAttachment, withTier } from '../src/weapons/upgrades.ts';
import { resolveGun } from '../src/weapons/gunStats.ts';
import { Weapon } from '../src/weapons/weapon.ts';
import * as THREE from 'three';
import { economy } from '../src/config/economy.ts';
import type { GameMapFeature } from '../src/game/createGame.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

function asSpot(f: GameMapFeature) {
  return f as GameMapFeature & { attachment: string; zone: string; position: THREE.Vector3; normal: THREE.Vector3 };
}

test('attachment Flash Sales stop being offered once every run unlock is owned', () => {
  const groups = economy.flashSales.groups;
  economy.flashSales.groups = groups.filter(g => g.id === 'attachments');
  const { g } = headlessGame();
  try {
    assert.equal(g.flashSales.startNow(), false, 'the stores are still shut: a sale on nothing you can buy is skipped (tests/bugHunt.test.js)');
    g.map.areaUnlocks!.unlock('hallway', { instant: true });
    g.map.areaUnlocks!.unlock('foodCourt', { instant: true }); // (the four attachment stores)
    assert.equal(g.flashSales.startNow(), true);
    g.flashSales.reset();
    for (const spot of (g.map.features ?? []).filter(f => f.kind === 'attachmentCounter')) {
      attachmentCounterItem({ spot: asSpot(spot), zones: g.map.zones, gun: g.gun, pricing: g.pricing })!.use({} as Parameters<NonNullable<ReturnType<typeof attachmentCounterItem>>['use']>[0]);
    }
    assert.equal(g.flashSales.startNow(), false);
  } finally { disposeMap(g.map); economy.flashSales.groups = groups; }
});

test('real counter purchases unlock for the run; swaps and replacement weapons refit free; reset clears ownership', () => {
  const t = headlessGame(), { g } = t;
  t.tick(); g.rounds.update = () => {}; g.zombies.clear(); g.health.invulnerable = true;
  for (const door of g.map.doors) door.open(); t.tick(120); g.wallet.earn(10000);
  const counter = (id: string) => attachmentCounterItem({ spot: asSpot((g.map.features ?? []).find(f => f.attachment === id)!), zones: g.map.zones, gun: g.gun, pricing: g.pricing })!;
  const fit = (id: string) => {
    const spot = asSpot((g.map.features ?? []).find(f => f.attachment === id)!), position = spot.position.clone().addScaledVector(spot.normal, 1.1); position.y = 0;
    g.player.teleport({ position, yaw: Math.atan2(spot.normal.x, spot.normal.z) }); t.tick();
    assert.equal(g.interactions.prompt?.id, id);
    const cost = g.interactions.prompt!.cost!, before = g.wallet.points;
    t.press('KeyF', 30); assert.equal(before - g.wallet.points, cost); return cost;
  };
  try {
    g.pricing.setDiscount('attachment', .25);
    assert.equal(fit('jumboPack'), 750, 'first purchase uses the live discount');
    g.pricing.setDiscount('attachment', 0);
    assert.equal(fit('speedLoader'), 1000);
    assert.equal(counter('jumboPack').cost, 0);
    assert.match(counter('jumboPack').detail!, /Owned this run.*bigger magazine.*Reloads .* slower/);
    const total = g.gun.weapon.magazine + g.gun.weapon.reserve;
    assert.equal(fit('jumboPack'), 0); assert.equal(g.gun.weapon.magazine + g.gun.weapon.reserve, total);
    g.gun.give(weapons.priceGun); t.tick(40);
    assert.equal(fit('jumboPack'), 0, 'same unlock works on another gun');
    g.gun.give(weapons.foamDartBlaster); t.tick(40);
    assert.equal(fit('jumboPack'), 0, 'ownership survives replacing a weapon');
    g.gun.weapon.magazine = 0; g.gun.weapon.startReload();
    assert.equal(counter('speedLoader').blocked, 'Busy · Finish reloading first', 'refitting cannot bypass reloads');
    g.resetRun(); assert.equal(counter('jumboPack').cost, 1000);
  } finally { disposeMap(g.map); }
});

test('shrinking and expanding magazines conserve ammunition, including full reserves, and preserve fire cooldown', () => {
  const base = weapons.priceGun, stats = { reloadSpeed: 1 }, w = new Weapon(base, stats);
  w.cooldown = .25;
  // (The first time a full magazine grows it is filled free, tests/newGuns.test.js; from then on swapping between the
  // two, which costs nothing once owned, neither makes nor loses a round.)
  for (const id of ['speedLoader', 'jumboPack']) w.setDef(resolveGun(base, withAttachment(base, [], id)));
  const total = w.magazine + w.reserve;
  for (let i = 0; i < 10; i++) for (const id of ['speedLoader', 'jumboPack']) {
    w.setDef(resolveGun(base, withAttachment(base, [], id)));
    assert.equal(w.magazine + w.reserve, total); assert.equal(w.cooldown, .25);
  }
  w.setDef(resolveGun(base, withAttachment(base, [], 'speedLoader')));
  w.refill(); assert.ok(w.reserve >= base.startingReserve, 'restocking never destroys stored excess rounds');
});

test('all four-slot builds resolve with whole counts and meaningful comparisons at each warranty tier', () => {
  const slots = Object.values(upgrades.attachmentSlots), choices = Object.keys(upgrades.attachmentSlots).map(slot => Object.keys(upgrades.attachments).filter(id => upgrades.attachments[id as keyof typeof upgrades.attachments].slot === slot));
  assert.equal(slots.length, 4);
  for (const base of Object.values(weapons)) for (const tier of upgrades.tiers) for (let mask = 0; mask < 16; mask++) {
    let mods = withTier(base, [], tier.id);
    choices.forEach((ids, i) => { const id = ids[(mask >> i) & 1]; if (attachmentFits(base, id)) mods = withAttachment(base, mods, id); });
    const gun = resolveGun(base, mods);
    assert.ok(Number.isInteger(gun.magazineSize) && gun.magazineSize! > 0);
    assert.ok(gun.damage > 0 && gun.ads!.seconds > 0 && gun.recoil!.pitchDegrees > 0);
    for (const id of choices[3]) assert.ok(attachmentLines(id).length > 0, `${id} says what it does`);
  }
});

test('toggling speedLoader and jumboPack after firing or at zero reserve never mints free ammo', () => {
  const base = weapons.priceGun, stats = { reloadSpeed: 1 };
  const speedDef = resolveGun(base, withAttachment(base, [], 'speedLoader'));
  const jumboDef = resolveGun(base, withAttachment(base, [], 'jumboPack'));

  // 1. Start with jumboPack, fire down to speedLoader's mag size, then toggle speedLoader -> jumboPack.
  const w = new Weapon(jumboDef, stats);
  w.magazine = speedDef.magazineSize!;
  const totalWithReserve = w.magazine + w.reserve;
  w.setDef(speedDef);
  w.setDef(jumboDef);
  assert.equal(w.magazine, speedDef.magazineSize, 'no free magazine refill when swapping back to jumboPack');
  assert.equal(w.magazine + w.reserve, totalWithReserve, 'total ammo stays conserved');

  // 2. Shrink full jumboPack -> speedLoader, drain reserve to 0, then swap back to jumboPack.
  const dry = new Weapon(jumboDef, stats);
  dry.setDef(speedDef);
  dry.reserve = 0;
  dry.setDef(jumboDef);
  assert.equal(dry.magazine, speedDef.magazineSize, 'zero reserve cannot refill jumboPack');
  assert.equal(dry.reserve, 0);

  // 3. Weapon.reset() clears unloaded and resets peakMagazineSize.
  dry.reset();
  assert.equal(dry.unloaded, 0);
  assert.equal(dry.peakMagazineSize, jumboDef.magazineSize);

  // 4. Save & Quit preserves unloaded and peakMagazineSize so loading cannot re-mint free rounds.
  const { g } = headlessGame();
  try {
    g.gun.setMods('stapleGun', withAttachment(weapons.stapleGun, [], 'jumboPack'));
    const sSpeed = resolveGun(weapons.stapleGun, withAttachment(weapons.stapleGun, [], 'speedLoader'));
    g.gun.weapon.magazine = sSpeed.magazineSize!;
    g.gun.setMods('stapleGun', withAttachment(weapons.stapleGun, [], 'speedLoader'));
    const saved = g.gun.serialize();
    const { g: restored } = headlessGame();
    try {
      restored.gun.restore(saved, weapons);
      const totalRestored = restored.gun.weapon.magazine + restored.gun.weapon.reserve;
      restored.gun.setMods('stapleGun', withAttachment(weapons.stapleGun, [], 'jumboPack'));
      assert.equal(restored.gun.weapon.magazine, sSpeed.magazineSize);
      assert.equal(restored.gun.weapon.magazine + restored.gun.weapon.reserve, totalRestored);
    } finally { disposeMap(restored.map); }
  } finally { disposeMap(g.map); }
});
