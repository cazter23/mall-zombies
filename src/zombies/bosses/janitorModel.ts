import * as THREE from 'three';
import { createNameBadgeTexture, createPressureGaugeTexture } from './janitorArt.ts';
import type { PaintMarker } from '../shopperBake.ts';
import type { ArmJoints, ModelBlockFn } from '../zombieModel.ts';
import type { Zombie } from '../zombie.ts';

const HIP_Y = 0.8; // matches SHAPE.hipY in zombieModel.js
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const ease = (t: number): number => t * t * (3 - 2 * t);

let _badgeTex: THREE.CanvasTexture | null | undefined = undefined;
let _gaugeTex: THREE.CanvasTexture | null | undefined = undefined;
function getBadgeTex(): THREE.CanvasTexture | null {
  if (_badgeTex === undefined) _badgeTex = createNameBadgeTexture();
  return _badgeTex;
}
function getGaugeTex(): THREE.CanvasTexture | null {
  if (_gaugeTex === undefined) _gaugeTex = createPressureGaugeTexture();
  return _gaugeTex;
}

const _rootMat = new THREE.Matrix4();
const _fallMat = new THREE.Matrix4();
const _upperMat = new THREE.Matrix4();
const _tankMat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

interface JanitorPiece {
  color: number;
  size: [number, number, number];
  at: [number, number, number];
  tilt?: number;
}

interface JanitorTankConfig {
  size?: readonly number[];
  offset: readonly number[];
}

interface JanitorPoseData {
  attackState?: string;
  elapsed?: number;
  duration?: number;
  fallSide?: number;
  fallSeconds?: number;
  getUpSeconds?: number;
  recoveryCause?: string;
}

export interface JanitorPoseSummary {
  state: string;
  elapsed: number;
  duration: number;
  ratio: number;
  fallSide: number;
  fallRotX: number;
  fallRotZ: number;
  fallOffsetY: number;
  upperRotX: number;
  upperRotY: number;
  upperRotZ: number;
}

export interface JanitorPoseTarget {
  janitorPoseState?: JanitorPoseData | null;
  janitorAttackState?: string | null;
  janitorTankState?: string | null;
  janitorTankRatio?: number;
  yaw: number;
  position: { x: number; y: number; z: number };
  horizontalSpeed: number;
  speed: number;
  type: { modelScale?: { width: number; height: number }; tank: JanitorTankConfig };
}

export interface JanitorDressType {
  uniform?: readonly JanitorPiece[];
  cap?: readonly JanitorPiece[];
  tank?: JanitorTankConfig;
}

export interface JanitorRig {
  tankGroup: THREE.Group;
  tankGlow: THREE.Group;
  tankCrack: THREE.Group;
  tankMat: THREE.MeshStandardMaterial;
  tankBubbles: THREE.Mesh[];
  heldBucket: THREE.Group;
}

/**
 * Deterministic pose summary shared by BOTH rendered bones (`poseJanitor`) and
 * hitscan tank/body transforms (`syncTankHitbox`), so render and collision
 * agree on fixed ticks and interpolated frames.
 */
