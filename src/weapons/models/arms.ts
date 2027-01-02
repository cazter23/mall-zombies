// =============================================================================
// FIRST-PERSON HANDS (shared by the pistol-style weapon models)
// The player's faceted hands and forearms holding a pistol-grip gun, in the gun's
// own coordinates (gun points down -Z, grip below its back end). Right hand wraps
// the grip with a shaped palm, distinct thumb, readable trigger index finger and
// grouped lower fingers; left hand braces the left side with a contoured palm,
// thumb, and 4 articulated curled support fingers, and can let go during a reload
// (the model animates `leftArm`). Tapered forearms with cuffed red polo sleeves.
// =============================================================================

import * as THREE from 'three';
import { feel } from '../../config/feel.ts';
import {
  placeLimb,
  makeBoxMesh,
  makeFacetedLimbMesh,
  buildDeformedBoxGeometry,
} from '../../player/body.ts';
import type { StandardMesh } from '../../player/body.ts';

export interface CuffedArmSegments {
  forearm: StandardMesh;
  sleeve: StandardMesh;
  cuff: StandardMesh;
  stripe: StandardMesh;
}

export interface PistolArmsOptions {
  leftOffset?: THREE.Vector3 | null;
  thumbOffset?: THREE.Vector3 | null;
  fingerSize?: THREE.Vector3 | null;
  fingerOffset?: THREE.Vector3 | null;
}

