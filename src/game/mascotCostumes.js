// =============================================================================
// MASCOT COSTUME TWISTS that reach past the zombie itself (createGame builds this; a twist that is only the zombie's
// own behaviour, like Captain Coupon going back for his helmet, lives in zombies/zombie.ts). Tuning: the costume's
// block in config/zombies.js mascotVariants, read as zombie.type.mascot.<block>.
//   Poppy Corn (popBlast)  the pop is a blast: zombies close by are flung and stunned (no damage, so nothing is paid),
//                          the player close by is shoved away and buttered (the HUD shows the splat). Announces
//                          'mascotPopBlast' { zombie, position, butter, butterSeconds, flung }.
//   Scoops (melt)          a trail of melt puddles that slow the player (game/meltTrail.js, `melt` here), cleared when
//                          the round ends, when the player dies and on Play again.
//   Twisty (saltPatch)     a short-lived patch of salt crystals dropped where the helmet pops (game/saltTrail.js,
//                          `salt` here), crunching underfoot as a sound cue only (no damage, no slow).
// Listens on the event bus only.
// =============================================================================

import * as THREE from 'three';
import { castShot } from '../weapons/hitscan.ts';
import { createMeltTrail } from './meltTrail.js';
import { createSaltTrail } from './saltTrail.js';

const UP = new THREE.Vector3(0, 1, 0);

/** @param {{ events: unknown; scene: unknown; zombies: unknown; player: unknown; colliders: unknown; effects: unknown; surfaces: unknown; state: unknown; sound: unknown; soundStage?: unknown }} options */
export function createMascotCostumes({ events, scene, zombies, player, colliders, effects, surfaces, state, sound, soundStage = null }) {
  const head = new THREE.Vector3();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const melt = createMeltTrail({ scene, zombies, player, colliders, surfaces });
  const salt = createSaltTrail({ scene, zombies, player, colliders, sound, soundStage, surfaces });

  // Nothing solid between the popping head and a body (the blast doesn't go through walls).
  function clearLine(from, to) {
    direction.subVectors(to, from);
    const distance = direction.length();
    return distance < 1e-3 || !castShot(from, direction.normalize(), distance, colliders, []).worldHit;
  }

  function popBlast(zombie) {
    const { mascot } = zombie.type;
    const blast = mascot.popBlast;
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
      const nx = d > 1e-4 ? dx / d : -Math.sin(zombie.yaw);
      const nz = d > 1e-4 ? dz / d : -Math.cos(zombie.yaw);
      const shove = blast.playerShove * (player.stats?.knockbackMultiplier ?? 1);
      player.velocity.x += nx * shove;
      player.velocity.z += nz * shove;
      butter = true;
    }

    effects.splat(head, UP, blast.burst.colors, blast.burst.count); // a cartoon puff of popcorn
    events.emit('mascotPopBlast', { zombie, position: head.clone(), butter, butterSeconds: blast.butterSeconds, flung });
  }

  const clearTrails = () => {
    melt.clear();
    salt.clear();
  };

  const off = [
    events.on('mascotHeadPop', ({ zombie }) => {
      if (zombie.type.mascot?.popBlast) popBlast(zombie);
      if (zombie.type.mascot?.saltPatch) salt.dropAt(zombie.position.x, zombie.position.y, zombie.position.z);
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
