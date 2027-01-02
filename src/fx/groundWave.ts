// =============================================================================
// GROUND WAVE: reusable jumpable expanding floor-ring hazard for boss attacks
// (e.g., Mopwater Murray's Phase 2 Suds Wave, Anchor Tenant broadcast pulses).
// Supports both unclipped unit rings (Anchor Tenant default) and wall/floor-
// clipped constant-world-width crests (`clipped: true`, `colliders`) where
// rendered geometry and hit detection share the exact same sector table.
// =============================================================================

import * as THREE from 'three';
import { overlapsSolid, supportedFloorHeightAt } from '../world/collision.ts';
import type { ColliderList } from '../world/collision.ts';

const SEGMENTS = 36;
const UP = new THREE.Vector3(0, 1, 0);
const TWO_PI = Math.PI * 2;
const samplePos = new THREE.Vector3();

export interface ClippedWaveSectorsOptions {
  x: number;
  y: number;
  z: number;
  maxRadius: number;
  sectors?: number;
  colliders?: ColliderList | null;
  floorTolerance?: number;
}

export interface JumpableRingHitParams {
  originX: number;
  originY: number;
  originZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  innerRadius: number;
  outerRadius: number;
  jumpClearanceY: number;
  floorTolerance?: number;
  sectorRadii?: Float32Array | readonly number[] | null;
  sectorCapMargin?: number;
  sectorOuterOffset?: number;
}

export interface JumpableRingHit {
  dx: number;
  dz: number;
  dist: number;
}

export interface GroundWaveSpawnOptions {
  x: number;
  y: number;
  z: number;
  startRadius?: number;
  maxRadius?: number;
  speed?: number;
  ringWidth?: number;
  crestHeight?: number;
  jumpClearanceY?: number;
  damage?: number;
  color?: number;
  rimColor?: number;
  surfaceOffset?: number;
  source?: unknown;
  onHit?: ((wave?: GroundWave) => void) | null;
  soundName?: string | null;
  clipped?: boolean;
  sectors?: number;
  floorTolerance?: number;
  waveColliders?: ColliderList | null;
  wallTexture?: THREE.Texture | null;
}

export interface GroundWave {
  x: number;
  y: number;
  z: number;
  radius: number;
  startRadius: number;
  maxRadius: number;
  effectiveMax: number;
  speed: number;
  ringWidth: number;
  crestHeight: number;
  jumpClearanceY: number;
  damage: number;
  source: unknown;
  onHit: ((wave?: GroundWave) => void) | null;
  hitPlayer: boolean;
  clipped: boolean;
  sectorRadii: Float32Array | null;
  bodyGeo: THREE.BufferGeometry | null;
  crestRingGeo: THREE.BufferGeometry | null;
  wallGeo: THREE.BufferGeometry | null;
  wallMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | null;
  wallTexture: THREE.Texture | null;
  ownedGeos: THREE.BufferGeometry[] | null;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  crestMat: THREE.MeshBasicMaterial;
}

export interface GroundWavesOptions {
  scene: THREE.Scene;
  player: { position: THREE.Vector3; reviveGrace?: number | boolean };
  health?: { dead?: boolean; takeDamage(amount: number): void } | null;
  events?: { emit?(name: 'playerHit', payload: { damage: number; zombie: unknown }): void } | null;
  sound?: { play?: (name: string, options?: Record<string, unknown>) => unknown } | null;
  soundStage?: {
    play(
      name: string,
      options?: { position: { x: number; y: number; z: number }; def: { profile: string; maxDistance: number } },
    ): void;
  } | null;
  effects?: {
    splat?(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[], count: number): void;
  } | null;
  colliders?: ColliderList | null;
}

export interface GroundWaves {
  readonly list: GroundWave[];
  spawn(options: GroundWaveSpawnOptions): GroundWave;
  update(dt: number): void;
  dispose(): void;
}

function marchRayRadius(
  x: number,
  y: number,
  z: number,
  cosA: number,
  sinA: number,
  maxRadius: number,
  colliders: ColliderList,
  floorTolerance: number,
): number {
  const step = 0.25;
  let safe = 0;
  for (let r = step; r <= maxRadius + 1e-4; r += step) {
    const cr = Math.min(r, maxRadius);
    const px = x + cosA * cr;
    const pz = z + sinA * cr;
    samplePos.set(px, y, pz);
    if (overlapsSolid(samplePos, 0.16, 0.55, colliders, 0.14, 0.01)) break;
    if (supportedFloorHeightAt(px, y, pz, colliders, floorTolerance) === null) break;
    safe = cr;
  }
  return safe;
}

