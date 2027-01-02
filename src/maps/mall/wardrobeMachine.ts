// =============================================================================
// WEAR-O-MATIC: the clothes vending machine (the map feature kind 'wardrobeMachine', game/features/wardrobeFixtures.js; arena survival
// only: config/arenas.ts wardrobeMachine). A hot-pink cousin of the RESTOCK-O-MATIC (mall/restockMachine.js) against a wall: a lit
// name, and behind the glass four shelves, one per Wardrobe slot (head at the top, accessories at the bottom), each holding that
// slot's items in their own colours. Decoration plus ONE solid collider; everything lights itself (unlit glow, no real lights).
//
//   buildWardrobeMachine({ kit, center, wallAt, facing, floorY = 0 }) -> { position, normal }
//     on a wall that runs along X: center = its x, wallAt = the wall's z, facing = +1 / -1 (the way its front faces, along Z)
//     position / normal   the buy spot on its front and the outward direction (the interaction point)
// =============================================================================

import * as THREE from 'three';
import { wardrobeItems, wardrobeSlots, wardrobeMachine, type WardrobeSlotId } from '../../config/wardrobe.ts';
import type { MapSignOptions, createMapKit } from '../../world/mapKit.ts';

export interface WardrobeMachineColors {
  body: number;
  bodyDark: number;
  trim: number;
  glow: number;
  metal: number;
  slot: number;
  led: number;
  hanger: number;
}

export interface WardrobeMachineSpec {
  width: number;
  depth: number;
  height: number;
  colors: WardrobeMachineColors;
  garment: Record<WardrobeSlotId, readonly [number, number]>;
}

export type WardrobeMachineMapKit = Pick<ReturnType<typeof createMapKit>, 'mat' | 'box' | 'sign' | 'addCollider' | 'group'>;

export interface BuildWardrobeMachineOptions {
  kit: WardrobeMachineMapKit;
  center: number;
  wallAt: number;
  facing: 1 | -1;
  floorY?: number;
  spec?: WardrobeMachineSpec;
}

