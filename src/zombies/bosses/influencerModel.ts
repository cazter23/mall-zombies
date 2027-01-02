// =============================================================================
// INFLUENCER MODEL: 1986 neon aerobic-influencer outfit, sculpted 3D Ring-Light
// Selfie Rig, expanding white-pink shutter-iris telegraph, and floating
// holographic "LIVE" / "SIGNAL LOST" stream overlay for Skylar Sparkle.
// =============================================================================

import * as THREE from 'three';
import {
  createStreamOverlayTexture,
  createSignalLostTexture,
  createShutterIrisTexture,
} from './influencerArt.ts';
import type { PaintMarker } from '../shopperBake.ts';
import type { ArmJoints, ModelBlockFn } from '../zombieModel.ts';
import type { Zombie } from '../zombie.ts';

let _liveTex: THREE.CanvasTexture | null | undefined = undefined;
let _signalLostTex: THREE.CanvasTexture | null | undefined = undefined;
let _shutterIrisTex: THREE.CanvasTexture | null | undefined = undefined;

function getLiveTex(): THREE.CanvasTexture | null {
  if (_liveTex === undefined) _liveTex = createStreamOverlayTexture();
  return _liveTex;
}
function getSignalLostTex(): THREE.CanvasTexture | null {
  if (_signalLostTex === undefined) _signalLostTex = createSignalLostTexture();
  return _signalLostTex;
}
function getShutterIrisTex(): THREE.CanvasTexture | null {
  if (_shutterIrisTex === undefined) _shutterIrisTex = createShutterIrisTexture();
  return _shutterIrisTex;
}

interface InfluencerPartSpec {
  color: string;
  bone: string;
  size: [number, number, number];
  at: [number, number, number];
  shape?: string;
  rotation?: [number, number, number];
}

interface InfluencerRingSpec {
  color: string;
  bone: string;
  args: [number, number, number, number, number?];
  at: [number, number, number];
}

interface InfluencerPoseConfig {
  glanceRate: number;
  hipLean: number;
  shoulderTwist: number;
  glanceAmount: number;
  idleHeadTilt: number;
  leftArm: [number, number, number];
  leftElbow: number;
  filmingArm: [number, number, number];
  flashArm: [number, number, number];
  filmingElbow: number;
  flashElbow: number;
  phoneTilt: [number, number, number];
  flashTilt: [number, number, number];
  tailSwing: number;
  tailSway: number;
}

export interface InfluencerAppearanceConfig {
  mounts: { ponytail: [number, number, number]; phoneRig: [number, number, number] };
  primitives: { sphere: [number, number, number] };
  colors: Record<string, number>;
  parts: readonly InfluencerPartSpec[];
  rings: readonly InfluencerRingSpec[];
  pose: InfluencerPoseConfig;
}

export interface InfluencerModelType {
  speed: number;
  flash?: { windupSeconds?: number };
  appearance: InfluencerAppearanceConfig;
}

export interface InfluencerRig {
  ponytail: THREE.Group;
  phoneRig: THREE.Group;
  ringLightGroup: THREE.Group;
  ledRing: THREE.Mesh;
  ringLightMat: THREE.MeshStandardMaterial;
  shutterIrisGroup: THREE.Group;
  irisDisc: THREE.Mesh;
  irisOuter: THREE.Mesh;
  irisMat: THREE.MeshBasicMaterial;
  irisRingMat: THREE.MeshBasicMaterial;
  streamOverlayGroup: THREE.Group;
  overlayMat: THREE.MeshBasicMaterial;
  neonPinkMat: THREE.MeshStandardMaterial;
  neonCyanMat: THREE.MeshStandardMaterial;
  overlayShowingLost: boolean;
}

interface InfluencerZombieState {
  stateTime?: number;
  horizontalSpeed: number;
  influencerSignalLost?: boolean;
  phoneFlashWindup?: number | null;
  enraged?: boolean;
}