export function computeClippedWaveSectors({
  x, y, z, maxRadius, sectors = 48, colliders = null, floorTolerance = 0.28,
}: ClippedWaveSectorsOptions): Float32Array {
  const radii = new Float32Array(sectors);
  if (!colliders) {
    radii.fill(maxRadius);
    return radii;
  }
  const dTheta = TWO_PI / sectors;
  for (let i = 0; i < sectors; i++) {
    const mid = (i + 0.5) * dTheta;
    // Conservative 3-ray sub-sampling per sector so narrow pillars/doorframes clip cleanly.
    const r0 = marchRayRadius(x, y, z, Math.cos(mid), Math.sin(mid), maxRadius, colliders, floorTolerance);
    const rL = marchRayRadius(x, y, z, Math.cos(mid - dTheta * 0.35), Math.sin(mid - dTheta * 0.35), maxRadius, colliders, floorTolerance);
    const rR = marchRayRadius(x, y, z, Math.cos(mid + dTheta * 0.35), Math.sin(mid + dTheta * 0.35), maxRadius, colliders, floorTolerance);
    radii[i] = Math.min(r0, rL, rR);
  }
  return radii;
}

/**
 * Pure hit check for a jumpable expanding floor-ring hazard.
 * Evaluates a swept radial band `[innerRadius, outerRadius]` so frame hitches
 * never let a fast ring tunnel past a grounded player, while jumping above
 * `jumpClearanceY` clears it cleanly.
 *
 * Returns `{ dx, dz, dist }` on hit, or `null` on miss (zero allocations on miss).
 */
export function testJumpableRingHit({
  originX, originY, originZ,
  targetX, targetY, targetZ,
  innerRadius, outerRadius,
  jumpClearanceY,
  floorTolerance = 0.35,
  sectorRadii = null,
  sectorCapMargin = 0.05,
  sectorOuterOffset = 0.08,
}: JumpableRingHitParams): JumpableRingHit | null {
  const dy = targetY - originY;
  if (dy < -floorTolerance || dy >= jumpClearanceY) return null;

  const dx = targetX - originX;
  const dz = targetZ - originZ;
  const dist = Math.hypot(dx, dz);

  let effectiveOuter = outerRadius;
  if (sectorRadii && sectorRadii.length > 0) {
    let angle = Math.atan2(dz, dx);
    if (angle < 0) angle += TWO_PI;
    const si = Math.min(sectorRadii.length - 1, Math.floor((angle / TWO_PI) * sectorRadii.length));
    const cap = sectorRadii[si];
    if (dist > cap + sectorCapMargin) return null;
    effectiveOuter = Math.min(cap, outerRadius) + sectorOuterOffset;
  }

  const effectiveInner = Math.max(0, innerRadius);
  if (effectiveOuter <= effectiveInner || dist < effectiveInner || dist > effectiveOuter) {
    return null;
  }
  return { dx, dz, dist };
}

