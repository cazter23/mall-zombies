// =============================================================================
// GUARD MODEL: 1986 mall-security visuals and deterministic poses for Officer
// Doug Kettle (navy uniform, GALLERIA SECURITY patches, brass star badge,
// handcuffs, Maglite, knockable peaked cap + aviators, brick walkie-talkie with
// spinning red/blue strobe, and crackling twin-prong taser-baton).
// =============================================================================

import * as THREE from 'three';
import { createGuardPatchTexture, createGuardBadgeTexture } from './guardArt.ts';
import type { ArmJoints } from '../zombieModel.ts';
import type { Zombie } from '../zombie.ts';

const HIP_Y = 0.8; // matches SHAPE.hipY in zombieModel.js

const _rootMat = new THREE.Matrix4();
const _scaleMat = new THREE.Matrix4();
const _upperMat = new THREE.Matrix4();
const _partMat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

let _patchTex: THREE.CanvasTexture | null | undefined = undefined;
let _badgeTex: THREE.CanvasTexture | null | undefined = undefined;
function getPatchTex(): THREE.CanvasTexture | null {
  if (_patchTex === undefined) _patchTex = createGuardPatchTexture();
  return _patchTex;
}
function getBadgeTex(): THREE.CanvasTexture | null {
  if (_badgeTex === undefined) _badgeTex = createGuardBadgeTexture();
  return _badgeTex;
}

export interface GuardPoseState {
  state: string;
  upperRotX: number;
  upperRotY: number;
  upperRotZ: number;
}

export interface GuardPoseTarget {
  guardPoseState?: string | null;
  state?: string | null;
  yaw: number;
  position: { x: number; y: number; z: number };
  type: { modelScale?: { width: number; height: number } };
  guardHatPopped?: boolean;
  guardRadioBroken?: boolean;
  guardLockdownActive?: boolean;
  enraged?: boolean;
  guardTaserProgress?: number;
}

export interface GuardRig {
  headgear: THREE.Group;
  whistleRing: THREE.Mesh;
  whistleMat: THREE.MeshBasicMaterial;
  radioGroup: THREE.Group;
  radioAntenna: THREE.Mesh;
  strobeRotor: THREE.Group;
  sirenCones: THREE.Group;
  strobeRedMat: THREE.MeshStandardMaterial;
  strobeBlueMat: THREE.MeshStandardMaterial;
  capacitor: THREE.Mesh;
  capCoreMat: THREE.MeshStandardMaterial;
  arcBar: THREE.Mesh;
  chargeOrbGroup: THREE.Group;
  orbCoreMat: THREE.MeshBasicMaterial;
  orbHaloMat: THREE.MeshBasicMaterial;
  sparkRing1: THREE.Mesh;
  sparkRing2: THREE.Mesh;
}

interface GuardDressType {
  lockdown?: { radioHitboxOffset?: readonly [number, number, number] };
}

/**
 * Deterministic pose summary shared by BOTH rendered bones (`poseGuard`) and
 * hitscan weakpoint transforms (`computeGuardUpperPartMatrix`).
 */
export function computeGuardPose(zombie: Pick<GuardPoseTarget, 'guardPoseState' | 'state'>): GuardPoseState {
  const state = zombie.guardPoseState ?? zombie.state ?? 'chasing';
  let upperRotX = -0.06;
  let upperRotY = 0;
  let upperRotZ = 0;

  if (state === 'shortCircuit' || state === 'sabotageStun') {
    upperRotX = 0.24;
  } else if (state === 'taserWindup') {
    upperRotX = -0.14;
    upperRotY = -0.22;
  } else if (state === 'chargeTelegraph') {
    upperRotX = 0.16;
    upperRotY = -0.28;
  } else if (state === 'charging') {
    upperRotX = -0.38;
    upperRotY = 0.14;
  } else if (state === 'crashed') {
    upperRotX = -0.52;
  } else if (state === 'lockdownCall') {
    upperRotX = 0.08;
    upperRotY = 0.16;
  }
  return { state, upperRotX, upperRotY, upperRotZ };
}

/**
 * Compute world matrix of a part mounted on Kettle's `upper` bone (shoulder
 * radio or raised taser capacitor) matching `zombieModel.js` + `poseGuard`.
 */
