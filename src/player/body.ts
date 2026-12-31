// =============================================================================
// PLAYER BODY (first-person legs and torso)
// A faceted low-poly body under the camera so you see your own torso, legs and
// sneakers when you look down. Purely visual: no collision, not shootable.
//
// Animated in code every rendered frame:
//   - Hip height follows the camera height (stand -> crouch -> slide -> prone blend smoothly)
//   - Feet are placed by pose (walk cycle / slide / airborne / vault), then each knee is
//     solved so thigh + shin reach from hip to foot (simple two-bone IK).
// The arms live on the gun model instead (weapons/viewmodel.js).
// =============================================================================

import * as THREE from 'three';
import { feel } from '../config/feel.js';
import { wardrobeLook, wardrobeItems } from '../config/wardrobe.js';
import { knitTile } from './wardrobeAppearance.ts';

/** A mesh with a single standard material (what the body's helpers build). */
export type StandardMesh<TGeometry extends THREE.BufferGeometry = THREE.BufferGeometry> =
  THREE.Mesh<TGeometry, THREE.MeshStandardMaterial>;

/** Options for one rendered frame of the player body. */
export interface PlayerBodyUpdateOptions {
  firstPerson?: boolean;
}

/** The player fields the body animation reads each rendered frame. */
export interface PlayerBodyUpdateState {
  prevPosition: THREE.Vector3;
  position: THREE.Vector3;
  yaw: number;
  prevEyeHeight: number;
  eyeHeight: number;
  velocity: THREE.Vector3;
  grounded: boolean;
  stance: string;
  stats: { walkSpeed: number; sprintSpeed: number };
  isSprinting: boolean;
  vault: { progress: number | null } | null;
  pitch: number;
}

/** Visual effects the body can emit (wheel sparks during a slide). */
export interface PlayerBodyEffects {
  confetti(position: THREE.Vector3, direction: THREE.Vector3, options: { colors: readonly number[]; count: number; speed: number; size: number }): void;
}

/** The first-person body object returned by createPlayerBody. */
export interface PlayerBody {
  root: THREE.Group;
  setClothes(slot: string, item: string | null): void;
  setShoes(item: string | null): void;
  update(frameTime: number, player: PlayerBodyUpdateState, alpha: number, options?: PlayerBodyUpdateOptions): void;
}

export type BoxDeformFn = (x: number, y: number, z: number) => readonly [number, number, number];