export interface PistolArmsResult {
  leftArm: THREE.Group;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Merges an array of non-indexed BufferGeometries into a single BufferGeometry.
 */
function mergeNonIndexedGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVertices = 0;
  for (const g of geometries) totalVertices += g.attributes.position.count;
  const positions = new Float32Array(totalVertices * 3);
  let offset = 0;
  for (const g of geometries) {
    const arr = g.attributes.position.array;
    positions.set(arr, offset);
    offset += arr.length;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  return merged;
}

// Shaped palm geometry bounded strictly within [-0.5, 0.5]^3:
// dorsal knuckle arch toward -Z, bevelled corners, and tapered wrist heel toward +Z.
const unitPalmGeo = buildDeformedBoxGeometry(2, 3, 3, (x, y, z) => {
  let nx = x;
  let ny = y;
  const nz = z;
  // Taper wrist heel (+Z) slightly and arch the knuckle line (-Z)
  if (z > 0.15) {
    const t = (z - 0.15) / 0.35;
    ny *= 1 - 0.16 * t;
    nx *= 1 - 0.12 * t;
  } else if (z < -0.15) {
    const k = (-0.15 - z) / 0.35;
    // Slight dorsal arch across the middle knuckles
    if (Math.abs(y) > 0.35) nx *= 1 - 0.12 * k;
  }
  // Bevel top/bottom dorsal outer edges so the palm reads as faceted rather than a slab
  if (Math.abs(y) > 0.32 && Math.abs(x) > 0.25) {
    nx *= 0.86;
    ny *= 0.94;
  }
  return [
    Math.max(-0.5, Math.min(0.5, nx)),
    Math.max(-0.5, Math.min(0.5, ny)),
    Math.max(-0.5, Math.min(0.5, nz)),
  ];
});

// Two-segment faceted thumb geometry bounded strictly within [-0.5, 0.5]^3:
// fuller metacarpal base at +Z, angled knuckle ridge near z = 0, tapered distal tip at -Z.
const unitThumbGeo = buildDeformedBoxGeometry(2, 2, 3, (x, y, z) => {
  let nx = x;
  let ny = y;
  if (z < 0) {
    const t = -z / 0.5; // 0 at knuckle -> 1 at thumb tip
    nx *= 1 - 0.22 * t;
    ny *= 1 - 0.24 * t;
    // Slight upward/inward pad angle toward tip
    ny += 0.13 * t * (1 - t * 0.5);
  } else {
    // Metacarpal base bevel
    const b = z / 0.5;
    if (Math.abs(y) > 0.3) nx *= 1 - 0.1 * b;
  }
  if (Math.abs(x) > 0.3 && Math.abs(y) > 0.3) {
    nx *= 0.88;
    ny *= 0.88;
  }
  return [
    Math.max(-0.5, Math.min(0.5, nx)),
    Math.max(-0.5, Math.min(0.5, ny)),
    z,
  ];
});

// 4 articulated, curled support fingers side-by-side along Z, bounded strictly within [-0.5, 0.5]^3
// so `supportFingers` keeps its exact collision/clearance box while showing 4 distinct faceted fingers.
const unitSupportFingersGeo = (() => {
  const parts = [];
  // 4 fingers (index at front -Z to pinky at back +Z) with natural reach variation
  const reaches = [0.94, 1.0, 0.95, 0.84];
  const zCenters = [-0.365, -0.12, 0.125, 0.365];
  const zWidth = 0.205;
  for (let i = 0; i < 4; i++) {
    const reach = reaches[i];
    const z0 = zCenters[i];
    const fingerGeo = buildDeformedBoxGeometry(3, 2, 1, (x, y, z) => {
      // Map x from [-0.5, 0.5] into [-0.5, -0.5 + reach]
      const u = x + 0.5; // 0 at palm base (-X) -> 1 at fingertip (+X)
      const nx = -0.5 + u * reach;
      // Two-segment curl: proximal slopes slightly down, distal curls up at the tip
      const curl = u < 0.55 ? -0.1 * (u / 0.55) : -0.1 + 0.22 * ((u - 0.55) / 0.45);
      const taperY = 1 - 0.24 * u;
      const taperZ = 1 - 0.18 * u * u;
      const ny = Math.max(-0.5, Math.min(0.5, y * taperY * 0.84 + curl));
      const nz = Math.max(-0.5, Math.min(0.5, z0 + z * zWidth * taperZ));
      return [nx, ny, nz];
    });
    parts.push(fingerGeo);
  }
  return mergeNonIndexedGeometries(parts);
})();

// 3 grouped faceted lower grip fingers (middle, ring, pinky) wrapping the front of the pistol grip,
// bounded within [-0.5, 0.5]^3.
const unitGripFingersGeo = (() => {
  const parts = [];
  const yCenters = [0.31, 0.0, -0.31];
  const xReaches = [1.0, 0.96, 0.88];
  for (let i = 0; i < 3; i++) {
    const y0 = yCenters[i];
    const reach = xReaches[i];
    const g = buildDeformedBoxGeometry(2, 1, 2, (x, y, z) => {
      const taper = 1 - 0.15 * Math.abs(x);
      const nx = x * reach;
      const ny = Math.max(-0.5, Math.min(0.5, y0 + y * 0.28 * taper));
      const nz = z * (0.78 + 0.22 * Math.cos(x * Math.PI * 0.8)) + 0.05 * Math.cos(x * Math.PI);
      return [nx, ny, Math.max(-0.5, Math.min(0.5, nz))];
    });
    parts.push(g);
  }
  return mergeNonIndexedGeometries(parts);
})();

function makeSkinMesh(geo: THREE.BufferGeometry, color: number, roughness = 0.76): StandardMesh {
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness, flatShading: true }));
}

/**
 * Adds a tapered forearm + cuffed employee polo sleeve (with ribbed cuff collar
 * and cream tipping stripe) from `wristPos` -> `elbowPos` -> `shoulderPos`.
 */