export function computeGuardUpperPartMatrix(
  zombie: GuardPoseTarget,
  baseY: number,
  offset: readonly [number, number, number],
  outWorld: THREE.Matrix4,
): THREE.Matrix4 {
  const pose = computeGuardPose(zombie);
  const ms = zombie.type.modelScale ?? { width: 1, height: 1 };
  const [ox, oy, oz] = offset;

  _euler.set(0, zombie.yaw, 0, 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(zombie.position.x, baseY, zombie.position.z);
  _scale.set(1, 1, 1);
  _rootMat.compose(_pos, _quat, _scale);

  _scaleMat.makeScale(ms.width, ms.height, ms.width);

  _euler.set(pose.upperRotX, pose.upperRotY, pose.upperRotZ, 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(0, HIP_Y, 0);
  _scale.set(1, 1, 1);
  _upperMat.compose(_pos, _quat, _scale);

  _partMat.makeTranslation(ox, oy, oz);
  outWorld.copy(_rootMat).multiply(_scaleMat).multiply(_upperMat).multiply(_partMat);
  return outWorld;
}

/**
 * Build a standalone knockable cap + aviators group (used both on Kettle's head
 * and spawned airborne when headshots knock his headgear flying).
 */
export function buildGuardHeadgear({ materials = null }: { materials?: THREE.Material[] | null } = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = 'guardHeadgear';

  const capNavy = new THREE.MeshStandardMaterial({ color: 0x1d2b42, roughness: 0.55, flatShading: true });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x11131a, roughness: 0.2, metalness: 0.3 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6c152, roughness: 0.32, metalness: 0.65 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0d1522, roughness: 0.12, metalness: 0.8 });
  const patchTex = getPatchTex();
  const crestMat = new THREE.MeshStandardMaterial({
    color: patchTex ? 0xffffff : 0xe6c152,
    map: patchTex ?? null,
    roughness: 0.35,
    transparent: Boolean(patchTex),
  });
  materials?.push(capNavy, visorMat, goldMat, lensMat, crestMat);

  // Peaked officer's cap crown + band + glossy bill + brass crest
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.185, 0.12, 10), capNavy);
  crown.position.set(0, 0.38, 0.01);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.042, 10), visorMat);
  band.position.set(0, 0.31, 0.01);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.194, 0.194, 0.014, 10), goldMat);
  cord.position.set(0, 0.305, 0.01);
  const bill = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.18), visorMat);
  bill.position.set(0, 0.285, -0.18);
  bill.rotation.x = 0.12;
  const crest = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.095), crestMat);
  crest.position.set(0, 0.37, -0.195);
  crest.rotation.y = Math.PI;
  group.add(crown, band, cord, bill, crest);

  // 1986 Aviator sunglasses (twin dark lenses + thin gold bridge)
  const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.068, 0.022), lensMat);
  leftLens.position.set(-0.072, 0.195, -0.175);
  const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.068, 0.022), lensMat);
  rightLens.position.set(0.072, 0.195, -0.175);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.024), goldMat);
  bridge.position.set(0, 0.215, -0.176);
  group.add(leftLens, rightLens, bridge);

  return group;
}