export function computeJanitorPose(zombie: Pick<JanitorPoseTarget, 'janitorPoseState' | 'janitorAttackState'>): JanitorPoseSummary {
  const p = zombie.janitorPoseState;
  const state = p?.attackState ?? zombie.janitorAttackState ?? 'approach';
  const elapsed = p?.elapsed ?? 0;
  const duration = Math.max(0.01, p?.duration ?? 1);
  const ratio = clamp01(elapsed / duration);
  const fallSide = p?.fallSide ?? 1; // +1 = falls onto left side exposing right-shoulder tank upward

  let fallRotX = 0;
  let fallRotZ = 0;
  let fallOffsetY = 0;
  let upperRotX = -0.1;
  let upperRotY = 0;
  let upperRotZ = 0;

  if (state === 'bucketWindup') {
    const r = ease(ratio);
    upperRotX = 0.28 * r;
    upperRotY = -0.22 * r;
  } else if (state === 'bucketFlight') {
    const r = ease(Math.min(1, ratio * 1.8));
    upperRotX = 0.28 - 0.56 * r;
    upperRotY = -0.22 + 0.32 * r;
  } else if (state === 'rushTrack') {
    upperRotX = -0.24;
    upperRotY = -0.14;
  } else if (state === 'rushLocked') {
    upperRotX = 0.18;
    upperRotY = -0.26;
  } else if (state === 'rushing') {
    upperRotX = -0.48;
    upperRotY = 0.12;
  } else if (state === 'skidding') {
    // Leaning hard backward, heels dug in, losing balance.
    const wobble = Math.sin(elapsed * 26) * 0.14;
    upperRotX = 0.42;
    upperRotZ = wobble;
  } else if (state === 'down') {
    const fallDur = p?.fallSeconds ?? 0.25;
    const getUpDur = p?.getUpSeconds ?? 0.45;
    const downLeft = Math.max(0, duration - elapsed);
    let k = 1;
    if (elapsed < fallDur) k = ease(clamp01(elapsed / Math.max(0.01, fallDur)));
    else if (downLeft < getUpDur) k = ease(clamp01(downLeft / Math.max(0.01, getUpDur)));
    // Sideways roll onto his left hip (+Z roll in -Z facing frame lifts his +X right-shoulder tank upward).
    fallRotZ = fallSide * k * (Math.PI * 0.46);
    fallRotX = k * 0.14;
    fallOffsetY = k * 0.22;
    upperRotX = -0.12 * k;
    upperRotY = Math.sin(elapsed * 4.5) * 0.08 * k;
  } else if (state === 'sweepWindup') {
    const r = ease(ratio);
    upperRotX = -0.08;
    upperRotY = -0.82 * r;
  } else if (state === 'sweeping') {
    const r = ease(ratio);
    upperRotX = -0.22;
    upperRotY = -0.82 + 1.75 * r;
  } else if (state === 'waveWindup') {
    const r = ease(ratio);
    upperRotX = 0.3 * r;
    upperRotY = 0;
  } else if (state === 'waveActive') {
    upperRotX = -0.46;
    upperRotY = 0;
  } else if (state === 'recovery') {
    const cause = p?.recoveryCause ?? 'dry';
    if (cause === 'dry') {
      upperRotX = -0.58;
      upperRotY = 0.06 * Math.sin(elapsed * 4);
    } else if (cause === 'tankStagger') {
      upperRotX = 0.32 * Math.sin(ratio * Math.PI);
      upperRotZ = -0.22 * Math.sin(ratio * Math.PI);
    } else if (cause === 'abort') {
      upperRotX = 0.22 * Math.sin(ratio * Math.PI);
      upperRotZ = 0.18 * Math.sin(elapsed * 14);
    } else {
      upperRotX = -0.34;
    }
  } else if (state === 'refill') {
    upperRotX = -0.18;
    upperRotY = -0.25 * Math.sin(ratio * Math.PI);
  } else if (state === 'phaseShift') {
    upperRotX = 0.2 * Math.sin(ratio * Math.PI);
    upperRotY = 0.3 * Math.sin(ratio * Math.PI * 2);
  }

  return { state, elapsed, duration, ratio, fallSide, fallRotX, fallRotZ, fallOffsetY, upperRotX, upperRotY, upperRotZ };
}

/**
 * Compute world matrix of Murray's shoulder bleach tank from the exact same bone
 * hierarchy as `zombieModel.js` + `poseJanitor`, using the current tick pose.
 */
