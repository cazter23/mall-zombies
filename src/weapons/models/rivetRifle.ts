// =============================================================================
// RIVET RIFLE MODEL (first person & wall display)
// An industrial automatic riveting tool: sculpted beveled receiver with cooling
// louvers and hex fasteners, curved pneumatic air hose feeding from the right-
// side pressure cylinder, skeletonized cheek-rest stock with ribbed buttpad,
// machined muzzle brake, glowing iron front sight with U-notch rear ears,
// braced ribbed foregrip, reciprocating side bolt, and detachable rivet box.
// =============================================================================

import * as THREE from 'three';
import { samplePose } from '../../core/keyframes.ts';
import type { PoseKey, Vec3Tuple } from '../../core/keyframes.ts';
import { resolveGunColors } from '../skinPalette.ts';
import type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';
import { buildDeformedBoxGeometry } from '../../player/body.ts';
import { buildPistolArms } from './arms.ts';
import { drawType } from '../../world/typeKit.ts';
import type { WeaponModel, WeaponMounts } from './index.ts';

interface RivetRifleFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
  boltTravel: number;
}

interface RivetRifleReloadConfig {
  handKeys: readonly PoseKey[];
  magazineGone: readonly [number, number];
  oldMagazineVisible: readonly [number, number];
  newMagazineVisible: readonly [number, number];
}

interface RivetRifleViewmodel {
  fire: RivetRifleFireConfig;
  reload: RivetRifleReloadConfig;
}

// Sculpted industrial receiver: slight nose taper toward -Z and bevelled outer edges
// while keeping the top flat along mounts.top (x = -0.025) for build-seam stitching.
const receiverGeo = buildDeformedBoxGeometry(2, 3, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < -0.18) {
    const t = (-0.18 - z) / 0.32;
    nx *= 1 - 0.1 * t;
    if (y < 0) ny += 0.06 * t;
  }
  if (Math.abs(x) > 0.38 && Math.abs(y) > 0.38) {
    nx *= 0.88;
    ny *= 0.9;
  }
  return [nx, ny, z];
});
receiverGeo.userData.shared = true;

// Bevelled contoured shell for pistol grip, foregrip, cheek rail, and buttplate.
const gripShellGeo = buildDeformedBoxGeometry(2, 3, 2, (x, y, z) => {
  let nx = x;
  let ny = y;
  let nz = z;
  if (Math.abs(x) > 0.35 && Math.abs(z) > 0.35) {
    nx *= 0.86;
    nz *= 0.9;
  }
  if (Math.abs(x) > 0.35 && Math.abs(y) > 0.38) {
    nx *= 0.9;
    ny *= 0.92;
  }
  return [nx, ny, nz];
});
gripShellGeo.userData.shared = true;

// Curved pneumatic air-transfer hose connecting pressureCylinder rear fitting into receiver.
const airHoseGeo = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.052, -0.01, 0.012),
    new THREE.Vector3(0.06, -0.008, 0.036),
    new THREE.Vector3(0.048, 0.008, 0.044),
    new THREE.Vector3(0.028, 0.014, 0.032),
  ]),
  14,
  0.0055,
  6,
  false,
);
airHoseGeo.userData.shared = true;

let cachedRivetDecalTex: THREE.CanvasTexture | null = null;
function getRivetDecalTexture(): THREE.CanvasTexture | null {
  if (cachedRivetDecalTex) return cachedRivetDecalTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1b2329';
  ctx.fillRect(0, 0, 160, 48);
  ctx.fillStyle = '#f49d36';
  ctx.fillRect(3, 3, 154, 19);
  ctx.fillStyle = '#217f84';
  ctx.fillRect(3, 24, 154, 3);
  drawType(ctx, 'RIVET-MATIC 4000', 8, 17, {
    role: 'stencil', size: 15, fill: '#1b2329', align: 'left', baseline: 'alphabetic', maxWidth: 144, outline: false,
  });
  drawType(ctx, 'INDUSTRIAL · 140 PSI', 8, 41, {
    role: 'wayfinding', size: 12, fill: '#f1faee', align: 'left', baseline: 'alphabetic', maxWidth: 144,
  });
  cachedRivetDecalTex = new THREE.CanvasTexture(canvas);
  cachedRivetDecalTex.colorSpace = THREE.SRGBColorSpace;
  cachedRivetDecalTex.userData.shared = true;
  return cachedRivetDecalTex;
}