export function dressGuard(
  type: GuardDressType,
  { upper, neck, arms, materials = null }: {
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    materials?: THREE.Material[] | null;
  },
): GuardRig {
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x181a22, roughness: 0.58, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xaab4c2, roughness: 0.32, metalness: 0.72 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.44, metalness: 0.52, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6c152, roughness: 0.32, metalness: 0.65 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.65, flatShading: true });
  const patchTex = getPatchTex();
  const badgeTex = getBadgeTex();
  const patchMat = new THREE.MeshStandardMaterial({
    color: patchTex ? 0xffffff : 0xe6c152, map: patchTex ?? null, roughness: 0.5, transparent: Boolean(patchTex),
  });
  const badgeMat = new THREE.MeshStandardMaterial({
    color: badgeTex ? 0xffffff : 0xe6c152, map: badgeTex ?? null, roughness: 0.3, metalness: 0.5, transparent: Boolean(badgeTex),
  });
  const strobeRedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b4d, emissive: 0xff2238, emissiveIntensity: 0.4, roughness: 0.2,
  });
  const strobeBlueMat = new THREE.MeshStandardMaterial({
    color: 0x3ea8ff, emissive: 0x1e88ff, emissiveIntensity: 0.4, roughness: 0.2,
  });
  const sirenRedConeMat = new THREE.MeshBasicMaterial({
    color: 0xff3b4d, opacity: 0.22, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const sirenBlueConeMat = new THREE.MeshBasicMaterial({
    color: 0x3ea8ff, opacity: 0.22, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const capCoreMat = new THREE.MeshStandardMaterial({
    color: 0x8ef7ff, emissive: 0x38d8ff, emissiveIntensity: 0.55, roughness: 0.18,
  });
  const orbCoreMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.95 });
  const orbHaloMat = new THREE.MeshBasicMaterial({ color: 0x56f0ff, transparent: true, opacity: 0.48, depthWrite: false });
  const arcMat = new THREE.MeshBasicMaterial({ color: 0xe6ffff, transparent: true, opacity: 0.92 });
  const whistleMat = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  materials?.push(
    leatherMat, steelMat, darkMetalMat, brassMat, tieMat,
    patchMat, badgeMat, strobeRedMat, strobeBlueMat, sirenRedConeMat, sirenBlueConeMat,
    capCoreMat, orbCoreMat, orbHaloMat, arcMat, whistleMat,
  );

  // Duty belt + brass buckle + dark tie + brass chest star badge
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.085, 0.32), leatherMat);
  belt.position.set(0, 0.12, 0);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.068, 0.03), brassMat);
  buckle.position.set(0, 0.12, -0.165);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.30, 0.025), tieMat);
  tie.position.set(0, 0.38, -0.145);
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.115), badgeMat);
  badge.position.set(-0.12, 0.44, -0.155);
  badge.rotation.y = Math.PI;
  upper.add(belt, buckle, tie, badge);

  // GALLERIA SECURITY shoulder patches on both arms
  const patchGeo = new THREE.PlaneGeometry(0.10, 0.11);
  const leftPatch = new THREE.Mesh(patchGeo, patchMat);
  leftPatch.position.set(-0.082, -0.06, 0);
  leftPatch.rotation.y = -Math.PI * 0.5;
  arms[0].shoulder.add(leftPatch);
  const rightPatch = new THREE.Mesh(patchGeo, patchMat);
  rightPatch.position.set(0.082, -0.06, 0);
  rightPatch.rotation.y = Math.PI * 0.5;
  arms[1].shoulder.add(rightPatch);

  // Silver handcuffs hanging on right hip + heavy black Maglite flashlight on left hip
  const cuffGeo = new THREE.TorusGeometry(0.042, 0.008, 6, 12);
  const cuff1 = new THREE.Mesh(cuffGeo, steelMat);
  cuff1.position.set(0.25, 0.06, -0.04);
  cuff1.rotation.y = Math.PI * 0.5;
  const cuff2 = new THREE.Mesh(cuffGeo, steelMat);
  cuff2.position.set(0.25, 0.03, 0.03);
  cuff2.rotation.y = Math.PI * 0.4;
  const flashlight = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.24, 8), darkMetalMat);
  flashlight.position.set(-0.255, 0.05, -0.02);
  flashlight.rotation.x = 0.22;
  const flashHead = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 8), steelMat);
  flashHead.position.set(-0.255, -0.06, -0.045);
  flashHead.rotation.x = 0.22;
  upper.add(cuff1, cuff2, flashlight, flashHead);

  // Knockable peaked officer's cap + aviator sunglasses on neck + whistle shock-ring
  const headgear = buildGuardHeadgear({ materials });
  neck.add(headgear);
  const whistleRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.22, 18), whistleMat);
  whistleRing.position.set(0, 0.12, -0.22);
  whistleRing.visible = false;
  neck.add(whistleRing);

  // Oversized 1980s brick walkie-talkie + whip antenna + spinning red/blue patrol strobe + sweeping siren cones
  const radioOff = type.lockdown?.radioHitboxOffset ?? [0.20, 0.42, -0.18];
  const radioGroup = new THREE.Group();
  radioGroup.name = 'guardShoulderRadio';
  radioGroup.position.set(radioOff[0], radioOff[1], radioOff[2]);
  const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.09), darkMetalMat);
  const radioGrille = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.096), leatherMat);
  radioGrille.position.set(0, 0.03, 0);
  const radioAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.30, 6), steelMat);
  radioAntenna.position.set(0.04, 0.24, 0);
  radioGroup.add(radioBody, radioGrille, radioAntenna);

  // Dual-lens rotating red/blue shoulder strobe beacon + volumetric sweeping cop-car light cones
  const strobeRotor = new THREE.Group();
  strobeRotor.name = 'guardStrobeRotor';
  strobeRotor.position.set(-0.02, 0.16, 0);
  const strobeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.04, 10), darkMetalMat);
  const redLens = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.062, 0.095, 10, 1, false, 0, Math.PI), strobeRedMat);
  redLens.position.y = 0.06;
  const blueLens = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.062, 0.095, 10, 1, false, Math.PI, Math.PI), strobeBlueMat);
  blueLens.position.y = 0.06;
  const sirenConeGeo = new THREE.ConeGeometry(0.55, 2.2, 12, 1, true);
  const redCone = new THREE.Mesh(sirenConeGeo, sirenRedConeMat);
  redCone.rotation.z = Math.PI * 0.5;
  redCone.position.set(1.12, 0.06, 0);
  const blueCone = new THREE.Mesh(sirenConeGeo, sirenBlueConeMat);
  blueCone.rotation.z = -Math.PI * 0.5;
  blueCone.position.set(-1.12, 0.06, 0);
  const sirenCones = new THREE.Group();
  sirenCones.add(redCone, blueCone);
  sirenCones.visible = false;
  strobeRotor.add(strobeBase, redLens, blueLens, sirenCones);
  radioGroup.add(strobeRotor);
  upper.add(radioGroup);

  // Sculpted crackling Taser-Baton in right hand (arms[1].elbow)
  const batonGroup = new THREE.Group();
  batonGroup.name = 'guardTaserBaton';
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.56, 10), leatherMat);
  shaft.rotation.x = Math.PI * 0.5;
  shaft.position.set(0, 0, -0.32);
  const guardRing = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.035, 10), darkMetalMat);
  guardRing.rotation.x = Math.PI * 0.5;
  guardRing.position.set(0, 0, -0.14);
  // Glowing cyan Taser Capacitor Core (flares bright during taserWindup — the shootable interrupt target!)
  const capacitor = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.20, 10), capCoreMat);
  capacitor.rotation.x = Math.PI * 0.5;
  capacitor.position.set(0, 0, -0.44);
  // Twin metallic stun prongs at the tip
  const prongGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.11, 6);
  const prongL = new THREE.Mesh(prongGeo, steelMat);
  prongL.rotation.x = Math.PI * 0.5;
  prongL.position.set(-0.038, 0, -0.62);
  const prongR = new THREE.Mesh(prongGeo, steelMat);
  prongR.rotation.x = Math.PI * 0.5;
  prongR.position.set(0.038, 0, -0.62);
  // Electric arc bar crackling between the prongs
  const arcBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.022), arcMat);
  arcBar.position.set(0, 0, -0.66);
  // Big unmistakable swelling 3D Electric Charge Orb + twin rotating spark rings during taserWindup!
  const chargeOrbGroup = new THREE.Group();
  chargeOrbGroup.name = 'guardTaserChargeOrb';
  chargeOrbGroup.position.set(0, 0, -0.68);
  chargeOrbGroup.visible = false;
  const orbCore = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), orbCoreMat);
  const orbHalo = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), orbHaloMat);
  const sparkRing1 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 6, 16), orbCoreMat);
  const sparkRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.015, 6, 16), orbHaloMat);
  sparkRing2.rotation.x = Math.PI * 0.5;
  chargeOrbGroup.add(orbCore, orbHalo, sparkRing1, sparkRing2);

  batonGroup.add(shaft, guardRing, capacitor, prongL, prongR, arcBar, chargeOrbGroup);
  arms[1].elbow.add(batonGroup);

  return {
    headgear,
    whistleRing,
    whistleMat,
    radioGroup,
    radioAntenna,
    strobeRotor,
    sirenCones,
    strobeRedMat,
    strobeBlueMat,
    capacitor,
    capCoreMat,
    arcBar,
    chargeOrbGroup,
    orbCoreMat,
    orbHaloMat,
    sparkRing1,
    sparkRing2,
  };
}

