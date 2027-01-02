import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import { menuDom } from './helpers/menuDom.ts';
import type { FakeElement } from './helpers/menuDom.ts';
import type { GameMap } from '../src/game/createGame.ts';
import type { ColliderList } from '../src/world/collision.ts';
import type { MinimapState } from '../src/game/minimapPlan.ts';
type MinimapInstance = Parameters<typeof minimapState>[1];
type DocWithRoot = { documentElement: FakeElement };
import { buildMinimapPlan, minimapState } from '../src/game/minimapPlan.ts';
import { minimap as config } from '../src/config/minimap.ts';
import { bindings, controlsHelp } from '../src/config/controls.ts';
import { settingDefs } from '../src/config/settings.ts';

type MinimapTestMap = GameMap & {
  areaUnlocks: { unlock: (id: string) => void };
  features: Array<{ kind: string }>;
};
type ClawInstance = { moveNow: (zone: string) => { cabinet: THREE.Object3D } | null };

// The fixed plan from the real mall, built once (the map is the slow part).
const t = headlessGame();
const g = t.g;
const map = g.map as MinimapTestMap;
const colliders = g.colliders as ColliderList;
const plan = buildMinimapPlan(map, colliders)!;

test('the plan has both floors, every area on one of them, and each floor only the rooms the map lists for it', () => {
  assert.deepEqual(plan.floors.map((f) => f.id), ['ground', 'upper']);
  const zones = new Set(plan.floors.flatMap((f) => f.rooms.map((r) => r.zone)));
  for (const zone of Object.keys(g.map.zones)) assert.ok(zones.has(zone), `${zone} is on no floor`);
  for (const floor of plan.floors) {
    assert.ok(floor.bounds.maxX > floor.bounds.minX && floor.bounds.maxZ > floor.bounds.minZ);
    assert.equal(new Set(floor.labels.map((l) => l.zone)).size, floor.labels.length, `${floor.id}: one name per area`);
  }
  assert.ok(plan.floors[1].voids.length >= 3, 'the balcony voids and the atrium court are holes upstairs');
  assert.equal(plan.floors[0].voids.length, 0);
});

test('heights map to the right floor; escalators and stairs show on both floors', () => {
  assert.equal(plan.floorAt(0), 0);
  assert.equal(plan.floorAt(3), 0);
  assert.equal(plan.floorAt(6.3), 1);
  assert.ok(colliders.ramps!.length >= 3);
  for (const floor of plan.floors) assert.equal(floor.ramps.length, colliders.ramps!.length, `${floor.id}: every ramp joins the floors`);
});

test('every shutter is on the board, on the floor of its doorway', () => {
  const shutters = g.map.doors.filter((d) => (d.barrier as { kind?: string })?.kind === 'shutter');
  assert.equal(plan.shutters.length, shutters.length);
  const upstairs = plan.shutters.filter((s) => s.floor === 1).map((s) => s.id).sort();
  assert.deepEqual(upstairs, ['atriumPromenade', 'cinema']);
});

test('places: only the kinds config/minimap.ts lists, never lost property or quest signs; wall buys carry their gun', () => {
  const mapKinds = new Set(map.features.map((f) => f.kind));
  for (const kind of Object.keys(config.places)) assert.ok(mapKinds.has(kind), `${kind} is not a feature kind in the mall`);
  const placed = new Set(plan.places.map((p) => p.kind));
  for (const hidden of ['lostProperty', 'refundSign', 'horror', 'wardrobeRack', 'kiosk', 'clawMachine']) assert.ok(!placed.has(hidden), `${hidden} must not be placed`);
  const wallBuys = plan.places.filter((p) => p.kind === 'wallBuy');
  assert.equal(wallBuys.length, map.features.filter((f) => f.kind === 'wallBuy').length);
  for (const p of wallBuys) assert.ok(p.label, 'a wall buy names its gun');
  assert.equal(plan.places.find((p) => p.kind === 'workshop')!.floor, 1, 'Build-A-Blaster is upstairs');
});

