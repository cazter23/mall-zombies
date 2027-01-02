// =============================================================================
// ANCHOR TENANT MODEL (Channel 86 Broadcast Sovereign):
// Procedural 1986 neon-and-CRT cosmic horror model — zero humanoid skeleton.
// Implements the same `{ root, update(dt, z, alpha), dispose() }` contract as
// shopper/mannequin/mascot models so Zombie, zombieRim, and shaderWarmup work
// without any special cases.
// =============================================================================

import * as THREE from 'three';
import { anchorTenantLook } from '../../config/anchorTenantLook.ts';
import { statusGlow } from '../statusTint.ts';
import type { Zombie, ZombieModel, ZombieType } from '../zombie.ts';
import {
  createSmpteBarsTexture,
  createCrtStaticTexture,
  createRelayOverloadTexture,
} from './anchorTenantArt.ts';

interface AnchorRelayViewState {
  localPos: THREE.Vector3;
  angle: number;
  state: 'idle' | 'active' | 'shattered';
}

interface AnchorTenantZombie extends Zombie {
  eldritchPhase?: number;
  eldritchCast?: unknown;
  anchorBacklash?: boolean;
  anchorRelays?: AnchorRelayViewState[];
}

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const RELAY_COUNT = 3;
const colorTable = anchorTenantLook.colors as Record<string, number>;

