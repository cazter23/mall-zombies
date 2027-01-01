// =============================================================================
// PROJECTOR OVERDRIVE (map feature kind 'projectorHazard'):
// Sunset Cinema Screen 1 auditorium south-wall rheostat switch (style 'rheostat', `(-35.6, 7.62, 5.8)`).
// Pay to overdrive the overhead 35mm carbon-arc projector for `8 s`: a blazing beam scorches
// the T-shaped center aisle + front screen glare apron every `0.45 s` (`source: 'hazard'`),
// melts the celluloid slide on the cinema screen in real time, and finishes with a screen-wide
// film-burn burst before recharging.
// Looks: overdriven outer + inner additive volumetric beam cones from the projector lens to the
// screen, T-shaped floor glow, sweeping light and rising instanced embers. No extra lights.
// =============================================================================

import * as THREE from 'three';
import { lightMap } from './hazardArt.ts';
import { hazards } from '../../config/hazards.ts';
import { createHazard, dealHazardDamage } from './hazards.ts';
import type { HazardContext, HazardController, HazardFeature } from './hazards.ts';

const UP = new THREE.Vector3(0, 1, 0);

function floorMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
}

function buildBeamCone(apex: THREE.Vector3, cx: number, cy: number, cz: number, halfW: number, halfH: number): THREE.BufferGeometry {
  const corners: [number, number, number][] = [
    [cx - halfW, cy - halfH, cz],
    [cx + halfW, cy - halfH, cz],
    [cx + halfW, cy + halfH, cz],
    [cx - halfW, cy + halfH, cz],
  ];
  const vertices: number[] = [], uv: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    // Fan thin triangles out from the lens. Each stripe keeps its own horizontal
    // texture coordinate at the apex so the streaks stay straight in perspective.
    function rim(u: number): void {
      vertices.push(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, cz);
      uv.push(u, 1);
    }
    const stripes = 128;
    for (let j = 0; j < stripes; j++) {
      vertices.push(apex.x, apex.y, apex.z);
      uv.push((j + .5) / stripes, 0);
      rim(j / stripes);
      rim((j + 1) / stripes);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geo;
}

export function buildProjectorHazard(feature: HazardFeature, ctx: HazardContext): HazardController {
  const cfg = hazards.projector;
  const { scene, map, zombies, effects, sound, soundStage, events, state } = ctx;
  const lane = cfg.laneBounds;
  const apron = cfg.apronBounds;
  const floorY = cfg.floorY;
  const projOrigin = new THREE.Vector3(cfg.projectorOrigin.x, cfg.projectorOrigin.y, cfg.projectorOrigin.z);
  const screenCenter = new THREE.Vector3(cfg.screenCenter.x, cfg.screenCenter.y, cfg.screenCenter.z);
  const finaleCfg = {
    normalHealthFraction: cfg.finaleNormalFraction,
    maxHealthCap: cfg.finaleMaxHealthCap,
  };

  // Everything the overdrive projects into Screen 1, hidden unless active.
  const fieldGroup = new THREE.Group();
  fieldGroup.name = 'projector_hazard_field';
  fieldGroup.userData.dynamic = true;
  fieldGroup.visible = false;

  // 1. Overdriven volumetric beam cones (outer amber cone + narrower white-hot inner core) + glowing lens disc.
  const beamOuterMat = new THREE.MeshBasicMaterial({
    color: cfg.beamColor,
    transparent: true,
    opacity: cfg.beamOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamCoreMat = new THREE.MeshBasicMaterial({
    color: cfg.beamCoreColor,
    transparent: true,
    opacity: cfg.beamCoreOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shafts = lightMap();
  beamOuterMat.map = beamCoreMat.map = shafts;
  const outerBeam = new THREE.Mesh(
    buildBeamCone(projOrigin, screenCenter.x, screenCenter.y, screenCenter.z, cfg.screenHalfWidth, cfg.screenHalfHeight),
    beamOuterMat,
  );
  outerBeam.name = 'projector_overdrive_beam';
  const coreBeam = new THREE.Mesh(
    buildBeamCone(projOrigin, screenCenter.x, screenCenter.y, screenCenter.z, cfg.screenHalfWidth * 0.42, cfg.screenHalfHeight * 0.48),
    beamCoreMat,
  );
  coreBeam.name = 'projector_overdrive_core';
  const lensFlareMat = new THREE.MeshBasicMaterial({
    color: cfg.beamCoreColor,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lensFlare = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), lensFlareMat);
  lensFlare.position.copy(projOrigin);
  fieldGroup.add(outerBeam, coreBeam, lensFlare);

  // 2. Non-overlapping T-shaped floor scorch glow (center aisle stops at apron.minZ so alpha never doubles).
  const floorMat = floorMaterial(cfg.floorColor, cfg.floorOpacity);
  floorMat.map = shafts;
  const edgeMat = floorMaterial(cfg.floorEdgeColor, cfg.edgeOpacity);
  const addFloorRect = (minX: number, maxX: number, minZ: number, maxZ: number, yOffset: number, mat: THREE.Material): THREE.Mesh => {
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((minX + maxX) / 2, floorY + yOffset, (minZ + maxZ) / 2);
    fieldGroup.add(mesh);
    return mesh;
  };
  addFloorRect(lane.minX, lane.maxX, lane.minZ, apron.minZ, cfg.floorYOffset, floorMat);
  addFloorRect(apron.minX, apron.maxX, apron.minZ, apron.maxZ, cfg.floorYOffset, floorMat);

  // Perimeter trim strips framing the T-shape (5 mm above the floor fill).
  const ew = cfg.edgeWidth;
  addFloorRect(lane.minX, lane.minX + ew, lane.minZ, apron.minZ, cfg.edgeYOffset, edgeMat);
  addFloorRect(lane.maxX - ew, lane.maxX, lane.minZ, apron.minZ, cfg.edgeYOffset, edgeMat);
  addFloorRect(lane.minX, lane.maxX, lane.minZ, lane.minZ + ew, cfg.edgeYOffset, edgeMat);
  addFloorRect(apron.minX, lane.minX + ew, apron.minZ, apron.minZ + ew, cfg.edgeYOffset, edgeMat);
  addFloorRect(lane.maxX - ew, apron.maxX, apron.minZ, apron.minZ + ew, cfg.edgeYOffset, edgeMat);
  addFloorRect(apron.minX, apron.minX + ew, apron.minZ, apron.maxZ, cfg.edgeYOffset, edgeMat);
  addFloorRect(apron.maxX - ew, apron.maxX, apron.minZ, apron.maxZ, cfg.edgeYOffset, edgeMat);
  addFloorRect(apron.minX, apron.maxX, apron.maxZ - ew, apron.maxZ, cfg.edgeYOffset, edgeMat);

  // 3. Sweeping heat-wave bar racing from the projector down the center aisle to the screen each pulse.
  const waveMat = floorMaterial(cfg.waveColor, cfg.waveOpacity);
  waveMat.map = shafts;
  const waveGeo = new THREE.PlaneGeometry(lane.maxX - lane.minX, cfg.waveDepth);
  waveGeo.rotateX(-Math.PI / 2);
  const waveBar = new THREE.Mesh(waveGeo, waveMat);
  waveBar.position.set((lane.minX + lane.maxX) / 2, floorY + cfg.waveYOffset, lane.minZ);
  fieldGroup.add(waveBar);

  // 4. Rising heat embers across the scorching beam lane and screen pit (one InstancedMesh draw call).
  const em = cfg.embers;
  const emberGeo = new THREE.BoxGeometry(1, 1, 1);
  const emberMat = new THREE.MeshBasicMaterial({
    color: em.color,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.InstancedMesh(emberGeo, emberMat, em.count);
  embers.name = 'projector_overdrive_embers';
  embers.frustumCulled = false;
  embers.visible = false;
  embers.userData.dynamic = true;
  scene.add(embers);

  // Deterministic spread of ember anchors across the T-shaped zone.
  const emberData = Array.from({ length: em.count }, (_, i) => {
    const inApron = i % 3 === 0;
    const u = ((i * 0.6180339887) % 1);
    const v = ((i * 0.4142135624 + 0.17) % 1);
    const x = inApron
      ? apron.minX + u * (apron.maxX - apron.minX)
      : lane.minX + u * (lane.maxX - lane.minX);
    const z = inApron
      ? apron.minZ + v * (apron.maxZ - apron.minZ)
      : lane.minZ + v * (apron.minZ - lane.minZ);
    const size = em.minSize + ((i * 0.29) % 1) * (em.maxSize - em.minSize);
    return { x, z, size, phase: (i / em.count) };
  });

  scene.add(fieldGroup);

  const dummy = new THREE.Object3D();
  const targetVec = new THREE.Vector3();
  const ambientEnd = new THREE.Vector3();
  let waveAge = 0;
  let idleCursor = 0;
  let time = 0;

  function presentation(): { setOverdrive?(active: boolean, elapsed?: number): void } | null {
    return map?.cinema?.presentation ?? null;
  }

  function isInside(pos: THREE.Vector3 | null | undefined): boolean {
    if (!pos || pos.y < cfg.minY || pos.y > cfg.maxY) return false;
    if (pos.x >= lane.minX && pos.x <= lane.maxX && pos.z >= lane.minZ && pos.z <= lane.maxZ) return true;
    return pos.x >= apron.minX && pos.x <= apron.maxX && pos.z >= apron.minZ && pos.z <= apron.maxZ;
  }

  function updateEmbers(): void {
    for (let i = 0; i < emberData.length; i++) {
      const e = emberData[i];
      const t = ((time / em.seconds) + e.phase) % 1;
      const scale = e.size * Math.sin(t * Math.PI);
      dummy.position.set(
        e.x + Math.sin(time * 2.5 + i) * 0.14,
        floorY + 0.15 + t * em.rise,
        e.z + Math.cos(time * 2.1 + i) * 0.14,
      );
      dummy.rotation.set(time * 2 + i, time * 1.7 + i, 0);
      dummy.scale.setScalar(Math.max(0.001, scale));
      dummy.updateMatrix();
      embers.setMatrixAt(i, dummy.matrix);
    }
    embers.instanceMatrix.needsUpdate = true;
  }

  return createHazard({
    feature,
    ctx,
    cfg,
    isPlayerInside: isInside,
    onActivate() {
      fieldGroup.visible = true;
      embers.visible = true;
      emberMat.opacity = .85;
      waveAge = 0;
      time = 0;
      beamOuterMat.opacity = cfg.beamOpacity;
      beamCoreMat.opacity = cfg.beamCoreOpacity;
      floorMat.opacity = cfg.floorOpacity;
      waveMat.opacity = cfg.waveOpacity;
      presentation()?.setOverdrive?.(true, 0);
      updateEmbers();
    },
    onTick(dt, remaining) {
      time += dt;
      waveAge = (waveAge + dt) % cfg.pulseInterval;
      const pulseT = waveAge / cfg.pulseInterval;
      waveBar.position.z = lane.minZ + (lane.maxZ - lane.minZ) * pulseT;
      waveMat.opacity = (1 - pulseT * 0.75) * cfg.waveOpacity;

      shafts.offset.x = .018 * Math.sin(time * 9);
      const w = cfg.wobble;
      const shimmer = w.base + w.amplitude * Math.sin(remaining * w.speed);
      beamOuterMat.opacity = cfg.beamOpacity * shimmer;
      beamCoreMat.opacity = cfg.beamCoreOpacity * (w.base + w.amplitude * Math.cos(remaining * w.speed * 1.2));
      floorMat.opacity = cfg.floorOpacity * shimmer;

      const elapsedFraction = 1 - Math.max(0, remaining) / cfg.durationSeconds;
      presentation()?.setOverdrive?.(true, elapsedFraction);
      updateEmbers();
    },
    onPulse() {
      waveAge = 0;
      if (cfg.pulseSound) {
        if (soundStage) soundStage.play(cfg.pulseSound, { position: projOrigin, def: { profile: 'cue', maxDistance: 36 } });
        else sound?.play(cfg.pulseSound);
      }
      effects?.flash?.(projOrigin, cfg.beamColor, { size: cfg.flashRadius, seconds: cfg.flashDuration });

      // Ambient heat streaks down the center aisle and across the glowing screen apron.
      for (let i = 0; i < cfg.idleBeamCount; i++) {
        idleCursor = (idleCursor + 0.37) % 1;
        const onApron = i === cfg.idleBeamCount - 1;
        const x = onApron
          ? apron.minX + idleCursor * (apron.maxX - apron.minX)
          : lane.minX + ((idleCursor + i * 0.23) % 1) * (lane.maxX - lane.minX);
        const z = onApron
          ? apron.minZ + 0.5 + ((idleCursor * 1.7) % 1) * (apron.maxZ - apron.minZ - 0.8)
          : lane.minZ + ((i + 0.35) / cfg.idleBeamCount) * (lane.maxZ - lane.minZ);
        ambientEnd.set(x, floorY + 0.08, z);
        effects?.splat?.(ambientEnd, UP, cfg.hitSparkColors, cfg.idleSparkCount);
      }

      // Scorch and briefly stagger-slow every live zombie inside the center aisle or front glare apron.
      for (const zombie of [...(zombies?.zombies ?? [])]) {
        if (!zombie.isAlive || !isInside(zombie.position)) continue;
        targetVec.set(zombie.position.x, zombie.position.y + cfg.zombieTargetYOffset, zombie.position.z);
        effects?.splat?.(targetVec, UP, cfg.hitSparkColors, cfg.hitSparkCount);
        effects?.flash?.(targetVec, cfg.beamColor, { size: cfg.hitFlashRadius, seconds: cfg.hitFlashDuration });
        if (!zombie.type?.boss) {
          zombie.applySlow?.(cfg.slowDuration, cfg.slowFactor, 'shock');
        }
        const hit = dealHazardDamage(zombie, cfg.zombieDamage, cfg);
        if (hit && hit.killed) {
          events.emit('projectorKill', { zombie });
        }
      }
    },
    onCooldown(age, dt) {
      embers.visible = age < .85;
      if (!embers.visible) return;
      time += dt;
      emberMat.opacity = .85 - age;
      updateEmbers();
    },
    onStop({ finished } = { finished: false }) {
      fieldGroup.visible = false;
      presentation()?.setOverdrive?.(false);
      if (!finished || state?.over) return;

      // Film-burn finale: the jammed reel melts in a bright screen-wide burst across the zone.
      if (cfg.finaleSound) {
        if (soundStage) soundStage.play(cfg.finaleSound, { position: screenCenter, def: { profile: 'cue', maxDistance: 40 } });
        else sound?.play(cfg.finaleSound);
      }
      for (const dx of [-4, 0, 4]) {
        ambientEnd.set(screenCenter.x + dx, screenCenter.y, screenCenter.z - 0.15);
        effects?.flash?.(ambientEnd, cfg.beamCoreColor, { size: cfg.finaleFlashRadius, seconds: cfg.finaleFlashDuration });
        effects?.splat?.(ambientEnd, UP, cfg.hitSparkColors, cfg.finaleSparkCount);
      }
      for (const zombie of [...(zombies?.zombies ?? [])]) {
        if (!zombie.isAlive || !isInside(zombie.position)) continue;
        targetVec.set(zombie.position.x, zombie.position.y + cfg.zombieTargetYOffset, zombie.position.z);
        effects?.splat?.(targetVec, UP, cfg.hitSparkColors, cfg.finaleSparkCount);
        effects?.flash?.(targetVec, cfg.beamCoreColor, { size: cfg.hitFlashRadius, seconds: cfg.hitFlashDuration });
        const hit = dealHazardDamage(zombie, cfg.finaleDamage, finaleCfg);
        if (hit && hit.killed) {
          events.emit('projectorKill', { zombie });
        }
      }
    },
  });
}
