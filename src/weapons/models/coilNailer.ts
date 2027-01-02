// =============================================================================
// HEAVY COIL NAILER MODEL (first person)
// A heavy-duty pneumatic roofing/pallet coil nailer: sculpted beveled pneumatic
// receiver, bolted low-profile top exhaust dome with diffuser vent, side air
// reservoir with end-caps, twin strap brackets and braided transfer hose, brass
// quick-connect coupler at the grip heel, steel punching driver nose, trigger
// guard, industrial hazard decal, and a cutaway wire-collated nail drum.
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

const DEG_TO_RAD = Math.PI / 180;

type Vec3 = readonly [number, number, number];
type TimeWindow = readonly [number, number];

interface CoilNailerFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
  nosePunch: number;
  capHop?: number;
}

interface CoilNailerReloadConfig {
  handKeys: readonly PoseKey[];
  drumGone: TimeWindow;
  oldDrumVisible: TimeWindow;
  newDrumVisible: TimeWindow;
}

interface CoilNailerViewmodel {
  fire: CoilNailerFireConfig;
  reload: CoilNailerReloadConfig;
}

// Sculpted pneumatic receiver: bevelled outer edges with a subtle front step while keeping
// the upper deck flat along mounts.top (x = -0.026) for build-seam stitching.
const receiverGeo = buildDeformedBoxGeometry(2, 3, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < -0.2) {
    const t = (-0.2 - z) / 0.3;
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

// Contoured bevelled pistol grip & foregrip shell.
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

// Curved braided pneumatic air-transfer line connecting airReservoir rear cap into receiver.
const airLineGeo = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.05, -0.006, -0.002),
    new THREE.Vector3(0.058, -0.002, 0.024),
    new THREE.Vector3(0.044, 0.014, 0.034),
    new THREE.Vector3(0.026, 0.018, 0.022),
  ]),
  14,
  0.005,
  6,
  false,
);
airLineGeo.userData.shared = true;

let cachedCoilDecalTex: THREE.CanvasTexture | null = null;
function getCoilDecalTexture(): THREE.CanvasTexture | null {
  if (cachedCoilDecalTex) return cachedCoilDecalTex;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#1b1e23';
  ctx.fillRect(0, 0, 160, 48);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(3, 3, 154, 18);
  ctx.fillStyle = '#d96b27';
  ctx.fillRect(3, 23, 154, 3);
  drawType(ctx, '! COIL-PRO', 8, 17, {
    role: 'hazard', size: 15, fill: '#1b1e23', align: 'left', baseline: 'alphabetic', maxWidth: 144, outline: false,
  });
  drawType(ctx, '150 PSI · HEAVY DUTY', 8, 41, {
    role: 'wayfinding', size: 12, fill: '#f1faee', align: 'left', baseline: 'alphabetic', maxWidth: 144,
  });
  cachedCoilDecalTex = new THREE.CanvasTexture(canvas);
  cachedCoilDecalTex.colorSpace = THREE.SRGBColorSpace;
  cachedCoilDecalTex.userData.shared = true;
  return cachedCoilDecalTex;
}

