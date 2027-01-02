// =============================================================================
// THE HALLWAY LOOK (visual overhaul, the approved REFERENCE ROOM, "Grand Opening, Forever"): neon signs, slogans and trim,
// painted light pools, pastel wall bands (lavender wainscot, chrome rail, peach band), the corporate-cheer posters and
// notices, and clutter, on top of the hallway mall.js builds. Built with the shared look kit (lookKit.js); colours, copy
// and amounts live in config/look.js. The base surfaces (wall / floor / ceiling colours, lamps, panels) are set by mall.js.
//
// buildHallwayLook({ looks, kit, layout, keepClear })   keepClear = rects clutter stays out of
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { look } from '../../config/look.ts';
import { atlasQuad } from '../../world/canvasAtlas.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import { drawType } from '../../world/typeKit.ts';
import { drawParkerCrest, packExactAtlas } from './startRoomDetails.ts';
import type { createLookKit } from './lookKit.ts';

type HallwayMapKit = ReturnType<typeof createMapKit>;
type HallwayLooks = ReturnType<typeof createLookKit>;
interface Rect2D { minX: number; maxX: number; minZ: number; maxZ: number; }

interface HallwayLayout {
  wallThickness: number;
  hallway: Rect2D & { height: number };
  foodCourtDoorway: { minX: number; maxX: number; height: number };
  megaMartDoorway: { minZ: number; maxZ: number; height: number };
  serviceCorridor: { doorway: { minZ: number; maxZ: number } };
  atrium: { gate: { from: number; to: number } };
  serviceDesk: { center: number };
  elevator: { centerX: number };
  departmentStore: { gate: { from: number; to: number } };
  startRoom: Rect2D;
  doorway: { minX: number; maxX: number; height: number };
}

