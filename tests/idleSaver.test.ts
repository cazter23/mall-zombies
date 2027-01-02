// The idle saver (core/idleGovernor.ts decides, core/idleSaver.ts acts, core/loop.ts obeys, config/idle.ts is the numbers):
// while the game is not running it pauses and mutes when nobody is there, and any input wakes it. Never during a live run.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/headlessGame.ts'; // (first: it stubs the browser globals settings.js reads)
import { startLoop } from '../src/core/loop.ts';
import { createIdleGovernor } from '../src/core/idleGovernor.ts';
import { createIdleSaver } from '../src/core/idleSaver.ts';
import { idle } from '../src/config/idle.ts';
import { settingDefs } from '../src/config/settings.ts';

const cfg = () => structuredClone(idle);

// --- the decisions ---------------------------------------------------------------------------------------------------
test('focused, then unfocused with reason idle as the quiet goes on; any input focuses again', () => {
  const config = cfg();
  const changes: Array<[string, string, string | null]> = [];
  const governor = createIdleGovernor({ config, onChange: (stage, was, reason) => changes.push([was, stage, reason]) });
  governor.touch(0);
  assert.equal(governor.update(config.unfocusSeconds - 1), 'focused');
  assert.equal(governor.update(config.unfocusSeconds), 'unfocused');
  assert.equal(governor.reason, 'idle');
  governor.touch(config.unfocusSeconds + 1);
  assert.equal(governor.update(config.unfocusSeconds + 1), 'focused');
  assert.equal(governor.reason, null);
  assert.deepEqual(changes, [['focused', 'unfocused', 'idle'], ['unfocused', 'focused', null]]);
});

test('a live run (not eligible) stays focused, and the count starts when the game stops running', () => {
  const config = cfg();
  let eligible = false;
  const governor = createIdleGovernor({ config, eligible: () => eligible });
  governor.touch(0);
  assert.equal(governor.update(config.unfocusSeconds * 10), 'focused', 'ten unfocus-delays of playing: focused');
  eligible = true;
  assert.equal(governor.update(config.unfocusSeconds * 10 + 1), 'focused', 'paused just now: the clock starts here, not at the last key');
  assert.equal(governor.update(config.unfocusSeconds * 10 + 1 + config.unfocusSeconds), 'unfocused');
});

test('switched off with unfocusSeconds = 0: always focused; the timer is read live', () => {
  const config = cfg();
  const governor = createIdleGovernor({ config });
  governor.touch(0);
  config.unfocusSeconds = 0;
  assert.equal(governor.update(10_000), 'focused');
  assert.equal(governor.reason, null);
  config.unfocusSeconds = 30;
  governor.touch(20_000);
  assert.equal(governor.update(20_000 + 30), 'unfocused');
  config.unfocusSeconds = 60;
  assert.equal(governor.update(20_000 + 30), 'focused', 'the longer timer applies at once');
});

test('an unfocused window is nobody being there: hovering is ignored, the blur grace applies, gaining focus wakes', () => {
  const config = cfg();
  const governor = createIdleGovernor({ config });
  governor.touch(0);
  governor.setFocused(false, 10);
  governor.touch(10 + config.blurGraceSeconds); // a mouse moving over the window while you type elsewhere
  assert.equal(governor.update(10 + config.blurGraceSeconds - 1), 'focused');
  assert.equal(governor.update(10 + config.blurGraceSeconds), 'unfocused');
  assert.equal(governor.reason, 'blur');
  assert.equal(governor.windowFocused, false);
  governor.setFocused(true, 100);
  assert.equal(governor.update(100), 'focused');
});

