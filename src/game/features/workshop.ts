import type * as THREE from 'three';
import type { EventBus } from '../events.ts';
import type { Pricing } from '../pricing.ts';
import type { InteractionsController } from '../interactions.ts';
import type { InputController } from '../../core/input.ts';
import type { Wallet } from '../wallet.ts';
import type { PlayerGun } from '../../weapons/playerGun.ts';
import type { ColliderList } from '../../world/collision.ts';
import type { ZombieManager } from '../../zombies/zombieManager.ts';
import type { SoundStage } from '../soundStage.ts';
import { createWorkshopRitual } from './workshopRitual.ts';
import type { WorkshopFeature, WorkshopRitualController, WorkshopRitualSnapshot, WorkshopSound } from './workshopRitual.ts';
import { createBuildEffects } from './workshopStuffings.ts';
import type { WorkshopBuildEffectsContext } from './workshopStuffings.ts';
import { createWorkshopSpectacle } from './workshopSpectacle.ts';
import type { WorkshopSpectacleController } from './workshopSpectacle.ts';

export interface WorkshopContext {
  map: { zones: Record<string, { open: boolean; label: string }> };
  gun: PlayerGun;
  pricing: Pricing;
  interactions: InteractionsController;
  events: EventBus;
  player: { position: THREE.Vector3 };
  scene: THREE.Object3D;
  zombies: Pick<ZombieManager, 'steerSpawns' | 'playTankDeath' | 'zombies'>;
  rounds: { readonly round: number };
  colliders: ColliderList;
  effects: WorkshopBuildEffectsContext['effects'];
  sound?: WorkshopSound | null;
  soundStage?: SoundStage | null;
  stats: WorkshopBuildEffectsContext['stats'];
  state: { over: boolean; menu: string | null };
  input: InputController;
  wallet: Pick<Wallet, 'spend' | 'canAfford' | 'points'>;
  skins: { skinFor(gunId: string): string };
}

export interface WorkshopSnapshot {
  ritual: WorkshopRitualSnapshot;
}

export interface WorkshopController {
  ritual: WorkshopRitualController;
  spectacle: WorkshopSpectacleController;
  update(dt: number): void;
  serialize(): WorkshopSnapshot;
  restore(data: WorkshopSnapshot): void;
  reset(): void;
}

// Build-A-Blaster (map feature kind 'workshop'): the ritual at the bench, the builds' stuffings in a fight, and the room's spectacle.
// (The Party Trap and Clearance Rack Limited Editions were removed on 15 November 2026: shopping bags carry Kevin's stock now, game/bagDrops.js.)
export function buildWorkshop(bench: WorkshopFeature, { map, gun, pricing, interactions, events, player, scene, zombies, rounds, colliders, effects, sound, soundStage = null, stats, state, input, wallet, skins }: WorkshopContext): WorkshopController {
  const ritual = createWorkshopRitual({ bench, map, gun, pricing, interactions, events, player, zombies, rounds, scene, state, input, wallet, sound, skins });
  const buildEffects = createBuildEffects({ events, gun, player, zombies, colliders, effects, stats, state, sound, scene });
  const spectacle = createWorkshopSpectacle({ bench, ritual, events, zombies, player, sound, soundStage });

  return {
    ritual,
    spectacle,
    update(dt) {
      ritual.update(dt);
      buildEffects.update(dt);
      spectacle.update(dt);
    },
    // Save & Quit (game/saveGame.ts): only the order and the run's names (puddles on the floor are not kept).
    serialize() {
      return { ritual: ritual.serialize() };
    },
    restore(data) {
      ritual.restore(data.ritual);
      spectacle.sync();
    },
    reset() {
      ritual.reset();
      buildEffects.reset();
      spectacle.reset();
    },
  };
}
