// =============================================================================
// LIGHT POOL: a fixed number of real point lights shared out among the map's lamps.
// Every real light in a scene costs on every lit surface drawn (and the number of lights is baked into the shaders), so
// on weak computers the map's lamps become SOURCES: they stay in the scene as data but are hidden, and a pool of `size`
// real lights is moved to whichever sources are nearest the camera. A slot fades out before it moves and fades in after,
// so lamps never pop. Each pool light copies its source's colour / intensity / range every frame, so flickering and
// dimming lamps (atmosphere.js, emergency lights) keep animating.
//
//   const pool = createLightPool({ scene, sources })   sources: the map's PointLights (collectPointLights(group))
//   pool.setSize(n)          n real lights, or Infinity / 'all' = no pool (every lamp is a real light, as built)
//   pool.update(position, dt)  each rendered frame (the camera's position)
//   pool.dispose()
// The number of lit lights only changes in setSize (a shader rebuild happens then, once), never in update.
// =============================================================================

import * as THREE from 'three';

export interface LightPoolSlot {
  light: THREE.PointLight;
  source: THREE.PointLight | null;
  weight: number;
  leaving?: boolean;
  next?: THREE.PointLight | null;
}

export interface LightPoolOptions {
  scene: THREE.Scene;
  sources: readonly THREE.PointLight[];
  fadeSeconds?: number;
  reselectSeconds?: number;
  floorHeight?: number;
  floorPenalty?: number;
}

export interface LightPool {
  setSize(n: number | 'all'): void;
  update(position: THREE.Vector3, dt: number): void;
  readonly size: number;
  readonly slots: readonly LightPoolSlot[];
  dispose(): void;
}

/** Every PointLight under these groups (the map's lamps). */
export function collectPointLights(...groups: (THREE.Object3D | null | undefined)[]): THREE.PointLight[] {
  const lights: THREE.PointLight[] = [];
  for (const group of groups) group?.traverse((o) => { if ((o as THREE.PointLight).isPointLight) lights.push(o as THREE.PointLight); });
  return lights;
}

export function createLightPool({
  scene,
  sources,
  fadeSeconds = 0.25,
  reselectSeconds = 0.2,
  floorHeight = 4.2,
  floorPenalty = 18,
}: LightPoolOptions): LightPool {
  const world = new THREE.Vector3();
  const slots: LightPoolSlot[] = []; // { light, source, weight }
  let size = Infinity;
  let reselect = 0;

  function sourcePosition(source: THREE.PointLight): THREE.Vector3 {
    return source.getWorldPosition(world);
  }

  // How much a source deserves a real light: near the camera on the same floor first; lamps that are switched off get nothing.
  function score(source: THREE.PointLight, position: THREE.Vector3): number {
    if (source.intensity <= 0) return Infinity;
    const pos = sourcePosition(source);
    const sameFloor = Math.abs(pos.y - position.y) <= floorHeight ? 0 : floorPenalty;
    return pos.distanceTo(position) + sameFloor - (source.distance || 0) * 0.25;
  }

  function clearSlots(): void {
    for (const slot of slots) slot.light.removeFromParent();
    slots.length = 0;
  }

  function setSize(n: number | 'all'): void {
    const next = n === 'all' ? Infinity : Math.max(0, Math.floor(n));
    if (next === size && (next === Infinity || slots.length === next)) return;
    size = next;
    clearSlots();
    if (size === Infinity || size >= sources.length) { // no pool: the lamps light the scene themselves
      for (const s of sources) s.visible = true;
      return;
    }
    for (const s of sources) s.visible = false;
    for (let i = 0; i < size; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 1, 2);
      light.name = `lightPool_${i}`;
      scene.add(light);
      slots.push({ light, source: null, weight: 0 });
    }
    reselect = 0;
  }

  function update(position: THREE.Vector3, dt: number): void {
    if (!slots.length) return;
    reselect -= dt;
    let wanted: THREE.PointLight[] | null = null;
    if (reselect <= 0) {
      reselect = reselectSeconds;
      wanted = sources
        .map((s) => ({ s, d: score(s, position) }))
        .filter((e) => Number.isFinite(e.d))
        .sort((a, b) => a.d - b.d)
        .slice(0, slots.length)
        .map((e) => e.s);
    }
    const fade = fadeSeconds > 0 ? dt / fadeSeconds : 1;
    if (wanted) {
      const kept = new Set(slots.map((slot) => slot.source).filter((s): s is THREE.PointLight => !!s && wanted!.includes(s)));
      const free = wanted.filter((s) => !kept.has(s));
      for (const slot of slots) {
        if (slot.source && wanted.includes(slot.source)) continue;
        slot.leaving = true; // fade out, then take a wanted lamp
        slot.next = free.shift() ?? null;
      }
    }
    for (const slot of slots) {
      if (slot.leaving) {
        slot.weight = Math.max(0, slot.weight - fade);
        if (slot.weight === 0) {
          slot.source = slot.next ?? null;
          slot.leaving = false;
          slot.next = null;
        }
      } else if (slot.source) {
        slot.weight = Math.min(1, slot.weight + fade);
      }
      const { light, source } = slot;
      if (!source) { light.intensity = 0; continue; }
      light.position.copy(sourcePosition(source));
      light.color.copy(source.color);
      light.distance = source.distance;
      light.decay = source.decay;
      light.intensity = source.intensity * slot.weight;
    }
  }

  return {
    setSize,
    update,
    get size() { return size; },
    get slots() { return slots; },
    dispose() {
      clearSlots();
      for (const s of sources) s.visible = true;
    },
  };
}