function buildGun(colors: GunColors) {
  const gun = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (key: string): THREE.MeshStandardMaterial => {
    if (!materials.has(key)) {
      const isMetal = key === 'metalColor';
      const isSight = key === 'sightColor';
      const isGrip = key === 'gripColor';
      materials.set(key, new THREE.MeshStandardMaterial({
        color: colors[key],
        roughness: isSight ? 0.2 : isMetal ? 0.3 : isGrip ? 0.78 : 0.55,
        metalness: isMetal ? 0.68 : isSight ? 0.1 : 0.14,
        ...(isSight ? { emissive: colors[key], emissiveIntensity: 0.7 } : {}),
        flatShading: true,
      }));
    }
    return materials.get(key)!;
  };

  function box(name: string, size: Vec3Tuple, at: Vec3Tuple, key: string, parent: THREE.Object3D = gun, geo: THREE.BufferGeometry | null = null): THREE.Mesh {
    const mesh = new THREE.Mesh(geo ?? new THREE.BoxGeometry(...size), mat(key));
    if (geo) mesh.scale.set(...size);
    mesh.name = name;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  function tube(name: string, radius: number, length: number, at: Vec3Tuple, key: string, parent: THREE.Object3D = gun, axis: 'x' | 'y' | 'z' = 'z', segs = 10): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segs), mat(key));
    mesh.name = name;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  // Sculpted receiver, stepped lower chassis rail & upper sight spine
  box('receiver', [0.074, 0.09, 0.27], [0, 0, -0.08], 'bodyColor', gun, receiverGeo);
  box('lowerFrame', [0.078, 0.018, 0.28], [0, -0.052, -0.08], 'darkColor');
  box('upperRail', [0.014, 0.008, 0.21], [0, 0.048, -0.1], 'darkColor');

  // Ribbed industrial foregrip
  box('foregrip', [0.072, 0.055, 0.11], [0, -0.071, -0.19], 'gripColor', gun, gripShellGeo);
  for (const z of [-0.17, -0.195, -0.22]) {
    box('gripRib', [0.077, 0.008, 0.012], [0, -0.07, z], 'accentColor');
  }

  // Barrel, breech collar & machined vented muzzle brake (fresh geometries for prepareShortBarrel)
  tube('barrelBreech', 0.03, 0.032, [0, 0.003, -0.222], 'darkColor');
  tube('barrel', 0.024, 0.18, [0, 0.003, -0.295], 'metalColor');
  tube('muzzleCollar', 0.033, 0.04, [0, 0.003, -0.385], 'darkColor');
  tube('muzzleBrakeFlange', 0.035, 0.008, [0, 0.003, -0.366], 'metalColor');
  for (const z of [-0.378, -0.394]) {
    box('muzzleBrakeVent', [0.068, 0.012, 0.007], [0, 0.003, z], 'metalColor');
  }
  tube('muzzleOpening', 0.019, 0.004, [0, 0.003, -0.408], 'darkColor');

  // Iron sights: U-notch rear ears + hooded glowing front sight (clear of ADS center ray at y = 0.094)
  box('rearSight', [0.038, 0.012, 0.02], [0, 0.052, 0.005], 'darkColor');
  box('rearSightLeft', [0.009, 0.018, 0.02], [-0.0145, 0.066, 0.005], 'darkColor');
  box('rearSightRight', [0.009, 0.018, 0.02], [0.0145, 0.066, 0.005], 'darkColor');
  box('frontSightPost', [0.01, 0.064, 0.014], [0, 0.054, -0.3], 'darkColor');
  for (const x of [-0.011, 0.011]) {
    box('frontSightWing', [0.004, 0.024, 0.016], [x, 0.076, -0.3], 'darkColor');
  }
  box('frontSight', [0.014, 0.008, 0.015], [0, 0.088, -0.3], 'sightColor');

  // Skeletonized cheek-rest industrial stock: cheek rail, angled lower strut, beveled buttplate & ribbed buttpad
  const stock = box('stock', [0.054, 0.032, 0.135], [0, 0.018, 0.118], 'bodyColor', gun, gripShellGeo);
  stock.rotation.x = -0.05;
  const stockBridge = box('stockBridge', [0.032, 0.02, 0.135], [0, -0.038, 0.112], 'darkColor');
  stockBridge.rotation.x = 0.22;
  box('stockButtplate', [0.064, 0.092, 0.02], [0, -0.01, 0.188], 'darkColor', gun, gripShellGeo);
  box('buttPad', [0.07, 0.096, 0.018], [0, -0.01, 0.206], 'gripColor', gun, gripShellGeo);
  for (const y of [-0.034, -0.01, 0.014]) {
    box('buttPadRib', [0.072, 0.008, 0.006], [0, y, 0.214], 'darkColor');
  }

  // Right-side pneumatic pressure cylinder, end-caps, twin brackets & curved air hose
  tube('pressureCylinder', 0.025, 0.16, [0.052, -0.01, -0.07], 'accentColor');
  tube('cylinderCapFront', 0.0265, 0.012, [0.052, -0.01, -0.152], 'metalColor');
  tube('cylinderCapRear', 0.0265, 0.012, [0.052, -0.01, 0.012], 'metalColor');
  box('cylinderBracket', [0.04, 0.026, 0.018], [0.04, -0.01, -0.12], 'darkColor');
  box('cylinderBracketRear', [0.04, 0.026, 0.018], [0.04, -0.01, -0.02], 'darkColor');
  const hose = new THREE.Mesh(airHoseGeo, mat('darkColor'));
  hose.name = 'airHose';
  gun.add(hose);

  // Reciprocating side bolt with knurled charging knob, cooling louvers & hex fasteners
  const bolt = box('bolt', [0.014, 0.023, 0.065], [-0.04, 0.005, -0.04], 'metalColor');
  tube('boltHandle', 0.0065, 0.018, [-0.012, 0, 0.018], 'darkColor', bolt, 'x', 8);
  for (const z of [-0.105, -0.135, -0.165]) {
    box('vent', [0.003, 0.018, 0.014], [-0.038, 0.018, z], 'darkColor');
  }
  for (const [y, z] of [[0.028, -0.185], [-0.022, -0.185], [0.028, 0.025]]) {
    tube('receiverBolt', 0.0045, 0.077, [0, y, z], 'metalColor', gun, 'x', 6);
  }

  // Right-side industrial nameplate decal (above pressureCylinder, away from left-side mounts)
  const decalTex = getRivetDecalTexture();
  const decalMat = decalTex
    ? new THREE.MeshStandardMaterial({ map: decalTex, roughness: 0.45, metalness: 0.12 })
    : mat('darkColor');
  const decal = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.022, 0.078), decalMat);
  decal.name = 'rivetDecal';
  decal.position.set(0.0375, 0.026, -0.075);
  gun.add(decal);

  // Sculpted pistol grip with molded ribs, trigger & trigger guard bow
  const grip = box('pistolGrip', [0.042, 0.12, 0.05], [0, -0.095, 0.025], 'gripColor', gun, gripShellGeo);
  grip.rotation.x = 0.3;
  for (const y of [-0.076, -0.104]) {
    const rib = box('pistolGripRib', [0.044, 0.008, 0.04], [0, y, 0.026], 'darkColor');
    rib.rotation.x = 0.3;
  }
  const trigger = box('trigger', [0.012, 0.027, 0.012], [0, -0.072, -0.015], 'metalColor');
  box('triggerGuardBottom', [0.018, 0.007, 0.048], [0, -0.092, -0.018], 'darkColor');
  const guardFront = box('triggerGuardFront', [0.018, 0.036, 0.007], [0, -0.074, -0.041], 'darkColor');
  guardFront.rotation.x = 0.18;

  // Detachable box of rivets
  const magazine = new THREE.Group();
  magazine.name = 'rivetMagazine';
  magazine.position.set(0, -0.125, -0.075);
  gun.add(magazine);
  box('magazineBox', [0.042, 0.15, 0.07], [0, 0, 0], 'darkColor', magazine);
  box('magazineNeck', [0.035, 0.03, 0.06], [0, 0.078, 0], 'metalColor', magazine);
  box('magazineBand', [0.046, 0.025, 0.074], [0, -0.045, 0], 'accentColor', magazine);
  box('magazineBase', [0.048, 0.012, 0.078], [0, -0.074, 0], 'metalColor', magazine);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.003, -0.411);
  gun.add(muzzle);

  const mounts: WeaponMounts = {
    barrel: { position: [0, 0.003, -0.407], radius: 0.03, size: { w: 0.068, h: 0.068 } },
    top: { position: [-0.025, 0.046, -0.035] },
    side: { position: [0.078, -0.01, -0.12] },
    grip: { position: [0, -0.095, 0.025], rotation: [0.3, 0, 0], size: { w: 0.042, h: 0.12, d: 0.05 } },
    magazine: { parent: magazine, position: [0, -0.075, 0], gunId: 'rivetRifle' },
    sticker: { position: [-0.0385, -0.012, -0.145] },
  };
  return { gun, muzzle, trigger, bolt, magazine, mounts };
}

