import test from 'node:test';
import assert from 'node:assert/strict';
import { menuDom } from './helpers/menuDom.js';
import { headlessGame } from './helpers/headlessGame.js';
import { weapons } from '../src/config/weapons.js';
import { gunLabel, workshopStuffings } from '../src/config/workshop.js';
import { upgrades } from '../src/config/upgrades.js';
import { ui } from '../src/config/ui.js';

menuDom();
const { createHud } = await import('../src/ui/hud.js');

test('createHud initializes with inactive secondary indicator hidden', () => {
  menuDom();
  const hud = createHud();
  const secondary = hud.element.querySelector('.ammo-secondary');
  assert.ok(secondary, 'secondary ammo element exists in HUD');
  assert.equal(secondary.hidden, true, 'hidden initially');
  assert.equal(secondary.classList.contains('show'), false, 'does not have show class');
});

test('the Second Chance icon is visible only while held', () => {
  menuDom();
  const hud = createHud();
  const icon = hud.element.querySelector('.vitals').querySelector('.second-chance');
  assert.ok(icon);
  assert.equal(icon.hidden, true);
  hud.setSecondChance(true);
  assert.equal(icon.hidden, false);
  hud.setSecondChance(false);
  assert.equal(icon.hidden, true);
});

test('playerGun inactiveSlot returns null when carrying one gun, and slot data when carrying two', () => {
  const t = headlessGame();
  const { gun } = t.g;

  // Single starting gun
  assert.equal(gun.inactiveSlot, null);

  // Give second gun
  gun.give(weapons.priceGun);
  assert.ok(gun.inactiveSlot, 'inactiveSlot is populated');
  assert.equal(gun.inactiveSlot.def.id, 'stapleGun', 'staple gun is now in reserve');
  assert.equal(gun.inactiveSlot.index, 0);
  assert.equal(gun.def.id, 'priceGun', 'price gun is in hand');
});

test('HUD setAmmo updates secondary weapon display on weapon pickup, switch, and upgrades', () => {
  menuDom();
  const events = {
    listeners: new Map(),
    on(name, fn) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(fn);
    },
    emit(name, payload) {
      for (const fn of this.listeners.get(name) ?? []) fn(payload);
    },
  };

  const hud = createHud();
  hud.connectEvents(events);

  const t = headlessGame();
  const { gun } = t.g;

  const secondaryEl = hud.element.querySelector('.ammo-secondary');
  const nameEl = hud.element.querySelector('.ammo-secondary-name');
  const keyEl = hud.element.querySelector('.ammo-secondary-key');
  const ammoEl = hud.element.querySelector('.ammo-secondary-ammo');
  const pipEl = hud.element.querySelector('.ammo-secondary-pip');

  // 1. Initial 1-gun state
  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot);
  assert.equal(secondaryEl.hidden, true);
  assert.equal(secondaryEl.classList.contains('show'), false);

  // 2. Pickup second gun (Price Gun)
  gun.give(weapons.priceGun);
  t.tick(40);
  // priceGun is in hand (current = 1); stapleGun is inactive (slot 0)
  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot, '1');

  assert.equal(secondaryEl.hidden, false);
  assert.equal(secondaryEl.classList.contains('show'), true);
  assert.equal(nameEl.textContent, gunLabel(weapons.stapleGun));
  assert.equal(keyEl.textContent, '[1]');
  assert.equal(ammoEl.textContent, `${gun.inactiveSlot.weapon.magazine}/${gun.inactiveSlot.weapon.reserve}`, 'loaded / spare');
  assert.equal(pipEl.style.display, 'none', 'plain gun has no upgrade pip');

  // 3. Upgrade inactive gun with warranty tier (Deluxe)
  gun.setMods('stapleGun', [{ id: 'tier', tier: 'deluxe' }]);
  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot, '1');

  const deluxeColor = `#${upgrades.tiers.find((x) => x.id === 'deluxe').color.toString(16).padStart(6, '0')}`;
  assert.equal(pipEl.style.display, 'inline-block');
  assert.equal(pipEl.style.backgroundColor, deluxeColor);

  // 4. Upgrade with Build-A-Blaster mod
  gun.setMods('stapleGun', [{ id: 'build', build: { stuffing: 'popcornButter', heart: 'lastRound', quality: 'standard' } }]);
  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot, '1');
  const butterColor = `#${workshopStuffings.popcornButter.color.toString(16).padStart(6, '0')}`;
  assert.equal(pipEl.style.display, 'inline-block');
  assert.equal(pipEl.style.backgroundColor, butterColor);

  // 5. Weapon switch
  // Switching brings stapleGun to hand and priceGun to inactive
  t.press('Digit1');
  t.tick(40);

  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot, '2');
  assert.equal(nameEl.textContent, gunLabel(weapons.priceGun));
  assert.equal(keyEl.textContent, '[2]');
  assert.equal(ammoEl.textContent, `${gun.inactiveSlot.weapon.magazine}/${gun.inactiveSlot.weapon.reserve}`, 'loaded / spare');
  assert.equal(secondaryEl.classList.contains('switched'), true, 'switched class triggered on weapon switch');

  // 6. Play again reset (runReset)
  events.emit('runReset');
  assert.equal(secondaryEl.hidden, true);
  assert.equal(secondaryEl.classList.contains('show'), false);
  assert.equal(secondaryEl.classList.contains('switched'), false);

  // Calling reset on gun and updating HUD restores single-gun state
  gun.reset();
  hud.setAmmo(gun.weapon, 'R', gun.inactiveSlot);
  assert.equal(secondaryEl.hidden, true);
  assert.equal(secondaryEl.classList.contains('show'), false);
});