export function createAnchorTenantModel(type: ZombieType): ZombieModel {
  const cfg = anchorTenantLook;
  const col = cfg.colors;

  const root = new THREE.Group();
  root.name = 'anchorTenant';
  root.userData.dynamic = true;
  const body = new THREE.Group();
  body.position.y = cfg.hoverY;
  root.add(body);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const keepGeo = <T extends THREE.BufferGeometry>(g: T): T => (ownedGeos.push(g), g);
  const keepMat = <T extends THREE.Material>(m: T): T => (ownedMats.push(m), m);
  const keepTex = <T extends THREE.Texture>(t: T | null): T | null => (t ? (ownedTexs.push(t), t) : null);

  // Procedural 1986 Broadcast Art textures (headless-safe: null in Node)
  const smpteTex = keepTex(createSmpteBarsTexture({ label: 'CH. 86', sublabel: 'SIGNAL OVERRIDE' }));
  const staticTex = keepTex(createCrtStaticTexture());
  const overloadTex = keepTex(createRelayOverloadTexture());

  const boxGeo = keepGeo(new THREE.BoxGeometry(1, 1, 1));
  const octaGeo = keepGeo(new THREE.OctahedronGeometry(cfg.core.prismRadius, 0));
  const exposedCoreGeo = keepGeo(new THREE.OctahedronGeometry(cfg.core.prismRadius * 0.62, 1));
  const crownGeo = keepGeo(new THREE.OctahedronGeometry(cfg.core.crownRadius, 0));
  const eyeScreenGeo = keepGeo(new THREE.PlaneGeometry(cfg.crtEye.screen[0], cfg.crtEye.screen[1]));
  const irisGeo = keepGeo(new THREE.RingGeometry(cfg.crtEye.pupilRadius * 1.15, cfg.crtEye.irisRadius, 18));
  const pupilGeo = keepGeo(new THREE.CircleGeometry(cfg.crtEye.pupilRadius, 14));
  const nodeGeo = keepGeo(new THREE.OctahedronGeometry(0.085, 0));
  const relayScreenGeo = keepGeo(new THREE.PlaneGeometry(0.42, 0.31));
  const relayHaloGeo = keepGeo(new THREE.TorusGeometry(0.38, 0.028, 8, 24));

  const obsidianMat = keepMat(new THREE.MeshStandardMaterial({
    color: col.obsidian, roughness: 0.35, metalness: 0.45, flatShading: true,
  }));
  const brassMat = keepMat(new THREE.MeshStandardMaterial({
    color: col.brass, roughness: 0.28, metalness: 0.78, flatShading: true,
  }));
  const crtShellMat = keepMat(new THREE.MeshStandardMaterial({
    color: col.crtShell, roughness: 0.55, metalness: 0.25, flatShading: true,
  }));
  const crtScreenMat = keepMat(new THREE.MeshBasicMaterial({
    color: smpteTex ? 0xffffff : col.crtScreen,
    map: smpteTex,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
  const exposedCoreMat = keepMat(new THREE.MeshBasicMaterial({
    color: 0xfff0f8,
    transparent: true,
    opacity: 0.96,
    toneMapped: false,
  }));
  const irisMat = keepMat(new THREE.MeshBasicMaterial({
    color: col.eyeCore, side: THREE.DoubleSide, toneMapped: false,
  }));
  const pupilMat = keepMat(new THREE.MeshBasicMaterial({
    color: col.eyeCyan, side: THREE.DoubleSide, toneMapped: false,
  }));
  const tapeMat = keepMat(new THREE.MeshStandardMaterial({
    color: col.tapeBlack, roughness: 0.4, metalness: 0.3, flatShading: true,
  }));
  const receiptMat = keepMat(new THREE.MeshStandardMaterial({
    color: col.receiptPaper, emissive: col.receiptInk, emissiveIntensity: 0.14, roughness: 0.75, flatShading: true,
  }));

  const litMaterials = [obsidianMat, brassMat, crtShellMat, tapeMat, receiptMat];

  // --- 1. Central Inverted Obsidian-Brass Monolith Prism + Cracked Exposed Core ---
  const coreGroup = new THREE.Group();
  body.add(coreGroup);

  const prism = new THREE.Mesh(octaGeo, obsidianMat);
  prism.scale.set(cfg.core.prismScale[0], cfg.core.prismScale[1], cfg.core.prismScale[2]);
  coreGroup.add(prism);

  const exposedCore = new THREE.Mesh(exposedCoreGeo, exposedCoreMat);
  exposedCore.visible = false;
  coreGroup.add(exposedCore);

  const brassRibs: { mesh: THREE.Mesh; angle: number }[] = [];
  for (let i = 0; i < cfg.core.brassRibs; i++) {
    const angle = (i / cfg.core.brassRibs) * Math.PI * 2 + Math.PI / 4;
    const rib = new THREE.Mesh(boxGeo, brassMat);
    rib.scale.set(0.075, 1.72, 0.075);
    rib.position.set(Math.cos(angle) * 0.56, 0, Math.sin(angle) * 0.56);
    rib.rotation.y = -angle;
    coreGroup.add(rib);
    brassRibs.push({ mesh: rib, angle });
  }

  const crown = new THREE.Mesh(crownGeo, brassMat);
  crown.position.y = cfg.core.crownOffsetY;
  crown.scale.set(0.85, 1.35, 0.85);
  coreGroup.add(crown);

  const spire = new THREE.Mesh(crownGeo, obsidianMat);
  spire.position.y = cfg.core.spireOffsetY;
  spire.scale.set(0.7, 1.55, 0.7);
  coreGroup.add(spire);

  // --- 2. Central 1986 CRT Broadcast Eye (Headshot Weakpoint, facing -Z) ---
  const eyeGroup = new THREE.Group();
  eyeGroup.name = 'head';
  body.add(eyeGroup);

  const bezel = new THREE.Mesh(boxGeo, crtShellMat);
  bezel.scale.set(cfg.crtEye.bezel[0], cfg.crtEye.bezel[1], cfg.crtEye.bezel[2]);
  eyeGroup.add(bezel);

  // Brass bezel trim strips
  const bezelTrim = new THREE.Mesh(boxGeo, brassMat);
  bezelTrim.scale.set(cfg.crtEye.bezel[0] + 0.05, 0.045, cfg.crtEye.bezel[2] + 0.04);
  bezelTrim.position.y = cfg.crtEye.bezel[1] * 0.5;
  eyeGroup.add(bezelTrim);

  // V-shaped rabbit-ear broadcast antennas on top of the CRT
  for (const side of [-1, 1]) {
    const ant = new THREE.Mesh(boxGeo, brassMat);
    ant.scale.set(0.025, cfg.crtEye.antennaLen, 0.025);
    ant.position.set(side * 0.18, cfg.crtEye.bezel[1] * 0.5 + cfg.crtEye.antennaLen * 0.42, 0.04);
    ant.rotation.z = -side * 0.42;
    eyeGroup.add(ant);
  }

  // SMPTE 1986 color-bar CRT screen facing -Z toward player
  const screen = new THREE.Mesh(eyeScreenGeo, crtScreenMat);
  screen.position.z = cfg.crtEye.screenZ - 0.022;
  screen.rotation.y = Math.PI;
  eyeGroup.add(screen);

  // Glowing scanline iris + tracking pupil (facing -Z toward the player)
  const iris = new THREE.Mesh(irisGeo, irisMat);
  iris.position.set(0, 0, cfg.crtEye.eyeZ);
  iris.rotation.y = Math.PI;
  eyeGroup.add(iris);

  const pupil = new THREE.Mesh(pupilGeo, pupilMat);
  pupil.position.set(0, 0, cfg.crtEye.eyeZ - 0.006);
  pupil.rotation.y = Math.PI;
  eyeGroup.add(pupil);

  // --- 3. Three Counter-Rotating Concentric Neon Ophanim Rings ---
  const ringNodes = cfg.rings.map((r) => {
    const group = new THREE.Group();
    group.rotation.set(r.tilt[0], r.tilt[1], r.tilt[2]);
    const torusGeo = keepGeo(new THREE.TorusGeometry(r.radius, r.tube, 8, 28));
    const mat = keepMat(new THREE.MeshBasicMaterial({
      color: colorTable[r.colorKey], transparent: true, opacity: 0.92, toneMapped: false,
    }));
    const ring = new THREE.Mesh(torusGeo, mat);
    group.add(ring);

    // 4 floating geometric sigil nodes around each ring
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const node = new THREE.Mesh(nodeGeo, brassMat);
      node.position.set(Math.cos(a) * r.radius, Math.sin(a) * r.radius, 0);
      group.add(node);
    }
    body.add(group);
    return { group, mat, cfg: r, baseColor: new THREE.Color(colorTable[r.colorKey]) };
  });

  // --- 4. Three Orbiting 1986 "Channel Relay" CRT TVs (Shootable Weakpoints in Phase 2+) ---
  const relayOrbit = new THREE.Group();
  relayOrbit.name = 'anchorRelayOrbit';
  relayOrbit.userData.dynamic = true;
  body.add(relayOrbit);

  const relayMonitors = Array.from({ length: RELAY_COUNT }, (_, i) => {
    const holder = new THREE.Group();
    holder.name = `anchorRelay_${i}`;
    const angle = (i / RELAY_COUNT) * Math.PI * 2;
    const orbitRadius = cfg.subMonitors.orbitRadius * 1.12;
    holder.position.set(
      Math.cos(angle) * orbitRadius,
      Math.sin(angle * 2) * cfg.subMonitors.verticalSpread * 0.4,
      Math.sin(angle) * orbitRadius,
    );

    const shell = new THREE.Mesh(boxGeo, crtShellMat);
    shell.scale.set(0.52, 0.40, 0.36);
    holder.add(shell);

    const trim = new THREE.Mesh(boxGeo, brassMat);
    trim.scale.set(0.55, 0.036, 0.39);
    trim.position.y = 0.205;
    holder.add(trim);

    // Mini rabbit-ear antennas on each Channel Relay TV
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(boxGeo, brassMat);
      ear.scale.set(0.018, 0.24, 0.018);
      ear.position.set(side * 0.11, 0.31, 0.02);
      ear.rotation.z = -side * 0.44;
      holder.add(ear);
    }

    const sMat = keepMat(new THREE.MeshBasicMaterial({
      color: smpteTex ? 0xffffff : (i % 2 === 0 ? col.eyeCyan : col.eyeCore),
      map: smpteTex,
      side: THREE.DoubleSide,
      toneMapped: false,
    }));
    // Front & back CRT screens so the SMPTE bars / hot-magenta overload reticle read from every Atrium angle
    const faceFront = new THREE.Mesh(relayScreenGeo, sMat);
    faceFront.position.z = -0.186;
    faceFront.rotation.y = Math.PI;
    holder.add(faceFront);

    const faceBack = new THREE.Mesh(relayScreenGeo, sMat);
    faceBack.position.z = 0.186;
    holder.add(faceBack);

    // Hot-magenta/white target halo that flares when this relay is an active shootable weakpoint
    const haloMat = keepMat(new THREE.MeshBasicMaterial({
      color: 0xff2ea6,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    const halo = new THREE.Mesh(relayHaloGeo, haloMat);
    halo.visible = false;
    holder.add(halo);

    relayOrbit.add(holder);
    return { holder, angle, index: i, mat: sMat, halo, haloMat, orbitRadius };
  });

  // --- 5. Trailing Black VHS Tape & Thermal Receipt Tendrils ---
  const tendrilCfg = cfg.tendrils;
  const tendrils = Array.from({ length: tendrilCfg.count }, (_, i) => {
    const angle = (i / tendrilCfg.count) * Math.PI * 2;
    const isReceipt = i % 2 === 1;
    const mat = isReceipt ? receiptMat : tapeMat;
    const anchor = new THREE.Group();
    anchor.position.set(Math.cos(angle) * tendrilCfg.ringRadius, -0.78, Math.sin(angle) * tendrilCfg.ringRadius);
    anchor.rotation.y = -angle;
    body.add(anchor);

    const segments: THREE.Group[] = [];
    let parent: THREE.Group = anchor;
    for (let s = 0; s < tendrilCfg.segments; s++) {
      const seg = new THREE.Group();
      seg.position.y = s === 0 ? 0 : -tendrilCfg.segmentHeight;
      const strip = new THREE.Mesh(boxGeo, mat);
      const widthScale = 1 - s * 0.14;
      strip.scale.set(tendrilCfg.width * widthScale, tendrilCfg.segmentHeight * 0.96, tendrilCfg.thickness);
      strip.position.y = -tendrilCfg.segmentHeight * 0.5;
      seg.add(strip);
      parent.add(seg);
      segments.push(seg);
      parent = seg;
    }
    return { anchor, segments, phaseOffset: i * 1.15 };
  });

  let clock = 0;
  let lastFlash = -1;
  let lastGlow = 0;
  let backlashBlend = 0;
  const glowColor = new THREE.Color();
  const tmpColor = new THREE.Color();
  const whiteColor = new THREE.Color(0xffffff);
  const magentaColor = new THREE.Color(0xff2ea6);

  return {
    root,
    update(dt: number, zRaw: Zombie, alpha: number): void {
      const z = zRaw as AnchorTenantZombie;
      clock += dt;
      root.position.lerpVectors(z.prevPosition, z.position, alpha);
      root.rotation.y = z.prevYaw + Math.atan2(Math.sin(z.yaw - z.prevYaw), Math.cos(z.yaw - z.prevYaw)) * alpha;

      const phase = z.eldritchPhase ?? 1;
      const casting = Boolean(z.eldritchCast);
      const shifting = (z.phaseShiftTimer ?? 0) > 0;
      const backlash = Boolean(z.anchorBacklash) && z.isAlive;
      const entering = (z.introTimer ?? 0) > 0 && (z.introDuration ?? 0) > 0;
      const flinchDur = z.flinchDuration || type.flinchSeconds;
      const flinch = flinchDur > 0 ? Math.max(0, Math.min(1, z.flinchTimer / flinchDur)) : 0;

      // Smooth Dead-Air Backlash transition (drops monolith to eye-level & cracks core open)
      const targetBacklash = backlash ? 1 : 0;
      backlashBlend += (targetBacklash - backlashBlend) * Math.min(1, dt * 10);

      // Vertical hover + Grand Entrance skylight descent + Dead-Air Backlash drop + death implosion
      let hoverOffset = Math.sin(clock * cfg.bobSpeed) * cfg.bobAmplitude * (1 - backlashBlend * 0.75);
      let unfold = 1;
      let deathExpand = 1;

      if (!z.isAlive) {
        // 3-beat choreographed finale collapse matching bossRushShow's 2.6 s ring-shatter -> white-gold implosion:
        //   0.00..0.33 -> outer ring detaches & bursts; core shudders
        //   0.33..0.66 -> middle ring & CRT relays spiral outward and blink dead
        //   0.66..1.00 -> inner ring collapses inward as CRT eye flares white & monolith pinpoints
        const implodeT = Math.min(1, z.stateTime / cfg.death.implodeSeconds);
        const shudder = (1 - implodeT) * 0.14;
        body.position.x = Math.sin(clock * 46) * shudder;
        body.position.z = Math.cos(clock * 52) * shudder;
        const pinpoint = implodeT < 0.66 ? 1 + Math.sin(implodeT * 28) * 0.08 : Math.max(0.01, 1 - (implodeT - 0.66) / 0.34);
        coreGroup.scale.setScalar(pinpoint);
        eyeGroup.scale.setScalar(implodeT < 0.72 ? 1 + implodeT * 0.45 : Math.max(0.01, 1.32 * (1 - (implodeT - 0.72) / 0.28)));
        exposedCore.visible = false;
        deathExpand = 1 + implodeT * cfg.death.burstSpeed;
        hoverOffset += implodeT * 1.15;
        body.position.y = cfg.hoverY + hoverOffset;
        body.rotation.y += dt * (2.5 + implodeT * 12);
      } else {
        const shudder = backlashBlend * 0.065;
        body.position.x = Math.sin(clock * 42) * shudder;
        body.position.z = Math.cos(clock * 48) * shudder;
        coreGroup.scale.setScalar(1);
        eyeGroup.scale.setScalar(1);
        body.rotation.y = 0;
        if (entering) {
          const t = 1 - (z.introTimer ?? 0) / (z.introDuration || 1);
          const eased = easeOutCubic(t);
          hoverOffset += (1 - eased) * cfg.descentHeight;
          unfold = 0.25 + 0.75 * eased;
        } else if (z.state === 'spawning') {
          const t = Math.min(1, z.stateTime / (type.spawnSeconds || 1));
          hoverOffset += (1 - easeOutCubic(t)) * (cfg.descentHeight * 0.5);
        } else if (shifting) {
          hoverOffset += 0.55;
        } else if (backlashBlend > 0.01) {
          // Drop the monolith down to player eye-level (~1.33 m above feet)
          hoverOffset -= backlashBlend * 0.72;
        }
        body.position.y = cfg.hoverY + hoverOffset;

        // Cracked core reveal during Dead-Air Backlash
        const ribRadius = 0.56 + backlashBlend * 0.32;
        for (const r of brassRibs) {
          r.mesh.position.set(Math.cos(r.angle) * ribRadius, 0, Math.sin(r.angle) * ribRadius);
          r.mesh.rotation.z = backlashBlend * 0.32;
        }
        const prismScale = 1 - backlashBlend * 0.24;
        prism.scale.set(
          cfg.core.prismScale[0] * prismScale,
          cfg.core.prismScale[1] * prismScale,
          cfg.core.prismScale[2] * prismScale,
        );
        exposedCore.visible = backlashBlend > 0.05;
        if (exposedCore.visible) {
          const pulse = 1 + 0.16 * Math.sin(clock * 22);
          exposedCore.scale.setScalar(backlashBlend * pulse);
          exposedCore.rotation.y -= dt * 4.5;
          exposedCore.rotation.x += dt * 3.2;
          exposedCoreMat.color.copy(whiteColor).lerp(magentaColor, 0.35 + 0.35 * Math.sin(clock * 18));
        }
      }

      // Core prism counter-rotation & flinch kick
      const spinMult = backlash ? 0.35 : phase === 3 ? 2.1 : phase === 2 ? 1.45 : 1.0;
      coreGroup.rotation.y += dt * 0.75 * spinMult * (shifting ? 3.2 : 1);
      crown.rotation.y -= dt * 1.6 * spinMult;
      spire.rotation.y += dt * 1.4 * spinMult;
      eyeGroup.rotation.x = backlashBlend * 0.22 + flinch * (z.flinchPart === 'head' ? 0.32 : 0.14);
      eyeGroup.rotation.z = Math.sin(clock * 1.9) * 0.05 + backlashBlend * Math.sin(clock * 24) * 0.12 + flinch * (z.flinchSide ?? 1) * 0.14;

      // Central CRT Eye iris/pupil dilation, SMPTE vs static snow screen swap
      const eyePulse = 1 + 0.14 * Math.sin(clock * (casting || shifting ? 16 : 5));
      const eyeScale = (!z.isAlive ? 1.45 : backlash ? 0.72 : casting ? 1.28 : shifting ? 1.38 : 1.0) * eyePulse;
      iris.scale.setScalar(eyeScale);
      pupil.scale.setScalar(backlash ? 0.45 : casting ? 0.68 : 1.0 + 0.12 * Math.sin(clock * 7));
      const staticFlicker = backlash || !z.isAlive || Math.sin(clock * 43) > 0.78;
      irisMat.color.setHex(!z.isAlive ? col.eyePhase3 : backlash ? 0xffffff : phase >= 3 ? col.eyePhase3 : casting ? col.eyeCyan : col.eyeCore);
      if (!z.isAlive || flinch > 0.2 || staticFlicker) irisMat.color.lerp(whiteColor, !z.isAlive ? 0.85 : Math.max(flinch, staticFlicker ? 0.45 : 0));
      pupilMat.color.setHex(!z.isAlive ? col.eyePhase3 : backlash ? col.eyeCore : phase >= 3 ? col.eyeCore : casting ? col.eyePhase3 : col.eyeCyan);

      const desiredEyeMap = staticFlicker && staticTex ? staticTex : smpteTex;
      if (crtScreenMat.map !== desiredEyeMap) {
        crtScreenMat.map = desiredEyeMap;
        crtScreenMat.needsUpdate = true;
      }
      if (staticTex && staticFlicker) {
        staticTex.offset.y = (clock * 3.7) % 1;
      }
      crtScreenMat.color.setHex(
        desiredEyeMap ? (backlash ? 0xffb8e2 : 0xffffff) : (staticFlicker ? 0x521d68 : col.crtScreen),
      );

      // Concentric Ophanim neon rings (ignite progressively across phases 1 -> 2 -> 3; shatter outer->inner on death)
      const implodeT = !z.isAlive ? Math.min(1, z.stateTime / cfg.death.implodeSeconds) : 0;
      for (let idx = 0; idx < ringNodes.length; idx++) {
        const r = ringNodes[idx];
        const active = phase >= r.cfg.minPhase || shifting;
        if (!z.isAlive) {
          // Outer ring (idx=2) shatters first (0..0.42), middle (idx=1) second (0.30..0.72), inner (idx=0) collapses last (0.62..1.0)
          const start = (2 - idx) * 0.31;
          const localT = Math.max(0, Math.min(1, (implodeT - start) / 0.38));
          r.group.visible = localT < 1;
          const speedMul = (2.8 + localT * 6) * spinMult;
          r.group.rotation.x += dt * r.cfg.speed[0] * speedMul;
          r.group.rotation.y += dt * r.cfg.speed[1] * speedMul;
          r.group.rotation.z += dt * r.cfg.speed[2] * speedMul;
          const s = idx === 0
            ? Math.max(0.05, 1.15 * (1 - localT * 0.95))
            : 1 + localT * (cfg.death.burstSpeed * 0.85);
          r.group.scale.setScalar(s);
          r.mat.opacity = Math.max(0, 1 - localT);
          r.mat.color.copy(r.baseColor).lerp(whiteColor, Math.min(1, localT * 1.4));
          continue;
        }
        r.group.visible = active;
        const speedMul = (backlash ? 0.22 : shifting ? 3.4 : casting ? 1.9 : 1.0) * spinMult;
        r.group.rotation.x += dt * r.cfg.speed[0] * speedMul;
        r.group.rotation.y += dt * r.cfg.speed[1] * speedMul;
        r.group.rotation.z += dt * r.cfg.speed[2] * speedMul;
        const s = unfold * (shifting ? 1.18 : backlash ? 0.92 : 1);
        r.group.scale.setScalar(s);
        r.mat.opacity = active ? ((backlash ? 0.28 : 0.82) + 0.18 * Math.sin(clock * 8 + r.cfg.radius)) : 0;
        r.mat.color.copy(r.baseColor);
        if (flinch > 0.15) r.mat.color.lerp(whiteColor, flinch * 0.7);
      }

      // Three Orbiting 1986 "Channel Relay" CRT TVs
      const syncedRelays = Array.isArray(z.anchorRelays) && z.anchorRelays.length === RELAY_COUNT ? z.anchorRelays : null;
      if (syncedRelays && z.isAlive) {
        relayOrbit.rotation.y = 0;
      } else {
        relayOrbit.rotation.y += dt * cfg.subMonitors.orbitSpeed * spinMult * (shifting ? 2.6 : 1);
      }

      for (let i = 0; i < relayMonitors.length; i++) {
        const m = relayMonitors[i];
        const rState = syncedRelays ? syncedRelays[i] : null;
        if (!z.isAlive) {
          // Beat 2 death spiral outward
          const radius = m.orbitRadius * deathExpand;
          m.holder.position.set(
            Math.cos(m.angle) * radius,
            Math.sin(clock * 2.2 + i * 2.1) * cfg.subMonitors.verticalSpread,
            Math.sin(m.angle) * radius,
          );
          m.holder.rotation.set(clock * 2, -m.angle + Math.PI / 2, clock * 1.5);
          m.holder.scale.setScalar(1);
          m.halo.visible = false;
          if (staticTex && m.mat.map !== staticTex) { m.mat.map = staticTex; m.mat.needsUpdate = true; }
          m.mat.color.setHex(0x886699);
          m.holder.visible = z.stateTime < cfg.death.implodeSeconds * 0.72;
          continue;
        }

        m.holder.visible = true;
        if (rState) {
          // Exact world-synced local offset from anchorTenant.js so TV mesh & weakpoint hitbox align
          m.holder.position.set(
            rState.localPos.x * unfold,
            rState.localPos.y * unfold,
            rState.localPos.z * unfold,
          );
          m.holder.rotation.set(
            rState.state === 'shattered' ? 0.35 : 0,
            -rState.angle + Math.PI * 0.5,
            rState.state === 'shattered' ? 0.42 * (i % 2 === 0 ? 1 : -1) : 0,
          );
        } else {
          const radius = m.orbitRadius * unfold;
          m.holder.position.set(
            Math.cos(m.angle) * radius,
            Math.sin(clock * 2.2 + i * 2.1) * cfg.subMonitors.verticalSpread,
            Math.sin(m.angle) * radius,
          );
          m.holder.rotation.set(0, -m.angle + Math.PI * 0.5, 0);
        }

        const state = rState?.state ?? 'idle';
        if (state === 'active') {
          const pulse = 1.18 + 0.10 * Math.sin(clock * 18 + i);
          m.holder.scale.setScalar(pulse);
          if (overloadTex && m.mat.map !== overloadTex) { m.mat.map = overloadTex; m.mat.needsUpdate = true; }
          m.mat.color.copy(magentaColor).lerp(whiteColor, 0.5 + 0.5 * Math.sin(clock * 22));
          m.halo.visible = true;
          m.halo.rotation.z = clock * 3.8;
          m.halo.scale.setScalar(1.0 + 0.14 * Math.sin(clock * 16));
          m.haloMat.color.copy(magentaColor).lerp(whiteColor, 0.45 + 0.45 * Math.sin(clock * 24));
          m.haloMat.opacity = 0.85 + 0.15 * Math.sin(clock * 20);
        } else if (state === 'shattered') {
          m.holder.scale.setScalar(0.74);
          if (staticTex && m.mat.map !== staticTex) { m.mat.map = staticTex; m.mat.needsUpdate = true; }
          m.mat.color.setHex(0x463a52);
          m.halo.visible = false;
        } else {
          m.holder.scale.setScalar(1);
          if (smpteTex && m.mat.map !== smpteTex) { m.mat.map = smpteTex; m.mat.needsUpdate = true; }
          m.mat.color.setHex(smpteTex ? 0xffffff : (i % 2 === 0 ? col.eyeCyan : col.eyeCore));
          m.halo.visible = false;
        }
      }

      // Undulating VHS tape & receipt tendrils
      for (const td of tendrils) {
        td.anchor.visible = z.isAlive;
        if (!z.isAlive) continue;
        for (let s = 0; s < td.segments.length; s++) {
          const wave = Math.sin(clock * tendrilCfg.swaySpeed * spinMult - s * 0.85 + td.phaseOffset);
          td.segments[s].rotation.x = wave * tendrilCfg.swayAmplitude * (1 + s * 0.25);
          td.segments[s].rotation.z = Math.cos(clock * (tendrilCfg.swaySpeed * 0.7) - s * 0.6 + td.phaseOffset) * 0.08;
        }
      }

      // Hit flash & Build-A-Blaster status glow
      const flash = flinch > 0 ? 0.65 * (flinch * flinch) : 0;
      const glow = flash < 0.25 ? statusGlow(z, clock, glowColor) * (1 - flash * 2) : 0;
      if (glow > 0) {
        for (const m of litMaterials) {
          m.emissive.copy(glowColor).multiplyScalar(glow);
          if (flash > 0) { m.emissive.r += flash; m.emissive.g += flash; m.emissive.b += flash; }
        }
        lastFlash = -1;
      } else if (flash !== lastFlash || lastGlow > 0) {
        for (const m of litMaterials) {
          if (m === receiptMat) {
            tmpColor.setHex(col.receiptInk).multiplyScalar(0.14);
            m.emissive.setRGB(tmpColor.r + flash, tmpColor.g + flash, tmpColor.b + flash);
          } else {
            m.emissive.setScalar(flash);
          }
        }
        lastFlash = flash;
      }
      lastGlow = glow;
    },
    dispose() {
      root.removeFromParent();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    },
  };
}