export function computeJanitorTankWorldMatrix(zombie: JanitorPoseTarget, baseY: number, outWorld: THREE.Matrix4): THREE.Matrix4 {
  const tankCfg = zombie.type.tank;
  const pose = computeJanitorPose(zombie);
  const ms = zombie.type.modelScale ?? { width: 1, height: 1 };
  const [ox, oy, oz] = tankCfg.offset;

  // root: position (x, baseY, z), rotation Y = yaw
  _euler.set(0, zombie.yaw, 0, 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(zombie.position.x, baseY, zombie.position.z);
  _scale.set(1, 1, 1);
  _rootMat.compose(_pos, _quat, _scale);

  // fall: offset Y, rotation (fallRotX, 0, fallRotZ), scale (width, height, width)
  _euler.set(pose.fallRotX, 0, pose.fallRotZ, 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(0, pose.fallOffsetY, 0);
  _scale.set(ms.width, ms.height, ms.width);
  _fallMat.compose(_pos, _quat, _scale);

  // upper: position (0, HIP_Y, 0), rotation (upperRotX, upperRotY, upperRotZ)
  _euler.set(pose.upperRotX, pose.upperRotY, pose.upperRotZ, 'XYZ');
  _quat.setFromEuler(_euler);
  _pos.set(0, HIP_Y, 0);
  _scale.set(1, 1, 1);
  _upperMat.compose(_pos, _quat, _scale);

  // tank mount on upper: position (ox, oy, oz)
  _tankMat.makeTranslation(ox, oy, oz);

  outWorld.copy(_rootMat).multiply(_fallMat).multiply(_upperMat).multiply(_tankMat);
  return outWorld;
}

// Mounted on the existing animated bones so the mop, bucket, and shoulder tank
// follow Murray through every state and sideways fall.
export function dressJanitor(
  type: JanitorDressType,
  { upper, neck, arms, mat, block, materials = null }: {
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    mat: (color: number) => THREE.Material | PaintMarker;
    block: ModelBlockFn;
    materials?: THREE.Material[] | null;
  },
): JanitorRig {
  function add(parent: THREE.Object3D, pieces: readonly JanitorPiece[] = []): void {
    for (const { color, size, at, tilt = 0 } of pieces) {
      const mesh = block(mat(color), ...size, ...at, parent);
      mesh.rotation.z = tilt;
    }
  }
  add(upper, type.uniform);
  add(neck, type.cap);

  // Custodial details on torso: readable "MURRAY" chest badge + brass hip key ring + rubber gloves.
  const badgeTex = getBadgeTex();
  const badgeMat = new THREE.MeshStandardMaterial({
    color: badgeTex ? 0xffffff : 0xffd23f,
    map: badgeTex ?? null,
    roughness: 0.45,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a73a, roughness: 0.32, metalness: 0.65 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf4c630, roughness: 0.42, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a424d, roughness: 0.46, metalness: 0.45, flatShading: true });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.72, flatShading: true });
  materials?.push(badgeMat, brassMat, gloveMat, steelMat, rubberMat);

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.018), badgeMat);
  badge.position.set(-0.115, 0.455, -0.145);
  upper.add(badge);

  // Brass custodial key ring + dangling keys on right hip
  const keyGroup = new THREE.Group();
  keyGroup.position.set(0.225, 0.13, -0.04);
  const keyRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 12), brassMat);
  keyRing.rotation.y = Math.PI * 0.5;
  keyGroup.add(keyRing);
  const keyOffsets = [-0.014, -0.004, 0.007, 0.017];
  for (let i = 0; i < keyOffsets.length; i++) {
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055 + (i % 2) * 0.012, 0.005), i % 2 ? brassMat : steelMat);
    key.position.set(0.004, -0.045, keyOffsets[i]);
    key.rotation.z = (i - 1.5) * 0.12;
    keyGroup.add(key);
  }
  upper.add(keyGroup);

  // Yellow rubber custodial dishwashing gloves on both forearms/hands
  const gloveCuffGeo = new THREE.CylinderGeometry(0.072, 0.064, 0.16, 10);
  for (const arm of arms) {
    const cuff = new THREE.Mesh(gloveCuffGeo, gloveMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.set(0, 0, -0.14);
    arm.elbow.add(cuff);
  }

  // Detailed industrial push-mop (cylindrical wooden handle, rubber grip, metal swivel, wide head + layered cotton fringe)
  const mopGroup = new THREE.Group();
  mopGroup.name = 'janitorPushMop';
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc28144, roughness: 0.65, flatShading: true });
  const mopYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c630, roughness: 0.45, flatShading: true });
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xe6e3cc, roughness: 0.85, flatShading: true });
  const wetTipMat = new THREE.MeshStandardMaterial({ color: 0x9cecf5, roughness: 0.25, emissive: 0x164a54, flatShading: true });
  materials?.push(woodMat, mopYellowMat, fringeMat, wetTipMat);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 1.12, 10), woodMat);
  handle.rotation.x = Math.PI * 0.5;
  handle.position.set(0, 0, -0.46);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), rubberMat);
  grip.rotation.x = Math.PI * 0.5;
  grip.position.set(0, 0, -0.06);
  const swivel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.10, 8), steelMat);
  swivel.rotation.x = Math.PI * 0.5;
  swivel.position.set(0, 0.01, -0.96);
  const mopBar = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.11), mopYellowMat);
  mopBar.position.set(0, 0, -1.01);
  const mopClamp = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.035, 0.125), rubberMat);
  mopClamp.position.set(0, 0.04, -1.01);
  mopGroup.add(handle, grip, swivel, mopBar, mopClamp);

  // Layered cylindrical cotton fringe tassels + soapy wet tips
  const tasselGeo = new THREE.CylinderGeometry(0.042, 0.056, 0.24, 7);
  const tipGeo = new THREE.SphereGeometry(0.052, 6, 5);
  for (let i = 0; i < 7; i++) {
    const x = -0.27 + i * 0.09;
    const tassel = new THREE.Mesh(tasselGeo, i % 2 === 0 ? fringeMat : wetTipMat);
    tassel.rotation.x = Math.PI * 0.5;
    tassel.rotation.z = (i - 3) * 0.04;
    tassel.position.set(x, -0.025, -1.12);
    const tip = new THREE.Mesh(tipGeo, i % 2 === 0 ? wetTipMat : fringeMat);
    tip.scale.set(1.0, 0.7, 1.15);
    tip.position.set(x, -0.035, -1.23);
    mopGroup.add(tassel, tip);
  }
  arms[1].elbow.add(mopGroup);

  // Twin-canister pressurized backpack Bleach Sprayer (replaces the flat cyan rectangle!)
  const tankCfg = type.tank;
  const [tw, th, td] = tankCfg?.size ?? [0.36, 0.54, 0.34];
  const [ox, oy, oz] = tankCfg?.offset ?? [0.22, 0.50, 0.24];
  const tankGroup = new THREE.Group();
  tankGroup.name = 'janitorBleachTankMount';
  tankGroup.position.set(ox, oy, oz);
  upper.add(tankGroup);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbff7ff, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false,
  });
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x4ae8ff, emissive: 0x1aa8c4, emissiveIntensity: 0.65, roughness: 0.2, transparent: true, opacity: 0.9,
  });
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: 0.85 });
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x252a33, roughness: 0.85, flatShading: true });
  const gaugeTex = getGaugeTex();
  const gaugeFaceMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: gaugeTex ?? null });
  materials?.push(glassMat, tankMat, bubbleMat, crackMat, gaugeFaceMat);

  // Backpack harness frame plate & metal retention straps
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.98, th * 0.88, 0.045), rubberMat);
  backPlate.position.set(0, 0, -td * 0.42);
  const topStrap = new THREE.Mesh(new THREE.BoxGeometry(tw * 1.04, 0.045, td * 0.72), steelMat);
  topStrap.position.set(0, th * 0.22, -0.02);
  const botStrap = new THREE.Mesh(new THREE.BoxGeometry(tw * 1.04, 0.045, td * 0.72), steelMat);
  botStrap.position.set(0, -th * 0.22, -0.02);
  tankGroup.add(backPlate, topStrap, botStrap);

  // Twin cylindrical canisters with rounded steel caps, translucent glass sleeves, and inner glowing liquid cores
  const cylR = Math.min(tw * 0.25, td * 0.36);
  const cylH = th * 0.76;
  const cylX = tw * 0.25;
  const capGeo = new THREE.CylinderGeometry(cylR * 1.08, cylR * 1.08, 0.055, 12);
  const glassGeo = new THREE.CylinderGeometry(cylR * 1.02, cylR * 1.02, cylH, 12);
  const fluidGeo = new THREE.CylinderGeometry(cylR * 0.86, cylR * 0.86, cylH * 0.92, 12);
  const crackGeo = new THREE.CylinderGeometry(cylR * 0.82, cylR * 0.78, cylH * 0.86, 8);

  const tankGlow = new THREE.Group();
  tankGlow.name = 'janitorBleachTankGlow';
  const tankCrack = new THREE.Group();
  tankCrack.name = 'janitorBleachTankCracked';
  tankCrack.visible = false;
  const tankBubbles: THREE.Mesh[] = [];

  for (const side of [-1, 1]) {
    const cx = side * cylX;
    const topCap = new THREE.Mesh(capGeo, steelMat);
    topCap.position.set(cx, cylH * 0.5 + 0.02, 0);
    const botCap = new THREE.Mesh(capGeo, steelMat);
    botCap.position.set(cx, -cylH * 0.5 - 0.02, 0);
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.position.set(cx, 0, 0);
    tankGroup.add(topCap, botCap, glass);

    const fluid = new THREE.Mesh(fluidGeo, tankMat);
    fluid.position.set(cx, 0, 0);
    tankGlow.add(fluid);

    const cracked = new THREE.Mesh(crackGeo, crackMat);
    cracked.position.set(cx, 0, 0);
    tankCrack.add(cracked);

    // Rising interior foam bubbles inside each canister
    for (let b = 0; b < 3; b++) {
      const bub = new THREE.Mesh(new THREE.SphereGeometry(0.016 + b * 0.005, 6, 5), bubbleMat);
      bub.position.set(cx + (b - 1) * 0.022, -cylH * 0.35 + b * 0.12, cylR * 0.35);
      bub.userData.baseX = bub.position.x;
      bub.userData.phase = (side > 0 ? 1.7 : 0) + b * 2.1;
      tankGlow.add(bub);
      tankBubbles.push(bub);
    }
  }
  tankGroup.add(tankGlow, tankCrack);

  // Top brass manifold bar + high-vis yellow relief cap + circular pressure gauge peeking over Murray's collarbone!
  const manifold = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, tw * 0.62, 8), brassMat);
  manifold.rotation.z = Math.PI * 0.5;
  manifold.position.set(0, cylH * 0.5 + 0.075, 0);
  const valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.09, 10), brassMat);
  valveStem.position.set(cylX * 0.7, cylH * 0.5 + 0.12, 0);
  const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), gloveMat);
  valveWheel.rotation.x = Math.PI * 0.5;
  valveWheel.position.set(cylX * 0.7, cylH * 0.5 + 0.165, 0);

  // Circular pressure dial facing forward (-Z) and back (+Z) so it reads from any angle
  const gaugeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.036, 14), brassMat);
  gaugeHousing.rotation.x = Math.PI * 0.5;
  gaugeHousing.position.set(-cylX * 0.55, cylH * 0.5 + 0.15, -0.02);
  const gaugeFront = new THREE.Mesh(new THREE.CircleGeometry(0.056, 14), gaugeFaceMat);
  gaugeFront.position.set(-cylX * 0.55, cylH * 0.5 + 0.15, -0.04);
  gaugeFront.rotation.y = Math.PI;
  const gaugeBack = new THREE.Mesh(new THREE.CircleGeometry(0.056, 14), gaugeFaceMat);
  gaugeBack.position.set(-cylX * 0.55, cylH * 0.5 + 0.15, 0.002);
  tankGroup.add(manifold, valveStem, valveWheel, gaugeHousing, gaugeFront, gaugeBack);

  // Coiled black rubber sprayer hose curving from bottom manifold down along his right hip
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cylX, -cylH * 0.5 - 0.02, 0.02),
    new THREE.Vector3(cylX + 0.08, -cylH * 0.68, -0.05),
    new THREE.Vector3(cylX + 0.04, -cylH * 0.72, -0.22),
    new THREE.Vector3(-0.02, -cylH * 0.55, -0.32),
  ]);
  const hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 12, 0.018, 6, false), rubberMat);
  tankGroup.add(hoseMesh);

  // Tapered custodial mop bucket + curved wire bail handle + side wringer + 3D foam suds puffs
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0xf09224, roughness: 0.48, flatShading: true });
  const bucketSudsMat = new THREE.MeshStandardMaterial({
    color: 0xdffcff, emissive: 0x3bc8de, emissiveIntensity: 0.4, roughness: 0.25, flatShading: true,
  });
  materials?.push(bucketMat, bucketSudsMat);
  const heldBucket = new THREE.Group();
  heldBucket.name = 'janitorHeldBucket';
  heldBucket.position.set(0.08, -0.04, -0.38);

  const bucketBody = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.145, 0.32, 14), bucketMat);
  const bucketRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 7, 16), rubberMat);
  bucketRim.rotation.x = Math.PI * 0.5;
  bucketRim.position.y = 0.16;
  const bucketBail = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.011, 6, 16, Math.PI), steelMat);
  bucketBail.position.y = 0.15;
  const wringer = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.16), steelMat);
  wringer.position.set(0.16, 0.15, 0);
  const wringerLever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6), gloveMat);
  wringerLever.position.set(0.22, 0.22, 0);
  wringerLever.rotation.z = -0.35;
  const bucketWater = new THREE.Mesh(new THREE.CircleGeometry(0.175, 14), bucketSudsMat);
  bucketWater.rotation.x = -Math.PI * 0.5;
  bucketWater.position.y = 0.145;
  heldBucket.add(bucketBody, bucketRim, bucketBail, wringer, wringerLever, bucketWater);

  // Bubbling 3D foam puffs brimming over the bucket rim
  const puffOffsets = [
    [-0.07, 0.17, 0.05, 0.068], [0.05, 0.18, -0.04, 0.075], [0.0, 0.19, 0.08, 0.058],
    [-0.09, 0.16, -0.06, 0.055], [0.09, 0.16, 0.06, 0.052],
  ];
  for (const [px, py, pz, pr] of puffOffsets) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 7, 6), bucketSudsMat);
    puff.position.set(px, py, pz);
    heldBucket.add(puff);
  }
  heldBucket.visible = false;
  arms[0].elbow.add(heldBucket);

  return { tankGroup, tankGlow, tankCrack, tankMat, tankBubbles, heldBucket };
}