test('createGame runs without DOM pollution', () => {
  const t = headlessGame();
  t.tick();
  t.g.gun.give(weapons.priceGun);
  t.tick();
  assert.ok(t.g.gun.inactiveSlot);
  t.g.resetRun();
  t.tick();
  assert.equal(t.g.gun.inactiveSlot, null);
});

test('playerSpawn faces +Z into the clearance room where round 1 zombies rise', () => {
  const t = headlessGame();
  assert.equal(t.g.map.playerSpawn.yaw, Math.PI);
  assert.equal(t.g.map.playerSpawn.position.x, 0);
  assert.equal(t.g.map.playerSpawn.position.z, 12);
});

test('HUD setObjective shows and updates objective line, and hides when null', () => {
  menuDom();
  const hud = createHud();
  const objEl = hud.element.querySelector('.hud-objective');
  assert.ok(objEl, 'objective element exists in HUD');
  assert.equal(objEl.hidden, true);

  hud.setObjective('Open the shutter · 500');
  assert.equal(objEl.hidden, false);
  assert.equal(objEl.textContent, 'Open the shutter · 500');

  hud.setObjective(null);
  assert.equal(objEl.hidden, true);
});

test('HUD setClawMachine shows banner on open/move and hides when closed', () => {
  menuDom();
  const hud = createHud();
  const clawTag = hud.element.querySelector('.claw-tag');
  assert.ok(clawTag, 'claw tag element exists');
  assert.equal(clawTag.classList.contains('show'), false);

  // When machine opens at a site, banner shows
  hud.setClawMachine({ open: true, siteId: 'hallway', area: 'Main Hallway', stock: 3 });
  assert.equal(clawTag.classList.contains('show'), true);
  assert.match(clawTag.textContent, /Main Hallway/);

  // When machine closes, banner immediately hides
  hud.setClawMachine({ open: false, siteId: 'hallway', area: 'Main Hallway', stock: 3 });
  assert.equal(clawTag.classList.contains('show'), false);
});

test('HUD claw banner counts down only in play time: a pause keeps it up, then it hides', () => {
  menuDom();
  const hud = createHud();
  const clawTag = hud.element.querySelector('.claw-tag');
  const open = { open: true, siteId: 'hallway', area: 'Main Hallway', stock: 3 };
  hud.setClawMachine(open, 0);
  for (let i = 0; i < 600; i++) hud.setClawMachine(open, 0); // paused: no time passes
  assert.equal(clawTag.classList.contains('show'), true);
  hud.setClawMachine(open, ui.clawBannerSeconds - 0.1);
  assert.equal(clawTag.classList.contains('show'), true);
  hud.setClawMachine(open, 0.2);
  assert.equal(clawTag.classList.contains('show'), false);
  hud.setClawMachine({ ...open, siteId: 'foodCourt', area: 'Food Court' }, 0.1); // moved: shows again
  assert.equal(clawTag.classList.contains('show'), true);
  assert.match(clawTag.textContent, /Food Court/);
});

