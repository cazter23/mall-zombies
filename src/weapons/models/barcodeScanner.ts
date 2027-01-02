// =============================================================================
// BARCODE SCANNER MODEL (first person)
// A 90s supermarket handheld laser barcode reader: sculpted flared ergonomic
// scanner head tapering cleanly into the rear deck and handle neck, rubber
// bumper corners and recessed emitter bezel, external copper capacitor coils
// flanked by anodized heatsink cooling fins, recessed 3-bar LED charge meter,
// helical coiled checkout-cord stub with strain-relief boot, trigger guard,
// retail laser hazard decal, and removable lithium battery pack.
// =============================================================================

import * as THREE from 'three';
import { samplePose } from '../../core/keyframes.ts';
import type { PoseKey } from '../../core/keyframes.ts';
import { resolveGunColors } from '../skinPalette.ts';
import type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';
import { buildDeformedBoxGeometry } from '../../player/body.ts';
import { buildPistolArms } from './arms.ts';
import { drawType } from '../../world/typeKit.ts';
import type { WeaponModel, WeaponMounts } from './index.ts';

const DEG_TO_RAD = Math.PI / 180;

type Vec3 = readonly [number, number, number];
type TimeWindow = readonly [number, number];

interface BarcodeScannerFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
  coilKick?: number;
}

interface BarcodeScannerReloadConfig {
  handKeys: readonly PoseKey[];
  batteryGone: TimeWindow;
  oldBatteryVisible: TimeWindow;
  newBatteryVisible: TimeWindow;
}

interface BarcodeScannerViewmodel {
  fire: BarcodeScannerFireConfig;
  reload: BarcodeScannerReloadConfig;
}

// Sculpted ergonomic 90s supermarket scanner head: wider flared front scan hood (-Z)
// tapering cleanly into the rear deck and handle neck (+Z), keeping top flat along mounts.top.
const scannerHeadGeo = buildDeformedBoxGeometry(2, 3, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < -0.15) {
    const t = (-0.15 - z) / 0.35;
    nx *= 1 + 0.12 * t;
    if (y < 0) ny -= 0.06 * t;
  } else if (z > 0.15) {
    const t = (z - 0.15) / 0.35;
    nx *= 1 - 0.12 * t;
    if (y < 0) ny += 0.14 * t;
  }
  if (Math.abs(x) > 0.38 && Math.abs(y) > 0.38) {
    nx *= 0.88;
    ny *= 0.9;
  }
  return [nx, ny, z];
});
scannerHeadGeo.userData.shared = true;

// Contoured checkout-scanner pistol grip.
const scannerGripGeo = buildDeformedBoxGeometry(2, 3, 2, (x, y, z) => {
  let nx = x;
  let nz = z;
  if (Math.abs(x) > 0.35 && Math.abs(z) > 0.35) {
    nx *= 0.86;
    nz *= 0.9;
  }
  return [nx, y, nz];
});
scannerGripGeo.userData.shared = true;

// Helical coiled checkout-cord stub hanging neatly from the base of the pistol grip.
const coiledCordGeo = (() => {
  const points = [];
  const turns = 2.5;
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    const r = 0.0085 * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5);
    points.push(new THREE.Vector3(
      Math.cos(angle) * r,
      -0.154 - t * 0.038,
      0.038 + t * 0.012 + Math.sin(angle) * r * 0.75,
    ));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.003, 5, false);
  geo.userData.shared = true;
  return geo;
})();

let cachedScannerDecalTex: THREE.CanvasTexture | null = null;
function getScannerDecalTexture(): THREE.CanvasTexture | null {
  if (cachedScannerDecalTex) return cachedScannerDecalTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1b1f27';
  ctx.fillRect(0, 0, 160, 48);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(3, 3, 154, 19);
  ctx.fillStyle = '#ff1e2e';
  ctx.fillRect(3, 23, 154, 3);
  drawType(ctx, 'SCAN-PRO 9000', 8, 17, {
    role: 'stencil', size: 15, fill: '#1b1f27', align: 'left', baseline: 'alphabetic', maxWidth: 144, outline: false,
  });
  drawType(ctx, 'CLASS 3B LASER', 8, 41, {
    role: 'hazard', size: 12, fill: '#ffd23f', align: 'left', baseline: 'alphabetic', maxWidth: 144,
  });
  cachedScannerDecalTex = new THREE.CanvasTexture(canvas);
  cachedScannerDecalTex.colorSpace = THREE.SRGBColorSpace;
  cachedScannerDecalTex.userData.shared = true;
  return cachedScannerDecalTex;
}

