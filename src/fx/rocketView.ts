// =============================================================================
// ROCKET VIEW (browser side: draws what flies on g.rockets, the guns with `blast` + `flight`)
// Reads `rockets.list` (weapons/ballistics.ts; the game runs without this) and draws each one by its gun's flight.look.model (config/weapons.ts):
//   rocket   the Bottle Rocket Bazooka: a firework (striped body, yellow nose, a wooden stick trailing) pointed along its flight, puffing a few
//            sparks behind it every flight.trailSeconds of frame time (effects.confetti, flight.trail)
//   balloon  the Balloon Launcher: a party balloon (one of look.colors, by the balloon's id) with a knot and a dangling string, bobbing as it drifts
// Each is drawn between its last tick's position and this tick's (the render's `alpha`). One small pool of meshes per model, built as needed; a mesh
// is hidden when its flight is over (burst, pop, death, Play again).
// =============================================================================

import * as THREE from 'three';
import { weapons } from '../config/weapons.ts';
import type { WeaponDefinition, WeaponProjectile } from '../weapons/gunStats.ts';

const FORWARD = new THREE.Vector3(0, 0, -1);

interface RocketLook {
  model?: 'rocket' | 'balloon';
  body?: number;
  stripe?: number;
  nose?: number;
  stick?: number;
  colors?: readonly number[];
  string?: number;
}

interface FlightWithLook extends Omit<WeaponProjectile, 'trail' | 'look'> {
  look: RocketLook;
  trail?: unknown;
  trailSeconds?: number;
}

