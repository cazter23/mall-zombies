// =============================================================================
// FRYER BLAST (map feature kind 'fryerHazard', docs/archive/hazards-plan.md):
// Food Court CORN DOG CORRAL counter fryer valve (switch style 'valve'). Pay to vent superheated
// oil from both deep fryers across the counter apron (`x: 2.5..9.0, z: -13.0..-6.5`);
// blasts scalding oil (`source: 'hazard'`) that scalds and slips zombies flat on their
// backs (and lightly scalds/slows a player standing in the grease apron), then enters
// a recharging cooldown.
// Looks: a dark glossy oil slick with a bright rim and grease splatter, bubbles that swell and pop
// all over it, boiling vats behind the counter, steam puffs and oil streams each pulse. Every bubble is one
// instance of one mesh (two draw calls for all of them); no lights.
// =============================================================================

import * as THREE from 'three';
import { spillMap } from './hazardArt.ts';
import { hazards } from '../../config/hazards.ts';
import { createHazard, dealHazardDamage } from './hazards.ts';
import type { HazardContext, HazardController, HazardFeature } from './hazards.ts';

const UP = new THREE.Vector3(0, 1, 0);
const VISUAL_SEED = 0xf2a7e5;

// Cosmetic bubble placement and steam never draw from Math.random (gameplay determinism).
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function floorMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
}

interface FloorBubble {
  x: number;
  z: number;
  size: number;
  age: number;
}

