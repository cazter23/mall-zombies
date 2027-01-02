// =============================================================================
// LAST CUSTOMER MODEL: 1986 retail-boss visuals and poses for Lorraine Pruitt
// (The Last Customer) — Sunday-best twinset, towering sculpted permed hair,
// giant swinging quilted purse, trailing 10-foot procedural receipt banner
// ("FINAL SALE · NO REFUNDS · 1986"), chrome-trimmed overflowing shopping cart,
// and glowing golden "STAMP RETURNED" Speechless beacon.
// =============================================================================

import * as THREE from 'three';
import { lastCustomerLook } from '../../config/lastCustomerLook.ts';
import {
  createReceiptBannerTexture,
  createSaleBoxTexture,
  createStampReturnedTexture,
} from './lastCustomerArt.ts';
import type { PaintMarker } from '../shopperBake.ts';
import type { ArmJoints, ModelBlockFn } from '../zombieModel.ts';
import type { Zombie } from '../zombie.ts';

let _receiptTex: THREE.CanvasTexture | null | undefined = undefined;
let _stampTex: THREE.CanvasTexture | null | undefined = undefined;
let _saleBoxTexA: THREE.CanvasTexture | null | undefined = undefined;
let _saleBoxTexB: THREE.CanvasTexture | null | undefined = undefined;

function getReceiptTex(): THREE.CanvasTexture | null {
  if (_receiptTex === undefined) _receiptTex = createReceiptBannerTexture();
  return _receiptTex;
}
function getStampTex(): THREE.CanvasTexture | null {
  if (_stampTex === undefined) _stampTex = createStampReturnedTexture();
  return _stampTex;
}
function getSaleBoxTexA(): THREE.CanvasTexture | null {
  if (_saleBoxTexA === undefined) _saleBoxTexA = createSaleBoxTexture('50% OFF', '#d92d3a');
  return _saleBoxTexA;
}
function getSaleBoxTexB(): THREE.CanvasTexture | null {
  if (_saleBoxTexB === undefined) _saleBoxTexB = createSaleBoxTexture('FINAL SALE', '#b02a72');
  return _saleBoxTexB;
}

const colorTable = lastCustomerLook.colors as Record<string, number>;

type MakeMatOpts =
  | { basic: true; params: THREE.MeshBasicMaterialParameters }
  | { basic?: false; params: THREE.MeshStandardMaterialParameters };

export interface LastCustomerRig {
  mouth: THREE.Mesh;
  speechless: number;
  clock: number;
  purseGroup: THREE.Group;
  purseGlowMat: THREE.Material | PaintMarker;
  receiptBanner: THREE.Group;
  receiptSegments: THREE.Group[];
  cartArmorPlate: THREE.Mesh | null;
  returnBeacon: THREE.Group;
  beaconHalo: THREE.Mesh;
}

interface LastCustomerZombieState {
  state: string;
  stateTime: number;
  isAlive: boolean;
  horizontalSpeed?: number;
  type?: { speed?: number };
  lorrainePoseState?: string | null;
  lorrainePurseProgress?: number;
  lorraineCartArmored?: boolean;
}