export function buildRivetRifleDisplay(def: SkinColorWeaponDef): THREE.Group {
  return buildGun(resolveGunColors(def)).gun;
}

export function buildRivetRifleModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as RivetRifleViewmodel;
  const { gun, muzzle, trigger, bolt, magazine, mounts } = buildGun(resolveGunColors(def, skinId));
  const { leftArm } = buildPistolArms(gun, {
    leftOffset: new THREE.Vector3(-0.008, -0.06, -0.16),
    thumbOffset: new THREE.Vector3(0, -0.015, 0),
  });
  const heldMagazine = magazine.clone();
  heldMagazine.name = 'heldRivetMagazine';
  heldMagazine.position.set(-0.03, -0.09, -0.18);
  heldMagazine.visible = false;
  leftArm.add(heldMagazine);

  return {
    root: gun,
    muzzle,
    mounts,
    animate({ sinceFire, reloadProgress, reloadWeight }) {
      const f = vm.fire;
      const pull = sinceFire < f.pressSeconds
        ? sinceFire / f.pressSeconds
        : Math.max(0, 1 - (sinceFire - f.pressSeconds) / f.releaseSeconds);
      trigger.rotation.x = pull * f.triggerDegrees * Math.PI / 180;
      bolt.position.z = -0.04 + pull * f.boltTravel;
      const r = vm.reload;
      samplePose(r.handKeys, reloadProgress, leftArm.position, leftArm.rotation);
      leftArm.position.multiplyScalar(reloadWeight);
      leftArm.rotation.set(
        leftArm.rotation.x * reloadWeight,
        leftArm.rotation.y * reloadWeight,
        leftArm.rotation.z * reloadWeight,
      );
      const during = ([a, b]: readonly [number, number]): boolean => reloadWeight > 0.5 && reloadProgress > a && reloadProgress < b;
      magazine.visible = !during(r.magazineGone);
      if (reloadWeight > 0) heldMagazine.position.set(-0.03, -0.09, -0.18);
      heldMagazine.visible = during(r.oldMagazineVisible) || during(r.newMagazineVisible);
    },
    set leftHandVisible(visible: boolean) {
      leftArm.visible = visible;
    },
  };
}
