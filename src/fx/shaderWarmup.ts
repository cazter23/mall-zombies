// =============================================================================
// SHADER WARM-UP (performance): nothing compiles or uploads in the middle of a fight.
// Measured (15 November 2026, docs/history.md): the first time anything is DRAWN the browser builds its shader and uploads
// its textures there and then. On High that froze the game for about 1.1 s at the first shot and 1.5 s when the first zombie
// came into view; 494 of the mall's 819 textures were only uploaded as you first looked at them; and because a zombie's
// materials are thrown away with it, its shader was thrown away too whenever the last one of a kind was removed and
// built again for the next (0.85 s at the start of every round).
//
// Three things, none of which changes a pixel of a normal frame:
//   KEEP     every shader the renderer makes is kept for the session (one extra use counted on it), so a kind of zombie
//            coming back never rebuilds it. Dropped and started again when the graphics settings change the shaders.
//   COMPILE  every material in the scenes, shown or hidden, plus one of each thing that only exists once it spawns
//            (`extras`: one zombie of every type), is compiled in the background (three's compileAsync), behind the title.
//   DRAW     then every object is drawn once into one pixel, a few per frame within a time budget, which uploads its
//            textures and makes the browser finish the shader for real. Hidden things are shown only for that draw.
//
//   const warmup = createShaderWarmup({ renderer, views: [{ scene, camera }], target, signature, extras, holdOff, budgetMs })
//     target()      the render target the world is drawn into now (null = straight to the screen)
//     signature()   a string that changes when the shaders change (the Visual effects path, the number of lamps)
//     extras()      { roots: Object3D[], dispose() }: built when a warm-up starts, drawn in the first view's scene, then disposed
//     holdOff()     true = not now (the first launch is measuring the frame rate)
//   warmup.update()   each frame, BEFORE the real draw (it draws into one pixel of the same target)
//   warmup.state      'waiting' | 'compiling' | 'drawing' | 'done';  warmup.left = objects still to draw
// No game state is touched. Browser only (main.ts); the logic is tested with a stand-in renderer (tests/shaderWarmup.test.js).
// =============================================================================

import type * as THREE from 'three';
import { perf } from '../config/performance.ts';

export const WARM_LAYER = 31; // the camera layer used for a warm-up draw: only the batch's objects (and every light) are on it

export interface WarmupProgramLike {
  usedTimes: number;
  destroy?(): void;
}

