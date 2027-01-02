// =============================================================================
// BOGO MODEL (first person & the claw machine's chute display): AKIMBO.
// Buy One Get One: two compact clearance-red label-tagger SMGs, one in each hand.
// Each gun: a sculpted beveled receiver with molded vent louvers, a white label
// roll on top at the back, a stubby shrouded barrel with beveled muzzle crown,
// a stick magazine ahead of the trigger, contoured pistol grip, and a corner-
// beveled yellow price tag with eyelet on a knotted string on its outer side.
// The LEFT gun is the right one mirrored (a group scaled -1 in x: Three.js flips
// the faces for it), so all surface graphics stay symmetric (no mirrored text).
// =============================================================================

import * as THREE from 'three';
import { resolveGunColors } from '../skinPalette.ts';
import type { GunColors, SkinColorWeaponDef } from '../skinPalette.ts';
import { buildDeformedBoxGeometry } from '../../player/body.ts';
import { buildPistolArms } from './arms.ts';
import { createUpgradeVisuals } from './upgradeParts.ts';
import type { UpgradeVisuals } from './upgradeParts.ts';
import type { WeaponModel, WeaponMounts } from './index.ts';

const DEG_TO_RAD = Math.PI / 180;
const smooth = (t: number): number => t * t * (3 - 2 * t);

type TimeWindow = readonly [number, number];

interface BogoFireConfig {
  pressSeconds: number;
  releaseSeconds: number;
  triggerDegrees: number;
  kickSeconds: number;
  kickBack: number;
  kickPitchDegrees: number;
}

interface BogoReloadConfig {
  tipIn: number;
  tipOut: number;
  magazineDrop: TimeWindow;
  magazineIn: TimeWindow;
  dropMeters: number;
  insertMeters: number;
  slapLength: number;
  flick: TimeWindow;
  turns: readonly [TimeWindow, TimeWindow];
  tipPitchDegrees: number;
  waitDipDegrees: number;
  flickDegrees: number;
  slapDegrees: number;
  rollDegrees: number;
  tipYawDegrees: number;
  tipInMeters: number;
  tipUpMeters: number;
  waitDropMeters: number;
  slapMeters: number;
  tipBackMeters: number;
}

interface BogoViewmodel {
  gunYawDegrees: number;
  gunRollDegrees: number;
  gunSpacing: number;
  adsGunSpacing?: number;
  fire: BogoFireConfig;
  reload: BogoReloadConfig;
}

interface BogoUpgradeVisuals extends UpgradeVisuals {
  perGun: UpgradeVisuals[];
}

// Sculpted bevelled compact SMG receiver shell (flat top for bogoDeck & build seam).
const bogoReceiverGeo = buildDeformedBoxGeometry(2, 3, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < -0.22) {
    const t = (-0.22 - z) / 0.28;
    nx *= 1 - 0.1 * t;
    if (y > 0) ny -= 0.06 * t;
  }
  if (Math.abs(x) > 0.36 && Math.abs(y) > 0.36) {
    nx *= 0.86;
    ny *= 0.9;
  }
  return [nx, ny, z];
});
bogoReceiverGeo.userData.shared = true;

// Sculpted bevelled pistol grip shell.
const bogoGripGeo = buildDeformedBoxGeometry(2, 3, 2, (x, y, z) => {
  let nx = x;
  let nz = z;
  if (Math.abs(x) > 0.35 && Math.abs(z) > 0.35) {
    nx *= 0.86;
    nz *= 0.9;
  }
  return [nx, y, nz];
});
bogoGripGeo.userData.shared = true;

// Classic retail hang-tag card with clipped upper shoulders (+Y corners angled inward along Z).
const bogoTagCardGeo = buildDeformedBoxGeometry(1, 2, 2, (x, y, z) => {
  let nz = z;
  if (y > 0.2 && Math.abs(z) > 0.25) {
    nz *= 0.62;
  }
  return [x, y, nz];
});
bogoTagCardGeo.userData.shared = true;

