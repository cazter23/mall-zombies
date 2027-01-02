// =============================================================================
// EFFECTS
// Purely visual tracers, cartoon particle bursts and capped persistent world impacts
// (Halo CE-style colored splatter, wall dust, gun-specific marks). Nothing here affects gameplay,
// so it updates per rendered frame for smoothness.
//
// SPLATTER (feel.effects.blood.mode, the Settings > Comfort option): splat(..., { flesh: true }) is what a hit zombie
// does. 'confetti' (default): the zombie's own colors, as always. 'red': cartoon blood droplets, and each corpse leaves
// one pool of blood that spreads out under it (pool()) and fades away after a while. 'off': nothing. Dust and everything
// not "flesh" is unaffected.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../config/feel.ts';
import { mascotFoamColors } from '../config/zombies.ts';
import { makePoolTexture } from '../world/textures.ts';
import { makeSoftFootprint } from '../world/atmosphereTextures.ts';
import { rampHeightAt } from '../world/collision.ts';
import type { ColliderList } from '../world/collision.ts';
import { boxesAtXZ } from '../world/colliderGrid.ts';
import { createImpactMarks } from './impactMarks.ts';
import type { ImpactWorldHitLike } from './impactMarks.ts';

type Vec3Like = { x: number; y: number; z: number };
type FoamColorList = readonly number[] & { foam?: boolean };

interface TracerSlot {
  mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  life: number;
  length: number;
  boltLength: number;
  streak: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  dir: THREE.Vector3;
  width: number;
  seconds: number;
  flicker: number;
}

interface FlashSlot {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  life: number;
  seconds: number;
  size: number;
  opacity: number;
}

interface SmokeSlot {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  seconds: number;
  size: number;
  opacity: number;
}

interface PoolStore {
  x: number[];
  y: number[];
  z: number[];
  rot: number[];
  size: number[];
  variant: number[];
  age: number[];
  life: number[];
}

export interface EffectsOptions {
  surfaces?: readonly unknown[];
  colliders?: ColliderList;
}

export interface TracerOptions {
  width?: number;
  seconds?: number;
  flicker?: number;
}

export interface FlashOptions {
  size?: number;
  seconds?: number;
  opacity?: number;
}

export interface SmokeOptions {
  size?: number;
  seconds?: number;
  opacity?: number;
  speed?: number;
}

export interface SplatOptions {
  flesh?: boolean;
  speedScale?: number;
  direction?: { x: number; y?: number; z: number } | null;
}

export interface ConfettiOptions {
  colors: readonly number[];
  count: number;
  speed: number;
  size: number;
}

export interface EffectsCounts {
  particles: number;
  pools: number;
  marks: number;
}

export interface Effects {
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, opts?: { lazyGrids?: boolean }): void;
  stepPrepare(budgetMs?: number): boolean;
  impact(gunId: string, origin: THREE.Vector3, worldHit: ImpactWorldHitLike | null | undefined): boolean;
  refreshSurfaces(): void;
  tracer(from: THREE.Vector3, to: THREE.Vector3, hexColor: number, options?: TracerOptions): void;
  flash(point: THREE.Vector3, hexColor: number, options?: FlashOptions): void;
  smoke(point: THREE.Vector3, dir: Vec3Like | null | undefined, hexColor?: number, opts?: SmokeOptions): void;
  splat(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    colors: FoamColorList | undefined,
    count?: number,
    options?: SplatOptions,
  ): void;
  confetti(point: THREE.Vector3, normal: THREE.Vector3, options: ConfettiOptions): void;
  pool(x: number, z: number, y?: number): void;
  readonly counts: EffectsCounts;
  puff(point: THREE.Vector3, normal: THREE.Vector3): void;
  clear(): void;
  update(dt: number): void;
}

const UP = new THREE.Vector3(0, 1, 0);

