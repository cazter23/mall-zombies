import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from './helpers/headlessGame.ts';
import { createEvents } from '../src/game/events.ts';
import { createHaptics } from '../src/core/haptics.ts';
import { createGamepad } from '../src/core/gamepad.ts';
import { haptics as defaults } from '../src/config/haptics.ts';
import { settingDefs } from '../src/config/settings.ts';
import { weapons } from '../src/config/weapons.ts';
import { Input } from '../src/core/input.ts';

type RumbleCall = [string, { duration: number; startDelay: number; strongMagnitude: number; weakMagnitude: number }?];
type Motor = { effects?: string[]; playEffect?: (type: string, effect: unknown) => Promise<unknown>; reset?: () => Promise<unknown>; pulse?: (strength: number, duration: number) => Promise<unknown> };
function fixture(actuator?: Motor) {
  const calls: RumbleCall[] = [];
  const motor: Motor = actuator ?? {
    effects: ['dual-rumble'],
    playEffect: (type, effect) => { calls.push([type, effect as RumbleCall[1]]); return Promise.resolve('complete'); },
    reset: () => { calls.push(['reset']); return Promise.resolve('complete'); },
  };
  const gamepad: { connected: boolean; pad: { index: number; id: string; connected: boolean; vibrationActuator?: Motor } | null } = {
    connected: true, pad: { index: 0, id: 'Xbox', connected: true, vibrationActuator: motor },
  };
  const input: { device: 'gamepad' | 'keyboard' } = { device: 'gamepad' };
  const state = { running: true, over: false };
  const health = { invulnerable: false, isDead: false };
  const config = { ...defaults, strength: 1 };
  const events = createEvents();
  const page = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true });
  const windowTarget = new EventTarget();
  let time = 0;
  const haptics = createHaptics({ gamepad: gamepad as unknown as Parameters<typeof createHaptics>[0]['gamepad'], input, state, health, events, config, page, windowTarget, now: () => time });
  const emit = (name: string, payload?: unknown) => (events.emit as (n: string, p?: unknown) => void)(name, payload);
  return { calls, motor, gamepad, input, state, health, config, events, emit, haptics, page, windowTarget,
    advance: (ms: number) => { time += ms; } };
}

test('every gun has a distinct bounded pulse; strength scales both motors and unknown guns do nothing', () => {
  const t = fixture();
  t.haptics.setStrength(0.5);
  const shots = defaults.shots as Record<string, { duration: number; strongMagnitude: number; weakMagnitude: number }>;
  for (const weaponId of Object.keys(weapons)) {
    t.emit('shot', { weaponId });
    const last = t.calls.at(-1);
    assert.ok(last && last[1]);
    const [type, pulse] = last;
    const expected = shots[weaponId];
    assert.equal(type, 'dual-rumble');
    assert.deepEqual(pulse, { duration: expected.duration, startDelay: 0,
      strongMagnitude: expected.strongMagnitude * 0.5, weakMagnitude: expected.weakMagnitude * 0.5 });
    assert.ok(pulse.duration > 0 && pulse.duration < 250);
    t.advance(300);
  }
  const count = t.calls.length;
  t.emit('shot', { weaponId: 'futureGun' });
  assert.equal(t.calls.length, count);
  t.haptics.dispose();
});

test('damage overrides firing and cannot be overwritten by a burst or pickup until it ends; no rumble for god-mode hits', () => {
  const t = fixture();
  t.emit('shot', { weaponId: 'confettiCannon' });
  t.emit('playerHit', { damage: 40 });
  assert.equal(t.calls.at(-1)?.[1]?.duration, defaults.damage.duration);
  const count = t.calls.length;
  for (let i = 0; i < 3; i++) t.emit('shot', { weaponId: 'foamDartBlaster' });
  t.emit('powerUpCollect');
  assert.equal(t.calls.length, count);
  t.advance(defaults.damage.duration + 1);
  t.emit('powerUpCollect');
  assert.equal(t.calls.at(-1)?.[1]?.duration, defaults.pickup.duration);
  t.health.invulnerable = true;
  t.emit('playerHit', { damage: 40 });
  assert.equal(t.calls.length, count + 1);
  t.haptics.dispose();
});

