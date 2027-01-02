// ARENA SURVIVAL's menus (ui/screens.js 'runMode' -> 'arenaMode', ui/runStart.js, the 'arenaChoice' setting): Extra Modes on the
// run-mode screen opens the arena list; keyboard, mouse and controller work; Back returns a level; the choice is remembered;
// starting one locks the run in it.
import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import { menuDom } from './helpers/menuDom.ts';
import type { FakeElement } from './helpers/menuDom.ts';
import { padInput } from './helpers/padInput.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

menuDom(); // config/settings reads the display density once when imported
const { createScreens, receiptLinesFor } = await import('../src/ui/screens.ts');
const { settingDefs } = await import('../src/config/settings.ts');
const { createSettings } = await import('../src/game/settings.ts');
const { createRunStart } = await import('../src/ui/runStart.ts');
const { arenas } = await import('../src/config/arenas.ts');
const { headlessGame } = await import('./helpers/headlessGame.ts');

function withStorage(t: TestContext) {
  const stored = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, String(value)); } },
  });
  t.after(() => (before ? Object.defineProperty(globalThis, 'localStorage', before) : delete (globalThis as { localStorage?: unknown }).localStorage));
  const anything: unknown = new Proxy(function () {}, { get: () => anything, apply: () => anything, set: () => true });
  return { ctx: anything as Parameters<typeof createSettings>[0] };
}

test('Extra Modes: listed after Classic, opens the arena list (descriptions only), Back returns a level', () => {
  const { document, key } = menuDom();
  const screens = createScreens();
  const choices: unknown[] = [];
  const button = (action: string) => document.querySelector('[data-action="' + action + '"]') as FakeElement;
  const arenaButton = (id: string) => document.querySelector('[data-arena="' + id + '"]') as FakeElement;
  const pad = (code: string) => screens.padNav(padInput(code));
  screens.on('startRun', (choice) => { choices.push(choice); screens.show(null); });
  screens.show('title');

  button('play').click();
  button('extraModes').click();
  assert.equal(screens.current, 'arenaMode');
  assert.equal(screens.showsFlyover, true, 'over the title flyover, like the chooser');
  const listed = arenaButton('cinema').parentElement!.querySelectorAll('[data-action]')
    .map((node) => (node as unknown as FakeElement).dataset.arena ?? (node as unknown as FakeElement).dataset.action);
  assert.deepEqual(listed, [...arenas.list.map(({ id }) => id), 'arenaBack']);
  for (const arena of arenas.list) assert.equal(arenaButton(arena.id).textContent, arena.name);
  assert.equal(document.activeElement, arenaButton('startRoom'), 'the first arena is focused the first time');
  for (const arena of arenas.list) {
    assert.equal(document.querySelector(`[id="arena-${arena.id}-description"]`)!.textContent, arena.description);
  }

  // Back by button, Escape and the controller: one level, the cursor on Extra Modes.
  button('arenaBack').click();
  assert.equal(screens.current, 'runMode');
  assert.equal(document.activeElement, button('extraModes'));
  button('extraModes').click();
  assert.equal(key('Escape').defaultPrevented, true);
  assert.equal(screens.current, 'runMode');
  button('extraModes').click();
  pad('PadB');
  assert.equal(screens.current, 'runMode');
  assert.equal(document.activeElement, button('extraModes'));
  pad('PadB');
  assert.equal(screens.current, 'title');
  assert.deepEqual(choices, []);

  // The controller walks down to an arena and picks it.
  pad('PadStart');
  pad('PadDown');
  pad('PadDown');
  pad('PadDown');
  assert.equal(document.activeElement, button('extraModes'));
  pad('PadA');
  assert.equal(screens.current, 'arenaMode');
  pad('PadDown');
  assert.equal(document.activeElement, arenaButton('cinema'));
  pad('PadA');
  assert.deepEqual(choices, [{ mode: null, arena: 'cinema', pad: true }]);

  // The arena chosen last: Extra Modes is focused (and primary), and that arena inside it.
  screens.setArenaChoice('parkingLot');
  screens.show('title');
  button('play').click();
  assert.equal(document.activeElement, button('extraModes'));
  assert.ok(button('extraModes').classList.contains('primary') && !button('directed').classList.contains('primary'));
  button('extraModes').click();
  assert.equal(document.activeElement, arenaButton('parkingLot'));
  arenaButton('parkingLot').click();
  assert.deepEqual(choices.at(-1), { mode: null, arena: 'parkingLot', pad: false });
  screens.setArenaChoice('nonsense');
  assert.equal(screens.arenaChoice, null, 'an unknown id is no arena');
});

