// =============================================================================
// MANAGER MODEL: 1986 power-suit executive visuals, deterministic poses, and
// sculpted rolling Dry-Erase Easel Whiteboard with 3 shootable KPI hinges for
// Dennis Fairweather (General Manager).
// =============================================================================

import * as THREE from 'three';
import {
  createWhiteboardTexture,
  createLapelPinTexture,
  createClipboardTexture,
  createMemoTexture,
} from './managerArt.ts';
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
const _up = new THREE.Vector3(0, 1, 0);

let _lapelTex: THREE.CanvasTexture | null | undefined = undefined;
let _clipboardTex: THREE.CanvasTexture | null | undefined = undefined;
let _memoTex: THREE.CanvasTexture | null | undefined = undefined;
function getLapelTex(): THREE.CanvasTexture | null {
  if (_lapelTex === undefined) _lapelTex = createLapelPinTexture();
  return _lapelTex;
}
function getClipboardTex(): THREE.CanvasTexture | null {
  if (_clipboardTex === undefined) _clipboardTex = createClipboardTexture();
  return _clipboardTex;
}
function getMemoTex(): THREE.CanvasTexture | null {
  if (_memoTex === undefined) _memoTex = createMemoTexture();
  return _memoTex;
}

export interface ManagerPoseState {
  state: string;
  upperRotX: number;
  upperRotY: number;
  upperRotZ: number;
}

export interface ManagerPoseTarget {
  managerPoseState?: string | null;
  state?: string | null;
  managerTetherCount?: number;
  yaw: number;
  position: { x: number; y: number; z: number };
  type: { modelScale?: { width: number; height: number } };
}

export interface ManagerRig {
  headsetGroup: THREE.Group;
  headsetLedMat: THREE.MeshStandardMaterial;
  clipboardGroup: THREE.Group;
  clipboardBeacon: THREE.Mesh;
  clipboardBeaconMat: THREE.MeshStandardMaterial;
  memoFan: THREE.Group;
}

export interface RollingWhiteboardHinge {
  group: THREE.Group;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  offset: readonly [number, number, number];
  alive: boolean;
}

export interface RollingWhiteboardHandle {
  root: THREE.Group;
  hinges: RollingWhiteboardHinge[];
  readonly visible: boolean;
  show(position: THREE.Vector3, yaw: number, activeMask?: readonly boolean[]): void;
  sync(position: THREE.Vector3, yaw: number, dt: number, clock?: number, activeMask?: readonly boolean[] | null): void;
  setHingeAlive(index: number, alive: boolean): void;
  getHingeWorldMatrix(index: number, outMat: THREE.Matrix4): THREE.Matrix4;
  shatter(): void;
  hide(): void;
  dispose(): void;
}

/** Local offsets of the 3 shootable red KPI magnet / easel-hinge weakpoints on the rolling whiteboard. */
export const WHITEBOARD_HINGE_OFFSETS: readonly [number, number, number][] = [
  [-0.64, 1.72, -0.07], // top-left easel clamp hinge
  [0.64, 1.72, -0.07],  // top-right easel clamp hinge
  [0.0, 1.02, -0.07],   // bottom-center KPI magnet lock
];

/**
 * Deterministic pose summary shared by BOTH rendered bones (`poseManager`) and
 * world-space attachment transforms (`computeManagerUpperPartMatrix`).
 */
export function computeManagerPose(zombie: Pick<ManagerPoseTarget, 'managerPoseState' | 'state'>): ManagerPoseState {
  const state = zombie.managerPoseState ?? zombie.state ?? 'chasing';
  let upperRotX = -0.05;
  let upperRotY = 0;
  let upperRotZ = 0;

  if (state === 'stunned') {
    upperRotX = 0.28;
  } else if (state === 'meeting') {
    upperRotX = 0.06;
    upperRotY = 0.14;
  } else if (state === 'memoWindup') {
    upperRotX = -0.10;
    upperRotY = -0.26;
  } else if (state === 'moraleShock') {
    upperRotX = 0.22;
    upperRotY = 0.12;
  }
  return { state, upperRotX, upperRotY, upperRotZ };
}

/**
 * Compute world matrix of a part mounted on Dennis's `upper` bone (e.g. his
 * clipboard tether beacon) matching `zombieModel.js` + `poseManager`.
 */