interface PlayerLeg {
  side: number;
  thigh: StandardMesh;
  shin: StandardMesh;
  shoe: StandardMesh;
  sole: StandardMesh;
  wheel: StandardMesh;
  laces: StandardMesh[];
  straps: StandardMesh[];
  hip: THREE.Vector3;
  knee: THREE.Vector3;
  foot: THREE.Vector3;
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const KNEE_POLE = new THREE.Vector3(0, 0, -1); // knees bend forward (the body faces -Z)
const UP = new THREE.Vector3(0, 1, 0);
const unitBox = new THREE.BoxGeometry(1, 1, 1);

// 8-sided octagonal prism radius so flat top/bottom/left/right facets sit at +-0.5.
const OCT_RADIUS = 0.5 / Math.cos(Math.PI / 8);
const limbGeoCache = new Map<string, THREE.BufferGeometry>();

/**
 * Returns a unit-length (z in [-0.5, 0.5]) 8-sided faceted limb geometry whose
 * cross-section tapers from `startScale` at point `a` (z = -0.5) to `endScale`
 * at point `b` (z = +0.5), bounded within [-0.5, 0.5] when scales <= 1.
 */
function getFacetedLimbGeometry(startScale = 1, endScale = 1): THREE.BufferGeometry {
  const key = `${startScale.toFixed(3)}|${endScale.toFixed(3)}`;
  if (!limbGeoCache.has(key)) {
    const geo = new THREE.CylinderGeometry(
      endScale * OCT_RADIUS,
      startScale * OCT_RADIUS,
      1,
      8,
      1,
    );
    geo.rotateY(Math.PI / 8);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    limbGeoCache.set(key, geo);
  }
  return limbGeoCache.get(key)!;
}

/**
 * Deforms a subdivided unit box in [-0.5, 0.5]^3 using `fn(x, y, z) -> [nx, ny, nz]`
 * and computes flat-shaded vertex normals.
 */
export function buildDeformedBoxGeometry(segX: number, segY: number, segZ: number, fn: BoxDeformFn): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, segX, segY, segZ).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const [nx, ny, nz] = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
    pos.setXYZ(i, nx, ny, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

// Faceted sneaker upper bounded strictly within [-0.5, 0.5]^3:
// sloped vamp toward -Z (toe), tapered faceted toe box, and shaped ankle collar at +Z.
const unitSneakerGeo = buildDeformedBoxGeometry(2, 2, 4, (x, y, z) => {
  let nx = x;
  let ny = y;
  const nz = z;
  if (z < 0.05) {
    // Front vamp & toe box (-Z is forward): slope top down and taper width toward the toe
    const t = Math.min(1, (0.05 - z) / 0.55); // 0 at mid-foot -> 1 at toe tip
    if (y > 0) {
      ny = y * (1 - 0.52 * t) - 0.08 * t;
      // Bevel upper side ridges of the toe box
      if (Math.abs(x) > 0.2) nx *= 1 - 0.14 * t;
    }
    nx *= 1 - 0.24 * t * t;
  } else {
    // Ankle collar (+Z is heel): slight inward taper at the top rim and heel bevel
    const h = (z - 0.05) / 0.45;
    if (y > 0) nx *= 1 - 0.1 * h;
    if (z > 0.4 && Math.abs(x) > 0.2) nx *= 0.88;
  }
  return [
    Math.max(-0.5, Math.min(0.5, nx)),
    Math.max(-0.5, Math.min(0.5, ny)),
    Math.max(-0.5, Math.min(0.5, nz)),
  ];
});

// Faceted sneaker outsole bounded within [-0.5, 0.5]^3: tapered toe bumper at -Z.
const unitSoleGeo = buildDeformedBoxGeometry(2, 1, 4, (x, y, z) => {
  let nx = x;
  if (z < 0) {
    const t = Math.min(1, -z / 0.5);
    nx *= 1 - 0.22 * t * t;
  } else if (z > 0.35 && Math.abs(x) > 0.2) {
    nx *= 0.9;
  }
  return [nx, y, z];
});

/**
 * Stretches a unit mesh into a limb from `a` to `b` (in its parent's space).
 * `width` and `depth` are its thickness. Shared with the viewmodel arms.
 */
export function placeLimb(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, width: number, depth = width): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  if (length > 1e-6) mesh.quaternion.setFromUnitVectors(Z_AXIS, dir.divideScalar(length));
  mesh.scale.set(width, depth, length);
}

export function makeBoxMesh(color: number): StandardMesh {
  return new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true }));
}

export function makeFacetedLimbMesh(color: number, startScale = 1, endScale = 1, roughness = 0.8): StandardMesh {
  return new THREE.Mesh(
    getFacetedLimbGeometry(startScale, endScale),
    new THREE.MeshStandardMaterial({ color, roughness, flatShading: true }),
  );
}

// Two-bone IK: where does the knee go so thigh (l1) + shin (l2) connect hip to foot?
// If the foot is out of reach, it is pulled in to full leg length. Writes knee into `outKnee`.
const tmpDir = new THREE.Vector3();
const tmpPole = new THREE.Vector3();
function solveKnee(hip: THREE.Vector3, foot: THREE.Vector3, l1: number, l2: number, outKnee: THREE.Vector3, proneAmount = 0): void {
  tmpDir.subVectors(foot, hip);
  let d = tmpDir.length();
  if (d < 1e-6) {
    outKnee.copy(hip).add(KNEE_POLE);
    return;
  }
  tmpDir.divideScalar(d);
  const maxReach = l1 + l2 - 1e-3;
  if (d > maxReach) {
    foot.copy(hip).addScaledVector(tmpDir, maxReach);
    d = maxReach;
  }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-3);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d); // hip -> knee, measured along hip->foot
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along)); // how far the knee sticks out
  tmpPole.copy(KNEE_POLE).lerp(UP, proneAmount);
  tmpPole.addScaledVector(tmpDir, -tmpPole.dot(tmpDir));
  if (tmpPole.lengthSq() < 1e-6) tmpPole.set(0, 1, 0);
  tmpPole.normalize();
  outKnee.copy(hip).addScaledVector(tmpDir, along).addScaledVector(tmpPole, out);
}

