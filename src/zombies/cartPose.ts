// =============================================================================
// CART PUSHER POSE -> HITBOXES. The Cart Pusher leans into its cart (hunched while pushing, crouched over the handle
// on the telegraph, flat out on the charge, slumped over it after a crash), and the model shows that (zombieModel.js
// poseCart). Its hitboxes must follow what you SEE, or you shoot the slumped head / the tipped cart and the bullets
// sail through the empty space where a standing zombie would be ("invincible after a miss"). Both read cartLean here.
//
//   cartLean(zombie, type)          the body's forward lean in radians right now (the model and the hitboxes share it)
//   applyCartHitboxes(zombie, y0)   moves the head box and widens the body box with the lean, and while the zombie is
//                                   crashed turns the third box into the tipped cart (a hit on it counts as a body hit)
// Numbers: zombieTypes.cartPusher.cartAnimation (the pose) and .cartHitbox (the boxes).
// =============================================================================

import * as THREE from 'three';
import type { Zombie, ZombieType } from './zombie.ts';

/** The zombie pose fields cartLean reads. */
export type CartLeanZombie = Pick<Zombie, 'state' | 'stateTime'>;

/** The zombie fields applyCartHitboxes reads and updates. */
export type CartHitboxZombie = Pick<Zombie, 'type' | 'hitboxes' | 'position' | 'yaw' | 'state' | 'stateTime'>;

const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const scratchPoint = new THREE.Vector3();

export function cartLean(zombie: CartLeanZombie, type: ZombieType): number {
  const ca = type.cartAnimation;
  if (!ca) return 0;
  const charge = type.charge;
  const t = zombie.stateTime;
  let lean = ca.hunch;
  if (zombie.state === 'chargeTelegraph' && charge) lean += ca.telegraphCrouch * ease(clamp01(t / charge.telegraphSeconds));
  else if (zombie.state === 'charging') lean += ca.chargeLean;
  else if (zombie.state === 'crashed' && charge) {
    const r = ease(clamp01(t / 0.2)) * (1 - ease(clamp01((t - charge.crashSeconds + 0.3) / 0.3)));
    lean += ca.crashSlump * r;
  }
  return lean;
}

export function applyCartHitboxes(zombie: CartHitboxZombie, y0: number): void {
  const type = zombie.type;
  const hb = type.hitbox;
  const cfg = type.cartHitbox;
  const ca = type.cartAnimation;
  const [head, body, cart] = zombie.hitboxes;
  if (!cfg || !ca || !head || !body || !cart) return;
  const headHalfSize = hb.headHalfSize ?? 0;
  const headBottom = hb.headBottom ?? 0;
  const headTop = hb.headTop ?? 0;
  const bodyHalfWidth = hb.bodyHalfWidth ?? 0;
  const bodyTop = hb.bodyTop ?? 0;
  const p = zombie.position;
  const fx = -Math.sin(zombie.yaw); // the way it faces (and leans)
  const fz = -Math.cos(zombie.yaw);
  const lean = cartLean(zombie, type);
  const rest = ca.hunch; // the standing boxes in the config already include this much lean
  const forward = cfg.headReach * (Math.sin(lean) - Math.sin(rest));
  const drop = cfg.headReach * (Math.cos(lean) - Math.cos(rest));

  // Head: the standing box, moved to where the leaned head is.
  const hx = p.x + fx * forward;
  const hz = p.z + fz * forward;
  head.box.min.set(hx - headHalfSize, y0 + headBottom + drop, hz - headHalfSize);
  head.box.max.set(hx + headHalfSize, y0 + headTop + drop, hz + headHalfSize);

  // Body: the standing box plus the leaned torso (halfway to the head).
  const bx = p.x + fx * forward * cfg.torsoShare;
  const bz = p.z + fz * forward * cfg.torsoShare;
  body.box.min.set(Math.min(p.x, bx) - bodyHalfWidth, y0, Math.min(p.z, bz) - bodyHalfWidth);
  body.box.max.set(Math.max(p.x, bx) + bodyHalfWidth, y0 + bodyTop + drop, Math.max(p.z, bz) + bodyHalfWidth); // (tops out where the head box starts)

  // Cart: only a target while it's crashed (tipped over and stunned). Otherwise this box just repeats the body box
  // (an empty or missing box would trip code that walks every hitbox).
  if (zombie.state !== 'crashed') {
    cart.box.copy(body.box);
    return;
  }
  const rx = Math.cos(zombie.yaw); // across it
  const rz = -Math.sin(zombie.yaw);
  cart.box.makeEmpty();
  for (const along of [cfg.cartFrom, cfg.cartTo]) {
    for (const across of [-cfg.cartHalfWidth, cfg.cartHalfWidth]) {
      const px = p.x + fx * along + rx * across;
      const pz = p.z + fz * along + rz * across;
      cart.box.expandByPoint(scratchPoint.set(px, y0 + cfg.cartBottom, pz));
      cart.box.expandByPoint(scratchPoint.set(px, y0 + cfg.cartTop, pz));
    }
  }
}
