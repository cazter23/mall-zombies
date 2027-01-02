// =============================================================================
// TENNIS BALL LAUNCHER MODEL (first person & the claw machine's chute display)
// A sporting-goods blue pump launcher: sculpted beveled receiver with rear
// rubber recoil bumper, ribbed under-barrel pump slide on dual metal guide
// rails, reinforced barrel with breech collar, muzzle stabilizer and low-profile
// iron sights, angled clear hopper with metal feed throat, hinged latch cap and
// seamed tennis balls, sporting-goods decal, and pistol grip with trigger guard.
// Points down -Z (the way the camera looks).
// =============================================================================

import * as THREE from 'three';
import { resolveGunColors } from '../skinPalette.ts';
import type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';
import { samplePose } from '../../core/keyframes.ts';
import type { PoseKey } from '../../core/keyframes.ts';
import { buildDeformedBoxGeometry } from '../../player/body.ts';
import { buildPistolArms } from './arms.ts';
import { drawType } from '../../world/typeKit.ts';
import type { WeaponModel, WeaponMounts } from './index.ts';

interface TennisBallLauncherFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
}

interface TennisBallLauncherReloadConfig {
  handKeys: readonly PoseKey[];
  ballVisible: readonly (readonly [number, number])[];
}

interface TennisBallLauncherViewmodel {
  fire: TennisBallLauncherFireConfig;
  reload: TennisBallLauncherReloadConfig;
}

const DEG_TO_RAD = Math.PI / 180;

// Sculpted sporting-goods receiver with bevelled side shoulders and clean rear taper.
const receiverGeo = buildDeformedBoxGeometry(2, 3, 3, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (Math.abs(x) > 0.36 && Math.abs(y) > 0.34) {
    nx *= 0.86;
    ny *= 0.9;
  }
  if (z > 0.2) {
    const t = (z - 0.2) / 0.3;
    ny *= 1 - 0.06 * t;
  }
  return [nx, ny, z];
});
receiverGeo.userData.shared = true;

// Bevelled pistol grip & rear bumper shell.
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

// Shared white seam ring accent for tennis balls (behind shortBarrel cut plane).
const ballSeamGeo = new THREE.TorusGeometry(0.0292, 0.0018, 4, 10);
ballSeamGeo.userData.shared = true;

let cachedCourtDecalTex: THREE.CanvasTexture | null = null;
function getCourtDecalTexture(): THREE.CanvasTexture | null {
  if (cachedCourtDecalTex) return cachedCourtDecalTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 56;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#17376e';
  ctx.fillRect(0, 0, 160, 56);
  ctx.fillStyle = '#f6f6e6';
  ctx.fillRect(3, 3, 154, 24);
  ctx.fillStyle = '#cfe23a';
  ctx.fillRect(3, 27, 154, 5);
  drawType(ctx, 'COURT PRO', 10, 21, {
    role: 'stencil', size: 19, fill: '#17376e', align: 'left', baseline: 'alphabetic', maxWidth: 140, outline: false,
  });
  drawType(ctx, 'AUTO-LOB 3000', 10, 47, {
    role: 'wayfinding', size: 13, fill: '#f6f6e6', align: 'left', baseline: 'alphabetic', maxWidth: 140,
  });
  cachedCourtDecalTex = new THREE.CanvasTexture(canvas);
  cachedCourtDecalTex.colorSpace = THREE.SRGBColorSpace;
  cachedCourtDecalTex.userData.shared = true;
  return cachedCourtDecalTex;
}

