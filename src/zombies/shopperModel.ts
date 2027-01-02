// =============================================================================
// SHOPPER MODEL: dresses the shared zombie skeleton (zombieModel.js) as one Shopper look (shopperAppearance.js): the
// legs and shoes, the torso, sleeves, the thing in the right hand, hair, hat, glasses and extras, all from the parts in
// config/shoppers.js. Every piece is built with a PAINT (shopperBake.js), not a material; zombieModel bakes the lot into
// one shared vertex-coloured mesh per bone afterwards.
//
//   const dress = createShopperDresser(look, { skin, eyes, shape, geometries, block })
//   dress.leg(hip, side) / dress.torso(upper) / dress.upperArm(shoulder, side) / dress.forearm(elbow, side) / dress.head(neck)
//   dress.parts(bone, parts)     any other part list (the face profile)
//   dress.hasBag                 a shopping bag in hand (only these can drop a bag of Kevin's stock: game/bagDrops.js)
//   dress.summary                what it's wearing (model.root.userData.appearance; tests and the debug panel read it)
//
// The skeleton, hitboxes, animation and the head's position never change with the look.
// =============================================================================

import * as THREE from 'three';
import { shoppers, colors } from '../config/shoppers.ts';
import { paint } from './shopperBake.ts';
import type { PaintMarker } from './shopperBake.ts';
import type { ShopperAppearance, ShopperItemSlot, ShopperPalette } from './shopperAppearance.ts';

export interface ShopperPartSpec {
  role: string;
  size: [number, number, number];
  position: [number, number, number];
  rz: number;
  rx?: number;
  ry?: number;
  geo?: string;
  mirror?: boolean;
}

export interface ShopperShape {
  hipY: number;
  legWidth: number;
  torso: { w: number; h: number; d: number };
  sleeve: number;
  armThickness: number;
}

export interface AnatomyGeometries {
  unitBox: THREE.BufferGeometry;
  craniumBox: THREE.BufferGeometry;
  jawBox: THREE.BufferGeometry;
  torsoBox: THREE.BufferGeometry;
  limbBoxY: THREE.BufferGeometry;
  limbBoxZ: THREE.BufferGeometry;
  shoeBox: THREE.BufferGeometry;
  handBox: THREE.BufferGeometry;
}

export type ShopperBlockFn = (
  material: PaintMarker | THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  parent: THREE.Object3D,
  geo?: THREE.BufferGeometry,
) => THREE.Mesh;

interface TopConfig {
  torsoRole?: string;
  sleeveRole?: string;
  sleevePadding?: number;
  shoulderRole?: string;
  stainForward?: number;
  sleeve?: string;
  parts?: ShopperPartSpec[];
  arm?: ShopperPartSpec[];
  forearm?: ShopperPartSpec[];
}

interface BottomConfig {
  legs: string;
  leg?: ShopperPartSpec[];
  waist?: ShopperPartSpec[];
  skirt?: { taper: number; width: number; height: number; depth: number };
}

interface ExtraConfig {
  torso?: ShopperPartSpec[];
  head?: ShopperPartSpec[];
}

const colorTable = colors as Record<string, number>;
const topsTable = shoppers.tops as Record<string, TopConfig>;
const bottomsTable = shoppers.bottoms as Record<string, BottomConfig>;
const buildsTable = shoppers.builds as Record<string, { width: number }>;
const shoesTable = shoppers.shoes as Record<string, ShopperPartSpec[]>;
const patternsTable = shoppers.patterns as Record<string, ShopperPartSpec[]>;
const extrasTable = shoppers.extras as Record<string, ExtraConfig>;
const heldTable = shoppers.held as Record<string, ShopperPartSpec[]>;
const hairTable = shoppers.hair as Record<string, ShopperPartSpec[]>;
const headwearTable = shoppers.headwear as Record<string, ShopperPartSpec[]>;
const eyewearTable = shoppers.eyewear as Record<string, ShopperPartSpec[]>;

const PALETTE_ROLES = new Set<keyof Omit<ShopperPalette, 'id'>>(['top', 'accent', 'inner', 'pants', 'shoes']);
const PRINTABLE_TOPS = new Set(['tee', 'polo', 'raglan']); // (the archetype's pattern goes on these only)