export function buildCuffedArmSegment(
  parent: THREE.Object3D,
  wristPos: THREE.Vector3,
  elbowPos: THREE.Vector3,
  shoulderPos: THREE.Vector3,
  forearmW = 0.058,
  forearmD = 0.054,
): CuffedArmSegments {
  const c = feel.body.colors;

  // Tapered forearm: slimmer at wrist, fuller at elbow
  const forearm = makeFacetedLimbMesh(c.skin, 0.82, 1.05, 0.76);
  placeLimb(forearm, wristPos, elbowPos, forearmW, forearmD);
  parent.add(forearm);

  // Tapered red polo sleeve from elbow into shoulder
  const sleeve = makeFacetedLimbMesh(c.shirt, 0.96, 1.06, 0.8);
  placeLimb(sleeve, elbowPos, shoulderPos, 0.09, 0.09);
  parent.add(sleeve);

  // Ribbed polo sleeve cuff band & cream uniform tipping stripe at the elbow transition
  const cuffStart = wristPos.clone().lerp(elbowPos, 0.92);
  const cuffEnd = elbowPos.clone().lerp(shoulderPos, 0.18);
  const cuff = makeFacetedLimbMesh(c.shirtTrim ?? c.shirt, 0.96, 1.0, 0.82);
  placeLimb(cuff, cuffStart, cuffEnd, 0.094, 0.094);
  parent.add(cuff);

  const stripeStart = cuffStart.clone().lerp(cuffEnd, 0.32);
  const stripeEnd = cuffStart.clone().lerp(cuffEnd, 0.62);
  const stripe = makeFacetedLimbMesh(c.shirtStripe ?? 0xf4e8d1, 1.0, 1.0, 0.75);
  placeLimb(stripe, stripeStart, stripeEnd, 0.097, 0.097);
  parent.add(stripe);

  const gold = makeFacetedLimbMesh(c.uniformGold);
  placeLimb(gold, cuffStart.clone().lerp(cuffEnd, 0.72), cuffStart.clone().lerp(cuffEnd, 0.86), 0.097, 0.097);
  parent.add(gold);

  // The embroidered sunset sits on the outward facet and follows the sleeve through reloads.
  const side = Math.sign(elbowPos.x);
  const badge = new THREE.Group();
  badge.name = 'galleriaSleevePatch';
  badge.position.copy(elbowPos).lerp(shoulderPos, .43)
    .add(V(side * .046, 0, 0).applyQuaternion(sleeve.quaternion));
  badge.quaternion.copy(sleeve.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side * Math.PI / 2, 0)));
  parent.add(badge);
  block(c.shirtTrim, .034, .044, .002, 0, 0, 0, badge);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(.010, 10), new THREE.MeshStandardMaterial({ color: c.uniformGold }));
  sun.position.set(0, .005, .002);
  badge.add(sun);
  block(c.shirtStripe, .024, .003, .001, 0, -.009, .002, badge);
  block(c.uniformGold, .018, .002, .001, 0, -.014, .002, badge);

  // The left wrist wears the staff-issue digital watch: the one bit of the uniform that is always in frame.
  if (side < 0 && c.watchBand != null) {
    const band = makeFacetedLimbMesh(c.watchBand, 1.0, 1.0, 0.9);
    placeLimb(band, wristPos.clone().lerp(elbowPos, 0.07), wristPos.clone().lerp(elbowPos, 0.15), forearmW * 1.16, forearmD * 1.16);
    band.name = 'staffWatch';
    parent.add(band);
    const face = makeBoxMesh(c.watchFace);
    face.scale.set(0.022, 0.006, 0.02);
    face.position.copy(wristPos).lerp(elbowPos, 0.11).add(V(0, forearmD * 0.62, 0).applyQuaternion(band.quaternion));
    face.quaternion.copy(band.quaternion);
    parent.add(face);
  }

  const tape = makeFacetedLimbMesh(c.shirtStripe, 1, 1);
  // Keep the cuff in frame at the wrist and leave the left watch unobstructed.
  const [tapeStart, tapeEnd] = side < 0 ? [.16, .31] : [.03, .2];
  placeLimb(tape, wristPos.clone().lerp(elbowPos, tapeStart), wristPos.clone().lerp(elbowPos, tapeEnd), forearmW * 1.09, forearmD * 1.09);
  tape.visible = false;
  parent.add(tape);
  for (const [part, mesh] of Object.entries({ forearm, sleeve, cuff, stripe, gold, badge, tape })) {
    mesh.userData.sleevePart = part;
  }
  return { forearm, sleeve, cuff, stripe };
}

