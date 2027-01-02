// =============================================================================
// THE OTHER AREAS' LOOKS (visual overhaul, "Grand Opening, Forever", after the approved hallway): each area dressed with
// the shared look kit (lookKit.js) from its entry in config/look.js: pastel wall bands, paint panels over walls it borrows
// from a neighbour, neon signs / slogans / trim, painted light, the corporate-cheer posters, clutter. Decoration only.
// Front of house is bright and cheerful; back of house (the Service Corridor, stockrooms) is where it gets dark.
// =============================================================================

import type * as THREE from 'three';
import { look } from '../../config/look.ts';
import { promenade } from '../../config/promenade.ts';
import { concourse } from '../../config/concourse.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import type { createLookKit } from './lookKit.ts';

type ZoneMapKit = ReturnType<typeof createMapKit>;
type ZoneLooks = ReturnType<typeof createLookKit>;
interface Rect2D { minX: number; maxX: number; minZ: number; maxZ: number; }
interface PaintHole { from: number; to: number; top?: number; }

// Minimal structural shape of the mall LAYOUT object (mall.js is migrated in Wave 4C).
interface MallLayout {
  wallThickness: number;
  hallway: Rect2D & { height: number };
  foodCourt: Rect2D & { height: number };
  foodCourtDoorway: { minX: number; maxX: number; height: number };
  foodCourtMegaMartDoorway: { minZ: number; maxZ: number; height: number };
  serviceCorridorFoodCourtDoorway: { minZ: number; maxZ: number; height: number };
  stores: { side: string; from: number; to: number }[];
  restockMachine: { x: number };
  megaMart: Rect2D & { height: number };
  megaMartDoorway: { minZ: number; maxZ: number; height: number };
  parkingLot: { gate: { from: number; to: number } };
  serviceCorridor: { width: number; length: number; height: number; doorway: { minZ: number; maxZ: number } };
  startRoom: Rect2D & { height: number };
  doorway: { minX: number; maxX: number; height: number };
  level2: {
    rect: Rect2D;
    voids: Rect2D[];
    shoeStore: { entrances: { from: number; to: number }[] };
    expansionConnections: { wall: string; from: number; to: number }[];
  };
  atrium: {
    rect: Rect2D;
    ringDepth: number;
    link: { from: number; to: number };
    gate: { from: number; to: number };
    martLink: { from: number; to: number };
    escalator: { bottomX: number; minZ: number; maxZ: number };
  };
  departmentStore: {
    rect: Rect2D;
    height: number;
    colors: { wall: number };
    gate: { from: number; to: number; height: number };
    startRoomLink: { from: number; to: number; height: number };
    fittingRooms: { x0: number; x1: number; depth: number };
    shoeWall: { depth: number; z0: number; z1: number };
    stockroomDoorX: number;
    westVentZ: number;
    scannerZ: number;
    counters: { x0: number; x1: number; z: number }[];
    layaway: { x0: number; x1: number; z: number };
  };
}

interface PaintPanelOptions {
  along: 'x' | 'z';
  from: number;
  to: number;
  wallAt: number;
  facing: number;
  height: number;
  holes?: PaintHole[];
  color?: number;
  material?: THREE.Material | null;
  name?: string;
}

// A 1 cm paint panel over the face of a wall the area shares with a neighbour (whose paint is on both faces), with holes for
// its openings. along 'x': a wall at z = wallAt; 'z': a wall at x = wallAt. holes: [{ from, to, top }] (top = the opening's height).
function paintPanel(kit: ZoneMapKit, { along, from, to, wallAt, facing, height, holes = [], color, material: customMat = null, name }: PaintPanelOptions): void {
  const material = customMat ?? kit.mat(color!);
  const d0 = wallAt;
  const d1 = wallAt + facing * 0.01;
  const piece = (u0: number, u1: number, y0: number, y1: number) => {
    if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
    if (along === 'x') kit.box(u0, y0, Math.min(d0, d1), u1, y1, Math.max(d0, d1), material, { collide: false, name });
    else kit.box(Math.min(d0, d1), y0, u0, Math.max(d0, d1), y1, u1, material, { collide: false, name });
  };
  let cursor = from;
  for (const h of [...holes].sort((a, b) => a.from - b.from)) {
    piece(cursor, h.from, 0, height);
    piece(h.from, h.to, h.top ?? height, height); // (over the opening, up to the ceiling)
    cursor = h.to;
  }
  piece(cursor, to, 0, height);
}

