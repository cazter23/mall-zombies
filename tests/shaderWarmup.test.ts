// The shader warm-up (fx/shaderWarmup.js) with a stand-in renderer: shaders are kept and given back, a warm-up draw leaves
// every object exactly as it was and never lights a lamp that is off, the work is spread over frames, and it starts again
// when the graphics settings change. Plus zombies/warmupModels.js: one model of every type builds and disposes cleanly.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/headlessGame.ts'; // (the canvas stand-in zombie models need)
import { createShaderWarmup, createFirstFrameGate, keepPrograms, releasePrograms, drawOnce, WARM_LAYER, type WarmupProgramLike, type WarmupRendererLike } from '../src/fx/shaderWarmup.ts';
import { buildWarmupZombies, warmupTypes } from '../src/zombies/warmupModels.ts';
import { zombieTypes, mascotTypes, mascotGoldTypes } from '../src/config/zombies.ts';
import { bossTypes } from '../src/config/bosses.ts';

interface FakeProgram { usedTimes: number; destroyed: boolean; destroy(): void; }
interface FakeRenderTarget { scissorTest?: boolean; scissor?: THREE.Vector4; name?: string; }
interface FakeDraw { drawn: THREE.Object3D[]; lights: THREE.Object3D[]; target: unknown; scissored: boolean; }

/** A renderer that records what it was asked to draw, with three's program list (info.programs: { usedTimes, destroy }). */
function fakeRenderer() {
  const r = {
    info: { programs: [] as FakeProgram[] },
    target: null as unknown,
    draws: [] as FakeDraw[], // one entry per render(): the objects a real renderer would have drawn, and the lights that lit them
    compiles: [] as THREE.Scene[],
    scissorTest: false,
    getRenderTarget: () => r.target,
    setRenderTarget(t: unknown) { r.target = t; },
    setScissorTest(on: boolean) { r.scissorTest = on; },
    setScissor() {},
    compileAsync(scene: THREE.Scene) { r.compiles.push(scene); return Promise.resolve(scene); },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      const drawn: THREE.Object3D[] = [], lights: THREE.Object3D[] = [];
      scene.traverseVisible((o) => {
        if (!o.layers.test(camera.layers)) return;
        if (o instanceof THREE.Light) lights.push(o);
        else if (o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points || o instanceof THREE.Line) drawn.push(o);
      });
      const rt = r.target as FakeRenderTarget | null;
      r.draws.push({ drawn, lights, target: r.target, scissored: rt ? Boolean(rt.scissorTest) : r.scissorTest });
    },
  };
  return r as unknown as typeof r & WarmupRendererLike;
}
const program = (): FakeProgram => ({ usedTimes: 1, destroyed: false, destroy() { this.destroyed = true; } });
const mesh = (name: string) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), { name });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A small scene: things shown, things hidden (one inside a hidden group with a lamp), a lit lamp and a lamp that is off. */
function world() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  camera.layers.mask = 0b1011; // (as room culling leaves it: some rooms on, some off)
  const shownMesh = mesh('shown');
  const hiddenMesh = mesh('hidden');
  hiddenMesh.visible = false;
  const group = new THREE.Group();
  group.visible = false;
  const inGroup = mesh('inHiddenGroup');
  inGroup.layers.set(5);
  const groupLamp = new THREE.PointLight(); // (off because its group is hidden)
  group.add(inGroup, groupLamp);
  const lit = new THREE.PointLight();
  const off = new THREE.PointLight();
  off.visible = false;
  scene.add(shownMesh, hiddenMesh, group, lit, off);
  return { scene, camera, shownMesh, hiddenMesh, group, inGroup, groupLamp, lit, off };
}