// Shares the normal zombie skeleton and material batching. Base costume parts
// come from type.appearance (config/influencerLook.js); upgraded neon aerobic
// accents, 3D ring-light selfie rig, shutter-iris telegraph, and holographic
// LIVE stream overlay are attached inside dedicated named groups so animated
// pieces remain independent of static bone batching.
export function dressInfluencer(
  type: { appearance?: unknown },
  { upper, neck, arms, legs, mat, block, ownedGeometry, materials = null }: {
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    legs: readonly THREE.Group[];
    mat: (color: number) => THREE.Material | PaintMarker;
    block: ModelBlockFn;
    ownedGeometry: THREE.BufferGeometry[];
    materials?: THREE.Material[] | null;
  },
): InfluencerRig {
  const cfg = type.appearance as InfluencerAppearanceConfig;
  const ponytail = new THREE.Group();
  ponytail.name = 'skylarPonytail';
  ponytail.position.set(...cfg.mounts.ponytail);
  neck.add(ponytail);

  const phoneRig = new THREE.Group();
  phoneRig.name = 'skylarPhoneRig';
  phoneRig.position.set(...cfg.mounts.phoneRig);
  arms[1].elbow.add(phoneRig);

  const bones: Record<string, THREE.Object3D> = {
    upper, head: neck, ponytail, phoneRig,
    leftArm: arms[0].shoulder, rightArm: arms[1].shoulder,
    leftForearm: arms[0].elbow, rightForearm: arms[1].elbow,
    leftLeg: legs[0], rightLeg: legs[1],
  };

  const sphere = new THREE.SphereGeometry(...cfg.primitives.sphere);
  ownedGeometry.push(sphere);
  for (const part of cfg.parts) {
    const mesh = block(mat(cfg.colors[part.color]), ...part.size, ...part.at, bones[part.bone], part.shape === 'sphere' ? sphere : undefined);
    if (part.rotation) mesh.rotation.set(...part.rotation);
  }
  for (const ring of cfg.rings) {
    const geometry = new THREE.TorusGeometry(...ring.args);
    ownedGeometry.push(geometry);
    block(mat(cfg.colors[ring.color]), 1, 1, 1, ...ring.at, bones[ring.bone], geometry);
  }

  // --- 1986 Neon Aerobic-Influencer Outfit Upgrades ---
  const neonPinkMat = new THREE.MeshStandardMaterial({
    color: 0xff4fd8, emissive: 0xd926a9, emissiveIntensity: 0.42, roughness: 0.42, flatShading: true,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x6ef7ff, emissive: 0x22c8e8, emissiveIntensity: 0.42, roughness: 0.38, flatShading: true,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf5, roughness: 0.22, metalness: 0.78,
  });
  const ringLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xffa8ec, emissiveIntensity: 1.15, roughness: 0.15,
  });
  const liveTex = getLiveTex();
  const overlayMat = new THREE.MeshBasicMaterial({
    color: liveTex ? 0xffffff : 0xff4fd8,
    map: liveTex ?? null,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const irisTex = getShutterIrisTex();
  const irisMat = new THREE.MeshBasicMaterial({
    color: irisTex ? 0xffffff : 0xffb3ee,
    map: irisTex ?? null,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const irisRingMat = new THREE.MeshBasicMaterial({
    color: 0xff6ee0,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    toneMapped: false,
  });
  materials?.push(neonPinkMat, neonCyanMat, chromeMat, ringLightMat, overlayMat, irisMat, irisRingMat);

  // Scrunched 1986 neon leg warmers (cyan + hot-pink bands) on both calves
  const warmerGeo = new THREE.CylinderGeometry(0.115, 0.128, 0.24, 8);
  const warmerBandGeo = new THREE.CylinderGeometry(0.122, 0.124, 0.055, 8);
  ownedGeometry.push(warmerGeo, warmerBandGeo);
  for (const leg of legs) {
    const warmerGroup = new THREE.Group();
    warmerGroup.name = 'skylarLegWarmer';
    const base = new THREE.Mesh(warmerGeo, neonCyanMat);
    base.position.set(0, -0.52, -0.01);
    const band = new THREE.Mesh(warmerBandGeo, neonPinkMat);
    band.position.set(0, -0.44, -0.01);
    warmerGroup.add(base, band);
    leg.add(warmerGroup);
  }

  // Neon aerobic sweatband on brow + glowing neon waist trim
  const headbandGeo = new THREE.BoxGeometry(0.34, 0.048, 0.34);
  const waistTrimGeo = new THREE.BoxGeometry(0.45, 0.038, 0.30);
  ownedGeometry.push(headbandGeo, waistTrimGeo);
  const sweatband = new THREE.Mesh(headbandGeo, neonCyanMat);
  sweatband.position.set(0, 0.275, 0.004);
  const headbandGroup = new THREE.Group();
  headbandGroup.name = 'skylarSweatband';
  headbandGroup.add(sweatband);
  neck.add(headbandGroup);

  const waistTrim = new THREE.Mesh(waistTrimGeo, neonPinkMat);
  waistTrim.position.set(0, 0.125, 0);
  const trimGroup = new THREE.Group();
  trimGroup.name = 'skylarNeonTrim';
  trimGroup.add(waistTrim);
  upper.add(trimGroup);

  // --- Sculpted 3D Ring-Light Selfie Rig Upgrade ---
  const ringLightGroup = new THREE.Group();
  ringLightGroup.name = 'skylarRingLightRig';
  const poleGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.34, 8);
  const ledRingGeo = new THREE.TorusGeometry(0.158, 0.017, 8, 24);
  const micGeo = new THREE.SphereGeometry(0.032, 8, 6);
  ownedGeometry.push(poleGeo, ledRingGeo, micGeo);

  const chromePole = new THREE.Mesh(poleGeo, chromeMat);
  chromePole.rotation.x = Math.PI * 0.5;
  chromePole.position.set(0, 0.02, -0.15);
  const ledRing = new THREE.Mesh(ledRingGeo, ringLightMat);
  ledRing.position.set(0, 0.14, -0.30);
  const micMuff = new THREE.Mesh(micGeo, neonPinkMat);
  micMuff.position.set(0.085, 0.27, -0.27);
  ringLightGroup.add(chromePole, ledRing, micMuff);
  phoneRig.add(ringLightGroup);

  // Expanding white-pink Shutter-Iris 3D Telegraph mounted beside the ring-light
  // (sibling of phoneRig on arms[1].elbow so skylarPhoneRig keeps a compact box beside the head)
  const shutterIrisGroup = new THREE.Group();
  shutterIrisGroup.name = 'skylarShutterIris';
  shutterIrisGroup.position.set(0.06, 0.19, -0.66);
  shutterIrisGroup.visible = false;
  const irisDiscGeo = new THREE.PlaneGeometry(0.32, 0.32);
  const irisOuterGeo = new THREE.TorusGeometry(0.17, 0.018, 6, 24);
  ownedGeometry.push(irisDiscGeo, irisOuterGeo);
  const irisDisc = new THREE.Mesh(irisDiscGeo, irisMat);
  const irisOuter = new THREE.Mesh(irisOuterGeo, irisRingMat);
  shutterIrisGroup.add(irisDisc, irisOuter);
  arms[1].elbow.add(shutterIrisGroup);

  // --- Floating Holographic "LIVE" Stream Ticker / Overlay ---
  const streamOverlayGroup = new THREE.Group();
  streamOverlayGroup.name = 'skylarStreamOverlay';
  streamOverlayGroup.position.set(0.44, 0.72, -0.18);
  streamOverlayGroup.rotation.y = -0.22;
  const overlayGeo = new THREE.PlaneGeometry(0.68, 0.42);
  ownedGeometry.push(overlayGeo);
  const overlayMesh = new THREE.Mesh(overlayGeo, overlayMat);
  streamOverlayGroup.add(overlayMesh);
  upper.add(streamOverlayGroup);

  return {
    ponytail,
    phoneRig,
    ringLightGroup,
    ledRing,
    ringLightMat,
    shutterIrisGroup,
    irisDisc,
    irisOuter,
    irisMat,
    irisRingMat,
    streamOverlayGroup,
    overlayMat,
    neonPinkMat,
    neonCyanMat,
    overlayShowingLost: false,
  };
}

export function poseInfluencer(
  type: { speed: number; flash?: { windupSeconds?: number }; appearance?: unknown },
  zombie: Zombie | InfluencerZombieState,
  rig: InfluencerRig | null | undefined,
  { upper, neck, arms }: { upper: THREE.Group; neck: THREE.Group; arms: readonly ArmJoints[] },
  walkPhase: number,
  clock = zombie.stateTime ?? 0,
): void {
  const z = zombie as InfluencerZombieState;
  const cfg = (type.appearance as InfluencerAppearanceConfig).pose;
  const moving = Math.min(1, z.horizontalSpeed / Math.max(0.1, type.speed));
  const idle = 1 - moving;
  const signalLost = Boolean(z.influencerSignalLost);
  const flashWindup = z.phoneFlashWindup;
  const flashDuration = Math.max(0.05, type.flash?.windupSeconds ?? 1.1);
  const flash = flashWindup === null || flashWindup === undefined
    ? 0 : 1 - THREE.MathUtils.clamp(flashWindup / flashDuration, 0, 1);
  const enraged = Boolean(z.enraged);

  if (signalLost) {
    // "Signal Lost" stagger: hunched over her phone, furiously tapping the screen!
    const tap = Math.sin(clock * 32);
    const shake = Math.cos(clock * 24);
    upper.rotation.x += 0.24 + shake * 0.04;
    upper.rotation.z += shake * 0.08;
    neck.rotation.x = 0.42;
    neck.rotation.y = 0.14 + shake * 0.12;
    neck.rotation.z = -0.10;
    // Right arm brings phone close to chest and shakes it
    arms[1].shoulder.rotation.set(-0.65, -0.35, 0.12);
    arms[1].elbow.rotation.x = 0.72 + shake * 0.08;
    // Left arm frantically taps the phone screen
    arms[0].shoulder.rotation.set(-0.78 + tap * 0.18, 0.42, -0.18);
    arms[0].elbow.rotation.x = 0.85 + tap * 0.32;
    if (rig?.phoneRig) {
      rig.phoneRig.rotation.set(0.32 + shake * 0.14, 0.28, -0.25 + tap * 0.08);
    }
    if (rig?.ponytail) {
      rig.ponytail.rotation.set(0.18 + Math.abs(shake) * 0.12, 0, shake * 0.18);
    }
  } else {
    const glance = Math.sin(clock * cfg.glanceRate) * idle;
    upper.rotation.z += cfg.hipLean * idle;
    upper.rotation.y += cfg.shoulderTwist * idle;
    neck.rotation.y += glance * cfg.glanceAmount;
    neck.rotation.z += cfg.idleHeadTilt * idle;
    arms[0].shoulder.rotation.set(...cfg.leftArm);
    arms[0].elbow.rotation.x = cfg.leftElbow;
    const filming = cfg.filmingArm, aimed = cfg.flashArm;
    arms[1].shoulder.rotation.set(
      THREE.MathUtils.lerp(filming[0], aimed[0], flash),
      THREE.MathUtils.lerp(filming[1], aimed[1], flash),
      THREE.MathUtils.lerp(filming[2], aimed[2], flash),
    );
    arms[1].elbow.rotation.x = THREE.MathUtils.lerp(cfg.filmingElbow, cfg.flashElbow, flash);
    if (rig?.phoneRig) {
      rig.phoneRig.rotation.set(
        THREE.MathUtils.lerp(cfg.phoneTilt[0], cfg.flashTilt[0], flash),
        THREE.MathUtils.lerp(cfg.phoneTilt[1], cfg.flashTilt[1], flash),
        THREE.MathUtils.lerp(cfg.phoneTilt[2], cfg.flashTilt[2], flash),
      );
    }
    if (rig?.ponytail) {
      rig.ponytail.rotation.set(Math.sin(walkPhase) * cfg.tailSwing * moving, 0, glance * cfg.tailSway);
    }
  }

  // Animate 3D Ring-Light glow + expanding white-pink Shutter-Iris telegraph
  if (rig?.ringLightMat) {
    if (signalLost) {
      const flicker = Math.sin(clock * 48) > 0 ? 0.35 : 0.05;
      rig.ringLightMat.emissive.setHex(0xff3b6b);
      rig.ringLightMat.emissiveIntensity = flicker;
    } else if (flash > 0) {
      rig.ringLightMat.emissive.setHex(0xffffff);
      rig.ringLightMat.emissiveIntensity = 1.6 + flash * 2.2;
    } else {
      rig.ringLightMat.emissive.setHex(enraged ? 0xff4fd8 : 0xffa8ec);
      rig.ringLightMat.emissiveIntensity = enraged ? 1.45 + 0.35 * Math.sin(clock * 8) : 1.05;
    }
  }

  if (rig?.shutterIrisGroup) {
    const charging = flash > 0 && !signalLost;
    rig.shutterIrisGroup.visible = charging;
    if (charging) {
      const s = 0.35 + flash * 0.75 + 0.06 * Math.sin(clock * 36);
      rig.shutterIrisGroup.scale.setScalar(s);
      rig.irisDisc.rotation.z = clock * (2.6 + flash * 5.0);
      rig.irisOuter.rotation.z = -clock * 4.2;
      rig.irisMat.opacity = 0.65 + flash * 0.35;
      rig.irisRingMat.color.setHex(flash > 0.72 ? 0xffffff : 0xff6ee0);
    }
  }

  // Animate floating holographic LIVE / SIGNAL LOST stream overlay
  if (rig?.streamOverlayGroup && rig?.overlayMat) {
    if (signalLost !== rig.overlayShowingLost) {
      rig.overlayShowingLost = signalLost;
      const tex = signalLost ? getSignalLostTex() : getLiveTex();
      rig.overlayMat.map = tex ?? null;
      rig.overlayMat.color.setHex(tex ? 0xffffff : (signalLost ? 0xff3b4d : 0xff4fd8));
      rig.overlayMat.needsUpdate = true;
    }
    if (signalLost) {
      rig.streamOverlayGroup.position.set(
        0.44 + Math.sin(clock * 44) * 0.04,
        0.68 + Math.cos(clock * 38) * 0.03,
        -0.18,
      );
      rig.overlayMat.opacity = 0.55 + 0.4 * Math.abs(Math.sin(clock * 28));
    } else {
      rig.streamOverlayGroup.position.set(
        0.44,
        0.72 + Math.sin(clock * 2.6) * 0.05,
        -0.18,
      );
      rig.overlayMat.opacity = 0.88 + 0.1 * Math.sin(clock * (enraged ? 9 : 4));
    }
  }
}