/** The Food Court: peach / teal / coral, FRESH MEAT DAILY over the stalls, the health inspection and the BRAINS COMBO. */
export function buildFoodCourtLook({ looks, kit, layout, keepClear = [] }: { looks: ZoneLooks; kit: ZoneMapKit; layout: MallLayout; keepClear?: Rect2D[] }): void {
  const L = look.foodCourt;
  const F = layout.foodCourt;
  const FD = layout.foodCourtDoorway;
  const FM = layout.foodCourtMegaMartDoorway;
  const SF = layout.serviceCorridorFoodCourtDoorway;
  const pods = layout.stores.filter((s) => s.side === 'north').map((s): [number, number] => [s.from - 0.2, s.to + 0.2]);
  const restock: [number, number] = [layout.restockMachine.x - 1.35, layout.restockMachine.x + 1.35];
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.band };

  // Borrowed walls: the north one is the hallway's (mint), the east one the Mega Mart's (white). Paint the Food Court's faces.
  paintPanel(kit, {
    along: 'x', from: F.minX, to: F.maxX, wallAt: F.maxZ, facing: -1, height: F.height, color: L.wall, name: 'foodcourt_paint',
    holes: [{ from: FD.minX, to: FD.maxX, top: FD.height }, ...pods.map(([a, b]) => ({ from: a, to: b, top: F.height }))],
  });
  paintPanel(kit, {
    along: 'z', from: F.minZ, to: F.maxZ, wallAt: F.maxX, facing: -1, height: F.height, color: L.wall, name: 'foodcourt_paint',
    holes: [{ from: FM.minZ, to: FM.maxZ, top: FM.height }],
  });

  // Wall bands: north (round the door, the RESTOCK-O-MATIC and the pods), west (the corridor shortcut), east (the Mart
  // shortcut) and the two short ends of the south wall (the rest is stores and stalls).
  looks.bands({ along: 'x', from: F.minX, to: F.maxX, wallAt: F.maxZ - 0.01, facing: -1, colors, gaps: [[FD.minX, FD.maxX], restock, ...pods], name: 'foodcourt_wainscot' });
  looks.bands({ along: 'z', from: F.minZ, to: F.maxZ, wallAt: F.minX, facing: 1, colors, gaps: [[SF.minZ, SF.maxZ]], name: 'foodcourt_wainscot' });
  looks.bands({ along: 'z', from: F.minZ, to: F.maxZ, wallAt: F.maxX - 0.01, facing: -1, colors, gaps: [[FM.minZ, FM.maxZ]], name: 'foodcourt_wainscot' });
  looks.bands({ along: 'x', from: F.minX, to: F.maxX, wallAt: F.minZ, facing: 1, colors, gaps: [[-17.2, 17.2]], name: 'foodcourt_wainscot' });

  // Neon: FRESH MEAT DAILY over the stalls; the slogans over the north wall; orange trim round three walls.
  const neon = looks.neon('foodCourt');
  const S = L.signs;
  const sat = L.satire;
  const backing = look.hallway.backing;
  const north = F.maxZ - 0.05;
  const south = F.minZ + 0.04;
  neon.sign({ text: sat.meat, style: 'block', x: 0, y: 5.15, z: south, facing: 1, height: 0.5, color: S.meat, backing, border: L.trim, flickerLetters: [6, 7, 8, 9] });
  neon.sign({ text: sat.eat, style: 'script', x: -7, y: 4.4, z: north, facing: -1, height: 0.36, color: S.eat, backing });
  neon.sign({ text: sat.refills, style: 'italic', x: 8.4, y: 4.4, z: north, facing: -1, height: 0.36, color: S.refills, backing, flickerLetters: [12] });
  const tY = L.trimY;
  neon.tube([[F.minX + 0.4, tY, north], [-0.6, tY, north]], { color: L.trim });
  neon.tube([[0.6, tY, north], [F.maxX - 0.4, tY, north]], { color: L.trim, flicker: true });
  neon.tube([[F.minX + 0.04, tY, F.maxZ - 0.4], [F.minX + 0.04, tY, F.minZ + 0.4]], { color: L.trim });
  neon.tube([[F.maxX - 0.05, tY, F.maxZ - 0.4], [F.maxX - 0.05, tY, F.minZ + 0.4]], { color: L.trim, dead: true }); // (one wall's tube is dead)

  // Painted light behind the signs and on the floor.
  const P = look.hallway.pools;
  looks.staticPools('foodCourt', pool => {
    pool(0, 5.15, F.minZ + 0.021, 9, 2.0, 1, S.meat, P.wallOpacity);
    pool(0, 0.012, F.minZ + 3.2, 10, 2.5, 'floor', S.meat, P.floorOpacity * 0.8);
    pool(-7, 4.4, F.maxZ - 0.021, 7, 1.6, -1, S.eat, P.wallOpacity);
    pool(8.4, 4.4, F.maxZ - 0.021, 5, 1.6, -1, S.refills, P.wallOpacity);
  });
  looks.pool(0, tY - 0.45, F.maxZ - 0.016, F.maxX - F.minX - 1, 0.9, -1, L.trim, P.trimOpacity, { wash: true });

  // The corporate cheer on paper.
  const onNorth = F.maxZ - 0.04;
  looks.poster('notice', { title: sat.inspection[0], body: sat.inspection[1], header: '#7fd3a8', typeface: 'utility' }, -6.6, 2.15, onNorth, 1.2, 0.9, -1);
  looks.poster('notice', { title: sat.refillsSmall[0], body: sat.refillsSmall[1], header: '#c9b6e4', typeface: 'utility' }, 8.4, 2.1, onNorth, 1.0, 0.75, -1);
  looks.poster('banner', { text: sat.combo[0], sub: sat.combo[1], colors: ['#ffd1a1', '#ff9ec7'] }, F.maxX - 0.04, 2.6, -4.1, 3.0, 0.8, 'x-');
  looks.poster('sunny', { text: sat.seat[0], sub: sat.seat[1] }, F.minX + 0.03, 2.2, -3.4, 1.0, 1.5, 'x+');

  // Clutter: cups, popcorn, soda spills... (never the door lane, the queues at the stalls, spawns or buy spots).
  looks.clutter({
    name: 'foodCourt', area: { minX: F.minX + 0.3, maxX: F.maxX - 0.3, minZ: F.minZ + 0.3, maxZ: F.maxZ - 0.3, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter,
    keepClear: [
      ...keepClear,
      { minX: FD.minX - 0.5, maxX: FD.maxX + 0.5, minZ: F.maxZ - 6, maxZ: F.maxZ }, // the door lane
      { minX: -8.6, maxX: 8.6, minZ: F.minZ, maxZ: -11.4 }, // the stall counters and their queues
    ],
  });
}