function createClippedRingGeometry(sectors: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(sectors * 6 * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geo;
}

function createClippedWallGeometry(sectors: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  // Two sloped quads per sector (front face rising to crest, back face descending): 4 triangles = 12 vertices.
  const positions = new Float32Array(sectors * 12 * 3);
  const uvs = new Float32Array(sectors * 12 * 2);
  const tileRepeat = 8;
  let uPtr = 0;
  for (let i = 0; i < sectors; i++) {
    const u0 = (i / sectors) * tileRepeat;
    const u1 = ((i + 1) / sectors) * tileRepeat;
    // Front face (outer floor v=0 -> crest v=1)
    uvs[uPtr++] = u0; uvs[uPtr++] = 0;
    uvs[uPtr++] = u0; uvs[uPtr++] = 1;
    uvs[uPtr++] = u1; uvs[uPtr++] = 1;
    uvs[uPtr++] = u0; uvs[uPtr++] = 0;
    uvs[uPtr++] = u1; uvs[uPtr++] = 1;
    uvs[uPtr++] = u1; uvs[uPtr++] = 0;
    // Back face (crest v=1 -> inner floor v=0)
    uvs[uPtr++] = u0; uvs[uPtr++] = 1;
    uvs[uPtr++] = u0; uvs[uPtr++] = 0;
    uvs[uPtr++] = u1; uvs[uPtr++] = 0;
    uvs[uPtr++] = u0; uvs[uPtr++] = 1;
    uvs[uPtr++] = u1; uvs[uPtr++] = 0;
    uvs[uPtr++] = u1; uvs[uPtr++] = 1;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function updateClippedRingGeometry(
  geo: THREE.BufferGeometry,
  sectorRadii: Float32Array,
  radius: number,
  width: number,
  yOffset = 0,
): void {
  const attr = geo.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const sectors = sectorRadii.length;
  const dTheta = TWO_PI / sectors;
  let ptr = 0;
  for (let i = 0; i < sectors; i++) {
    const cap = sectorRadii[i];
    const outer = Math.min(radius, cap);
    const inner = Math.max(0, Math.min(cap, radius - width));
    if (outer <= inner + 1e-4) {
      for (let k = 0; k < 18; k++) arr[ptr++] = 0;
      continue;
    }
    const a0 = i * dTheta;
    const a1 = (i + 1) * dTheta;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const ix0 = c0 * inner, iz0 = s0 * inner;
    const ox0 = c0 * outer, oz0 = s0 * outer;
    const ix1 = c1 * inner, iz1 = s1 * inner;
    const ox1 = c1 * outer, oz1 = s1 * outer;
    // Triangle 1: (in0, out0, out1)
    arr[ptr++] = ix0; arr[ptr++] = yOffset; arr[ptr++] = iz0;
    arr[ptr++] = ox0; arr[ptr++] = yOffset; arr[ptr++] = oz0;
    arr[ptr++] = ox1; arr[ptr++] = yOffset; arr[ptr++] = oz1;
    // Triangle 2: (in0, out1, in1)
    arr[ptr++] = ix0; arr[ptr++] = yOffset; arr[ptr++] = iz0;
    arr[ptr++] = ox1; arr[ptr++] = yOffset; arr[ptr++] = oz1;
    arr[ptr++] = ix1; arr[ptr++] = yOffset; arr[ptr++] = iz1;
  }
  attr.needsUpdate = true;
}

function updateClippedWallGeometry(
  geo: THREE.BufferGeometry,
  sectorRadii: Float32Array,
  radius: number,
  width: number,
  crestHeight: number,
): void {
  const attr = geo.attributes.position as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const sectors = sectorRadii.length;
  const dTheta = TWO_PI / sectors;
  let ptr = 0;
  for (let i = 0; i < sectors; i++) {
    const cap = sectorRadii[i];
    const outer = Math.min(radius, cap);
    const inner = Math.max(0, Math.min(cap, radius - width));
    if (outer <= inner + 1e-4 || crestHeight <= 0) {
      for (let k = 0; k < 36; k++) arr[ptr++] = 0;
      continue;
    }
    const span = outer - inner;
    const mid = outer - span * 0.35;
    const h = crestHeight * Math.min(1, span / Math.max(0.1, width * 0.6));
    const a0 = i * dTheta;
    const a1 = (i + 1) * dTheta;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const ox0 = c0 * outer, oz0 = s0 * outer;
    const ox1 = c1 * outer, oz1 = s1 * outer;
    const mx0 = c0 * mid, mz0 = s0 * mid;
    const mx1 = c1 * mid, mz1 = s1 * mid;
    const ix0 = c0 * inner, iz0 = s0 * inner;
    const ix1 = c1 * inner, iz1 = s1 * inner;
    // Front face (outer floor -> crest peak)
    arr[ptr++] = ox0; arr[ptr++] = 0; arr[ptr++] = oz0;
    arr[ptr++] = mx0; arr[ptr++] = h; arr[ptr++] = mz0;
    arr[ptr++] = mx1; arr[ptr++] = h; arr[ptr++] = mz1;
    arr[ptr++] = ox0; arr[ptr++] = 0; arr[ptr++] = oz0;
    arr[ptr++] = mx1; arr[ptr++] = h; arr[ptr++] = mz1;
    arr[ptr++] = ox1; arr[ptr++] = 0; arr[ptr++] = oz1;
    // Back face (crest peak -> inner floor)
    arr[ptr++] = mx0; arr[ptr++] = h; arr[ptr++] = mz0;
    arr[ptr++] = ix0; arr[ptr++] = 0; arr[ptr++] = iz0;
    arr[ptr++] = ix1; arr[ptr++] = 0; arr[ptr++] = iz1;
    arr[ptr++] = mx0; arr[ptr++] = h; arr[ptr++] = mz0;
    arr[ptr++] = ix1; arr[ptr++] = 0; arr[ptr++] = iz1;
    arr[ptr++] = mx1; arr[ptr++] = h; arr[ptr++] = mz1;
  }
  attr.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Create a lightweight ground-wave manager owned by a boss behavior.
 * Respects `player.reviveGrace` and jump height (`jumpClearanceY`).
 */
export function createGroundWaves({
  scene,
  player,
  health = null,
  events = null,
  sound = null,
  soundStage = null,
  effects = null,
  colliders = null,
}: GroundWavesOptions): GroundWaves {
  const group = new THREE.Group();
  group.name = 'bossGroundWaves';
  group.userData.dynamic = true;
  scene.add(group);

  // Unit ring (radius 1, scaled by wave.radius) for unclipped callers (Anchor Tenant).
  const outerGeo = new THREE.RingGeometry(0.84, 1.0, SEGMENTS);
  const crestGeo = new THREE.RingGeometry(0.95, 1.0, SEGMENTS);
  const waves: GroundWave[] = [];

  function removeWave(i: number): void {
    const w = waves[i];
    w.mesh.removeFromParent();
    w.mat.dispose();
    w.crestMat.dispose();
    w.wallMat?.dispose();
    w.ownedGeos?.forEach((g) => g.dispose());
    waves.splice(i, 1);
  }

  return {
    get list() { return waves; },
    spawn({
      x, y, z,
      startRadius = 1.0,
      maxRadius = 10.0,
      speed = 8.5,
      ringWidth = 0.75,
      crestHeight = 0,
      jumpClearanceY = 0.45,
      damage = 20,
      color = 0x73dbef,
      rimColor = 0xe6fcff,
      surfaceOffset = 0.045,
      source = null,
      onHit = null,
      soundName = null,
      clipped = false,
      sectors = 48,
      floorTolerance = 0.28,
      waveColliders = colliders,
      wallTexture = null,
    }: GroundWaveSpawnOptions): GroundWave {
      const mat = new THREE.MeshBasicMaterial({
        color,
        opacity: 0.62,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const crestMat = new THREE.MeshBasicMaterial({
        color: rimColor,
        opacity: 0.94,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      });

      let mesh: THREE.Mesh;
      let sectorRadii: Float32Array | null = null;
      let ownedGeos: THREE.BufferGeometry[] | null = null;
      let bodyGeo: THREE.BufferGeometry | null = null;
      let crestRingGeo: THREE.BufferGeometry | null = null;
      let wallGeo: THREE.BufferGeometry | null = null;
      let wallMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | null = null;
      let effectiveMax = maxRadius;

      if (clipped) {
        sectorRadii = computeClippedWaveSectors({
          x, y, z, maxRadius, sectors, colliders: waveColliders, floorTolerance,
        });
        effectiveMax = 0;
        for (let i = 0; i < sectorRadii.length; i++) {
          if (sectorRadii[i] > effectiveMax) effectiveMax = sectorRadii[i];
        }
        bodyGeo = createClippedRingGeometry(sectors);
        crestRingGeo = createClippedRingGeometry(sectors);
        ownedGeos = [bodyGeo, crestRingGeo];
        updateClippedRingGeometry(bodyGeo, sectorRadii, startRadius, ringWidth, 0);
        const crestY = crestHeight > 0 ? crestHeight : 0.008;
        updateClippedRingGeometry(crestRingGeo, sectorRadii, startRadius - ringWidth * 0.22, Math.min(0.16, ringWidth * 0.38), crestY);
        mesh = new THREE.Mesh(bodyGeo, mat);
        mesh.name = 'groundWaveRing';
        mesh.userData.dynamic = true;
        mesh.add(new THREE.Mesh(crestRingGeo, crestMat));
        if (crestHeight > 0) {
          wallGeo = createClippedWallGeometry(sectors);
          wallMat = wallTexture
            ? new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: wallTexture,
                emissive: new THREE.Color(color),
                emissiveIntensity: 0.32,
                roughness: 0.24,
                opacity: 0.94,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
              })
            : new THREE.MeshBasicMaterial({
                color,
                opacity: 0.78,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
              });
          ownedGeos.push(wallGeo);
          updateClippedWallGeometry(wallGeo, sectorRadii, startRadius, ringWidth, crestHeight);
          const wallMesh = new THREE.Mesh(wallGeo, wallMat);
          wallMesh.name = 'groundWaveCrestWall';
          mesh.add(wallMesh);
        }
        mesh.position.set(x, y + surfaceOffset, z);
      } else {
        mesh = new THREE.Mesh(outerGeo, mat);
        mesh.name = 'groundWaveRing';
        mesh.add(new THREE.Mesh(crestGeo, crestMat));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, y + surfaceOffset, z);
        mesh.scale.set(startRadius, startRadius, 1);
      }
      group.add(mesh);

      const wave: GroundWave = {
        x, y, z,
        radius: startRadius,
        startRadius,
        maxRadius,
        effectiveMax,
        speed,
        ringWidth,
        crestHeight,
        jumpClearanceY,
        damage,
        source,
        onHit,
        hitPlayer: false,
        clipped,
        sectorRadii,
        bodyGeo,
        crestRingGeo,
        wallGeo,
        wallMat,
        wallTexture,
        ownedGeos,
        mesh,
        mat,
        crestMat,
      };
      waves.push(wave);
      if (soundName) {
        if (soundStage) {
          soundStage.play(soundName, { position: { x, y: y + 0.3, z }, def: { profile: 'boss', maxDistance: 42 } });
        } else if (sound) {
          sound.play?.(soundName);
        }
      }
      return wave;
    },
    update(dt: number) {
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        const prevRadius = w.radius;
        w.radius += w.speed * dt;
        const endRadius = w.clipped ? Math.min(w.maxRadius, w.effectiveMax) + w.ringWidth : w.maxRadius;
        if (w.radius >= endRadius) {
          removeWave(i);
          continue;
        }
        if (w.clipped && w.bodyGeo && w.crestRingGeo && w.sectorRadii) {
          updateClippedRingGeometry(w.bodyGeo, w.sectorRadii, w.radius, w.ringWidth, 0);
          const crestY = w.crestHeight > 0 ? w.crestHeight : 0.008;
          updateClippedRingGeometry(w.crestRingGeo, w.sectorRadii, w.radius - w.ringWidth * 0.22, Math.min(0.16, w.ringWidth * 0.38), crestY);
          if (w.wallGeo && w.crestHeight > 0) {
            updateClippedWallGeometry(w.wallGeo, w.sectorRadii, w.radius, w.ringWidth, w.crestHeight);
            if (w.wallTexture) w.wallTexture.offset.x = (w.wallTexture.offset.x + dt * 0.35) % 1;
          }
        } else {
          w.mesh.scale.set(w.radius, w.radius, 1);
        }
        const span = Math.max(0.1, endRadius - w.startRadius);
        const t = Math.max(0, Math.min(1, (w.radius - w.startRadius) / span));
        const fade = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
        w.mat.opacity = 0.62 * fade;
        w.crestMat.opacity = 0.94 * fade;
        if (w.wallMat) w.wallMat.opacity = 0.78 * fade;

        if (!w.hitPlayer && player?.position) {
          const hit = testJumpableRingHit({
            originX: w.x,
            originY: w.y,
            originZ: w.z,
            targetX: player.position.x,
            targetY: player.position.y,
            targetZ: player.position.z,
            innerRadius: w.clipped ? prevRadius - w.ringWidth : prevRadius - w.ringWidth * 0.5,
            outerRadius: w.clipped ? w.radius : w.radius + w.ringWidth * 0.25,
            jumpClearanceY: w.jumpClearanceY,
            floorTolerance: 0.35,
            sectorRadii: w.clipped ? w.sectorRadii : null,
          });
          if (hit) {
            w.hitPlayer = true;
            if (!player.reviveGrace) {
              if (w.damage > 0 && health && !health.dead) {
                health.takeDamage(w.damage);
                events?.emit?.('playerHit', { damage: w.damage, zombie: w.source });
              }
              effects?.splat?.(player.position.clone().setY(player.position.y + 0.35), UP, [w.mat.color.getHex(), w.crestMat.color.getHex()], 16);
              w.onHit?.();
            }
          }
        }
      }
    },
    dispose() {
      for (let i = waves.length - 1; i >= 0; i--) removeWave(i);
      outerGeo.dispose();
      crestGeo.dispose();
      group.removeFromParent();
    },
  };
}