export interface WarmupRendererLike {
  info?: {
    programs?: WarmupProgramLike[] | null;
  } | null;
  getRenderTarget(): THREE.WebGLRenderTarget | null;
  setRenderTarget(target: THREE.WebGLRenderTarget | null): void;
  setScissorTest(enable: boolean): void;
  setScissor(x: number, y: number, width: number, height: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  compileAsync(scene: THREE.Scene, camera: THREE.Camera): Promise<unknown>;
}

export interface WarmupView {
  scene: THREE.Scene;
  camera: THREE.Camera;
}

export interface WarmupExtras {
  roots?: readonly THREE.Object3D[];
  dispose(): void;
  step?(budgetMs: number, now: () => number): void;
  readonly done?: boolean;
}

export interface FirstFrameGateOptions {
  renderer: Pick<WarmupRendererLike, 'getRenderTarget' | 'setRenderTarget' | 'compileAsync'>;
  scene: THREE.Scene;
  camera: THREE.Camera;
  target?: () => THREE.WebGLRenderTarget | null;
  timeoutMs?: number;
  now?: () => number;
}

export interface FirstFrameGate {
  readonly ready: boolean;
}

export type ShaderWarmupState = 'waiting' | 'building' | 'compiling' | 'drawing' | 'done';

export interface ShaderWarmupOptions {
  renderer: WarmupRendererLike;
  views: readonly WarmupView[];
  target?: () => THREE.WebGLRenderTarget | null;
  signature?: () => string;
  extras?: (() => WarmupExtras | null) | null;
  viewExtras?: readonly ((() => WarmupExtras | null) | null)[] | null;
  holdOff?: () => boolean;
  budgetMs?: number;
  firstBatch?: number;
  switchTimeoutMs?: number;
  now?: () => number;
}

export interface ShaderWarmup {
  readonly state: ShaderWarmupState;
  readonly left: number;
  readonly kept: number;
  readonly gating: boolean;
  update(): void;
  dispose(): void;
}

const drawable = (o: THREE.Object3D): boolean => {
  const anyObj = o as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return Boolean(anyObj.isMesh || anyObj.isPoints || anyObj.isLine || anyObj.isSprite);
};

/** Is this object shown, counting its parents? */
function shown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

function isPinnableProgram(program: unknown): program is WarmupProgramLike {
  if (!program || typeof program !== 'object') return false;
  const usedTimes = (program as { usedTimes?: unknown }).usedTimes;
  return typeof usedTimes === 'number' && Number.isFinite(usedTimes);
}

/**
 * Keep the renderer's shaders: count one extra use on each program not seen before, so it is not destroyed when the last
 * material using it is disposed. Returns how many were newly kept. (renderer.info.programs is three's own live list;
 * feature-detected so future Three.js internals changes degrade cleanly instead of crashing.)
 */
export function keepPrograms(
  renderer: Pick<WarmupRendererLike, 'info'> | null | undefined,
  kept: Set<WarmupProgramLike>,
): number {
  const programs = renderer?.info?.programs;
  if (!Array.isArray(programs)) return 0;
  let added = 0;
  for (const program of programs) {
    if (!isPinnableProgram(program) || kept.has(program)) continue;
    kept.add(program);
    program.usedTimes++;
    added++;
  }
  return added;
}

/** Give the kept shaders back: a program nothing else uses is destroyed, as three does when its last material goes. */
export function releasePrograms(
  renderer: Pick<WarmupRendererLike, 'info'> | null | undefined,
  kept: Set<WarmupProgramLike>,
): void {
  const programs = Array.isArray(renderer?.info?.programs) ? renderer.info.programs : null;
  for (const program of kept) {
    if (!isPinnableProgram(program)) continue;
    if (--program.usedTimes > 0) continue;
    if (programs) {
      const i = programs.indexOf(program);
      if (i !== -1) {
        programs[i] = programs[programs.length - 1];
        programs.pop();
      }
    }
    try { program.destroy?.(); } catch {}
  }
  kept.clear();
}

/**
 * Draw `objects` (all under view.scene) once, into one pixel of `target`, and leave everything as it was: what is hidden is
 * shown only for this draw, lights that are off stay off (the number of lights is part of every shader).
 */
export function drawOnce(
  renderer: Omit<WarmupRendererLike, 'info' | 'compileAsync'>,
  view: WarmupView,
  objects: readonly THREE.Object3D[],
  target: THREE.WebGLRenderTarget | null,
): void {
  const { scene, camera } = view;
  const undo: [Record<string, unknown>, string, unknown][] = [];
  const set = (object: object, key: string, value: unknown): void => {
    const rec = object as Record<string, unknown>;
    if (rec[key] === value) return;
    undo.push([rec, key, rec[key]]);
    rec[key] = value;
  };
  // Lights that are not lit now: they must not be lit by a parent shown for this draw.
  const dark: THREE.Object3D[] = [];
  scene.traverse((o) => { if ((o as THREE.Light).isLight && !shown(o)) dark.push(o); });
  for (const o of objects) {
    undo.push([o.layers as unknown as Record<string, unknown>, 'mask', o.layers.mask]);
    o.layers.set(WARM_LAYER);
    set(o, 'frustumCulled', false);
    for (let p: THREE.Object3D | null = o; p && p !== scene; p = p.parent) set(p, 'visible', true);
  }
  for (const light of dark) set(light, 'visible', false);
  undo.push([camera.layers as unknown as Record<string, unknown>, 'mask', camera.layers.mask]);
  camera.layers.set(WARM_LAYER);

  const before = renderer.getRenderTarget();
  let savedScissor: [number, number, number, number] | null = null;
  let screenScissorOn = false;
  try {
    renderer.setRenderTarget(target);
    if (target) {
      undo.push([target as unknown as Record<string, unknown>, 'scissorTest', target.scissorTest]);
      const { x, y, z, w } = target.scissor;
      savedScissor = [x, y, z, w];
      target.scissorTest = true;
      target.scissor.set(0, 0, 1, 1);
      renderer.setRenderTarget(target); // (again: the target's scissor is read when it is set)
      renderer.render(scene, camera);
    } else {
      renderer.setScissorTest(true);
      screenScissorOn = true;
      renderer.setScissor(0, 0, 1, 1);
      renderer.render(scene, camera);
    }
  } finally {
    if (savedScissor && target) target.scissor.set(savedScissor[0], savedScissor[1], savedScissor[2], savedScissor[3]);
    for (let i = undo.length - 1; i >= 0; i--) undo[i][0][undo[i][1]] = undo[i][2];
    try {
      if (screenScissorOn) renderer.setScissorTest(false);
    } finally {
      renderer.setRenderTarget(before);
    }
  }
}

/**
 * THE TITLE'S FIRST FRAME WAITS FOR ITS SHADERS. Measured (17 November 2026, docs/history.md): the first title frame stalled the
 * page for ~2 s, nearly all of it the browser finishing the ~50 shaders it needed there and then (uploading every texture
 * took 0.4 s; a frame after that, ~50 ms). This starts compiling everything the view can show at once (three's compileAsync:
 * where the browser has KHR_parallel_shader_compile that happens off the page's thread), and `ready` turns true when it is
 * done. Until then main.ts draws no 3D (the title's black fade covers it; the menu is up and usable). A compile that fails or
 * outlasts `timeoutMs` opens the gate anyway: the first draw then compiles what it needs, as it always did.
 *   const gate = createFirstFrameGate({ renderer, scene, camera, target, timeoutMs, now })
 *   gate.ready   (checked each frame; `now` is read then, so a timeout needs no timer)
 */
export function createFirstFrameGate({
  renderer,
  scene,
  camera,
  target = () => null,
  timeoutMs = perf.firstFrame.timeoutMs,
  now = () => performance.now(),
}: FirstFrameGateOptions): FirstFrameGate {
  let done = false;
  const started = now();
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target()); // (which target the world is drawn into is part of each shader)
  let compiling: Promise<unknown> | null;
  try {
    compiling = renderer.compileAsync(scene, camera);
  } catch {
    compiling = null;
  }
  renderer.setRenderTarget(before);
  if (!compiling) done = true;
  else Promise.resolve(compiling).catch(() => {}).then(() => { done = true; });
  return {
    get ready() {
      if (!done && now() - started > timeoutMs) done = true;
      return done;
    },
  };
}