/** Mega Mart: cool white, navy and orange, with printed price signs and a dying receiving light. */
export function buildMegaMartLook({ looks, kit, layout, keepClear = [] }: { looks: ZoneLooks; kit: ZoneMapKit; layout: MallLayout; keepClear?: Rect2D[] }): void {
  const L = look.megaMart;
  const M = layout.megaMart;
  const T = layout.wallThickness;
  const MD = layout.megaMartDoorway;
  const FM = layout.foodCourtMegaMartDoorway;
  const ML = layout.atrium.martLink;
  const west = M.minX + T; // the inside face of the shared west wall
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.band };

  // Wall bands, round the doorways, the Foam Dart wall buy, the emergency exit and the back wall's doors and vent.
  looks.bands({ along: 'x', from: west, to: M.maxX, wallAt: M.maxZ, facing: -1, colors, gaps: [[ML.from, ML.to], [30.2, 32.8]], name: 'megamart_wainscot' });
  looks.bands({ along: 'z', from: M.minZ, to: M.maxZ, wallAt: M.maxX, facing: -1, colors,
    gaps: [[layout.parkingLot.gate.from, layout.parkingLot.gate.to]], name: 'megamart_wainscot' });
  looks.bands({ along: 'x', from: west, to: M.maxX, wallAt: M.minZ, facing: 1, colors, gaps: [[20.85, 22.75], [25.2, 27.8], [30.5, 33.1]], name: 'megamart_wainscot' });
  looks.bands({ along: 'z', from: M.minZ, to: M.maxZ, wallAt: west, facing: 1, colors, gaps: [[MD.minZ, MD.maxZ], [FM.minZ, FM.maxZ]], name: 'megamart_wainscot' });

  // Printed supermarket headers and a dying emergency strip in receiving.
  const neon = looks.neon('megaMart');
  const S = L.signs;
  const sat = L.satire;
  const north = M.maxZ - 0.05;
  const east = M.maxX - 0.05;
  const south = M.minZ + 0.05;
  const tY = L.trimY;
  const fasciaNavy = kit.mat(L.wainscot), fasciaTrim = kit.mat(L.band);
  // 3D framed fascia boards backing the large Mega Mart department headers.
  kit.box(29.4 - 3.74, 4.42 - .41, M.maxZ - .08, 29.4 + 3.74, 4.42 + .41, M.maxZ - .002, fasciaNavy, { collide: false, name: 'mart_price_promise_fascia' });
  for (const dy of [-.41, .41]) kit.box(29.4 - 3.78, 4.42 + dy - .03, M.maxZ - .095, 29.4 + 3.78, 4.42 + dy + .03, M.maxZ - .008, fasciaTrim, { collide: false, name: 'mart_price_promise_trim' });
  for (const dx of [-3.74, 3.74]) kit.box(29.4 + dx - .04, 4.42 - .38, M.maxZ - .095, 29.4 + dx + .04, 4.42 + .38, M.maxZ - .008, fasciaTrim, { collide: false, name: 'mart_price_promise_trim' });
  kit.sign(sat.slogan, { x: 29.4, y: 4.42, z: M.maxZ - .088, facing: -1, width: 7.3, height: .72,
    style: 'martBrand', subtext: 'THE MEGA MART PRICE PROMISE' }).name = 'mart_price_promise';
  kit.box(M.maxX - .08, 4.4 - .39, -13.5 - 3.29, M.maxX - .002, 4.4 + .39, -13.5 + 3.29, fasciaNavy, { collide: false, name: 'mart_savings_header_fascia' });
  for (const dy of [-.39, .39]) kit.box(M.maxX - .095, 4.4 + dy - .03, -13.5 - 3.33, M.maxX - .008, 4.4 + dy + .03, -13.5 + 3.33, fasciaTrim, { collide: false, name: 'mart_savings_header_trim' });
  for (const dz of [-3.29, 3.29]) kit.box(M.maxX - .095, 4.4 - .36, -13.5 + dz - .04, M.maxX - .008, 4.4 + .36, -13.5 + dz + .04, fasciaTrim, { collide: false, name: 'mart_savings_header_trim' });
  kit.sign(sat.live, { x: M.maxX - .088, y: 4.4, z: -13.5, facing: 'x-', width: 6.4, height: .68,
    style: 'martBrand', subtext: 'LOW PRICES EVERY DAY' }).name = 'mart_savings_header';
  neon.tube([[west + 0.4, tY, south], [M.maxX - 0.4, tY, south]], { color: S.emergency, flicker: 'dying' });

  // Painted spill from the failing receiving light.
  const P = look.hallway.pools;
  looks.pool(27.2, tY - 0.45, M.minZ + 0.01, M.maxX - west - 0.8, 0.9, 1, S.emergency, P.trimOpacity * 2, { wash: true });
  looks.pool(27.2, 0.012, M.minZ + 1.6, M.maxX - west - 1, 3, 'floor', S.emergency, P.floorOpacity * 0.7);

  // The corporate cheer on paper, 3 cm proud of the walls (clear of the detail pass's signs).
  looks.poster('banner', { text: sat.mustGo[0], sub: sat.mustGo[1], colors: ['#ffd23f', '#9cc3e6'] }, west + 0.03, 2.6, -17, 4.0, 1.0, 'x+');
  looks.poster('notice', { title: sat.priceMatch[0], body: sat.priceMatch[1], header: '#2f6fb5', typeface: 'utility' }, west + 0.03, 2.0, -3.4, 1.2, 0.9, 'x+');
  kit.sign('2 FOR 1', { x: M.maxX - .03, y: 2.2, z: -10.5, width: 1.05, height: 1.46,
    facing: 'x-', style: 'martBrand', background: '#f58a39', color: '#182b49', accentColor: '#fff0d2',
    subtext: 'MEGA MART CLUB' }).name = 'mart_club_offer';
  looks.poster('notice', { title: sat.bulk[0], body: sat.bulk[1], header: '#ffd23f' }, M.maxX - 0.03, 2.0, -17.5, 1.2, 0.9, 'x-');
  looks.poster('notice', { title: sat.stockroom[0], body: sat.stockroom[1], header: '#ff6b6b', typeface: 'utility' }, 29.1, 2.55, M.minZ + 0.03, 1.2, 0.9, 1);

  // Clutter (scatter keeps it out of the shelves; never the entrances, the checkout lanes, spawns or buy spots).
  looks.clutter({
    name: 'megaMart', area: { minX: west + 0.3, maxX: M.maxX - 0.3, minZ: M.minZ + 0.3, maxZ: M.maxZ - 0.3, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter,
    keepClear: [
      ...keepClear,
      { minX: west, maxX: 24.2, minZ: MD.minZ, maxZ: MD.maxZ }, // the hallway entrance
      { minX: west, maxX: 23.6, minZ: FM.minZ, maxZ: FM.maxZ }, // the Food Court shortcut
      { minX: 24, maxX: 28, minZ: -5, maxZ: 5 }, // the checkout lanes (vaults)
    ],
  });
}

/**
 * The Service Corridor (back of house): green-and-cream two-tone, a dying sick-green tube, a red EXIT, staff notices.
 * corridor = the corridor builder's layout (mall.js `service`), for the west wall and the dead end.
 */