export function computeManagerUpperPartMatrix(
  zombie: ManagerPoseTarget,
  baseY: number,
  offset: readonly [number, number, number],
  outWorld: THREE.Matrix4,
): THREE.Matrix4 {
  const pose = computeManagerPose(zombie);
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
 * Dress Dennis Fairweather in a 1986 double-breasted power-suit with broad
 * shoulder pads, crimson power-tie, gold GENERAL MANAGER lapel pin, wired PA
 * headset with glowing mic LED, and mahogany clipboard with tether beacon.
 */
export function dressManager(
  type: unknown,
  { upper, neck, arms, materials = null }: {
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    materials?: THREE.Material[] | null;
  },
): ManagerRig {
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x3b3852, roughness: 0.62, flatShading: true });
  const lapelMat = new THREE.MeshStandardMaterial({ color: 0x2a273d, roughness: 0.56, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf7f0dc, roughness: 0.72, flatShading: true });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0xc82337, roughness: 0.48, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeac65b, roughness: 0.28, metalness: 0.72 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1a171c, roughness: 0.52, flatShading: true });
  const headsetMat = new THREE.MeshStandardMaterial({ color: 0x1c202a, roughness: 0.42, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xbec7d4, roughness: 0.28, metalness: 0.75 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5b32, roughness: 0.68, flatShading: true });
  const glassesMat = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.18, metalness: 0.65 });

  const lapelTex = getLapelTex();
  const lapelPinMat = new THREE.MeshStandardMaterial({
    color: lapelTex ? 0xffffff : 0xeac65b,
    map: lapelTex ?? null,
    roughness: 0.30,
    metalness: 0.55,
  });

  const clipTex = getClipboardTex();
  const padMat = new THREE.MeshStandardMaterial({
    color: clipTex ? 0xffffff : 0xfbf0b2,
    map: clipTex ?? null,
    roughness: 0.75,
  });

  const memoTex = getMemoTex();
  const memoMat = new THREE.MeshStandardMaterial({
    color: memoTex ? 0xffffff : 0xff4d5a,
    map: memoTex ?? null,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });

  const headsetLedMat = new THREE.MeshStandardMaterial({
    color: 0x4ef28a,
    emissive: 0x22d86a,
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });

  const clipboardBeaconMat = new THREE.MeshStandardMaterial({
    color: 0x6dff9c,
    emissive: 0x2ce878,
    emissiveIntensity: 0.5,
    roughness: 0.2,
  });

  materials?.push(
    suitMat, lapelMat, shirtMat, tieMat, goldMat, leatherMat, headsetMat,
    chromeMat, woodMat, glassesMat, lapelPinMat, padMat, memoMat,
    headsetLedMat, clipboardBeaconMat,
  );

  // Broad 1986 power-suit shoulder pads
  const padL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.085, 0.28), suitMat);
  padL.position.set(-0.24, 0.585, 0);
  padL.rotation.z = 0.08;
  const padR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.085, 0.28), suitMat);
  padR.position.set(0.24, 0.585, 0);
  padR.rotation.z = -0.08;

  // Crisp off-white dress shirt V-front + structured suit lapels
  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.028), shirtMat);
  shirtFront.position.set(0, 0.37, -0.132);
  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.38, 0.036), lapelMat);
  lapelL.position.set(-0.095, 0.38, -0.138);
  lapelL.rotation.z = -0.16;
  const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.38, 0.036), lapelMat);
  lapelR.position.set(0.095, 0.38, -0.138);
  lapelR.rotation.z = 0.16;

  // Crimson power-tie + Windsor knot + gold tie-bar
  const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.062, 0.036), tieMat);
  tieKnot.position.set(0, 0.535, -0.152);
  const tieBlade = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.32, 0.026), tieMat);
  tieBlade.position.set(0, 0.345, -0.155);
  const tieBar = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.016, 0.032), goldMat);
  tieBar.position.set(0, 0.38, -0.162);

  // Double-breasted gold suit buttons + executive leather belt & buckle + pocket square
  const btnGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8);
  btnGeo.rotateX(Math.PI * 0.5);
  const btn1 = new THREE.Mesh(btnGeo, goldMat);
  btn1.position.set(-0.065, 0.24, -0.152);
  const btn2 = new THREE.Mesh(btnGeo, goldMat);
  btn2.position.set(0.065, 0.24, -0.152);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.075, 0.30), leatherMat);
  belt.position.set(0, 0.11, 0);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.058, 0.028), goldMat);
  buckle.position.set(0, 0.11, -0.156);
  const pocketSq = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.032, 0.018), shirtMat);
  pocketSq.position.set(0.14, 0.45, -0.148);
  pocketSq.rotation.z = -0.14;

  // Gold GENERAL MANAGER lapel pin on left chest
  const lapelPin = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.072, 0.022), lapelPinMat);
  lapelPin.position.set(-0.135, 0.445, -0.156);

  upper.add(
    padL, padR, shirtFront, lapelL, lapelR,
    tieKnot, tieBlade, tieBar, btn1, btn2, belt, buckle, pocketSq, lapelPin,
  );

  // Power-suit jacket sleeves & white dress cuffs on both forearms
  const cuffGeo = new THREE.BoxGeometry(0.142, 0.142, 0.24);
  const shirtCuffGeo = new THREE.BoxGeometry(0.132, 0.132, 0.045);
  for (const arm of arms) {
    const sleeve = new THREE.Mesh(cuffGeo, suitMat);
    sleeve.position.set(0, 0, -0.12);
    const shirtCuff = new THREE.Mesh(shirtCuffGeo, shirtMat);
    shirtCuff.position.set(0, 0, -0.255);
    arm.elbow.add(sleeve, shirtCuff);
  }

  // Wired PA Headset + executive glasses on `neck`
  const headsetGroup = new THREE.Group();
  headsetGroup.name = 'managerPaHeadset';
  const bandTop = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.026, 0.042), headsetMat);
  bandTop.position.set(0, 0.355, 0.01);
  const bandLeft = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.042), headsetMat);
  bandLeft.position.set(-0.172, 0.27, 0.01);
  const bandRight = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.18, 0.042), headsetMat);
  bandRight.position.set(0.172, 0.27, 0.01);
  const earcup = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.045, 10), headsetMat);
  earcup.rotation.z = Math.PI * 0.5;
  earcup.position.set(-0.185, 0.18, 0.01);
  const earTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.050, 10), chromeMat);
  earTrim.rotation.z = Math.PI * 0.5;
  earTrim.position.set(-0.185, 0.18, 0.01);
  const boomArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), chromeMat);
  boomArm.rotation.x = Math.PI * 0.5;
  boomArm.rotation.z = 0.24;
  boomArm.position.set(-0.145, 0.125, -0.105);
  const micTip = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), headsetMat);
  micTip.position.set(-0.095, 0.11, -0.205);
  const headsetLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), headsetLedMat);
  headsetLed.position.set(-0.208, 0.205, -0.015);
  // Wired PA cord running down the left collar
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 6), headsetMat);
  cord.position.set(-0.16, 0.06, 0.02);

  // 1986 gold-rimmed executive glasses
  const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.058, 0.018), glassesMat);
  lensL.position.set(-0.068, 0.195, -0.168);
  const lensR = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.058, 0.018), glassesMat);
  lensR.position.set(0.068, 0.195, -0.168);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.020), goldMat);
  bridge.position.set(0, 0.212, -0.169);

  headsetGroup.add(bandTop, bandLeft, bandRight, earcup, earTrim, boomArm, micTip, headsetLed, cord, lensL, lensR, bridge);
  neck.add(headsetGroup);

  // Mahogany Clipboard + legal pad + glowing green telemetry beacon in right hand (`arms[1].elbow`)
  const clipboardGroup = new THREE.Group();
  clipboardGroup.name = 'managerClipboard';
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.40, 0.036), woodMat);
  board.position.set(0, -0.08, -0.27);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.33), padMat);
  pad.position.set(0, -0.09, -0.292);
  pad.rotation.y = Math.PI;
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.048, 0.036), chromeMat);
  clip.position.set(0, 0.095, -0.285);
  const clipboardBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), clipboardBeaconMat);
  clipboardBeacon.position.set(0, 0.145, -0.285);
  clipboardGroup.add(board, pad, clip, clipboardBeacon);
  arms[1].elbow.add(clipboardGroup);

  // Fan of red FINAL WARNING memos held in left hand (`arms[0].elbow`), visible during `memoWindup`
  const memoFan = new THREE.Group();
  memoFan.name = 'managerMemoFan';
  memoFan.position.set(0, -0.02, -0.34);
  memoFan.visible = false;
  const fanGeo = new THREE.PlaneGeometry(0.22, 0.28);
  for (let i = -1; i <= 1; i++) {
    const sheet = new THREE.Mesh(fanGeo, memoMat);
    sheet.position.set(i * 0.075, Math.abs(i) * -0.02, -Math.abs(i) * 0.015);
    sheet.rotation.z = -i * 0.28;
    sheet.rotation.x = -0.35;
    memoFan.add(sheet);
  }
  arms[0].elbow.add(memoFan);

  return {
    headsetGroup,
    headsetLedMat,
    clipboardGroup,
    clipboardBeacon,
    clipboardBeaconMat,
    memoFan,
  };
}