// Skirts flare by how much they taper; one shape per taper, shared by every Shopper (never disposed, like the boxes).
const skirtShapes = new Map<number, THREE.BufferGeometry>();
function skirtGeometry(taper: number): THREE.BufferGeometry {
  const existing = skirtShapes.get(taper);
  if (existing) return existing;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > 0) pos.setXYZ(i, pos.getX(i) * taper, pos.getY(i), pos.getZ(i) * taper);
  }
  geometry.computeVertexNormals();
  skirtShapes.set(taper, geometry);
  return geometry;
}

export interface ShopperPartsOptions {
  scale?: number;
  side?: number;
  forward?: number;
  slot?: ShopperItemSlot | null;
}

export interface ShopperDresser {
  hasBag: boolean;
  summary: {
    archetype: string;
    presentation: string;
    palette: string;
    top: string;
    bottom: string;
    shoes: string;
    build: string;
    hair: string;
    headwear: string;
    eyewear: string;
    held: string;
    extra: string;
    wear: string;
    face: string;
  };
  parts(parent: THREE.Object3D, list?: readonly ShopperPartSpec[], options?: ShopperPartsOptions): void;
  leg(hip: THREE.Object3D, side: number): void;
  torso(upper: THREE.Object3D): void;
  upperArm(shoulder: THREE.Object3D, side: number): void;
  forearm(elbow: THREE.Object3D, side: number): void;
  head(neck: THREE.Object3D): void;
}