export function createPlayerBody(scene: THREE.Scene, effects: PlayerBodyEffects | null = null): PlayerBody {
  const b = feel.body;
  const c = b.colors;

  const root = new THREE.Group(); // at the feet, turned with the player's yaw
  root.name = 'playerBody';
  scene.add(root);

  // Lower torso (children[0]): tapered faceted polo waist
  const torsoGeo = getFacetedLimbGeometry(0.94, 1.0).clone();
  torsoGeo.rotateX(Math.PI / 2); // align taper along Y
  const upperBody = new THREE.Group();
  upperBody.name = 'playerUpperBody';
  const shirtMat = new THREE.MeshStandardMaterial({ color: c.shirt, roughness: 0.78, flatShading: true });
  const cardiganMat = new THREE.MeshStandardMaterial({
    color: wardrobeLook.knit.wool,
    map: knitTile(6, 4),
    roughness: 0.88,
    flatShading: true,
  });
  const cardiganTrimMat = new THREE.MeshStandardMaterial({
    color: wardrobeLook.knit.cuff,
    map: knitTile(4, 2),
    roughness: 0.9,
    flatShading: true,
  });
  const vestMat = new THREE.MeshStandardMaterial({ color: wardrobeLook.vest.cloth, roughness: 0.82, flatShading: true });
  const vestTapeMat = new THREE.MeshStandardMaterial({
    color: wardrobeLook.vest.tape,
    emissive: wardrobeLook.vest.tape,
    emissiveIntensity: 0.25,
    roughness: 0.5,
    flatShading: true,
  });
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  const belt = new THREE.Mesh(
    torsoGeo,
    new THREE.MeshStandardMaterial({ color: c.belt, roughness: 0.65, flatShading: true }),
  );
  // Small brass belt buckle on the front (-Z) of the belt
  const buckle = makeBoxMesh(c.buckle ?? 0xd4af37);
  buckle.scale.set(0.18, 0.92, 0.08);
  buckle.position.set(0, 0, -0.49);
  belt.add(buckle);

  const addDetail = (parent: THREE.Object3D, color: number, size: readonly [number, number, number], position: readonly [number, number, number]): StandardMesh => {
    const detail = makeBoxMesh(color);
    detail.scale.set(...size);
    detail.position.set(...position);
    parent.add(detail);
    return detail;
  };
  const pack = new THREE.Group();
  pack.name = 'wardrobeFannyPack';
  pack.position.set(0, 0.025, 0);
  const packStrap = new THREE.Mesh(
    torsoGeo,
    new THREE.MeshStandardMaterial({ color: 0x21464c, roughness: 0.82, flatShading: true }),
  );
  packStrap.scale.set(b.waistWidth + 0.022, 0.032, b.waistDepth + 0.022);
  pack.add(packStrap);
  const pouchGroup = new THREE.Group();
  pouchGroup.position.set(-0.085, -0.005, -0.125);
  pouchGroup.rotation.set(-0.10, 0.22, 0);
  pack.add(pouchGroup);
  const pouch = new THREE.Mesh(unitSneakerGeo,
    new THREE.MeshStandardMaterial({ color: wardrobeItems.fannyPack.color, roughness: .8, flatShading: true }));
  pouch.scale.set(0.18, 0.105, 0.105);
  pouchGroup.add(pouch);
  addDetail(pouchGroup, 0x21464c, [0.145, 0.012, 0.020], [0, 0.044, -0.028]);
  addDetail(pouchGroup, c.shirtStripe, [0.020, 0.015, 0.010], [0.048, 0.049, -0.039]);
  pack.visible = false;

  const cardiganFront = new THREE.Group();
  cardiganFront.name = 'wardrobeCardigan';
  const placket = new THREE.Mesh(unitBox, cardiganTrimMat);
  placket.scale.set(0.042, 0.35, 0.016);
  placket.position.set(0, 0.26, -0.102);
  cardiganFront.add(placket);
  const cardiganHem = new THREE.Mesh(torsoGeo, cardiganTrimMat);
  cardiganHem.scale.set(b.waistWidth + 0.012, 0.036, b.waistDepth + 0.012);
  cardiganHem.position.set(0, 0.068, 0);
  cardiganFront.add(cardiganHem);
  for (const y of [0.36, 0.29, 0.22, 0.15]) {
    addDetail(cardiganFront, wardrobeLook.knit.trim, [0.018, 0.018, 0.010], [0, y, -0.111]);
  }
  cardiganFront.visible = false;

  const vestTrim = new THREE.Group();
  vestTrim.name = 'wardrobeHiVisVest';
  for (const y of [0.18, 0.30]) {
    const band = new THREE.Mesh(torsoGeo, vestTapeMat);
    band.scale.set(0.388, 0.042, 0.208);
    band.position.set(0, y, 0);
    vestTrim.add(band);
  }
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(unitBox, vestTapeMat);
    strap.scale.set(0.038, 0.16, 0.014);
    strap.position.set(side * 0.105, 0.36, -0.102);
    vestTrim.add(strap);
  }
  vestTrim.visible = false;

  const board = new THREE.Group();
  board.name = 'wardrobeSandwichBoard';
  const frontBoard = new THREE.Group();
  frontBoard.position.set(0, 0.14, -0.165);
  frontBoard.rotation.x = 0.24;
  board.add(frontBoard);
  addDetail(frontBoard, 0xb97e43, [0.39, 0.36, 0.026], [0, 0, 0]);
  addDetail(frontBoard, 0xf6ecd8, [0.35, 0.32, 0.008], [0, 0, -0.014]);
  addDetail(frontBoard, wardrobeItems.sandwichBoard.color, [0.35, 0.084, 0.010], [0, 0.108, -0.016]);
  addDetail(frontBoard, 0x2b1d2e, [0.27, 0.022, 0.010], [0, 0.026, -0.016]);
  addDetail(frontBoard, 0x2b1d2e, [0.22, 0.018, 0.010], [0, -0.024, -0.016]);
  addDetail(frontBoard, 0x2b1d2e, [0.26, 0.018, 0.010], [0, -0.074, -0.016]);
  for (const x of [-0.125, 0.125]) {
    const strap = addDetail(board, 0x8b352b, [0.040, 0.130, 0.016], [x, 0.375, -0.102]);
    strap.rotation.x = 0.32;
  }
  board.visible = false;

  // The shift card peeks over the waistband, where it can be seen from above.
  const card = addDetail(torso, c.shirtStripe, [.19, .25, .025], [.24, -.26, -.49]);
  card.name = 'shiftCard';
  card.rotation.z = -.14;
  addDetail(card, c.shoeAccent, [.82, .22, .2], [0, .30, -.55]);
  addDetail(card, c.belt, [.58, .07, .2], [0, -.12, -.55]);
  addDetail(belt, c.uniformGold, [.07, .84, .05], [-.29, -.02, -.50]);
  const key = addDetail(belt, c.uniformGold, [.029, 1.55, .05], [-.29, -.88, -.51]);
  key.rotation.z = -.08;
  addDetail(belt, c.uniformGold, [.05, .32, .04], [-.26, -1.50, -.51]);

  const chest = new THREE.Mesh(torsoGeo, torso.material);
  chest.name = 'playerChest';
  chest.position.y = .26;
  chest.scale.set(.38, .36, .20);
  upperBody.add(torso, chest);
  const sleeves = new THREE.Group();
  sleeves.name = 'playerBodySleeves';
  upperBody.add(sleeves);
  const sleeveMeshes: StandardMesh[] = [];
  for (const side of [-1, 1]) {
    const sleeve = addDetail(sleeves, c.shirt, [.115, .18, .16], [side * .191, .338, 0]);
    sleeve.material = shirtMat;
    sleeve.rotation.z = side * .25;
    sleeveMeshes.push(sleeve);
    addDetail(sleeve, c.shirtStripe, [1.02, .09, 1.02], [0, -.38, 0]);
    const collar = addDetail(upperBody, c.shirtTrim, [.065, .065, .022], [side * .05, .433, -.092]);
    collar.rotation.z = side * -.43;
  }
  const nameTag = addDetail(upperBody, c.shirtStripe, [.065, .036, .012], [.107, .36, -.107]);
  addDetail(upperBody, c.skinShade, [.095, .087, .097], [0, .462, 0]);

  const head = new THREE.Group();
  head.name = 'playerHead';
  head.position.y = .58;
  upperBody.add(head);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: c.skin, roughness: .86, flatShading: true }));
  skull.scale.set(.103, .127, .096);
  head.add(skull);
  const hair = new THREE.Mesh(skull.geometry, new THREE.MeshStandardMaterial({ color: c.belt, roughness: .94, flatShading: true }));
  hair.scale.set(.108, .073, .101);
  hair.position.set(0, .067, .014);
  head.add(hair);
  for (const side of [-1, 1]) {
    addDetail(head, c.skinShade, [.026, .047, .037], [side * .095, -.015, .001]);
    addDetail(head, c.belt, [.027, .011, .009], [side * .039, .014, -.089]);
  }
  addDetail(head, c.skinShade, [.028, .039, .032], [0, -.014, -.093]);

  const pelvis = new THREE.Mesh(
    torsoGeo,
    new THREE.MeshStandardMaterial({ color: c.pants, roughness: 0.8, flatShading: true }),
  );
  root.add(upperBody, belt, pelvis);
  // The gun and melee viewmodels already supply the sleeved first-person arms.
  sleeves.visible = false;
  head.visible = false;

  const shoeMat = new THREE.MeshStandardMaterial({ color: c.shoes, roughness: 0.72, flatShading: true });
  const accentMat = new THREE.MeshStandardMaterial({ color: c.shoeAccent ?? c.shirt, roughness: 0.65, flatShading: true });
  const shoeLooks: Record<string, { upper: number; sole: number; accent: number; scale: number } | undefined> = wardrobeLook.shoes;

  const legs: PlayerLeg[] = [-1, 1].map((side): PlayerLeg => {
    const thigh = makeFacetedLimbMesh(c.pants, 1.0, 0.84);
    const shin = makeFacetedLimbMesh(c.pants, 0.94, 0.76);
    const shoe = new THREE.Mesh(unitSneakerGeo, shoeMat);
    shoe.name = side < 0 ? 'playerLeftShoe' : 'playerRightShoe';
    // Raised tongue, contrasting quarter panels, laces, and a gold heel pull.
    const tongue = new THREE.Mesh(unitBox, accentMat);
    tongue.scale.set(0.36, 0.18, 0.22);
    tongue.position.set(0, 0.26, -0.02);
    shoe.add(tongue);
    for (const edge of [-1, 1]) {
      const panel = addDetail(shoe, c.shoeAccent, [.055, .31, .39], [edge * .47, -.11, .12]);
      panel.material = accentMat;
      panel.rotation.x = -.12;
    }
    const laces = [[.38, -.04], [.32, -.14], [.26, -.24]].map(([y, z]) =>
      addDetail(shoe, c.shirtStripe, [.45, .055, .045], [0, y, z]));
    const straps = [[.36, -.08], [.29, -.22]].map(([y, z]) => {
      const strap = addDetail(shoe, 0xf4ebdb, [.66, .06, .092], [0, y, z]);
      strap.visible = false;
      return strap;
    });
    addDetail(shoe, c.uniformGold, [.22, .36, .055], [0, .24, .49]);
    const kneeFold = addDetail(shin, c.pantsShade, [.62, .045, .052], [0, -.47, -.29]);
    kneeFold.rotation.y = .10 * side;
    addDetail(shin, c.pantsShade, [.62, .045, .040], [0, -.39, .37]);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(.14, .14, .17, 12).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x432e3d, roughness: .75 }),
    );
    wheel.name = 'wardrobeHeelWheel';
    wheel.scale.set(1, 2.55, .8);
    wheel.position.set(side * .48, -.3, .36);
    addDetail(wheel, wardrobeItems.wheelieSneakers.color, [.043, .156, .156], [side * .095, 0, 0]);
    wheel.visible = false;
    shoe.add(wheel);
    const sole = new THREE.Mesh(unitSoleGeo, new THREE.MeshStandardMaterial({ color: c.soles, roughness: .85, flatShading: true }));
    root.add(thigh, shin, shoe, sole);
    return {
      side, // -1 = left, +1 = right
      thigh,
      shin,
      shoe,
      sole,
      wheel, laces, straps,
      hip: new THREE.Vector3(),
      knee: new THREE.Vector3(),
      foot: new THREE.Vector3(),
    };
  });

  // Look-down props only join the body while visible, keeping its prone bounds compact.
  function showClothes(mesh: THREE.Object3D, visible: boolean): void {
    if (mesh.visible === visible) return;
    mesh.visible = visible;
    if (visible) upperBody.add(mesh);
    else mesh.removeFromParent();
  }

  let shoeItem: string | null = null;
  let torsoItem: string | null = null;
  let accessoryItem: string | null = null;
  let sparkIn = 0;
  const sparkPoint = new THREE.Vector3();

  // Animation state
  let walkPhase = 0;
  let moveAmount = 0; // 0 = standing still, 1 = walking speed (more when sprinting)
  let runAmount = 0;
  let slideAmount = 0; // 0..1 blend into the slide pose
  let airAmount = 0; // 0..1 blend into the airborne tuck
  let vaultAmount = 0; // 0..1 how far into the vault's leg swing
  const swingDir = new THREE.Vector2(0, -1); // local direction the feet swing along (last movement dir)
  const walkFoot = new THREE.Vector3();
  const slideFoot = new THREE.Vector3();
  const vaultFoot = new THREE.Vector3();
  const proneFoot = new THREE.Vector3();

  // Hip height that follows the (smoothly easing) camera height between the stance poses.
  function hipHeightForEye(eye: number): number {
    const standEye = feel.player.eyeHeight;
    const crouchEye = feel.crouch.eyeHeight;
    const slideEye = feel.slide.eyeHeight;
    const h = b.hipHeight;
    if (eye < slideEye) {
      const t = Math.max(0, (eye - feel.prone.eyeHeight) / (slideEye - feel.prone.eyeHeight));
      return h.prone + (h.slide - h.prone) * t;
    }
    if (eye >= crouchEye) {
      const t = Math.min(1, (eye - crouchEye) / (standEye - crouchEye));
      return h.crouch + (h.stand - h.crouch) * t;
    }
    const t = Math.max(0, (eye - slideEye) / (crouchEye - slideEye));
    return h.slide + (h.crouch - h.slide) * t;
  }

  return {
    root,
    setClothes(slot, item) {
      if (slot === 'torso') {
        torsoItem = item;
        const mat = item === 'cardigan' ? cardiganMat : item === 'hiVisVest' ? vestMat : shirtMat;
        torso.material = mat;
        chest.material = mat;
        for (const s of sleeveMeshes) s.material = mat;
        nameTag.visible = item !== 'cardigan' && item !== 'hiVisVest';
        showClothes(cardiganFront, item === 'cardigan');
        showClothes(vestTrim, item === 'hiVisVest');
      }
      if (slot === 'accessory') accessoryItem = item;
    },
    setShoes(item) {
      shoeItem = item;
      const style = shoeLooks[item as string];
      shoeMat.color.setHex(style?.upper ?? c.shoes);
      accentMat.color.setHex(style?.accent ?? c.shoeAccent);
      for (const { sole, wheel, laces, straps } of legs) {
        sole.material.color.setHex(style?.sole ?? c.soles);
        sole.material.emissive.setHex(item === 'lightUpSneakers' ? style!.sole : 0);
        sole.material.emissiveIntensity = wardrobeLook.shoeGlow.resting;
        wheel.visible = item === 'wheelieSneakers';
        for (const lace of laces) lace.visible = item !== 'orthopedicWalkers';
        for (const strap of straps) strap.visible = item === 'orthopedicWalkers';
      }
      sparkIn = 0;
    },

    // Call every rendered frame (after the player has updated).
    update(frameTime, player, alpha, { firstPerson = true } = {}) {
      // Follow the player (interpolated like the camera) and face where they look.
      root.position.lerpVectors(player.prevPosition, player.position, alpha);
      root.rotation.y = player.yaw;
      const eye = player.prevEyeHeight + (player.eyeHeight - player.prevEyeHeight) * alpha;

      // --- Movement in the body's own frame (local -Z is forward) ---
      const vx = player.velocity.x;
      const vz = player.velocity.z;
      const sin = Math.sin(player.yaw);
      const cos = Math.cos(player.yaw);
      const localX = vx * cos - vz * sin;
      const localZ = vx * sin + vz * cos;
      const speed = Math.hypot(vx, vz);
      if (speed > 0.1) swingDir.set(localX / speed, localZ / speed);

      const blend = Math.min(1, b.blendSpeed * frameTime);
      const walking = player.grounded && player.stance !== 'slide' && player.stance !== 'prone';
      const proneAmount = Math.max(0, Math.min(1, (feel.slide.eyeHeight - eye)
        / (feel.slide.eyeHeight - feel.prone.eyeHeight)));
      const targetMove = walking ? Math.min(speed / player.stats.walkSpeed, 1.6) : 0;
      moveAmount += (targetMove - moveAmount) * blend;
      const running = walking && player.isSprinting;
      runAmount += ((running ? Math.min(1, speed / player.stats.sprintSpeed) : 0) - runAmount) * blend;
      slideAmount += ((player.stance === 'slide' ? 1 : 0) - slideAmount) * blend;
      airAmount += ((player.grounded ? 0 : 1) - airAmount) * blend;
      // Vault: the legs swing up and over and back down along with the vault itself.
      const vp = player.vault ? player.vault.progress : null;
      vaultAmount = vp === null ? Math.max(0, vaultAmount - blend) : THREE.MathUtils.smoothstep(vp, 0, 0.47)
        * (1 - THREE.MathUtils.smoothstep(vp, 0.54, 1));
      const stride = THREE.MathUtils.lerp(b.strideLength, b.run.strideLength, runAmount);
      if (walking) walkPhase = (walkPhase + ((speed * frameTime) / stride) * Math.PI * 2) % (Math.PI * 2);

      // --- Torso and hips ---
      const hipY = hipHeightForEye(eye) - (1 - Math.cos(walkPhase * 2)) * .5 * b.run.hipRise * runAmount;
      upperBody.position.set(0, hipY, b.backOffset);
      const crouchAmount = THREE.MathUtils.clamp((feel.player.eyeHeight - eye)
        / (feel.player.eyeHeight - feel.crouch.eyeHeight), 0, 1);
      upperBody.rotation.set(THREE.MathUtils.lerp(b.crouchTorsoLean * crouchAmount,
        Math.PI / 2, proneAmount) - b.run.lean * runAmount,
        Math.sin(walkPhase) * b.run.twist * runAmount, 0);
      head.visible = !firstPerson;
      sleeves.visible = !firstPerson;
      const showApparel = player.stance !== 'prone' && (!firstPerson || player.pitch < wardrobeLook.lookDownPitch);
      showClothes(pack, showApparel && accessoryItem === 'fannyPack');
      showClothes(board, showApparel && torsoItem === 'sandwichBoard');
      torso.position.set(0, 0.05 + b.torsoHeight / 2, 0);
      torso.scale.set(b.waistWidth, b.torsoHeight, b.waistDepth);
      belt.position.set(0, hipY + 0.035, b.backOffset);
      belt.scale.set(b.waistWidth + 0.01, 0.035, b.waistDepth + 0.01);
      pelvis.position.set(0, hipY - 0.01, b.backOffset);
      pelvis.scale.set(b.waistWidth - 0.01, 0.1, b.waistDepth - 0.01);

      const shoeScale = shoeLooks[shoeItem as string]?.scale ?? 1;
      const lightUp = shoeItem === 'lightUpSneakers';
      // --- Legs ---
      for (const leg of legs) {
        const x = leg.side * b.hipWidth;
        leg.hip.set(x, hipY, b.backOffset);

        // Walk cycle: feet swing along the movement direction, opposite each other, lifting on the way forward.
        const phase = walkPhase + (leg.side > 0 ? 0 : Math.PI);
        // Ground contact sweeps backward at a steady rate; only the recovery foot lifts.
        const cycle = (phase / (Math.PI * 2) + .25) % 1;
        const planted = cycle < b.run.plantFraction;
        const recovery = (cycle - b.run.plantFraction) / (1 - b.run.plantFraction);
        const runSwing = planted
          ? THREE.MathUtils.lerp(b.run.landingReach, -b.run.pushBack, cycle / b.run.plantFraction)
          : THREE.MathUtils.lerp(-b.run.pushBack, b.run.landingReach, (1 - Math.cos(recovery * Math.PI)) * .5);
        const walkSwing = Math.sin(phase) * b.stepSwing * Math.min(1, moveAmount);
        const swing = THREE.MathUtils.lerp(walkSwing, runSwing, runAmount);
        const lift = THREE.MathUtils.lerp(Math.max(0, Math.cos(phase)) * b.stepLift * Math.min(1, moveAmount),
          planted ? 0 : Math.sin(recovery * (2 - recovery) * Math.PI) * b.run.lift, runAmount);
        const footZ = b.backOffset - b.feetForward * (1 - runAmount);
        walkFoot.set(x + swingDir.x * swing, b.ankleHeight + lift, footZ + swingDir.y * swing);

        // Slide: both legs out in front in a loose V (right leads, left splays out),
        // so no knee folds up into the camera.
        if (leg.side > 0) slideFoot.set(x, b.ankleHeight, -b.slideFrontFoot);
        else slideFoot.set(x - b.slideSplay, b.ankleHeight, -b.slideBackFoot);

        leg.foot.copy(walkFoot).lerp(slideFoot, slideAmount);
        proneFoot.set(x, b.proneAnkleHeight, b.backOffset + b.proneLegBack);
        leg.foot.lerp(proneFoot, proneAmount);
        // Airborne: pull the feet up a little (not during a slide or a vault).
        leg.foot.y += b.airTuck * airAmount * (1 - slideAmount) * (1 - vaultAmount);

        // Vault: both feet together, up near hip height, out to one side and forward over the obstacle.
        if (vaultAmount > 0) {
          vaultFoot.set(
            b.vaultSide * b.vaultFootOut + leg.side * 0.05,
            hipY + b.vaultFootRaise,
            -b.vaultFootForward + (leg.side === b.vaultSide ? -b.vaultFeetGap : 0),
          );
          // The outside foot leads the swing and reaches back down first.
          const lead = leg.side === b.vaultSide ? 1 : -1;
          const stagger = vp === null ? 0 : lead * (0.5 - vp) * vaultAmount * (1 - vaultAmount);
          leg.foot.lerp(vaultFoot, vaultAmount + stagger);
        }

        solveKnee(leg.hip, leg.foot, b.thighLength, b.shinLength, leg.knee, proneAmount);
        placeLimb(leg.thigh, leg.hip, leg.knee, 0.14, 0.15);
        placeLimb(leg.shin, leg.knee, leg.foot, 0.12, 0.13);

        // Sneaker: faceted upper + sole, toe pointing forward, ankle near the back.
        const toeOffset = 0.07 * (2 * proneAmount - 1);
        const pitch = (planted ? 0 : -Math.sin(recovery * Math.PI * 2) * b.run.toeOff)
          * runAmount * (1 - slideAmount) * (1 - airAmount) * (1 - vaultAmount);
        const cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
        leg.shoe.position.set(leg.foot.x, leg.foot.y - .03 * cosPitch - toeOffset * sinPitch,
          leg.foot.z + toeOffset * cosPitch - .03 * sinPitch);
        leg.shoe.rotation.set(pitch, proneAmount * Math.PI, 0);
        leg.shoe.scale.set(0.12, 0.08, 0.27).multiplyScalar(shoeScale);
        leg.sole.position.set(leg.foot.x, leg.foot.y - .075 * cosPitch - toeOffset * sinPitch,
          leg.foot.z + toeOffset * cosPitch - .075 * sinPitch);
        leg.sole.rotation.set(pitch, proneAmount * Math.PI, 0);
        leg.sole.scale.set(0.125 * shoeScale, 0.02, 0.28 * shoeScale);
        if (lightUp) {
          const { resting, footfall } = wardrobeLook.shoeGlow;
          const pulse = Math.pow(Math.max(0, -Math.sin(phase)), 8) * Math.min(1, moveAmount);
          leg.sole.material.emissiveIntensity = resting + (footfall - resting) * pulse;
        }
      }

      if (effects && shoeItem === 'wheelieSneakers' && player.stance === 'slide' && player.grounded && frameTime > 0) {
        sparkIn -= frameTime;
        if (sparkIn <= 0) {
          const { interval, colors, count, speed, size } = wardrobeLook.slideSparks;
          sparkIn = interval;
          for (const { wheel } of legs) effects.confetti(wheel.getWorldPosition(sparkPoint), UP, { colors, count, speed, size });
        }
      } else if (player.stance !== 'slide') {
        sparkIn = 0;
      }
    },
  };
}