test('pause, keyboard, hidden tab, blur, disconnect, controller replacement, death, reset and disabling stop vibration', () => {
  for (const scenario of ['pause', 'keyboard', 'hidden', 'blur', 'disconnect', 'replacement', 'death', 'reset', 'disable']) {
    const t = fixture();
    t.emit('shot', { weaponId: 'nailGun' });
    if (scenario === 'pause') t.state.running = false;
    if (scenario === 'keyboard') t.input.device = 'keyboard';
    if (scenario === 'hidden') { t.page.hidden = true; t.page.dispatchEvent(new Event('visibilitychange')); }
    if (scenario === 'blur') t.windowTarget.dispatchEvent(new Event('blur'));
    if (scenario === 'disconnect') { t.gamepad.connected = false; t.gamepad.pad = null; }
    if (scenario === 'replacement' && t.gamepad.pad) t.gamepad.pad = { ...t.gamepad.pad, index: 1, id: 'PlayStation' };
    if (scenario === 'death') { t.state.over = true; t.events.emit('playerDeath'); }
    if (scenario === 'reset') t.events.emit('runReset');
    if (scenario === 'disable') t.haptics.setStrength(0);
    t.haptics.update();
    assert.deepEqual(t.calls.at(-1), ['reset'], scenario);
    assert.equal(t.calls.filter(([kind]) => kind === 'reset').length, 1, `${scenario}: stop once`);
    t.haptics.dispose();
  }
});

test('controllers without motors are harmless; legacy pulse works; rejected/throwing browser APIs do not escape', async () => {
  const legacy: Array<[number, number]> = [];
  const t = fixture({ pulse: (strength, duration) => { legacy.push([strength, duration]); return Promise.resolve(true); } });
  t.emit('shot', { weaponId: 'priceGun' });
  assert.deepEqual(legacy[0], [defaults.shots.priceGun.weakMagnitude, defaults.shots.priceGun.duration]);
  t.haptics.stop();
  assert.deepEqual(legacy.at(-1), [0, 0]);
  t.haptics.dispose();
  for (const actuator of [undefined, { playEffect() { throw new Error('disconnected'); }, reset() { throw new Error('hidden'); } },
    { playEffect: () => Promise.reject(new Error('unsupported')), reset: () => Promise.reject(new Error('inactive')) }]) {
    const f = fixture({});
    assert.ok(f.gamepad.pad);
    f.gamepad.pad.vibrationActuator = actuator;
    assert.doesNotThrow(() => f.emit('shot', { weaponId: 'stapleGun' }));
    assert.doesNotThrow(() => f.haptics.dispose());
  }
  await new Promise((resolve) => setImmediate(resolve)); // rejected motor promises must be handled
});

test('driver exposes the polled pad and clears it on unplug, without changing existing controller input', () => {
  const saved = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
  const pad = { connected: true, id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array(17).fill({ pressed: false, value: 0 }) };
  let pads = [pad];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  try {
    const input = new Input({} as unknown as HTMLElement);
    const driver = createGamepad(input);
    driver.poll();
    assert.equal(driver.pad, pad);
    assert.equal(driver.connected, true);
    pads = []; driver.poll();
    assert.equal(driver.pad, null);
    assert.equal(driver.connected, false);
  } finally {
    if (saved) Object.defineProperty(navigator, 'getGamepads', saved);
    else delete (navigator as { getGamepads?: unknown }).getGamepads;
  }
});

test('real gun events carry weapon identity and drive one pulse per actual shot; death/reset stop the motor', () => {
  const t = headlessGame();
  const f = fixture();
  let clock = 0;
  const feedback = createHaptics({ gamepad: f.gamepad as unknown as Parameters<typeof createHaptics>[0]['gamepad'], input: f.input, state: t.g.state, health: t.g.health,
    events: t.g.events, config: f.config, page: f.page, windowTarget: f.windowTarget, now: () => clock });
  t.tick();
  t.g.rounds.update = () => {};
  const shots = defaults.shots as Record<string, { duration: number }>;
  for (const def of Object.values(weapons)) {
    t.g.gun.give(def); t.tick(45);
    clock += 1000; // (a rocket's blast, priority over shots, has long finished before the next gun)
    // (A rocket bursting against the range is a moment of its own, haptics.blast: not counted as a shot.)
    const shotPulses = () => f.calls.filter(([kind, effect]) => kind === 'dual-rumble' && effect?.duration !== defaults.blast.duration);
    const before = shotPulses().length;
    // (A charge gun, the Barcode Scanner, fires when its scan completes: hold for the scan, then let go. It hums while it
    // winds up only when given a charge reader, which this one isn't.)
    const charge = 'charge' in def ? def.charge : undefined;
    t.press('Mouse0', charge ? Math.ceil(charge.seconds * 60) + 1 : 1); t.tick(20);
    const pulses = shotPulses();
    assert.equal(pulses.length - before, def.fireMode === 'burst' ? 3 : 1, def.id);
    assert.equal(pulses.at(-1)?.[1]?.duration, shots[def.id].duration);
  }
  t.g.health.takeDamage(10000);
  assert.deepEqual(f.calls.at(-1), ['reset']);
  t.g.resetRun();
  feedback.dispose(); f.haptics.dispose();
});

