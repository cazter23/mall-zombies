// =============================================================================
// THE CONCOURSE PASS (config/concourse.js): what makes the mall read as a real 1986 mall, built once from data.
//   shopfronts   a run of sealed shops on Level 2: pilasters, header with the name, glass, a painted interior, a roller
//                gate, a blade sign hanging out over the door, and the shop's own light spilling onto the floor
//   vitrines     lit display windows from the hallway into the two Food Court pod stores
//   section      soffits along Level 2's long walls (the middle reads raised), the pink trim moved to their edge, a cove
//                of light past them, and a cornice topping the hallway
//   floors       border bands of contrasting terrazzo, sunburst medallions at the junctions, worn walking lanes
//   painted light  a soft pool under every lit ceiling panel, a reflection under every neon sign on a shiny floor
//   fixtures     PA speakers, smoke detectors and sprinklers down the ceilings, a drinking fountain with the restroom
//                sign, an ATM, fire alarm pulls, ashtray urns, a kiddie ride and a gumball machine
//   stories      half-eaten trays, a stroller, a mop bucket, balloons stuck to the skylight
//   campaign     FALL INTO SAVINGS '86 pennants and poster (one texture), garland draped on the balcony rails
//   wayfinding   a directory totem in the Atrium
// Decoration only, except the floor pieces noted (colliders like the trash cans: <= 1.1 m, or >= 2.1 m). Everything
// static uses plain materials so world/staticBatch.js merges it into the existing batches; the painted panels share
// one atlas per area and every glow set is one mesh, so the whole pass adds a handful of draw calls.
//
//   buildConcourse({ kit, looks, props, layout, upperY }) -> { level2Trim } (where the Promenade's trim tubes now run)
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { concourse as C, wayfinding } from '../../config/concourse.ts';
import { createCanvasAtlas, atlasQuad } from '../../world/canvasAtlas.ts';
import { paintTenantSign } from '../../world/tenantSigns.ts';
import { paintShopSign, paintCampaign, paintMedallion } from '../../world/paintedInteriors.ts';
import { atmosphere } from '../../config/environment.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import type { createLookKit } from './lookKit.ts';
import type { createMallProps } from './props.ts';
import { proofs } from './windowPrints.ts';
import { buildPromenadeStorefronts } from './promenadeStorefronts.ts';

type ConcourseMapKit = ReturnType<typeof createMapKit>;
type ConcourseLooks = ReturnType<typeof createLookKit>;
type ConcourseProps = ReturnType<typeof createMallProps>;
type ConcourseLayout = Parameters<typeof buildPromenadeStorefronts>[0]['layout'] & {
  hallway: { minX: number; maxX: number; minZ: number; maxZ: number; height: number };
  level2: { rect: { minX: number; maxX: number; minZ: number; maxZ: number }; height: number };
  atrium: { upperHeight: number };
};