/**
 * Pose Dennis Fairweather every rendered frame from his deterministic boss state.
 */
export function poseManager(
  zombie: Zombie | ManagerPoseTarget,
  rig: ManagerRig | null | undefined,
  { upper, neck, arms }: { upper: THREE.Group; neck: THREE.Group; arms: readonly ArmJoints[] },
  walkPhase: number,
  clock = 0,
): void {
  const z = zombie as ManagerPoseTarget;
  const pose = computeManagerPose(z);
  const { state, upperRotX, upperRotY, upperRotZ } = pose;

  upper.rotation.set(upperRotX, upperRotY, upperRotZ);

  if (state === 'stunned') {
    const sway = Math.sin(clock * 14) * 0.10;
    upper.rotation.z += sway;
    neck.rotation.x = 0.28;
    neck.rotation.z = -sway * 1.2;
    arms[0].shoulder.rotation.set(-0.45, 0.22, 0.45);
    arms[0].elbow.rotation.x = 0.55;
    arms[1].shoulder.rotation.set(-0.35, -0.22, -0.45);
    arms[1].elbow.rotation.x = 0.50;
  } else if (state === 'moraleShock') {
    const j = Math.sin(clock * 32) * 0.09;
    upper.rotation.z += j;
    neck.rotation.x = -0.18;
    arms[0].shoulder.rotation.set(-1.15, 0.25, 0.38);
    arms[0].elbow.rotation.x = 0.65;
    arms[1].shoulder.rotation.set(-1.10, -0.25, -0.32);
    arms[1].elbow.rotation.x = 0.45;
  } else if (state === 'meeting') {
    // Authoritative presentation stance behind the wheeled whiteboard
    const gesture = Math.sin(clock * 4.5) * 0.14;
    neck.rotation.x = 0.05;
    arms[0].shoulder.rotation.set(-0.95 + gesture, -0.22, 0.24);
    arms[0].elbow.rotation.x = 0.35;
    arms[1].shoulder.rotation.set(-0.85, 0.18, -0.14);
    arms[1].elbow.rotation.x = 0.48;
  } else if (state === 'memoWindup') {
    // Left arm cocked wide fanning red FINAL WARNING memos; right arm braced
    const quiver = Math.sin(clock * 28) * 0.06;
    neck.rotation.x = 0.04;
    arms[0].shoulder.rotation.set(-1.35, 0.55 + quiver, 0.32);
    arms[0].elbow.rotation.x = 0.25;
    arms[1].shoulder.rotation.set(-0.65, -0.20, -0.15);
    arms[1].elbow.rotation.x = 0.45;
  } else {
    // Executive power-stride carrying clipboard
    const swing = Math.sin(walkPhase * 0.9) * 0.16;
    neck.rotation.x = 0.02;
    arms[0].shoulder.rotation.set(-0.26 - swing, 0, 0.12);
    arms[0].elbow.rotation.x = 0.32;
    arms[1].shoulder.rotation.set(-0.68 + swing * 0.4, 0.12, -0.10);
    arms[1].elbow.rotation.x = 0.44;
  }

  if (rig?.memoFan) {
    rig.memoFan.visible = state === 'memoWindup';
    if (state === 'memoWindup') {
      rig.memoFan.rotation.z = Math.sin(clock * 24) * 0.14;
    }
  }

  if (rig?.headsetLedMat) {
    const hot = state === 'meeting' || state === 'memoWindup';
    const pulse = 0.5 + 0.5 * Math.sin(clock * (hot ? 18 : 5));
    if (state === 'stunned' || state === 'moraleShock') {
      rig.headsetLedMat.color.setHex(0xff5d6c);
      rig.headsetLedMat.emissive.setHex(0xff2238);
      rig.headsetLedMat.emissiveIntensity = 0.5 + pulse * 1.4;
    } else if (hot) {
      rig.headsetLedMat.color.setHex(0xffe14d);
      rig.headsetLedMat.emissive.setHex(0xffb82e);
      rig.headsetLedMat.emissiveIntensity = 0.9 + pulse * 1.2;
    } else {
      rig.headsetLedMat.color.setHex(0x4ef28a);
      rig.headsetLedMat.emissive.setHex(0x22d86a);
      rig.headsetLedMat.emissiveIntensity = 0.4 + pulse * 0.5;
    }
  }

  if (rig?.clipboardBeacon && rig?.clipboardBeaconMat) {
    const linked = (z.managerTetherCount ?? 0) > 0;
    const pulse = 0.5 + 0.5 * Math.sin(clock * (linked ? 12 : 4));
    rig.clipboardBeacon.rotation.y = clock * (linked ? 5.5 : 1.5);
    const s = linked ? 1.15 + 0.3 * pulse : 0.72;
    rig.clipboardBeacon.scale.setScalar(s);
    rig.clipboardBeaconMat.emissiveIntensity = linked ? 1.2 + pulse * 1.1 : 0.25;
  }
}