test('keepPrograms counts one extra use on each new shader, once; releasePrograms gives them back', () => {
  const renderer = fakeRenderer();
  const kept = new Set<WarmupProgramLike>();
  const a = program(), b = program();
  renderer.info.programs.push(a, b);
  assert.equal(keepPrograms(renderer, kept), 2);
  assert.equal(keepPrograms(renderer, kept), 0, 'a shader is only kept once');
  assert.deepEqual([a.usedTimes, b.usedTimes], [2, 2]);
  // The last zombie using `a` is disposed: three counts its use off. The shader is still there for the next one.
  a.usedTimes -= 1;
  assert.equal(a.usedTimes, 1, 'kept: not down to zero, so three does not destroy it');
  // `b` is still used by a material when the warm-up lets go: it stays; `a` is destroyed and leaves the list.
  releasePrograms(renderer, kept);
  assert.equal(a.destroyed, true);
  assert.equal(b.destroyed, false);
  assert.deepEqual(renderer.info.programs, [b]);
  assert.equal(kept.size, 0);
});

test('a warm-up draw shows what is hidden for that draw only, and leaves everything as it was', () => {
  const renderer = fakeRenderer();
  const w = world();
  const target = { scissorTest: false, scissor: new THREE.Vector4(0, 0, 800, 600) };
  const before = () => JSON.stringify([...[w.shownMesh, w.hiddenMesh, w.group, w.inGroup, w.groupLamp, w.lit, w.off]
    .map((o) => [o.visible, o.layers.mask, o.frustumCulled]), [w.camera.layers.mask, target.scissorTest, target.scissor.toArray()]]);
  const was = before();
  drawOnce(renderer, w, [w.shownMesh, w.hiddenMesh, w.inGroup], target as unknown as THREE.WebGLRenderTarget);
  assert.equal(before(), was, 'visibility, layers, culling flags, the camera and the target are all put back');
  assert.equal(renderer.target, null, 'the renderer is handed back on the target it had');
  const [draw] = renderer.draws;
  assert.deepEqual(draw.drawn.map((o) => o.name).sort(), ['hidden', 'inHiddenGroup', 'shown']);
  assert.equal(draw.target, target);
  assert.equal(draw.scissored, true, 'drawn into one pixel');
});

test('a warm-up draw is lit by exactly the lamps that are lit: never one that is off, or off with its hidden group', () => {
  const renderer = fakeRenderer();
  const w = world();
  for (const light of [w.lit, w.off, w.groupLamp]) light.layers.enable(WARM_LAYER); // (the warm-up does this when it starts)
  drawOnce(renderer, w, [w.inGroup], null);
  assert.deepEqual(renderer.draws[0].lights, [w.lit], 'showing the hidden group for the draw must not light its lamp');
  assert.equal(renderer.draws[0].scissored, true);
  assert.equal(renderer.scissorTest, false, 'the screen\'s scissor is switched off again');
  assert.equal(w.groupLamp.visible, true, 'and the lamp is as it was');
});

