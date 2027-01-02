// =============================================================================
// LEAF BLOWER MODEL (first person & the claw machine's chute display)
// A garden-centre 2-stroke blower: sculpted beveled motor cowling with rear
// intake shroud, concentric grille rings and exposed impeller fan, side pull-
// starter T-handle, contoured fuel tank with curved fuel line, ribbed filler
// cap and recessed level window, corrugated bellows cuff, clamped blower nozzle
// with reinforced flared mouth, and pistol grip with trigger guard.
// Points down -Z (the way the camera looks).
// =============================================================================

import * as THREE from 'three';
import { resolveGunColors } from '../skinPalette.ts';
import type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';
import { buildDeformedBoxGeometry } from '../../player/body.ts';
import { buildPistolArms } from './arms.ts';
import { drawType } from '../../world/typeKit.ts';
import type { WeaponModel, WeaponMounts } from './index.ts';

const DEG_TO_RAD = Math.PI / 180;

interface LeafBlowerFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
}

interface LeafBlowerViewmodel {
  fire: LeafBlowerFireConfig;
}

// Sculpted motor cowling: rounded bevelled edges and a gentle upper front taper toward the bellows.
// Keep the bottom flat so it seats cleanly onto the green lower skirt without coplanar z-fighting.
const cowlingGeo = buildDeformedBoxGeometry(2, 3, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < -0.15) {
    const t = (-0.15 - z) / 0.35;
    nx *= 1 - 0.14 * t;
    if (y > 0) ny -= 0.1 * t;
  }
  if (Math.abs(x) > 0.36 && Math.abs(y) > 0.34) {
    nx *= 0.86;
    if (y > 0) ny *= 0.88;
  }
  return [nx, ny, z];
});
cowlingGeo.userData.shared = true;

// Contoured rounded-edge fuel tank, keeping its upper face broad for the flat cap plate.
const tankGeo = buildDeformedBoxGeometry(2, 3, 3, (x, y, z) => {
  let nx = x;
  let ny = y;
  let nz = z;
  if (Math.abs(x) > 0.35 && Math.abs(y) > 0.35) {
    nx *= 0.86;
    ny *= 0.92;
  }
  if (Math.abs(z) > 0.35 && Math.abs(y) > 0.35) {
    nz *= 0.92;
  }
  return [nx, ny, nz];
});
tankGeo.userData.shared = true;

// Bevelled pistol grip shell.
const gripGeo = buildDeformedBoxGeometry(2, 3, 2, (x, y, z) => {
  let nx = x;
  let nz = z;
  if (Math.abs(x) > 0.35 && Math.abs(z) > 0.35) {
    nx *= 0.86;
    nz *= 0.9;
  }
  return [nx, y, nz];
});
gripGeo.userData.shared = true;

// Curved rubber fuel line looping from the fuel tank down into the motor cowling.
const fuelLineGeo = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.033, 0.044, 0.022),
    new THREE.Vector3(0.048, 0.036, 0.012),
    new THREE.Vector3(0.054, 0.018, 0.008),
    new THREE.Vector3(0.044, 0.008, 0.006),
  ]),
  14,
  0.0042,
  6,
  false,
);
fuelLineGeo.userData.shared = true;

// Concentric protective intake grille rings for the rear air shroud.
const outerGrilleGeo = new THREE.TorusGeometry(0.031, 0.0024, 5, 12);
outerGrilleGeo.userData.shared = true;
const innerGrilleGeo = new THREE.TorusGeometry(0.018, 0.0022, 5, 10);
innerGrilleGeo.userData.shared = true;