/**
 * Sculpted rolling 1986 Dry-Erase Easel Whiteboard wheeled directly in front of
 * Dennis during Mandatory Meeting, fitted with 3 glowing red shootable KPI
 * magnet / easel-hinge weakpoints.
 */
export function createRollingWhiteboard(scene: THREE.Scene | null | undefined, cfg: { frontDistance?: number } = {}): RollingWhiteboardHandle {
  const frontDistance = cfg.frontDistance ?? 1.08;
  const root = new THREE.Group();
  root.name = 'managerWhiteboard';
  root.userData.dynamic = true;
  root.visible = false;

  const pivot = new THREE.Group();
  pivot.name = 'managerWhiteboardPivot';
  root.add(pivot);

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { ownedGeometries.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { ownedMaterials.push(m); return m; };

  const boardTex = createWhiteboardTexture();
  const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6c7785, roughness: 0.38, metalness: 0.65 }));
  const legMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.45, metalness: 0.55 }));
  const wheelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: 0.72 }));
  const backMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd0d5dc, roughness: 0.55 }));
  const faceMat = trackMat(new THREE.MeshStandardMaterial({
    color: boardTex ? 0xffffff : 0xf4eedc,
    map: boardTex ?? null,
    roughness: 0.26,
  }));
  const redMarkerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd62839, roughness: 0.45 }));
  const blueMarkerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }));
  const eraserMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.8 }));

  // Board panel (front face at -Z facing the player when board matches Dennis's yaw)
  const boardMats = [frameMat, frameMat, frameMat, frameMat, backMat, faceMat];
  const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.96, 0.065)), boardMats);
  panel.position.set(0, 1.38, 0);
  pivot.add(panel);

  // Brushed aluminum perimeter frame bars
  const topBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.06, 0.095)), frameMat);
  topBar.position.set(0, 1.88, 0);
  const botBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.06, 0.14)), frameMat);
  botBar.position.set(0, 0.88, -0.02);
  const leftPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 1.76, 0.085)), legMat);
  leftPost.position.set(-0.74, 0.94, 0);
  const rightPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 1.76, 0.085)), legMat);
  rightPost.position.set(0.74, 0.94, 0);
  const crossBrace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.055, 0.055)), legMat);
  crossBrace.position.set(0, 0.34, 0);

  // Rolling T-feet + 4 caster wheels
  const footGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.07, 0.56));
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 10));
  wheelGeo.rotateZ(Math.PI * 0.5);
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(footGeo, legMat);
    foot.position.set(side * 0.74, 0.10, 0);
    pivot.add(foot);
    for (const wz of [-0.22, 0.22]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(side * 0.74, 0.055, wz);
      pivot.add(wheel);
    }
  }

  // Dry-erase markers & felt eraser sitting on the bottom tray
  const markerGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8));
  markerGeo.rotateZ(Math.PI * 0.5);
  const mRed = new THREE.Mesh(markerGeo, redMarkerMat);
  mRed.position.set(-0.36, 0.925, -0.06);
  const mBlue = new THREE.Mesh(markerGeo, blueMarkerMat);
  mBlue.position.set(-0.14, 0.925, -0.06);
  const eraser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.045, 0.055)), eraserMat);
  eraser.position.set(0.32, 0.93, -0.06);

  pivot.add(topBar, botBar, leftPost, rightPost, crossBrace, mRed, mBlue, eraser);

  // 3 shootable red KPI magnet / easel-hinge weakpoints on the front face
  const hingeRingGeo = trackGeo(new THREE.TorusGeometry(0.115, 0.022, 8, 18));
  const hingeCoreGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.092, 0.075, 12));
  hingeCoreGeo.rotateX(Math.PI * 0.5);
  const hingeCapGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.11, 0.085));

  const hinges = WHITEBOARD_HINGE_OFFSETS.map((offset, idx) => {
    const g = new THREE.Group();
    g.name = `managerKpiHinge_${idx}`;
    g.position.set(offset[0], offset[1], offset[2]);
    const coreMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xff3b4d,
      emissive: 0xff2238,
      emissiveIntensity: 1.35,
      roughness: 0.22,
    }));
    const ringMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xffe14d,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
    }));
    const housing = new THREE.Mesh(idx < 2 ? hingeCapGeo : hingeCoreGeo, coreMat);
    const ring = new THREE.Mesh(hingeRingGeo, ringMat);
    ring.position.z = -0.032;
    g.add(housing, ring);
    pivot.add(g);
    return { group: g, ring, coreMat, ringMat, offset, alive: true };
  });

  scene?.add(root);

  let shatterTimer = 0;
  const shatterDuration = 0.45;
  const _off = new THREE.Vector3();
  const _hMat = new THREE.Matrix4();

  function placeInFront(position: THREE.Vector3, yaw: number): void {
    _off.set(0, 0, -frontDistance).applyAxisAngle(_up, yaw);
    root.position.copy(position).add(_off);
    root.rotation.y = yaw;
  }

  return {
    root,
    hinges,
    get visible() { return root.visible; },
    show(position: THREE.Vector3, yaw: number, activeMask: readonly boolean[] = [true, true, true]): void {
      shatterTimer = 0;
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);
      placeInFront(position, yaw);
      hinges.forEach((h, i) => {
        h.alive = Boolean(activeMask[i]);
        h.group.visible = h.alive;
      });
      root.visible = true;
    },
    sync(position: THREE.Vector3, yaw: number, dt: number, clock = 0, activeMask: readonly boolean[] | null = null): void {
      if (shatterTimer > 0) {
        shatterTimer = Math.max(0, shatterTimer - dt);
        const t = 1 - shatterTimer / shatterDuration;
        pivot.rotation.x = -t * t * (Math.PI * 0.48);
        pivot.position.y = Math.sin(t * Math.PI) * 0.14;
        if (shatterTimer <= 1e-9) root.visible = false;
        return;
      }
      if (!root.visible) return;
      placeInFront(position, yaw);
      let aliveCount = 0;
      for (let i = 0; i < hinges.length; i++) {
        if (activeMask) {
          hinges[i].alive = Boolean(activeMask[i]);
          hinges[i].group.visible = hinges[i].alive;
        }
        if (hinges[i].alive) aliveCount += 1;
      }
      const speed = aliveCount === 1 ? 18 : aliveCount === 2 ? 12 : 8;
      const pulse = 0.5 + 0.5 * Math.sin(clock * speed);
      for (const h of hinges) {
        if (!h.alive) continue;
        const s = 0.92 + 0.24 * pulse;
        h.ring.scale.set(s, s, 1);
        h.coreMat.emissiveIntensity = 1.0 + 1.2 * pulse;
      }
    },
    setHingeAlive(index: number, alive: boolean): void {
      const h = hinges[index];
      if (!h) return;
      h.alive = Boolean(alive);
      h.group.visible = h.alive;
    },
    getHingeWorldMatrix(index: number, outMat: THREE.Matrix4): THREE.Matrix4 {
      const h = hinges[index];
      if (!h) return outMat.identity();
      _euler.set(0, root.rotation.y, 0, 'XYZ');
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _rootMat.compose(root.position, _quat, _scale);
      _hMat.makeTranslation(h.offset[0], h.offset[1], h.offset[2]);
      outMat.copy(_rootMat).multiply(_hMat);
      return outMat;
    },
    shatter() {
      if (!root.visible) return;
      for (const h of hinges) {
        h.alive = false;
        h.group.visible = false;
      }
      shatterTimer = shatterDuration;
    },
    hide() {
      shatterTimer = 0;
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);
      root.visible = false;
    },
    dispose() {
      root.removeFromParent();
      for (const g of ownedGeometries) g.dispose();
      for (const m of ownedMaterials) m.dispose();
      boardTex?.dispose?.();
    },
  };
}