export interface WardrobeMachineSpot {
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

export const WEAR_O_MATIC: WardrobeMachineSpec = {
  width: 1.3,
  depth: 0.8,
  height: 2.25,
  colors: {
    body: 0xe83f8c, // hot pink (the RESTOCK-O-MATIC is orange)
    bodyDark: 0xa82763,
    trim: 0x1d1626,
    glow: 0xfff0f6,
    metal: 0x5d636b,
    slot: 0x1b1b20,
    led: 0x7dffd8,
    hanger: 0xc9ced4,
  },
  // A garment's rough size (width, height) on its shelf, by slot: hats wide and flat, tops tall, shoes in pairs, accessories small.
  garment: { head: [0.2, 0.09], torso: [0.2, 0.24], feet: [0.09, 0.08], accessory: [0.15, 0.12] },
};

const SLOTS = Object.keys(wardrobeSlots) as WardrobeSlotId[];
const itemsIn = (slot: WardrobeSlotId) => Object.values(wardrobeItems).filter((item) => item.slot === slot);

export function buildWardrobeMachine({ kit, center, wallAt, facing, floorY = 0, spec = WEAR_O_MATIC }: BuildWardrobeMachineOptions): WardrobeMachineSpot {
  const { width, depth, height, colors } = spec;
  const solid = (hex: THREE.ColorRepresentation, options: THREE.MeshStandardMaterialParameters = {}) =>
    kit.mat(hex, { roughness: 0.55, flatShading: false, ...options });
  const glow = (hex: THREE.ColorRepresentation) =>
    kit.mat(hex, { emissive: hex, emissiveIntensity: 0.85, roughness: 0.3, flatShading: false });
  const glassMat = kit.mat(0xffe6f4, { transparent: true, opacity: 0.16, roughness: 0.08, depthWrite: false, flatShading: false });
  const d = (offset: number) => wallAt + facing * offset;
  // u = x along the wall, a..b = z away from it
  const place = (
    u0: number,
    y0: number,
    u1: number,
    y1: number,
    a: number,
    b: number,
    material: THREE.Material,
    options: { collide?: boolean; name?: string } = { collide: false },
  ) => kit.box(u0, floorY + y0, Math.min(a, b), u1, floorY + y1, Math.max(a, b), material, options);
  const sign = (text: string, options: MapSignOptions) => kit.sign(text, { ...options, y: floorY + options.y });
  const u0 = center - width / 2;
  const u1 = center + width / 2;

  const bodyMat = solid(colors.body);
  const trimMat = solid(colors.trim);
  const metalMat = solid(colors.metal);
  const slotMat = solid(colors.slot);
  const ledMat = glow(colors.led);
  const hangerMat = solid(colors.hanger);

  // --- ONE solid collider covering the whole cabinet ---
  kit.addCollider(u0, floorY, Math.min(d(-0.01), d(depth)), u1, floorY + height - 0.02, Math.max(d(-0.01), d(depth)));

  // --- Cabinet split around a 0.25 m recessed display bay and recessed delivery bin ---
  const recess = 0.25;
  const bayBack = depth - recess;
  const winU0 = u0 + 0.08;
  const winU1 = u1 - 0.30;
  const winY0 = 0.44;
  const winY1 = 1.84;
  const binU0 = u0 + 0.12;
  const binU1 = u1 - 0.12;
  const binY0 = 0.17;
  const binY1 = 0.37;

  place(u0, 0, u1, height - 0.02, d(-0.01), d(bayBack), bodyMat, { collide: false, name: 'wearomatic_body' }); // back core
  place(u0, 0, winU0, height - 0.02, d(bayBack), d(depth), bodyMat); // left cheek
  place(winU1, binY1, u1, height - 0.02, d(bayBack), d(depth), bodyMat); // right control column
  place(binU1, 0, u1, binY1, d(bayBack), d(depth), bodyMat); // right of bin
  place(winU0, 0, binU1, binY0, d(bayBack), d(depth), bodyMat); // below bin
  place(winU0, binY0, winU0, binY1, d(bayBack), d(depth), bodyMat); // left of bin
  place(winU0, binY1, winU1, winY0, d(bayBack), d(depth), bodyMat); // rail between bin and window
  place(winU0, winY1, winU1, height - 0.02, d(bayBack), d(depth), bodyMat); // header band above window

  // Kick plate, cap, glowing lip, side accent panels
  place(u0 - 0.03, 0, u1 + 0.03, 0.155, d(0), d(depth + 0.03), trimMat); // kick plate
  place(u0 - 0.05, height - 0.32, u1 + 0.05, height, d(0), d(depth + 0.06), trimMat); // the cap
  place(u0 - 0.06, height - 0.34, u1 + 0.06, height - 0.32, d(0), d(depth + 0.07), ledMat); // glowing edge under it
  for (const side of [u0 - 0.014, u1]) place(side, 0.155, side + 0.014, height - 0.34, d(0.04), d(depth - 0.04), solid(colors.bodyDark));

  // --- Header: the lit name, then the tagline strip ---
  sign(wardrobeMachine.name, { x: center, y: height - 0.16, z: d(depth + 0.075), facing, width: width - 0.12, height: 0.24,
    background: '#1d1626', color: '#7dffd8', font: 'neonBlock' });
  sign(wardrobeMachine.tagline, { x: center, y: height - 0.405, z: d(depth + 0.025), facing, width: width - 0.12, height: 0.10,
    background: '#a82763', color: '#fff0f6', font: 'wayfinding' });

  // --- Recessed 0.25 m display bay: dark interior liners, lit back wall, 4 shelves + sculpted garments behind glass ---
  place(winU0 + 0.015, winY0 + 0.015, winU1 - 0.015, winY1 - 0.015, d(bayBack + 0.002), d(bayBack + 0.018), glow(colors.glow)); // lit back wall
  place(winU0, winY0, winU0 + 0.015, winY1, d(bayBack), d(depth - 0.025), trimMat); // left liner
  place(winU1 - 0.015, winY0, winU1, winY1, d(bayBack), d(depth - 0.025), trimMat); // right liner
  place(winU0 + 0.015, winY0, winU1 - 0.015, winY0 + 0.015, d(bayBack), d(depth - 0.025), trimMat); // bottom liner
  place(winU0 + 0.015, winY1 - 0.015, winU1 - 0.015, winY1, d(bayBack), d(depth - 0.025), trimMat); // top liner

  const innerY0 = winY0 + 0.02;
  const innerY1 = winY1 - 0.02;
  const rowHeight = (innerY1 - innerY0) / SLOTS.length;
  const soleMat = solid(0xf2ead8, { roughness: 0.7 });
  const accentMat = solid(0xf2d16b, { roughness: 0.45 });
  SLOTS.forEach((slot, row) => {
    const y = innerY1 - (row + 1) * rowHeight; // shelf bottom
    place(winU0 + 0.016, y, winU1 - 0.016, y + 0.022, d(bayBack + 0.02), d(depth - 0.05), metalMat);
    place(winU0 + 0.016, y - 0.008, winU1 - 0.016, y + 0.028, d(depth - 0.05), d(depth - 0.042), trimMat);
    const items = itemsIn(slot);
    const each = (winU1 - winU0 - 0.06) / items.length;
    const [w, h] = spec.garment[slot];
    const baseY = y + 0.022;
    items.forEach((item, i) => {
      const mid = winU0 + 0.03 + (i + 0.5) * each;
      const material = solid(item.color, { roughness: 0.7 });
      if (slot === 'head') {
        // Hat: wide brim + narrower crown + band
        place(mid - w * 0.55, baseY, mid + w * 0.55, baseY + 0.022, d(bayBack + 0.05), d(depth - 0.075), material);
        place(mid - w * 0.34, baseY + 0.022, mid + w * 0.34, baseY + 0.036, d(bayBack + 0.07), d(depth - 0.095), trimMat);
        place(mid - w * 0.32, baseY + 0.036, mid + w * 0.32, baseY + h + 0.025, d(bayBack + 0.075), d(depth - 0.10), material);
      } else if (slot === 'torso') {
        // Garment on hanger: hook + bar + torso + two side sleeves
        place(mid - 0.01, baseY + h + 0.032, mid + 0.01, baseY + h + 0.06, d(bayBack + 0.115), d(bayBack + 0.135), hangerMat);
        place(mid - 0.08, baseY + h + 0.02, mid + 0.08, baseY + h + 0.034, d(bayBack + 0.11), d(bayBack + 0.14), hangerMat);
        const bodyW = w * 0.62;
        const sleeveW = w * 0.24;
        place(mid - bodyW / 2, baseY + 0.015, mid + bodyW / 2, baseY + 0.015 + h, d(bayBack + 0.095), d(bayBack + 0.16), material);
        for (const side of [-1, 1]) {
          const sx0 = side < 0 ? mid - bodyW / 2 - sleeveW : mid + bodyW / 2;
          place(sx0, baseY + 0.015 + h * 0.32, sx0 + sleeveW, baseY + 0.015 + h, d(bayBack + 0.10), d(bayBack + 0.155), material);
        }
      } else if (slot === 'feet') {
        // Pair of shoes: contrast sole + upper + raised heel collar
        for (const side of [-1, 1]) {
          const sx = mid + side * 0.056;
          place(sx - w / 2, baseY, sx + w / 2, baseY + 0.022, d(bayBack + 0.055), d(depth - 0.075), soleMat);
          place(sx - w * 0.45, baseY + 0.022, sx + w * 0.45, baseY + 0.022 + h * 0.72, d(bayBack + 0.06), d(depth - 0.085), material);
          place(sx - w * 0.42, baseY + 0.022 + h * 0.72, sx + w * 0.42, baseY + 0.022 + h + 0.02, d(bayBack + 0.06), d(bayBack + 0.13), material);
        }
      } else {
        // Accessory: sculpted body + front pocket/trim + accent clasp
        place(mid - w / 2, baseY, mid + w / 2, baseY + h, d(bayBack + 0.08), d(bayBack + 0.16), material);
        place(mid - w * 0.34, baseY + 0.02, mid + w * 0.34, baseY + h * 0.68, d(bayBack + 0.16), d(bayBack + 0.185), accentMat);
        place(mid - w * 0.18, baseY + h, mid + w * 0.18, baseY + h + 0.025, d(bayBack + 0.105), d(bayBack + 0.135), trimMat);
      }
    });
  });

  // Framed transparent glass pane enclosing the display bay
  place(winU0 + 0.004, winY0 + 0.004, winU1 - 0.004, winY1 - 0.004, d(depth - 0.024), d(depth - 0.014), glassMat);
  place(winU0 - 0.032, winY1, winU1 + 0.032, winY1 + 0.024, d(depth), d(depth + 0.016), trimMat); // top frame
  place(winU0 - 0.032, winY0 - 0.028, winU1 + 0.032, winY0, d(depth), d(depth + 0.016), trimMat); // bottom frame
  place(winU0 - 0.032, winY0, winU0, winY1, d(depth), d(depth + 0.016), trimMat); // left frame
  place(winU1, winY0, winU1 + 0.032, winY1, d(depth), d(depth + 0.016), trimMat); // right frame

  // --- Control column: a keypad, a card reader with its LED, a coin slot ---
  const colU0 = u1 - 0.24;
  const colU1 = u1 - 0.06;
  const colMid = (colU0 + colU1) / 2;
  place(colU0, 1.1, colU1, 1.6, d(depth), d(depth + 0.022), trimMat); // keypad panel
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 2; c++) {
      const w = (colU1 - colU0 - 0.06) / 2;
      const ku = colU0 + 0.03 + c * w + 0.01;
      place(ku, 1.14 + r * 0.11, ku + w - 0.02, 1.14 + r * 0.11 + 0.08, d(depth + 0.022), d(depth + 0.042), metalMat);
    }
  }
  place(colU0, 0.9, colU1, 1.0, d(depth), d(depth + 0.025), trimMat); // card reader
  place(colU0 + 0.03, 0.94, colU0 + 0.07, 0.96, d(depth + 0.025), d(depth + 0.034), ledMat); // its LED
  place(colU0 + 0.03, 0.72, colU1 - 0.03, 0.8, d(depth), d(depth + 0.02), slotMat); // coin slot

  // --- Recessed delivery bin with push-flap and lit header lip ---
  place(binU0, binY0, binU1, binY1, d(bayBack), d(bayBack + 0.02), slotMat); // back
  place(binU0, binY0, binU1, binY0 + 0.014, d(bayBack + 0.02), d(depth), slotMat); // floor
  place(binU0, binY1 - 0.014, binU1, binY1, d(bayBack + 0.02), d(depth), slotMat); // ceiling
  place(binU0, binY0 + 0.014, binU0 + 0.014, binY1 - 0.014, d(bayBack + 0.02), d(depth), slotMat); // left wall
  place(binU1 - 0.014, binY0 + 0.014, binU1, binY1 - 0.014, d(bayBack + 0.02), d(depth), slotMat); // right wall
  place(binU0 - 0.022, binY1, binU1 + 0.022, binY1 + 0.022, d(depth), d(depth + 0.024), ledMat); // lit lip
  place(binU0 - 0.022, binY0 - 0.012, binU1 + 0.022, binY0, d(depth), d(depth + 0.02), trimMat); // bottom sill
  place(binU0 - 0.022, binY0, binU0, binY1, d(depth), d(depth + 0.02), trimMat); // left jamb
  place(binU1, binY0, binU1 + 0.022, binY1, d(depth), d(depth + 0.02), trimMat); // right jamb
  const flapW = (binU1 - binU0) - 0.04;
  const flapH = (binY1 - binY0) - 0.045;
  const pushFlap = new THREE.Mesh(new THREE.BoxGeometry(flapW, flapH, 0.014), metalMat);
  pushFlap.position.set((binU0 + binU1) / 2, floorY + binY0 + 0.025 + flapH / 2, d(depth - 0.07));
  pushFlap.rotation.x = facing * 0.22;
  pushFlap.name = 'wearomatic_bin_flap';
  kit.group.add(pushFlap);

  // --- Side signs, so it reads when you walk past along the wall ---
  for (const [u, side] of [[u0 - 0.025, 'x-'], [u1 + 0.025, 'x+']] as const) {
    sign('CLOTHES', { x: u, y: 1.45, z: d(depth / 2), facing: side, width: depth - 0.12, height: 0.36, background: '#a82763', color: '#fff0f6', font: 'wayfinding' });
  }

  // --- Where the player buys: on the keypad column, just in front of the machine ---
  const position = new THREE.Vector3(colMid, floorY + 1.3, d(depth + 0.04));
  const normal = new THREE.Vector3(0, 0, facing);
  return { position, normal };
}
