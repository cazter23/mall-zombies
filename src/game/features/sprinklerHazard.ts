// =============================================================================
// FIRE SPRINKLERS (map feature kind 'sprinklerHazard', docs/archive/hazards-plan.md):
// Main Hallway south wall fire alarm pull station (switch style 'firePull', between Kiosk Kevin's cart and the planter).
// Pay to trigger the overhead concourse sprinklers across `x: -12..12, z: -2..6`;
// pulses cold water spray (`source: 'hazard'`) that chills (`applySlow`) and soaks
// (`applyVulnerable`) zombies, bosses, and Mascots while lightly wet-slowing a player
// standing in the drenched concourse, then enters a recharging cooldown.
// Looks: ten sprinkler heads always on the ceiling (one merged mesh; cyan while they spray), a cone of falling drops
// under each and splash rings where they land (one instanced mesh each), a wet sheet with a bright edge over the
// drenched floor, rotating fans of rain and a short tail of drips. No lights.
// =============================================================================

import * as THREE from 'three';
import { spillMap } from './hazardArt.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hazards } from '../../config/hazards.ts';
import { createHazard, dealHazardDamage } from './hazards.ts';
import type { HazardContext, HazardController, HazardFeature } from './hazards.ts';

const UP = new THREE.Vector3(0, 1, 0);

function floorMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
}