test('state: you, the bought areas, shut shutters priced only where one side is yours, and no zombies', () => {
  (t as typeof t & { reset?: () => void }).reset?.();
  g.player.position.set(0, 0, 12);
  g.player.yaw = 1.2;
  const state = minimapState(plan, g);
  assert.deepEqual(state.you, { x: 0, z: 12, yaw: 1.2, floor: 0, area: 'Start Room' });
  assert.deepEqual([...state.open], ['startRoom']);
  const start = state.shutters.find((s) => s.id === 'startShutter')!;
  assert.equal(start.price, g.pricing.priceOf('door', 'hallway'));
  assert.equal(state.shutters.find((s) => s.id === 'megaMart')!.price, null, 'neither side bought: no price');
  assert.deepEqual(Object.keys(state).sort(), ['claw', 'kevin', 'keys', 'open', 'sales', 'shutters', 'you'], 'nothing about zombies or bosses');

  map.areaUnlocks.unlock('hallway');
  const after = minimapState(plan, g);
  assert.ok(!after.shutters.some((s) => s.id === 'startShutter'), 'an open shutter leaves the board');
  assert.equal(after.shutters.find((s) => s.id === 'megaMart')!.price, g.pricing.priceOf('door', 'megaMart'));
});

test("Kevin's cart shows only while it is open, where it stands this round", () => {
  map.areaUnlocks.unlock('hallway');
  g.rounds.jumpTo(1);
  assert.equal(minimapState(plan, g).kevin, null, 'shut in round 1');
  g.rounds.jumpTo(2);
  const kevin = minimapState(plan, g).kevin;
  const site = (g.features.list.find(({ feature }) => feature.kind === 'kiosk')!.instance as { site: { cart: THREE.Object3D; zone: string } }).site;
  assert.deepEqual(kevin, { x: site.cart.position.x, z: site.cart.position.z, floor: 0, area: g.map.zones[site.zone].label });
});

test('a dropped key shows only on a run with guidance (Directed)', () => {
  const position = new THREE.Vector3(3, 6.3, 1);
  const withKey = { ...g, map: g.map, player: g.player, pricing: g.pricing, features: g.features, closing: { pickups: [{ bossId: 'murray', position }] } } as unknown as MinimapInstance;
  assert.deepEqual(minimapState(plan, withKey, { guidance: false }).keys, []);
  assert.deepEqual(minimapState(plan, withKey, { guidance: true }).keys, [{ x: 3, z: 1, floor: 1 }]);
});

test('the store index numbers every place once; places of one kind and name in one area share a number', () => {
  const entries = plan.index.flatMap((group) => group.entries);
  assert.deepEqual(entries.map((e) => e.n), entries.map((_, i) => i + 1));
  for (const place of plan.places) assert.ok(entries.some((e) => e.n === place.n), `${place.kind} has no index entry`);
  const attachments = plan.places.filter((p) => p.kind === 'attachmentCounter');
  assert.equal(new Set(attachments.map((p) => p.n)).size, 1, 'the attachment counters are one entry');
  assert.equal(entries.find((e) => e.n === attachments[0].n)!.count, attachments.length);
  const indexed = new Set(config.index.flatMap((g) => g.kinds));
  for (const kind of Object.keys(config.places)) if (kind !== 'kiosk') assert.ok(indexed.has(kind), `${kind} is in no index group`);
});

test('every area has its colour, every place a pictogram, and every shutter a doorway in the walls', async () => {
  menuDom();
  const { pictogramNames } = await import('../src/ui/minimap.ts');
  for (const zone of Object.keys(g.map.zones)) assert.ok((config.areas as Record<string, unknown>)[zone], `${zone} has no colour`);
  for (const look of [...Object.values(config.places), config.key]) assert.ok(pictogramNames.includes(look.picto), `no pictogram "${look.picto}"`);
  for (const shutter of plan.shutters) assert.ok(plan.openings.some((o) => o.door === shutter.id), `${shutter.id} has no doorway`);
  for (const o of plan.openings) assert.ok(Math.min(o.maxX - o.minX, o.maxZ - o.minZ) < 1.2, 'doorways are gaps in walls, not holes in floors');
});