/**
 * Distinct silhouettes for every Murray state:
 *  - approach: normal stride, mop held ready at his side (no Mop Guard shield)
 *  - bucketWindup / bucketFlight: left arm hoists bucket overhead, then heaves forward
 *  - rushTrack / rushLocked: crouched brace -> coiled back lock
 *  - rushing: deep forward scrub rush, mop thrust ahead
 *  - skidding: heels dug in, torso pitched back, legs flailing
 *  - down: sideways fall -> flattened struggle exposing shoulder tank -> push-up get-up
 *  - sweepWindup / sweeping: wide horizontal backswing -> full front arc
 *  - waveWindup / waveActive: mop raised vertically overhead -> heavy floor slam
 *  - recovery / refill / phaseShift: distinct readable recovery and reload poses
 */
export function poseJanitor(
  zombie: Zombie | JanitorPoseTarget,
  rig: JanitorRig | null | undefined,
  { fall, upper, neck, arms, legs }: {
    fall?: THREE.Group;
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    legs?: readonly THREE.Group[];
  },
  walkPhase: number,
  clock = 0,
): void {
  const z = zombie as JanitorPoseTarget;
  const pose = computeJanitorPose(z);
  const { state, elapsed, ratio, fallRotX, fallRotZ, fallOffsetY, upperRotX, upperRotY, upperRotZ } = pose;

  if (fall) {
    fall.rotation.x = fallRotX;
    fall.rotation.z = fallRotZ;
    fall.position.y = fallOffsetY;
  }
  upper.rotation.set(upperRotX, upperRotY, upperRotZ);

  if (rig?.heldBucket) {
    rig.heldBucket.visible = state === 'bucketWindup' || state === 'bucketFlight';
  }

  if (state === 'bucketWindup') {
    // Two-handed high overhead hoist of the bright caution-orange bucket.
    const r = ease(ratio);
    neck.rotation.x = -0.26 * r;
    arms[0].shoulder.rotation.set(-2.75 * r, 0.22, 0.18);
    arms[0].elbow.rotation.x = 0.18;
    arms[1].shoulder.rotation.set(-2.35 * r, -0.22, -0.18);
    arms[1].elbow.rotation.x = 0.28;
  } else if (state === 'bucketFlight') {
    const r = ease(Math.min(1, ratio * 1.8));
    neck.rotation.x = 0.20 * r;
    arms[0].shoulder.rotation.set(-2.75 + 2.15 * r, 0.1, 0.15);
    arms[0].elbow.rotation.x = 0.15;
    arms[1].shoulder.rotation.set(-2.35 + 1.85 * r, -0.15, -0.2);
    arms[1].elbow.rotation.x = 0.45;
  } else if (state === 'rushTrack') {
    neck.rotation.x = 0.14;
    arms[1].shoulder.rotation.set(-1.05, -0.22, -0.12);
    arms[1].elbow.rotation.x = 0.35;
    arms[0].shoulder.rotation.set(-0.85, 0.22, 0.18);
    arms[0].elbow.rotation.x = 0.45;
  } else if (state === 'rushLocked') {
    neck.rotation.x = -0.12;
    arms[1].shoulder.rotation.set(-1.65, -0.2, -0.18);
    arms[1].elbow.rotation.x = 0.22;
    arms[0].shoulder.rotation.set(-0.95, 0.24, 0.28);
    arms[0].elbow.rotation.x = 0.52;
  } else if (state === 'rushing') {
    neck.rotation.x = 0.28;
    arms[1].shoulder.rotation.set(-1.25, 0.08, -0.06);
    arms[1].elbow.rotation.x = 0.14;
    arms[0].shoulder.rotation.set(0.32, 0, 0.24);
    arms[0].elbow.rotation.x = 0.3;
  } else if (state === 'skidding') {
    neck.rotation.x = -0.25;
    const flail = Math.sin(elapsed * 28);
    arms[1].shoulder.rotation.set(-1.85 + flail * 0.28, 0.15, -0.35);
    arms[1].elbow.rotation.x = 0.2;
    arms[0].shoulder.rotation.set(-1.45 - flail * 0.32, -0.1, 0.48);
    arms[0].elbow.rotation.x = 0.25;
    if (legs) {
      legs[0].rotation.x = -0.55 + flail * 0.35;
      legs[1].rotation.x = -0.45 - flail * 0.35;
    }
  } else if (state === 'down') {
    const struggle = Math.sin(elapsed * 8.5);
    neck.rotation.x = 0.12 + struggle * 0.08;
    arms[0].shoulder.rotation.set(-0.55 + struggle * 0.2, 0.2, 0.55);
    arms[0].elbow.rotation.x = 0.55;
    arms[1].shoulder.rotation.set(-0.35 - struggle * 0.18, -0.15, -0.45);
    arms[1].elbow.rotation.x = 0.45;
    if (legs) {
      legs[0].rotation.x = 0.22 + struggle * 0.15;
      legs[1].rotation.x = -0.18 - struggle * 0.15;
    }
  } else if (state === 'sweepWindup') {
    const r = ease(ratio);
    neck.rotation.x = 0.05;
    arms[1].shoulder.rotation.set(-0.65, -0.95 * r, -0.45);
    arms[1].elbow.rotation.x = 0.2;
    arms[0].shoulder.rotation.set(-0.3, 0.1, 0.25);
    arms[0].elbow.rotation.x = 0.4;
  } else if (state === 'sweeping') {
    const r = ease(ratio);
    neck.rotation.x = 0.15;
    arms[1].shoulder.rotation.set(-0.85, -0.95 + 2.1 * r, -0.3);
    arms[1].elbow.rotation.x = 0.12;
    arms[0].shoulder.rotation.set(0.25, 0, 0.25);
    arms[0].elbow.rotation.x = 0.35;
  } else if (state === 'waveWindup') {
    // Distinct vertical mop raise overhead!
    const r = ease(ratio);
    neck.rotation.x = -0.28 * r;
    arms[1].shoulder.rotation.set(-2.75 * r, 0, -0.12);
    arms[1].elbow.rotation.x = 0.12;
    arms[0].shoulder.rotation.set(-2.45 * r, 0, 0.12);
    arms[0].elbow.rotation.x = 0.18;
  } else if (state === 'waveActive') {
    neck.rotation.x = 0.34;
    arms[1].shoulder.rotation.set(-0.45, 0, -0.08);
    arms[1].elbow.rotation.x = 0.15;
    arms[0].shoulder.rotation.set(-0.45, 0, 0.08);
    arms[0].elbow.rotation.x = 0.15;
  } else if (state === 'recovery') {
    neck.rotation.x = 0.36;
    arms[1].shoulder.rotation.set(-0.72, 0.16, -0.18);
    arms[1].elbow.rotation.x = 0.28;
    arms[0].shoulder.rotation.set(-0.45, 0, 0.28);
    arms[0].elbow.rotation.x = 0.55;
  } else if (state === 'refill') {
    neck.rotation.x = 0.1;
    // Left arm reaches up toward right-back shoulder tank to repressurize/swap
    arms[0].shoulder.rotation.set(-1.55, 0.45, 0.2);
    arms[0].elbow.rotation.x = 0.9;
    arms[1].shoulder.rotation.set(-0.4, -0.1, -0.2);
    arms[1].elbow.rotation.x = 0.5;
  } else if (state === 'phaseShift') {
    neck.rotation.x = -0.18;
    arms[0].shoulder.rotation.set(-1.7, 0.2, 0.35);
    arms[0].elbow.rotation.x = 0.35;
    arms[1].shoulder.rotation.set(-1.4, -0.2, -0.35);
    arms[1].elbow.rotation.x = 0.3;
  } else {
    // Approach: brisk stride with the wide yellow push-mop braced two-handed low across his front.
    const move = Math.min(1, zombie.horizontalSpeed / Math.max(0.1, zombie.speed || 1));
    const sway = Math.sin(walkPhase * 0.85) * (0.08 + 0.10 * move);
    upper.rotation.y += sway * 0.22;
    neck.rotation.x = 0.08;
    arms[1].shoulder.rotation.set(-0.78 + Math.cos(walkPhase * 0.85) * 0.10 * move, 0.24, -0.14);
    arms[1].elbow.rotation.x = 0.46;
    arms[0].shoulder.rotation.set(-0.72 - sway * 0.18, -0.26, 0.16);
    arms[0].elbow.rotation.x = 0.48;
  }

  // Tank visual state: steady ready glint (no fast distracting pulse), cracked when ruptured, smooth fill during refill.
  if (rig?.tankGlow && rig?.tankMat) {
    const tankState = z.janitorTankState ?? 'ready';
    const tankRatio = z.janitorTankRatio ?? 1;
    if (tankState === 'ruptured') {
      rig.tankGlow.visible = false;
      if (rig.tankCrack) rig.tankCrack.visible = true;
    } else if (tankState === 'refilling') {
      rig.tankGlow.visible = true;
      if (rig.tankCrack) rig.tankCrack.visible = false;
      rig.tankMat.color.setHex(0x3898a8);
      rig.tankMat.opacity = 0.25 + 0.55 * tankRatio;
      rig.tankGlow.scale.set(1, 0.2 + 0.8 * tankRatio, 1);
    } else {
      rig.tankGlow.visible = true;
      if (rig.tankCrack) rig.tankCrack.visible = false;
      const steady = 0.82 + 0.08 * Math.sin(clock * 2.2);
      rig.tankMat.color.setHex(0x4ae8ff);
      rig.tankMat.opacity = steady;
      rig.tankGlow.scale.set(1, 1, 1);
      if (rig.tankBubbles) {
        for (let i = 0; i < rig.tankBubbles.length; i++) {
          const b = rig.tankBubbles[i];
          const t = ((clock * 0.55 + b.userData.phase) % 1);
          b.position.y = -0.15 + t * 0.30;
          b.position.x = b.userData.baseX + Math.sin(clock * 3.5 + b.userData.phase) * 0.012;
        }
      }
    }
  }
}