let cachedBlowerDecalTex: THREE.CanvasTexture | null = null;
function getBlowerDecalTexture(): THREE.CanvasTexture | null {
  if (cachedBlowerDecalTex) return cachedBlowerDecalTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1f2b22';
  ctx.fillRect(0, 0, 160, 56);
  ctx.fillStyle = '#2f6f3a';
  ctx.fillRect(3, 3, 154, 24);
  ctx.fillStyle = '#f0a31c';
  ctx.fillRect(3, 27, 154, 4);
  drawType(ctx, 'GALLERIA GROUNDS', 8, 20, {
    role: 'stencil', size: 15, fill: '#fff8e7', align: 'left', baseline: 'alphabetic', maxWidth: 144, outline: false,
  });
  drawType(ctx, '2-STROKE BLOWER', 8, 47, {
    role: 'wayfinding', size: 13, fill: '#f0a31c', align: 'left', baseline: 'alphabetic', maxWidth: 144,
  });
  cachedBlowerDecalTex = new THREE.CanvasTexture(canvas);
  cachedBlowerDecalTex.colorSpace = THREE.SRGBColorSpace;
  cachedBlowerDecalTex.userData.shared = true;
  return cachedBlowerDecalTex;
}

function buildGun(vm: GunColors) {
  const gun = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string): THREE.MeshStandardMaterial => {
    if (!materials.has(color)) {
      const isMetal = color === 'metalColor';
      const isDark = color === 'darkColor' || color === 'gripColor';
      const isSight = color === 'sightColor';
      materials.set(color, new THREE.MeshStandardMaterial({
        color: vm[color],
        roughness: isSight ? 0.25 : isMetal ? 0.3 : isDark ? 0.75 : 0.45,
        metalness: isMetal ? 0.6 : 0.08,
        ...(isSight ? { emissive: vm[color], emissiveIntensity: 0.6 } : {}),
        flatShading: true,
      }));
    }
    return materials.get(color)!;
  };

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, parent: THREE.Object3D = gun, geo: THREE.BufferGeometry | null = null): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo ?? new THREE.BoxGeometry(w, h, d), mat(color));
    if (geo) mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // A cylinder (or cone, with two radii) lying along Z (or axis).
  const tube = (radiusFront: number, radiusBack: number, length: number, x: number, y: number, z: number, color: string, parent: THREE.Object3D = gun, axis: 'x' | 'y' | 'z' = 'z', segs = 14): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusBack, radiusFront, length, segs, 1, false), mat(color));
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // Sculpted motor cowling, green lower skirt (oversized in X/Z to avoid coplanar faces), side vents & hex casing bolts
  const housing = box(0.1, 0.07, 0.15, 0, -0.004, 0.035, 'bodyColor', gun, cowlingGeo);
  housing.name = 'blowerHousing';
  box(0.104, 0.01, 0.156, 0, -0.042, 0.035, 'accentColor');
  for (const z of [0.068, 0.09]) box(0.103, 0.042, 0.007, 0, 0.0, z, 'darkColor');
  box(0.105, 0.011, 0.058, 0, 0.014, -0.006, 'darkColor');
  for (const [y, z] of [[0.02, -0.026], [-0.024, -0.026], [-0.024, 0.098]]) {
    tube(0.0042, 0.0042, 0.104, 0, y, z, 'metalColor', gun, 'x', 6);
  }

  // Right-side garden-centre brand decal on the motor housing (clear of side vent & rear slats)
  const decalTex = getBlowerDecalTexture();
  const decalMat = decalTex
    ? new THREE.MeshStandardMaterial({ map: decalTex, roughness: 0.45, metalness: 0.08 })
    : mat('accentColor');
  const decal = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.024, 0.068), decalMat);
  decal.name = 'blowerDecal';
  decal.position.set(0.0508, -0.006, 0.024);
  gun.add(decal);

  // Side-mounted pull-starter housing & T-handle on the rear-left of the motor (clear of sticker & support hand)
  const starter = new THREE.Group();
  starter.name = 'pullStarter';
  starter.position.set(-0.052, 0.002, 0.086);
  gun.add(starter);
  tube(0.018, 0.02, 0.014, 0, 0, 0, 'darkColor', starter, 'x', 10);
  tube(0.006, 0.006, 0.008, -0.009, 0.004, 0, 'metalColor', starter, 'x', 8);
  const tStem = box(0.016, 0.007, 0.007, -0.016, 0.01, 0.006, 'darkColor', starter);
  tStem.rotation.z = -0.35;
  const tGrip = tube(0.006, 0.006, 0.034, -0.024, 0.015, 0.012, 'accentColor', starter, 'z', 8);
  tGrip.rotation.y = 0.2;

  // Circular rear air-intake shroud with concentric grille rings & exposed spinning impeller group
  const intakeShroud = tube(0.032, 0.033, 0.008, 0, -0.004, 0.113, 'darkColor', gun, 'z', 14);
  intakeShroud.name = 'blowerIntakeShroud';
  const impeller = new THREE.Group();
  impeller.name = 'blowerImpeller';
  impeller.position.set(0, -0.004, 0.12);
  gun.add(impeller);
  tube(0.009, 0.009, 0.006, 0, 0, 0, 'metalColor', impeller, 'z', 8);
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.008, 0.003), mat('accentColor'));
    blade.position.set(Math.cos(angle) * 0.017, Math.sin(angle) * 0.017, 0);
    blade.rotation.set(0.28, 0, angle);
    impeller.add(blade);
  }
  const outerRing = new THREE.Mesh(outerGrilleGeo, mat('metalColor'));
  outerRing.position.set(0, -0.004, 0.1245);
  gun.add(outerRing);
  const innerRing = new THREE.Mesh(innerGrilleGeo, mat('metalColor'));
  innerRing.position.set(0, -0.004, 0.1255);
  gun.add(innerRing);
  box(0.064, 0.0035, 0.0025, 0, -0.004, 0.127, 'darkColor');
  box(0.0035, 0.064, 0.0025, 0, -0.004, 0.128, 'darkColor');

  // Contoured fuel tank on top/back, flat cap plate (preserves mounts.top), ribbed filler cap, sight-glass frame & fuel line
  const tank = box(0.07, 0.07, 0.12, 0, 0.068, 0.055, 'tankColor', gun, tankGeo);
  tank.name = 'blowerTank';
  box(0.074, 0.012, 0.124, 0, 0.1, 0.055, 'darkColor');
  tube(0.012, 0.012, 0.014, 0, 0.112, 0.075, 'metalColor', gun, 'y', 10);
  tube(0.0145, 0.0145, 0.007, 0, 0.118, 0.075, 'darkColor', gun, 'y', 8);
  box(0.005, 0.05, 0.058, 0.0355, 0.068, 0.055, 'darkColor'); // recessed sight-glass bezel frame
  box(0.004, 0.04, 0.048, 0.037, 0.068, 0.055, 'sightColor'); // fuel level window
  const fuelLine = new THREE.Mesh(fuelLineGeo, mat('darkColor'));
  fuelLine.name = 'fuelLine';
  gun.add(fuelLine);
  tube(0.006, 0.006, 0.01, 0.048, 0.008, 0.006, 'metalColor', gun, 'x', 6);

  // Corrugated flexible bellows cuff joining motor housing to nozzle (clearly proud of blowerNozzle, behind shortBarrel cut z = -0.116)
  for (const [z, r] of [[-0.047, 0.037], [-0.055, 0.034], [-0.063, 0.037], [-0.071, 0.034]]) {
    tube(r, r, 0.0074, 0, -0.004, z, 'darkColor', gun, 'z', 12);
  }

  // Long blower nozzle with green hose clamps + metal clamp buckles, flared mouth & reinforced lip
  const nozzle = tube(0.028, 0.032, 0.26, 0, -0.004, -0.14, 'metalColor');
  nozzle.name = 'blowerNozzle';
  for (const z of [-0.08, -0.17, -0.25]) {
    tube(0.036, 0.036, 0.012, 0, -0.004, z, 'accentColor');
    box(0.012, 0.01, 0.014, 0.034, 0.008, z, 'metalColor'); // clamp screw buckle
  }
  const mouth = tube(0.05, 0.034, 0.045, 0, -0.004, -0.292, 'metalColor');
  mouth.name = 'blowerMouth';
  tube(0.053, 0.052, 0.009, 0, -0.004, -0.312, 'accentColor'); // flared reinforced nozzle lip
  tube(0.043, 0.043, 0.004, 0, -0.004, -0.316, 'darkColor'); // dark bore
  box(0.012, 0.014, 0.02, 0, 0.049, -0.285, 'sightColor'); // bead on top of mouth

  // Sculpted pistol grip, ribs, trigger & trigger guard bow
  const grip = box(0.043, 0.12, 0.052, 0, -0.095, 0.028, 'gripColor', gun, gripGeo);
  grip.rotation.x = 0.3;
  for (const y of [-0.078, -0.104]) {
    const rib = box(0.045, 0.007, 0.04, 0, y, 0.029, 'darkColor');
    rib.rotation.x = 0.3;
  }
  const trigger = box(0.012, 0.03, 0.014, 0, -0.06, -0.016, 'metalColor');
  box(0.018, 0.006, 0.034, 0, -0.08, -0.022, 'darkColor'); // trigger guard bottom bar (clear of grip fingers)
  const guardFront = box(0.015, 0.038, 0.006, 0, -0.062, -0.035, 'darkColor');
  guardFront.rotation.x = 0.14;

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.004, -0.318);
  gun.add(muzzle);

  // Where upgrade parts go (models/upgradeParts.js).
  const mounts: WeaponMounts = {
    barrel: { position: [0, -0.004, -0.316], radius: 0.05, size: { w: 0.1, h: 0.1 } },
    top: { position: [-0.026, 0.103, 0.05] }, // on the tank's cap plate, left of the filler cap
    side: { position: [0.052, -0.004, -0.02] },
    grip: { position: [0, -0.095, 0.028], rotation: [0.3, 0, 0], size: { w: 0.043, h: 0.12, d: 0.052 } },
    magazine: { position: [0.054, -0.004, 0.05], rotation: [0, 0, Math.PI / 2], gunId: 'leafBlower' }, // a spare can on the right of the housing
    sticker: { position: [-0.053, -0.004, 0.035] }, // the left side of the housing
    build: { position: [-0.03, -0.004, -0.125] }, // the Build-A-Blaster patch: the blower tube's left side (at the housing it sat under your face)
  };
  return { gun, muzzle, trigger, mounts };
}