test('the corner map names the area you are in', () => {
  g.player.position.set(0, 0, 12);
  assert.equal(minimapState(plan, g).you.area, g.map.zones.startRoom.label);
});

test('Tab and the controller Back button are the minimap, shared with nothing, and listed on the Controls screen', () => {
  assert.deepEqual(bindings.minimap, ['Tab', 'PadBack']);
  for (const [action, codes] of Object.entries(bindings)) {
    if (action === 'minimap') continue;
    assert.ok(!codes.includes('Tab') && !codes.includes('PadBack'), `${action} also uses the minimap button`);
  }
  assert.ok(controlsHelp.keyboard.some((e) => e.anchors?.includes('Tab')));
  assert.ok(controlsHelp.gamepad.some((e) => e.anchors?.includes('back')));
  const setting = settingDefs.find((d) => d.id === 'minimap')!;
  assert.equal(setting.default, false, 'hidden until asked for');
  assert.equal(setting.tab, null);
});

// ---- The board (ui/minimap.js), on the fake DOM with a canvas that records what it writes ----

async function board() {
  const dom = menuDom();
  (dom.document as unknown as DocWithRoot).documentElement = dom.document.createElement('html');
  const proto = Object.getPrototypeOf(dom.document.body);
  proto.getBoundingClientRect = () => ({ width: 300, height: 300 });
  const texts: string[] = [];
  const make = dom.document.createElement;
  dom.document.createElement = (tag: string) => {
    const node = make(tag);
    if (tag === 'canvas') {
      const ctx: Record<string, unknown> = new Proxy({}, {
        get: (target: Record<string, unknown>, key: string) => {
          if (key === 'fillText') return (text: unknown) => texts.push(String(text));
          if (key === 'measureText') return (text: unknown) => ({ width: String(text).length * 6 });
          return key in target ? target[key] : (target[key] = () => ctx);
        },
        set: (target: Record<string, unknown>, key: string, value: unknown) => { target[key] = value; return true; },
      });
      node.getContext = () => ctx as unknown as NonNullable<FakeElement['getContext']> extends () => infer R ? R : never;
    }
    return node;
  };
  const { createMinimap } = await import('../src/ui/minimap.ts');
  const changes: boolean[] = [];
  const view = createMinimap({ onCornerChange: (on: boolean) => changes.push(on) });
  const host = dom.document.createElement('div');
  host.className = 'hud';
  host.append(view.element as unknown as FakeElement);
  const [corner, full] = (view.element as unknown as FakeElement).children;
  return { view, corner, full, host, texts, changes };
}

const frame = 1 / 60;
function play(view: { update: (arg: { plan: typeof plan; state: MinimapState; held: boolean; active: boolean; dt: number; guidance?: boolean }) => void }, state: MinimapState, { held, frames = 1, active = true, guidance = false }: { held: boolean; frames?: number; active?: boolean; guidance?: boolean }) {
  for (let i = 0; i < frames; i++) view.update({ plan, state, held, active, dt: frame, guidance });
}