export function createShopperDresser(
  look: ShopperAppearance,
  { skin, eyes, shape: S, geometries, block }: {
    skin: number;
    eyes: number;
    shape: ShopperShape;
    geometries: AnatomyGeometries;
    block: ShopperBlockFn;
  },
): ShopperDresser {
  const top = topsTable[look.top];
  const bottom = bottomsTable[look.bottom];
  const width = buildsTable[look.build].width;
  const shapes: Record<string, THREE.BufferGeometry> = {
    box: geometries.unitBox, jaw: geometries.jawBox, cranium: geometries.craniumBox, limbY: geometries.limbBoxY,
    limbZ: geometries.limbBoxZ, torso: geometries.torsoBox, shoe: geometries.shoeBox, hand: geometries.handBox,
  };

  function role(name: string, slot: ShopperItemSlot | null = null): PaintMarker {
    if (PALETTE_ROLES.has(name as keyof Omit<ShopperPalette, 'id'>)) {
      return paint(look.palette[name as keyof Omit<ShopperPalette, 'id'>]);
    }
    if (name === 'torso') return role(top.torsoRole ?? 'top');
    if (name === 'skin') return paint(skin);
    if (name === 'hair') return paint(look.hairColor);
    if (name === 'eyes') return paint(eyes);
    if (name === 'item') return paint((slot ? look.colors[slot] : null) ?? look.palette.accent);
    if (!(name in colorTable)) throw new Error(`config/shoppers.js: no colour or role named '${name}'`);
    return paint(colorTable[name]);
  }

  // `width`: the build (torso and leg parts widen with it); `side`: -1 on the left limb (mirror parts flip); `forward`:
  // pushes parts out in front (a stain over a jacket's panels); `slot`: whose rolled colour `item` means.
  function parts(parent: THREE.Object3D, list: readonly ShopperPartSpec[] = [], { scale = 1, side = 1, forward = 0, slot = null }: ShopperPartsOptions = {}): void {
    for (const part of list) {
      const [w, h, d] = part.size;
      const [x, y, z] = part.position;
      const flip = part.mirror && side < 0 ? -1 : 1;
      const mesh = block(role(part.role, slot), w * scale, h, d, x * scale * flip, y, z - forward, parent, shapes[part.geo ?? 'box']);
      mesh.rotation.set(part.rx ?? 0, (part.ry ?? 0) * flip, part.rz * flip);
    }
  }

  const torn = (side: number): boolean => look.wear === 'tornSleeve' && side < 0;
  const sleeveRole = top.sleeveRole ?? 'top';
  const sleevePadding = top.sleevePadding ?? 0.02;

  return {
    hasBag: look.held === 'shoppingBag',
    summary: {
      archetype: look.archetype, presentation: look.presentation, palette: look.palette.id, top: look.top, bottom: look.bottom, shoes: look.shoes,
      build: look.build, hair: look.hair, headwear: look.headwear, eyewear: look.eyewear, held: look.held,
      extra: look.extra, wear: look.wear, face: look.face,
    },
    parts,

    leg(hip, side) {
      const legWidth = S.legWidth * width;
      if (bottom.legs === 'pants') block(role('pants'), legWidth, S.hipY, S.legWidth + 0.02, 0, -S.hipY / 2, 0, hip, shapes.limbY);
      else {
        block(role('skin'), legWidth, S.hipY, S.legWidth + 0.02, 0, -S.hipY / 2, 0, hip, shapes.limbY);
        if (bottom.legs === 'shorts') block(role('pants'), legWidth + shoppers.clothingPadding, shoppers.shortsLength,
          S.legWidth + 0.02 + shoppers.clothingPadding, 0, -shoppers.shortsLength / 2, 0, hip, shapes.limbY);
      }
      parts(hip, bottom.leg, { scale: width, side });
      const barefoot = look.wear === 'missingShoe' && side < 0;
      block(role(barefoot ? 'skin' : 'shoes'), S.legWidth + 0.01, 0.085, 0.26, 0, -S.hipY + 0.042, -0.04, hip, shapes.shoe);
      if (!barefoot) parts(hip, shoesTable[look.shoes], { side });
    },

    torso(upper) {
      block(role('torso'), S.torso.w * width, S.torso.h, S.torso.d, 0, S.torso.h / 2, 0, upper, shapes.torso);
      // Shoulder caps at the top of the torso bridge into the upper arms.
      block(role(top.shoulderRole ?? 'top'), (S.torso.w + 0.04) * width, 0.08, S.torso.d - 0.02, 0, S.torso.h - 0.035, 0, upper, shapes.jaw);
      parts(upper, top.parts, { scale: width });
      if (PRINTABLE_TOPS.has(look.top)) parts(upper, patternsTable[look.pattern], { scale: width });
      if (look.wear === 'stain') parts(upper, shoppers.stain, { scale: width, forward: top.stainForward ?? 0 });
      parts(upper, bottom.waist, { scale: width });
      if (bottom.skirt) {
        const skirt = bottom.skirt;
        const mesh = new THREE.Mesh(skirtGeometry(skirt.taper), role('pants') as unknown as THREE.Material);
        mesh.scale.set(skirt.width * width, skirt.height, skirt.depth);
        mesh.position.y = -skirt.height / 2;
        upper.add(mesh);
      }
      parts(upper, extrasTable[look.extra].torso, { scale: width, slot: 'extra' });
    },

    upperArm(shoulder, side) {
      const t = S.armThickness;
      block(role('skin'), t, t, S.sleeve, 0, 0, -S.sleeve / 2, shoulder, shapes.limbZ);
      const length = torn(side) ? shoppers.tornSleeveLength : shoppers.shortSleeveLength;
      block(role(sleeveRole), t + sleevePadding, t + sleevePadding, length, 0, 0, -length / 2, shoulder, shapes.limbZ);
      if (!torn(side)) parts(shoulder, top.arm, { side });
    },

    forearm(elbow, side) {
      const t = S.armThickness;
      if (top.sleeve === 'long') {
        const length = torn(side) ? shoppers.tornLongSleeveLength : shoppers.longSleeveLength;
        const pad = sleevePadding - 0.008;
        block(role(sleeveRole), t + pad, t + pad, length, 0, 0, -length / 2, elbow, shapes.limbZ);
        if (!torn(side)) parts(elbow, top.forearm, { side });
      }
      if (side > 0) parts(elbow, heldTable[look.held], { slot: 'held' });
    },

    head(neck) {
      parts(neck, hairTable[look.hair]);
      parts(neck, headwearTable[look.headwear], { slot: 'headwear' });
      parts(neck, eyewearTable[look.eyewear], { slot: 'eyewear' });
      parts(neck, extrasTable[look.extra].head, { slot: 'extra' });
    },
  };
}