test('starting an arena locks the run in it and is remembered; a mode afterwards goes back to the whole mall', (t) => {
  menuDom();
  const { ctx } = withStorage(t);
  const { g } = headlessGame();
  t.after(() => disposeMap(g.map));
  const def = settingDefs.find(({ id }) => id === 'arenaChoice')!;
  assert.equal(def.tab, null, 'not on any Settings tab');
  assert.deepEqual(def.options!.map(({ value }) => value), ['none', ...arenas.list.map(({ id }) => id)]);
  const settings = createSettings(ctx);
  const screens = createScreens();
  const plays: unknown[] = [];
  const runStart = createRunStart({ game: g.state, screens, settings, play: (how) => { plays.push(how); screens.show(null); }, setArena: g.setArena });
  const button = (action: string) => (globalThis.document.querySelector('[data-action="' + action + '"]') as unknown as FakeElement);
  const arenaButton = (id: string) => (globalThis.document.querySelector('[data-arena="' + id + '"]') as unknown as FakeElement);

  screens.show('title');
  button('play').click();
  button('extraModes').click();
  assert.equal(runStart.acceptsLock(), false, 'opening the list asked for nothing');
  arenaButton('cinema').click();
  assert.equal(g.state.arena, 'cinema');
  assert.equal(g.map.arena, 'cinema');
  assert.equal(settings.get('arenaChoice'), 'cinema');
  assert.equal(settings.get('closingMode'), 'directed', 'the run mode is left as it was');
  assert.deepEqual(plays, [{ pad: false }]);

  screens.show('title');
  button('play').click();
  button('classic').click();
  assert.equal(g.state.arena, null);
  assert.equal(g.map.arena, null);
  assert.equal(settings.get('arenaChoice'), 'none');
  assert.equal(g.state.closingMode, 'classic');

  // A new session: the arena chosen last is focused.
  settings.set('arenaChoice', 'startRoom');
  menuDom();
  const later = createScreens();
  createRunStart({ game: {} as typeof g.state, screens: later, settings: createSettings(ctx), play() {} });
  later.show('title');
  (globalThis.document.querySelector('[data-action="play"]') as unknown as FakeElement).click();
  assert.equal(globalThis.document.activeElement, globalThis.document.querySelector('[data-action="extraModes"]'));
});

test('the receipt and the title name the arena', () => {
  menuDom();
  const lines = receiptLinesFor({ timeAlive: 60, round: 4, kills: 10, headshotKills: 2, meleeKills: 1, accuracy: 0.5, arena: 'parkingLot', closingDone: null });
  assert.deepEqual(lines[0], [arenas.receiptLabel, 'Lot Full']);
  const plain = receiptLinesFor({ timeAlive: 60, round: 4, kills: 10, headshotKills: 2, meleeKills: 1, accuracy: 0.5, closingDone: null });
  assert.ok(!plain.some(([label]) => label === arenas.receiptLabel), 'a whole-mall receipt has no arena line');
  const screens = createScreens();
  screens.setContinue({ round: 7, arena: 'cinema' });
  assert.equal(globalThis.document.querySelector('[data-action="continue"]')!.textContent, 'Continue · Round 7 · Last Showing');
  screens.setContinue({ round: 7, arena: null });
  assert.equal(globalThis.document.querySelector('[data-action="continue"]')!.textContent, 'Continue · Round 7');
});

test('arena selection on mouse defers map mutation and save discard until pointer lock is granted, while pad commits immediately', (t) => {
  menuDom();
  const { ctx } = withStorage(t);
  const { g } = headlessGame();
  t.after(() => disposeMap(g.map));
  const settings = createSettings(ctx);
  const screens = createScreens();
  const button = (action: string) => (globalThis.document.querySelector('[data-action="' + action + '"]') as unknown as FakeElement);
  const arenaButton = (id: string) => (globalThis.document.querySelector('[data-arena="' + id + '"]') as unknown as FakeElement);
  let discarded = 0;
  const plays: unknown[] = [];
  // Stand-in for browser play(): mouse waits for pointer lock (chooser stays open); pad enters play synchronously.
  const play = (how: { pad?: boolean }) => {
    plays.push(how);
    if (how.pad) screens.show(null);
  };
  const runStart = createRunStart({
    game: g.state,
    screens,
    settings,
    play,
    setArena: g.setArena,
    onStart: () => { discarded += 1; },
  });

  // Mouse click on an arena when pointer lock is refused: neither map nor save is mutated.
  screens.show('title');
  button('play').click();
  button('extraModes').click();
  arenaButton('cinema').click();
  assert.equal(screens.current, 'arenaMode', 'still waiting on pointer lock');
  assert.equal(g.state.arena, null, 'arena not applied before pointer lock');
  assert.equal(g.map.arena, null, 'map still whole-mall for the flyover');
  assert.equal(discarded, 0, 'save not discarded before pointer lock');
  assert.equal(runStart.acceptsLock(), true);

  // Backing out to title and later taking a lock from pause (e.g. Continue) must not apply the stale arena.
  button('arenaBack').click();
  button('modeBack').click();
  assert.equal(screens.current, 'title');
  assert.equal(runStart.acceptsLock(), false);
  assert.equal(runStart.commitPendingStart(), false);
  screens.show('pause', {});
  assert.equal(runStart.commitPendingStart(), false, 'pause lock (Continue) ignores stale chooser selection');
  assert.equal(g.state.arena, null);
  assert.equal(discarded, 0);

  // Choosing an arena and granting pointer lock commits setArena + onStart cleanly.
  screens.show('title');
  button('play').click();
  button('extraModes').click();
  arenaButton('cinema').click();
  assert.equal(g.state.arena, null);
  assert.equal(runStart.acceptsLock(), true);
  assert.equal(runStart.commitPendingStart(), true);
  screens.show(null);
  assert.equal(g.state.arena, 'cinema');
  assert.equal(g.map.arena, 'cinema');
  assert.equal(discarded, 1);

  // Controller selection commits immediately (cinema is remembered, so Extra Modes is already focused on runMode).
  g.setArena(null);
  screens.show('title');
  screens.padNav(padInput('PadStart'));
  screens.padNav(padInput('PadA')); // opens arenaMode on cinema
  screens.padNav(padInput('PadDown')); // cinema -> parkingLot
  assert.equal(globalThis.document.activeElement, arenaButton('parkingLot'));
  screens.padNav(padInput('PadA'));
  assert.equal(g.state.arena, 'parkingLot');
  assert.equal(g.map.arena, 'parkingLot');
  assert.equal(discarded, 2);
});