test('HUD setInteract renders Press instead of Hold for instant interactions without duplicate Press label', () => {
  menuDom();
  const hud = createHud();
  const actionEl = hud.element.querySelector('.interact-action');
  const holdEl = actionEl.querySelector('span');
  const costEl = hud.element.querySelector('.cost');

  // Standard buy: Hold F
  hud.setInteract({
    label: 'Open Shutter',
    cost: 500,
    canAfford: true,
    progress: 0,
    instant: false,
  }, 'F');
  assert.equal(holdEl.textContent, 'Hold');
  assert.equal(costEl.textContent, '500');

  // Instant action (the claw drop: priceLabel ''): Press F
  hud.setInteract({
    label: 'Drop the claw',
    cost: 0,
    priceLabel: '',
    instant: true,
    canAfford: true,
    progress: 0,
  }, 'F');
  assert.equal(holdEl.textContent, 'Press');
  assert.equal(costEl.textContent, '', 'no duplicate Press text on the right');
});

test('HUD critical health, damage trail, reload bar, and unified interact states track cleanly', () => {
  menuDom();
  const hud = createHud();
  const health = hud.element.querySelector('.health');
  const trail = hud.element.querySelector('.health-trail');
  hud.setHealth(1);
  assert.ok(trail.classList.contains('snap'), 'initial health snaps trail');
  hud.setHealth(0.25);
  assert.ok(!trail.classList.contains('snap'), 'damage smoothly trails behind health fill');
  assert.ok(health.classList.contains('critical'));
  hud.setHealth(0.6);
  assert.ok(trail.classList.contains('snap'), 'healing snaps trail forward');
  assert.ok(!health.classList.contains('critical'));

  const prompt = hud.element.querySelector('.interact');
  hud.setInteract({ kind: 'door', label: 'Unlock', cost: 500, canAfford: true, progress: 0.4 });
  assert.equal(prompt.classList.contains('holding'), true);
  assert.equal(prompt.classList.contains('free'), false);
  hud.setInteract({ kind: 'wardrobe', label: 'Wear', cost: 0, owned: true, canAfford: true, progress: 0 });
  assert.equal(prompt.classList.contains('free'), true);
  assert.equal(prompt.classList.contains('holding'), false);

  const reloadBar = hud.element.querySelector('.ammo-reload-bar');
  const reloadFill = hud.element.querySelector('.ammo-reload-fill');
  hud.setAmmo({ def: { id: 'stapleGun', name: 'Staple Gun' }, magazine: 4, reserve: 20, isReloading: true, reloadTimer: 0.5, reloadDuration: 2 });
  assert.equal(reloadBar.hidden, false);
  assert.equal(reloadFill.style.transform, 'scaleX(0.75)');
  hud.setAmmo({ def: { id: 'stapleGun', name: 'Staple Gun' }, magazine: 12, reserve: 12, isReloading: false, reloadTimer: 0, reloadDuration: 2 });
  assert.equal(reloadBar.hidden, true);
});

test('HUD setInteract shows detail for kiosk and hazard, and does not mark free:false numeric priceLabel as .free', () => {
  menuDom();
  const hud = createHud();
  const prompt = hud.element.querySelector('.interact');
  const detail = hud.element.querySelector('.interact-detail');

  hud.setInteract({ kind: 'kiosk', label: 'Soda Bomb', detail: 'Throws a fizzy blast', cost: 400, canAfford: true, progress: 0 });
  assert.match(detail.textContent, /Throws a fizzy blast/);

  hud.setInteract({ kind: 'hazard', label: 'Electrified Fountain', detail: 'Closing Time · 3/10 kills', cost: 500, canAfford: true, progress: 0 });
  assert.match(detail.textContent, /3\/10 kills/);

  hud.setInteract({ kind: 'ritual', label: 'Stuff your Nail Gun', detail: 'Opens the order form', cost: 0, priceLabel: '1,500', free: false, canAfford: true, progress: 0 });
  assert.equal(prompt.classList.contains('free'), false, 'BAB bench 1,500 prompt is not styled as .free');
});