test('a hidden tab unfocuses at once and showing it focused wakes at once; hidden is still off when disabled', () => {
  const config = cfg();
  const governor = createIdleGovernor({ config });
  governor.touch(0);
  governor.setHidden(true, 1);
  assert.equal(governor.stage, 'unfocused');
  assert.equal(governor.reason, 'blur');
  governor.touch(2);
  assert.equal(governor.update(100), 'unfocused', 'still hidden');
  governor.setHidden(false, 101);
  assert.equal(governor.stage, 'focused');
  assert.equal(governor.reason, null);

  config.unfocusSeconds = 0;
  governor.setHidden(true, 102);
  assert.equal(governor.stage, 'focused');
  assert.equal(governor.reason, null);
});

// --- the loop ---------------------------------------------------------------------------------------------------------
function fakeFrames() {
  const queue = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  globalThis.requestAnimationFrame = (fn) => { queue.set(nextId, fn); return nextId++; };
  globalThis.cancelAnimationFrame = (id) => queue.delete(id);
  let time = performance.now();
  return {
    get pending() { return queue.size; },
    /** The animation clock catches up with the real one (the loop reads the real one when it resumes). */
    sync() { time = performance.now(); },
    /** Run `count` animation frames, `ms` apart. */
    run(count: number, ms = 1000 / 60) {
      for (let i = 0; i < count; i++) {
        time += ms;
        const callbacks = [...queue.entries()];
        queue.clear();
        for (const [, fn] of callbacks) fn(time);
      }
    },
  };
}

test('the loop: setMaxFps draws about that many frames a second, pause requests nothing, resume does not replay the sleep', () => {
  const frames = fakeFrames();
  let rendered = 0, ticks = 0, lastFrameTime = 0;
  const loop = startLoop({ tickRate: 60, maxFrameTime: 0.25, update: () => { ticks++; }, render: (a, frameTime) => { rendered++; lastFrameTime = frameTime; } });
  frames.run(60);
  assert.equal(rendered, 60, 'uncapped: every animation frame');
  loop.setMaxFps(10);
  rendered = 0;
  frames.run(60); // one second at 60 Hz
  assert.ok(rendered >= 9 && rendered <= 11, `about 10 frames in a second, got ${rendered}`);
  assert.equal(loop.maxFps, 10);
  loop.setMaxFps(null);
  assert.equal(loop.maxFps, null);

  loop.pause();
  assert.equal(frames.pending, 0, 'nothing is requested while paused');
  rendered = 0; ticks = 0;
  frames.run(120);
  assert.equal(rendered + ticks, 0);
  assert.equal(loop.paused, true);
  loop.resume();
  assert.equal(frames.pending, 1);
  frames.sync();
  frames.run(1);
  assert.equal(rendered, 1);
  assert.ok(lastFrameTime < 0.1, `the first frame back is a normal frame, not the sleep (${lastFrameTime})`);
  loop.resume(); // (resuming a running loop is harmless)
  assert.equal(frames.pending, 1);
});

// --- the browser half -------------------------------------------------------------------------------------------------
type FakePad = { connected: boolean; buttons: Array<{ pressed: boolean }>; axes: number[] };
function saverFixture(overrides: Partial<Parameters<typeof createIdleSaver>[0]> = {}) {
  const config = cfg();
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState, hasFocus: (): boolean => true });
  const calls: Array<[string, unknown?]> = [];
  const loop = {
    setMaxFps: (fps: number | null) => calls.push(['maxFps', fps]),
    pause: () => calls.push(['pause']),
    resume: () => calls.push(['resume']),
  };
  const sound = { setSleeping: (v: boolean) => calls.push(['sleeping', v]) };
  let clock = 0;
  let timerFn: (() => void) | null = null;
  let cleared = false;
  let pads: FakePad[] = [];
  const eligibleRef = { value: true };
  const stages: Array<[string, string | null]> = [];
  const saver = createIdleSaver({
    loop, sound, config, win, doc,
    eligible: () => eligibleRef.value,
    now: () => clock,
    getPads: () => pads,
    setTimer: (fn) => { timerFn = fn; return 1; },
    clearTimer: () => { cleared = true; },
    onStageChange: (stage, reason) => stages.push([stage, reason]),
    ...overrides,
  });
  return {
    saver, config, win, doc, calls, stages, eligibleRef,
    at(seconds: number) { clock = seconds; saver.tick(); },
    setPads(next: FakePad[]) { pads = next; },
    get cleared() { return cleared; },
    get timerFn() { return timerFn; },
  };
}

