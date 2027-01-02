// =============================================================================
// PROMENADE STOREFRONTS: recessed 3D sealed display rooms for the four Level 2 Concourse shops (CASSETTE CITY,
// GLAMOUR PORTRAITS, EAR-RESISTIBLE, KEYS CUT), matching the Grand Atrium pattern (atriumStorefronts.js).
// Local +Z faces the Promenade walkway; negative Z runs into each shop behind the glass.
// levelTwo.js cuts the wall openings from promenadeShopOpenings() and owns the continuous solid sealed-glass colliders.
// Decoration only (no extra colliders or real lights); uses kit.mat() so static batching merges the geometry.
// =============================================================================
import * as THREE from 'three';
import { concourse as C } from '../../config/concourse.ts';
import type { createMapKit, MapRect } from '../../world/mapKit.ts';

const S = C.shopfronts;

export interface PromenadeShopOpening {
  id: string;
  from: number;
  to: number;
  top: number;
}

export interface PromenadeLayout {
  level2: {
    rect: MapRect;
    wallThickness: number;
  };
}

export type PromenadeStorefrontMapKit = Pick<ReturnType<typeof createMapKit>, 'mat' | 'box' | 'group'>;

export interface BuildPromenadeStorefrontsOptions {
  kit: PromenadeStorefrontMapKit;
  layout: PromenadeLayout;
  upperY: number;
  addProofs: (x: number, y: number, z: number) => void;
}

interface RoomPalette {
  wall: number;
  floor: number;
  ceiling: number;
  skirt: number;
  trim: number;
}

/** Wall openings for one side's Level 2 Concourse shops (shared by levelTwo.js and mall.js). */
export function promenadeShopOpenings(wall: 'north' | 'south'): PromenadeShopOpening[] {
  return S.level2
    .filter((shop) => shop.wall === wall)
    .map((shop) => ({
      id: shop.id,
      from: shop.from + S.pilaster,
      to: shop.to - S.pilaster,
      top: S.top - S.header,
    }));
}

const ROOM_PALETTES: Record<string, RoomPalette> = {
  music: { wall: 0x262d48, floor: 0x352b44, ceiling: 0x1e2236, skirt: 0x455a8a, trim: 0x9fe3ff },
  photo: { wall: 0x4a2e4c, floor: 0x5c4254, ceiling: 0x3a243d, skirt: 0x9c527a, trim: 0xd1ae62 },
  jewelry: { wall: 0x3d2e28, floor: 0x4b3d34, ceiling: 0x2c221d, skirt: 0xb08a3a, trim: 0xd8b25c },
  keys: { wall: 0x3a4f40, floor: 0x4b564c, ceiling: 0xcbd1ca, skirt: 0x2d3b32, trim: 0xc9b48a },
};