test('the warm-up compiles, then draws every object once over several frames, then is done', async () => {
  const renderer = fakeRenderer();
  const w = world();
  for (let i = 0; i < 40; i++) w.scene.add(mesh(`m${i}`));
  const gunScene = new THREE.Scene();
  gunScene.add(mesh('gun'));
  let clock = 0;
  let disposed = 0;
  const extraRoot = mesh('zombie');
  const warmup = createShaderWarmup({
    renderer,
    views: [{ scene: w.scene, camera: w.camera }, { scene: gunScene, camera: new THREE.PerspectiveCamera() }],
    extras: () => ({ roots: [extraRoot], dispose() { disposed++; extraRoot.removeFromParent(); } }),
    budgetMs: 6, firstBatch: 4,
    now: () => (clock += 5), // (every look at the clock is 5 ms later: one batch per frame)
  });
  assert.equal(warmup.state, 'waiting');
  warmup.update();
  assert.equal(warmup.state, 'compiling');
  assert.deepEqual(renderer.compiles, [w.scene, gunScene], 'both scenes are compiled');
  assert.equal(extraRoot.parent, w.scene, 'the extras are in the scene while it warms');
  assert.ok(w.lit.layers.isEnabled(WARM_LAYER) && w.groupLamp.layers.isEnabled(WARM_LAYER), 'lights answer the warm-up layer');
  await settle();
  let frames = 0;
  while (warmup.state !== 'done' && frames < 200) { warmup.update(); frames++; }
  assert.equal(warmup.state, 'done');
  assert.ok(frames > 3, `spread over frames (${frames})`);
  const drawn = renderer.draws.flatMap((d) => d.drawn.map((o) => o.name));
  const everything = ['shown', 'hidden', 'inHiddenGroup', 'zombie', 'gun', ...Array.from({ length: 40 }, (_, i) => `m${i}`)];
  assert.deepEqual([...drawn].sort(), [...everything].sort(), 'every object, hidden or not, was drawn exactly once');
  assert.equal(disposed, 1, 'the extras are disposed when it is done');
  assert.equal(extraRoot.parent, null);
  assert.equal(w.hiddenMesh.visible, false);
  assert.equal(w.group.visible, false);
  const draws = renderer.draws.length;
  warmup.update();
  warmup.update();
  assert.equal(renderer.draws.length, draws, 'nothing more is drawn once done');
});

test('a settings change that changes the shaders starts it again and lets the old shaders go; holdOff waits', async () => {
  const renderer = fakeRenderer();
  const w = world();
  let sig = 'composer|all', hold = true;
  const warmup = createShaderWarmup({ renderer, views: [{ scene: w.scene, camera: w.camera }], signature: () => sig, holdOff: () => hold });
  const old = program();
  renderer.info.programs.push(old);
  warmup.update();
  assert.equal(warmup.state, 'waiting', 'held off: nothing starts');
  assert.equal(old.usedTimes, 2, 'but shaders are kept from the first frame');
  hold = false;
  warmup.update();
  await settle();
  for (let i = 0; i < 200 && (warmup.state as string) !== 'done'; i++) warmup.update();
  const draws = renderer.draws.length;
  old.usedTimes -= 1; // (its last material was disposed)
  sig = 'screen|4'; // Potato: straight to the screen, 4 lamps
  warmup.update();
  assert.equal(warmup.state, 'compiling');
  assert.equal(old.destroyed, true, 'a shader only the warm-up was holding goes with the old settings');
  await settle();
  for (let i = 0; i < 200 && (warmup.state as string) !== 'done'; i++) warmup.update();
  assert.ok(renderer.draws.length > draws, 'everything is drawn again for the new shaders');
});

test('one model of every zombie type, Mascot costume and boss builds for the warm-up and disposes', () => {
  const types = warmupTypes();
  for (const type of [...Object.values(zombieTypes), ...Object.values(mascotTypes), ...Object.values(mascotGoldTypes), ...Object.values(bossTypes)]) {
    assert.ok(types.includes(type), `${type.id ?? type.name} is warmed`);
  }
  const scene = new THREE.Scene();
  const made = buildWarmupZombies();
  assert.equal(made.roots.length, types.length);
  for (const root of made.roots) {
    assert.equal(root.visible, false, 'hidden until its one warm-up draw');
    let meshes = 0;
    root.traverse((o) => { if (o instanceof THREE.Mesh) meshes++; });
    assert.ok(meshes > 0, 'a model with something to draw');
    scene.add(root);
  }
  made.dispose();
  assert.equal(scene.children.length, 0, 'disposing takes every model out of the scene');
});