/** Release Three.js's cached material -> program bindings on scene materials so stale preset programs drop to 0 refs. */
function releaseScenePrograms(views: readonly WarmupView[]): void {
  const seen = new Set<THREE.Material>();
  for (const { scene } of views) {
    scene.traverse((o) => {
      const matField = (o as { material?: THREE.Material | THREE.Material[] }).material;
      if (!matField) return;
      const mats = Array.isArray(matField) ? matField : [matField];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        m.dispose?.();
      }
    });
  }
}

export function createShaderWarmup({
  renderer,
  views,
  target = () => null,
  signature = () => '',
  extras = null,
  viewExtras = null,
  holdOff = () => false,
  budgetMs = perf.warmup.budgetMs,
  firstBatch = perf.warmup.firstBatch,
  switchTimeoutMs = perf.warmup.switchTimeoutMs,
  now = () => performance.now(),
}: ShaderWarmupOptions): ShaderWarmup {
  const kept = new Set<WarmupProgramLike>();
  let state: ShaderWarmupState = 'waiting';
  let builtFor: string | null = null; // the signature the current warm-up is for
  let run = 0; // (a compile that finishes after the settings changed again is ignored)
  let queue: { view: WarmupView; objects: THREE.Object3D[] }[] = []; // [{ view, objects }] still to draw
  let batch = firstBatch;
  let made: WarmupExtras | null = null; // the extras of this warm-up (world scene)
  let madeViews: WarmupExtras[] = []; // optional per-view extras (e.g., all unequipped viewmodel guns)
  let switchGatePending = false; // true while a settings-switch async compile is in flight (holds 3D redraws so the UI stays smooth)
  let switchGateStarted = 0;

  function disposeExtras(): void {
    made?.dispose();
    made = null;
    for (const entry of madeViews) entry?.dispose?.();
    madeViews = [];
  }

  function attachBuiltExtras(): void {
    for (const root of made?.roots ?? []) {
      if (!root.parent) views[0].scene.add(root);
    }
    if (viewExtras) {
      for (let i = 0; i < viewExtras.length; i++) {
        const factory = viewExtras[i];
        if (!factory || !views[i]) continue;
        const extra = factory();
        if (!extra) continue;
        madeViews.push(extra);
        for (const root of extra.roots ?? []) {
          if (!root.parent) views[i].scene.add(root);
        }
      }
    }
  }

  function buildDrawQueue(): void {
    queue = views.map((view) => {
      const objects: THREE.Object3D[] = [];
      view.scene.traverse((o) => { if (drawable(o)) objects.push(o); });
      return { view, objects };
    });
    batch = firstBatch;
    state = 'drawing';
  }

  function beginCompile(mine: number, includeExtras = true): void {
    if (includeExtras) attachBuiltExtras();
    // Every light answers the warm-up layer too, so a warm-up draw is lit by the same lights as a real one.
    for (const { scene } of views) scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(WARM_LAYER); });
    state = 'compiling';
    const before = renderer.getRenderTarget();
    let compiles: Promise<unknown>[] | null;
    try {
      renderer.setRenderTarget(target()); // (which target the world is drawn into is part of each shader)
      compiles = views.map(({ scene, camera }) => renderer.compileAsync(scene, camera));
    } catch {
      compiles = null;
    } finally {
      renderer.setRenderTarget(before);
    }
    const done = (): void => {
      if (mine !== run) return;
      switchGatePending = false;
      if (!includeExtras && (extras || viewExtras)) {
        made = extras?.() ?? null;
        if (made && typeof made.step === 'function' && !made.done) {
          state = 'building';
          return;
        }
        beginCompile(mine, true);
        return;
      }
      buildDrawQueue();
    };
    if (!compiles) {
      done();
      return;
    }
    Promise.all(compiles).catch(() => {}).then(done);
  }

  function start(sig: string): void {
    const switching = builtFor !== null;
    run += 1;
    builtFor = sig;
    disposeExtras();
    // On a graphics preset switch, release old material -> program references first so stale programs actually free,
    // and compile the live views off-thread immediately (gating synchronous redraws until compileAsync resolves)
    // before building zombie/weapon extras in the background.
    if (switching) {
      releaseScenePrograms(views);
      releasePrograms(renderer, kept);
      switchGatePending = true;
      switchGateStarted = now();
      beginCompile(run, false);
      return;
    }
    releasePrograms(renderer, kept); // (the old settings' shaders: the ones still in use stay, the rest go)
    made = extras?.() ?? null;
    if (made && typeof made.step === 'function' && !made.done) {
      state = 'building';
      return;
    }
    beginCompile(run, true);
  }

  function finish(): void {
    disposeExtras(); // (their shaders stay: kept above)
    queue = [];
    state = 'done';
  }

  return {
    get state() { return state; },
    get left() { return queue.reduce((n, q) => n + q.objects.length, 0); },
    get kept() { return kept.size; },
    /** True while a settings-switch compileAsync is in flight (callers skip synchronous 3D renders so the UI never freezes). */
    get gating() {
      if (!switchGatePending) return false;
      if (now() - switchGateStarted > switchTimeoutMs) switchGatePending = false;
      return switchGatePending;
    },

    update() {
      keepPrograms(renderer, kept);
      if (holdOff()) return;
      const sig = signature();
      if (sig !== builtFor) start(sig);
      if (state === 'building') {
        made?.step?.(budgetMs, now);
        if (made?.done) beginCompile(run, true);
        return;
      }
      if (state !== 'drawing') return;
      // A few objects per frame: as many as fit the budget (a batch that ran long is followed by a smaller one).
      const t0 = now();
      while (queue.length && now() - t0 < budgetMs) {
        const { view, objects } = queue[0];
        const some = objects.splice(0, batch).filter((o) => o.parent); // (gone since it was listed: skip)
        if (!objects.length) queue.shift();
        if (!some.length) continue;
        const started = now();
        drawOnce(renderer, view, some, target());
        const took = now() - started;
        batch = took > budgetMs ? Math.max(4, batch >> 1) : took < budgetMs / 3 ? Math.min(512, batch * 2) : batch;
      }
      keepPrograms(renderer, kept);
      if (!queue.length) finish();
    },

    dispose() {
      run += 1;
      switchGatePending = false;
      disposeExtras();
      releasePrograms(renderer, kept);
      state = 'waiting';
      builtFor = null;
    },
  };
}
