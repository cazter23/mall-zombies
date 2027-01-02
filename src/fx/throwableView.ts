// =============================================================================
// THROWABLE VIEW (browser side: draws Kiosk Kevin's thrown equipment)
// Reads `equipment.live` (game/equipment.js; the game runs without this): each thrown thing still out, in the air, sitting on
// the floor waiting for its fuse, or (the Sparkler Cake) spraying where it landed. Drawn between its last tick's position and
// this tick's (the render's `alpha`). The models are the same as on Kevin's counter (world/kioskProducts.ts), by `look.model`:
//   bottle  the Soda Bomb: a stubby two-litre that tumbles while it flies and shakes harder as the fuse runs out
//   cake    the Sparkler Cake: a short iced cake with three sparklers; it spins in the air and sits upright, jittering, while it sprays
//   card    the Glitter Bomb: a greeting card in its envelope, flipping end over end (it opens the moment it lands)
//   sentry  the SPIN-O-MATIC Sentry: a display stand with a staple gun taped on; it tumbles in the air, then springs up where it
//           lands, its head turning to item.yaw (spinning while it hunts, facing what it shoots), kicking back with each shot,
//           the spinner on top whirring; in its last seconds the batteries go and it sputters and sags
// One small pool of meshes per model, built as needed; a mesh is hidden when its item is gone (burst, death, Play again).
// dispose() frees it all.
// =============================================================================

import * as THREE from 'three';
import { buildProductModel } from '../world/kioskProducts.ts';
import { applyMetalSheen } from './metalSheen.ts';
import type { MetalSheenConfig } from './metalSheen.ts';
import { kiosk } from '../config/kiosk.ts';

const MODEL_IDS = { bottle: 'sodaBomb', cake: 'sparklerCake', card: 'glitterBomb', sentry: 'sentry' } as const;
type ThrowableModelKey = keyof typeof MODEL_IDS;
const MODEL_KEYS = Object.keys(MODEL_IDS) as ThrowableModelKey[];
const SPUTTER_SECONDS = kiosk.spectacle.sentry.sputterSeconds; // the Sentry's last seconds: its batteries going

export interface ThrowableItemLike {
  previous: THREE.Vector3;
  position: THREE.Vector3;
  age: number;
  flying: boolean;
  deployed?: boolean;
  lifeLeft: number;
  yaw: number;
  lastShot?: unknown;
  hunting?: boolean;
  product: {
    fuseSeconds?: number;
    look?: { model?: string };
    turret?: { lifeSeconds: number; warmupSeconds: number };
  };
}

export interface ThrowableSource {
  live: readonly ThrowableItemLike[];
}

export interface ThrowableView {
  group: THREE.Group;
  setEnvironment(env: THREE.Texture | null, cfg: MetalSheenConfig): void;
  update(alpha?: number, dt?: number): void;
  clear(): void;
  dispose(): void;
}