export function buildServiceCorridorLook({ looks, kit, layout, corridor, keepClear = [] }: { looks: ZoneLooks; kit: ZoneMapKit; layout: MallLayout; corridor: { points: { x: number; z: number }[]; pointAt: (seg: number, at: number, side?: 'left' | 'right' | 'center') => { x: number; z: number } }; keepClear?: Rect2D[] }): void {
  const L = look.serviceCorridor;
  const SC = layout.serviceCorridor;
  const SF = layout.serviceCorridorFoodCourtDoorway;
  const eastX = layout.hallway.minX - layout.wallThickness; // the hallway's and Food Court's west walls (their outer face)
  const westX = corridor.pointAt(1, 0, 'left').x;
  const zAt = (at: number) => corridor.pointAt(1, at).z;
  const northZ = corridor.points[1].z + SC.width / 2;
  const endZ = zAt(SC.length);
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.band };
  const heights = { wainscot: L.wainscotHeight, band: [1.35, 1.45] };

  // The east side is the hallway's and Food Court's walls (mint / peach on both faces): paint the corridor's face, round the
  // shortcut to the Food Court. (The corridor's own north end is the shutter's doorway.)
  paintPanel(kit, {
    along: 'z', from: endZ, to: layout.serviceCorridor.doorway.minZ, wallAt: eastX, facing: -1, height: SC.height, color: L.wall,
    holes: [{ from: SF.minZ, to: SF.maxZ, top: SF.height }], name: 'service_paint',
  });

  // Two-tone bands: the west wall round its vents, electrical panel, lockers and the cannon; the east face round the shortcut.
  looks.bands({
    along: 'z', from: endZ, to: northZ, wallAt: westX, facing: 1, colors, heights, name: 'service_wainscot',
    gaps: [[zAt(4) - 0.8, zAt(4) + 0.8], [zAt(6.5) - 0.5, zAt(6.5) + 0.5], [zAt(9) - 0.8, zAt(9) + 0.8], [zAt(13) - 0.1, zAt(11) + 0.1], [zAt(15.4), zAt(13)]],
  });
  looks.bands({
    along: 'z', from: endZ, to: layout.serviceCorridor.doorway.minZ, wallAt: eastX - 0.01, facing: -1, colors, heights,
    gaps: [[SF.minZ - 0.2, SF.maxZ + 0.2]], name: 'service_wainscot',
  });

  // Neon, what little there is back here: a dying green tube along the east face, a red EXIT pointing back to the mall.
  const neon = looks.neon('serviceCorridor');
  const S = L.signs;
  const tY = L.trimY;
  const east = eastX - 0.05;
  neon.tube([[east, tY, endZ + 0.4], [east, tY, SF.minZ - 0.4]], { color: S.tube, flicker: 'dying' });
  neon.tube([[east, tY, SF.maxZ + 0.4], [east, tY, layout.serviceCorridor.doorway.minZ - 0.3]], { color: S.tube, dead: true });
  neon.sign({ text: 'EXIT', style: 'wide', x: westX + 0.05, y: 2.75, z: zAt(0.3), facing: 'x+', height: 0.22, color: S.exit, backing: look.hallway.backing, flickerLetters: [1] });

  // Painted light: a sick green wash under the tube, red round the EXIT and a red glow at the dead end.
  const P = look.hallway.pools;
  const midZ = (endZ + layout.serviceCorridor.doorway.minZ) / 2;
  const span = layout.serviceCorridor.doorway.minZ - endZ - 0.8;
  looks.pool(eastX - 0.012, tY - 0.45, midZ, span, 0.9, 'x-', S.tube, P.trimOpacity * 1.5, { wash: true });
  looks.pool(westX + 0.022, 2.75, zAt(0.3), 1.6, 0.9, 'x+', S.exit, P.wallOpacity * 1.4);
  looks.pool(corridor.points[2].x, 0.012, endZ + 1.4, SC.width - 0.2, 2.6, 'floor', S.exit, P.floorOpacity * 0.8);

  // Staff notices on the painted east face, 3 cm proud.
  const onEast = eastX - 0.03;
  looks.poster('notice', { title: L.satire.clockIn[0], body: L.satire.clockIn[1], header: '#9c3b33', typeface: 'utility' }, onEast, 1.9, zAt(1.6) - 1.2, 1.0, 0.75, 'x-');
  looks.poster('notice', { title: L.satire.mandatoryFun[0], body: L.satire.mandatoryFun[1], header: '#ffd23f', typeface: 'utility' }, onEast, 1.9, zAt(5.5), 1.1, 0.82, 'x-');
  looks.poster('notice', { title: L.satire.seeSomething[0], body: L.satire.seeSomething[1], header: '#6f8c6a', typeface: 'handwritten' }, onEast, 1.9, zAt(9.5), 1.1, 0.82, 'x-');
  looks.poster('notice', { title: L.satire.breakRoom[0], body: L.satire.breakRoom[1], header: '#55595c', typeface: 'utility' }, onEast, 1.9, zAt(12), 1.0, 0.75, 'x-');

  // Clutter: it's worse back here.
  looks.clutter({
    name: 'serviceCorridor', area: { minX: westX + 0.25, maxX: eastX - 0.25, minZ: endZ + 0.25, maxZ: northZ - 0.25, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter, keepClear,
  });
}