export function buildFryerHazard(feature: HazardFeature, ctx: HazardContext): HazardController {
  const cfg = hazards.fryer;
  const { scene, zombies, effects, sound, soundStage, events } = ctx;
  const { minX, maxX, minZ, maxZ } = cfg.bounds;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const ew = cfg.edgeWidth;

  // Everything the blast shows, hidden unless it is venting.
  const fieldGroup = new THREE.Group();
  fieldGroup.name = 'fryer_hazard_field';
  fieldGroup.userData.dynamic = true;
  fieldGroup.visible = false;

  // 1. The slick: dark hot oil over the whole apron, a bright rim around it and a fading residue.
  const slickMat = floorMaterial(0xffffff, cfg.slickOpacity);
  slickMat.map = spillMap(true);
  const slickGeo = new THREE.PlaneGeometry(spanX, spanZ);
  slickGeo.rotateX(-Math.PI / 2);
  const floorSlick = new THREE.Mesh(slickGeo, slickMat);
  floorSlick.position.set(centerX, cfg.slickY, centerZ);
  floorSlick.name = 'fryer_residue';
  floorSlick.visible = false;
  floorSlick.userData.dynamic = true;
  scene.add(floorSlick);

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

  // 2. Superheated fryer vat glow behind the counter + twin counter-lip vent nozzles.
  const vatMat = new THREE.MeshBasicMaterial({ color: cfg.slickEdgeColor, transparent: true, opacity: cfg.vatGlowOpacity, depthWrite: false });
  for (const vat of cfg.vatCenters) {
    const vatGlow = new THREE.Mesh(new THREE.BoxGeometry(cfg.vatSize.width, cfg.vatSize.height, cfg.vatSize.depth), vatMat);
    vatGlow.position.set(vat.x, vat.y, vat.z);
    fieldGroup.add(vatGlow);
  }
  const nozzles = cfg.nozzlePositions.map((n) => new THREE.Vector3(n.x, n.y, n.z));
  for (const p of nozzles) {
    const nozzleMesh = new THREE.Mesh(new THREE.BoxGeometry(cfg.nozzleSize.width, cfg.nozzleSize.height, cfg.nozzleSize.depth), vatMat);
    nozzleMesh.position.copy(p);
    fieldGroup.add(nozzleMesh);
  }

  // 3. Bubbles on the slick: each swells and pops over `seconds`, then comes back somewhere else.
  const fb = cfg.floorBubbles;
  const bubbleGeo = new THREE.CircleGeometry(1, fb.segments);
  bubbleGeo.rotateX(-Math.PI / 2);
  const floorBubbles = new THREE.InstancedMesh(bubbleGeo, new THREE.MeshBasicMaterial({ color: fb.color, depthWrite: false }), fb.count);
  floorBubbles.name = 'fryer_floor_bubbles';
  floorBubbles.frustumCulled = false; // (instances spread over the apron; the base geometry sits at the origin)
  const bubbles: FloorBubble[] = Array.from({ length: fb.count }, (_, i) => ({ x: 0, z: 0, size: 0, age: (i / fb.count) * fb.seconds }));
  let visualRandom = mulberry32(VISUAL_SEED);
  const placeBubble = (b: FloorBubble): void => {
    b.x = minX + ew + visualRandom() * (spanX - ew * 2);
    b.z = minZ + ew + visualRandom() * (spanZ - ew * 2);
    b.size = fb.minSize + visualRandom() * (fb.maxSize - fb.minSize);
  };
  bubbles.forEach(placeBubble);
  fieldGroup.add(floorBubbles);

  // ...and boiling in the vats.
  const vb = cfg.vatBubbles;
  const vatBubbles = new THREE.InstancedMesh(new THREE.BoxGeometry(vb.size, vb.size, vb.size), new THREE.MeshBasicMaterial({ color: vb.color }), vb.perVat * cfg.vatCenters.length);
  vatBubbles.name = 'fryer_vat_bubbles';
  vatBubbles.frustumCulled = false;
  const vatSpots: { x: number; z: number; phase: number }[] = [];
  for (const vat of cfg.vatCenters) {
    for (let i = 0; i < vb.perVat; i++) {
      vatSpots.push({
        x: vat.x + ((i + 0.5) / vb.perVat - 0.5) * cfg.vatSize.width * vb.spreadX,
        z: vat.z + (((i * vb.zStep) % vb.perVat) / vb.perVat - 0.5) * cfg.vatSize.depth * vb.spreadZ,
        phase: (i * vb.phaseStep) % 1,
      });
    }
  }
  fieldGroup.add(vatBubbles);

  scene.add(fieldGroup);

  const dummy = new THREE.Object3D();
  function animateBubbles(dt: number, time: number): void {
    bubbles.forEach((b, i) => {
      b.age += dt;
      if (b.age >= fb.seconds) {
        b.age -= fb.seconds;
        placeBubble(b);
      }
      const s = b.size * Math.sin((b.age / fb.seconds) * Math.PI); // swells, then pops
      dummy.position.set(b.x, fb.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, 1, s);
      dummy.updateMatrix();
      floorBubbles.setMatrixAt(i, dummy.matrix);
    });
    floorBubbles.instanceMatrix.needsUpdate = true;
    vatSpots.forEach((spot, i) => {
      const t = (time * vb.hz + spot.phase) % 1;
      dummy.position.set(spot.x, vb.y + t * vb.rise, spot.z);
      dummy.rotation.set(t * vb.spinX, t * vb.spinZ, 0);
      const s = Math.sin(t * Math.PI);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      vatBubbles.setMatrixAt(i, dummy.matrix);
    });
    vatBubbles.instanceMatrix.needsUpdate = true;
  }

  const targetVec = new THREE.Vector3();
  // Each short pulse launches a pair of coherent jets that break up near impact.
  const jc = cfg.jets;
  const oil = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial(), nozzles.length * jc.perNozzle);
  oil.frustumCulled = false;
  fieldGroup.add(oil);
  const bead = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < oil.count; i++) oil.setColorAt(i, tint.setHex(jc.colors[i % jc.colors.length]));
  let time = 0;
  function animateJets(): void {
    const beat = Math.floor(time / cfg.pulseInterval);
    const phase = time / cfg.pulseInterval - beat;
    for (let i = 0; i < oil.count; i++) {
      const nozzleIndex = Math.floor(i / jc.perNozzle);
      const nozzle = nozzles[nozzleIndex];
      const t = (phase - (i % jc.perNozzle) * jc.stagger) / jc.travelPhase;
      const scatter = t * t;
      const endX = centerX + Math.sin(beat * jc.sweepSpeed + nozzleIndex * jc.sweepNozzlePhase) * spanX * jc.sweepSpan;
      const endZ = minZ + spanZ * (jc.endDepth + jc.endDepthWobble * Math.cos(beat + nozzleIndex));
      bead.position.set(nozzle.x + (endX - nozzle.x) * t + scatter * Math.sin(i * jc.scatterXSeed) * jc.scatterX,
        nozzle.y * (1 - t) + jc.arcFactor * cfg.jetArcHeight * t * (1 - t),
        nozzle.z + (endZ - nozzle.z) * t + scatter * Math.sin(i * jc.scatterZSeed) * jc.scatterZ);
      const size = t < 0 || t > 1 ? 0 : (beat === 0 ? jc.burstSize : jc.pulseSize) * (1 - jc.shrink * t);
      bead.scale.set(size, size, size * (jc.stretch - t));
      bead.updateMatrix();
      oil.setMatrixAt(i, bead.matrix);
    }
    oil.instanceMatrix.needsUpdate = true;
  }

  const floorJetEnd = new THREE.Vector3();
  const steamPoint = new THREE.Vector3();
  let idleCursor = 0;

  function isInside(pos: THREE.Vector3 | null | undefined): boolean {
    if (!pos || Math.abs(pos.y) > cfg.maxHeight) return false;
    return pos.x >= minX && pos.x <= maxX && pos.z >= minZ && pos.z <= maxZ;
  }

  const hazard = createHazard({
    feature,
    ctx,
    cfg,
    isPlayerInside: isInside,
    onActivate() {
      fieldGroup.visible = true;
      time = 0;
      slickMat.opacity = cfg.slickOpacity;
      vatMat.opacity = cfg.vatGlowOpacity;
      floorSlick.visible = true;
      animateJets();
      animateBubbles(0, time);
    },
    onTick(dt, remaining) {
      time += dt;
      const simmer = cfg.simmer.base + cfg.simmer.amplitude * Math.sin(remaining * cfg.simmer.speed);
      slickMat.opacity = cfg.slickOpacity * simmer;
      vatMat.opacity = cfg.vatGlowOpacity * simmer;
      animateJets();
      animateBubbles(dt, time);
    },
    onPulse(isOpening) {
      for (const nozzle of nozzles) {
        effects?.flash?.(nozzle, cfg.slickEdgeColor, { size: cfg.flashRadius, seconds: cfg.flashDuration });
      }
      if (cfg.pulseSound) {
        if (soundStage) soundStage.play(cfg.pulseSound, { position: { x: (minX + maxX) / 2, y: cfg.waveY + 0.8, z: (minZ + maxZ) / 2 }, def: { profile: 'body', maxDistance: 26 } });
        else sound?.play(cfg.pulseSound);
      }

      // Steam off the vats and off the slick.
      for (const vat of cfg.vatCenters) {
        effects?.splat?.(steamPoint.set(vat.x, vat.y + 0.1, vat.z), UP, cfg.steam.colors, cfg.steam.perVat);
      }
      for (let i = 0; i < cfg.steam.onApron; i++) {
        steamPoint.set(minX + visualRandom() * spanX, cfg.waveY, minZ + visualRandom() * spanZ);
        effects?.splat?.(steamPoint, UP, cfg.steam.colors, cfg.steam.perVat);
      }

      // Ambient hot-oil streams jetting from the counter nozzles across the grease apron.
      for (let i = 0; i < cfg.idleJetCount; i++) {
        idleCursor = (idleCursor + 0.37) % 1;
        const u = ((i + idleCursor) / cfg.idleJetCount) % 1;
        const v = 0.15 + 0.75 * ((idleCursor * 1.7 + i * 0.29) % 1);
        floorJetEnd.set(minX + ew + u * (spanX - ew * 2), cfg.waveY, minZ + ew + v * (spanZ - ew * 2));
        effects?.splat?.(floorJetEnd, UP, cfg.hitSparkColors, cfg.idleSparkCount);
      }

      // Scald and slip every live zombie standing on the counter apron.
      const baseDamage = isOpening ? cfg.burstDamage : cfg.zombieDamage;
      for (const zombie of [...(zombies?.zombies ?? [])]) {
        if (!zombie.isAlive || !isInside(zombie.position)) continue;
        targetVec.set(zombie.position.x, zombie.position.y + cfg.zombieTargetYOffset, zombie.position.z);
        effects?.splat?.(targetVec, UP, cfg.hitSparkColors, cfg.hitSparkCount);
        effects?.flash?.(targetVec, cfg.slickEdgeColor, { size: cfg.hitFlashRadius, seconds: cfg.hitFlashDuration });
        zombie.applySlip?.(cfg.slipDuration, cfg.slipDrag);
        const hit = dealHazardDamage(zombie, baseDamage, cfg);
        if (hit && hit.killed) {
          events.emit('fryerKill', { zombie });
        }
      }
    },
    onCooldown(age) {
      floorSlick.visible = age < cfg.residueSeconds;
      slickMat.opacity = cfg.residueOpacity * Math.max(0, 1 - age / cfg.residueSeconds);
    },
    onStop() {
      slickMat.opacity = cfg.residueOpacity;
      fieldGroup.visible = false;
    },
  });
  const resetHazard = hazard.reset;
  hazard.reset = () => {
    visualRandom = mulberry32(VISUAL_SEED);
    resetHazard();
  };
  return hazard;
}
