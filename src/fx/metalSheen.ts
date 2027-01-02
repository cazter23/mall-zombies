// =============================================================================
// METAL SHEEN: something for metal to reflect.
// A PBR metal gets almost all of its colour from reflections, and the mall has no environment map, so steel, chrome and
// brass (escalators, rails, shutter tracks, shelving) rendered nearly black. Lighting the whole scene with an environment
// lifts every wall too, so instead a tiny gradient (ceiling above, horizon, floor below: config/look.ts metalSheen) is
// baked ONCE and handed to metal materials only. No draw calls, no per-frame work; a 64 x 32 bake at load.
// Browser side only (it needs the renderer): main.ts calls it after static batching, so the merged materials get it too.
//
//   const env = sheenEnvironment(renderer, look.metalSheen)
//   applyMetalSheen(map.group, env, look.metalSheen)   -> how many materials got it
// =============================================================================

import * as THREE from 'three';

export interface SheenEnvironmentConfig {
  ceiling: THREE.ColorRepresentation;
  horizon: THREE.ColorRepresentation;
  floor: THREE.ColorRepresentation;
  size: number;
}

export interface MetalSheenConfig {
  minMetalness: number;
  intensity: number;
}

/** The gradient as a prefiltered environment texture (PMREM). `size` = the gradient's width in pixels (height = size / 2). */
export function sheenEnvironment(
  renderer: THREE.WebGLRenderer,
  { ceiling, horizon, floor, size }: SheenEnvironmentConfig,
): THREE.Texture {
  const width = size, height = size / 2;
  const data = new Uint8Array(width * height * 4);
  const low = new THREE.Color(floor), mid = new THREE.Color(horizon), high = new THREE.Color(ceiling), c = new THREE.Color();
  for (let row = 0; row < height; row++) {
    const v = row / (height - 1); // row 0 = straight down, the last row = straight up (equirectangular)
    if (v < 0.5) c.copy(low).lerp(mid, v * 2);
    else c.copy(mid).lerp(high, (v - 0.5) * 2);
    for (let x = 0; x < width; x++) {
      const i = (row * width + x) * 4;
      data[i] = Math.round(c.r * 255); data[i + 1] = Math.round(c.g * 255); data[i + 2] = Math.round(c.b * 255); data[i + 3] = 255;
    }
  }
  const gradient = new THREE.DataTexture(data, width, height);
  gradient.mapping = THREE.EquirectangularReflectionMapping;
  gradient.colorSpace = THREE.SRGBColorSpace;
  gradient.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(gradient).texture;
  env.userData.sharedEnvMap = true;
  pmrem.dispose();
  gradient.dispose();
  return env;
}

/** Every standard material under `root` metallic enough to need a reflection and without one already (each once). */
export function metalMaterials(root: THREE.Object3D, minMetalness: number): THREE.MeshStandardMaterial[] {
  const found = new Set<THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial | null | undefined;
      if (std?.isMeshStandardMaterial && std.metalness >= minMetalness && !std.envMap) found.add(std);
    }
  });
  return [...found];
}

/** Hands `envMap` to every metal material under `root`. Returns the materials updated (for dynamic attenuation). */
export function applyMetalSheenTracked(
  root: THREE.Object3D,
  envMap: THREE.Texture,
  { minMetalness, intensity }: MetalSheenConfig,
): THREE.MeshStandardMaterial[] {
  const materials = metalMaterials(root, minMetalness);
  for (const m of materials) {
    m.envMap = envMap;
    m.envMapIntensity = intensity;
    m.needsUpdate = true;
  }
  return materials;
}

/** Hands `envMap` to every metal material under `root`. Returns how many. */
export function applyMetalSheen(root: THREE.Object3D, envMap: THREE.Texture, cfg: MetalSheenConfig): number {
  return applyMetalSheenTracked(root, envMap, cfg).length;
}

/** Scales every tracked metal material's envMapIntensity relative to `baseIntensity`. */
export function scaleMetalSheen(
  materials: readonly THREE.MeshStandardMaterial[],
  baseIntensity: number,
  scale: number,
): void {
  const next = baseIntensity * scale;
  for (const m of materials) m.envMapIntensity = next;
}