// The title's first frame waits for its shaders (createFirstFrameGate): no 3D until the background compile is done, then
// it draws; a compile that fails, throws or never ends still opens the gate, so the title can never stay black for good.
test('the first-frame gate opens when the background compile is done, into the same target the world is drawn into', async () => {
  const r = fakeRenderer();
  let finish!: (value?: unknown) => void;
  const target = { name: 'composer' };
  let compiledInto: unknown = 'not called';
  r.compileAsync = (scene: THREE.Scene) => { compiledInto = r.target; r.compiles.push(scene); return new Promise<THREE.Scene>((resolve) => { finish = () => resolve(scene); }); };
  r.target = 'before';
  const scene = new THREE.Scene();
  const gate = createFirstFrameGate({ renderer: r, scene, camera: new THREE.PerspectiveCamera(), target: () => target as unknown as THREE.WebGLRenderTarget, now: () => 0 });
  assert.deepEqual(r.compiles, [scene], 'compiling starts at once, for the whole scene');
  assert.equal(compiledInto, target, 'into the target the world is drawn into (it is part of each shader)');
  assert.equal(r.target, 'before', 'and the renderer is left on its own target');
  await settle();
  assert.equal(gate.ready, false, 'no 3D while the shaders compile');
  finish();
  await settle();
  assert.equal(gate.ready, true, 'then it draws');
});

test('the first-frame gate never keeps the title black: a stuck, failing or throwing compile still opens it', async () => {
  let t = 0;
  const stuck = Object.assign(fakeRenderer(), { compileAsync: () => new Promise(() => {}) });
  const gate = createFirstFrameGate({ renderer: stuck, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), timeoutMs: 1000, now: () => t });
  t = 999;
  assert.equal(gate.ready, false);
  t = 1001;
  assert.equal(gate.ready, true, 'a compile that outlasts the timeout: draw anyway (it compiles what it needs, as before)');

  const failing = Object.assign(fakeRenderer(), { compileAsync: () => Promise.reject(new Error('lost context')) });
  const failed = createFirstFrameGate({ renderer: failing, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), now: () => 0 });
  await settle();
  assert.equal(failed.ready, true, 'a failed compile opens it');

  const throwing = Object.assign(fakeRenderer(), { compileAsync: () => { throw new Error('no compileAsync'); } });
  throwing.target = 'mine';
  const threw = createFirstFrameGate({ renderer: throwing, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), now: () => 0 });
  assert.equal(threw.ready, true, 'so does one that throws');
  assert.equal(throwing.target, 'mine', 'and the renderer is still left on its own target');
});

test('keepPrograms and releasePrograms degrade cleanly when Three.js internals differ', () => {
  const kept = new Set<WarmupProgramLike>();
  // Missing info or non-array programs (e.g. a future Map/Set or WebGPURenderer) never throws.
  assert.equal(keepPrograms({}, kept), 0);
  assert.equal(keepPrograms({ info: { programs: new Map() as unknown as WarmupProgramLike[] } }, kept), 0);
  releasePrograms({ info: { programs: new Map() as unknown as WarmupProgramLike[] } }, kept);

  // Programs without a numeric usedTimes are skipped; valid ones still work and throwing destroy() is contained.
  const odd = { id: 1 } as unknown as WarmupProgramLike;
  const badDestroy = { usedTimes: 1, destroy() { throw new Error('internal change'); } };
  const renderer = { info: { programs: [odd, badDestroy] } };
  assert.equal(keepPrograms(renderer, kept), 1);
  assert.equal(kept.has(odd), false);
  assert.equal(badDestroy.usedTimes, 2);
  badDestroy.usedTimes -= 1;
  assert.doesNotThrow(() => releasePrograms(renderer, kept));
  assert.equal(kept.size, 0);
});