export function buildPromenadeStorefronts({ kit, layout, upperY, addProofs }: BuildPromenadeStorefrontsOptions): void {
  const L2 = layout.level2.rect;
  const T = layout.level2.wallThickness;
  const D = S.interiorDepth;
  const openH = S.top - S.header;
  const chrome = kit.mat(0xaab6be, { metalness: 0.65, roughness: 0.3 });
  const gold = kit.mat(0xd1ae62, { metalness: 0.5, roughness: 0.35 });
  const ink = kit.mat(0x22202a);
  const cream = kit.mat(0xf2e4cc);
  const darkWood = kit.mat(0x463029);
  const glass = kit.mat(0xb6d8dd, { transparent: true, opacity: 0.24, roughness: 0.12, metalness: 0.12, depthWrite: false });

  function mesh(
    g: THREE.Object3D,
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    at: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.position.set(...at);
    m.rotation.set(...rotation);
    g.add(m);
    return m;
  }
  const box = (
    g: THREE.Object3D,
    name: string,
    size: [number, number, number],
    at: [number, number, number],
    material: THREE.Material,
    rotation?: [number, number, number],
  ) => mesh(g, name, new THREE.BoxGeometry(...size), material, at, rotation);
  const cyl = (
    g: THREE.Object3D,
    name: string,
    rt: number,
    rb: number,
    h: number,
    at: [number, number, number],
    material: THREE.Material,
    seg = 10,
    rotation?: [number, number, number],
  ) => mesh(g, name, new THREE.CylinderGeometry(rt, rb, h, seg), material, at, rotation);

  for (const shop of S.level2) {
    const g = new THREE.Group();
    g.name = `display_${shop.id}`;
    const south = shop.wall === 'south';
    const x0 = shop.from + S.pilaster;
    const x1 = shop.to - S.pilaster;
    const w = x1 - x0;
    const mid = (x0 + x1) / 2;
    // Anchor at the outer face of the structural wall so local z in [-D, 0] sits cleanly inside the recess.
    g.position.set(mid, upperY, south ? L2.minZ - T : L2.maxZ + T);
    g.rotation.y = south ? 0 : Math.PI;
    kit.group.add(g);

    const pal = ROOM_PALETTES[shop.kind] ?? ROOM_PALETTES.keys;
    const wallMat = kit.mat(pal.wall);
    const floorMat = kit.mat(pal.floor);
    const ceilMat = kit.mat(pal.ceiling);
    const skirtMat = kit.mat(pal.skirt);
    const trimMat = kit.mat(pal.trim);
    const sw = w + 0.16;
    const sh = openH + 0.06;

    // Room shell (depth overlaps the wall face by 0.01 m inside the recess to avoid any seam gap).
    // Keep the top at +2 cm and the entire display inside the upper-floor visibility volume.
    box(g, 'shop_floor', [sw, 0.02, D + T + 0.04], [0, 0.01, -D / 2 + T / 2], floorMat);
    box(g, 'shop_rear_wall', [sw, sh, 0.1], [0, sh / 2, -D], wallMat);
    for (const side of [-1, 1]) {
      box(g, 'shop_side_wall', [0.1, sh, D + T + 0.04], [side * (sw / 2), sh / 2, -D / 2 + T / 2], wallMat);
    }
    box(g, 'shop_ceiling', [sw + 0.04, 0.08, D + T + 0.04], [0, openH + 0.04, -D / 2 + T / 2], ceilMat);
    box(g, 'shop_rear_skirting', [w + 0.02, 0.12, 0.035], [0, 0.08, -D + 0.065], skirtMat);
    // Floor tile joints running back in perspective.
    const cols = Math.max(3, Math.round(w / 0.7));
    for (let i = 1; i < cols; i++) {
      box(g, 'shop_floor_joint', [0.012, 0.008, D - 0.12], [-w / 2 + (i * w) / cols, 0.024, -D / 2], skirtMat);
    }
    // Track lighting rail and 3 spotlight housings.
    box(g, 'shop_track', [w - 0.35, 0.04, 0.06], [0, openH - 0.1, -0.55], chrome);
    const panelColor = shop.lit ? shop.light : 0x4b4750;
    const panelMat = kit.mat(panelColor, shop.lit ? { emissive: shop.light, emissiveIntensity: 0.75, roughness: 0.3 } : { roughness: 0.9 });
    box(g, 'shop_ceiling_panel', [w * 0.56, 0.03, 0.42], [0, openH - 0.02, -D * 0.62], panelMat);
    const lensMat = shop.lit ? panelMat : ink;
    for (const lx of [-w * 0.28, 0, w * 0.28]) {
      cyl(g, 'display_spotlight_housing', 0.06, 0.06, 0.12, [lx, openH - 0.18, -0.55], ink, 8);
      cyl(g, 'display_spotlight_lens', 0.045, 0.045, 0.015, [lx, openH - 0.245, -0.55], lensMat, 8);
    }

    if (shop.kind === 'music') {
      // Album sleeve grid on the back wall.
      const sleeveColors = [0xff6fae, 0x9fe3ff, 0xffd23f, 0xc9b6e4, 0x7fe0c4, 0xff9f4a];
      const rows = 2, colsA = 6;
      const span = w - 0.7;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < colsA; c++) {
          const ax = -span / 2 + ((c + 0.5) * span) / colsA;
          const ay = 1.25 + r * 0.5;
          box(g, 'album_sleeve', [0.38, 0.38, 0.035], [ax, ay, -D + 0.08], kit.mat(sleeveColors[(r * 3 + c) % sleeveColors.length]));
          box(g, 'album_label', [0.22, 0.08, 0.01], [ax, ay + 0.08, -D + 0.1], cream);
        }
      }
      // Glowing synthwave neon arch bar across the back wall.
      const neonPink = kit.mat(0xff5fa2, { emissive: 0xff4fa3, emissiveIntensity: 1.0, roughness: 0.25 });
      box(g, 'music_neon_bar_top', [w - 0.6, 0.045, 0.045], [0, openH - 0.34, -D + 0.1], neonPink);
      box(g, 'music_neon_bar_mid', [w - 1.2, 0.035, 0.035], [0, 1.02, -D + 0.1], kit.mat(0x7ff5ff, { emissive: 0x5eeeff, emissiveIntensity: 0.9, roughness: 0.25 }));
      // Record / cassette browser bins on the floor.
      for (const side of [-1, 1]) {
        const bx = side * (w * 0.26);
        box(g, 'record_bin_base', [w * 0.34, 0.72, 0.55], [bx, 0.38, -0.78], darkWood);
        box(g, 'record_bin_lip', [w * 0.36, 0.16, 0.58], [bx, 0.78, -0.78], trimMat);
        for (let i = 0; i < 6; i++) {
          box(g, 'record_divider', [w * 0.3, 0.22, 0.03], [bx, 0.9, -0.98 + i * 0.08],
            kit.mat(sleeveColors[(i + (side > 0 ? 2 : 0)) % sleeveColors.length]));
        }
      }
      // Back listening counter with boombox & turntable.
      box(g, 'music_counter', [w * 0.62, 0.86, 0.52], [0, 0.45, -1.62], skirtMat);
      box(g, 'music_counter_top', [w * 0.66, 0.05, 0.58], [0, 0.9, -1.62], chrome);
      box(g, 'turntable_body', [0.46, 0.09, 0.36], [-0.45, 0.97, -1.62], ink);
      cyl(g, 'turntable_platter', 0.14, 0.14, 0.02, [-0.45, 1.025, -1.62], chrome, 12);
      box(g, 'boombox_body', [0.58, 0.26, 0.2], [0.48, 1.055, -1.62], ink);
      for (const dx of [-0.18, 0.18]) cyl(g, 'boombox_speaker', 0.08, 0.08, 0.025, [0.48 + dx, 1.055, -1.51], chrome, 10, [Math.PI / 2, 0, 0]);
    } else if (shop.kind === 'photo') {
      // 80s diagonal laser backdrop on the back wall.
      box(g, 'photo_backdrop', [w * 0.58, 1.95, 0.05], [-w * 0.12, 1.05, -D + 0.1], kit.mat(0x281754));
      const lasers = [0x6de9ff, 0xff6fae, 0xffd23f];
      for (let i = 0; i < 4; i++) {
        box(g, 'photo_laser', [w * 0.54, 0.03, 0.015], [-w * 0.12, 0.72 + i * 0.34, -D + 0.135],
          kit.mat(lasers[i % lasers.length], { emissive: lasers[i % lasers.length], emissiveIntensity: 0.65 }), [0, 0, 0.28]);
      }
      // Framed portraits along the east/right side of the back wall.
      for (let i = 0; i < 3; i++) {
        const px = w * 0.29;
        const py = 0.78 + i * 0.56;
        box(g, 'photo_frame', [0.42, 0.48, 0.04], [px, py, -D + 0.08], gold);
        box(g, 'photo_mat', [0.34, 0.4, 0.015], [px, py, -D + 0.105], cream);
        cyl(g, 'photo_head', 0.06, 0.06, 0.015, [px, py + 0.06, -D + 0.118], kit.mat(lasers[i % 3]), 10, [Math.PI / 2, 0, 0]);
      }
      // Posing stool.
      cyl(g, 'photo_stool_seat', 0.21, 0.21, 0.065, [-w * 0.12, 0.66, -1.6], kit.mat(0xd36b92), 12);
      cyl(g, 'photo_stool_stem', 0.035, 0.035, 0.62, [-w * 0.12, 0.33, -1.6], chrome, 8);
      cyl(g, 'photo_stool_base', 0.23, 0.23, 0.03, [-w * 0.12, 0.04, -1.6], chrome, 12);
      // Camera on tripod facing the backdrop.
      const cx = -0.35, cz = -0.82;
      box(g, 'photo_camera_body', [0.24, 0.17, 0.17], [cx, 1.26, cz], ink);
      cyl(g, 'photo_camera_lens', 0.06, 0.06, 0.12, [cx, 1.26, cz - 0.13], chrome, 10, [Math.PI / 2, 0, 0]);
      box(g, 'photo_flash', [0.16, 0.1, 0.06], [cx + 0.14, 1.44, cz], cream);
      for (const side of [-1, 0, 1]) {
        box(g, 'photo_tripod_leg', [0.022, 1.22, 0.022], [cx + side * 0.14, 0.63, cz + (side === 0 ? 0.1 : -0.05)], chrome, [0, 0, side * -0.18]);
      }
      // Reception desk on the right. Mount the proof strip below the shutter.
      box(g, 'proof_strip_mount', [1.16, .45, .04], [w * .28, .46, -.692], gold);
      addProofs(mid + w * .28, upperY + .46, g.position.z - .668);
      box(g, 'photo_desk', [1.15, 0.88, 0.48], [w * 0.28, 0.46, -0.95], kit.mat(0x6e436c));
      box(g, 'photo_desk_top', [1.24, 0.05, 0.56], [w * 0.28, 0.92, -0.95], cream);
    } else if (shop.kind === 'jewelry') {
      // Back gilded mirror framed by velvet panels.
      box(g, 'jewelry_mirror_frame', [w * 0.56, 1.35, 0.05], [0, 1.42, -D + 0.08], gold);
      box(g, 'jewelry_mirror', [w * 0.48, 1.2, 0.02], [0, 1.42, -D + 0.11], kit.mat(0x9cb0b8, { metalness: 0.65, roughness: 0.22 }));
      // Pendant fixtures (unlit/dim since shop.lit is false).
      for (const px of [-w * 0.24, w * 0.24]) {
        box(g, 'pendant_cord', [0.018, 0.55, 0.018], [px, openH - 0.3, -0.95], gold);
        cyl(g, 'pendant_shade', 0.09, 0.15, 0.14, [px, openH - 0.62, -0.95], gold, 10);
      }
      // Glass-topped velvet display counter.
      const cw = w * 0.78;
      box(g, 'jewelry_case_base', [cw, 0.78, 0.56], [0, 0.41, -0.85], darkWood);
      box(g, 'jewelry_case_trim', [cw + 0.04, 0.045, 0.6], [0, 0.82, -0.85], gold);
      box(g, 'jewelry_case_glass', [cw - 0.04, 0.34, 0.52], [0, 1.01, -0.85], glass);
      box(g, 'jewelry_case_top_trim', [cw + 0.04, 0.03, 0.58], [0, 1.19, -0.85], gold);
      // Velvet earring / necklace busts inside the case.
      for (let i = 0; i < 4; i++) {
        const bx = -cw * 0.36 + (i * cw * 0.72) / 3;
        cyl(g, 'jewelry_bust', 0.05, 0.08, 0.2, [bx, 0.94, -0.85], kit.mat(0x74283d), 8);
        cyl(g, 'jewelry_ring', 0.035, 0.035, 0.025, [bx, 1.02, -0.85], gold, 8);
      }
    } else if (shop.kind === 'keys') {
      // Every hook holds the very same key, right down to the teeth.
      box(g, 'keys_pegboard', [w - 0.34, 1.35, 0.045], [0, 1.48, -D + 0.08], skirtMat);
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 7; col++) {
          const kx = -w * 0.36 + (col * w * 0.72) / 6;
          const ky = 1.15 + row * .28, kz = -D + .116;
          const head = new THREE.Mesh(new THREE.RingGeometry(.024, .065, 8), gold);
          head.name = 'key_bow'; head.position.set(kx, ky + .061, kz); g.add(head);
          box(g, 'key_blank', [.034, .14, .018], [kx, ky - .052, kz], gold);
          for (const dy of [-.11, -.064])
            box(g, 'key_tooth', [.037, .024, .015], [kx + .035, ky + dy, kz], gold);
        }
      }
      // Work counter with 3D key-cutting machine.
      box(g, 'keys_counter', [w - 0.36, 0.88, 0.56], [0, 0.46, -1.42], darkWood);
      box(g, 'keys_counter_top', [w - 0.3, 0.05, 0.64], [0, 0.92, -1.42], kit.mat(0xd6ccb6));
      box(g, 'key_machine_base', [0.58, 0.08, 0.34], [0, 0.985, -1.42], kit.mat(0x4c5d63));
      box(g, 'key_machine_body', [0.24, 0.24, 0.24], [-0.14, 1.145, -1.42], kit.mat(0x6b7f86));
      cyl(g, 'key_machine_wheel', 0.1, 0.1, 0.04, [0.06, 1.14, -1.42], chrome, 12, [0, 0, Math.PI / 2]);
      box(g, 'key_machine_vise', [0.16, 0.1, 0.14], [0.2, 1.075, -1.42], ink);
      // Shop stool near the front window.
      cyl(g, 'keys_stool_seat', 0.19, 0.19, 0.055, [w * 0.24, 0.6, -0.78], kit.mat(0x9a4c3e), 10);
      cyl(g, 'keys_stool_stem', 0.03, 0.03, 0.56, [w * 0.24, 0.3, -0.78], chrome, 8);
      cyl(g, 'keys_stool_base', 0.21, 0.21, 0.025, [w * 0.24, 0.035, -0.78], chrome, 10);
    }
  }

  // --- YOUR STORE HERE! vacant storefront bay (x: -17.3 .. -12.9, north wall beside KEYS CUT) -------------------------
  // Harmonizes with KEYS CUT and SHOE-PER SALE: chrome pilasters, dusk-purple header, doorway frame, kraft-papered
  // glass with a clear peek gap revealing an empty painted interior, stepladder, paint tin, and leaned drywall sheet.
  {
    const from = -17.3, to = -12.9, P = S.pilaster, fD = S.depth;
    const x0 = from + P, x1 = to - P, w = x1 - x0, mid = (x0 + x1) / 2;
    const vD = 2.1, openTop = 2.48, topH = S.top;
    const wallZ = L2.maxZ;
    const darkFrame = kit.mat(0x2a2530);
    const fasciaPlum = kit.mat(0x523b59);
    const kraftMat = kit.mat(0xb89462, { roughness: 0.92 });
    const tapeMat = kit.mat(0xe6dcc0);
    const drywallMat = kit.mat(0xd7d2c8);
    const concreteMat = kit.mat(0x8c8a85);
    const dropCloth = kit.mat(0xdfd6c3);
    const woodLadder = kit.mat(0xb0844e);
    const paintCanMat = kit.mat(0xc9d2d8, { metalness: 0.5, roughness: 0.35 });
    const paintTeal = kit.mat(0x4ba89e);
    const bulbMat = kit.mat(0xffe7b8, { emissive: 0xffcc7a, emissiveIntensity: 0.75 });
    const wb = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, material: THREE.Material, name: string) =>
      kit.box(u0, upperY + y0, wallZ - d1, u1, upperY + y1, wallZ - d0, material, { collide: false, name });

    // Exterior storefront surround matching concourse shopfronts
    wb(from, x0, 0, topH, 0, fD, chrome, 'vacant_pilaster');
    wb(x1, to, 0, topH, 0, fD, chrome, 'vacant_pilaster');
    wb(x0, x1, openTop, topH, 0.02, fD, fasciaPlum, 'vacant_header');
    wb(from - 0.03, to + 0.03, topH, topH + 0.055, 0, fD + 0.04, chrome, 'vacant_cornice');
    wb(x0, x1, 0, S.sill, 0.02, fD - 0.03, darkFrame, 'vacant_kick');
    // Exposed shutter guides and a short stack of slats above the leasing notice.
    for (const x of [x0 + .045, x1 - .045])
      wb(x - .04, x + .04, S.sill, openTop, fD - .024, fD + .04, concreteMat, 'vacant_guide');
    for (let i = 0; i < 3; i++)
      wb(x0 + .085, x1 - .085, openTop - .09 - i * .095, openTop - i * .095, fD - .02, fD + .02,
        concreteMat, 'vacant_slats');
    // Double-framed glass entry door on east bay (x: -14.2 .. -13.12) + vertical display mullions
    const doorL = x1 - 1.08;
    wb(doorL - 0.04, doorL + 0.02, 0, openTop, fD - 0.08, fD - 0.02, darkFrame, 'vacant_door_jamb');
    wb(x1 - 0.06, x1, 0, openTop, fD - 0.08, fD - 0.02, darkFrame, 'vacant_door_jamb');
    wb(doorL + 0.02, x1 - 0.06, openTop - 0.36, openTop - 0.30, fD - 0.08, fD - 0.02, darkFrame, 'vacant_door_transom');
    wb(doorL + 0.14, x1 - 0.18, 0.96, 1.01, fD - 0.04, fD + 0.01, chrome, 'vacant_door_bar');
    const mullX = x0 + (doorL - x0) * 0.5;
    wb(mullX - 0.025, mullX + 0.025, S.sill, openTop, fD - 0.07, fD - 0.03, darkFrame, 'vacant_mullion');
    // Sealed glass pane + kraft-papered lower/mid window panels leaving a clear upper + right peek gap
    wb(x0 + 0.02, x1 - 0.02, S.sill, openTop, fD - 0.055, fD - 0.045, glass, 'vacant_glass');
    wb(x0 + 0.06, mullX - 0.04, S.sill + 0.04, 1.88, fD - 0.072, fD - 0.06, kraftMat, 'vacant_kraft_left');
    wb(mullX + 0.04, doorL - 0.06, S.sill + 0.04, 1.48, fD - 0.072, fD - 0.06, kraftMat, 'vacant_kraft_mid');
    wb(doorL + 0.06, x1 - 0.10, 0.24, 1.32, fD - 0.072, fD - 0.06, kraftMat, 'vacant_kraft_door');
    // Tape strips along the top edges of the kraft paper
    for (const [tx, ty] of [[x0 + 0.32, 1.88], [mullX - 0.24, 1.88], [mullX + 0.28, 1.48], [doorL - 0.26, 1.48]]) {
      wb(tx - 0.08, tx + 0.08, ty - 0.02, ty + 0.02, fD - 0.06, fD - 0.052, tapeMat, 'vacant_tape');
    }

    // Recessed empty painted interior (local z in [-vD, 0] anchored at outer wall face z = L2.maxZ + T)
    const g = new THREE.Group();
    g.name = 'display_vacant_leasing';
    g.position.set(mid, upperY, L2.maxZ + T);
    g.rotation.y = Math.PI;
    kit.group.add(g);
    const sw = w + 0.16, sh = openTop + 0.06;
    box(g, 'vacant_floor', [sw, 0.08, vD + T + 0.04], [0, -0.02, -vD / 2 + T / 2], concreteMat);
    box(g, 'vacant_rear_wall', [sw, sh, 0.1], [0, sh / 2, -vD], drywallMat);
    for (const side of [-1, 1]) {
      box(g, 'vacant_side_wall', [0.1, sh, vD + T + 0.04], [side * (sw / 2), sh / 2, -vD / 2 + T / 2], drywallMat);
    }
    box(g, 'vacant_ceiling', [sw + 0.04, 0.08, vD + T + 0.04], [0, openTop + 0.04, -vD / 2 + T / 2], ink);
    // Primer stripe patch on back wall + bare hanging work bulb
    box(g, 'vacant_primer_patch', [1.45, 1.15, 0.02], [-0.45, 1.25, -vD + 0.06], cream);
    box(g, 'vacant_bulb_cord', [0.018, 0.55, 0.018], [0.1, openTop - 0.28, -1.05], ink);
    cyl(g, 'vacant_bulb_shade', 0.05, 0.12, 0.09, [0.1, openTop - 0.56, -1.05], chrome, 8);
    cyl(g, 'vacant_bulb', 0.045, 0.045, 0.07, [0.1, openTop - 0.62, -1.05], bulbMat, 8);
    // Drop cloth on the floor
    box(g, 'vacant_dropcloth', [1.9, 0.014, 1.35], [-0.2, 0.027, -1.15], dropCloth, [0, 0.08, 0]);
    // Wooden A-frame stepladder visible through the upper/side peek gap
    const lx = -0.35, lz = -1.18;
    for (const side of [-1, 1]) {
      for (const rail of [-0.22, 0.22]) {
        box(g, 'ladder_rail', [0.045, 1.56, 0.035], [lx + rail, 0.78, lz + side * 0.22], woodLadder, [side * 0.19, 0, 0]);
      }
    }
    for (let step = 0; step < 4; step++) {
      const sy = 0.30 + step * 0.32;
      const dz = 0.36 - step * 0.06;
      box(g, 'ladder_step', [0.46, 0.028, 0.11], [lx, sy, lz + dz], woodLadder);
    }
    box(g, 'ladder_top', [0.50, 0.035, 0.22], [lx, 1.54, lz], woodLadder);
    // A single unfinished pass of teal above the paper, roller left across the ladder.
    for (let i = 0; i < 3; i++) {
      const h = [.76, .66, .47][i];
      box(g, 'fresh_paint', [.24, h, .008], [-.61 + i * .24, 1.36 + h / 2, -vD + .075], paintTeal);
    }
    cyl(g, 'wet_roller', .056, .056, .24, [lx, 1.614, lz], cream, 8, [0, 0, Math.PI / 2]);
    box(g, 'roller_axle', [.08, .018, .018], [lx + .15, 1.614, lz], chrome);
    box(g, 'roller_handle', [.045, .29, .045], [lx + .19, 1.75, lz], woodLadder);
    // Paint tin, open lid, and roller tray beside the ladder
    cyl(g, 'paint_tin', 0.11, 0.11, 0.24, [0.55, 0.14, -1.02], paintCanMat, 10);
    cyl(g, 'paint_top', 0.10, 0.10, 0.015, [0.55, 0.265, -1.02], paintTeal, 10);
    box(g, 'roller_tray', [0.30, 0.06, 0.42], [0.95, 0.055, -0.92], ink, [0, -0.25, 0]);
    box(g, 'roller_paint', [0.24, 0.02, 0.24], [0.95, 0.08, -0.96], paintTeal, [0, -0.25, 0]);
    // Leaned drywall sheet against the west interior wall
    box(g, 'leaned_drywall', [0.045, 1.65, 1.15], [-w / 2 + 0.16, 0.84, -1.35], cream, [0, 0, -0.14]);
  }
}
