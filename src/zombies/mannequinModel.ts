import * as THREE from 'three';
import { statusGlow } from './statusTint.ts';
import { workshopStuffings } from '../config/workshop.ts';
import type { Zombie, ZombieModel, ZombieType } from './zombie.ts';

const SLIP_ANGLE = workshopStuffings.popcornButter.puddle.slipAngle;

// Separate plastic display body; the same root/update/dispose contract as shoppers.
export function createMannequinModel(type: ZombieType): ZombieModel {
  const plasticCfg = type.plastic!;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  root.name = 'mannequin';
  const plastic = new THREE.MeshStandardMaterial({ color: plasticCfg.color, roughness: plasticCfg.roughness, flatShading: true });
  const joint = new THREE.MeshStandardMaterial({ color: plasticCfg.jointColor, roughness: .65 });
  const tag = new THREE.MeshStandardMaterial({ color: plasticCfg.tagColor });
  const materials = [plastic, joint, tag];
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  function block(parent: THREE.Object3D, mat: THREE.Material, size: [number, number, number], at: [number, number, number]): THREE.Mesh {
    const m = new THREE.Mesh(geometry, mat); m.scale.set(...size); m.position.set(...at); parent.add(m); return m;
  }
  block(body, plastic, [.45, .55, .25], [0, 1.12, 0]);
  block(body, joint, [.31, .035, .22], [0, .84, 0]);
  block(body, plastic, [.34, .13, .24], [0, .76, 0]);
  block(body, joint, [.1, .09, .1], [0, 1.43, 0]);
  const head = block(body, plastic, [.28, .29, .27], [0, 1.61, 0]); head.name = 'head';
  block(body, joint, [.21, .012, .012], [0, 1.61, .138]); // mould seam on back of faceless head
  block(body, tag, [.11, .14, .02], [.13, 1.25, -.14]);
  for (let i = 0; i < 4; i++) block(body, joint, [.008, .07, .012], [.096 + i * .02, 1.25, -.156]);
  const legs: THREE.Group[] = [], arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(side * .105, .72, 0); body.add(leg); legs.push(leg);
    block(leg, plastic, [.15, .31, .16], [0, -.16, 0]);
    block(leg, joint, [.13, .035, .14], [0, -.335, 0]);
    block(leg, plastic, [.12, .29, .13], [0, -.50, 0]);
    block(leg, plastic, [.14, .065, .25], [0, -.685, -.045]);
    const arm = new THREE.Group(); arm.position.set(side * .285, 1.33, 0); body.add(arm); arms.push(arm);
    block(arm, joint, [.09, .09, .09], [0, 0, 0]);
    block(arm, plastic, [.12, .25, .13], [0, -.16, 0]);
    block(arm, joint, [.10, .035, .10], [0, -.30, 0]);
    block(arm, plastic, [.10, .23, .11], [0, -.435, 0]);
    block(arm, plastic, [.10, .12, .06], [0, -.61, -.02]);
    for (let i = 0; i < 3; i++) block(arm, plastic, [.022, .08, .04], [-.032 + i * .032, -.70, -.02]);
  }
  let phase = 0;
  let clock = 0; // seconds drawn: status tints flicker/cycle on it
  let lastFlash = -1;
  let lastGlow = 0;
  const glowColor = new THREE.Color();
  return {
    root,
    update(dt: number, z: Zombie, alpha: number): void {
      root.position.lerpVectors(z.prevPosition, z.position, alpha);
      root.rotation.y = z.prevYaw + Math.atan2(Math.sin(z.yaw - z.prevYaw), Math.cos(z.yaw - z.prevYaw)) * alpha;
      // Preserve the exact limb pose when watched. Death always animates.
      let flinchPose = 0;
      if (!z.frozen || !z.isAlive) {
        phase += z.horizontalSpeed * dt * 4;
        const stride = Math.sin(phase) * Math.min(1, z.horizontalSpeed / type.speed);
        legs[0].rotation.x = stride * .65; legs[1].rotation.x = -stride * .65;
        arms[0].rotation.x = -stride * .55; arms[1].rotation.x = stride * .55;
        head.rotation.x = 0;
        if (z.state === 'windup') for (const arm of arms) arm.rotation.x = Math.PI * Math.min(1, z.stateTime / z.windupSeconds);
        if (z.state === 'swing') for (const arm of arms) arm.rotation.x = 1.3;
        // Shot flinch: head and arms jolt back, the whole plastic body rocks a little.
        const flinchDur = z.flinchDuration || type.flinchSeconds;
        const flinch = flinchDur > 0 ? Math.max(0, Math.min(1, z.flinchTimer / flinchDur)) : 0;
        const strength = Math.min(2.2, z.flinchStrength ?? 1);
        head.rotation.x = flinch * (z.flinchPart === 'head' ? 0.5 : 0.28) * strength;
        for (const arm of arms) arm.rotation.x += flinch * 0.32 * strength;
        flinchPose = flinch * 0.22 * strength;
      }
      // Hit flash and Build-A-Blaster status glow, as on every other zombie (zombies/statusTint.js).
      clock += dt;
      const flinchDur = z.flinchDuration || type.flinchSeconds;
      const flinch = flinchDur > 0 ? Math.max(0, Math.min(1, z.flinchTimer / flinchDur)) : 0;
      const flash = flinch > 0 ? 0.52 * (flinch * flinch) : 0;
      const glow = flash < 0.25 ? statusGlow(z, clock, glowColor) * (1 - flash * 2) : 0;
      if (glow > 0) {
        for (const m of materials) {
          m.emissive.copy(glowColor).multiplyScalar(glow);
          if (flash > 0) { m.emissive.r += flash; m.emissive.g += flash; m.emissive.b += flash; }
        }
        lastFlash = -1;
      } else if (flash !== lastFlash || lastGlow > 0) {
        for (const m of materials) m.emissive.setScalar(flash);
        lastFlash = flash;
      }
      lastGlow = glow;

      // Body pose: flat on its back while slipping, tumbling in from the Returns Chute, or tipping over dead.
      body.rotation.set(0, 0, 0);
      body.position.y = 0;
      if (!z.isAlive) {
        const impulse = Math.max(1, z.deathImpulse ?? 1);
        const fallDur = type.fallSeconds / Math.min(1.55, Math.sqrt(impulse));
        const tip = Math.min(1, z.stateTime / fallDur);
        const eased = tip * tip * (3 - 2 * tip);
        body.rotation.z = eased * Math.PI / 2;
        body.rotation.y = eased * (z.deathTwist ?? 0);
        body.position.y = -Math.max(0, z.stateTime - type.fallSeconds - type.corpseSeconds) / type.sinkSeconds * type.height;
      } else if (z.state === 'spawning') {
        const t = Math.min(1, z.stateTime / type.spawnSeconds);
        const left = 1 - t * t * (3 - 2 * t);
        root.position.y += (z.dropHeight ?? 0) > 0 ? (z.dropHeight ?? 0) * left : -type.height * left;
        if ((z.dropHeight ?? 0) > 0) body.rotation.x = left * 2.4;
      } else {
        // Popcorn Butter: flat on its back (hitboxes follow: zombie.slipPose and updateHitboxes).
        body.rotation.x = (z.slipPose ?? 0) * SLIP_ANGLE + flinchPose;
      }
    },
    dispose() { root.removeFromParent(); geometry.dispose(); for (const m of materials) m.dispose(); },
  };
}