/** A skin/sleeve-colored box at (x, y, z) inside `parent`. */
export function block(color: number, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D): StandardMesh {
  const mesh = makeBoxMesh(color);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/**
 * Adds both arms to `gun`. Returns { leftArm } (a group: move/hide it to animate the left hand).
 * Anything the left hand should carry during a reload can be added to `leftArm` by the caller.
 */
export function buildPistolArms(gun: THREE.Object3D, {
  leftOffset = null, thumbOffset = null, fingerSize = null, fingerOffset = null,
}: PistolArmsOptions = {}): PistolArmsResult {
  const c = feel.body.colors;

  // --- Right arm: faceted palm, grouped grip fingers, trigger index finger, thumb, tapered forearm + polo cuff ---
  const rightHand = makeSkinMesh(unitPalmGeo, c.skin);
  rightHand.name = 'rightPalm';
  rightHand.scale.set(0.062, 0.085, 0.075);
  rightHand.position.set(0.004, -0.1, 0.026);
  rightHand.rotation.x = 0.3; // matches the grip's angle
  gun.add(rightHand);

  // Grouped middle/ring/pinky fingers wrapping the front of the grip
  const gripFingers = makeSkinMesh(unitGripFingersGeo, c.skinShade ?? c.skin);
  gripFingers.name = 'rightGripFingers';
  gripFingers.scale.set(0.056, 0.058, 0.028);
  gripFingers.position.set(0.002, -0.105, -0.006);
  gripFingers.rotation.x = 0.3;
  gun.add(gripFingers);

  // Distinct readable index finger reaching forward onto the trigger
  const indexDrop = (thumbOffset?.y ?? 0) * 0.55;
  const indexFinger = makeSkinMesh(unitThumbGeo, c.skin);
  indexFinger.name = 'rightIndexFinger';
  indexFinger.scale.set(0.015, 0.016, 0.046);
  indexFinger.position.set(0.016, -0.064 + indexDrop, -0.008);
  indexFinger.rotation.set(0.08, -0.22, 0);
  gun.add(indexFinger);

  const thumb = makeSkinMesh(unitThumbGeo, c.skin);
  thumb.name = 'gripThumb';
  thumb.scale.set(0.02, 0.025, 0.05);
  thumb.position.set(-0.03, -0.055, -0.005);
  if (thumbOffset) thumb.position.add(thumbOffset); // wider receivers need a lower thumb
  gun.add(thumb);

  const rightSeg = buildCuffedArmSegment(
    gun,
    V(0.01, -0.13, 0.05),
    V(0.07, -0.38, 0.17),
    V(0.09, -0.5, 0.23),
    0.058,
    0.054,
  );
  rightSeg.cuff.name = 'rightCuff';

  // --- Left arm: faceted support palm, 4 curled support fingers, support thumb, tapered forearm + polo cuff ---
  const leftArm = new THREE.Group();
  gun.add(leftArm);

  const palm = makeSkinMesh(unitPalmGeo, c.skin);
  palm.name = 'supportPalm';
  palm.scale.set(0.028, 0.07, 0.1);
  palm.position.set(-0.042, -0.012, -0.025);
  leftArm.add(palm);

  // Distinct support thumb resting along the upper-back ridge of the support palm
  // (strictly within the palm's X/Y clearance so it never clips wide receivers or drums)
  const supportThumb = makeSkinMesh(unitThumbGeo, c.skinShade ?? c.skin);
  supportThumb.name = 'supportThumb';
  supportThumb.scale.set(0.015, 0.017, 0.042);
  supportThumb.position.set(-0.046, 0.012, 0.004);
  leftArm.add(supportThumb);

  const fingers = makeSkinMesh(unitSupportFingersGeo, c.skinShade ?? c.skin);
  fingers.name = 'supportFingers';
  fingers.scale.set(0.07, 0.024, 0.085);
  fingers.position.set(-0.012, -0.05, -0.025);
  if (fingerSize) fingers.scale.copy(fingerSize);
  if (fingerOffset) fingers.position.add(fingerOffset);
  leftArm.add(fingers);

  const leftSeg = buildCuffedArmSegment(
    leftArm,
    V(-0.05, -0.045, 0.005),
    V(-0.17, -0.33, 0.12),
    V(-0.21, -0.45, 0.17),
    0.056,
    0.052,
  );
  leftSeg.cuff.name = 'leftCuff';

  if (leftOffset) for (const part of leftArm.children) part.position.add(leftOffset);

  return { leftArm };
}