export function buildConcourse({ kit, looks, props, layout, upperY }: { kit: ConcourseMapKit; looks: ConcourseLooks; props: ConcourseProps; layout: ConcourseLayout; upperY: number }) {
  const { box, mat, addCollider, group } = kit;
  const metal = (color: number) => mat(color, atmosphere.surfaces.metal);
  const L2 = layout.level2.rect;
  const roofY = upperY + layout.atrium.upperHeight;

  // --- Finding the floor (and how shiny it is) under a point: the topmost floor surface below it --------------------
  group.updateMatrixWorld(true);
  const floors: THREE.Mesh[] = [];
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh && /floor/i.test(o.name)) floors.push(o as THREE.Mesh); });
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const from = new THREE.Vector3();
  function floorBelow(x: number, y: number, z: number, far = 7): { y: number; roughness: number } | null {
    ray.set(from.set(x, y, z), down);
    ray.far = far;
    const hit = ray.intersectObjects(floors, false)[0];
    if (!hit) return null;
    const matHit = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    return { y: hit.point.y, roughness: matHit?.roughness ?? 1 };
  }

  const soft = looks.glowSet('panels', 'soft');
  const streaks = looks.glowSet('streaks', 'streak');

  // --- Shopfronts + vitrines: their painted panels (interiors and signs) all go on one atlas ---------------------------
  const S = C.shopfronts;
  const cells: { aspect: number; draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void }[] = [];
  const cell = (aspect: number, draw: (ctx: CanvasRenderingContext2D, cw: number, ch: number) => void) => cells.push({ aspect, draw }) - 1;
  const shops = S.level2.map((shop) => {
    const w = shop.to - shop.from - 2 * S.pilaster;
    return {
      ...shop, n: shop.wall === 'south' ? 1 : -1, wallZ: shop.wall === 'south' ? L2.minZ : L2.maxZ,
      header: cell((w - .06) / (S.header - .04), (ctx, cw, ch) => {
        // The atlas caps long cells at its page width. Compensate before mapping back onto the fascia.
        const width = ch * (w - .06) / (S.header - .04);
        ctx.scale(cw / width, 1);
        paintTenantSign(ctx, width, ch, shop.name);
      }),
      blade: cell((S.blade.width - .06) / (S.blade.height - .06), (ctx, cw, ch) => paintTenantSign(ctx, cw, ch, shop.name, true)),
      slogan: cell(7, (ctx, cw, ch) => paintShopSign(ctx, cw, ch, { name: shop.sub, ground: '#292331', ink: shop.ink, role: 'wayfinding' })),
      note: shop.note ? cell(3, (ctx, cw, ch) => paintShopSign(ctx, cw, ch, { name: shop.note, ground: '#f4f0e0', ink: '#3b2f44', style: 'handwritten', role: 'typewriter' })) : null,
    };
  });
  const proofStrip = cell(3, proofs);
  const windows = C.vitrines.map((v) => ({
    ...v, n: v.wall === 'south' ? 1 : -1, wallZ: v.wall === 'south' ? layout.hallway.minZ : layout.hallway.maxZ,
    plate: cell(Math.min(2.4, (v.to - v.from) * .7) / .36, (ctx, cw, ch) => paintTenantSign(ctx, cw, ch, v.name)),
  }));
  const atlas = createCanvasAtlas(cells);
  const painted: { level2: THREE.BufferGeometry[]; hallway: THREE.BufferGeometry[] } = { level2: [], hallway: [] }; // atlas quads per area (one mesh each)
  const glass: THREE.BufferGeometry[] = []; // every pane, one see-through mesh
  const quad = (area: 'level2' | 'hallway', i: number, w: number, h: number, x: number, y: number, z: number, rotY = 0) => {
    const g = atlasQuad(w, h, atlas.uv(i));
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    painted[area].push(g);
  };
  buildPromenadeStorefronts({ kit, layout, upperY, addProofs(x, y, z) {
    quad('level2', proofStrip, 1.08, .37, x, y, z);
  } });
  const pane = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    glass.push(g);
  };
  // Boxes in wall coordinates: u along the wall (x), d out from it, y above `floorY`.
  const wallBox = (wallZ: number, n: number, floorY: number) => (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, material: THREE.Material, name: string) => {
    const za = wallZ + n * d0, zb = wallZ + n * d1;
    return box(u0, floorY + y0, Math.min(za, zb), u1, floorY + y1, Math.max(za, zb), material, { collide: false, name });
  };

  const darkFrame = mat(0x2a2530);
  const chrome = metal(0xc9d2da);
  const tapeMat = mat(0xe6dcc0);
  for (const shop of shops) {
    const n = shop.n, wb = wallBox(shop.wallZ, n, upperY), face = n > 0 ? 0 : Math.PI, P = S.pilaster, D = S.depth;
    const x0 = shop.from + P, x1 = shop.to - P, glassTop = S.top - S.header, mid = (x0 + x1) / 2, w = x1 - x0;
    wb(shop.from, x0, 0, S.top, 0, D, chrome, 'shopfront_pilaster');
    wb(x1, shop.to, 0, S.top, 0, D, chrome, 'shopfront_pilaster');
    wb(x0, x1, glassTop, S.top, 0.02, D, mat(shop.color), 'shopfront_header');
    // Stepped top cornice lip over header
    wb(shop.from - 0.03, shop.to + 0.03, S.top, S.top + 0.055, 0, D + 0.045, chrome, 'shopfront_cornice');
    // Identifiable double-framed glass entry door with chrome push-bar at the east end of each storefront
    const doorW = Math.min(1.04, w * 0.44);
    const doorL = x1 - doorW;
    wb(x0, doorL, 0, S.sill, 0.02, D - 0.03, darkFrame, 'shopfront_kick');
    // Outer door jambs, inner leaf stiles, top transom rail, bottom kick rail, and chrome push-bar
    wb(doorL - 0.035, doorL + 0.02, 0, glassTop, D - 0.08, D - 0.02, darkFrame, 'shopfront_door_frame');
    wb(x1 - 0.05, x1, 0, glassTop, D - 0.08, D - 0.02, darkFrame, 'shopfront_door_frame');
    wb(doorL + 0.02, x1 - 0.05, 0, 0.14, D - 0.075, D - 0.025, darkFrame, 'shopfront_door_kick');
    wb(doorL + 0.02, x1 - 0.05, glassTop - 0.34, glassTop - 0.28, D - 0.08, D - 0.02, darkFrame, 'shopfront_door_transom');
    wb(doorL + 0.055, doorL + 0.095, 0.14, glassTop - 0.34, D - 0.065, D - 0.03, chrome, 'shopfront_door_stile');
    wb(x1 - 0.115, x1 - 0.075, 0.14, glassTop - 0.34, D - 0.065, D - 0.03, chrome, 'shopfront_door_stile');
    wb(doorL + 0.12, x1 - 0.14, 0.96, 1.01, D - 0.02, D + 0.025, chrome, 'shopfront_door_pushbar');
    for (const bx of [doorL + 0.14, x1 - 0.18]) wb(bx, bx + 0.035, 0.965, 1.005, D - 0.05, D - 0.02, darkFrame, 'shopfront_door_bracket');
    // Display trim stops at the door. Leave the blade bracket and the taped note clear.
    const finish = mat(shop.color);
    const sillDepth = ({ music: .315, photo: .285, jewelry: .30, keys: .265 } as Record<string, number>)[shop.kind] ?? .285;
    wb(x0, doorL, S.sill, S.sill + .055, .06, sillDepth, finish, 'shopfront_sill');
    wb(doorL - .065, doorL + .024, 0, glassTop, D - .018, D + .025, finish, 'shopfront_door_reveal');
    wb(x0, doorL - .07, glassTop - .105, glassTop, .05, sillDepth + .15, darkFrame, 'shopfront_hood');
    if (shop.kind === 'photo') {
      // Hollywood vanity lights down both sides of the portrait window.
      const bulb = mat(shop.light, { emissive: shop.light, emissiveIntensity: .55 });
      for (const x of [x0 - .11, x1 + .11]) {
        wb(x - .09, x + .09, .17, glassTop, D, D + .036, finish, 'vanity_strip');
        for (let i = 0; i < 8; i++) {
          const y = .34 + i * .28;
          wb(x - .052, x + .052, y - .052, y + .052, D + .036, D + .075, bulb, 'vanity_lamp');
        }
      }
    } else if (shop.kind === 'music') {
      // Graphic equalizer repeated in relief across the cassette deck.
      for (let i = 0; i < 16; i++) {
        const x = x0 + .11 + i * (doorL - x0 - .24) / 15;
        wb(x - .073, x + .073, glassTop - .105 - [1, 3, 2, 4, 2][i % 5] * .046,
          glassTop - .105, D, D + .15, i % 2 ? chrome : finish, 'cassette_fins');
      }
    } else {
      const brass = mat(0xb08a3a);
      for (const x of [x0 - .11, x1 + .11]) {
        wb(x - .068, x + .068, .08, glassTop, D, D + .035, brass, 'shopfront_brass');
        if (shop.kind === 'keys') for (const y of [.23, .39, 2.12, 2.28])
          wb(x - .09, x + .09, y, y + .06, D + .035, D + .055, finish, 'locksmith_band');
      }
    }
    const winW = doorL - x0;
    const panes = Math.max(1, Math.round(winW / 1.55));
    for (let i = 1; i < panes; i++) { // mullions across the display glass
      const u = x0 + (winW * i) / panes;
      wb(u - 0.025, u + 0.025, S.sill, glassTop, D - 0.07, D - 0.03, darkFrame, 'shopfront_mullion');
    }
    if (shop.gate > 0) { // the roller gate, part (or all) of the way down, just behind the glass pane
      const gateBottom = glassTop - shop.gate * (glassTop - S.sill);
      wb(x0 + 0.04, x1 - 0.04, gateBottom, glassTop, D - 0.09, D - 0.07, metal(0x9aa3ab), 'shopfront_gate');
      for (let y = gateBottom + 0.12; y < glassTop - 0.05; y += 0.16) wb(x0 + 0.04, x1 - 0.04, y, y + 0.02, D - 0.07, D - 0.06, darkFrame, 'shopfront_gate_slat');
    }
    const z = (d: number) => shop.wallZ + n * d;
    pane(w, glassTop - S.sill, mid, upperY + (S.sill + glassTop) / 2, z(D - 0.05), face);
    const sloganW = Math.min(winW - .08, 1.54);
    quad('level2', shop.slogan, sloganW, sloganW / 7, (x0 + doorL) / 2, upperY + S.sill / 2, z(D - .025), face);
    quad('level2', shop.header, w - .06, S.header - .04, mid, upperY + S.top - S.header / 2, z(D + 0.012), face);
    if (shop.note) {
      const noteX = (x0 + doorL) / 2;
      const noteY = upperY + 1.04;
      quad('level2', shop.note, 0.9, 0.3, noteX, noteY, z(D - 0.038), face);
      // Masking-tape strips holding the handwritten note to the glass
      for (const side of [-1, 1]) {
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.008), tapeMat);
        tape.position.set(noteX + side * 0.38, noteY + .15, z(D - 0.034));
        tape.rotation.z = side * -0.28;
        tape.name = 'shopfront_note_tape';
        group.add(tape);
      }
    }
    // The blade sign: out over the door end (east end), double-sided, on a bracket from the wall.
    const B = S.blade, bx = x1 - 0.35, by = upperY + B.y, bz = z(B.out + B.width / 2);
    box(bx - 0.012, by - B.height / 2, Math.min(z(B.out), z(B.out + B.width)), bx + 0.012, by + B.height / 2,
      Math.max(z(B.out), z(B.out + B.width)), mat(shop.color), { collide: false, name: 'shopfront_blade' });
    box(bx - 0.02, by + B.height / 2, Math.min(z(0), z(B.out + B.width)), bx + 0.02, by + B.height / 2 + 0.04,
      Math.max(z(0), z(B.out + B.width)), chrome, { collide: false, name: 'shopfront_blade_bracket' });
    // (the quad faces +Z before turning: +PI/2 shows it to +X, -PI/2 to -X; both read left to right)
    quad('level2', shop.blade, B.width - 0.06, B.height - 0.06, bx + 0.014, by, bz, Math.PI / 2);
    quad('level2', shop.blade, B.width - 0.06, B.height - 0.06, bx - 0.014, by, bz, -Math.PI / 2);
    if (shop.lit) {
      const f = floorBelow(mid, upperY + 1, z(D + 0.3));
      if (f) streaks.add({ x: mid, y: f.y + C.glow.panels.lift, z: z(D + S.spill.depth / 2), width: w, depth: S.spill.depth,
        dir: [0, n], color: shop.light, strength: S.spill.strength });
    }
  }
  // Main Hallway recessed 3D vitrines (BYTE ME ELECTRONICS & PLAY TIME TOYS): real 0.50 m deep display boxes
  // recessed into the wall opening (d in [-0.26, +0.24]) behind sealed glass, replacing 2D paintInterior quads.
  for (const v of windows) {
    const n = v.n, wb = wallBox(v.wallZ, n, 0), face = n > 0 ? 0 : Math.PI, mid = (v.from + v.to) / 2, w = v.to - v.from;
    const frame = mat(v.frame), t = 0.1, backD = -0.26, frontD = 0.24, inset = 0.016;
    const z = (d: number) => v.wallZ + n * d;
    // Deep perimeter display surround (inset 1.6 cm inside the wall cutout so inner cheeks/head/sill never Z-fight with hallway_wall_south)
    wb(v.from - t, v.from + inset, v.sill - t, v.top + t, backD, frontD, frame, 'vitrine_frame');
    wb(v.to - inset, v.to + t, v.sill - t, v.top + t, backD, frontD, frame, 'vitrine_frame');
    wb(v.from + inset, v.to - inset, v.top - inset, v.top + t, backD, frontD, frame, 'vitrine_frame');
    wb(v.from + inset, v.to - inset, v.sill - t, v.sill + inset, backD, frontD, frame, 'vitrine_frame');
    // A stepped canopy casts a strong silhouette along the mint wall.
    wb(v.from - .14, v.to + .14, v.top + t, v.top + .26, .01, .45, frame, 'vitrine_canopy');
    wb(v.from - .15, v.to + .15, v.top + .26, v.top + .3, .01, .48, chrome, 'vitrine_cap');
    for (const x of [v.from - .05, v.to + .05])
      wb(x - .026, x + .026, v.sill - t, v.top + t, frontD, .28, chrome, 'vitrine_inlay');
    const backWallMat = mat(v.kind === 'electronics' ? 0x151e34 : 0x5c2d4a);
    const deckMat = mat(v.kind === 'electronics' ? 0x263147 : 0xf4dca8);
    const lightMat = mat(v.light, { emissive: v.light, emissiveIntensity: 0.95, roughness: 0.25 });
    wb(v.from, v.to, v.top + .077, v.top + t, .28, .4, lightMat, 'vitrine_wash');
    wb(v.from + inset, v.to - inset, v.sill + inset, v.top - inset, backD, backD + 0.04, backWallMat, 'vitrine_back');
    wb(v.from + inset, v.to - inset, v.sill + inset, v.sill + 0.04, backD + 0.04, frontD - 0.04, deckMat, 'vitrine_deck');
    wb(v.from + 0.12, v.to - 0.12, v.top - inset - 0.045, v.top - inset, -0.08, 0.12, lightMat, 'vitrine_light');
    if (v.kind === 'electronics') {
      const tvCase = mat(0x242833), crtGlow = mat(0x7fe8ff, { emissive: 0x5ad8ff, emissiveIntensity: 0.75, roughness: 0.2 });
      const crtAlt = mat(0x88f5c8, { emissive: 0x4de0a8, emissiveIntensity: 0.65, roughness: 0.2 });
      const riserMat = mat(0x364463), redLed = mat(0xff4242, { emissive: 0xff2b2b, emissiveIntensity: 0.9 });
      // Stepped display risers
      wb(v.from + 0.18, v.from + 1.18, v.sill + 0.04, v.sill + 0.28, -0.20, 0.12, riserMat, 'vitrine_riser');
      wb(mid - 0.45, mid + 0.45, v.sill + 0.04, v.sill + 0.48, -0.20, 0.12, riserMat, 'vitrine_riser');
      wb(v.to - 1.18, v.to - 0.18, v.sill + 0.04, v.sill + 0.24, -0.20, 0.12, riserMat, 'vitrine_riser');
      // Two sculpted 3D CRT TVs (left + center) with recessed screens, dials, and V-shaped rabbit-ear antennas
      for (const [tx, ty, tw, th, scr] of [
        [v.from + 0.68, v.sill + 0.28, 0.56, 0.46, crtGlow],
        [mid, v.sill + 0.48, 0.62, 0.50, crtAlt],
      ] as const) {
        wb(tx - tw / 2, tx + tw / 2, ty, ty + th, -0.18, 0.08, tvCase, 'vitrine_tv');
        wb(tx - tw / 2 + 0.05, tx + tw / 2 - 0.14, ty + 0.06, ty + th - 0.06, 0.075, 0.095, scr, 'vitrine_tv_screen');
        wb(tx + tw / 2 - 0.11, tx + tw / 2 - 0.04, ty + 0.08, ty + th - 0.18, 0.08, 0.095, chrome, 'vitrine_tv_grille');
        wb(tx + tw / 2 - 0.095, tx + tw / 2 - 0.055, ty + th - 0.12, ty + th - 0.08, 0.08, 0.105, redLed, 'vitrine_tv_led');
        for (const side of [-1, 1]) {
          const ant = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.28, 0.014), chrome);
          ant.position.set(tx + side * 0.08, ty + th + 0.12, z(-0.04));
          ant.rotation.z = side * -0.42;
          ant.name = 'vitrine_tv_antenna';
          group.add(ant);
        }
      }
      // 3D Boombox on the right riser (body + twin cylindrical speakers + chrome carry handle)
      const bx = v.to - 0.68, by = v.sill + 0.24;
      wb(bx - 0.32, bx + 0.32, by, by + 0.28, -0.14, 0.06, tvCase, 'vitrine_boombox');
      wb(bx - 0.10, bx + 0.10, by + 0.06, by + 0.20, 0.06, 0.08, riserMat, 'vitrine_boombox_deck');
      wb(bx - 0.22, bx + 0.22, by + 0.32, by + 0.35, -0.05, -0.02, chrome, 'vitrine_boombox_handle');
      for (const side of [-1, 1]) {
        wb(bx + side * 0.20 - 0.015, bx + side * 0.20 + 0.015, by + 0.28, by + 0.33, -0.05, -0.02, chrome, 'vitrine_boombox_handle');
        const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.025, 10), chrome);
        spk.rotation.x = Math.PI / 2;
        spk.position.set(bx + side * 0.20, by + 0.14, z(0.07));
        spk.name = 'vitrine_boombox_speaker';
        group.add(spk);
      }
      // VCR & stacked software boxes along the shelf
      wb(v.from + 0.26, v.from + 0.72, v.sill + 0.04, v.sill + 0.15, 0.02, 0.16, tvCase, 'vitrine_vcr');
      wb(v.from + 0.60, v.from + 0.65, v.sill + 0.08, v.sill + 0.11, 0.16, 0.172, redLed, 'vitrine_vcr_led');
      wb(v.to - 1.12, v.to - 0.88, v.sill + 0.52, v.sill + 0.76, -0.14, 0.02, mat(0xff8a3d), 'vitrine_box');
      wb(v.to - 0.84, v.to - 0.62, v.sill + 0.52, v.sill + 0.72, -0.14, 0.02, mat(0x52c4b8), 'vitrine_box');
    } else {
      // PLAY TIME TOYS: pastel display shelf, giant alphabet blocks, 3D plush bear & duck, toy rocket, board games
      const shelfMat = mat(0xffb8d2), blockR = mat(0xe63946), blockB = mat(0x3a86ff), blockY = mat(0xffd23f);
      const plushBrown = mat(0xa87042), plushCream = mat(0xf6e6c8), duckY = mat(0xffcf33), orange = mat(0xff7b29);
      wb(v.from + 0.16, v.to - 0.16, v.sill + 0.56, v.sill + 0.61, -0.22, 0.08, shelfMat, 'vitrine_toy_shelf');
      // Stacked colorful toy blocks (left)
      const blx = v.from + 0.48;
      wb(blx - 0.18, blx + 0.12, v.sill + 0.04, v.sill + 0.34, -0.16, 0.12, blockR, 'vitrine_toy_block');
      wb(blx + 0.16, blx + 0.44, v.sill + 0.04, v.sill + 0.32, -0.14, 0.12, blockB, 'vitrine_toy_block');
      wb(blx - 0.02, blx + 0.26, v.sill + 0.34, v.sill + 0.56, -0.14, 0.10, blockY, 'vitrine_toy_block');
      // 3D low-poly plush bear on upper shelf
      const px = mid - 0.22, py = v.sill + 0.61, pz = z(-0.06);
      const bearBody = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), plushBrown);
      bearBody.position.set(px, py + 0.14, pz); bearBody.scale.set(1, 1.15, 0.9);
      const bearHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), plushBrown);
      bearHead.position.set(px, py + 0.36, pz);
      const bearSnout = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), plushCream);
      bearSnout.position.set(px, py + 0.34, pz + n * 0.09);
      group.add(bearBody, bearHead, bearSnout);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), plushBrown);
        ear.position.set(px + side * 0.085, py + 0.44, pz);
        group.add(ear);
      }
      // 3D plush duck beside the bear
      const dx = mid + 0.42;
      const duckBody = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), duckY);
      duckBody.position.set(dx, py + 0.11, pz); duckBody.scale.set(1.15, 0.9, 0.9);
      const duckHead = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), duckY);
      duckHead.position.set(dx, py + 0.25, pz + n * 0.03);
      wb(dx - 0.035, dx + 0.035, py + 0.22, py + 0.26, -0.02, 0.09, orange, 'vitrine_duck_beak');
      group.add(duckBody, duckHead);
      // Toy rocket + stacked board-game boxes on lower deck right
      const rx = v.to - 0.52, ry = v.sill + 0.04;
      const rocket = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.30, 8), mat(0xf4f1e6));
      rocket.position.set(rx, ry + 0.15, z(-0.04));
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.14, 8), blockR);
      nose.position.set(rx, ry + 0.37, z(-0.04));
      group.add(rocket, nose);
      wb(mid - 0.15, mid + 0.42, v.sill + 0.04, v.sill + 0.14, -0.18, 0.10, mat(0x69b89d), 'vitrine_boardgame');
      wb(mid - 0.10, mid + 0.38, v.sill + 0.14, v.sill + 0.23, -0.16, 0.08, blockY, 'vitrine_boardgame');
    }
    pane(w, v.top - v.sill, mid, (v.sill + v.top) / 2, z(0.20), face);
    // Framed 3D nameplate box below the vitrine (clamped cleanly above y = 0 so it never clips the floor)
    const plateW = Math.min(2.4, w * 0.7), plateH = 0.36;
    const plateY = Math.max(plateH / 2 + 0.04, v.sill - t - 0.23);
    wb(mid - plateW / 2 - 0.045, mid + plateW / 2 + 0.045, plateY - plateH / 2 - 0.03, plateY + plateH / 2 + 0.03, 0, 0.065, frame, 'vitrine_plate_box');
    quad('hallway', v.plate, plateW, plateH, mid, plateY, z(0.072), face);
    const f = floorBelow(mid, 1, z(0.6));
    if (f) streaks.add({ x: mid, y: f.y + C.glow.panels.lift, z: z(0.24 + 1.1), width: w, depth: 2.2, dir: [0, n], color: v.light, strength: S.spill.strength * 0.8 });
  }
  const paintedMaterial = printedMaterial(atlas.texture, { glow: 0.45 });
  for (const [area, list] of Object.entries(painted)) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list, false), paintedMaterial);
    mesh.name = `concourse_painted_${area}`;
    group.add(mesh);
  }
  if (glass.length) {
    const mesh = new THREE.Mesh(mergeGeometries(glass, false), new THREE.MeshStandardMaterial({
      color: 0xbfe6ef, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false,
    }));
    mesh.name = 'concourse_glass';
    group.add(mesh);
  }

  // --- The mall section: Level 2 soffits, the trim along their edge, the cove past them; the hallway cornice ----------
  const SO = C.soffits.level2, roomTop = layout.level2.height;
  const level2Trim: { from: number; to: number; z: number; y: number; wall: 'north' | 'south' }[] = [];
  for (const wall of ['north', 'south'] as const) {
    const n = wall === 'south' ? 1 : -1, wallZ = wall === 'south' ? L2.minZ : L2.maxZ, wb = wallBox(wallZ, n, upperY);
    for (const [a, b] of SO[wall]) {
      wb(a, b, SO.bottom, roomTop - 0.005, 0, SO.depth, mat(SO.color), 'level2_soffit');
      level2Trim.push({ from: a, to: b, z: wallZ + n * (SO.depth + 0.02), y: upperY + SO.bottom - SO.trimInset, wall });
      streaks.add({ x: (a + b) / 2, y: upperY + roomTop - 0.004, z: wallZ + n * (SO.depth + SO.cove.width / 2), width: b - a,
        depth: SO.cove.width, dir: [0, n], color: SO.cove.color, strength: SO.cove.strength, ceiling: true });
    }
  }
  const HC = C.soffits.hallway, H = layout.hallway;
  for (const wall of ['north', 'south'] as const) {
    const n = wall === 'south' ? 1 : -1, wb = wallBox(wall === 'south' ? H.minZ : H.maxZ, n, 0);
    for (const [a, b] of HC[wall]) wb(a, b, HC.bottom, H.height - 0.01, 0, HC.depth, mat(HC.color), 'hallway_cornice');
  }

  // --- Floors: border bands, medallions, worn lanes ---------------------------------------------------------------------
  const F = C.floor;
  for (const band of F.bands) {
    const n = band.wall === 'south' ? 1 : -1;
    const f = floorBelow((band.from + band.to) / 2, band.y + 1, band.z + n * band.width / 2);
    const top = (f?.y ?? band.y) + F.bandLift;
    const z0 = Math.min(band.z, band.z + n * band.width), z1 = Math.max(band.z, band.z + n * band.width);
    kit.tiledFloor(band.from, z0, band.to, z1, band.tile, { top, thickness: F.bandLift, collide: false });
  }
  const medallionTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    paintMedallion(canvas.getContext('2d')!, 256);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  const medallionMaterial = new THREE.MeshStandardMaterial({ map: medallionTexture, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  for (const m of F.medallions) {
    const f = floorBelow(m.x, m.y + 1, m.z);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(m.radius, 32).rotateX(-Math.PI / 2), medallionMaterial);
    disc.position.set(m.x, (f?.y ?? m.y) + F.medallionLift, m.z);
    disc.name = `floor_medallion_${m.area}`;
    group.add(disc);
  }
  const smudge = (() => { // soft dark blotches: forty years of feet
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d')!;
    let seed = 41;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 60; i++) {
      const x = rand() * 128, y = rand() * 128, r = 6 + rand() * 18;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const lanes = F.lanes.map((l) => {
    const f = floorBelow((l.x0 + l.x1) / 2, l.y + 1, (l.z0 + l.z1) / 2);
    const g = new THREE.PlaneGeometry(l.x1 - l.x0, l.z1 - l.z0).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (l.x1 - l.x0) / 4, uv.getY(i) * (l.z1 - l.z0) / 4);
    return g.translate((l.x0 + l.x1) / 2, (f?.y ?? l.y) + F.laneLift, (l.z0 + l.z1) / 2);
  });
  const laneMesh = new THREE.Mesh(mergeGeometries(lanes, false), new THREE.MeshBasicMaterial({
    color: 0x000000, alphaMap: smudge, transparent: true, opacity: F.laneOpacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  laneMesh.name = 'floor_worn_lanes';
  group.add(laneMesh);

  // --- Painted light: pools under the lit panels, reflections under neon on shiny floors -------------------------------
  const G = C.glow;
  for (const p of props.panels) {
    if (p.dead) continue;
    const f = floorBelow((p.x0 + p.x1) / 2, p.ceilingY - 0.1, (p.z0 + p.z1) / 2, 6.2);
    if (!f) continue;
    soft.add({ x: (p.x0 + p.x1) / 2, y: f.y + G.panels.lift, z: (p.z0 + p.z1) / 2, width: (p.x1 - p.x0) * G.panels.scale,
      depth: (p.z1 - p.z0) * G.panels.scale, color: G.panels.color, strength: G.panels.strength });
  }
  const outOf: Record<string, [number, number]> = { 1: [0, 1], '-1': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] };
  for (const s of looks.parts.neonPlacements) {
    const dir = outOf[s.facing];
    if (!dir) continue;
    const f = floorBelow(s.x + dir[0] * 0.4, s.y, s.z + dir[1] * 0.4, 6.5);
    if (!f || f.roughness > G.reflections.glossy) continue;
    const R = G.reflections;
    streaks.add({ x: s.x + dir[0] * (R.depth / 2 + 0.05), y: f.y + R.lift, z: s.z + dir[1] * (R.depth / 2 + 0.05),
      width: s.width * R.widthScale, depth: R.depth, dir, color: s.color ?? 0xff6fae, strength: R.strength });
  }

  // --- Fixtures --------------------------------------------------------------------------------------------------------
  const X = C.fixtures, white = mat(0xf2f0ea), grille = mat(0x55595c);
  const disc = (r: number, h: number, x: number, y: number, z: number, material: THREE.Material, name: string, segments = 10) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, segments), material);
    m.position.set(x, y, z);
    m.name = name;
    group.add(m);
    return m;
  };
  const nearPanel = (x: number, y: number, z: number) => props.panels.some((p) => Math.abs(p.ceilingY - y) < 0.25
    && x > p.x0 - 0.5 && x < p.x1 + 0.5 && z > p.z0 - 0.5 && z < p.z1 + 0.5);
  for (const row of X.ceilingRows) {
    let i = 0;
    for (let x = row.from; x <= row.to + 1e-6; x += row.every, i++) {
      if (nearPanel(x, row.y, row.z)) continue;
      const kind = i % 3;
      if (kind === 0) { // a PA speaker: the voice of management
        disc(0.17, 0.035, x, row.y - 0.0175, row.z, white, 'ceiling_speaker', 12);
        disc(0.12, 0.006, x, row.y - 0.038, row.z, grille, 'ceiling_speaker_grille', 12);
      } else if (kind === 1) {
        disc(0.07, 0.04, x, row.y - 0.02, row.z, white, 'smoke_detector');
      } else {
        disc(0.022, 0.05, x, row.y - 0.025, row.z, chrome, 'sprinkler', 6);
        disc(0.045, 0.006, x, row.y - 0.056, row.z, chrome, 'sprinkler_deflector', 8);
      }
    }
  }
  // Drinking fountain on the hallway's west wall: stainless backsplash, louvered cooler body, hollowed rimmed basin + drain grate,
  // angled bubbler + chrome guard, front push-bar, and framed RESTROOMS → sign.
  const FO = X.fountain, ox = FO.x + 0.015;
  const coolerBody = mat(0xb8bec6);
  const darkMetal = mat(0x282d33);
  // Stainless backsplash + recessed base plinth + louvered cooler cabinet
  box(ox, 0.88, FO.z - 0.34, ox + 0.028, 1.44, FO.z + 0.34, chrome, { collide: false, name: 'fountain_backsplash' });
  box(ox + 0.02, 0, FO.z - 0.20, ox + 0.20, 0.06, FO.z + 0.20, darkMetal, { collide: false, name: 'fountain_plinth' });
  box(ox, 0.06, FO.z - 0.24, ox + 0.23, 0.74, FO.z + 0.24, coolerBody, { collide: false, name: 'fountain_pedestal' });
  for (let i = 0; i < 4; i++) { // side cooler louvers
    const ly = 0.20 + i * 0.11;
    box(ox + 0.04, ly, FO.z - 0.246, ox + 0.19, ly + 0.022, FO.z - 0.238, darkMetal, { collide: false, name: 'fountain_louver' });
    box(ox + 0.04, ly, FO.z + 0.238, ox + 0.19, ly + 0.022, FO.z + 0.246, darkMetal, { collide: false, name: 'fountain_louver' });
  }
  // Hollowed rimmed stainless basin (4 perimeter walls around a recessed deck + circular drain grate)
  box(ox, 0.74, FO.z - 0.30, ox + 0.29, 0.82, FO.z + 0.30, chrome, { collide: false, name: 'fountain_basin' });
  box(ox, 0.82, FO.z - 0.30, ox + 0.29, 0.90, FO.z - 0.24, chrome, { collide: false, name: 'fountain_rim' });
  box(ox, 0.82, FO.z + 0.24, ox + 0.29, 0.90, FO.z + 0.30, chrome, { collide: false, name: 'fountain_rim' });
  box(ox, 0.82, FO.z - 0.24, ox + 0.06, 0.90, FO.z + 0.24, chrome, { collide: false, name: 'fountain_rim' });
  box(ox + 0.23, 0.82, FO.z - 0.24, ox + 0.29, 0.90, FO.z + 0.24, chrome, { collide: false, name: 'fountain_rim' });
  disc(0.042, 0.012, ox + 0.145, 0.825, FO.z, darkMetal, 'fountain_drain', 10);
  // Angled chrome bubbler nozzle + protective guard hood + front push-bar
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.10, 8), chrome);
  spout.position.set(ox + 0.16, 0.92, FO.z - 0.18);
  spout.rotation.x = 0.45;
  spout.name = 'fountain_spout';
  group.add(spout);
  box(ox + 0.13, 0.90, FO.z - 0.23, ox + 0.19, 0.97, FO.z - 0.20, chrome, { collide: false, name: 'fountain_guard' });
  box(ox + 0.29, 0.76, FO.z - 0.18, ox + 0.315, 0.83, FO.z + 0.18, chrome, { collide: false, name: 'fountain_pushbar' });
  box(FO.x, 1.87, FO.signZ - 0.68, FO.x + 0.025, 2.23, FO.signZ + 0.68, darkFrame, { collide: false, name: 'restroom_sign_frame' });
  kit.sign(FO.name, { x: FO.x + 0.032, y: 2.05, z: FO.signZ, width: 1.3, height: 0.32, facing: 'x+', ...wayfinding });

  // ATM against the hallway's south wall: stepped plinth, recessed cash dispenser, angled keypad deck,
  // recessed CRT hood with privacy wings, card/receipt slots, and lit overhanging canopy.
  const A = X.atm, az = A.z, aw = A.width;
  const atmBody = mat(0x3a4250), atmDark = mat(0x1f242c), atmAccent = mat(0x274c54);
  const atmScreen = mat(0x557e74, { emissive: 0x3b6a60, emissiveIntensity: 0.22, roughness: 0.32 });
  const cardGlow = mat(0x3a6e54, { emissive: 0x2a5a42, emissiveIntensity: 0.18 });
  const atmRed = mat(0xd64045), atmGreen = mat(0x3ab870);
  // Stepped plinth + main lower housing + recessed cash dispenser tray
  box(A.x - aw / 2 - 0.03, 0, az, A.x + aw / 2 + 0.03, 0.12, az + 0.29, atmDark, { collide: false, name: 'atm_plinth' });
  box(A.x - aw / 2, 0.12, az, A.x + aw / 2, 0.84, az + 0.25, atmBody, { collide: false, name: 'atm_body' });
  box(A.x - 0.24, 0.64, az + 0.21, A.x + 0.24, 0.76, az + 0.26, atmDark, { collide: false, name: 'atm_dispenser' });
  box(A.x - 0.26, 0.61, az + 0.25, A.x + 0.26, 0.645, az + 0.30, chrome, { collide: false, name: 'atm_dispenser_lip' });
  // Angled recessed keypad deck + raised buttons
  const kpDeck = new THREE.Mesh(new THREE.BoxGeometry(aw - 0.06, 0.18, 0.11), atmDark);
  kpDeck.position.set(A.x, 0.92, az + 0.245);
  kpDeck.rotation.x = -0.35;
  kpDeck.name = 'atm_keypad';
  group.add(kpDeck);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    const kx = A.x - 0.16 + col * 0.095, ky = 0.87 + row * 0.042;
    const kMat = col === 3 ? (row === 0 ? atmGreen : row === 2 ? atmRed : chrome) : white;
    box(kx, ky, az + 0.285 - row * 0.015, kx + 0.055, ky + 0.025, az + 0.308 - row * 0.015, kMat, { collide: false, name: 'atm_key' });
  }
  // Upper fascia behind recessed CRT hood + deep side privacy wings + card/receipt slots
  box(A.x - aw / 2, 1.00, az, A.x + aw / 2, 1.44, az + 0.20, atmBody, { collide: false, name: 'atm_upper' });
  box(A.x - aw / 2, 1.00, az + 0.20, A.x - aw / 2 + 0.06, 1.44, az + 0.31, atmDark, { collide: false, name: 'atm_wing_l' });
  box(A.x + aw / 2 - 0.06, 1.00, az + 0.20, A.x + aw / 2, 1.44, az + 0.31, atmDark, { collide: false, name: 'atm_wing_r' });
  box(A.x - 0.24, 1.06, az + 0.195, A.x + 0.10, 1.38, az + 0.225, atmDark, { collide: false, name: 'atm_crt_bezel' });
  box(A.x - 0.21, 1.09, az + 0.218, A.x + 0.07, 1.35, az + 0.232, atmScreen, { collide: false, name: 'atm_screen' });
  // Card slot with lit green bezel + receipt slot beside screen
  box(A.x + 0.14, 1.21, az + 0.20, A.x + 0.26, 1.29, az + 0.24, atmDark, { collide: false, name: 'atm_card_slot' });
  box(A.x + 0.16, 1.24, az + 0.235, A.x + 0.24, 1.26, az + 0.25, cardGlow, { collide: false, name: 'atm_card_led' });
  box(A.x + 0.14, 1.09, az + 0.20, A.x + 0.26, 1.14, az + 0.235, atmDark, { collide: false, name: 'atm_receipt_slot' });
  // A forgotten card and a receipt that kept printing, folded over the keypad.
  box(A.x + .164, 1.247, az + .244, A.x + .236, 1.253, az + .295, atmRed, { collide: false, name: 'forgotten_card' });
  box(A.x + .155, 1.11, az + .233, A.x + .245, 1.115, az + .328, white, { collide: false, name: 'receipt_fold' });
  box(A.x + .155, .56, az + .324, A.x + .245, 1.114, az + .329, white, { collide: false, name: 'unclaimed_receipt' });
  for (let i = 0; i < 15; i++) {
    const h = .60 + i * .033;
    box(A.x + .165, h, az + .329, A.x + (i % 3 ? .235 : .21), h + .009, az + .331, atmDark, { collide: false, name: 'receipt_line' });
  }
  // Overhanging lit canopy box
  box(A.x - aw / 2 - 0.02, 1.44, az, A.x + aw / 2 + 0.02, 1.66, az + 0.31, atmAccent, { collide: false, name: 'atm_canopy' });
  box(A.x - aw / 2 + 0.04, 1.425, az + 0.20, A.x + aw / 2 - 0.04, 1.445, az + 0.29, atmScreen, { collide: false, name: 'atm_canopy_glow' });
  kit.sign('CASH · 24 HRS · SOMETIMES', { x: A.x, y: 1.55, z: az + 0.318, width: aw - 0.04, height: 0.13, facing: 1, background: '#0c1618', color: '#7fe0c4', style: 'digital' });

  // Fire pull stations (decorative scenery): muted painted housing, dull conduit and unlit lens so they don't compete with real hazard switches.
  const fireRed = mat(0x8a4246, { roughness: 0.78 });
  const pullConduit = mat(0x767c82, { roughness: 0.72, metalness: 0.12 });
  const strobeLens = mat(0x6b3a3c, { roughness: 0.65 });
  for (const p of X.pullStations) {
    const alongZ = p.wall === 'west' || p.wall === 'east';
    const dir = p.wall === 'west' || p.wall === 'south' ? 1 : -1;
    const fbox = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, m: THREE.Material, name: string) => {
      if (alongZ) {
        const xa = p.x + dir * d0, xb = p.x + dir * d1;
        return box(Math.min(xa, xb), y0, p.z + u0, Math.max(xa, xb), y1, p.z + u1, m, { collide: false, name });
      }
      const za = p.z + dir * d0, zb = p.z + dir * d1;
      return box(p.x + u0, y0, Math.min(za, zb), p.x + u1, y1, Math.max(za, zb), m, { collide: false, name });
    };
    // Stepped die-cast housing + recessed dark pocket + white T-bar pull (clears 3.5 cm hallway wainscot chrome rail)
    fbox(-0.075, 0.075, 1.07, 1.31, 0.038, 0.052, darkMetal, 'fire_pull_plate');
    fbox(-0.06, 0.06, 1.09, 1.29, 0.052, 0.088, fireRed, 'fire_pull');
    fbox(-0.042, 0.042, 1.13, 1.24, 0.084, 0.094, darkMetal, 'fire_pull_pocket');
    fbox(-0.048, 0.048, 1.195, 1.22, 0.090, 0.110, white, 'fire_pull_tbar');
    fbox(-0.015, 0.015, 1.14, 1.20, 0.090, 0.107, white, 'fire_pull_tbar');
    // Vertical painted conduit pipe up to fire bell + unlit strobe housing
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.06, 6), pullConduit);
    conduit.position.set(alongZ ? p.x + dir * 0.022 : p.x, 1.84, alongZ ? p.z : p.z + dir * 0.022);
    conduit.name = 'fire_conduit';
    group.add(conduit);
    // Circular red fire alarm bell + unlit strobe beacon box at y = 2.42
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.055, 12), fireRed);
    bell.position.set(alongZ ? p.x + dir * 0.04 : p.x, 2.42, alongZ ? p.z : p.z + dir * 0.04);
    if (alongZ) bell.rotation.z = -dir * Math.PI / 2;
    else bell.rotation.x = dir * Math.PI / 2;
    bell.name = 'fire_bell';
    group.add(bell);
    fbox(-0.045, 0.045, 2.55, 2.66, 0, 0.045, fireRed, 'fire_strobe_box');
    fbox(-0.028, 0.028, 2.575, 2.635, 0.045, 0.065, strobeLens, 'fire_strobe_lens');
  }
  for (const [x, y, z] of X.ashtrays) { // sand-topped urns (solid, like the trash cans)
    const f = floorBelow(x, y + 1, z);
    const base = f?.y ?? y;
    disc(0.15, 0.62, x, base + 0.31, z, mat(0x4a4246), 'ashtray_urn', 10);
    disc(0.13, 0.01, x, base + 0.625, z, mat(0xe8dcc0), 'ashtray_sand', 10);
    addCollider(x - 0.16, base, z - 0.16, x + 0.16, base + 0.63, z + 0.16);
  }
  { // the kiddie ride: a coin-op rocket on a base (solid and vaultable at 1.1 m)
    const K = X.kiddieRide, ride = new THREE.Group();
    ride.position.set(K.x, 0, K.z);
    ride.rotation.y = K.yaw;
    const part = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0) => {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.name = 'kiddie_ride';
      ride.add(m);
    };
    part(new THREE.BoxGeometry(0.62, 0.26, 1.0), 0x3a4a8a, 0, 0.13, 0);
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.8, 10), 0xff6f91, 0, 0.62, 0, Math.PI / 2);
    part(new THREE.ConeGeometry(0.24, 0.36, 10), 0xffd23f, 0, 0.62, -0.58, -Math.PI / 2);
    part(new THREE.BoxGeometry(0.06, 0.34, 0.26), 0x9fe3ff, 0, 0.92, 0.3);
    part(new THREE.BoxGeometry(0.62, 0.06, 0.2), 0x9fe3ff, 0, 0.5, 0.34);
    part(new THREE.BoxGeometry(0.18, 0.16, 0.08), 0xd8dce4, 0.28, 0.4, 0.42);
    group.add(ride);
    addCollider(K.x - 0.5, 0, K.z - 0.5, K.x + 0.5, 1.1, K.z + 0.5).vaultable = true;
    const GB = X.gumball; // and a gumball machine beside it
    disc(0.12, 0.8, GB.x, 0.4, GB.z, mat(0xc8102e), 'gumball_stand', 10);
    disc(0.17, 0.2, GB.x, 0.9, GB.z, mat(0xc8102e), 'gumball_body', 10);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }));
    globe.position.set(GB.x, 1.18, GB.z);
    globe.name = 'gumball_globe';
    group.add(globe);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, r = 0.11 * ((i % 3) / 3 + 0.3);
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), mat([0xffd23f, 0xff6fae, 0x7fe0c4, 0x9fe3ff][i % 4]));
      ball.position.set(GB.x + Math.cos(a) * r, 1.06 + (i % 5) * 0.04, GB.z + Math.sin(a) * r);
      ball.name = 'gumball';
      group.add(ball);
    }
    addCollider(GB.x - 0.2, 0, GB.z - 0.2, GB.x + 0.2, 1.1, GB.z + 0.2);
  }

  // --- Stories -----------------------------------------------------------------------------------------------------------
  const T = C.stories;
  for (const [x, z] of T.trays) { // a red tray, half a burger, fries, a cup (the table top is at 0.75)
    box(x - 0.22, 0.75, z - 0.16, x + 0.22, 0.77, z + 0.16, mat(0xc8102e), { collide: false, name: 'tray' });
    disc(0.07, 0.035, x - 0.1, 0.79, z, mat(0xd9a441), 'tray_burger', 8);
    box(x + 0.02, 0.77, z - 0.1, x + 0.1, 0.86, z - 0.04, mat(0xffd23f), { collide: false, name: 'tray_fries' });
    disc(0.045, 0.14, x + 0.13, 0.84, z + 0.07, mat(0xf2f2f2), 'tray_cup', 8);
  }
  { // a stroller nobody came back for
    const P = T.stroller, s = new THREE.Group();
    s.position.set(P.x, 0, P.z);
    s.rotation.y = P.yaw;
    const part = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
      m.position.set(x, y, z);
      m.name = 'stroller';
      s.add(m);
    };
    part(0.42, 0.26, 0.6, 0x7a9cc6, 0, 0.55, 0);
    part(0.44, 0.04, 0.3, 0x5a7aa6, 0, 0.84, 0.18);
    part(0.04, 0.5, 0.04, 0x55595c, -0.2, 0.3, 0.3); part(0.04, 0.5, 0.04, 0x55595c, 0.2, 0.3, 0.3);
    part(0.04, 0.5, 0.04, 0x55595c, -0.2, 0.3, -0.25); part(0.04, 0.5, 0.04, 0x55595c, 0.2, 0.3, -0.25);
    part(0.46, 0.04, 0.04, 0x55595c, 0, 1.0, 0.42);
    part(0.04, 0.4, 0.04, 0x55595c, -0.2, 0.82, 0.38); part(0.04, 0.4, 0.04, 0x55595c, 0.2, 0.82, 0.38);
    group.add(s);
    addCollider(P.x - 0.4, 0, P.z - 0.45, P.x + 0.4, 0.95, P.z + 0.45).vaultable = true;
  }
  { // a mop bucket mid-job on Level 2
    const M = T.mopBucket, f = floorBelow(M.x, M.y + 1, M.z), y = f?.y ?? M.y;
    box(M.x - 0.22, y, M.z - 0.18, M.x + 0.22, y + 0.4, M.z + 0.18, mat(0xffc93d), { collide: false, name: 'mop_bucket' });
    box(M.x - 0.2, y + 0.4, M.z - 0.16, M.x + 0.2, y + 0.41, M.z + 0.16, mat(0x8a9a9c), { collide: false, name: 'mop_water' });
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.4, 0.035), mat(0xb08a5a));
    stick.position.set(M.x + 0.1, y + 0.9, M.z);
    stick.rotation.z = -0.35;
    stick.name = 'mop_stick';
    group.add(stick);
    addCollider(M.x - 0.24, y, M.z - 0.2, M.x + 0.24, y + 0.45, M.z + 0.2).vaultable = true;
  }
  for (const [x, z, color] of T.balloons) { // stuck to the Atrium skylight, strings hanging
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), mat(color));
    b.position.set(x, roofY - 0.33, z);
    b.scale.y = 1.15;
    b.name = 'stuck_balloon';
    group.add(b);
    box(x - 0.005, roofY - 1.6, z - 0.005, x + 0.005, roofY - 0.62, z + 0.005, mat(0xf2f2f2), { collide: false, name: 'balloon_string' });
  }

  // --- The campaign: pennants and a poster (one texture, one merged mesh), garland on the balcony rails ----------------
  const K = C.campaign;
  const campaignCanvas = document.createElement('canvas');
  campaignCanvas.width = 256; campaignCanvas.height = 512;
  paintCampaign(campaignCanvas.getContext('2d')!, 256, 512, K);
  const campaignTexture = new THREE.CanvasTexture(campaignCanvas);
  campaignTexture.colorSpace = THREE.SRGBColorSpace;
  const flags: THREE.BufferGeometry[] = [];
  const flag = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    if (rotY) g.rotateY(rotY);
    flags.push(g.translate(x, y, z));
  };
  for (const row of K.pennants) {
    for (const x of row.xs) {
      const h = row.height, w = K.pennant.width, cy = row.y - h / 2;
      flag(w, h, x, cy, row.z + 0.006, 0); // both faces (+Z and -Z), back to back
      flag(w, h, x, cy, row.z - 0.006, Math.PI);
      box(x - w / 2 - 0.03, row.y - 0.026, row.z - 0.012, x + w / 2 + 0.03, row.y + 0.004, row.z + 0.012, chrome, { collide: false, name: 'pennant_rod' });
    }
  }
  for (const p of K.posters) {
    const rot = ({ 1: 0, '-1': Math.PI, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 } as Record<string, number>)[p.facing] ?? 0;
    flag(p.width, p.height, p.x, p.y, p.z, rot);
  }
  const campaign = new THREE.Mesh(mergeGeometries(flags, false), printedMaterial(campaignTexture, { glow: 0.35 }));
  campaign.name = 'campaign_pennants';
  group.add(campaign);
  const green = mat(0x2f6b3c), baubles = [mat(0xc8102e), mat(0xffd23f), mat(0x9fe3ff)];
  for (const gl of K.garlands) {
    const swags = Math.max(1, Math.round((gl.x1 - gl.x0) / gl.swag)), step = (gl.x1 - gl.x0) / swags;
    for (let i = 0; i < swags; i++) {
      const a = gl.x0 + i * step, b = a + step;
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a, gl.y, gl.z), new THREE.Vector3((a + b) / 2, gl.y - gl.sag * 2, gl.z), new THREE.Vector3(b, gl.y, gl.z));
      const swag = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.055, 5), green);
      swag.name = 'garland';
      group.add(swag);
      const bauble = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), baubles[i % 3]);
      bauble.position.set((a + b) / 2, gl.y - gl.sag - 0.09, gl.z);
      bauble.name = 'garland_bauble';
      group.add(bauble);
    }
  }

  // --- Wayfinding: a directory totem with plinth, brass pilasters, recessed display bezels, and a lit cap (2.2 m tall) ---
  const totemPlum = mat(0x2b2233);
  const totemStone = mat(0x403846);
  const totemBrass = mat(0xcfa85c, { metalness: 0.5, roughness: 0.35 });
  const totemGlow = mat(0xffe2a8, { emissive: 0xffcc70, emissiveIntensity: 0.85, roughness: 0.25 });
  for (const t of C.totems) {
    Object.assign(addCollider(t.x - 0.36, 0, t.z - 0.12, t.x + 0.36, 2.2, t.z + 0.12), { name: 'directory_totem' });
    // Stepped stone & brass base plinth
    box(t.x - 0.42, 0, t.z - 0.18, t.x + 0.42, 0.11, t.z + 0.18, totemStone, { collide: false, name: 'directory_totem_plinth' });
    box(t.x - 0.38, 0.11, t.z - 0.15, t.x + 0.38, 0.18, t.z + 0.15, totemBrass, { collide: false, name: 'directory_totem_plinth' });
    // Main column body + brass side pilasters
    box(t.x - 0.35, 0.18, t.z - 0.11, t.x + 0.35, 2.10, t.z + 0.11, totemPlum, { collide: false, name: 'directory_totem' });
    for (const side of [-1, 1]) {
      box(t.x + side * 0.35 - 0.035, 0.18, t.z - 0.135, t.x + side * 0.35 + 0.035, 2.12, t.z + 0.135, totemBrass, { collide: false, name: 'directory_totem_pilaster' });
    }
    // Stepped lit crown cap
    box(t.x - 0.41, 2.10, t.z - 0.16, t.x + 0.41, 2.14, t.z + 0.16, totemBrass, { collide: false, name: 'directory_totem_cap' });
    box(t.x - 0.37, 2.14, t.z - 0.13, t.x + 0.37, 2.19, t.z + 0.13, totemGlow, { collide: false, name: 'directory_totem_light' });
    box(t.x - 0.42, 2.19, t.z - 0.17, t.x + 0.42, 2.24, t.z + 0.17, totemStone, { collide: false, name: 'directory_totem_cap' });
    for (const n of [1, -1] as const) {
      looks.poster('mallMap', { caption: 'YOU ARE HERE. THE EXITS ARE DECORATIVE.' }, t.x, 1.42, t.z + n * 0.125, 0.58, 0.88, n, { frameColor: 0xcfa85c, border: 0.022 });
      kit.sign('DIRECTORY', { x: t.x, y: 2.00, z: t.z + n * 0.12, width: 0.60, height: 0.18, facing: n, ...wayfinding });
    }
  }

  soft.finish();
  streaks.finish();
  return { level2Trim };
}