test('a tap shows or hides the corner map (and says so, to be remembered); a hold shows the directory while held', async () => {
  const { view, corner, full, host, texts, changes } = await board();
  g.player.position.set(0, 0, 12);
  const state = minimapState(plan, g);
  play(view, state, { held: false });
  assert.ok(corner.hidden && full.hidden, 'hidden until asked for');

  play(view, state, { held: true, frames: 3 });
  play(view, state, { held: false });
  assert.equal(view.cornerOn, true);
  assert.deepEqual(changes, [true]);
  assert.ok(!corner.hidden && full.hidden);
  assert.ok(host.classList.contains('minimap-on'), 'the right-hand notices move down under it');
  assert.ok(texts.length === 0 || !texts.some((s) => /YOU ARE HERE/.test(s)), 'the corner map has no titles');

  texts.length = 0;
  play(view, state, { held: true, frames: Math.ceil(config.holdSeconds / frame) + 2 });
  assert.ok(!full.hidden && corner.hidden, 'held: the whole directory, in place of the corner map');
  assert.ok(texts.some((s) => s.includes('YOU ARE HERE')));
  assert.ok(texts.includes(g.pricing.priceOf('door', 'megaMart').toLocaleString('en-US')), 'shutters show their price');
  const indexText = full.children[1].children[1].textContent;
  assert.ok(indexText.includes('Price Gun') && indexText.includes('Wall guns'), 'the store index names the wall guns');
  assert.ok(indexText.includes(config.words.kevinClosed) || indexText.includes('This round'), "the index says where Kevin's cart is");
  play(view, state, { held: false });
  assert.equal(view.cornerOn, true, 'letting go of a hold does not toggle');
  assert.ok(full.hidden && !corner.hidden);

  play(view, state, { held: true, frames: 2 });
  play(view, state, { held: false });
  assert.equal(view.cornerOn, false);
  assert.deepEqual(changes, [true, false]);
  assert.ok(!host.classList.contains('minimap-on'));
});

test('nothing shows in a menu or after death, and a press carried out of a menu does nothing', async () => {
  const { view, corner, full } = await board();
  const state = minimapState(plan, g);
  view.setCornerOn(true);
  play(view, state, { held: false, active: false });
  assert.ok(corner.hidden && full.hidden);
  play(view, state, { held: true, active: false, frames: 5 }); // (pressed on the pause screen)
  play(view, state, { held: true, frames: 40 }); // (still held as the run resumes)
  assert.ok(full.hidden, 'no directory for a press that began in a menu');
  play(view, state, { held: false });
  assert.equal(view.cornerOn, true, 'and letting go of it is not a tap');
  assert.ok(!corner.hidden);
});

test('minimapState and directory draw markers during a teaser, live sale, and Doorbuster across open/adjacent items only', async () => {
  const { view, texts } = await board();
  g.resetRun();
  g.player.position.set(0, 0, 12);
  g.player.yaw = 0;

  assert.equal(minimapState(plan, g).sales.length, 0, 'no sale markers when idle');

  // Teaser for doors marks reachable adjacent shutter(s) as `soon: true`.
  const groups = g.flashSales ? (await import('../src/config/economy.ts')).economy.flashSales.groups : [];
  const origGroups = groups.slice();
  const { economy } = await import('../src/config/economy.ts');
  economy.flashSales.groups = origGroups.filter((grp) => grp.id === 'doors');
  try {
    assert.equal(g.flashSales.teaseNow('category'), true);
    const soonState = minimapState(plan, g);
    assert.ok(soonState.sales.some((s) => s.category === 'door' && s.soon && s.floor === 0 && !s.doorbuster));
    play(view, soonState, { held: true, frames: 30 });
    assert.ok(texts.includes('%'), 'corner/full directory draws sale badge during teaser');
  } finally {
    economy.flashSales.groups = origGroups;
    g.resetRun();
  }

  // Doorbuster marks only that one open/reachable target with `doorbuster: true`, and removes it once bought.
  g.wallet.earn(10_000);
  g.gun.give((await import('../src/config/weapons.ts')).weapons.stapleGun);
  t.tick(30); // (a Doorbuster only goes to an item in reach, by the zombies' route field to you, which a tick draws)
  assert.equal(g.flashSales.startNow('doorbuster'), true);
  const dbState = minimapState(plan, g);
  assert.ok(dbState.sales.length >= 1);
  assert.ok(dbState.sales.every((s) => s.doorbuster && !s.soon));
  play(view, dbState, { held: true, frames: 30 });
  assert.ok(texts.includes('!'), 'directory draws Doorbuster badge');
  g.resetRun();
});