const FLASH_VERT = /* glsl */ `
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalDir = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FLASH_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;
  void main() {
    float facing = max(0.0, abs(dot(normalize(vNormalDir), normalize(vViewDir))));
    float falloff = pow(facing, 1.65);
    gl_FragColor = vec4(color, opacity * falloff);
  }
`;

export function createEffects(scene: THREE.Scene, { surfaces = [], colliders = [] }: EffectsOptions = {}): Effects {
  const fx = feel.effects;

  function floorAt(x: number, y: number, z: number): number {
    if (!colliders.length && !(colliders.ramps?.length)) return 0;
    let best = -Infinity;
    const ceiling = y + 0.2;
    const list = boxesAtXZ(colliders, x, z);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.max.y <= ceiling && b.max.y > best && b.min.x <= x && b.max.x >= x && b.min.z <= z && b.max.z >= z) {
        best = b.max.y;
      }
    }
    for (const ramp of colliders.ramps ?? []) {
      const h = rampHeightAt(ramp, x, z);
      if (h !== null && h <= ceiling && h > best) best = h;
    }
    return Number.isFinite(best) ? best : 0;
  }

  // --- Tracers: thin stretched cylinders that streak and fade out quickly --------

  const tracerGeometry = new THREE.CylinderGeometry(0.42, 1, 1, 6, 1, true);
  const tracers: TracerSlot[] = [];
  for (let i = 0; i < fx.tracerPool; i++) {
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(tracerGeometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    tracers.push({
      mesh, life: 0, length: 1, boltLength: 1, streak: false,
      from: new THREE.Vector3(), to: new THREE.Vector3(), dir: new THREE.Vector3(),
      width: fx.tracerWidth, seconds: fx.tracerSeconds, flicker: 0,
    });
  }
  let nextTracer = 0;

  // --- Flashes: a few soft Fresnel additive balls of light (Build-A-Blaster proc), no real light needed ---
  const flashGeometry = new THREE.SphereGeometry(1, 16, 12);
  const flashes: FlashSlot[] = [];
  for (let i = 0; i < 8; i++) {
    const material = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(0xffffff) }, opacity: { value: 1 } },
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(flashGeometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    flashes.push({ mesh, life: 0, seconds: 1, size: 1, opacity: 1 });
  }
  let nextFlash = 0;
  const tracerDir = new THREE.Vector3();

  // --- Soft smoke / dust wisps: a small sprite pool (separate from InstancedMesh particles) ---
  let smokeTex: THREE.Texture | null = null;
  const smokePool: SmokeSlot[] = [];
  for (let i = 0; i < 20; i++) {
    const mat = new THREE.SpriteMaterial({ color: 0xdcd7d0, transparent: true, opacity: 0, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    scene.add(sprite);
    smokePool.push({ sprite, vel: new THREE.Vector3(), life: 0, seconds: 0.3, size: 0.25, opacity: 0.2 });
  }
  function ensureSmokeTexture(): THREE.Texture | null {
    if (smokeTex || typeof document === 'undefined') return smokeTex;
    smokeTex = makeSoftFootprint();
    for (const s of smokePool) {
      s.sprite.material.map = smokeTex;
      s.sprite.material.needsUpdate = true;
    }
    return smokeTex;
  }
  let nextSmoke = 0;
  function spawnSmoke(
    point: THREE.Vector3,
    dir: Vec3Like | null | undefined,
    hexColor = fx.puffColor,
    { size: sz = 0.28, seconds = 0.32, opacity = 0.22, speed = 0.7 }: SmokeOptions = {},
  ): void {
    if (!ensureSmokeTexture()) return;
    const s = smokePool[nextSmoke];
    nextSmoke = (nextSmoke + 1) % smokePool.length;
    s.sprite.position.copy(point);
    s.vel.set(
      (dir?.x ?? 0) * speed + (Math.random() - 0.5) * 0.25,
      (dir?.y ?? 0) * speed + 0.35 + Math.random() * 0.2,
      (dir?.z ?? 0) * speed + (Math.random() - 0.5) * 0.25,
    );
    s.sprite.material.color.setHex(hexColor);
    s.sprite.material.opacity = opacity;
    s.sprite.scale.setScalar(sz);
    s.sprite.visible = true;
    s.life = s.seconds = seconds;
    s.size = sz;
    s.opacity = opacity;
  }

  // --- Particles: lit cubes and faceted droplets (dims in dark rooms / power cuts) ---

  const max = fx.maxParticles;
  const particles = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial(),
    max,
  );
  particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particles.frustumCulled = false;
  particles.count = 0;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) particles.setColorAt(i, white); // creates the color buffer
  const drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.5), particles.material, max);
  drops.name = 'bloodDrops';
  drops.count = 0;
  drops.frustumCulled = false;
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.setColorAt(0, white);
  scene.add(particles, drops);
  const forward = new THREE.Vector3(0, 0, 1);
  const travel = new THREE.Vector3();

  // Per-particle state in flat arrays; live particles are packed at the front.
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const rot = new Float32Array(max * 3);
  const spin = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const size = new Float32Array(max);
  const floor = new Float32Array(max);
  const paper = new Uint8Array(max);
  // 0 = unrelated dust; 1 = confetti flesh; 2 = red flesh. A changed comfort
  // setting can remove existing flesh effects without touching wall/spawn puffs.
  const fleshMode = new Uint8Array(max);
  let alive = 0;

  const color = new THREE.Color();
  const dummy = new THREE.Object3D();
  const randomDir = new THREE.Vector3();

  // --- Pools: a flat pool of blood under each corpse (red mode), a ring buffer so the oldest are replaced -------------
  // Each is a transparent plane drawn with a procedural pool texture (world/textures.ts makePoolTexture), in a few
  // different shapes (one InstancedMesh per shape). Drawn the first time one is needed.

  const blood = fx.blood;

  const poolMeshes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  for (let v = 0; v < blood.poolVariants; v++) {
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        // Drawn over the floor with a depth offset so a pool never z-fights with it.
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      blood.maxPools,
    );
    // RGBA per instance lets old stains fade independently in one draw per variant.
    mesh.material.vertexColors = true;
    mesh.geometry.setAttribute('color', new THREE.InstancedBufferAttribute(
      new Float32Array(blood.maxPools * 4), 4,
    ).setUsage(THREE.DynamicDrawUsage));
    mesh.name = `pools_${v}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    poolMeshes.push(mesh);
  }
  let texturesReady = false;
  function ensurePoolTextures(): void {
    if (texturesReady) return;
    texturesReady = true;
    poolMeshes.forEach((mesh, v) => {
      mesh.material.map = makePoolTexture({ seed: 11 + v * 17 });
      mesh.material.needsUpdate = true;
    });
  }
  const pool: PoolStore = { x: [], y: [], z: [], rot: [], size: [], variant: [], age: [], life: [] };
  const poolKeys: (keyof PoolStore)[] = ['x', 'y', 'z', 'rot', 'size', 'variant', 'age', 'life'];
  let poolCount = 0;
  let nextPool = 0;

  function addPool(x: number, z: number, poolSize: number, y = 0): void {
    ensurePoolTextures();
    const i = poolCount < blood.maxPools ? poolCount++ : nextPool;
    nextPool = (nextPool + 1) % blood.maxPools;
    pool.x[i] = x;
    pool.y[i] = floorAt(x, y, z) + 0.004;
    pool.z[i] = z;
    pool.rot[i] = Math.random() * Math.PI * 2;
    pool.size[i] = poolSize;
    pool.variant[i] = Math.floor(Math.random() * blood.poolVariants);
    pool.age[i] = 0;
    pool.life[i] = blood.poolSeconds;
  }

  function spawnParticle(
    point: THREE.Vector3,
    velocity: THREE.Vector3,
    hexColor: number,
    particleSize: number,
    flesh = 0,
    isPaper = false,
  ): void {
    if (alive >= max) return; // pool full: skip (it's just decoration)
    const i = alive++;
    pos[i * 3] = point.x;
    pos[i * 3 + 1] = point.y;
    pos[i * 3 + 2] = point.z;
    vel[i * 3] = velocity.x;
    vel[i * 3 + 1] = velocity.y;
    vel[i * 3 + 2] = velocity.z;
    rot[i * 3] = Math.random() * Math.PI;
    rot[i * 3 + 1] = Math.random() * Math.PI;
    rot[i * 3 + 2] = Math.random() * Math.PI;
    spin[i * 3] = (Math.random() - 0.5) * 16;
    spin[i * 3 + 1] = (Math.random() - 0.5) * 16;
    spin[i * 3 + 2] = (Math.random() - 0.5) * 16;
    color.setHex(hexColor);
    col[i * 3] = color.r;
    col[i * 3 + 1] = color.g;
    col[i * 3 + 2] = color.b;
    maxLife[i] = fx.particleLife * (0.6 + Math.random() * 0.4) * (isPaper ? 2.1 : 1);
    paper[i] = isPaper ? 1 : 0;
    life[i] = maxLife[i];
    size[i] = particleSize * (0.6 + Math.random() * 0.8);
    floor[i] = floorAt(point.x, point.y, point.z);
    fleshMode[i] = flesh;
  }

  // A burst flying mostly away from the surface (along `normal`), in random colors from `colors`.
  function burst(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    colors: readonly number[] | undefined,
    count: number | undefined,
    speed: number,
    particleSize: number,
    flesh = 0,
    biasDir: { x: number; y?: number; z: number } | null = null,
    isPaper = false,
  ): void {
    if (!colors?.length || !count) return;
    const velocity = new THREE.Vector3();
    for (let n = 0; n < count; n++) {
      randomDir.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      velocity
        .copy(normal)
        .multiplyScalar(speed * 0.6)
        .addScaledVector(randomDir, speed * (0.4 + Math.random() * 0.6));
      if (biasDir) {
        const through = (n & 1) === 0 ? 0.5 : -0.15;
        velocity.x += biasDir.x * speed * through;
        velocity.y += (biasDir.y ?? 0) * speed * through * 0.5;
        velocity.z += biasDir.z * speed * through;
      }
      velocity.y += speed * 0.35; // a little pop upward reads as more cartoony
      spawnParticle(point, velocity, colors[n % colors.length], particleSize, flesh, isPaper);
    }
  }

  const marks = createImpactMarks(scene, surfaces.filter((s): s is THREE.Object3D => s instanceof THREE.Object3D));
  return {
    prepare(renderer, camera, opts) { marks.prepare(renderer, camera, opts); },
    stepPrepare(budgetMs) { return marks.stepPrepare(budgetMs); },
    // Persistent, gun-specific world aftermath. Pure decoration: no colliders or damage.
    impact(gunId, origin, worldHit) { return marks.add(gunId, origin, worldHit); },
    // The map's meshes changed (a barrier opened, static batching ran): impact marks list their surfaces again (fx/impactMarks.ts).
    refreshSurfaces() { marks.refresh(); },
    // Staple streak from `from` (gun muzzle) to `to` (where the shot landed).
    // `options` (all optional): width (metres), seconds (how long it stays) and flicker (flashes per second), for a fatter, longer arc than a bullet's streak.
    tracer(from, to, hexColor, { width = fx.tracerWidth, seconds = fx.tracerSeconds, flicker = 0 } = {}) {
      const t = tracers[nextTracer];
      nextTracer = (nextTracer + 1) % tracers.length;
      tracerDir.subVectors(to, from);
      const length = tracerDir.length();
      if (length < 0.01) return;
      t.length = length;
      t.from.copy(from);
      t.to.copy(to);
      t.dir.copy(tracerDir).normalize();
      t.streak = !flicker && length > 2.5;
      t.boltLength = t.streak ? Math.min(length, Math.max(2.2, length * 0.42)) : length;
      t.mesh.position.copy(from).addScaledVector(t.dir, t.streak ? t.boltLength * 0.5 : length * 0.5);
      t.mesh.quaternion.setFromUnitVectors(UP, t.dir);
      t.width = width;
      t.seconds = seconds;
      t.flicker = flicker;
      t.mesh.scale.set(width, t.boltLength, width);
      t.mesh.material.color.setHex(hexColor);
      t.mesh.material.opacity = 1;
      t.mesh.visible = true;
      t.life = seconds;
    },

    // A soft radial ball of light that swells and fades: where a Build-A-Blaster effect goes off.
    flash(point, hexColor, { size: flashSize = 1.2, seconds = .2, opacity = .8 } = {}) {
      const f = flashes[nextFlash];
      nextFlash = (nextFlash + 1) % flashes.length;
      f.mesh.position.copy(point);
      f.mesh.material.uniforms.color.value.setHex(hexColor);
      f.mesh.material.uniforms.opacity.value = opacity;
      f.mesh.visible = true;
      f.life = f.seconds = seconds;
      f.size = flashSize;
      f.opacity = opacity;
    },

    // A soft radial smoke or dust wisp (muzzle smoke, wall impact haze).
    smoke(point, dir, hexColor = fx.puffColor, opts) {
      spawnSmoke(point, dir, hexColor, opts);
    },

    // Colored splatter when a shot hits something squishy. `flesh: true` = a zombie's body: it follows the Splatter
    // setting (see the header). Without it (dust, spawn puffs) the colors are used as given.
    splat(point, normal, colors, count, { flesh = false, speedScale = 1, direction = null } = {}) {
      const speed = fx.splatSpeed * speedScale;
      // Gun and melee impacts carry the shootable's palette. Foam keeps its
      // material colors even when the player's Splatter setting is Red (a Mascot's costume, or any palette
      // flagged `foam`: Sunny's stuffing, game/features/clawSunny.js).
      if (!flesh || colors === mascotFoamColors || colors?.foam) {
        burst(point, normal, colors, count, speed, fx.particleSize, 0, direction);
        return;
      }
      if (blood.mode === 'off') return;
      if (blood.mode === 'red') {
        burst(point, normal, blood.colors, Math.round((count ?? 0) * blood.countScale), speed, fx.particleSize, 2, direction);
        return;
      }
      burst(point, normal, colors, count, speed, fx.particleSize, 1, direction);
    },

    confetti(point, normal, { colors, count, speed, size: confettiSize }) {
      burst(point, normal, colors, count, speed, confettiSize, 0, null, true);
    },

    // A corpse's pool of blood on the floor at (x, z), sampling the floor under `y`: spreads out, then fades (red mode only).
    pool(x, z, y = 0) {
      if (blood.mode !== 'red') return;
      addPool(x, z, blood.poolRadius * 2 * (0.85 + Math.random() * 0.3), y);
    },

    // What is alive right now (for tests and debugging).
    get counts() {
      return { particles: alive, pools: poolCount, marks: marks.count };
    },

    // Little dust puff when a shot hits a wall or prop.
    puff(point, normal) {
      burst(point, normal, [fx.puffColor], fx.puffCount, fx.puffSpeed, fx.particleSize * 0.7);
      spawnSmoke(point, normal, fx.puffColor, { size: 0.36, seconds: 0.38, opacity: 0.24, speed: 0.6 });
    },

    // Remove every tracer, particle, pool and persistent impact (new run).
    clear() {
      marks.clear();
      for (const t of tracers) {
        t.life = 0;
        t.mesh.visible = false;
      }
      for (const f of flashes) {
        f.life = 0;
        f.mesh.visible = false;
      }
      for (const s of smokePool) {
        s.life = 0;
        s.sprite.visible = false;
      }
      alive = 0;
      particles.count = drops.count = 0;
      poolCount = 0;
      nextPool = 0;
      for (const mesh of poolMeshes) mesh.count = 0;
    },

    // Call every rendered frame with the real frame time (0 while paused).
    update(dt) {
      marks.update();
      // Runs even with dt=0: switching the option in a paused menu takes effect immediately.
      if (blood.mode !== 'red') {
        poolCount = 0;
        nextPool = 0;
      }
      const currentFlesh = blood.mode === 'red' ? 2 : blood.mode === 'confetti' ? 1 : 0;
      for (const t of tracers) {
        if (t.life <= 0) continue;
        t.life -= dt;
        const ratio = Math.max(0, t.life / t.seconds);
        const progress = 1 - ratio;
        // (A flickering arc blinks off and on as it fades.)
        const blink = t.flicker && Math.floor((t.seconds - t.life) * t.flicker * 2) % 2 ? .45 : 1;
        t.mesh.material.opacity = ratio * blink;
        const w = t.width * (0.35 + 0.65 * ratio);
        const len = t.streak ? t.boltLength : t.length;
        if (t.streak) {
          const travelDist = Math.max(0, t.length - t.boltLength);
          t.mesh.position.copy(t.from).addScaledVector(t.dir, t.boltLength * 0.5 + travelDist * progress);
        }
        t.mesh.scale.set(w, len, w);
        if (t.life <= 0) t.mesh.visible = false;
      }
      for (const f of flashes) {
        if (f.life <= 0) continue;
        f.life -= dt;
        const ratio = Math.max(0, f.life / f.seconds);
        f.mesh.material.uniforms.opacity.value = f.opacity * ratio;
        f.mesh.scale.setScalar(f.size * (0.35 + 0.65 * (1 - ratio)));
        if (f.life <= 0) f.mesh.visible = false;
      }
      for (const s of smokePool) {
        if (s.life <= 0) continue;
        s.life -= dt;
        const ratio = Math.max(0, s.life / s.seconds);
        const grow = 1 + (1 - ratio) * 1.4;
        s.sprite.position.addScaledVector(s.vel, dt);
        s.sprite.scale.setScalar(s.size * grow);
        s.sprite.material.opacity = s.opacity * ratio;
        if (s.life <= 0) s.sprite.visible = false;
      }

      let i = 0, cubes = 0, droplets = 0;
      while (i < alive) {
        life[i] -= dt;
        if (life[i] <= 0 || (fleshMode[i] && fleshMode[i] !== currentFlesh)) {
          // Swap the last live particle into this slot and shrink the live count.
          const last = --alive;
          for (const arr of [pos, vel, rot, spin, col]) {
            arr[i * 3] = arr[last * 3];
            arr[i * 3 + 1] = arr[last * 3 + 1];
            arr[i * 3 + 2] = arr[last * 3 + 2];
          }
          life[i] = life[last];
          maxLife[i] = maxLife[last];
          size[i] = size[last];
          floor[i] = floor[last];
          paper[i] = paper[last];
          fleshMode[i] = fleshMode[last];
          continue; // re-check slot i (it now holds a different particle)
        }

        const isConfetti = !!paper[i] || (fleshMode[i] === 1 && (i & 1) === 0);
        const gravScale = isConfetti ? 0.62 : fleshMode[i] === 2 ? 1.35 : 1;
        vel[i * 3 + 1] -= fx.particleGravity * gravScale * dt;
        if (isConfetti && pos[i * 3 + 1] > floor[i] + 0.02) {
          vel[i * 3] += Math.sin(life[i] * 22 + i) * 1.8 * dt;
          vel[i * 3 + 2] += Math.cos(life[i] * 19 + i) * 1.8 * dt;
        }
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        rot[i * 3] += spin[i * 3] * dt;
        rot[i * 3 + 1] += spin[i * 3 + 1] * dt;
        rot[i * 3 + 2] += spin[i * 3 + 2] * dt;

        const s = size[i] * (life[i] / maxLife[i]); // shrink away as it dies
        const floorY = floor[i] + s * 0.45;
        if (pos[i * 3 + 1] < floorY) {
          pos[i * 3 + 1] = floorY;
          if (fleshMode[i] === 2) {
            life[i] = 0;
            continue;
          }
          if (vel[i * 3 + 1] < -0.45) {
            vel[i * 3 + 1] = -vel[i * 3 + 1] * 0.36;
            vel[i * 3] *= 0.62;
            vel[i * 3 + 2] *= 0.62;
            spin[i * 3] *= 0.55;
            spin[i * 3 + 1] *= 0.55;
            spin[i * 3 + 2] *= 0.55;
          } else if (vel[i * 3 + 1] < 0) {
            vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0;
            spin[i * 3] = spin[i * 3 + 1] = spin[i * 3 + 2] = 0;
          }
        }

        dummy.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        color.setRGB(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
        if (fleshMode[i] === 2) {
          travel.fromArray(vel, i * 3);
          const stretch = Math.min(3.6, 1 + travel.length() * .45);
          dummy.quaternion.setFromUnitVectors(forward, travel.normalize());
          dummy.scale.set(s * .78, s * .78, s * stretch);
          dummy.updateMatrix();
          drops.setMatrixAt(droplets, dummy.matrix);
          drops.setColorAt(droplets++, color);
        } else {
          dummy.rotation.set(rot[i * 3], rot[i * 3 + 1], rot[i * 3 + 2]);
          if (paper[i]) dummy.scale.set(s * (i % 3 === 0 ? 2.1 : 1.25), s * .13, s * .9);
          else if (isConfetti) dummy.scale.set(s * 1.38, s * 0.36, s * 1.05);
          else dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          particles.setMatrixAt(cubes, dummy.matrix);
          particles.setColorAt(cubes++, color);
        }
        i++;
      }

      particles.count = cubes;
      drops.count = droplets;
      for (const mesh of [particles, drops]) {
        if (!mesh.count) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }

      // Pools: spread out under the body (fast at first, then slowing), darken and fade in place, free their slot when done.
      const used = new Array<number>(poolMeshes.length).fill(0);
      let k = 0;
      while (k < poolCount) {
        pool.age[k] += dt;
        if (pool.age[k] >= pool.life[k]) {
          const last = --poolCount;
          for (const key of poolKeys) pool[key][k] = pool[key][last];
          if (nextPool >= poolCount) nextPool = 0;
          continue;
        }
        const t = Math.min(1, pool.age[k] / blood.poolGrowSeconds);
        const grow = 1 - (1 - t) ** 3; // ease out
        const fade = Math.min(1, (pool.life[k] - pool.age[k]) / blood.fadeSeconds);
        const plane = (pool.size[k] / blood.poolShare) * grow;
        const v = pool.variant[k];
        dummy.position.set(pool.x[k], pool.y[k], pool.z[k]);
        dummy.rotation.set(0, pool.rot[k], 0);
        dummy.scale.set(plane, 1, plane);
        dummy.updateMatrix();
        const shade = 1 - .46 * Math.min(1, pool.age[k] / 18);
        (poolMeshes[v].geometry.attributes.color as THREE.InstancedBufferAttribute).setXYZW(used[v], shade, shade, shade, fade);
        poolMeshes[v].setMatrixAt(used[v]++, dummy.matrix);
        k++;
      }
      poolMeshes.forEach((mesh, v) => {
        mesh.count = used[v];
        if (mesh.count) mesh.geometry.attributes.color.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
  };
}