function buildBatteryPack(vm: GunColors): THREE.Group {
  const pack = new THREE.Group();
  pack.name = 'scannerBattery';
  const darkMat = new THREE.MeshStandardMaterial({
    color: vm.darkColor, roughness: 0.65, metalness: 0.15, flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: vm.coilColor, roughness: 0.35, metalness: 0.65, flatShading: true,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.042, 0.058), darkMat);
  pack.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.01, 0.06), accentMat);
  stripe.position.set(0, -0.008, 0);
  pack.add(stripe);
  const contacts = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.012, 0.032), accentMat);
  contacts.position.set(0, 0.024, 0);
  pack.add(contacts);
  const baseLip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.062), darkMat);
  baseLip.position.set(0, -0.021, 0);
  pack.add(baseLip);
  return pack;
}

function buildGun(vm: GunColors) {
  const gun = new THREE.Group();
  const mat = (color: number | undefined, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15, flatShading: true, ...opts });

  const bodyMat = mat(vm.bodyColor, { roughness: 0.42, metalness: 0.12 });
  const darkMat = mat(vm.darkColor, { roughness: 0.7, metalness: 0.15 });
  const gripMat = mat(vm.gripColor, { roughness: darkMat.roughness, metalness: darkMat.metalness });
  const metalMat = mat(vm.metalColor, { roughness: 0.28, metalness: 0.72 });
  const coilMat = mat(vm.coilColor, { roughness: 0.25, metalness: 0.8, emissive: vm.coilColor, emissiveIntensity: 0.15 });
  const sightMat = mat(vm.sightColor, { emissive: vm.sightColor, emissiveIntensity: 0.8, roughness: 0.2 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: vm.windowColor,
    emissive: vm.windowColor,
    emissiveIntensity: 0.65,
    roughness: 0.18,
    metalness: 0.1,
    flatShading: true,
  });

  function box(name: string, size: Vec3, at: Vec3, material: THREE.Material, parent: THREE.Object3D = gun, geo: THREE.BufferGeometry | null = null): THREE.Mesh {
    const mesh = new THREE.Mesh(geo ?? new THREE.BoxGeometry(...size), material);
    if (geo) mesh.scale.set(...size);
    mesh.name = name;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  function tube(name: string, radius: number, length: number, at: Vec3, material: THREE.Material, parent: THREE.Object3D = gun, axis: 'x' | 'y' | 'z' = 'z', segs = 10): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segs), material);
    mesh.name = name;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  // Sculpted ergonomic scanner head & undercarriage (behind shortBarrel cut plane z = -0.187)
  box('scannerHead', [0.068, 0.064, 0.21], [0, 0.008, -0.075], bodyMat, gun, scannerHeadGeo);
  box('underCarriage', [0.058, 0.024, 0.19], [0, -0.034, -0.07], darkMat);

  // Front scan emitter hood with recessed bezel surround, angled rubber bumper corners & lens rim
  // (fresh geometries for prepareShortBarrel safety)
  box('frontBezel', [0.078, 0.062, 0.042], [0, 0.008, -0.195], darkMat);
  box('bezelTopRim', [0.074, 0.008, 0.012], [0, 0.034, -0.216], metalMat);
  box('bezelBottomRim', [0.074, 0.008, 0.012], [0, -0.018, -0.216], metalMat);
  for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const bumper = box('hoodBumper', [0.014, 0.014, 0.036], [sx * 0.038, 0.008 + sy * 0.028, -0.196], darkMat);
    bumper.rotation.z = sx * sy * 0.45;
  }
  const emitterWindow = box('emitterWindow', [0.06, 0.032, 0.012], [0, 0.008, -0.214], windowMat);
  tube('emitterLensRim', 0.018, 0.012, [0, 0.008, -0.218], metalMat, gun, 'z', 12);
  tube('emitterLens', 0.015, 0.018, [0, 0.008, -0.22], windowMat);

  // External over-volted capacitor coils & upper side anodized heatsink cooling fins
  const coilGroup = new THREE.Group();
  coilGroup.name = 'capacitorCoils';
  gun.add(coilGroup);
  for (const x of [-0.038, 0.038]) {
    tube('capacitorRail', 0.011, 0.15, [x, 0.006, -0.095], metalMat, coilGroup);
    for (const z of [-0.045, -0.08, -0.115, -0.15]) {
      tube('copperWinding', 0.015, 0.018, [x, 0.006, z], coilMat, coilGroup);
    }
  }
  for (const sx of [-1, 1]) {
    for (const z of [-0.055, -0.095, -0.135]) {
      box('heatsinkFin', [0.008, 0.005, 0.024], [sx * 0.036, 0.028, z], metalMat);
    }
  }

  // Right-side retail/laser hazard decal (upper right flank, away from left mounts)
  const decalTex = getScannerDecalTexture();
  const decalMat = decalTex
    ? new THREE.MeshStandardMaterial({ map: decalTex, roughness: 0.42, metalness: 0.1 })
    : darkMat;
  const decal = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.016, 0.072), decalMat);
  decal.name = 'scannerDecal';
  decal.position.set(0.0355, 0.03, -0.085);
  gun.add(decal);

  // Top sight post & recessed bezel frame around rear charge status LEDs (clear of ADS ray at y = 0.072)
  box('rearHood', [0.046, 0.014, 0.036], [0, 0.046, 0.005], darkMat);
  box('ledBezel', [0.044, 0.006, 0.02], [0, 0.054, 0.008], metalMat);
  box('frontSightPost', [0.01, 0.03, 0.014], [0, 0.048, -0.185], darkMat);
  box('frontSightTip', [0.014, 0.008, 0.012], [0, 0.066, -0.185], sightMat);

  const chargeLeds: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>[] = [0, 1, 2].map((i) => {
    const ledMat = new THREE.MeshStandardMaterial({
      color: vm.sightColor,
      emissive: vm.sightColor,
      emissiveIntensity: 0.15,
      roughness: 0.25,
      flatShading: true,
    });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.006, 0.012), ledMat);
    led.name = `chargeLed${i}`;
    led.position.set(-0.013 + i * 0.013, 0.058, 0.008);
    gun.add(led);
    return led;
  });

  // Ergonomic checkout grip, ribs, trigger, trigger guard bow & helical checkout-cord stub
  const grip = box('pistolGrip', [0.042, 0.115, 0.048], [0, -0.088, 0.018], gripMat, gun, scannerGripGeo);
  grip.rotation.x = 0.28;
  for (const y of [-0.072, -0.1]) {
    const rib = box('gripRib', [0.044, 0.007, 0.038], [0, y, 0.019], darkMat);
    rib.rotation.x = 0.28;
  }
  const trigger = box('trigger', [0.018, 0.044, 0.016], [0, -0.062, -0.02], coilMat);
  trigger.rotation.x = -0.15;
  box('triggerGuardBottom', [0.02, 0.007, 0.046], [0, -0.088, -0.02], darkMat);
  const guardFront = box('triggerGuardFront', [0.02, 0.046, 0.007], [0, -0.064, -0.042], darkMat);
  guardFront.rotation.x = 0.15;

  const cordGroup = new THREE.Group();
  cordGroup.name = 'checkoutCord';
  gun.add(cordGroup);
  const boot = tube('cordStrainRelief', 0.0085, 0.018, [0, -0.148, 0.036], darkMat, cordGroup, 'y', 8);
  boot.rotation.x = 0.28;
  const cordCoil = new THREE.Mesh(coiledCordGeo, darkMat);
  cordCoil.name = 'coiledCordStub';
  cordGroup.add(cordCoil);

  // Removable lithium battery pack seated at the bottom of the frame
  const battery = buildBatteryPack(vm);
  battery.position.set(0, -0.062, -0.11);
  gun.add(battery);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.008, -0.232);
  gun.add(muzzle);

  const mounts: WeaponMounts = {
    barrel: { position: [0, 0.008, -0.222], radius: 0.022, size: { w: 0.068, h: 0.052 } },
    top: { position: [-0.022, 0.04, -0.075] },
    side: { position: [0.052, 0.006, -0.095] },
    grip: { position: [0, -0.088, 0.018], rotation: [0.28, 0, 0], size: { w: 0.042, h: 0.115, d: 0.048 } },
    magazine: { parent: battery, position: [0, -0.021, 0], gunId: 'barcodeScanner' },
    sticker: { position: [-0.035, 0.008, -0.085] },
  };

  return { gun, muzzle, trigger, emitterWindow, windowMat, coilGroup, chargeLeds, battery, mounts };
}