// The corner map is on screen for a whole run: it must not make the browser lay the page out (getBoundingClientRect) or
// repaint its canvas on every frame the game draws.
test('the corner map measures its box when it appears or the window resizes, and redraws at its own rate, not every frame', async () => {
  const dom = menuDom();
  (dom.document as unknown as DocWithRoot).documentElement = dom.document.createElement('html');
  let measures = 0, draws = 0;
  Object.getPrototypeOf(dom.document.body).getBoundingClientRect = () => { measures++; return { width: 300, height: 300 }; };
  const make = dom.document.createElement;
  dom.document.createElement = (tag: string) => {
    const node = make(tag);
    if (tag === 'canvas') {
      const ctx: Record<string, unknown> = new Proxy({}, {
        get: (target: Record<string, unknown>, key: string) => {
          if (key === 'clearRect') return () => { draws++; }; // (once per drawing: fit() wipes the canvas first)
          if (key === 'measureText') return (text: unknown) => ({ width: String(text).length * 6 });
          return key in target ? target[key] : (target[key] = () => ctx);
        },
        set: (target: Record<string, unknown>, key: string, value: unknown) => { target[key] = value; return true; },
      });
      node.getContext = () => ctx as unknown as NonNullable<FakeElement['getContext']> extends () => infer R ? R : never;
    }
    return node;
  };
  const { createMinimap } = await import('../src/ui/minimap.ts');
  const view = createMinimap();
  const host = dom.document.createElement('div'); host.append(view.element as unknown as FakeElement);
  const [corner] = (view.element as unknown as FakeElement).children;
  g.player.position.set(0, 0, 12);
  const state = minimapState(plan, g);
  view.setCornerOn(true);

  play(view, state, { held: false });
  assert.ok(!corner.hidden);
  assert.deepEqual([measures, draws], [1, 1], 'shown: measured and drawn at once');
  play(view, state, { held: false, frames: 120 }); // two seconds at 60 frames a second
  assert.equal(measures, 1, 'not measured again while it stays up');
  const expected = 2 * config.corner.redrawsPerSecond;
  assert.ok(config.corner.redrawsPerSecond < 60 && Math.abs(draws - 1 - expected) <= 2, `${draws - 1} redraws in two seconds (${expected} expected, 120 frames)`);

  // A faster screen draws more frames, not more maps.
  draws = 0;
  for (let i = 0; i < 288; i++) view.update({ plan, state, held: false, active: true, dt: 1 / 144 });
  assert.ok(Math.abs(draws - expected) <= 2, `${draws} redraws in two seconds at 144 frames a second`);

  // The window resized: measured again, drawn at once.
  measures = 0; draws = 0;
  dom.window.dispatchEvent(new Event('resize'));
  play(view, state, { held: false });
  assert.deepEqual([measures, draws], [1, 1]);

  // Hidden (a menu) and shown again: the HUD's scale may have changed in that menu, so it is measured and drawn at once.
  play(view, state, { held: false, active: false, frames: 3 });
  assert.ok(corner.hidden);
  measures = 0; draws = 0;
  play(view, state, { held: false });
  assert.ok(!corner.hidden);
  assert.deepEqual([measures, draws], [1, 1]);

  // The strip's words are only written when they change.
  const [, area] = corner.children;
  let writes = 0, text = area.textContent;
  Object.defineProperty(area, 'textContent', { configurable: true, get: () => text, set: (value) => { writes++; text = value; } });
  play(view, state, { held: false, frames: 30 });
  assert.equal(writes, 0, 'the same area: nothing written');
  play(view, { ...state, you: { ...state.you, area: 'Somewhere Else' } }, { held: false, frames: 30 });
  assert.equal(writes, 1);
  assert.equal(text, 'Somewhere Else');
});