function buildGun(vm: GunColors) {
  const gun = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string): THREE.MeshStandardMaterial => {
    if (!materials.has(color)) {
      const isMetal = color === 'metalColor';
      const isDark = color === 'darkColor' || color === 'gripColor';
      const isSight = color === 'sightColor';
      const isBall = color === 'ballColor';
      materials.set(color, new THREE.MeshStandardMaterial({
        color: vm[color],
        roughness: isBall ? 0.95 : isSight ? 0.25 : isMetal ? 0.3 : isDark ? 0.75 : 0.4,
        metalness: isMetal ? 0.6 : 0.08,
        ...(isSight ? { emissive: vm[color], emissiveIntensity: 0.55 } : {}),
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

  const tube = (radius: number, length: number, x: number, y: number, z: number, color: string, parent: THREE.Object3D = gun, axis: 'x' | 'y' | 'z' = 'z', segs = 12): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segs, 1, false), mat(color));
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const ball = (radius: number, x: number, y: number, z: number, parent: THREE.Object3D = gun): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 7), mat('ballColor'));
    mesh.position.set(x, y, z);
    const seam = new THREE.Mesh(ballSeamGeo, mat('accentColor'));
    seam.rotation.set(0.68, 0.42, 0.2);
    mesh.add(seam);
    parent.add(mesh);
    return mesh;
  };

  // Sculpted sporting-goods receiver, lower frame rail, side fasteners & rear rubberized recoil bumper
  const receiver = box(0.1, 0.07, 0.13, 0, -0.008, 0.03, 'bodyColor', gun, receiverGeo);
  receiver.name = 'launcherReceiver';
  box(0.104, 0.014, 0.134, 0, -0.048, 0.03, 'accentColor');
  box(0.094, 0.01, 0.128, 0, -0.058, 0.03, 'darkColor'); // lower frame rail
  box(0.048, 0.004, 0.048, 0.03, 0.029, 0.03, 'darkColor'); // offset loading port
  for (const z of [-0.015, 0.072]) {
    tube(0.004, 0.104, 0, -0.026, z, 'metalColor', gun, 'x', 6); // receiver cross pins
  }

  // Rear rubberized recoil bumper cap
  const bumper = box(0.086, 0.066, 0.02, 0, -0.008, 0.102, 'darkColor', gun, gripGeo);
  bumper.name = 'recoilBumper';
  box(0.082, 0.058, 0.01, 0, -0.008, 0.114, 'gripColor', gun, gripGeo);

  // Right-side sporting-goods brand decal on receiver
  const decalTex = getCourtDecalTexture();
  const decalMat = decalTex
    ? new THREE.MeshStandardMaterial({ map: decalTex, roughness: 0.4, metalness: 0.08 })
    : mat('accentColor');
  const decal = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.026, 0.076), decalMat);
  decal.name = 'launcherDecal';
  decal.position.set(0.0505, -0.01, 0.028);
  gun.add(decal);

  // Barrel with stepped breech collar, twin metal reinforcement bands, trim rings & muzzle stabilizer
  // (fresh geometries for prepareShortBarrel safety)
  tube(0.045, 0.024, 0, -0.004, -0.042, 'metalColor'); // stepped breech collar
  tube(0.047, 0.01, 0, -0.004, -0.032, 'darkColor'); // breech flange
  const barrel = tube(0.04, 0.3, 0, -0.004, -0.17, 'bodyColor');
  barrel.name = 'launcherBarrel';
  for (const z of [-0.07, -0.17, -0.27]) tube(0.0425, 0.012, 0, -0.004, z, 'accentColor', gun, 'z', 10);
  for (const z of [-0.115, -0.225]) tube(0.0432, 0.008, 0, -0.004, z, 'metalColor', gun, 'z', 10); // twin metal reinforcement bands
  tube(0.046, 0.026, 0, -0.004, -0.322, 'metalColor'); // muzzle stabilizer collar
  tube(0.048, 0.008, 0, -0.004, -0.31, 'darkColor'); // stabilizer lock ring
  tube(0.034, 0.004, 0, -0.004, -0.336, 'darkColor'); // dark bore

  // Dual under-barrel metal guide rails + ribbed pump slide group (ready for pump animation)
  for (const x of [-0.022, 0.022]) {
    tube(0.0045, 0.24, x, -0.049, -0.165, 'metalColor', gun, 'z', 8);
  }
  box(0.056, 0.016, 0.014, 0, -0.047, -0.285, 'darkColor'); // front guide rail lug
  const pumpSlide = new THREE.Group();
  pumpSlide.name = 'launcherPumpSlide';
  pumpSlide.position.set(0, -0.054, -0.175);
  gun.add(pumpSlide);
  box(0.064, 0.024, 0.112, 0, 0, 0, 'darkColor', pumpSlide);
  box(0.068, 0.026, 0.01, 0, 0, -0.056, 'metalColor', pumpSlide); // front flange
  box(0.068, 0.026, 0.01, 0, 0, 0.056, 'metalColor', pumpSlide); // rear flange
  for (const z of [-0.036, -0.012, 0.012, 0.036]) {
    box(0.068, 0.012, 0.008, 0, -0.008, z, 'accentColor', pumpSlide); // tactile pump traction ribs
  }

  // Low-profile rear sight ears & front sight bead (all strictly clear of ADS ray at y = 0.06)
  box(0.036, 0.007, 0.018, 0, 0.03, -0.012, 'darkColor');
  box(0.007, 0.014, 0.018, -0.0145, 0.04, -0.012, 'darkColor');
  box(0.007, 0.014, 0.018, 0.0145, 0.04, -0.012, 'darkColor');
  box(0.012, 0.014, 0.02, 0, 0.048, -0.26, 'sightColor'); // front bead clear of muzzle ring

  // Angled clear hopper with metal feed throat collar, hinged latch cap & seamed tennis balls
  const hopper = new THREE.Group();
  hopper.name = 'launcherHopper';
  hopper.position.set(0.036, 0.024, 0.03);
  hopper.rotation.z = -0.52;
  gun.add(hopper);
  tube(0.0375, 0.014, 0, 0.006, 0, 'metalColor', hopper, 'y', 12); // metal feed throat collar
  tube(0.039, 0.006, 0, 0.014, 0, 'darkColor', hopper, 'y', 12); // gasket rim
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.1, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: vm.glassColor, transparent: true, opacity: 0.35, roughness: 0.15, side: THREE.DoubleSide,
    }),
  );
  glass.position.y = 0.05;
  hopper.add(glass);
  tube(0.0365, 0.008, 0, 0.098, 0, 'metalColor', hopper, 'y', 12); // upper mouth rim collar
  ball(0.029, 0, 0.026, 0, hopper);
  ball(0.029, 0.006, 0.065, 0, hopper);
  const topBall = ball(0.029, -0.004, 0.098, 0, hopper);
  const cap = tube(0.036, 0.012, 0, 0.108, 0, 'metalColor', hopper, 'y', 12);
  // Hinge knuckle & pull-tab latch mounted directly on cap so they swing with it during reload
  box(0.01, 0.012, 0.014, 0.035, -0.004, 0, 'darkColor', cap); // hinge knuckle
  box(0.014, 0.006, 0.016, -0.035, 0.005, 0, 'accentColor', cap); // pull-tab latch

  // Sculpted pistol grip, trigger & trigger guard bow
  const grip = box(0.043, 0.12, 0.052, 0, -0.095, 0.028, 'gripColor', gun, gripGeo);
  grip.rotation.x = 0.3;
  for (const y of [-0.078, -0.104]) {
    const rib = box(0.045, 0.007, 0.04, 0, y, 0.029, 'darkColor');
    rib.rotation.x = 0.3;
  }
  const trigger = box(0.012, 0.03, 0.014, 0, -0.06, -0.016, 'metalColor');
  box(0.018, 0.007, 0.046, 0, -0.088, -0.016, 'darkColor'); // trigger guard bottom bar
  const guardFront = box(0.018, 0.034, 0.007, 0, -0.072, -0.038, 'darkColor');
  guardFront.rotation.x = 0.16;

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.004, -0.338);
  gun.add(muzzle);

  const mounts: WeaponMounts = {
    barrel: { position: [0, -0.004, -0.336], radius: 0.045, size: { w: 0.1, h: 0.1 } },
    top: { position: [-0.03, 0.036, -0.08] }, // on the barrel's top, left of the bead: clear of the sights
    side: { position: [0.052, -0.004, -0.06] },
    grip: { position: [0, -0.095, 0.028], rotation: [0.3, 0, 0], size: { w: 0.043, h: 0.12, d: 0.052 } },
    magazine: { position: [0.054, -0.01, 0.04], rotation: [0, 0, Math.PI / 2], gunId: 'tennisBallLauncher' }, // a spare ball tube on the right of the receiver
    sticker: { position: [-0.053, -0.008, 0.03] }, // the left side of the receiver
    build: { position: [-0.039, -0.008, -0.17] }, // the Build-A-Blaster patch: the barrel's left side, ahead of the laser pointer
  };
  return { gun, muzzle, trigger, mounts, ball, cap, topBall };
}