export interface RocketItemLike {
  id: number;
  weaponId: string | null;
  previous: THREE.Vector3;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

export interface RocketSource {
  list: readonly RocketItemLike[];
}

export interface RocketEffectsLike {
  confetti(point: THREE.Vector3, normal: THREE.Vector3, colors: unknown): void;
}

export interface RocketView {
  group: THREE.Group;
  update(alpha?: number, frameTime?: number): void;
  clear(): void;
  dispose(): void;
}

type RocketModel = 'rocket' | 'balloon';

export function createRocketView(
  scene: THREE.Scene,
  rockets: RocketSource,
  effects?: RocketEffectsLike | null,
): RocketView {
  const materials = new Map<string, THREE.MeshStandardMaterial>(); // colour -> material (shared across the pool)
  const material = (color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
    const key = `${color}:${extra.emissive ?? ''}:${extra.roughness ?? ''}`;
    let mat = materials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: true, ...extra });
      materials.set(key, mat);
    }
    return mat;
  };
  const geometries = {
    body: new THREE.CylinderGeometry(0.05, 0.05, 0.26, 10).rotateX(Math.PI / 2),
    stripe: new THREE.CylinderGeometry(0.052, 0.052, 0.04, 10).rotateX(Math.PI / 2),
    nose: new THREE.ConeGeometry(0.05, 0.1, 10).rotateX(-Math.PI / 2), // (the point to -Z: forward)
    stick: new THREE.BoxGeometry(0.012, 0.012, 0.4),
    balloon: new THREE.SphereGeometry(0.15, 12, 9).scale(1, 1.18, 1),
    knot: new THREE.ConeGeometry(0.025, 0.04, 6),
    string: new THREE.BoxGeometry(0.004, 0.4, 0.004),
  };
  const pools: Record<RocketModel, THREE.Group[]> = { rocket: [], balloon: [] };
  const group = new THREE.Group();
  group.name = 'rockets';
  scene.add(group);
  const heading = new THREE.Vector3();
  const back = new THREE.Vector3();
  const look = new THREE.Vector3();
  const weaponTable = weapons as Record<string, WeaponDefinition | undefined>;
  let sinceTrail = 0;
  let time = 0;

  function makeRocket(flight: FlightWithLook): THREE.Group {
    const r = flight.look;
    const rocket = new THREE.Group();
    const part = (
      geometry: keyof typeof geometries,
      color: number,
      z: number,
      x = 0,
      extra?: THREE.MeshStandardMaterialParameters,
    ): void => {
      const m = new THREE.Mesh(geometries[geometry], material(color, extra));
      m.position.set(x, 0, z);
      rocket.add(m);
    };
    part('body', r.body ?? 0xffffff, 0);
    part('stripe', r.stripe ?? 0xffffff, -0.05);
    part('stripe', r.stripe ?? 0xffffff, 0.07);
    part('nose', r.nose ?? 0xffffff, -0.18, 0, { emissive: r.nose ?? 0xffffff, emissiveIntensity: 0.3 });
    part('stick', r.stick ?? 0xffffff, 0.3, 0.05);
    return rocket;
  }
  function makeBalloon(flight: FlightWithLook): THREE.Group {
    const colors = flight.look.colors ?? [0xffffff];
    const balloon = new THREE.Group();
    const skin = new THREE.Mesh(geometries.balloon, material(colors[0], { roughness: 0.35 }));
    skin.name = 'balloonSkin';
    const knot = new THREE.Mesh(geometries.knot, skin.material);
    knot.position.y = -0.19;
    const string = new THREE.Mesh(geometries.string, material(flight.look.string ?? 0xffffff));
    string.position.y = -0.4;
    balloon.add(skin, knot, string);
    balloon.userData.skin = skin;
    balloon.userData.knot = knot;
    return balloon;
  }

  return {
    group,
    update(alpha = 1, frameTime = 0) {
      time += frameTime;
      sinceTrail += frameTime;
      const used: Record<RocketModel, number> = { rocket: 0, balloon: 0 };
      let puffed = false;
      for (const item of rockets.list) {
        if (!item.weaponId) continue;
        const flight = weaponTable[item.weaponId]?.flight as FlightWithLook | undefined;
        if (!flight) continue;
        const model: RocketModel = flight.look.model ?? 'rocket';
        const pool = pools[model];
        if (!pool) continue;
        if (pool.length <= used[model]) {
          const mesh = model === 'balloon' ? makeBalloon(flight) : makeRocket(flight);
          group.add(mesh);
          pool.push(mesh);
        }
        const mesh = pool[used[model]++];
        mesh.visible = true;
        mesh.position.lerpVectors(item.previous, item.position, alpha);
        if (model === 'balloon') {
          const colors = flight.look.colors ?? [0xffffff];
          const color = colors[item.id % colors.length];
          const skin = mesh.userData.skin as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
          const knot = mesh.userData.knot as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
          if (skin.material.color.getHex() !== color) skin.material = knot.material = material(color, { roughness: 0.35 });
          mesh.rotation.set(Math.sin(time * 3 + item.id) * 0.15, item.id, Math.cos(time * 2.4 + item.id) * 0.15); // (a lazy bob)
          continue;
        }
        if (item.velocity.lengthSq() > 1e-6) {
          heading.copy(item.velocity).normalize();
          mesh.quaternion.setFromUnitVectors(FORWARD, heading);
        }
        if (flight.trail && effects && sinceTrail >= (flight.trailSeconds ?? Infinity)) {
          puffed = true;
          effects.confetti(back.copy(mesh.position).addScaledVector(heading, -0.2), look.copy(heading).negate(), flight.trail);
        }
      }
      if (puffed) sinceTrail = 0;
      for (const model of ['rocket', 'balloon'] as const) {
        const pool = pools[model];
        for (let i = used[model]; i < pool.length; i++) pool[i].visible = false;
      }
    },
    clear() {
      sinceTrail = 0;
      for (const pool of Object.values(pools)) for (const mesh of pool) mesh.visible = false;
    },
    dispose() {
      scene.remove(group);
      for (const g of Object.values(geometries)) g.dispose();
      for (const m of materials.values()) m.dispose();
    },
  };
}