test('GRAB-A-GUN tracks live relocation in whole-mall and arena modes; Escape Van is omitted in sealed parkingLot arena', async () => {
  const { view, full } = await board();
  (t as typeof t & { reset?: () => void }).reset?.();
  g.resetRun();
  map.areaUnlocks.unlock('hallway');
  map.areaUnlocks.unlock('foodCourt');
  map.areaUnlocks.unlock('cinema');

  // Whole-mall relocation updates state.claw and live directory index.
  const claw = g.features.instanceOf('clawMachine') as unknown as ClawInstance;
  const startState = minimapState(plan, g);
  assert.ok(startState.claw, 'whole-mall run exposes live claw');
  const movedSite = claw.moveNow('cinema')!;
  assert.ok(movedSite, 'claw relocates to cinema');
  const movedState = minimapState(plan, g);
  assert.deepEqual(movedState.claw, {
    x: movedSite.cabinet.position.x,
    z: movedSite.cabinet.position.z,
    floor: plan.floorAt(movedSite.cabinet.position.y + 0.1),
    area: g.map.zones.cinema.label,
    zone: 'cinema',
  });
  play(view, movedState, { held: true, frames: Math.ceil(config.holdSeconds / frame) + 2 });
  assert.ok(full.children[1].children[1].textContent.includes(config.places.clawMachine.legend));
  assert.ok(full.children[1].children[1].textContent.includes(g.map.zones.cinema.label));

  // Cinema arena: claw appears upstairs on floor 1.
  g.setArena('cinema');
  const cinemaPlan = buildMinimapPlan(g.map, g.colliders)!;
  const cinemaState = minimapState(cinemaPlan, g);
  assert.equal(cinemaState.claw!.zone, 'cinema');
  assert.equal(cinemaState.claw!.floor, 1);

  // Parking lot arena: claw appears on floor 0, Escape Van is omitted from plan.places.
  g.setArena('parkingLot');
  const lotPlan = buildMinimapPlan(g.map, g.colliders)!;
  const lotState = minimapState(lotPlan, g);
  assert.equal(lotState.claw!.zone, 'parkingLot');
  assert.equal(lotState.claw!.floor, 0);
  assert.ok(!lotPlan.places.some((p) => p.kind === 'escapeVan'), 'escapeVan omitted when sealed');

  g.setArena(null);
  g.resetRun();
});

test('straggler ping ring stroke uses minimap.colors.stragglerRing', async () => {
  const dom = menuDom();
  (dom.document as unknown as DocWithRoot).documentElement = dom.document.createElement('html');
  Object.getPrototypeOf(dom.document.body).getBoundingClientRect = () => ({ width: 300, height: 300 });
  const strokes: unknown[] = [];
  const make = dom.document.createElement;
  dom.document.createElement = (tag: string) => {
    const node = make(tag);
    if (tag === 'canvas') {
      const ctx: Record<string, unknown> = new Proxy({}, {
        get: (target: Record<string, unknown>, key: string) => {
          if (key === 'stroke') return () => strokes.push(target.strokeStyle);
          if (key === 'measureText') return (text: unknown) => ({ width: String(text).length * 6 });
          return key in target ? target[key] : (target[key] = () => ctx);
        },
        set: (target: Record<string, unknown>, key: string, value: unknown) => { target[key] = value; return true; },
      });
      node.getContext = () => ctx as unknown as NonNullable<FakeElement['getContext']> extends () => infer R ? R : never;
    }
    return node;
  };
  const { createMinimap } = await import('../src/ui/minimap.ts');
  const view = createMinimap();
  view.setCornerOn(true);
  const state = minimapState(plan, g);
  view.update({ plan, state, held: false, active: true, dt: frame, stragglers: [{ x: 0, z: 10, floor: 0 }] });
  assert.ok(strokes.includes(config.colors.stragglerRing), 'straggler ring stroke uses config.colors.stragglerRing');
});