/** One gun, pointing down -Z, the grip below its back end (where buildPistolArms puts the right hand). */
function buildGun(colors: GunColors) {
  const gun = new THREE.Group();
  gun.name = 'bogoGun';
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (key: string): THREE.MeshStandardMaterial => {
    if (!materials.has(key)) {
      const metal = key === 'metalColor';
      const dark = key === 'darkColor' || key === 'gripColor';
      const sight = key === 'sightColor';
      materials.set(key, new THREE.MeshStandardMaterial({
        color: colors[key],
        roughness: metal ? 0.3 : dark ? 0.75 : key === 'labelColor' ? 0.8 : 0.4,
        metalness: metal ? 0.6 : 0.08,
        flatShading: true,
        ...(sight ? { emissive: colors[key], emissiveIntensity: 0.6 } : {}),
      }));
    }
    return materials.get(key)!;
  };
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, key: string, parent: THREE.Object3D = gun, geo: THREE.BufferGeometry | null = null): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo ?? new THREE.BoxGeometry(w, h, d), mat(key));
    if (geo) mesh.scale.set(w, h, d);
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const cylinder = (name: string, radius: number, length: number, x: number, y: number, z: number, key: string, axis: 'x' | 'y' | 'z' = 'z', parent: THREE.Object3D = gun, sides = 12, radiusFront = radius): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radiusFront, length, sides), mat(key));
    mesh.name = name;
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // Sculpted clearance-red receiver, flat dark top deck, stepped frame & molded louver vents
  box('bogoReceiver', 0.05, 0.064, 0.2, 0, 0, -0.06, 'bodyColor', gun, bogoReceiverGeo);
  box('bogoDeck', 0.044, 0.01, 0.12, 0, 0.037, -0.1, 'darkColor');
  box('bogoFrame', 0.053, 0.014, 0.204, 0, -0.035, -0.06, 'darkColor');
  box('bogoVentRecess', 0.051, 0.022, 0.048, 0, 0.008, -0.125, 'darkColor');
  for (const z of [-0.11, -0.125, -0.14]) {
    const louver = box('bogoVent', 0.0535, 0.015, 0.005, 0, 0.008, z, 'metalColor');
    louver.rotation.x = 0.25;
  }
  cylinder('bogoPinFront', 0.0035, 0.054, 0, -0.016, -0.135, 'metalColor', 'x', gun, 6);
  cylinder('bogoPinRear', 0.0035, 0.054, 0, -0.016, 0.015, 'metalColor', 'x', gun, 6);

  // Label roll on top at the back (its ammunition), cradled in two cheeks
  for (const x of [-0.02, 0.02]) box('bogoRollCheek', 0.005, 0.03, 0.04, x, 0.05, 0.005, 'darkColor');
  const roll = cylinder('bogoRoll', 0.022, 0.032, 0, 0.062, 0.005, 'labelColor', 'x');
  cylinder('bogoRollBand', 0.0225, 0.008, 0, 0.062, 0.005, 'bodyColor', 'x');
  cylinder('bogoRollHub', 0.009, 0.036, 0, 0.062, 0.005, 'darkColor', 'x', gun, 8);

  // Stubby shrouded barrel with beveled muzzle crown, dark bore & glowing bead sight (fresh geometries for prepareShortBarrel)
  cylinder('bogoShroud', 0.018, 0.06, 0, 0.004, -0.185, 'darkColor');
  cylinder('bogoBarrel', 0.011, 0.05, 0, 0.004, -0.235, 'metalColor');
  cylinder('bogoCollar', 0.016, 0.012, 0, 0.004, -0.254, 'metalColor');
  cylinder('bogoMuzzleCrown', 0.016, 0.008, 0, 0.004, -0.263, 'darkColor', 'z', gun, 12, 0.0125);
  cylinder('bogoMuzzleBore', 0.009, 0.002, 0, 0.004, -0.267, 'darkColor', 'z', gun, 10);
  box('bogoBead', 0.01, 0.012, 0.012, 0, 0.05, -0.15, 'sightColor');

  // Sculpted pistol grip with rib, trigger & guard
  const grip = box('bogoGrip', 0.04, 0.115, 0.048, 0, -0.092, 0.022, 'gripColor', gun, bogoGripGeo);
  grip.rotation.x = 0.3;
  const gripRib = box('bogoGripRib', 0.042, 0.008, 0.038, 0, -0.092, 0.023, 'darkColor');
  gripRib.rotation.x = 0.3;
  const trigger = box('bogoTrigger', 0.01, 0.026, 0.012, 0, -0.06, -0.012, 'metalColor');
  box('bogoGuard', 0.02, 0.008, 0.06, 0, -0.084, -0.03, 'darkColor');

  // Stick magazine ahead of the trigger (a group: the reload drops it and slides a fresh one up)
  const magazine = new THREE.Group();
  magazine.name = 'bogoMagazine';
  magazine.position.set(0, -0.08, -0.095);
  gun.add(magazine);
  box('bogoMagBody', 0.03, 0.11, 0.04, 0, 0, 0, 'darkColor', magazine);
  box('bogoMagBand', 0.033, 0.02, 0.043, 0, -0.035, 0, 'accentColor', magazine);
  box('bogoMagFloor', 0.034, 0.01, 0.046, 0, -0.058, 0, 'gripColor', magazine);

  // Corner-beveled yellow price tag on knotted string with metal eyelet & border trim (symmetric, no mirrored text)
  const tag = new THREE.Group();
  tag.name = 'bogoTag';
  tag.position.set(0.027, -0.012, 0.03);
  gun.add(tag);
  box('bogoTagString', 0.002, 0.03, 0.002, 0.002, -0.015, 0, 'labelColor', tag);
  box('bogoTagKnot', 0.0045, 0.0045, 0.0045, 0.0022, -0.026, 0, 'labelColor', tag);
  box('bogoTagCard', 0.003, 0.036, 0.026, 0.003, -0.044, 0, 'accentColor', tag, bogoTagCardGeo);
  box('bogoTagBorder', 0.0032, 0.03, 0.021, 0.003, -0.045, 0, 'labelColor', tag, bogoTagCardGeo);
  cylinder('bogoTagEyelet', 0.0042, 0.0036, 0.003, -0.031, 0, 'metalColor', 'x', tag, 8);
  box('bogoTagHole', 0.0038, 0.0042, 0.0042, 0.003, -0.031, 0, 'darkColor', tag);
  box('bogoTagStripe', 0.0036, 0.006, 0.019, 0.003, -0.05, 0, 'bodyColor', tag);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.004, -0.266);
  gun.add(muzzle);

  const mounts: WeaponMounts = {
    barrel: { position: [0, 0.004, -0.264], radius: 0.02, size: { w: 0.04, h: 0.04 } },
    top: { position: [0, 0.048, -0.09] },
    side: { position: [0.03, -0.004, -0.12] },
    grip: { position: [0, -0.092, 0.022], rotation: [0.3, 0, 0], size: { w: 0.04, h: 0.115, d: 0.048 } },
    magazine: { parent: magazine, position: [0, -0.06, 0], gunId: 'bogo' },
    sticker: { position: [-0.0255, -0.005, -0.04] }, // the inner side of the receiver
  };
  return { gun, muzzle, trigger, magazine, roll, tag, mounts };
}