function buildDrum(vm: GunColors): THREE.Group {
  const drum = new THREE.Group();
  drum.name = 'coilDrum';
  const mat = (color: number | undefined, roughness = 0.55, metalness = 0.2): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  const drumMat = mat(vm.drumColor, 0.45, 0.18);
  const coilMat = mat(vm.coilColor, 0.3, 0.75);
  const darkMat = mat(vm.darkColor, 0.7, 0.15);
  const metalMat = mat(vm.metalColor, 0.3, 0.7);

  // Ribbed cutaway canister housing showing the collated wire-nail spool inside
  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.058, 12), drumMat);
  canister.name = 'drumCanister';
  drum.add(canister);

  // Upper & lower reinforced drum flange rims
  for (const y of [-0.026, 0.026]) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.008, 12), darkMat);
    rim.position.y = y;
    drum.add(rim);
  }

  // Wire-collated nail spool + 4 angled protruding collated nail ridges visible around the canister
  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.062, 12), coilMat);
  spool.name = 'nailCoilSpool';
  drum.add(spool);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.034, 0.008), coilMat);
    ridge.position.set(Math.cos(angle) * 0.051, 0, Math.sin(angle) * 0.051);
    ridge.rotation.set(0.18, -angle, 0);
    drum.add(ridge);
  }

  // Center cap & knurled hex hub nut
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.066, 8), darkMat);
  drum.add(cap);
  const hubNut = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.072, 6), metalMat);
  hubNut.name = 'drumHubNut';
  drum.add(hubNut);

  // Flanged metal hinge latch & thumb release lip
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.048, 0.028), metalMat);
  latch.position.set(0, 0.022, -0.042);
  drum.add(latch);
  const latchFlange = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.01, 0.014), darkMat);
  latchFlange.position.set(0, 0.006, -0.056);
  drum.add(latchFlange);
  return drum;
}