export function buildHallwayLook({ looks, kit, layout, keepClear = [] }: { looks: HallwayLooks; kit: HallwayMapKit; layout: HallwayLayout; keepClear?: Rect2D[] }): void {
  const L = look.hallway;
  const H = layout.hallway;
  const FD = layout.foodCourtDoorway;
  const MD = layout.megaMartDoorway;
  const SCD = layout.serviceCorridor.doorway;
  const gate = layout.atrium.gate;
  const desk = layout.serviceDesk;
  const elevatorX = layout.elevator.centerX;

  // --- Pastel wall bands round every opening ---------------------------------------------------------------------------
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.stripe.color };
  const heights = { wainscot: L.wainscotHeight, band: [L.stripe.y0, L.stripe.y1] };
  // North wall: the start room's storefront, the Customer Service booth, the elevator, the atrium gate.
  looks.bands({
    along: 'x', from: H.minX, to: H.maxX, wallAt: H.maxZ, facing: -1, colors, heights, name: 'hallway_wainscot',
    gaps: [[layout.departmentStore.gate.from, layout.departmentStore.gate.to], [-14.38, -11.48], [layout.startRoom.minX, layout.startRoom.maxX],
      [desk.center - 1.9, desk.center + 1.9], [elevatorX - 1.45, elevatorX + 1.45], [gate.from, gate.to]],
  });
  // South wall: the Restrooms alcove (-19.8..-17.7), the two recessed vitrines, the Food Court gate, and the Nail Gun wall buy (x 11).
  looks.bands({ along: 'x', from: H.minX, to: H.maxX, wallAt: H.minZ, facing: 1, colors, heights,
    gaps: [[-19.85, -17.65], [-13.45, -10.8], [FD.minX, FD.maxX], [10, 15.4]], name: 'hallway_wainscot' });
  looks.bands({ along: 'z', from: H.minZ, to: H.maxZ, wallAt: H.minX, facing: 1, colors, heights, gaps: [[SCD.minZ, SCD.maxZ]], name: 'hallway_wainscot' });
  looks.bands({ along: 'z', from: H.minZ, to: H.maxZ, wallAt: H.maxX, facing: -1, colors, heights, gaps: [[MD.minZ, MD.maxZ]], name: 'hallway_wainscot' });
  // The east end wall is the Mega Mart's (white on both faces): a 1 cm panel in the hallway's colour over its hallway side,
  // round the Mega Mart gate (behind the wainscot, which stands 2 cm proud).
  const paint = kit.mat(L.wall);
  const eastPanel = (z0: number, z1: number, y0: number, y1: number) => kit.box(H.maxX - 0.01, y0, z0, H.maxX, y1, z1, paint, { collide: false, name: 'hallway_east_paint' });
  eastPanel(H.minZ, MD.minZ, 0, H.height);
  eastPanel(MD.maxZ, H.maxZ, 0, H.height);
  eastPanel(MD.minZ, MD.maxZ, MD.height, H.height);

  // Frame both public thresholds outside the moving shutter tracks. The food
  // court gets glazed tile, the gallery gets fluted brass and a deeper capital.
  const tile = kit.mat(L.wainscot), peach = kit.mat(L.stripe.color);
  const brass = kit.mat(0xc9a04a, { metalness: .65, roughness: .3 });
  const rail = kit.mat(L.rail);
  for (const [left, right, wall, dir, gallery] of [
    [FD.minX, FD.maxX, H.minZ, 1, false], [gate.from, gate.to, H.maxZ, -1, true],
  ] as const) {
    const trim = (x: number, half: number, y0: number, y1: number, d0: number, d1: number, material: THREE.Material, name: string) => {
      const z = wall + dir * (d0 + d1) / 2, dz = (d1 - d0) / 2;
      kit.box(x - half, y0, z - dz, x + half, y1, z + dz, material, { collide: false, name });
    };
    for (const x of [left - .24, right + .24]) {
      trim(x, .12, .17, 3, .012, .14, tile, 'gate_pier');
      trim(x, .145, .012, .17, .012, .185, rail, 'gate_skirting');
      trim(x, .15, 3, 3.17, .012, .23, gallery ? brass : peach, 'gate_capital');
      if (gallery) {
        for (const dx of [-.065, .065]) trim(x + dx, .022, .24, 2.95, .14, .17, brass, 'gate_flute');
      } else {
        for (let i = 0; i < 12; i++)
          trim(x, .108, .19 + i * .233, .41 + i * .233, .14, .16, i % 3 ? paint : peach, 'gate_tile');
      }
    }
    trim((left + right) / 2, (right - left) / 2 + .4, 3.3, 3.38, .01, .32, gallery ? brass : peach, 'gate_cornice');
  }

  // --- Neon: signs, the SUNSET GALLERIA centrepiece, slogans, trim tubes along the long walls ---------------------------
  const neon = looks.neon('hallway');
  const S = L.signs;
  const sat = L.satire;
  const north = H.maxZ - 0.04;
  const south = H.minZ + 0.04;
  const backing = L.backing; // dark sign panels: neon needs them to pop on the bright pastel walls
  // (y 3.9, not higher: seen from the back of the start room, the start door's 3 m lintel hid a sign at 4.3)
  neon.sign({ text: 'FOOD COURT', style: 'italic', x: (FD.minX + FD.maxX) / 2, y: 3.9, z: south, facing: 1, height: 0.55, color: S.foodCourt, border: S.foodCourt, flickerLetters: [7] });
  // A big-box fascia with printed price cards, separate from the landlord's neon.
  const martZ = (MD.minZ + MD.maxZ) / 2;
  kit.box(H.maxX - .24, 3.72, MD.minZ - .68, H.maxX - .023, 4.93, MD.maxZ + .68,
    kit.mat(look.megaMart.wainscot), { collide: false, name: 'mart_fascia' });
  kit.sign('MEGA MART', { x: H.maxX - .265, y: 4.325, z: martZ, width: 7.1, height: 1.06,
    facing: 'x-', style: 'martBrand', subtext: 'DISCOUNT SUPERMARKET' }).name = 'mart_fascia_wordmark';
  const martCaseMat = kit.mat(look.megaMart.wainscot);
  const martMetalMat = kit.mat(0x9aa6b2, { metalness: 0.55, roughness: 0.35 });
  const martGlassMat = kit.mat(0xc8e4ec, { transparent: true, opacity: 0.16, roughness: 0.12, depthWrite: false });
  for (const [z, text, subtext] of [[MD.minZ - .53, '99¢', 'WEEKLY DEAL'], [MD.maxZ + .53, '2 FOR 1', 'CLUB PRICE']] as const) {
    // Recessed wall display case framing each Mega Mart promo card flush to the east wall
    const wHalf = .41, h0 = 1.69, h1 = 2.81;
    kit.box(H.maxX - .035, h0, z - wHalf, H.maxX - .01, h1, z + wHalf, martCaseMat, { collide: false, name: 'mart_offer_case' });
    kit.box(H.maxX - .10, h1 - .04, z - wHalf - .02, H.maxX - .01, h1 + .04, z + wHalf + .02, martMetalMat, { collide: false, name: 'mart_offer_case' });
    kit.box(H.maxX - .09, h0 - .04, z - wHalf - .02, H.maxX - .01, h0 + .03, z + wHalf + .02, martCaseMat, { collide: false, name: 'mart_offer_case' });
    kit.box(H.maxX - .09, h0 + .03, z - wHalf - .02, H.maxX - .01, h1 - .04, z - wHalf + .04, martCaseMat, { collide: false, name: 'mart_offer_case' });
    kit.box(H.maxX - .09, h0 + .03, z + wHalf - .04, H.maxX - .01, h1 - .04, z + wHalf + .02, martCaseMat, { collide: false, name: 'mart_offer_case' });
    kit.sign(text, { x: H.maxX - .045, y: 2.25, z, width: .72, height: 1.02, facing: 'x-',
      style: 'martBrand', background: '#f58a39', color: '#182b49', accentColor: '#fff0d2', subtext }).name = 'mart_window_offer';
    kit.box(H.maxX - .085, h0 + .03, z - wHalf + .04, H.maxX - .075, h1 - .04, z + wHalf - .04, martGlassMat, { collide: false, name: 'mart_offer_glass' });
  }
  neon.sign({ text: 'GRAND ATRIUM', style: 'wide', x: (gate.from + gate.to) / 2, y: 4.3, z: north, facing: -1, height: 0.42, color: S.atrium, border: S.atrium });
  neon.sign({
    text: 'STAFF ONLY', x: H.minX + 0.04, y: 3.6, z: (SCD.minZ + SCD.maxZ) / 2, facing: 'x+', height: 0.22, color: S.staffOnly,
    flickerLetters: [0, 1, 2, 3, 4, 6, 7, 8, 9], flickerStyle: 'dying',
  });
  // Start Room hallway exterior (Parker's Office Supply, x: -5..5, z = 6): deep burgundy & brass storefront with
  // permanent corporate fascia above the stuttering liquidation neon, and picked-over office supply display windows.
  {
    const sfWall = H.maxZ, R = layout.startRoom, D = layout.doorway;
    const sfDark = kit.mat(0x471c26), sfTrim = kit.mat(0xcfa655, { metalness: 0.45, roughness: 0.36 });
    const sfWalnut = kit.mat(0x694526), sfWood = kit.mat(0x9b7042);
    const sfCream = kit.mat(0xece2ca), sfBlue = kit.mat(0x1f4f94), sfGreen = kit.mat(0x1f5138);
    const sfGlow = kit.mat(0xffe0a3, { emissive: 0xffc870, emissiveIntensity: 0.65 });
    const sfBox = (name: string, x0: number, y0: number, d0: number, x1: number, y1: number, d1: number, m: THREE.Material) =>
      kit.box(x0, y0, sfWall - d1, x1, y1, sfWall - d0, m, { collide: false, name });

    // Single exact-aspect compact atlas (1024x340) for Parker's storefront fascia, window backdrops, and liquidation posters (1 draw call).
    const sfCells = [
      {
        name: 'fasciaBrand',
        w: 1024,
        h: 72,
        draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
          ctx.fillStyle = '#421620';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#d4aa55';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(6, 4, w - 12, h - 8);
          drawParkerCrest(ctx, h * 0.72, h * 0.5, h * 0.34);
          drawParkerCrest(ctx, w - h * 0.72, h * 0.5, h * 0.34);
          drawType(ctx, "PARKER'S OFFICE SUPPLY", w * 0.5, h * 0.40, {
            role: 'slab', size: 36, maxWidth: w * 0.78, fill: ['#fff6dc', '#e5c16c'],
            shadow: { color: 'rgba(18,5,8,0.7)', dx: 0.03, dy: 0.05 },
          });
          drawType(ctx, 'STATIONERY  ·  FILING  ·  BUSINESS MACHINES  ·  EST. 1974', w * 0.5, h * 0.80, {
            role: 'hoffmanSub', size: 15, maxWidth: w * 0.76, fill: '#e8d7b2',
          });
        },
      },
      {
        name: 'windowBack',
        w: 256,
        h: 244,
        draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
          ctx.fillStyle = '#dfd3b9';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#5a212d';
          ctx.fillRect(0, h * 0.76, w, h * 0.24);
          ctx.fillStyle = '#c89632';
          ctx.fillRect(0, h * 0.74, w, h * 0.025);
          ctx.fillStyle = 'rgba(72,48,28,0.12)';
          for (let x = w * 0.25; x < w; x += w * 0.25) ctx.fillRect(x, 0, 2, h * 0.74);
          ctx.fillStyle = '#4e1c27';
          ctx.fillRect(w * 0.10, h * 0.09, w * 0.80, h * 0.22);
          ctx.strokeStyle = '#d4aa55';
          ctx.lineWidth = 2;
          ctx.strokeRect(w * 0.12, h * 0.11, w * 0.76, h * 0.18);
          drawType(ctx, "PARKER'S", w * 0.5, h * 0.175, { role: 'slab', size: 22, maxWidth: w * 0.70, fill: '#f3e7cf' });
          drawType(ctx, 'OFFICE & STATIONERY', w * 0.5, h * 0.255, { role: 'wayfinding', size: 13, maxWidth: w * 0.70, fill: '#e0b85c' });
          ctx.fillStyle = '#e9dfc9';
          ctx.fillRect(w * 0.18, h * 0.38, w * 0.64, h * 0.28);
          ctx.strokeStyle = 'rgba(110,94,70,0.22)';
          ctx.lineWidth = 2;
          ctx.strokeRect(w * 0.18, h * 0.38, w * 0.64, h * 0.28);
        },
      },
      {
        name: 'liqPosterWest',
        w: 192,
        h: 244,
        draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
          ctx.fillStyle = '#ffe500';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#141418';
          ctx.lineWidth = 6;
          ctx.strokeRect(4, 4, w - 8, h - 8);
          ctx.fillStyle = '#d11c24';
          ctx.fillRect(10, 10, w - 20, h * 0.24);
          drawType(ctx, 'STORE CLOSING', w * 0.5, h * 0.135, { role: 'clearance', size: 28, maxWidth: w * 0.84, fill: '#ffffff' });
          drawType(ctx, 'UP TO', w * 0.5, h * 0.36, { role: 'wayfinding', size: 26, maxWidth: w * 0.82, fill: '#141418' });
          drawType(ctx, '70% OFF', w * 0.5, h * 0.56, { role: 'clearance', size: 58, maxWidth: w * 0.86, fill: '#d11c24' });
          ctx.fillStyle = '#141418';
          ctx.fillRect(10, h * 0.72, w - 20, h * 0.14);
          drawType(ctx, 'EVERYTHING MUST GO!', w * 0.5, h * 0.79, { role: 'wayfinding', size: 20, maxWidth: w * 0.84, fill: '#ffe500' });
          drawType(ctx, 'APEX LIQUIDATION CO.', w * 0.5, h * 0.92, { role: 'official', size: 13, maxWidth: w * 0.84, fill: '#141418' });
        },
      },
      {
        name: 'liqPosterEast',
        w: 192,
        h: 244,
        draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
          ctx.fillStyle = '#d11c24';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#ffe500';
          ctx.lineWidth = 6;
          ctx.strokeRect(4, 4, w - 8, h - 8);
          ctx.fillStyle = '#ffe500';
          ctx.fillRect(10, 10, w - 20, h * 0.20);
          drawType(ctx, 'FINAL DAYS!', w * 0.5, h * 0.115, { role: 'clearance', size: 27, maxWidth: w * 0.84, fill: '#141418' });
          drawType(ctx, 'ALL STOCK', w * 0.5, h * 0.40, { role: 'clearance', size: 40, maxWidth: w * 0.86, fill: '#ffffff' });
          drawType(ctx, '& FIXTURES', w * 0.5, h * 0.58, { role: 'clearance', size: 38, maxWidth: w * 0.86, fill: '#ffe500' });
          drawType(ctx, 'FOR SALE', w * 0.5, h * 0.75, { role: 'clearance', size: 38, maxWidth: w * 0.86, fill: '#ffffff' });
          drawType(ctx, 'NO REFUNDS · ALL SALES FINAL', w * 0.5, h * 0.91, { role: 'wayfinding', size: 14, maxWidth: w * 0.86, fill: '#ffe500' });
        },
      },
    ];
    const sfAtlas = packExactAtlas(sfCells, { width: 1024, padding: 4 });
    const sfGeos: THREE.BufferGeometry[] = [];
    const sfDecal = (idx: number, x: number, y: number, d: number, w: number, h: number, rotZ = 0) => {
      const g = atlasQuad(w, h, sfAtlas.uv(idx));
      const pose = new THREE.Object3D();
      pose.position.set(x, y, sfWall - d);
      pose.rotation.set(0, Math.PI, rotZ);
      pose.updateMatrix();
      g.applyMatrix4(pose.matrix);
      sfGeos.push(g);
    };

    // Taller 3D fascia header box (housing Parker's permanent brand above the stuttering liquidation neon)
    sfBox('start_fascia', R.minX - 0.05, 3.45, 0.01, R.maxX + 0.05, 4.78, 0.23, sfDark);
    sfBox('start_cornice', R.minX - 0.08, 4.76, 0.01, R.maxX + 0.08, 4.85, 0.28, sfTrim);
    sfBox('start_fascia_rule', R.minX - 0.05, 4.04, 0.22, R.maxX + 0.05, 4.075, 0.25, sfTrim);
    sfBox('start_fascia_lip', R.minX - 0.05, 3.40, 0.01, R.maxX + 0.05, 3.46, 0.25, sfTrim);
    sfDecal(0, 0, 4.42, 0.242, 8.20, 0.576);

    // Outer pilasters & doorway jamb trim framing the x: -2..2 shutter opening
    for (const [x0, x1] of [[R.minX - 0.05, R.minX + 0.24], [D.minX - 0.24, D.minX], [D.maxX, D.maxX + 0.24], [R.maxX - 0.24, R.maxX + 0.05]]) {
      sfBox('start_pilaster', x0, 0, 0.01, x1, 3.40, 0.21, sfDark);
      sfBox('start_pilaster_inlay', x0 + 0.08, 0.14, 0.21, x1 - 0.08, 3.34, 0.23, sfTrim);
    }
    sfBox('start_lintel', D.minX, D.height, 0.01, D.maxX, 3.40, 0.18, sfDark);

    // Flanking picked-over office supply display windows (west: -4.65..-2.35, east: 2.35..4.65; <= 0.21 m deep)
    for (const [wx0, wx1, side] of [[-4.65, -2.35, -1], [2.35, 4.65, 1]]) {
      sfBox('start_win_kick', wx0 - 0.06, 0, 0.01, wx1 + 0.06, 0.66, 0.16, sfDark);
      sfBox('start_win_back', wx0, 0.66, 0.01, wx1, 2.94, 0.045, sfWalnut);
      sfDecal(1, (wx0 + wx1) / 2, 1.80, 0.056, wx1 - wx0 - 0.04, 2.16);
      sfBox('start_win_sill', wx0 - 0.06, 0.64, 0.01, wx1 + 0.06, 0.74, 0.23, sfTrim);
      sfBox('start_win_head', wx0 - 0.06, 2.90, 0.01, wx1 + 0.06, 2.98, 0.23, sfTrim);
      sfBox('start_win_jamb', wx0 - 0.06, 0.74, 0.01, wx0, 2.90, 0.22, sfTrim);
      sfBox('start_win_jamb', wx1, 0.74, 0.01, wx1 + 0.06, 2.90, 0.22, sfTrim);
      sfBox('start_win_light', wx0 + 0.10, 2.84, 0.06, wx1 - 0.10, 2.90, 0.18, sfGlow);
      // Walnut stepped display pedestals + forgotten office supply boxes (KLEER-COPY blue, ROYALTON green, kraft)
      const wm = (wx0 + wx1) / 2;
      sfBox('start_win_riser', wm - 0.88, 0.74, 0.06, wm - 0.12, 1.12, 0.17, sfWalnut);
      sfBox('start_win_riser', wm + 0.10, 0.74, 0.06, wm + 0.86, 0.96, 0.17, sfWood);
      sfBox('start_win_box', wm - 0.74, 1.12, 0.07, wm - 0.30, 1.30, 0.165, sfCream);
      sfBox('start_win_box', wm - 0.72, 1.30, 0.07, wm - 0.32, 1.44, 0.165, side < 0 ? sfBlue : sfGreen);
      sfBox('start_win_box', wm + 0.22, 0.96, 0.07, wm + 0.68, 1.24, 0.165, side < 0 ? sfWood : sfCream);
      // Crooked cheap liquidation poster taped inside the display glass
      sfDecal(side < 0 ? 2 : 3, wm + (side < 0 ? 0.34 : -0.34), 1.92, 0.182, 0.86, 1.10, side < 0 ? -0.05 : 0.045);
      sfBox('start_win_glass', wx0, 0.74, 0.195, wx1, 2.90, 0.205, martGlassMat);
    }

    const sfAtlasMesh = new THREE.Mesh(mergeGeometries(sfGeos, false), printedMaterial(sfAtlas.texture));
    sfAtlasMesh.name = 'hallway_parker_storefront_atlas';
    kit.group.add(sfAtlasMesh);
    for (const g of sfGeos) g.dispose();
  }
  // The liquidation neon bolted onto the lower fascia below Parker's permanent brass nameplate: "GO NG OUT OF BUS NESS".
  neon.sign({ text: 'GOING OUT OF BUSINESS', style: 'italic', x: 0, y: 3.74, z: H.maxZ - 0.255, facing: -1, height: 0.29, color: S.storefront, deadLetters: [2, 16], flickerLetters: [13] });
  // The centrepiece over the west half of the north wall: a big neon sun over the backed logo.
  // (No side shapes: palms read as stick figures and stars as squiggles from most angles.)
  const logoX = -11;
  neon.shape('sun', { x: logoX, y: 5.0, z: north, facing: -1, size: 1.9, color: S.sun });
  neon.sign({ text: 'SUNSET GALLERIA', style: 'script', x: logoX, y: 3.8, z: north, facing: -1, height: 0.42, color: S.logo, backing, border: S.star, flickerLetters: [3] });
  // The corporate cheer in neon: the opening hours over the west half of the south wall, a reminder over the east half.
  const openX = -11.5;
  const smileX = 16.4;
  neon.sign({ text: sat.open, style: 'block', x: openX, y: 4.35, z: south, facing: 1, height: 0.4, color: S.open, backing, border: L.trim.north, flickerLetters: [16] });
  neon.sign({ text: sat.smile, style: 'script', x: smileX, y: 4.35, z: south, facing: 1, height: 0.26, color: S.smile, backing });
  // Trim: one tube a little under the ceiling line on each long wall, in pieces (one dead, two stuttering).
  const trimY = L.trimY;
  const trim = (x0: number, x1: number, z: number, color: THREE.ColorRepresentation, opts: Record<string, unknown> = {}) => neon.tube([[x0, trimY, z], [x1, trimY, z]], { color, ...opts });
  // (No tube at the west end of the north wall any more: HOFFMAN'S gate and its sign are there.)
  trim(-6.8, layout.startRoom.minX - 0.3, north, L.trim.north, { dead: true });
  trim(layout.startRoom.maxX + 0.3, desk.center - 2.1, north, L.trim.north);
  trim(gate.to + 0.3, H.maxX - 0.4, north, L.trim.north, { flicker: true });
  trim(H.minX + 0.4, FD.minX - 0.4, south, L.trim.south);
  trim(FD.maxX + 0.4, 9.6, south, L.trim.south, { flicker: true });
  trim(12.4, H.maxX - 0.4, south, L.trim.south);

  // --- Painted light: soft glows behind the signs and on the floor in front (sign glows 6 mm in front of the trim wash) -
  const P = L.pools;
  const wallIn = 0.015;
  looks.staticPools('hallway', pool => {
    pool(0, 3.9, H.minZ + wallIn + 0.006, 7.5, 2.6, 1, S.foodCourt, P.wallOpacity);
    pool(0, 0.012, H.minZ + 2.2, 7, 4, 'floor', S.foodCourt, P.floorOpacity);
    pool(H.maxX - 2.2, 0.012, martZ, 4, 6.5, 'floor', '#e9f2ff', P.floorOpacity);
    pool((gate.from + gate.to) / 2, 4.3, H.maxZ - wallIn - 0.006, 6, 2.2, -1, S.atrium, P.wallOpacity);
    pool(H.minX + wallIn, 3.6, (SCD.minZ + SCD.maxZ) / 2, 3, 1.2, 'x+', S.staffOnly, P.wallOpacity);
    pool(openX, 4.35, H.minZ + wallIn + 0.006, 9.5, 1.8, 1, S.open, P.wallOpacity);
    pool(smileX, 4.35, H.minZ + wallIn + 0.006, 7.5, 1.2, 1, S.smile, P.wallOpacity);
    pool(0, 3.95, H.maxZ - wallIn - 0.006, 9, 1.6, -1, S.storefront, P.wallOpacity);
    pool(logoX, 4.4, H.maxZ - wallIn - 0.006, 11, 3.4, -1, S.sun, P.wallOpacity);
    pool(logoX, 0.012, H.maxZ - 2.4, 11, 4.4, 'floor', S.star, P.floorOpacity * 0.8);
    pool(0, trimY - 0.45, H.maxZ - wallIn, (H.maxX - H.minX) - 1, 0.9, -1, L.trim.north, P.trimOpacity, { wash: true });
    pool(0, trimY - 0.45, H.minZ + wallIn, (H.maxX - H.minX) - 1, 0.9, 1, L.trim.south, P.trimOpacity, { wash: true });
  });

  // --- The corporate cheer on paper: posters, banners and notices, 3 cm proud of the wall --------------------------------
  const onNorth = H.maxZ - 0.03;
  const onSouth = H.minZ + 0.03;
  looks.poster('sunny', { text: sat.sunny[0], sub: sat.sunny[1] }, -10.95, 2.25, onNorth, 1.0, 1.5, -1);
  looks.poster('employee', {}, -9.30, 2.25, onNorth, 2.0, 1.33, -1);
  looks.poster('notice', { title: sat.lostChildren[0], body: sat.lostChildren[1], header: '#ff9ec7', typeface: 'utility' }, 4.18, 1.15, H.maxZ - 0.215, 0.72, 0.54, -1, { frame: 'taped' });
  looks.poster('mallMap', { typeface: 'utility', caption: 'You are here. You will stay here.' }, -9, 2.15, onSouth, 1.8, 1.2, 1);
  looks.poster('banner', { text: sat.familyBanner[0], sub: sat.familyBanner[1], colors: ['#a8e6dd', '#c9b6e4'] }, -15.6, 2.6, onSouth, 4.0, 1.0, 1);
  looks.poster('banner', { text: sat.customerBanner[0], sub: sat.customerBanner[1], colors: ['#ff9ec7', '#ffd1a1'] }, smileX, 2.6, onSouth, 4.0, 1.0, 1);
  looks.poster('notice', { title: sat.rewards[0], body: sat.rewards[1], header: '#2bb5a6', typeface: 'utility' }, 7.5, 2.0, onSouth, 1.2, 0.9, 1);
  looks.poster('notice', { title: sat.wetFloor[0], body: sat.wetFloor[1], typeface: 'utility' }, -6.6, 2.0, onSouth, 1.1, 0.82, 1);

  // --- Clutter along the walls (never in doorways, spawns, buy spots or the centre lane) ----------------------------------
  looks.clutter({
    name: 'hallway', area: { minX: H.minX + 0.3, maxX: H.maxX - 0.3, minZ: H.minZ + 0.3, maxZ: H.maxZ - 0.3, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter, keepClear,
  });
}