export function createThrowableView(scene: THREE.Scene, equipment: ThrowableSource): ThrowableView {
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
    const key = `${color}|${JSON.stringify(options)}`;
    let existing = materials.get(key);
    if (!existing) {
      existing = new THREE.MeshStandardMaterial({ color, ...options });
      materials.set(key, existing);
    }
    return existing;
  };
  const pools: Record<ThrowableModelKey, THREE.Group[]> = { bottle: [], cake: [], card: [], sentry: [] };
  const group = new THREE.Group();
  group.name = 'throwables';
  scene.add(group);
  let envMap: THREE.Texture | null = null;
  let envCfg: MetalSheenConfig | null = null;

  function make(model: ThrowableModelKey): THREE.Group {
    const root = new THREE.Group();
    const body = buildProductModel(MODEL_IDS[model], mat); // (spun around its middle; a Sentry's origin is its foot)
    if (envMap && envCfg) applyMetalSheen(body, envMap, envCfg);
    if (model === 'bottle') body.position.y = -0.02;
    root.add(body);
    root.userData.body = body;
    root.visible = false;
    group.add(root);
    return root;
  }

  function pose(root: THREE.Group, item: ThrowableItemLike, alpha: number, dt: number): void {
    root.position.lerpVectors(item.previous, item.position, alpha);
    const body = root.userData.body as THREE.Group;
    const model = item.product.look?.model;
    if (model === 'bottle') {
      const left = Math.max(0, 1 - item.age / (item.product.fuseSeconds ?? 1));
      if (item.flying) {
        body.rotation.x += 0.35; // (it tumbles end over end)
        body.rotation.z += 0.12;
      } else {
        // On the floor: lying on its side, rattling harder as the fuse runs out.
        const shake = (1 - left) * 0.25;
        body.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * shake, body.rotation.y, (Math.random() - 0.5) * shake);
      }
      root.scale.setScalar(1 + (1 - left) * 0.18); // (the pressure builds)
    } else if (model === 'cake') {
      if (item.flying) {
        body.rotation.y += 0.3;
        body.rotation.z = 0.25;
      } else {
        body.rotation.set((Math.random() - 0.5) * 0.06, body.rotation.y + 0.08, (Math.random() - 0.5) * 0.06); // (the sparklers make it jitter)
      }
    } else if (model === 'sentry') {
      const { head, spinner } = body.userData as { head: THREE.Object3D; spinner: THREE.Object3D };
      if (item.flying || !item.deployed) {
        body.rotation.x += 0.3; // (it tumbles)
        body.scale.set(1, 1, 1);
        return;
      }
      const turret = item.product.turret!;
      const up = turret.lifeSeconds - item.lifeLeft; // seconds since it landed
      const dying = Math.max(0, 1 - item.lifeLeft / SPUTTER_SECONDS); // 0 until its last seconds, then up to 1
      // It springs up out of a squash as it lands (over its warm-up), then stands; dying, it sags and wobbles.
      const t = Math.min(1, up / turret.warmupSeconds);
      const spring = 1 - Math.exp(-6 * t) * Math.cos(9 * t);
      body.scale.set(1 + (1 - spring) * 0.3, Math.max(0.2, spring) * (1 - dying * 0.12), 1 + (1 - spring) * 0.3);
      const wobble = dying * 0.18 * Math.sin(up * 23);
      body.rotation.set(wobble, 0, dying * 0.12 + wobble * 0.5);
      // Its head turns to item.yaw; while dying it lags and jerks (stuck, then catching up).
      if (!dying) head.rotation.y = item.yaw;
      else if (Math.sin(up * 9) < 0.4 - dying) head.rotation.y += (item.yaw - head.rotation.y) * 0.25;
      // A shot kicks the gun back (lastShot changes with every shot).
      if (item.lastShot && item.lastShot !== root.userData.lastShot) {
        root.userData.lastShot = item.lastShot;
        root.userData.kick = 1;
      }
      root.userData.kick = Math.max(0, ((root.userData.kick as number | undefined) ?? 0) - dt * 12);
      head.rotation.x = -((root.userData.kick as number | undefined) ?? 0) * 0.25;
      // The spinner on top whirrs (faster while it hunts), and stutters as the batteries go.
      const whirr = (item.hunting ? 26 : 14) * (1 - dying * 0.8);
      if (!dying || Math.sin(up * 13) > -0.2) spinner.rotation.y += whirr * dt;
    } else {
      body.rotation.x += 0.4; // (a card flips end over end)
    }
  }

  return {
    group,
    setEnvironment(env: THREE.Texture | null, cfg: MetalSheenConfig) {
      envMap = env;
      envCfg = cfg;
      if (envMap && envCfg) applyMetalSheen(group, envMap, envCfg);
    },
    update(alpha = 1, dt = 1 / 60) {
      const used: Record<ThrowableModelKey, number> = { bottle: 0, cake: 0, card: 0, sentry: 0 };
      for (const item of equipment.live) {
        const rawModel = item.product.look?.model ?? 'bottle';
        const model: ThrowableModelKey = rawModel in MODEL_IDS ? (rawModel as ThrowableModelKey) : 'bottle';
        const pool = pools[model];
        if (used[model] === pool.length) pool.push(make(model));
        const root = pool[used[model]++];
        root.visible = true;
        pose(root, item, alpha, dt);
      }
      for (const model of MODEL_KEYS) {
        const pool = pools[model];
        for (let i = used[model]; i < pool.length; i++) pool[i].visible = false;
      }
    },
    clear() {
      for (const pool of Object.values(pools)) for (const root of pool) root.visible = false;
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose()); // (baked ones too; disposing twice is harmless)
      });
      for (const material of materials.values()) material.dispose();
      for (const pool of Object.values(pools)) pool.length = 0;
    },
  };
}