function buildGun(vm: GunColors) {
  const gun = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string): THREE.MeshStandardMaterial => {
    if (!materials.has(color)) {
      const isMetal = color === 'metalColor' || color === 'coilColor';
      const isSight = color === 'sightColor';
      materials.set(color, new THREE.MeshStandardMaterial({
        color: vm[color],
        roughness: isSight ? 0.2 : isMetal ? 0.3 : 0.58,
        metalness: isMetal ? 0.68 : 0.12,
        ...(isSight ? { emissive: vm[color] } : {}),
        emissiveIntensity: isSight ? 0.7 : 0,
        flatShading: true,
      }));
    }
    return materials.get(color)!;
  };

  function box(name: string, size: Vec3, at: Vec3, color: string, parent: THREE.Object3D = gun, geo: THREE.BufferGeometry | null = null): THREE.Mesh {
    const mesh = new THREE.Mesh(geo ?? new THREE.BoxGeometry(...size), mat(color));
    if (geo) mesh.scale.set(...size);
    mesh.name = name;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  function tube(name: string, radius: number, length: number, at: Vec3, color: string, parent: THREE.Object3D = gun, axis: 'x' | 'y' | 'z' = 'z', segs = 12): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segs), mat(color));
    mesh.name = name;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
  }

  // Sculpted pneumatic body, stepped lower chassis, cooling ribs & through-bolts
  box('receiver', [0.078, 0.088, 0.23], [0, 0.008, -0.075], 'bodyColor', gun, receiverGeo);
  box('lowerChasis', [0.082, 0.022, 0.24], [0, -0.046, -0.075], 'darkColor');
  for (const z of [-0.02, -0.06, -0.1, -0.14]) {
    box('coolingRib', [0.084, 0.056, 0.01], [0, 0.008, z], 'darkColor');
  }
  for (const [y, z] of [[0.032, -0.175], [0.032, 0.02]]) {
    tube('housingBolt', 0.0045, 0.082, [0, y, z], 'metalColor', gun, 'x', 6);
  }

  // Right-side industrial hazard decal above airReservoir
  const decalTex = getCoilDecalTexture();
  const decalMat = decalTex
    ? new THREE.MeshStandardMaterial({ map: decalTex, roughness: 0.45, metalness: 0.12 })
    : mat('darkColor');
  const decal = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.022, 0.082), decalMat);
  decal.name = 'coilDecal';
  decal.position.set(0.0395, 0.03, -0.085);
  gun.add(decal);

  // Top pneumatic piston dome (low-profile so it clears ADS sightline at y = 0.094; thumps on each shot)
  const pistonCap = tube('pistonDome', 0.044, 0.018, [0, 0.059, -0.035], 'darkColor', gun, 'y', 12);
  tube('pistonGasket', 0.046, 0.006, [0, -0.007, 0], 'metalColor', pistonCap, 'y', 12);
  tube('exhaustRing', 0.034, 0.008, [0, 0.012, 0], 'metalColor', pistonCap, 'y', 10);
  box('exhaustDiffuser', [0.032, 0.01, 0.012], [0, 0.002, 0.04], 'metalColor', pistonCap);
  for (const [bx, bz] of [[-0.028, -0.022], [0.028, -0.022], [-0.028, 0.022], [0.028, 0.022]]) {
    tube('domeBolt', 0.0042, 0.008, [bx, 0.007, bz], 'metalColor', pistonCap, 'y', 6);
  }

  // Side air reservoir tube, domed end-caps, twin strap brackets & braided air-transfer hose
  tube('airReservoir', 0.022, 0.16, [0.05, -0.006, -0.085], 'metalColor');
  tube('reservoirCapFront', 0.0235, 0.012, [0.05, -0.006, -0.166], 'darkColor');
  tube('reservoirCapRear', 0.0235, 0.012, [0.05, -0.006, -0.004], 'darkColor');
  box('reservoirBand', [0.036, 0.028, 0.018], [0.042, -0.006, -0.13], 'darkColor');
  box('reservoirBandRear', [0.036, 0.028, 0.018], [0.042, -0.006, -0.04], 'darkColor');
  const airLine = new THREE.Mesh(airLineGeo, mat('darkColor'));
  airLine.name = 'airTransferLine';
  gun.add(airLine);

  // Heavy front guide & reciprocating driver nose (fresh geometries for prepareShortBarrel)
  box('frontBlock', [0.064, 0.072, 0.06], [0, 0.002, -0.215], 'darkColor');
  const nose = new THREE.Group();
  nose.name = 'driverNose';
  nose.position.set(0, -0.002, -0.245);
  gun.add(nose);
  box('noseGuide', [0.042, 0.048, 0.055], [0, 0, -0.02], 'metalColor', nose);
  tube('noseTip', 0.018, 0.038, [0, 0, -0.062], 'metalColor', nose);
  tube('noseSpringCollar', 0.021, 0.012, [0, 0, -0.05], 'darkColor', nose, 'z', 10);
  box('contactTrip', [0.012, 0.032, 0.045], [0, -0.022, -0.052], 'coilColor', nose);

  // Iron sights: open U-notch rear + raised front post clear of piston dome & ADS ray
  box('rearSightBase', [0.04, 0.012, 0.018], [0, 0.058, -0.105], 'darkColor');
  box('rearSightLeft', [0.009, 0.022, 0.018], [-0.0155, 0.072, -0.105], 'darkColor');
  box('rearSightRight', [0.009, 0.022, 0.018], [0.0155, 0.072, -0.105], 'darkColor');
  box('frontSightPost', [0.012, 0.048, 0.014], [0, 0.06, -0.225], 'darkColor');
  box('frontSightTip', [0.016, 0.01, 0.014], [0, 0.086, -0.225], 'sightColor');

  // Sculpted foregrip, contoured pistol grip with molded ribs, trigger guard & brass quick-connect air coupler
  box('foregripBrace', [0.068, 0.042, 0.08], [0, -0.068, -0.19], 'gripColor', gun, gripGeo);
  const grip = box('pistolGrip', [0.044, 0.12, 0.052], [0, -0.092, 0.022], 'gripColor', gun, gripGeo);
  grip.rotation.x = 0.28;
  for (const y of [-0.074, -0.102]) {
    const rib = box('gripRib', [0.046, 0.008, 0.04], [0, y, 0.023], 'darkColor');
    rib.rotation.x = 0.28;
  }
  const airCoupler = new THREE.Group();
  airCoupler.name = 'airCoupler';
  airCoupler.position.set(0, -0.15, 0.04);
  airCoupler.rotation.x = 0.3;
  gun.add(airCoupler);
  tube('airFitting', 0.013, 0.012, [0, 0, 0], 'metalColor', airCoupler, 'y', 8);
  tube('quickCouplerHex', 0.0095, 0.018, [0, -0.013, 0], 'coilColor', airCoupler, 'y', 6);
  tube('airHoseStub', 0.007, 0.022, [0, -0.03, 0.004], 'darkColor', airCoupler, 'y', 8);

  const trigger = box('trigger', [0.014, 0.03, 0.016], [0, -0.062, -0.02], 'coilColor');
  box('triggerGuardBottom', [0.02, 0.007, 0.048], [0, -0.088, -0.02], 'darkColor');
  const guardFront = box('triggerGuardFront', [0.02, 0.038, 0.007], [0, -0.07, -0.042], 'darkColor');
  guardFront.rotation.x = 0.16;

  // Round wire-collated nail drum beneath the frame
  const drum = buildDrum(vm);
  drum.position.set(0, -0.088, -0.105);
  gun.add(drum);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.002, -0.33);
  gun.add(muzzle);

  const mounts: WeaponMounts = {
    barrel: { parent: nose, position: [0, 0, -0.081], radius: 0.022, size: { w: 0.044, h: 0.048 } },
    top: { position: [-0.026, 0.052, -0.12] },
    side: { position: [0.072, -0.006, -0.11] },
    grip: { position: [0, -0.092, 0.022], rotation: [0.28, 0, 0], size: { w: 0.044, h: 0.12, d: 0.052 } },
    magazine: { parent: drum, position: [0, -0.03, 0], gunId: 'coilNailer' },
    sticker: { position: [-0.04, 0.008, -0.11] },
  };

  return { gun, muzzle, trigger, nose, pistonCap, drum, mounts };
}