test('unfocused pauses the loop and the sound, and a key wakes both at once', () => {
  const f = saverFixture();
  f.at(f.config.unfocusSeconds - 1);
  assert.equal(f.saver.stage, 'focused');
  assert.deepEqual(f.calls, []);
  f.at(f.config.unfocusSeconds);
  assert.equal(f.saver.stage, 'unfocused');
  assert.equal(f.saver.reason, 'idle');
  assert.deepEqual(f.calls, [['pause'], ['sleeping', true]]);
  assert.deepEqual(f.stages, [['unfocused', 'idle']]);
  f.calls.length = 0;
  f.win.dispatchEvent(new Event('keydown'));
  assert.equal(f.saver.stage, 'focused');
  assert.deepEqual(f.calls, [['resume'], ['sleeping', false]]);
  assert.deepEqual(f.stages.at(-1), ['focused', null]);
});

test('mouse movement, clicks and the wheel wake it; without the mute setting the sound is left alone', () => {
  for (const type of ['pointermove', 'pointerdown', 'wheel']) {
    const f = saverFixture();
    f.config.muteWhenUnfocused = false;
    f.at(f.config.unfocusSeconds);
    assert.equal(f.saver.stage, 'unfocused');
    assert.ok(!f.calls.some(([name]) => name === 'sleeping'), 'not muted');
    f.win.dispatchEvent(new Event(type));
    assert.equal(f.saver.stage, 'focused', type);
    assert.ok(!f.calls.some(([name]) => name === 'sleeping'), 'never touches sound on wake either');
  }
});

test('blurring an already idle-unfocused window switches to blur without waking, and un-hiding while blurred stays unfocused', () => {
  const f = saverFixture();
  f.at(f.config.unfocusSeconds);
  assert.equal(f.saver.stage, 'unfocused');
  assert.equal(f.saver.reason, 'idle');
  f.calls.length = 0;
  f.stages.length = 0;

  f.doc.hasFocus = () => false;
  f.win.dispatchEvent(new Event('blur'));
  assert.equal(f.saver.stage, 'unfocused', 'blurring does not wake an already-unfocused game');
  assert.equal(f.saver.reason, 'blur');
  assert.deepEqual(f.calls, [], 'loop and audio stay paused');
  assert.deepEqual(f.stages, [['unfocused', 'blur']]);

  // Hide and un-hide while still blurred: must remain unfocused.
  f.doc.visibilityState = 'hidden';
  f.doc.dispatchEvent(new Event('visibilitychange'));
  f.doc.visibilityState = 'visible';
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.saver.stage, 'unfocused', 'un-hiding a background window does not wake it');
  assert.equal(f.saver.reason, 'blur');
  assert.deepEqual(f.calls, []);
});

test('starting late (high initial clock) starts focused with a fresh countdown', () => {
  let clock = 500;
  const f = saverFixture({ now: () => clock });
  assert.equal(f.saver.stage, 'focused');
  clock = 500 + f.config.unfocusSeconds - 1;
  f.saver.tick();
  assert.equal(f.saver.stage, 'focused');
  clock = 500 + f.config.unfocusSeconds;
  f.saver.tick();
  assert.equal(f.saver.stage, 'unfocused');
});

test('a live run is never unfocused', () => {
  const f = saverFixture();
  f.eligibleRef.value = false;
  f.at(f.config.unfocusSeconds * 5);
  assert.equal(f.saver.stage, 'focused');
  assert.deepEqual(f.calls, []);
});