/** The start room (Parker's Office Supply): warm aged ivory walls, burgundy wainscot, walnut rail, mustard pinstripe, and vintage amber/red neon. */
export function buildStartRoomLook({ looks, kit, layout, wallMat = null }: { looks: ZoneLooks; kit: ZoneMapKit; layout: MallLayout; wallMat?: THREE.Material | null }): void {
  const L = look.startRoom;
  const R = layout.startRoom;
  const D = layout.doorway;
  const front = layout.hallway.maxZ + layout.wallThickness; // the storefront wall's inside face
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.band, baseboard: L.baseboard };

  // The storefront wall is the hallway's (its storefront colour on both faces): paint the inside, round the shutter's doorway.
  paintPanel(kit, {
    along: 'x', from: R.minX, to: R.maxX, wallAt: front, facing: 1, height: R.height, color: L.wall, material: wallMat, name: 'startroom_paint',
    holes: [{ from: D.minX, to: D.maxX, top: D.height }],
  });

  // Bands round the shelf (west), the Price Gun station (east), the boarded vents (back) and the shutter (front).
  const heights = { baseboard: 0.11, wainscot: 1.08, rail: 0.055, band: [1.24, 1.33] };
  looks.bands({ along: 'z', from: front, to: R.maxZ, wallAt: R.minX, facing: 1, colors, heights, gaps: [[7.9, 11.6], [layout.departmentStore.startRoomLink.from, layout.departmentStore.startRoomLink.to]], name: 'startroom_wainscot' }); // (the shelf; HOFFMAN'S side door)
  looks.bands({ along: 'z', from: front, to: R.maxZ, wallAt: R.maxX, facing: -1, colors, heights, gaps: [[9.1, 10.9]], name: 'startroom_wainscot' });
  looks.bands({ along: 'x', from: R.minX, to: R.maxX, wallAt: R.maxZ, facing: -1, colors, heights, gaps: [[-4.4, -2.6], [2.6, 4.4]], name: 'startroom_wainscot' });
  looks.bands({ along: 'x', from: R.minX, to: R.maxX, wallAt: front + 0.01, facing: 1, colors, heights, gaps: [[D.minX, D.maxX]], name: 'startroom_wainscot' });

  // Neon: vintage red CLEARANCE over the west side door, warm amber-gold THANK YOU FOR SHOPPING over the exit shutter.
  const neon = looks.neon('startRoom');
  const S = L.signs;
  const backing = '#2a161b';
  neon.sign({ text: L.satire.thanks, style: 'script', x: 0, y: 3.5, z: front + 0.05, facing: 1, height: 0.24, color: S.thanks, backing, flickerLetters: [9] });
  neon.sign({ text: L.satire.clearance, style: 'italic', x: R.minX + 0.05, y: 3.25, z: 13.4, facing: 'x+', height: 0.36, color: S.clearance, backing, border: S.thanks, flickerLetters: [4] });

  const P = look.hallway.pools;
  looks.pool(0, 3.5, front + 0.026, 6.5, 1.0, 1, S.thanks, P.wallOpacity * 0.85);
  looks.pool(R.minX + 0.026, 3.25, 13.4, 4.2, 1.3, 'x+', S.clearance, P.wallOpacity * 0.85);
  looks.pool(R.minX + 1.4, 0.012, 13.4, 2.6, 3.6, 'floor', S.clearance, P.floorOpacity * 0.45);

  // Parker's farewell closing letter beside the front shutter (3 cm proud).
  looks.poster('notice', { title: L.satire.closing[0], body: L.satire.closing[1], header: '#5c222e' }, 3.4, 2.0, front + 0.03, 1.2, 0.9, 1);
}

/** Level 2 (the Sunset Promenade): pink trim, THE SUN NEVER SETS ON SAVINGS, YOUR STORE HERE!, posters, light clutter. */
export function buildLevelTwoLook({ looks, layout, floorY, hole, keepClear = [] }: { looks: ZoneLooks; layout: MallLayout; floorY: number; hole: Rect2D; keepClear?: Rect2D[] }): void {
  const L = look.level2;
  const H = layout.level2.rect;
  const L2 = layout.level2;
  const y = (h: number) => floorY + h;
  const S = L.signs;
  const sat = L.satire;
  const backing = look.hallway.backing;
  const north = H.maxZ - 0.05;
  const south = H.minZ + 0.05;

  // Neon: the sunset slogan over the south-west vent, YOUR STORE HERE! over the escalator lobby, pink trim along both long walls.
  const neon = looks.neon('level2');
  neon.sign({ text: sat.sunset, style: 'script', x: -12, y: y(2.75), z: south, facing: 1, height: 0.24, color: S.sunset, backing, border: L.trim, flickerLetters: [8] });
  // Mounted cleanly on the recessed vacant storefront's fascia header (promenadeStorefronts.js).
  neon.sign({ text: sat.leasing, style: 'wide', x: -15.1, y: y(2.69), z: H.maxZ - 0.275, facing: -1, height: 0.14, color: S.leasing, backing, flickerLetters: [11] });
  // The pink trim runs along the soffits' front edges (config/concourse.js soffits.level2: the lowered bulkheads over the
  // shopfronts), so the middle of the Promenade reads raised; the south run keeps its flickering west half.
  const SO = concourse.soffits.level2;
  const tY = y(SO.bottom - SO.trimInset);
  const edgeNorth = H.maxZ - SO.depth - 0.02, edgeSouth = H.minZ + SO.depth + 0.02;
  for (const [a, b] of SO.north) neon.tube([[Math.max(a, H.minX + 0.4), tY, edgeNorth], [Math.min(b, H.maxX - 0.4), tY, edgeNorth]], { color: L.trim });
  neon.tube([[H.minX + 0.4, tY, edgeSouth], [-1, tY, edgeSouth]], { color: L.trim, flicker: true });
  neon.tube([[1, tY, edgeSouth], [H.maxX - 0.4, tY, edgeSouth]], { color: L.trim });

  // Painted light: glows behind the two signs (the trim's own wash is the soffits' cove light: maps/mall/concourse.js).
  const P = look.hallway.pools;
  looks.pool(-12, y(2.75), H.minZ + 0.026, 7.5, 1.1, 1, S.sunset, P.wallOpacity);
  looks.pool(-15, y(2.75), H.maxZ - 0.026, 4.6, 1.1, -1, S.leasing, P.wallOpacity);

  // Posters, 3 cm proud: the leasing notice taped to the vacant bay glass, a banner over the south benches, Sunny on the east wall.
  looks.poster('notice', { title: sat.leasingNote[0], body: sat.leasingNote[1], header: '#22c3d6', typeface: 'utility' }, -15.65, y(1.42), H.maxZ - 0.24, 1.08, 0.80, -1, { frame: 'taped' });
  looks.poster('banner', { text: sat.top[0], sub: sat.top[1], colors: ['#ffb38a', '#c9b6e4'] }, -6.7, y(1.9), H.minZ + 0.03, 3.4, 0.9, 1);
  looks.poster('sunny', { text: sat.view[0], sub: sat.view[1] }, H.maxX - 0.03, y(1.9), 0, 1.0, 1.5, 'x-');
  for (const b of promenade.details.wallBanners) { // the north wall's bare stretches
    const line = sat[b.line as keyof typeof sat];
    looks.poster('banner', { text: line[0], sub: line[1], colors: b.colors }, b.x, y(b.y), H.maxZ - 0.03, b.width, b.height, -1);
  }

  // Clutter (never over the escalator well or the balcony voids, spawns, doors).
  const pad = (r: Rect2D) => ({ minX: r.minX - 0.3, maxX: r.maxX + 0.3, minZ: r.minZ - 0.3, maxZ: r.maxZ + 0.3 });
  looks.clutter({
    name: 'level2', area: { minX: H.minX + 0.3, maxX: H.maxX - 0.3, minZ: H.minZ + 0.3, maxZ: H.maxZ - 0.3, y: floorY },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter,
    keepClear: [...keepClear, pad(hole), ...L2.voids.map(pad),
      ...L2.shoeStore.entrances.map(e => ({ minX: e.from - .4, maxX: e.to + .4, minZ: H.maxZ - 1.4, maxZ: H.maxZ + .4 })),
      ...L2.expansionConnections.map(c => c.wall === 'north'
        ? { minX: c.from - .4, maxX: c.to + .4, minZ: H.maxZ - 1.5, maxZ: H.maxZ }
        : { minX: c.wall === 'west' ? H.minX : H.maxX - 1.5, maxX: c.wall === 'west' ? H.minX + 1.5 : H.maxX,
          minZ: c.from - .4, maxZ: c.to + .4 }),
      { minX: H.minX, maxX: hole.minX, minZ: H.minZ, maxZ: H.maxZ }],
  });
}