export function buildBarcodeScannerDisplay(def: SkinColorWeaponDef): THREE.Group {
  return buildGun(resolveGunColors(def)).gun;
}

export function buildBarcodeScannerModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as BarcodeScannerViewmodel;
  const colors = resolveGunColors(def, skinId);
  const { gun, muzzle, trigger, windowMat, coilGroup, chargeLeds, battery, mounts } = buildGun(colors);
  const { leftArm } = buildPistolArms(gun);
  const heldBattery = buildBatteryPack(colors);
  heldBattery.name = 'heldScannerBattery';
  heldBattery.position.set(-0.01, -0.042, -0.05);
  heldBattery.visible = false;
  leftArm.add(heldBattery);

  const triggerRestX = trigger.rotation.x;

  return {
    root: gun,
    muzzle,
    mounts,
    animate({ sinceFire, reloadProgress, reloadWeight, chargeProgress = 0 }) {
      const f = vm.fire;
      const firePull = sinceFire < f.pressSeconds
        ? sinceFire / f.pressSeconds
        : Math.max(0, 1 - (sinceFire - f.pressSeconds) / f.releaseSeconds);
      const squeeze = Math.max(firePull, chargeProgress * 0.85);
      trigger.rotation.x = triggerRestX + squeeze * f.triggerDegrees * DEG_TO_RAD;

      // Capacitor coils hum and emitter window brightens as charge builds
      windowMat.emissiveIntensity = 0.65 + chargeProgress * 1.6 + firePull * 1.2;
      coilGroup.position.z = -chargeProgress * 0.006 + firePull * (f.coilKick ?? 0.01);
      const check = reloadWeight * (THREE.MathUtils.smoothstep(reloadProgress, 0.79, 0.84)
        - THREE.MathUtils.smoothstep(reloadProgress, 0.84, 0.96));
      chargeLeds.forEach((led, index) => {
        const threshold = (index + 1) / (chargeLeds.length + 0.2);
        led.material.emissiveIntensity = chargeProgress >= threshold ? 1.8 : 0.15 + chargeProgress * 0.4 + check * 1.4;
      });

      const r = vm.reload;
      samplePose(r.handKeys, reloadProgress, leftArm.position, leftArm.rotation);
      leftArm.position.multiplyScalar(reloadWeight);
      leftArm.rotation.set(
        leftArm.rotation.x * reloadWeight,
        leftArm.rotation.y * reloadWeight,
        leftArm.rotation.z * reloadWeight,
      );
      const during = ([a, b]: TimeWindow): boolean => reloadWeight > 0.5 && reloadProgress > a && reloadProgress < b;
      battery.visible = !during(r.batteryGone);
      if (reloadWeight > 0) heldBattery.position.set(-0.01, -0.042, -0.05);
      heldBattery.visible = during(r.oldBatteryVisible) || during(r.newBatteryVisible);
    },
    set leftHandVisible(visible: boolean) {
      leftArm.visible = visible;
    },
  };
}