export function dressLastCustomer({
  upper, neck, arms, mat, block, ownedGeometry, materials = null, cart = null,
}: {
  upper: THREE.Group;
  neck: THREE.Group;
  arms: readonly ArmJoints[];
  mat: (color: number) => THREE.Material | PaintMarker;
  block: ModelBlockFn;
  ownedGeometry: THREE.BufferGeometry[];
  materials?: THREE.Material[] | null;
  cart?: THREE.Group | null;
}): LastCustomerRig {
  const cfg = lastCustomerLook;
  const bones: Record<string, THREE.Object3D> = {
    upper, head: neck, leftArm: arms[0].shoulder, rightArm: arms[1].shoulder,
    leftForearm: arms[0].elbow, rightForearm: arms[1].elbow,
  };

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    ownedGeometry.push(geo);
    return geo;
  };

  // When zombieModel.js passes `materials`, create bespoke metallic/emissive/textured materials;
  // otherwise fall back cleanly to `mat(fallbackColor)` so every material is still disposed.
  const makeMat = (opts: MakeMatOpts, fallbackColor: number): THREE.Material | PaintMarker => {
    if (!materials) return mat(fallbackColor);
    const m = opts.basic
      ? new THREE.MeshBasicMaterial(opts.params)
      : new THREE.MeshStandardMaterial(opts.params);
    materials.push(m);
    return m;
  };

  // Base twinset, pearls, glasses, and perm from lastCustomerLook
  const sphere = trackGeo(new THREE.SphereGeometry(...cfg.primitives.sphere));
  for (const part of cfg.parts) {
    const [pw, ph, pd] = part.size;
    const [px, py, pz] = part.at;
    const mesh = block(mat(colorTable[part.color]), pw, ph, pd, px, py, pz, bones[part.bone], part.shape === 'sphere' ? sphere : undefined);
    if (part.rotation) mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
  }

  // Towering 1986 salon-permed bouffant crown + gold hair comb accent on `neck`
  const permCrownGroup = new THREE.Group();
  permCrownGroup.name = 'lorrainePermCrown';
  const permMat = mat(cfg.colors.perm);
  const permShadeMat = mat(cfg.colors.permShade);
  const goldMat = makeMat({
    params: { color: 0xf2c94c, roughness: 0.28, metalness: 0.72 },
  }, cfg.colors.gold);

  const curlGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 6));
  const crownPuffs: [number, number, number, number, number, number, THREE.Material | PaintMarker][] = [
    [0, 0.52, -0.02, 1.35, 1.15, 1.25, permMat],
    [-0.13, 0.49, -0.04, 1.05, 1.0, 1.05, permMat],
    [0.13, 0.49, -0.04, 1.05, 1.0, 1.05, permMat],
    [-0.15, 0.44, 0.08, 1.0, 1.05, 1.0, permShadeMat],
    [0.15, 0.44, 0.08, 1.0, 1.05, 1.0, permShadeMat],
    [0, 0.56, 0.05, 1.15, 0.95, 1.1, permMat],
  ];
  for (const [x, y, z, sx, sy, sz, m] of crownPuffs) {
    const puff = new THREE.Mesh(curlGeo, m as THREE.Material);
    puff.position.set(x, y, z);
    puff.scale.set(sx, sy, sz);
    permCrownGroup.add(puff);
  }
  const hairComb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.032, 0.035)), goldMat as THREE.Material);
  hairComb.position.set(0.11, 0.46, -0.11);
  hairComb.rotation.set(0.15, -0.35, -0.25);
  permCrownGroup.add(hairComb);
  neck.add(permCrownGroup);

  // Agape mouth (shown while Speechless)
  const { color, size, at } = cfg.mouth;
  const mouth = block(mat(colorTable[color]), size[0], size[1], size[2], at[0], at[1], at[2], neck);
  mouth.name = 'lorraineMouth';
  mouth.visible = false;

  // Giant swinging quilted purse mounted on right forearm (arms[1].elbow)
  const purseGroup = new THREE.Group();
  purseGroup.name = 'lorrainePurse';
  purseGroup.position.set(0.06, -0.04, -0.26);

  const purseLeatherMat = makeMat({
    params: { color: 0x73264a, roughness: 0.48, flatShading: true },
  }, 0x73264a) as THREE.Material;
  const purseGlowMat = makeMat({
    params: { color: 0xffd23f, emissive: 0xffb82e, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.65 },
  }, cfg.colors.gold) as THREE.Material;
  const saleTagMat = makeMat({
    params: { color: 0xd92d3a, roughness: 0.45 },
  }, 0xd92d3a) as THREE.Material;

  const strap = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.10, 0.018, 6, 12, Math.PI)), purseLeatherMat);
  strap.position.set(0, -0.02, 0);
  const purseBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.26, 0.16)), purseLeatherMat);
  purseBody.position.set(0, -0.18, 0);
  const purseFlap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.33, 0.09, 0.17)), purseLeatherMat);
  purseFlap.position.set(0, -0.09, 0);
  const purseClasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.06, 0.185)), purseGlowMat);
  purseClasp.position.set(0, -0.14, 0);
  const purseTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.025, 0.175)), purseGlowMat);
  purseTrim.position.set(0, -0.29, 0);
  const hangTag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.10, 0.014)), saleTagMat);
  hangTag.position.set(0.18, -0.16, 0);
  hangTag.rotation.z = -0.28;
  purseGroup.add(strap, purseBody, purseFlap, purseClasp, purseTrim, hangTag);
  arms[1].elbow.add(purseGroup);

  // Trailing 10-foot (~3.0 m) procedural CanvasTexture receipt banner articulated in 5 segments
  const receiptBanner = new THREE.Group();
  receiptBanner.name = 'lorraineReceiptBanner';
  receiptBanner.position.set(0.16, 0.42, 0.18);

  const receiptTex = getReceiptTex();
  const receiptMat = makeMat({
    params: {
      color: receiptTex ? 0xffffff : 0xfbf6ea,
      map: receiptTex ?? null,
      roughness: 0.72,
      side: THREE.DoubleSide,
    },
  }, 0xfbf6ea) as THREE.Material;

  const segCount = 5;
  const segLen = 0.60; // 5 * 0.60m = 3.0m (~10 feet)
  const segWidth = 0.24;
  const receiptSegments: THREE.Group[] = [];
  let parentNode: THREE.Group = receiptBanner;
  for (let i = 0; i < segCount; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0, i === 0 ? 0 : 0, i === 0 ? 0 : segLen);
    const segGeo = trackGeo(new THREE.PlaneGeometry(segWidth, segLen));
    // Slice UVs vertically so the single 256x1024 receipt texture flows seamlessly down all 5 segments
    const uv = segGeo.attributes.uv;
    const vTop = 1 - i / segCount;
    const vBot = 1 - (i + 1) / segCount;
    uv.setXY(0, 0, vTop);
    uv.setXY(1, 1, vTop);
    uv.setXY(2, 0, vBot);
    uv.setXY(3, 1, vBot);
    uv.needsUpdate = true;

    const strip = new THREE.Mesh(segGeo, receiptMat);
    strip.rotation.x = -Math.PI * 0.5;
    strip.position.set(0, 0, segLen * 0.5);
    pivot.add(strip);
    parentNode.add(pivot);
    receiptSegments.push(pivot);
    parentNode = pivot;
  }
  upper.add(receiptBanner);

  // Chrome Shopping Cart upgrades + overflowing painted sale boxes (when `cart` is supplied)
  let cartArmorPlate: THREE.Mesh | null = null;
  if (cart) {
    const chromeMat = makeMat({
      params: { color: 0xe6ecf2, roughness: 0.18, metalness: 0.88 },
    }, 0xdce2e8) as THREE.Material;
    const boxTexA = getSaleBoxTexA();
    const boxTexB = getSaleBoxTexB();
    const saleBoxMatA = makeMat({
      params: { color: boxTexA ? 0xffffff : 0xd92d3a, map: boxTexA ?? null, roughness: 0.55 },
    }, 0xd92d3a) as THREE.Material;
    const saleBoxMatB = makeMat({
      params: { color: boxTexB ? 0xffffff : 0xf284ca, map: boxTexB ?? null, roughness: 0.55 },
    }, 0xf284ca) as THREE.Material;
    const armorGlowMat = makeMat({
      params: { color: 0xffd23f, emissive: 0xff9f2e, emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.72 },
    }, cfg.colors.gold) as THREE.Material;

    const noseZ = cart.userData.noseZ ?? -1.18;
    // Polished chrome cow-catcher bumper bar (kept flush with noseZ so bounds.min.z stays intact)
    const chromeBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.58, 10)), chromeMat);
    chromeBar.rotation.z = Math.PI * 0.5;
    chromeBar.position.set(0, 0.52, noseZ + 0.02);
    // Front gold armored placard ("EXPRESS LANE" frontal shield cue)
    cartArmorPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.22, 0.03)), armorGlowMat);
    cartArmorPlate.name = 'lorraineCartShield';
    cartArmorPlate.position.set(0, 0.74, noseZ + 0.02);
    // Extra painted sale boxes overflowing the top of the basket
    const saleBoxA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.22, 0.22)), saleBoxMatA);
    saleBoxA.position.set(-0.14, 1.04, -0.76);
    saleBoxA.rotation.set(0.12, 0.24, -0.14);
    const saleBoxB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.18, 0.20)), saleBoxMatB);
    saleBoxB.position.set(0.10, 1.02, -0.62);
    saleBoxB.rotation.set(-0.1, -0.28, 0.12);
    cart.add(chromeBar, cartArmorPlate, saleBoxA, saleBoxB);
  }

  // Glowing golden "STAMP RETURNED" Speechless climax beacon floating above her head
  const returnBeacon = new THREE.Group();
  returnBeacon.name = 'lorraineReturnBeacon';
  returnBeacon.position.set(0, 1.38, 0);
  returnBeacon.visible = false;

  const stampTex = getStampTex();
  const beaconSignMat = makeMat({
    basic: true,
    params: {
      color: stampTex ? 0xffffff : 0xffd23f,
      map: stampTex ?? null,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      toneMapped: false,
    },
  }, cfg.colors.gold) as THREE.Material;
  const beaconHaloMat = makeMat({
    basic: true,
    params: {
      color: 0xffd23f,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    },
  }, cfg.colors.gold) as THREE.Material;
  const beaconBeamMat = makeMat({
    basic: true,
    params: {
      color: 0xffe885,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    },
  }, cfg.colors.gold) as THREE.Material;

  const signGeo = trackGeo(new THREE.PlaneGeometry(0.84, 0.42));
  const signFront = new THREE.Mesh(signGeo, beaconSignMat);
  signFront.position.set(0, 0.24, 0);
  const signCross = new THREE.Mesh(signGeo, beaconSignMat);
  signCross.position.set(0, 0.24, 0);
  signCross.rotation.y = Math.PI * 0.5;
  const beaconHalo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.36, 0.032, 8, 24)), beaconHaloMat);
  beaconHalo.rotation.x = Math.PI * 0.5;
  const beaconBeam = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 1.5, 12, 1, true)), beaconBeamMat);
  beaconBeam.position.set(0, -0.35, 0);
  returnBeacon.add(signFront, signCross, beaconHalo, beaconBeam);
  upper.add(returnBeacon);

  return {
    mouth,
    speechless: 0,
    clock: 0,
    purseGroup,
    purseGlowMat,
    receiptBanner,
    receiptSegments,
    cartArmorPlate,
    returnBeacon,
    beaconHalo,
  };
}