test('Controller vibration setting supports off, applies immediately and uses the normal settings schema', () => {
  const t = fixture();
  const def = settingDefs.find((entry) => entry.id === 'padVibration');
  assert.ok(def);
  assert.equal(def.tab, 'Controller');
  assert.equal(def.min, 0);
  t.emit('shot', { weaponId: 'stapleGun' });
  const previous = defaults.strength;
  try {
    def.apply(0, { haptics: t.haptics } as unknown as Parameters<typeof def.apply>[1]);
    assert.deepEqual(t.calls.at(-1), ['reset']);
    const count = t.calls.length;
    t.emit('shot', { weaponId: 'stapleGun' });
    assert.equal(t.calls.length, count);
  } finally { defaults.strength = previous; t.haptics.dispose(); }
});

test('moments rumble: blasts, the air horn, bosses, jackpots and Doorbusters (not every Flash Sale, not glitter)', () => {
  const t = fixture();
  const fire = (event: string, payload: unknown, effect: { duration: number }) => {
    const count = t.calls.length;
    t.emit(event, payload);
    assert.equal(t.calls.length, count + 1, event);
    assert.equal(t.calls.at(-1)?.[1]?.duration, effect.duration, event);
    t.advance(1000);
  };
  fire('gunBlast', { weaponId: 'bottleRocket' }, defaults.blast);
  fire('equipmentBurst', { id: 'sodaBomb' }, defaults.blast);
  fire('airHornBlast', {}, defaults.airHorn);
  fire('bossSpawn', {}, defaults.bossSpawn);
  fire('bossDefeated', {}, defaults.bossDefeated);
  fire('clawPrize', { outcome: 'new' }, defaults.jackpot);
  fire('mascotGold', {}, defaults.jackpot);
  fire('flashSaleStart', { kind: 'doorbuster' }, defaults.doorbuster);
  fire('bagTaken', { id: 'sodaBomb' }, defaults.pickup);
  fire('closingKey', { bossId: 'janitor' }, defaults.pickup);
  const count = t.calls.length;
  t.emit('flashSaleStart', { kind: 'flashSale' });
  t.emit('equipmentBurst', { id: 'glitterBomb' });
  assert.equal(t.calls.length, count, 'a plain Flash Sale and a Glitter Bomb stay quiet');
  for (const key of ['blast', 'airHorn', 'bossSpawn', 'bossDefeated', 'jackpot', 'doorbuster'] as const) {
    assert.ok(defaults[key].priority > defaults.shots.stapleGun.priority && defaults[key].priority < defaults.damage.priority, key);
  }
  t.haptics.dispose();
});

