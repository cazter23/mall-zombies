// =============================================================================
// MASCOT COSTUME TWISTS that reach past the zombie itself (createGame builds this; a twist that is only the zombie's
// own behaviour, like Captain Coupon going back for his helmet, lives in zombies/zombie.ts). Tuning: the costume's
// block in config/zombies.ts mascotVariants, read as zombie.type.mascot.<block>.
//   Poppy Corn (popBlast)  the pop is a blast: zombies close by are flung and stunned (no damage, so nothing is paid),
//                          the player close by is shoved away and buttered (the HUD shows the splat). Announces
//                          'mascotPopBlast' { zombie, position, butter, butterSeconds, flung }.
//   Scoops (melt)          a trail of melt puddles that slow the player (game/meltTrail.ts, `melt` here), cleared when
//                          the round ends, when the player dies and on Play again.
//   Twisty (saltPatch)     a short-lived patch of salt crystals dropped where the helmet pops (game/saltTrail.ts,
//                          `salt` here), crunching underfoot as a sound cue only (no damage, no slow).
// Listens on the event bus only.
// =============================================================================

import * as THREE from 'three';
import { castShot } from '../weapons/hitscan.ts';
import { createMeltTrail } from './meltTrail.ts';
import type { MeltTrailController } from './meltTrail.ts';
import { createSaltTrail } from './saltTrail.ts';
import type { SaltTrailController, SaltTrailSound } from './saltTrail.ts';
import type { MascotTypeConfig } from '../config/zombies.ts';
import type { ColliderList } from '../world/collision.ts';
import type { EventBus } from './events.ts';
import type { SurfaceSlows } from './surfaceSlows.ts';
import type { SoundStage } from './soundStage.ts';
import type { Zombie } from '../zombies/zombie.ts';

/** The zombie fields a costume pop blast reads. */
export interface MascotPopZombie {
  position: THREE.Vector3;
  yaw?: number;
  isAlive: boolean;
  type?: { mascot?: MascotTypeConfig } | null;
}

/** The player fields a costume pop blast shoves. */
export interface MascotCostumePlayer {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  grounded: boolean;
  stats?: { knockbackMultiplier: number } | null;
}

/** The effects methods mascot costumes call (fx/effects.js). */
export interface MascotCostumeEffects {
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[], count: number): void;
}

/** Options supplied to createMascotCostumes. */
export interface MascotCostumesOptions {
  events: EventBus;
  scene: THREE.Scene;
  zombies: { readonly zombies: readonly Zombie[] };
  player: MascotCostumePlayer;
  colliders: ColliderList;
  effects: MascotCostumeEffects;
  surfaces: SurfaceSlows;
  state: { over: boolean };
  sound?: SaltTrailSound | null;
  soundStage?: SoundStage | null;
}

/** The mascot-costumes controller returned by createMascotCostumes. */
export interface MascotCostumesController {
  readonly melt: MeltTrailController;
  readonly salt: SaltTrailController;
  update(dt: number): void;
  reset(): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createMascotCostumes({ events, scene, zombies, player, colliders, effects, surfaces, state, sound, soundStage = null }: MascotCostumesOptions): MascotCostumesController {
  const head = new THREE.Vector3();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const melt = createMeltTrail({ scene, zombies, player, colliders, surfaces });
  const salt = createSaltTrail({ scene, zombies, player, colliders, sound, soundStage, surfaces });

  // Nothing solid between the popping head and a body (the blast doesn't go through walls).
  function clearLine(from: THREE.Vector3, to: THREE.Vector3): boolean {
    direction.subVectors(to, from);
    const distance = direction.length();
    return distance < 1e-3 || !castShot(from, direction.normalize(), distance, colliders, []).worldHit;
  }

  function popBlast(zombie: MascotPopZombie): void {
    const mascot = zombie.type?.mascot;
    const blast = mascot?.popBlast;
    if (!mascot || !blast) return;
    head.copy(zombie.position).setY(zombie.position.y + mascot.hipY + mascot.helmet.at[1]);

    let flung = 0;
    for (const other of zombies.zombies) {
      if (other === zombie || !other.isAlive) continue;
      if (Math.abs(other.position.y - zombie.position.y) > blast.floorTolerance) continue;
      if (Math.hypot(other.position.x - zombie.position.x, other.position.z - zombie.position.z) > blast.zombieRadius) continue;
      if (!clearLine(head, target.copy(other.position).setY(other.position.y + blast.chestHeight))) continue;
      // The Loss Prevention shove's stagger: knocked away from the blast, no attacks for a moment, no damage.
      if (other.staggerAway(zombie.position, { seconds: blast.stunSeconds, knockback: blast.knockback, drag: blast.drag })) flung += 1;
    }

    let butter = false;
    const p = player.position;
    const dx = p.x - zombie.position.x;
    const dz = p.z - zombie.position.z;
    const d = Math.hypot(dx, dz);
    if (!state.over && d <= blast.playerRadius && Math.abs(p.y - zombie.position.y) <= blast.floorTolerance
        && clearLine(head, target.copy(p).setY(p.y + blast.chestHeight))) {
      // Shoved straight away from it (along its facing if you're right on top of it), like a Cart Pusher's charge.
      const yaw = zombie.yaw ?? 0;
      const nx = d > 1e-4 ? dx / d : -Math.sin(yaw);
      const nz = d > 1e-4 ? dz / d : -Math.cos(yaw);
      const shove = blast.playerShove * (player.stats?.knockbackMultiplier ?? 1);
      player.velocity.x += nx * shove;
      player.velocity.z += nz * shove;
      butter = true;
    }

    effects.splat(head, UP, blast.burst.colors, blast.burst.count); // a cartoon puff of popcorn
    events.emit('mascotPopBlast', { zombie, position: head.clone(), butter, butterSeconds: blast.butterSeconds, flung });
  }

  const clearTrails = (): void => {
    melt.clear();
    salt.clear();
  };

  const off = [
    events.on('mascotHeadPop', ({ zombie }) => {
      if (zombie.type?.mascot?.popBlast) popBlast(zombie);
      if (zombie.type?.mascot?.saltPatch) salt.dropAt(zombie.position.x, zombie.position.y, zombie.position.z);
    }),
    // The round is over (the number flips as the last zombie dies), a debug skip, or you died: the floor is swept.
    events.on('roundStart', clearTrails),
    events.on('roundDiscard', clearTrails),
    events.on('playerDeath', clearTrails),
  ];

  return {
    melt,
    salt,
    update(dt) {
      melt.update(dt);
      salt.update(dt);
    },
    reset() {
      melt.reset();
      salt.reset();
    },
    dispose() {
      for (const unsubscribe of off) unsubscribe();
      melt.dispose();
      salt.dispose();
    },
  };
}