export function buildCoilNailerDisplay(def: SkinColorWeaponDef): THREE.Group {
  return buildGun(resolveGunColors(def)).gun;
}

export function buildCoilNailerModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as CoilNailerViewmodel;
  const colors = resolveGunColors(def, skinId);
  const { gun, muzzle, trigger, nose, pistonCap, drum, mounts } = buildGun(colors);
  const { leftArm } = buildPistolArms(gun, {
    leftOffset: new THREE.Vector3(-0.004, -0.058, -0.165),
    fingerSize: new THREE.Vector3(0.078, 0.024, 0.09),
    thumbOffset: new THREE.Vector3(0, -0.014, 0),
  });
  const heldDrum = buildDrum(colors);
  heldDrum.name = 'heldCoilDrum';
  heldDrum.position.set(-0.02, -0.058, -0.165);
  heldDrum.visible = false;
  leftArm.add(heldDrum);

  const noseRestZ = nose.position.z;
  const capRestY = pistonCap.position.y;

  return {
    root: gun,
    muzzle,
    mounts,
    animate({ sinceFire, reloadProgress, reloadWeight }) {
      const f = vm.fire;
      const pull = sinceFire < f.pressSeconds
        ? sinceFire / f.pressSeconds
        : Math.max(0, 1 - (sinceFire - f.pressSeconds) / f.releaseSeconds);
      trigger.rotation.x = pull * f.triggerDegrees * DEG_TO_RAD;
      nose.position.z = noseRestZ - pull * f.nosePunch;
      pistonCap.position.y = capRestY + pull * (f.capHop ?? 0.006);

      const r = vm.reload;
      samplePose(r.handKeys, reloadProgress, leftArm.position, leftArm.rotation);
      leftArm.position.multiplyScalar(reloadWeight);
      leftArm.rotation.set(
        leftArm.rotation.x * reloadWeight,
        leftArm.rotation.y * reloadWeight,
        leftArm.rotation.z * reloadWeight,
      );
      const during = ([a, b]: TimeWindow): boolean => reloadWeight > 0.5 && reloadProgress > a && reloadProgress < b;
      drum.visible = !during(r.drumGone);
      if (reloadWeight > 0) heldDrum.position.set(-0.02, -0.058, -0.165);
      heldDrum.visible = during(r.oldDrumVisible) || during(r.newDrumVisible);
    },
    set leftHandVisible(visible: boolean) {
      leftArm.visible = visible;
    },
  };
}