/** The Grand Atrium: neon suns, the mall's promise across the court, trim round both floors, posters, clutter in the court. */
export function buildAtriumLook({ looks, layout, upperY, keepClear = [] }: { looks: ZoneLooks; layout: MallLayout; upperY: number; keepClear?: Rect2D[] }): void {
  const L = look.atrium;
  const AT = layout.atrium;
  const A = AT.rect;
  const d = AT.ringDepth;
  const V = { minX: A.minX + d, maxX: A.maxX - d, minZ: A.minZ + d, maxZ: A.maxZ - d }; // the open court
  const cx = (V.minX + V.maxX) / 2;
  const S = L.signs;
  const sat = L.satire;
  const backing = look.hallway.backing;
  const inset = 0.05;

  // Neon: two suns either side of the SUNSET GALLERIA sign (north upper wall), the promise on the south upper wall.
  const neon = looks.neon('atrium');
  for (const dx of [-6.6, 6.6]) neon.shape('sun', { x: cx + dx, y: upperY + 1.9, z: A.maxZ - inset, facing: -1, size: 2.6, color: S.sun });
  // The mall's name between them, in neon (it was a flat printed plate: the showpiece room's centrepiece didn't glow).
  neon.sign({ text: 'SUNSET GALLERIA', style: 'wide', x: cx, y: upperY + 2.3, z: A.maxZ - inset, facing: -1, height: 0.72, color: S.promise, backing, border: S.sun, flickerLetters: [4] });
  const promiseX = 23.4;
  neon.sign({ text: sat.promise, style: 'deco', x: promiseX, y: upperY + 2.3, z: A.minZ + inset, facing: 1, height: 0.46, color: S.promise, backing, border: L.trim.ringLong, flickerLetters: [27] });

  // Trim: orange round the arcade (under the ring), cyan on the ring's long walls, pink on its ends (one tube dying).
  const tube = (points: [number, number, number][], opts: Record<string, unknown>) => neon.tube(points, opts);
  const aY = L.arcadeTrimY;
  const rY = upperY + L.ringTrimY;
  const edges = (y: number): Record<'north' | 'south' | 'west' | 'east', [number, number, number][]> => ({
    north: [[A.minX + 0.4, y, A.maxZ - inset], [A.maxX - 0.4, y, A.maxZ - inset]],
    south: [[A.minX + 0.4, y, A.minZ + inset], [A.maxX - 0.4, y, A.minZ + inset]],
    west: [[A.minX + inset, y, A.minZ + 0.4], [A.minX + inset, y, A.maxZ - 0.4]],
    east: [[A.maxX - inset, y, A.minZ + 0.4], [A.maxX - inset, y, A.maxZ - 0.4]],
  });
  const arcade = edges(aY);
  for (const side of ['north', 'south', 'west', 'east'] as const) tube(arcade[side], { color: L.trim.arcade, flicker: side === 'east' });
  const ring = edges(rY);
  tube(ring.north, { color: L.trim.ringLong });
  const southRing = A.minZ + inset; // (split round the PROMENADE · LEVEL 2 sign over the link)
  tube([[A.minX + 0.4, rY, southRing], [AT.link.from - 0.3, rY, southRing]], { color: L.trim.ringLong });
  tube([[AT.link.to + 0.3, rY, southRing], [A.maxX - 0.4, rY, southRing]], { color: L.trim.ringLong });
  tube(ring.west, { color: L.trim.ringEnds });
  tube(ring.east, { color: L.trim.ringEnds, flicker: 'dying' });

  // Painted light: washes under every trim (1 cm off the walls), glows behind the suns and the promise.
  const P = look.hallway.pools;
  const w = A.maxX - A.minX - 1;
  const dz = A.maxZ - A.minZ - 1;
  const midZ = (A.minZ + A.maxZ) / 2;
  const midX = (A.minX + A.maxX) / 2;
  looks.staticPools('atrium', pool => {
    for (const [y, longColor, endColor] of [[aY, L.trim.arcade, L.trim.arcade], [rY, L.trim.ringLong, L.trim.ringEnds]] as const) {
      pool(midX, y - 0.45, A.maxZ - 0.01, w, 0.9, -1, longColor, P.trimOpacity, { wash: true });
      pool(midX, y - 0.45, A.minZ + 0.01, w, 0.9, 1, longColor, P.trimOpacity, { wash: true });
      pool(A.minX + 0.01, y - 0.45, midZ, dz, 0.9, 'x+', endColor, P.trimOpacity, { wash: true });
      pool(A.maxX - 0.01, y - 0.45, midZ, dz, 0.9, 'x-', endColor, P.trimOpacity, { wash: true });
    }
    for (const dx of [-6.6, 6.6]) pool(cx + dx, upperY + 1.9, A.maxZ - 0.026, 5, 3.4, -1, S.sun, P.wallOpacity);
    pool(cx, upperY + 2.3, A.maxZ - 0.026, 9, 1.8, -1, S.promise, P.wallOpacity);
    pool(promiseX, upperY + 2.3, A.minZ + 0.026, 12, 1.6, 1, S.promise, P.wallOpacity);
  });

  // Posters, 3 cm proud (arcade walls and the ring's east wall).
  looks.poster('banner', { text: sat.grandOpening[0], sub: sat.grandOpening[1], colors: ['#ffd1a1', '#ff9ec7'] }, A.minX + 0.03, 2.6, 22, 4.0, 1.0, 'x+');
  looks.poster('notice', { title: sat.lostFound[0], body: sat.lostFound[1], header: '#2ec4b6', typeface: 'utility' }, A.maxX - 0.03, 2.0, 18, 1.2, 0.9, 'x-');
  looks.poster('sunny', { text: sat.wish[0], sub: sat.wish[1] }, 20, 2.1, A.maxZ - 0.03, 1.0, 1.5, -1);
  looks.poster('notice', { title: sat.rules[0], body: sat.rules[1], header: '#ff6b6b', typeface: 'utility' }, A.maxX - 0.03, upperY + 1.8, 15, 1.2, 0.9, 'x-');

  // Clutter on the ground floor (scatter keeps it out of the fountain, kiosks and planters; never the escalator or doorways).
  const E = AT.escalator;
  looks.clutter({
    name: 'atrium', area: { minX: A.minX + 0.3, maxX: A.maxX - 0.3, minZ: A.minZ + 0.3, maxZ: A.maxZ - 0.3, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter,
    keepClear: [
      ...keepClear,
      { minX: E.bottomX - 2.5, maxX: V.maxX + 0.5, minZ: E.minZ - 0.4, maxZ: E.maxZ + 0.4 }, // the escalator (and its foot)
      { minX: AT.gate.from - 0.5, maxX: AT.gate.to + 0.5, minZ: A.minZ, maxZ: A.minZ + 3 }, // the hallway gate
      { minX: AT.martLink.from - 0.5, maxX: AT.martLink.to + 0.5, minZ: A.minZ, maxZ: A.minZ + 3 }, // the Mega Mart shortcut
    ],
  });
}

/** HOFFMAN'S: a brass-and-walnut department store with window displays and printed house signs. */
export function buildDepartmentStoreLook({ looks, kit, layout, keepClear = [] }: { looks: ZoneLooks; kit: ZoneMapKit; layout: MallLayout; keepClear?: Rect2D[] }): void {
  const L = look.departmentStore;
  const DS = layout.departmentStore;
  const r = DS.rect;
  const gate = DS.gate;
  const side = DS.startRoomLink;
  const F = DS.fittingRooms;
  const W = DS.shoeWall;
  const T = layout.wallThickness;
  const startRoomBack = layout.startRoom.maxZ + T; // north of this the east wall is the store's own
  const colors = { wainscot: L.wainscot, rail: L.rail, band: L.band };

  // Paint over the walls it borrows: the hallway's north wall (round the gate) and the start room's west wall (round the
  // side door, up past the start room's ceiling slab to where the store's own wall starts).
  paintPanel(kit, {
    along: 'x', from: r.minX, to: r.maxX, wallAt: r.minZ, facing: 1, height: DS.height, color: DS.colors.wall, name: 'deptstore_paint',
    holes: [{ from: gate.from, to: gate.to, top: gate.height }],
  });
  paintPanel(kit, {
    along: 'z', from: r.minZ, to: startRoomBack, wallAt: r.maxX, facing: -1, height: 4.3, color: DS.colors.wall, name: 'deptstore_paint',
    holes: [{ from: side.from, to: side.to, top: side.height }],
  });

  // Bands round the gate, the side door, the vent, the stockroom door, and the fitting rooms and shoe wall (flush to the walls).
  const stockroom: [number, number] = [DS.stockroomDoorX - 1.1, DS.stockroomDoorX + 1.1];
  looks.bands({ along: 'x', from: r.minX, to: r.maxX, wallAt: r.minZ + 0.01, facing: 1, colors, gaps: [[gate.from, gate.to]], name: 'deptstore_wainscot' });
  looks.bands({ along: 'x', from: r.minX, to: r.maxX, wallAt: r.maxZ, facing: -1, colors, gaps: [[F.x0, F.x1 + 0.1], stockroom, [r.maxX - W.depth - 0.1, r.maxX]], name: 'deptstore_wainscot' });
  looks.bands({ along: 'z', from: r.minZ, to: r.maxZ, wallAt: r.minX, facing: 1, colors, gaps: [[DS.westVentZ - 0.8, DS.westVentZ + 0.8], [r.maxZ - F.depth - 0.1, r.maxZ]], name: 'deptstore_wainscot' });
  looks.bands({ along: 'z', from: r.minZ, to: startRoomBack, wallAt: r.maxX - 0.01, facing: -1, colors, gaps: [[side.from, side.to], [DS.scannerZ - 0.9, DS.scannerZ + 0.9]], name: 'deptstore_wainscot' }); // (the side door; the Barcode Scanner)
  looks.bands({ along: 'z', from: startRoomBack, to: r.maxZ, wallAt: r.maxX, facing: -1, colors, gaps: [[W.z0 - 0.1, W.z1 + 0.1]], name: 'deptstore_wainscot' });

  const sat = L.satire;
  const logoX = (F.x1 + DS.stockroomDoorX - 1.1) / 2 - 0.4;
  const plaque = (text: string, x: number, y: number, z: number, width: number, height: number, facing: 1 | -1 | 'x+' | 'x-', subtext?: string) =>
    kit.sign(text, { x, y, z, width, height, facing, subtext, style: 'hoffmanBrand' });
  plaque(sat.logo, logoX, 3.91, r.maxZ - .065, 3.65, .83, -1, sat.tagline).name = 'hoffman_interior_wordmark';
  const finalX = (gate.to + r.maxX) / 2;
  plaque(sat.final, finalX, 3.75, r.minZ + .06, 4.4, .48, 1);
  const sizeZ = (W.z0 + W.z1) / 2;
  plaque('SHOES & ACCESSORIES', r.maxX - .065, 3.25, sizeZ, 4.1, .56, 'x-', sat.size);
  const hallNorth = layout.hallway.maxZ;
  const gateX = (gate.from + gate.to) / 2;
  const walnut = kit.mat(0x362426);
  const brass = kit.mat(L.rail, { metalness: .35, roughness: .42 });
  const velvet = kit.mat(0x522b38);
  const facade = (name: string, x0: number, y0: number, depth0: number, x1: number, y1: number, depth1: number, material: THREE.Material) =>
    kit.box(x0, y0, hallNorth - depth1, x1, y1, hallNorth - depth0, material, { collide: false, name });
  facade('hoffman_cornice', gate.from - .27, 3.5, .026, gate.to + .28, 4.58, .24, walnut);
  plaque(sat.logo, gateX, 4.04, hallNorth - .265, 4.46, .88, -1, 'DEPARTMENT STORE  ·  EST. FOREVER').name = 'hoffman_fascia_wordmark';
  for (const [x0, x1] of [[gate.from - .33, gate.from - .13], [gate.to + .12, gate.to + .32]]) {
    facade('hoffman_jamb', x0, .02, .035, x1, 3.48, .2, walnut);
    facade('hoffman_brass_inlay', x0 + .075, .12, .204, x0 + .11, 3.39, .226, brass);
  }
  // A sleek vertical dark vitrine beside the gate (x -15.15..-14.41), cleanly clear of the Prize Counter (-14.33..-11.67).
  const display = gate.to + 0.72;
  facade('hoffman_vitrine', display - .35, .64, .038, display + .35, 3.16, .105, velvet);
  for (const x of [display - .37, display + .31]) facade('hoffman_window_edge', x, .63, .108, x + .06, 3.17, .26, brass);
  facade('hoffman_display_sill', display - .32, .66, .116, display + .32, .82, .285, walnut);
  facade('hoffman_display_light', display - .315, 3.04, .12, display + .315, 3.15, .27,
    kit.mat(0xeac688, { emissive: 0xeac688, emissiveIntensity: .55 }));
  const plaster = kit.mat(0xf3dac0);
  facade('hoffman_bust_plinth', display - .21, 1.08, .125, display + .21, 1.36, .248, brass);
  facade('hoffman_bust_jacket', display - .19, 1.34, .14, display + .19, 1.97, .258, kit.mat(0x25313c));
  facade('hoffman_bust_neck', display - .065, 1.95, .13, display + .065, 2.12, .226, plaster);
  facade('hoffman_bust_head', display - .10, 2.105, .135, display + .10, 2.42, .253, plaster);
  facade('hoffman_bust_shirt', display - .042, 1.61, .259, display + .042, 1.95, .273, plaster);
  plaque('EVENINGWEAR', display, .94, hallNorth - .246, .60, .19, -1);

  // An inset-looking runner guides the approach from the gate without changing the floor collision (below contact shadows 0.007).
  const runner = (name: string, x0: number, x1: number, z0: number, z1: number, top: number, material: THREE.Material) =>
    kit.box(x0, top - .003, z0, x1, top, z1, material, { collide: false, name });
  runner('hoffman_runner_border', gateX - 1.18, gateX + 1.18, r.minZ + .16, r.minZ + 3.5, .004, brass);
  runner('hoffman_runner', gateX - 1.115, gateX + 1.115, r.minZ + .222, r.minZ + 3.438, .006, velvet);

  // Warm display spill on each side of the entrance.
  const P = look.hallway.pools;
  looks.pool(logoX, 0.012, r.maxZ - 2.6, 5, 3, 'floor', '#ffcf9e', P.floorOpacity * .7);
  looks.pool(gateX + .5, .017, hallNorth - 1.4, 4.9, 2.25, 'floor', '#ffc583', P.floorOpacity);

  // The policies on paper, 3 cm proud: hiring by the gate, layaway on the back wall, Dale (employee of the month, every month)
  // on the west wall, the grand opening over the side door, the fitting-room rules on the fitting rooms' open end.
  looks.poster('notice', { title: sat.hiring[0], body: sat.hiring[1], header: '#8c2f45', typeface: 'utility' }, gate.to + 1.3, 2.0, r.minZ + 0.04, 1.0, 0.75, 1);
  looks.poster('notice', { title: sat.layaway[0], body: sat.layaway[1], header: '#c9a14a', typeface: 'heritage' }, (F.x1 + DS.stockroomDoorX - 1.1) / 2, 1.9, r.maxZ - 0.03, 1.2, 0.9, -1);
  looks.poster('employee', {}, r.minX + 0.03, 2.25, 14.4, 2.0, 1.33, 'x+');
  looks.poster('banner', { text: sat.opening[0], sub: sat.opening[1], colors: ['#f6e7c8', '#e8b4bc'] }, r.maxX - 0.04, 3.55, (side.from + side.to) / 2, 3.6, 0.9, 'x-');
  plaque(sat.fitting[0], F.x1 + .03, 1.5, r.maxZ - F.depth / 2, .8, .65, 'x+', sat.fitting[1]);
  // The counters glow on the floor: pink round cosmetics, violet round fragrance, amber round layaway (painted light, no real lights).
  const [cosmetics, fragrance] = DS.counters;
  looks.pool((cosmetics.x0 + cosmetics.x1) / 2, 0.012, cosmetics.z, cosmetics.x1 - cosmetics.x0 + 1.2, 2.6, 'floor', '#ff7ac6', P.floorOpacity * 0.6);
  looks.pool((fragrance.x0 + fragrance.x1) / 2, 0.012, fragrance.z, fragrance.x1 - fragrance.x0 + 1.2, 2.6, 'floor', '#b57bff', P.floorOpacity * 0.6);
  looks.pool((DS.layaway.x0 + DS.layaway.x1) / 2, 0.012, DS.layaway.z, DS.layaway.x1 - DS.layaway.x0 + 1.2, 2.6, 'floor', '#ffbf6b', P.floorOpacity * 0.55);
  // A hand-lettered notice by the gate (the staff's own handwriting on a torn card).
  looks.poster('notice', { title: sat.handwritten[0], body: sat.handwritten[1], header: '#2b2d42', typeface: 'handwritten' }, gate.to + 3.2, 1.9, r.minZ + 0.04, 0.9, 0.7, 1);

  // Clutter (scatter keeps it off the fixtures; never in the gate, the side door or the counters' vault lanes).
  looks.clutter({
    name: 'departmentStore', area: { minX: r.minX + 0.3, maxX: r.maxX - 0.3, minZ: r.minZ + 0.3, maxZ: r.maxZ - 0.3, y: 0 },
    kinds: L.clutter.kinds, seed: L.clutter.seed, perSquareMeter: L.clutter.perSquareMeter,
    keepClear: [
      ...keepClear,
      { minX: gate.from - 0.5, maxX: gate.to + 0.5, minZ: r.minZ, maxZ: r.minZ + 3 },
      { minX: r.maxX - 3, maxX: r.maxX, minZ: side.from - 0.5, maxZ: side.to + 0.5 },
      ...[...DS.counters, DS.layaway].map((c) => ({ minX: c.x0, maxX: c.x1, minZ: c.z - 2, maxZ: c.z + 2 })),
    ],
  });
}