export function buildTennisBallLauncherDisplay(def: SkinColorWeaponDef): THREE.Group {
  return buildGun(resolveGunColors(def)).gun;
}

export function buildTennisBallLauncherModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as TennisBallLauncherViewmodel;
  const { gun, muzzle, trigger, mounts, ball, cap, topBall } = buildGun(resolveGunColors(def, skinId));
  const { leftArm } = buildPistolArms(gun, {
    leftOffset: new THREE.Vector3(-0.028, -0.027, 0),
    thumbOffset: new THREE.Vector3(0, -0.022, 0),
    fingerSize: new THREE.Vector3(0.036, 0.016, 0.06),
    fingerOffset: new THREE.Vector3(-0.018, 0.004, 0),
  });
  leftArm.name = 'launcherSupportArm';
  const held = ball(0.029, 0, -0.01, -0.02, leftArm); // the ball in the support hand during the reload
  held.name = 'launcherHeldBall';
  held.visible = false;
  return {
    mounts, // where upgrade parts go (models/upgradeParts.js)
    root: gun,
    muzzle,
    animate({ sinceFire, reloadProgress, reloadWeight }) {
      const f = vm.fire;
      const pull = sinceFire < f.pressSeconds
        ? sinceFire / f.pressSeconds
        : Math.max(0, 1 - (sinceFire - f.pressSeconds) / f.releaseSeconds);
      trigger.rotation.x = pull * f.triggerDegrees * DEG_TO_RAD;
      const r = vm.reload;
      samplePose(r.handKeys, reloadProgress, leftArm.position, leftArm.rotation);
      leftArm.position.multiplyScalar(reloadWeight);
      leftArm.rotation.set(
        leftArm.rotation.x * reloadWeight,
        leftArm.rotation.y * reloadWeight,
        leftArm.rotation.z * reloadWeight,
      );
      const open = THREE.MathUtils.smoothstep(reloadProgress, 0.13, 0.2)
        - THREE.MathUtils.smoothstep(reloadProgress, 0.8, 0.9);
      // Rotate about the right rim, keeping the hinge point fixed on the tube.
      const angle = -1.85 * open * reloadWeight;
      cap.rotation.z = angle;
      cap.position.set(0.036 * (1 - Math.cos(angle)), 0.108 - 0.036 * Math.sin(angle), 0);
      held.position.set(-0.03, -0.04, -0.02);
      topBall.visible = !(reloadWeight > 0.5 && reloadProgress > 0.2 && reloadProgress < r.ballVisible[0][1]);
      held.visible = reloadWeight > 0.5 && r.ballVisible.some(([a, b]) => reloadProgress > a && reloadProgress < b);
    },
    set leftHandVisible(visible: boolean) {
      leftArm.visible = visible;
    },
  };
}