export function buildSprinklerHazard(feature: HazardFeature, ctx: HazardContext): HazardController {
  const cfg = hazards.sprinklers;
  const { scene, zombies, effects, sound, soundStage, events } = ctx;
  const { minX, maxX, minZ, maxZ } = cfg.bounds;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const ew = cfg.edgeWidth;
  const nozzles = cfg.nozzlePositions.map((n) => new THREE.Vector3(n.x, n.y, n.z));

  // 1. The sprinkler heads: always on the ceiling (a stem down from it and a deflector disc), one merged mesh.
  const h = cfg.head;
  const headParts: THREE.BufferGeometry[] = [];
  for (const p of nozzles) {
    const stemH = cfg.ceilingY - 0.005 - p.y;
    const stem = new THREE.CylinderGeometry(h.stemRadius, h.stemRadius, stemH, h.segments);
    stem.translate(p.x, p.y + stemH / 2, p.z);
    const deflector = new THREE.CylinderGeometry(h.deflectorRadius, h.deflectorRadius, h.deflectorHeight, h.segments);
    deflector.translate(p.x, p.y - h.deflectorHeight / 2, p.z);
    headParts.push(stem, deflector);
  }
  const headMat = new THREE.MeshLambertMaterial({ color: h.color });
  const headGeometry = mergeGeometries(headParts, false);
  if (!headGeometry) throw new Error('sprinkler hazard: could not merge sprinkler head geometry');
  const heads = new THREE.Mesh(headGeometry, headMat);
  for (const g of headParts) g.dispose();
  heads.name = 'sprinkler_heads';
  const headGroup = new THREE.Group(); // (its material changes colour while spraying)
  headGroup.name = 'sprinkler_heads_rig';
  headGroup.userData.dynamic = true;
  headGroup.add(heads);
  scene.add(headGroup);

  // Everything the spray shows, hidden unless it is running.
  const fieldGroup = new THREE.Group();
  fieldGroup.name = 'sprinkler_hazard_field';
  fieldGroup.userData.dynamic = true;
  fieldGroup.visible = false;

  // 2. The drenched floor: a wet sheet and a thin perimeter.
  const slickMat = floorMaterial(0xffffff, cfg.slickOpacity);
  slickMat.map = spillMap(false);
  const slickGeo = new THREE.PlaneGeometry(spanX, spanZ);
  slickGeo.rotateX(-Math.PI / 2);
  const floorSlick = new THREE.Mesh(slickGeo, slickMat);
  floorSlick.position.set(centerX, cfg.slickY, centerZ);
  fieldGroup.add(floorSlick);

  const edgeMat = floorMaterial(cfg.slickEdgeColor, cfg.edgeOpacity);
  for (const zEdge of [minZ + ew / 2, maxZ - ew / 2]) {
    const hGeo = new THREE.PlaneGeometry(spanX, ew);
    hGeo.rotateX(-Math.PI / 2);
    const hStrip = new THREE.Mesh(hGeo, edgeMat);
    hStrip.position.set(centerX, cfg.edgeY, zEdge);
    fieldGroup.add(hStrip);
  }
  for (const xEdge of [minX + ew / 2, maxX - ew / 2]) {
    const vGeo = new THREE.PlaneGeometry(ew, spanZ - ew * 2);
    vGeo.rotateX(-Math.PI / 2);
    const vStrip = new THREE.Mesh(vGeo, edgeMat);
    vStrip.position.set(xEdge, cfg.edgeY, centerZ);
    fieldGroup.add(vStrip);
  }

  // 3. Falling drops: a cone of them under every head, each falling from the head to the floor and starting again.
  const r = cfg.rain;
  const drops = new THREE.InstancedMesh(
    new THREE.BoxGeometry(r.width, r.length, r.width),
    new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: r.opacity, depthWrite: false }),
    r.perHead * nozzles.length,
  );
  drops.name = 'sprinkler_drops';
  drops.frustumCulled = false; // (instances spread over the hallway; the base geometry sits at the origin)
  const dropList: { head: THREE.Vector3; dx: number; dz: number; phase: number }[] = [];
  nozzles.forEach((p, n) => {
    for (let i = 0; i < r.perHead; i++) {
      const angle = (i / r.perHead) * Math.PI * 2 + n * 0.7;
      const spread = r.minSpread + ((i * 5 + n * 3) % r.perHead) / r.perHead * (r.maxSpread - r.minSpread);
      dropList.push({ head: p, dx: Math.cos(angle) * spread, dz: Math.sin(angle) * spread, phase: ((i * 7 + n * 3) % r.perHead) / r.perHead });
    }
  });
  drops.visible = false;
  drops.userData.dynamic = true;
  scene.add(drops);

  // 4. Splash rings on the floor under every head, swelling outward.
  const sp = cfg.splash;
  const splashGeo = new THREE.RingGeometry(0.85, 1, sp.segments);
  splashGeo.rotateX(-Math.PI / 2);
  const splashes = new THREE.InstancedMesh(splashGeo, floorMaterial(sp.color, sp.opacity), sp.perHead * nozzles.length);
  splashes.name = 'sprinkler_splashes';
  splashes.frustumCulled = false;
  fieldGroup.add(splashes);

  scene.add(fieldGroup);

  const dummy = new THREE.Object3D();
  let time = 0;
  function animateWater(): void {
    dropList.forEach((d, i) => {
      const duration = r.fallSeconds * (.9 + .04 * (i % 6));
      const t = (time / duration + d.phase) % 1;
      const spin = (time - t * duration) * 3.8;
      const dx = d.dx * Math.cos(spin) - d.dz * Math.sin(spin);
      const dz = d.dx * Math.sin(spin) + d.dz * Math.cos(spin);
      const fall = .26 * t + .74 * t * t;
      dummy.position.set(d.head.x + dx * t, d.head.y - fall * (d.head.y - r.floorY), d.head.z + dz * t);
      const speed = (.26 + 1.48 * t) * (d.head.y - r.floorY);
      dummy.rotation.set(-Math.atan2(dz, speed), 0, Math.atan2(dx, speed));
      dummy.scale.set(1, (.48 + t) * (.6 + .14 * (i % 5)), 1);
      dummy.updateMatrix();
      drops.setMatrixAt(i, dummy.matrix);
    });
    drops.instanceMatrix.needsUpdate = true;
    let i = 0;
    for (const p of nozzles) {
      for (let k = 0; k < sp.perHead; k++, i++) {
        const t = ((time / sp.seconds) + i * .618) % 1;
        const s = Math.max(0.01, t * sp.radius);
        dummy.position.set(p.x + Math.cos(i * 4) * 1.55, sp.y, p.z + Math.sin(i * 4) * 1.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s, 1, s);
        dummy.updateMatrix();
        splashes.setMatrixAt(i, dummy.matrix);
      }
    }
    splashes.instanceMatrix.needsUpdate = true;
  }

  const targetVec = new THREE.Vector3();
  const floorDropEnd = new THREE.Vector3();
  let idleCursor = 0;

  function isInside(pos: THREE.Vector3 | null | undefined): boolean {
    if (!pos || Math.abs(pos.y) > cfg.maxHeight) return false;
    return pos.x >= minX && pos.x <= maxX && pos.z >= minZ && pos.z <= maxZ;
  }

  return createHazard({
    feature,
    ctx,
    cfg,
    isPlayerInside: isInside,
    onActivate() {
      fieldGroup.visible = true;
      time = 0;
      drops.visible = true;
      drops.count = dropList.length;
      headMat.color.setHex(h.sprayColor);
      slickMat.opacity = cfg.slickOpacity;
      animateWater();
    },
    onTick(dt, remaining) {
      time += dt;
      slickMat.opacity = cfg.slickOpacity * (cfg.shimmer.base + cfg.shimmer.amplitude * Math.sin(remaining * cfg.shimmer.speed));
      animateWater();
    },
    onPulse() {
      if (cfg.pulseSound) {
        if (soundStage) soundStage.play(cfg.pulseSound, { position: { x: (minX + maxX) / 2, y: cfg.waveY + 2.4, z: (minZ + maxZ) / 2 }, def: { profile: 'body', maxDistance: 30 } });
        else sound?.play(cfg.pulseSound);
      }

      // Overhead water-drop streaks from the ceiling nozzles to the drenched concourse floor.
      for (let i = 0; i < cfg.idleStreakCount; i++) {
        idleCursor = (idleCursor + 0.29) % 1;
        const u = ((i + idleCursor) / cfg.idleStreakCount) % 1;
        const v = (idleCursor * 1.61 + i * 0.37) % 1;
        floorDropEnd.set(minX + ew + u * (spanX - ew * 2), cfg.waveY, minZ + ew + v * (spanZ - ew * 2));
        effects?.splat?.(floorDropEnd, UP, cfg.hitSparkColors, cfg.idleSparkCount);
      }

      // Drench, chill, and soak every live zombie in the concourse spray zone.
      for (const zombie of [...(zombies?.zombies ?? [])]) {
        if (!zombie.isAlive || !isInside(zombie.position)) continue;
        targetVec.set(zombie.position.x, zombie.position.y + cfg.zombieTargetYOffset, zombie.position.z);
        effects?.splat?.(targetVec, UP, cfg.hitSparkColors, cfg.hitSparkCount);
        effects?.flash?.(targetVec, cfg.slickEdgeColor, { size: cfg.hitFlashRadius, seconds: cfg.hitFlashDuration });
        const result = dealHazardDamage(zombie, cfg.zombieDamage, cfg);
        if (result && result.killed) {
          events.emit('sprinklerKill', { zombie });
        } else {
          zombie.applySlow?.(cfg.slowDuration, cfg.slowFactor, cfg.slowKind);
          zombie.applyVulnerable?.(cfg.vulnerableDuration, cfg.vulnerableMultiplier);
        }
      }
    },
    onCooldown(age, dt) {
      drops.visible = age < .8;
      if (!drops.visible) return;
      time += dt;
      drops.count = Math.floor(dropList.length * (1 - age / .8) ** 3);
      animateWater();
    },
    onStop() {
      fieldGroup.visible = false;
      headMat.color.setHex(h.color);
    },
  });
}