export function poseGuard(
  zombie: Zombie | GuardPoseTarget,
  rig: GuardRig | null | undefined,
  { upper, neck, arms }: { upper: THREE.Group; neck: THREE.Group; arms: readonly ArmJoints[] },
  walkPhase: number,
  clock = 0,
): void {
  const z = zombie as GuardPoseTarget;
  const pose = computeGuardPose(z);
  const { state, upperRotX, upperRotY, upperRotZ } = pose;

  upper.rotation.set(upperRotX, upperRotY, upperRotZ);

  if (rig?.headgear) {
    rig.headgear.visible = !z.guardHatPopped;
  }

  if (state === 'shortCircuit' || state === 'sabotageStun') {
    // High-frequency electrocuted convulsion!
    const j1 = Math.sin(clock * 46);
    const j2 = Math.cos(clock * 58);
    upper.rotation.x += j1 * 0.14;
    upper.rotation.z += j2 * 0.18;
    neck.rotation.x = -0.25 + j2 * 0.18;
    neck.rotation.z = j1 * 0.22;
    arms[0].shoulder.rotation.set(-1.35 + j1 * 0.35, 0.35, 0.55 + j2 * 0.2);
    arms[0].elbow.rotation.x = 0.6;
    arms[1].shoulder.rotation.set(-1.45 - j2 * 0.35, -0.35, -0.55 - j1 * 0.2);
    arms[1].elbow.rotation.x = 0.5;
  } else if (state === 'taserWindup') {
    // Two-handed braced aim holding the glowing Taser Capacitor forward
    neck.rotation.x = 0.08;
    arms[1].shoulder.rotation.set(-1.42, 0.12, -0.06);
    arms[1].elbow.rotation.x = 0.12;
    arms[0].shoulder.rotation.set(-1.28, -0.38, 0.22);
    arms[0].elbow.rotation.x = 0.45;
  } else if (state === 'chargeTelegraph') {
    // Whistle blast + baton cocked back
    neck.rotation.x = -0.14;
    arms[0].shoulder.rotation.set(-1.35, 0.35, 0.25);
    arms[0].elbow.rotation.x = 1.15;
    arms[1].shoulder.rotation.set(-1.75, -0.25, -0.22);
    arms[1].elbow.rotation.x = 0.28;
  } else if (state === 'charging') {
    neck.rotation.x = 0.24;
    arms[1].shoulder.rotation.set(-1.35, 0.08, -0.08);
    arms[1].elbow.rotation.x = 0.12;
    arms[0].shoulder.rotation.set(0.35, 0, 0.22);
    arms[0].elbow.rotation.x = 0.35;
  } else if (state === 'crashed') {
    neck.rotation.x = 0.38;
    arms[0].shoulder.rotation.set(-0.35, 0, 0.32);
    arms[0].elbow.rotation.x = 0.45;
    arms[1].shoulder.rotation.set(-0.42, 0.18, -0.25);
    arms[1].elbow.rotation.x = 0.35;
  } else if (state === 'lockdownCall') {
    neck.rotation.x = 0.1;
    arms[0].shoulder.rotation.set(-1.35, -0.45, 0.18);
    arms[0].elbow.rotation.x = 1.05;
    arms[1].shoulder.rotation.set(-0.75, 0.12, -0.12);
    arms[1].elbow.rotation.x = 0.35;
  } else {
    // Authoritative patrol stride
    const sway = Math.sin(walkPhase * 0.9) * 0.12;
    neck.rotation.x = 0.04;
    arms[1].shoulder.rotation.set(-0.72 + sway * 0.5, 0.1, -0.1);
    arms[1].elbow.rotation.x = 0.36;
    arms[0].shoulder.rotation.set(-0.28 - sway, 0, 0.12);
    arms[0].elbow.rotation.x = 0.28;
  }

  // Animate shoulder strobe, sweeping siren light cones & whistle telegraph pulse
  if (rig?.whistleRing) {
    const whistling = state === 'chargeTelegraph';
    rig.whistleRing.visible = whistling;
    if (whistling) {
      const p = (clock * 4.2) % 1;
      const s = 0.7 + p * 1.9;
      rig.whistleRing.scale.set(s, s, 1);
      rig.whistleMat.opacity = (1 - p) * 0.9;
    }
  }
  if (rig?.strobeRotor) {
    const broken = Boolean(z.guardRadioBroken);
    const alert = Boolean(z.guardLockdownActive);
    const enraged = Boolean(z.enraged);
    if (rig.radioAntenna) rig.radioAntenna.visible = !broken;
    if (rig.sirenCones) rig.sirenCones.visible = !broken && (alert || enraged);
    if (broken) {
      rig.strobeRedMat.emissiveIntensity = 0.05;
      rig.strobeBlueMat.emissiveIntensity = 0.05;
    } else if (alert || enraged) {
      rig.strobeRotor.rotation.y = clock * (alert ? 14 : 9);
      const pulse = 0.5 + 0.5 * Math.sin(clock * 22);
      rig.strobeRedMat.emissiveIntensity = 0.8 + pulse * 1.6;
      rig.strobeBlueMat.emissiveIntensity = 0.8 + (1 - pulse) * 1.6;
    } else {
      rig.strobeRotor.rotation.y = clock * 2.4;
      rig.strobeRedMat.emissiveIntensity = 0.25;
      rig.strobeBlueMat.emissiveIntensity = 0.25;
    }
  }

  // Animate taser capacitor flare, swelling 3D charge orb & prong arc
  if (rig?.capacitor && rig?.arcBar) {
    const chargingShot = state === 'taserWindup';
    const shocked = state === 'shortCircuit';
    const hot = chargingShot || state === 'charging' || state === 'chargeTelegraph';
    const pulse = 0.5 + 0.5 * Math.sin(clock * 32);
    const chargeProg = z.guardTaserProgress ?? 0;
    if (rig.chargeOrbGroup) {
      rig.chargeOrbGroup.visible = chargingShot;
      if (chargingShot) {
        const orbScale = 0.45 + 0.85 * chargeProg + 0.12 * pulse;
        rig.chargeOrbGroup.scale.setScalar(orbScale);
        rig.sparkRing1.rotation.x = clock * 14;
        rig.sparkRing1.rotation.y = clock * 10;
        rig.sparkRing2.rotation.y = -clock * 16;
        rig.sparkRing2.rotation.z = clock * 12;
        const peaking = chargeProg > 0.72;
        rig.orbCoreMat.color.setHex(peaking ? 0xfff4b0 : 0xeaffff);
        rig.orbHaloMat.color.setHex(peaking ? 0xffe14d : 0x56f0ff);
      }
    }
    if (chargingShot) {
      const s = 1.3 + 0.3 * pulse;
      rig.capacitor.scale.set(s, 1.2, s);
      rig.capCoreMat.color.setHex(chargeProg > 0.72 ? 0xfff2a8 : 0xe8ffff);
      rig.capCoreMat.emissive.setHex(chargeProg > 0.72 ? 0xffd23f : 0x56f0ff);
      rig.capCoreMat.emissiveIntensity = 1.6 + pulse * 1.0;
    } else if (shocked) {
      rig.capacitor.scale.set(1.15, 1, 1.15);
      rig.capCoreMat.color.setHex(0xffe14d);
      rig.capCoreMat.emissive.setHex(0xff9f2e);
      rig.capCoreMat.emissiveIntensity = 1.4 * pulse;
    } else {
      rig.capacitor.scale.set(1, 1, 1);
      rig.capCoreMat.color.setHex(0x8ef7ff);
      rig.capCoreMat.emissive.setHex(0x38d8ff);
      rig.capCoreMat.emissiveIntensity = hot ? 0.95 : 0.35;
    }
    rig.arcBar.visible = hot || shocked;
    if (rig.arcBar.visible) {
      rig.arcBar.rotation.z = Math.sin(clock * 60) * 0.45;
      rig.arcBar.scale.set(1, 0.7 + pulse * 0.9, 1);
    }
  }
}