test('drawOnce restores visibility, layers, scissor, and render target even if render() throws', () => {
  const renderer = fakeRenderer();
  renderer.render = () => { throw new Error('webgl context lost'); };
  const w = world();
  const target = { scissorTest: false, scissor: new THREE.Vector4(0, 0, 800, 600) };
  const snapshot = () => JSON.stringify([...[w.shownMesh, w.hiddenMesh, w.group, w.inGroup, w.groupLamp, w.lit, w.off]
    .map((o) => [o.visible, o.layers.mask, o.frustumCulled]), [w.camera.layers.mask, target.scissorTest, target.scissor.toArray()]]);
  const before = snapshot();

  assert.throws(() => drawOnce(renderer, w, [w.shownMesh, w.hiddenMesh, w.inGroup], target as unknown as THREE.WebGLRenderTarget), /webgl context lost/);
  assert.equal(snapshot(), before, 'target draw restores every object, camera, and target scissor flag');
  assert.equal(renderer.target, null);

  assert.throws(() => drawOnce(renderer, w, [w.inGroup], null), /webgl context lost/);
  assert.equal(renderer.scissorTest, false, 'screen draw restores scissorTest even on throw');
  assert.equal(snapshot(), before);

  // Even if setScissorTest(false) itself throws during cleanup, scene state and render target still restore.
  const failingScissor = fakeRenderer();
  failingScissor.target = 'previous';
  failingScissor.render = () => { throw new Error('webgl context lost'); };
  failingScissor.setScissorTest = (on) => {
    failingScissor.scissorTest = on;
    if (!on) throw new Error('scissor cleanup failed');
  };
  assert.throws(() => drawOnce(failingScissor, w, [w.hiddenMesh, w.inGroup], null), /scissor cleanup failed/);
  assert.equal(snapshot(), before, 'scene graph properties restore before WebGL cleanup calls');
  assert.equal(failingScissor.target, 'previous', 'render target still restores even when setScissorTest throws');
});

test('settings-switch compile gates synchronous renders until compileAsync resolves (before incremental extras) and respects timeout', async () => {
  const renderer = fakeRenderer();
  let resolveCompile!: () => void;
  renderer.compileAsync = (scene: THREE.Scene) => {
    renderer.compiles.push(scene);
    return new Promise<THREE.Scene>((resolve) => { resolveCompile = () => resolve(scene); });
  };
  const w = world();
  let sig = 'composer|all';
  let clock = 0;
  let stepped = 0;
  const extraRoot = mesh('zombieExtra');
  const makeIncremental = () => ({
    roots: [extraRoot],
    done: false,
    step() { stepped++; this.done = true; },
    dispose() { extraRoot.removeFromParent(); },
  });

  const warmup = createShaderWarmup({
    renderer,
    views: [{ scene: w.scene, camera: w.camera }],
    signature: () => sig,
    extras: makeIncremental,
    switchTimeoutMs: 500,
    now: () => clock,
  });

  // Initial boot: never gates (firstFrameGate handles boot).
  warmup.update();
  assert.equal(stepped, 1);
  assert.equal(warmup.state, 'compiling');
  assert.equal(warmup.gating, false);
  resolveCompile();
  await settle();
  for (let i = 0; i < 200 && (warmup.state as string) !== 'done'; i++) warmup.update();

  // Settings switch: compiles live views immediately (not blocked by building extras) and gates until resolved.
  const compilesBefore = renderer.compiles.length;
  const steppedBefore = stepped;
  sig = 'composer|8';
  warmup.update();
  assert.equal(warmup.state, 'compiling', 'switches compile live views before building extras');
  assert.equal(renderer.compiles.length, compilesBefore + 1);
  assert.equal(stepped, steppedBefore, 'did not delay live compile behind incremental extras');
  assert.equal(warmup.gating, true, 'gates synchronous renders while async compile runs');

  resolveCompile();
  await settle();
  assert.equal(warmup.gating, false, 'opens gate immediately once live compile finishes');
  assert.equal(warmup.state, 'building', 'now builds incremental extras in the background without gating');

  // Timeout fallback: a stuck switch compile opens the gate after switchTimeoutMs.
  sig = 'screen|4';
  clock = 1000;
  warmup.update();
  assert.equal(warmup.gating, true);
  clock = 1499;
  assert.equal(warmup.gating, true);
  clock = 1501;
  assert.equal(warmup.gating, false, 'gate opens on timeout so the view never freezes');
  warmup.dispose();
  assert.equal(warmup.gating, false);
});