const ease = (t: number): number => t * t * (3 - 2 * t);

// Called every frame while she is alive and not mid-swing, after the trolley pose has put her hands on the handle.
// Preserves the exact Speechless easing, adds trailing receipt flutter, giant purse slam, wall-crash flail,
// and the pulsing golden "STAMP RETURNED" beacon.
export function poseLastCustomer(
  zombie: Zombie | LastCustomerZombieState,
  rig: LastCustomerRig,
  { upper, neck, arms, cart = null }: {
    upper: THREE.Group;
    neck: THREE.Group;
    arms: readonly ArmJoints[];
    cart?: THREE.Group | null;
  },
  frameTime: number,
  clock = 0,
): void {
  const z = zombie as LastCustomerZombieState;
  rig.clock += frameTime;
  const t = clock || rig.clock;
  const cfg = lastCustomerLook.speechless;
  const poseState = z.lorrainePoseState ?? z.state ?? 'chasing';

  // 1) Speechless easing (exact arm/neck/mouth targets preserved for closing-time tests)
  const target = z.state === 'speechless' ? 1 : 0;
  const step = frameTime / cfg.easeSeconds;
  rig.speechless = target ? Math.min(1, rig.speechless + step) : Math.max(0, rig.speechless - step);
  rig.mouth.visible = rig.speechless > 0.5;
  const w = ease(rig.speechless);

  if (w > 0) {
    const lerp = THREE.MathUtils.lerp;
    const armPairs: [ArmJoints, readonly number[], number][] = [
      [arms[0], cfg.leftArm, cfg.leftElbow],
      [arms[1], cfg.rightArm, cfg.rightElbow],
    ];
    for (const [arm, pose, elbow] of armPairs) {
      arm.shoulder.rotation.set(
        lerp(arm.shoulder.rotation.x, pose[0], w),
        lerp(arm.shoulder.rotation.y, pose[1], w),
        lerp(arm.shoulder.rotation.z, pose[2], w),
      );
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, elbow, w);
    }
    neck.rotation.x = lerp(neck.rotation.x, -cfg.chinUp, w);
    upper.rotation.z += Math.sin(z.stateTime * cfg.trembleRate) * cfg.tremble * w;
  } else if (poseState === 'purseWindup') {
    // Overhead giant-purse windup for "Price Check" Purse Slam
    const prog = Math.max(0, Math.min(1, z.lorrainePurseProgress ?? 0.5));
    const lift = ease(prog);
    upper.rotation.x = 0.14 * lift;
    upper.rotation.y = -0.22 * lift;
    neck.rotation.x = -0.14 * lift;
    arms[1].shoulder.rotation.set(-2.55 * lift - 0.35 * (1 - lift), -0.18 * lift, -0.25 * lift);
    arms[1].elbow.rotation.x = 0.25 * (1 - lift);
    arms[0].shoulder.rotation.set(-0.75, 0.2, 0.22);
    arms[0].elbow.rotation.x = 0.45;
  } else if (poseState === 'purseSlam') {
    // Follow-through slam into the floor
    upper.rotation.x = -0.24;
    upper.rotation.y = 0.18;
    neck.rotation.x = 0.16;
    arms[1].shoulder.rotation.set(0.45, 0.15, -0.1);
    arms[1].elbow.rotation.x = 0.15;
    arms[0].shoulder.rotation.set(-0.4, 0.25, 0.35);
    arms[0].elbow.rotation.x = 0.3;
  } else if (poseState === 'wallCrashed') {
    // Flailing open punish window after crashing her cart into a wall/pillar/fountain
    // (small upper.rotation.x lean keeps her head cleanly inside the standing head hitbox)
    const flail = Math.sin(t * 15);
    const wobble = Math.cos(t * 11);
    upper.rotation.x = -0.10 + wobble * 0.06;
    upper.rotation.z = flail * 0.14;
    neck.rotation.x = 0.12 + wobble * 0.12;
    neck.rotation.z = -flail * 0.18;
    arms[0].shoulder.rotation.set(-1.55 + flail * 0.55, 0.25, 0.65 + wobble * 0.2);
    arms[0].elbow.rotation.x = 0.45;
    arms[1].shoulder.rotation.set(-1.55 - flail * 0.55, -0.25, -0.65 - wobble * 0.2);
    arms[1].elbow.rotation.x = 0.45;
    if (cart) {
      cart.rotation.z = 0.52 + flail * 0.06;
      cart.position.y = Math.sin(0.52) * lastCustomerLook.trolley.width * 0.5;
    }
  }

  // 2) Giant swinging purse scale/glow cue during Price Check windup
  if (rig.purseGroup) {
    const winding = poseState === 'purseWindup';
    const slamming = poseState === 'purseSlam';
    const pulse = 0.5 + 0.5 * Math.sin(t * 24);
    const scale = winding ? 1.18 + 0.24 * (z.lorrainePurseProgress ?? 0.5) + 0.08 * pulse : (slamming ? 1.25 : 1.0);
    rig.purseGroup.scale.setScalar(scale);
    rig.purseGroup.rotation.x = winding ? -0.35 : (slamming ? 0.55 : Math.sin(t * 5.2) * 0.16);
    const glowMat = rig.purseGlowMat as THREE.MeshStandardMaterial;
    if (glowMat?.emissive) {
      glowMat.emissiveIntensity = winding ? 1.1 + pulse * 0.9 : (slamming ? 1.4 : 0.3);
    }
  }

  // 3) Trailing 10-foot procedural receipt banner wave physics
  if (rig.receiptSegments?.length) {
    const charging = z.state === 'charging';
    const speedRatio = Math.min(1.5, (z.horizontalSpeed ?? 0) / Math.max(0.5, z.type?.speed ?? 3.5));
    const waveSpeed = charging ? 16 : (5.5 + speedRatio * 4.5);
    const waveAmp = charging ? 0.10 : (0.14 + speedRatio * 0.08);
    // Droop down when standing still; stream horizontally behind her when charging!
    const baseDroop = charging ? 0.06 : (0.28 - Math.min(0.18, speedRatio * 0.14));
    for (let i = 0; i < rig.receiptSegments.length; i++) {
      const seg = rig.receiptSegments[i];
      const phase = t * waveSpeed - i * 0.85;
      seg.rotation.x = -baseDroop + Math.sin(phase) * waveAmp;
      seg.rotation.y = Math.cos(phase * 0.7) * (waveAmp * 0.65);
    }
  }

  // 4) Cart frontal armor glow during Express Lane bull-rush
  const armorMat = rig.cartArmorPlate?.material as THREE.MeshStandardMaterial | undefined;
  if (armorMat?.emissive) {
    const armored = Boolean(z.lorraineCartArmored);
    const pulse = 0.5 + 0.5 * Math.sin(t * 18);
    armorMat.emissiveIntensity = armored ? (0.9 + pulse * 0.8) : 0.2;
  }

  // 5) Glowing golden "STAMP RETURNED" beacon pulsing above her kneeling Speechless pose
  if (rig.returnBeacon) {
    const showBeacon = z.state === 'speechless' && z.isAlive;
    rig.returnBeacon.visible = showBeacon;
    if (showBeacon) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 9.5);
      rig.returnBeacon.position.y = 1.38 + Math.sin(t * 5.0) * 0.08;
      rig.returnBeacon.rotation.y = t * 1.6;
      rig.returnBeacon.scale.setScalar(0.95 + 0.14 * pulse);
      if (rig.beaconHalo) rig.beaconHalo.rotation.z = t * 3.8;
    }
  }
}
