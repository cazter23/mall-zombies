// One model of every kind of zombie, for the shader warm-up (fx/shaderWarmup.js): a zombie's materials only exist once it
// spawns, so without this the first Shopper, Cart Pusher, Mannequin, Mascot or boss to walk into view froze the game while
// its shader was built. These are never in the game: no manager, no hitboxes in the shootables, nothing ticks them.
//
//   const { roots, dispose } = buildWarmupZombies()   roots: their model roots (add to the scene, draw once), then dispose()
import * as THREE from 'three';
import { Zombie } from './zombie.ts';
import type { ZombieType } from './zombie.ts';
import { zombieTypes, mascotTypes, mascotGoldTypes } from '../config/zombies.ts';
import { bossTypes } from '../config/bosses.ts';

export interface WarmupZombies {
  roots: THREE.Group[];
  dispose(): void;
}

export interface IncrementalWarmupZombies extends WarmupZombies {
  readonly done: boolean;
  step(budgetMs?: number, now?: () => number): void;
}

/** Every type a zombie can be: the roster, each Mascot costume plain and gold, each boss. */
export function warmupTypes(): ZombieType[] {
  return [...new Set<ZombieType>([
    ...Object.values(zombieTypes),
    ...Object.values(mascotTypes),
    ...Object.values(mascotGoldTypes),
    ...Object.values(bossTypes) as unknown as ZombieType[],
  ])];
}

export function buildWarmupZombies(): WarmupZombies {
  const below = new THREE.Vector3(0, -40, 0); // (under the mall: never seen, even for the one frame it is drawn in a pixel)
  const zombies = warmupTypes().map((type) => new Zombie({ type, health: 1, position: below, yaw: 0, lookSeed: 1 }));
  for (const z of zombies) z.model.root.visible = false; // (the warm-up shows each for its one draw: fx/shaderWarmup.js drawOnce)
  return {
    roots: zombies.map((z) => z.model.root),
    dispose() {
      for (const z of zombies) z.model.dispose();
      zombies.length = 0;
    },
  };
}

/**
 * Incremental version of buildWarmupZombies for browser title warm-up: builds 1+ zombie/mascot/boss models per frame
 * within `budgetMs` so title frames never freeze for ~1.3 s constructing every model synchronously.
 */
export function createIncrementalWarmupZombies(): IncrementalWarmupZombies {
  const below = new THREE.Vector3(0, -40, 0);
  const types = warmupTypes();
  const zombies: Zombie[] = [];
  const roots: THREE.Group[] = [];
  let cursor = 0;
  return {
    roots,
    get done() { return cursor >= types.length; },
    step(budgetMs = 6, now = () => performance.now()) {
      const t0 = now();
      while (cursor < types.length) {
        const z = new Zombie({ type: types[cursor++], health: 1, position: below, yaw: 0, lookSeed: 1 });
        z.model.root.visible = false;
        zombies.push(z);
        roots.push(z.model.root);
        if (now() - t0 >= budgetMs) break;
      }
    },
    dispose() {
      for (const z of zombies) z.model.dispose();
      zombies.length = 0;
      roots.length = 0;
    },
  };
}