test('an unfocused window dims after the blur grace even if the mouse moves over it; focus wakes it', () => {
  const f = saverFixture();
  f.doc.hasFocus = () => false;
  f.win.dispatchEvent(new Event('blur'));
  f.at(f.config.blurGraceSeconds - 1); // (the blur is the last activity, at time 0)
  assert.equal(f.saver.stage, 'focused');
  f.at(f.config.blurGraceSeconds);
  assert.equal(f.saver.stage, 'unfocused');
  assert.equal(f.saver.reason, 'blur');
  f.win.dispatchEvent(new Event('pointermove'));
  assert.equal(f.saver.stage, 'unfocused', 'hovering is not playing');
  f.doc.hasFocus = () => true;
  f.win.dispatchEvent(new Event('focus'));
  assert.equal(f.saver.stage, 'focused');

  const hidden = saverFixture();
  hidden.doc.visibilityState = 'hidden';
  hidden.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(hidden.saver.stage, 'unfocused', 'hiding unfocuses at once');
  assert.equal(hidden.saver.reason, 'blur');
  hidden.doc.visibilityState = 'visible';
  hidden.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(hidden.saver.stage, 'focused');
});

test('controller input counts as activity (it makes no browser events); stick drift does not', () => {
  const f = saverFixture();
  const pad = (buttons: boolean[], axes: number[]): FakePad => ({ connected: true, buttons: buttons.map((pressed) => ({ pressed })), axes });
  f.at(f.config.unfocusSeconds);
  assert.equal(f.saver.stage, 'unfocused');
  f.setPads([pad([false, false], [0.1, -0.2])]);
  f.at(f.config.unfocusSeconds + 1);
  assert.equal(f.saver.stage, 'unfocused', 'a resting stick is not input');
  f.setPads([pad([false, true], [0, 0])]);
  f.at(f.config.unfocusSeconds + 2);
  assert.equal(f.saver.stage, 'focused', 'a button wakes it');
  f.setPads([pad([false], [0.9, 0])]);
  f.at(f.config.unfocusSeconds + 2 + f.config.unfocusSeconds + 3);
  assert.equal(f.saver.stage, 'focused', 'and a pushed stick keeps it awake');
});

test('dispose stops the timer and the listeners, wakes an unfocused game and reports focused', () => {
  const f = saverFixture();
  f.at(f.config.unfocusSeconds);
  assert.equal(f.saver.stage, 'unfocused');
  f.calls.length = 0;
  f.saver.dispose();
  assert.ok(f.cleared);
  assert.deepEqual(f.calls, [['resume'], ['sleeping', false]]);
  assert.deepEqual(f.stages.at(-1), ['focused', null]);
  f.calls.length = 0;
  f.win.dispatchEvent(new Event('keydown'));
  assert.deepEqual(f.calls, [], 'no longer listening');
});

// --- the settings -----------------------------------------------------------------------------------------------------
test('the settings menu offers the timer and mute on Interface under Power saver, and they start at the shipped defaults', () => {
  const saved = { ...idle };
  try {
    const def = (id: string) => {
      const found = settingDefs.find((d) => d.id === id);
      assert.ok(found, id);
      return found;
    };
    const timer = def('idleUnfocus');
    const mute = def('idleMute');
    assert.equal(timer.tab, 'Interface');
    assert.equal(timer.section, 'Power saver');
    assert.equal(timer.cost, undefined, 'a power saver is not a Graphics cost');
    assert.equal(timer.default, saved.unfocusSeconds);
    assert.equal(timer.format?.(0), 'Off');
    assert.equal(timer.format?.(45), '45 s');
    assert.equal(timer.format?.(75), '1m 15s');
    assert.equal(timer.format?.(120), '2 min');
    assert.equal(mute.tab, 'Interface');
    assert.equal(mute.default, saved.muteWhenUnfocused);
    timer.apply(45, {} as Parameters<typeof timer.apply>[1]);
    mute.apply(false, {} as Parameters<typeof mute.apply>[1]);
    assert.deepEqual([idle.unfocusSeconds, idle.muteWhenUnfocused], [45, false]);
  } finally {
    Object.assign(idle, saved);
  }
});