/** The pair for the claw machine's chute: side by side, no hands. */
export function buildBogoDisplay(def: SkinColorWeaponDef): THREE.Group {
  const colors = resolveGunColors(def);
  const pair = new THREE.Group();
  const right = buildGun(colors);
  right.gun.position.x = 0.04;
  const mirror = new THREE.Group();
  mirror.scale.x = -1;
  const left = buildGun(colors);
  left.gun.position.x = 0.04;
  mirror.add(left.gun);
  pair.add(right.gun, mirror);
  pair.userData.skinTargets = [right, left].map(s => ({ root: s.gun, mounts: s.mounts })); // (models/index.js prints a skin on each)
  return pair;
}

export function buildBogoModel(def: SkinColorWeaponDef, skinId?: string | null): WeaponModel {
  const vm = def.viewmodel as unknown as BogoViewmodel;
  const colors = resolveGunColors(def, skinId);
  const root = new THREE.Group();
  root.name = 'bogoPair';

  // One side: pivot (placed and turned in) > kick (its own recoil and the reload roll) > the gun with its hand.
  const makeSide = (parent: THREE.Object3D) => {
    const built = buildGun(colors);
    const { leftArm } = buildPistolArms(built.gun);
    built.gun.remove(leftArm); // one hand per gun: no support hand
    const pivot = new THREE.Group();
    pivot.rotation.set(0, vm.gunYawDegrees * DEG_TO_RAD, vm.gunRollDegrees * DEG_TO_RAD);
    const kick = new THREE.Group();
    pivot.add(kick);
    kick.add(built.gun);
    parent.add(pivot);
    return { ...built, pivot, kick, since: Infinity };
  };
  const mirror = new THREE.Group();
  mirror.name = 'bogoLeftHand';
  mirror.scale.x = -1;
  const sides = [makeSide(root), makeSide(mirror)]; // [right, left]
  root.add(mirror); // (after the right gun: a search by name finds the right gun's parts first)
  let current = 1; // the gun that fired last (the first shot comes from the right)

  const magazineRest = sides[0].magazine.position.y;
  let lastTime: number | null = null;

  return {
    root,
    get muzzle() { return sides[current].muzzle; },
    mounts: sides[0].mounts,
    skinTargets: sides.map(s => ({ root: s.gun, mounts: s.mounts })),

    /** A gun fires ('left' / 'right'; none: the next one): it becomes the muzzle and takes the flash (Object3D.add moves it off the other gun). */
    onFire(flashObject: THREE.Object3D, side: 'left' | 'right' | null = null) {
      current = side === 'right' ? 0 : side === 'left' ? 1 : 1 - current;
      sides[current].since = 0;
      if (flashObject) sides[current].muzzle.add(flashObject);
    },

    /** Attachments, tier trim and stickers on both guns; show() fits the same on each. */
    createUpgradeVisuals(): BogoUpgradeVisuals {
      const each = sides.map(s => createUpgradeVisuals({ root: s.gun, muzzle: s.muzzle, mounts: s.mounts }, s.gun));
      return {
        parts: each[0].parts,
        perGun: each, // [right, left]
        show(state) { for (const u of each) u.show(state); },
      };
    },

    animate({ reloadProgress, reloadWeight, time = 0, aimAmount = 0, inspectTime = 0, inspectWeight = 0 }) {
      const dt = lastTime === null ? 0 : Math.max(0, time - lastTime);
      lastTime = time;
      const f = vm.fire;
      const r = vm.reload;
      const spacing = vm.gunSpacing + ((vm.adsGunSpacing ?? vm.gunSpacing) - vm.gunSpacing) * aimAmount;
      const reloading = reloadWeight > 0;
      const p = Math.min(1, Math.max(0, reloadProgress ?? 0));
      const ramp = (u: number, a: number, b: number): number => smooth(Math.min(1, Math.max(0, (u - a) / (b - a))));

      // One gun's turn of the reload, u 0..1 through it: how far it is tipped in (0..1), its magazine, and the slap.
      const turnOf = (u: number) => {
        if (u <= 0 || u >= 1) return { tip: 0, magOffset: 0, magVisible: true, slap: 0 };
        const tip = ramp(u, 0, r.tipIn) * (1 - ramp(u, r.tipOut, 1));
        const [d0, d1] = r.magazineDrop;
        const [i0, i1] = r.magazineIn;
        let magOffset = 0;
        let magVisible = true;
        if (u > d0 && u < d1) { const t = (u - d0) / (d1 - d0); magOffset = -t * t * r.dropMeters; }
        else if (u >= d1 && u <= i0) magVisible = false;
        else if (u > i0 && u < i1) magOffset = -(1 - smooth((u - i0) / (i1 - i0))) * r.insertMeters;
        // The slap: the moment the magazine seats, the gun jumps up a little and settles.
        const sinceSeat = u - i1;
        const slap = sinceSeat >= 0 && sinceSeat < r.slapLength ? Math.sin(Math.PI * sinceSeat / r.slapLength) : 0;
        return { tip, magOffset, magVisible, slap };
      };
      const flick = Math.sin(Math.PI * ramp(p, r.flick[0], r.flick[1])) * reloadWeight; // both guns, at the end

      sides.forEach((s, i) => {
        // sides[0] is the right gun, sides[1] the left; r.turns[0] is the left gun's turn, r.turns[1] the right's.
        const [t0, t1] = r.turns[i === 1 ? 0 : 1];
        const [o0, o1] = r.turns[i === 1 ? 1 : 0]; // the other gun's turn: this one waits, lowered
        const turn = reloading ? turnOf((p - t0) / (t1 - t0)) : turnOf(0);
        const wait = reloading ? ramp(p, o0, o0 + r.tipIn * (o1 - o0)) * (1 - ramp(p, o1 - r.tipIn * (o1 - o0), o1)) : 0;
        const w = reloadWeight;
        const tipPitch = (turn.tip * r.tipPitchDegrees - wait * r.waitDipDegrees + flick * r.flickDegrees - turn.slap * r.slapDegrees) * w;
        const tipRoll = -turn.tip * r.rollDegrees * w; // (rolled outward: the magazine well swings in toward the middle of the view)
        const tipYaw = turn.tip * r.tipYawDegrees * w;
        s.since += dt;
        // Its own kick: snaps back and up over pressSeconds, settles over kickSeconds.
        const k = s.since < f.pressSeconds ? s.since / f.pressSeconds : Math.max(0, 1 - (s.since - f.pressSeconds) / f.kickSeconds);
        const e = k * k;
        s.pivot.position.set(spacing, 0, 0);
        s.kick.position.set(
          -turn.tip * r.tipInMeters * w,
          e * f.kickBack * 0.25 + (turn.tip * r.tipUpMeters - wait * r.waitDropMeters + turn.slap * r.slapMeters) * w,
          e * f.kickBack + turn.tip * r.tipBackMeters * w,
        );
        s.kick.rotation.set((e * f.kickPitchDegrees + tipPitch) * DEG_TO_RAD, tipYaw * DEG_TO_RAD, tipRoll * DEG_TO_RAD);
        // Show the inner sticker on each gun in turn. The other hand stays at rest.
        const start = i === 1 ? 0 : 0.42;
        const u = inspectTime - start;
        const lift = inspectWeight * ramp(u, 0, 0.19) * (1 - ramp(u, 0.34, 0.58));
        s.kick.position.x -= lift * 0.055;
        s.kick.position.y += lift * 0.087;
        s.kick.position.z += lift * 0.032;
        s.kick.rotation.x += lift * 9 * DEG_TO_RAD;
        s.kick.rotation.y += lift * 43 * DEG_TO_RAD;
        s.kick.rotation.z -= lift * (30 - 17 * ramp(u, 0.18, 0.42)) * DEG_TO_RAD;
        const pull = s.since < f.pressSeconds ? s.since / f.pressSeconds
          : Math.max(0, 1 - (s.since - f.pressSeconds) / f.releaseSeconds);
        s.trigger.rotation.x = pull * f.triggerDegrees * DEG_TO_RAD;
        s.roll.rotation.x = -e * 0.5; // the label roll indexes with each shot
        s.tag.rotation.x = Math.sin(time * 2.3 + i) * 0.12 + e * 0.5 + lift * (0.35 - ramp(u, 0.14, 0.36) * 0.65); // swings, and jumps when its gun fires
        s.magazine.position.y = magazineRest + turn.magOffset * w;
        s.magazine.visible = reloadWeight > 0.5 ? turn.magVisible : true;
      });
    },

    set leftHandVisible(visible: boolean) { mirror.visible = visible; },
  };
}