test('a charge gun winding up hums, growing as it fills, every everyMs; a shot plays over it; nothing when not charging', () => {
  const calls: Array<{ duration: number; strongMagnitude: number; weakMagnitude: number }> = [];
  const motor = { effects: ['dual-rumble'], playEffect: (_type: string, effect: unknown) => { calls.push(effect as typeof calls[number]); return Promise.resolve(); }, reset: () => Promise.resolve() };
  const gamepad = { connected: true, pad: { index: 0, id: 'Xbox', connected: true, vibrationActuator: motor } };
  const events = createEvents();
  const page = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true });
  let time = 0;
  let amount = 0;
  const haptics = createHaptics({ gamepad: gamepad as unknown as Parameters<typeof createHaptics>[0]['gamepad'], input: { device: 'gamepad' }, state: { running: true, over: false },
    health: { invulnerable: false, isDead: false }, events, config: { ...defaults, strength: 1 }, page,
    windowTarget: new EventTarget(), now: () => time, charge: () => amount });
  const hum = defaults.charge;
  haptics.update();
  assert.equal(calls.length, 0, 'not charging: quiet');
  amount = 0.1;
  haptics.update();
  const low = calls.at(-1);
  assert.ok(low);
  haptics.update();
  assert.equal(calls.length, 1, 'not again before everyMs');
  time += hum.everyMs;
  amount = 1;
  haptics.update();
  const high = calls.at(-1);
  assert.ok(high);
  assert.equal(calls.length, 2);
  assert.ok(high.strongMagnitude > low.strongMagnitude && high.weakMagnitude > low.weakMagnitude, 'it grows');
  assert.ok(Math.abs(high.strongMagnitude - hum.strongMagnitude[1]) < 1e-9);
  (events.emit as (n: string, p?: unknown) => void)('shot', { weaponId: 'barcodeScanner' });
  assert.equal(calls.at(-1)?.duration, defaults.shots.barcodeScanner.duration, 'the shot plays over the hum');
  time += hum.everyMs;
  haptics.update();
  assert.equal(calls.at(-1)?.duration, defaults.shots.barcodeScanner.duration, 'and the hum does not cut the shot short');
  haptics.dispose();
});

test('a hit ticks, a headshot ticks harder, a kill thumps; each BLENDS with the shot instead of cutting it short; pellets add nothing', () => {
  const t = fixture();
  const last = () => {
    const entry = t.calls.at(-1)?.[1];
    assert.ok(entry);
    return entry;
  };
  const nail = defaults.shots.nailGun, { hit, headshot, kill } = defaults;
  assert.ok(hit.weakMagnitude < headshot.weakMagnitude && headshot.duration < kill.duration && kill.strongMagnitude > headshot.strongMagnitude,
    'a hit < a headshot < a kill');
  // A body hit, then (the same moment) its own shot: the stronger motor and the longer time of the two.
  t.emit('hit', { killed: false, headshot: false, weaponId: 'nailGun' });
  assert.deepEqual(last(), { startDelay: 0, duration: hit.duration, strongMagnitude: hit.strongMagnitude, weakMagnitude: hit.weakMagnitude });
  t.emit('shot', { weaponId: 'nailGun' });
  assert.deepEqual(last(), { startDelay: 0, duration: nail.duration,
    strongMagnitude: Math.max(nail.strongMagnitude, hit.strongMagnitude), weakMagnitude: Math.max(nail.weakMagnitude, hit.weakMagnitude) });
  // A shotgun's other pellets landing in the same moment: nothing new to play.
  const count = t.calls.length;
  for (let i = 0; i < 6; i++) t.emit('hit', { killed: false, headshot: false, weaponId: 'nailGun' });
  assert.equal(t.calls.length, count);
  t.advance(500);
  // A headshot kill: the kill's thump with the headshot's sharp edge, and the shot after it does not cut it short.
  t.emit('hit', { killed: true, headshot: true, weaponId: 'stapleGun' });
  assert.deepEqual(last(), { startDelay: 0, duration: kill.duration,
    strongMagnitude: kill.strongMagnitude, weakMagnitude: Math.max(kill.weakMagnitude, headshot.weakMagnitude) });
  t.emit('shot', { weaponId: 'stapleGun' });
  assert.ok(last().duration >= kill.duration - 1 && last().strongMagnitude === kill.strongMagnitude, 'the kill still plays out');
  t.advance(500);
  // Getting hurt is never softened by a hit landing at the same time.
  t.emit('playerHit', { damage: 40 });
  t.emit('hit', { killed: false, headshot: false, weaponId: 'stapleGun' });
  assert.equal(last().strongMagnitude, defaults.damage.strongMagnitude);
  t.advance(500);
  // Long after, a shot plays on its own as before.
  t.emit('shot', { weaponId: 'priceGun' });
  assert.deepEqual(last(), { startDelay: 0, duration: defaults.shots.priceGun.duration,
    strongMagnitude: defaults.shots.priceGun.strongMagnitude, weakMagnitude: defaults.shots.priceGun.weakMagnitude });
  // Off: the vibration setting covers hits too.
  t.haptics.setStrength(0);
  const quiet = t.calls.filter(([type]) => type === 'dual-rumble').length;
  t.emit('hit', { killed: true, headshot: false, weaponId: 'stapleGun' });
  assert.equal(t.calls.filter(([type]) => type === 'dual-rumble').length, quiet);
  t.haptics.dispose();
});