export function buildLeafBlowerDisplay(def: SkinColorWeaponDef): THREE.Group {
  return buildGun(resolveGunColors(def)).gun;
}

export function buildLeafBlowerModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as LeafBlowerViewmodel;
  const { gun, muzzle, trigger, mounts } = buildGun(resolveGunColors(def, skinId));
  const { leftArm } = buildPistolArms(gun, {
    leftOffset: new THREE.Vector3(-0.028, -0.027, 0),
    thumbOffset: new THREE.Vector3(0, -0.022, 0),
    fingerSize: new THREE.Vector3(0.036, 0.016, 0.06),
    fingerOffset: new THREE.Vector3(-0.018, 0.004, 0),
  });
  leftArm.name = 'blowerSupportArm';
  return {
    mounts, // where upgrade parts go (models/upgradeParts.js)
    root: gun,
    muzzle,
    animate({ sinceFire }) {
      const f = vm.fire;
      const pull = sinceFire < f.pressSeconds
        ? sinceFire / f.pressSeconds
        : Math.max(0, 1 - (sinceFire - f.pressSeconds) / f.releaseSeconds);
      trigger.rotation.x = pull * f.triggerDegrees * DEG_TO_RAD;
    },
    set leftHandVisible(visible: boolean) {
      leftArm.visible = visible;
    },
  };
}
