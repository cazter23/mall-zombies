// =============================================================================
// BUILD-A-BLASTER WORKSHOP: the storefront off the Promenade and the ritual hall behind it.
//   Storefront  two entrances either side of the display window, the order bench in the middle.
//   Back hall   a run-round island (Stuffing Tank + conveyor behind a glass guard), the Naming Booth and
//               lever past the end of the conveyor, the Returns Chute in the north wall.
// Numbers are in config/promenade.js workshop; game/features/workshop*.js gives the room its gameplay.
//
// buildWorkshopRoom({ kit, props, floorY, layout }) ->
//   { purchasePosition, light, lamps, arrival, stations: { rooms, lever, booth, chute, path } }
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS } from './palette.ts';
import { workshopHearts, workshopRitual, workshopStuffings } from '../../config/workshop.ts';
import { seededRandom } from '../../world/textures.ts';
import type { createMapKit, MapRect, MapSignOptions } from '../../world/mapKit.ts';

interface WorkshopFloorSpec {
  light: string;
  dark: string;
  grout: string;
  tileSize: number;
}

interface WorkshopProps {
  lightPanel(x0: number, z0: number, x1: number, z1: number, y: number, options?: Record<string, unknown>): unknown;
}

export interface WorkshopRoomLayout {
  rect: MapRect;
  wallThickness: number;
  height: number;
  sections: (MapRect & { id: string })[];
  workshop: {
    from: number;
    to: number;
    depth: number;
    floor: WorkshopFloorSpec;
    window: { from: number; to: number; sill: number; top: number };
    entrances: { from: number; to: number; top: number }[];
    bench: { offsetZ: number; depth: number; halfWidth: number; height: number; promptHeight: number; promptInset: number };
    colors: Record<string, number>;
    bins: { firstOffsetZ: number; spacing: number; sill: number; top: number; width: number; promptHeight: number };
    hearts: { firstOffsetZ: number; spacing: number; size: number; height: number; promptHeight: number };
    rideHeight: number;
    lamp: { x: number; height: number; offsetZ: number; color: number; intensity: number; distance: number };
    hall: MapRect & {
      height: number;
      mouthTop: number;
      chute: { x: number; width: number; sill: number; top: number; slideAngle: number; spawnInset: number };
      panels: [number, number][];
      island: MapRect & { solidHeight: number };
      conveyor: { inset: number; width: number; height: number; slatMeters: number };
      tank: { x: number; z: number; radius: number; height: number; gaugeBase: number; gaugeTop: number; fluffCount: number };
      booth: MapRect & { height: number; counterHeight: number; promptHeight: number };
      lever: { depth: number; height: number; z: number; upAngle: number; downAngle: number };
      arm: { railHeight: number; carryHeight: number };
      bulbs: { height: number; spacing: number; idleColor: number };
      lamps: { x: number; z: number }[];
      lampLight: { height: number; color: number; intensity: number; distance: number };
    };
  };
}

export interface BuildWorkshopRoomOptions {
  kit: ReturnType<typeof createMapKit>;
  props: WorkshopProps;
  floorY: number;
  layout: WorkshopRoomLayout;
}

export interface WorkshopLampSpec {
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  distance: number;
}

export interface WorkshopRoomResult {
  purchasePosition: THREE.Vector3;
  arrival: { position: THREE.Vector3; yaw: number };
  stations: Record<string, unknown>;
  light: WorkshopLampSpec;
  lamps: WorkshopLampSpec[];
}

function checkerboard({ light, dark, grout, tileSize }: WorkshopFloorSpec, width: number, depth: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 2; row++) for (let column = 0; column < 2; column++) {
    const x = column * 64, y = row * 64;
    ctx.fillStyle = (row + column) % 2 ? dark : light;
    ctx.fillRect(x + 1, y + 1, 62, 62);
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.fillRect(x + 3, y + 3, 58, 4);
    ctx.fillRect(x + 3, y + 8, 3, 52);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(width / (2 * tileSize), depth / (2 * tileSize));
  return map;
}

// The belt: dark slats on a repeating texture, so sliding its offset runs the conveyor.
function beltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2a2d36';
  ctx.fillRect(0, 0, 64, 8);
  ctx.fillStyle = '#4a4f5e';
  ctx.fillRect(0, 0, 10, 8);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function buildWorkshopRoom({ kit, props, floorY, layout }: BuildWorkshopRoomOptions): WorkshopRoomResult {
  const { workshop: shop, rect, wallThickness: t, height } = layout;
  const { from, to, window, bench, colors: c, hall } = shop;
  const front = rect.maxZ, back = front + shop.depth, center = (from + to) / 2;
  const benchFront = front + bench.offsetZ, benchBack = benchFront + bench.depth;
  const box = (
    name: string,
    x0: number,
    h0: number,
    z0: number,
    x1: number,
    h1: number,
    z1: number,
    color: number,
    { collide = false, ...material }: THREE.MeshStandardMaterialParameters & { collide?: boolean } = {},
  ) => kit.box(x0, floorY + h0, z0, x1, floorY + h1, z1, kit.mat(color, material),
    { collide, name: 'workshop_' + name });
  const sign = (
    text: string,
    x: number,
    h: number,
    z: number,
    width: number,
    signHeight: number,
    background = '#523a54',
    color = '#fff1d7',
    facing: MapSignOptions['facing'] = -1,
  ) => kit.sign(text, { x, y: floorY + h, z, width, height: signHeight, facing, background, color, font: 'toyBrand' });
  const solid = { collide: true };
  const addFloor = (name: string, x0: number, z0: number, x1: number, z1: number): void => {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ map: checkerboard(shop.floor, x1 - x0, z1 - z0), roughness: .74,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    floor.name = name;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((x0 + x1) / 2, floorY + .004, (z0 + z1) / 2);
    kit.group.add(floor);
  };

  // --- Storefront ---------------------------------------------------------------------------------------------------------
  box('west_wall', from - t, 0, front + t, from, height, back, c.wall, solid);
  box('east_wall', to, 0, front + t, to + t, height, back, c.wall, solid);
  box('roof', from - t, height, front + t, to + t, height + t, back, c.cream, solid);
  addFloor('workshop_checkerboard', from, front, to, hall.minZ);

  // Both entrances stay open. Only the central display window blocks crossing (preserve exact window collider).
  box('sill', window.from, 0, front, window.to, window.sill, front + t, c.plum, solid);
  kit.addCollider(window.from, floorY + window.sill, front + .11, window.to, floorY + window.top, front + .15);
  // Perimeter window framing: jambs, head transom, and overhanging sill ledge
  box('window_jamb_west', window.from, window.sill + .016, front + .035, window.from + .055, window.top, front + t - .02, c.plum);
  box('window_jamb_east', window.to - .055, window.sill + .016, front + .035, window.to, window.top, front + t - .02, c.plum);
  box('window_head', window.from + .055, window.top - .06, front + .035, window.to - .055, window.top, front + t - .02, c.plum);
  box('window_sill_ledge', window.from - .035, window.sill - .04, front - .04, window.to + .035, window.sill + .016, front + t + .04, c.cabinet);
  const glassGeos: THREE.BufferGeometry[] = [];
  const mainGlass = new THREE.BoxGeometry((window.to - .056) - (window.from + .056), (window.top - .062) - (window.sill + .018), .04);
  mainGlass.translate((window.from + window.to) / 2, floorY + (window.sill + .018 + window.top - .062) / 2, front + .13);
  glassGeos.push(mainGlass.index ? mainGlass.toNonIndexed() : mainGlass);
  box('window_mullion', center - .025, window.sill + .018, front + .067, center + .025, window.top - .062, front + .095, c.plum);
  for (const entry of shop.entrances) {
    // The roller cassette above each opening, ribbed slats, and vertical side guide tracks down both jambs.
    box('shutter_housing', entry.from + .04, entry.top + .025, front - .13, entry.to - .04, entry.top + .18, front - .015, c.metal);
    box('shutter_lip', entry.from + .07, entry.top + .035, front - .16, entry.to - .07, entry.top + .07, front - .132, c.cabinet);
    for (const dy of [.085, .125, .155]) {
      box('shutter_slat', entry.from + .06, entry.top + dy, front - .142, entry.to - .06, entry.top + dy + .016, front - .13, c.plum);
    }
    box('shutter_track_w', entry.from - .012, 0, front - .058, entry.from + .042, entry.top + .035, front - .006, c.metal);
    box('shutter_track_e', entry.to - .042, 0, front - .058, entry.to + .012, entry.top + .035, front - .006, c.metal);
  }
  sign('CHOOSE  •  BUILD  •  NAME YOUR BLASTER', center, 1.38, front + .1, 1.48, .16, 'transparent', '#fff4dc');
  box('display_deck', window.from + .09, .69, front + .24, window.to - .09, .77, front + .65, c.plum);
  for (const [i, color] of [c.red, 0x74c9bb, c.cabinet].entries()) {
    const x = center + (i - 1) * .48;
    const top = 1.04 + (i % 2) * .12;
    const b0 = .775, bx0 = x - .17, bx1 = x + .17, bz0 = front + .30, bz1 = front + .56;
    // Blister-window display kit box: hollow recessed front bay holding miniature 3D blaster parts
    box('display_kit', bx0, b0, front + .46, bx1, top, bz1, color); // back half
    box('display_kit', bx0, b0, bz0, bx1, b0 + .035, front + .46, color); // bottom rail
    box('display_kit', bx0, top - .07, bz0, bx1, top, front + .46, color); // top header
    box('display_kit', bx0, b0 + .035, bz0, bx0 + .032, top - .07, front + .46, color); // west cheek
    box('display_kit', bx1 - .032, b0 + .035, bz0, bx1, top - .07, front + .46, color); // east cheek
    box('display_kit_tray', bx0 + .034, b0 + .037, front + .44, bx1 - .034, top - .072, front + .458, c.cream);
    // Mini 3D toy blaster parts + mini heart mounted inside the blister cavity
    const partColor = [c.plum, c.red, 0x253c87][i];
    const midY = (b0 + top - .04) / 2;
    box('display_kit_part', x - .09, midY - .015, front + .36, x + .04, midY + .03, front + .41, partColor); // receiver
    box('display_kit_part', x + .04, midY, front + .37, x + .115, midY + .022, front + .40, c.metal); // barrel
    box('display_kit_part', x - .07, midY - .065, front + .37, x - .035, midY - .015, front + .40, c.wood); // grip
    box('display_kit_heart', x + .04, midY - .055, front + .37, x + .08, midY - .02, front + .40, 0xe04a68); // mini heart
    const pane = new THREE.BoxGeometry(bx1 - bx0 - .068, top - b0 - .11, .006);
    pane.translate(x, floorY + (b0 + .035 + top - .07) / 2, bz0 + .018);
    glassGeos.push(pane.index ? pane.toNonIndexed() : pane);
    sign('MAKE KIT', x, top - .035, bz0 - .008, .28, .062, '#fff0cb', '#253c87');
  }
  const mergedGlass = mergeGeometries(glassGeos, false);
  for (const g of glassGeos) g.dispose();
  const glassMesh = new THREE.Mesh(mergedGlass, kit.mat(c.glass, { transparent: true, opacity: .18, roughness: .18, depthWrite: false }));
  glassMesh.name = 'workshop_glass';
  kit.group.add(glassMesh);
  for (const side of [-1, 1]) {
    const frameX0 = side < 0 ? from + .036 : to - .048;
    const frameX1 = frameX0 + .012;
    const x = side < 0 ? from + .056 : to - .056;
    const facing = side < 0 ? 'x+' : 'x-';
    // Framed backing boards behind the storefront wall signs (cleanly proud of the west slatwall rails)
    box('wall_sign_frame', frameX0, 1.54, front + .66, frameX1, 2.23, front + 1.90, c.plum);
    sign(side < 0 ? 'CHOOSE YOUR BLASTER' : 'THE HEART CEREMONY', x, 2.03,
      front + 1.28, 1.16, .32, '#294679', '#fff0cb', facing);
    sign(side < 0 ? 'EVERY ONE NEEDS A HOME' : 'WARM IT · MAKE A WISH', x, 1.69,
      front + 1.28, 1.16, .23, '#ffe39b', '#253c87', facing);
  }

  // The order bench, in the middle of the storefront with a lane either side. Exact footprint collider preserved;
  // visuals gain a recessed toe-kick and an overhanging butcher-block countertop lip.
  const left = center - bench.halfWidth, right = center + bench.halfWidth;
  kit.addCollider(left, floorY, benchFront, right, floorY + bench.height, benchBack);
  box('bench_toekick', left + .04, 0, benchFront + .055, right - .04, .11, benchBack - .055, c.plum);
  box('bench_base', left, .11, benchFront, right, bench.height - .085, benchBack, c.cabinet);
  box('bench_shadow_trim', left + .015, bench.height - .085, benchFront + .015, right - .015, bench.height - .07, benchBack - .015, c.plum);
  box('bench_top', left - .05, bench.height - .07, benchFront - .05, right + .05, bench.height, benchBack + .05, c.wood);
  for (let i = 0; i < 2; i++) {
    const x = left + .13 + i * .99;
    box('drawer_face', x, .28, benchFront - .025, x + .88, .8, benchFront - .008, c.cream);
    box('drawer_pull', x + .32, .61, benchFront - .067, x + .56, .65, benchFront - .027, c.metal);
  }
  const viseX = left + .1;
  box('vise_body', viseX, bench.height + .005, benchFront + .12, viseX + .4, bench.height + .18, benchFront + .39, c.red);
  for (const dx of [.012, .278]) box('vise_jaw', viseX + dx, bench.height + .17, benchFront + .1,
    viseX + dx + .11, bench.height + .25, benchFront + .42, c.metal);
  box('vise_handle', viseX + .11, bench.height + .085, benchFront + .047, viseX + .33, bench.height + .113, benchFront + .1, c.metal);
  box('receipt_printer', right - .55, bench.height + .005, benchFront + .12, right - .16, bench.height + .17, benchFront + .43, c.plum);
  box('receipt_tail', right - .44, bench.height + .06, benchFront + .04, right - .28, bench.height + .072, benchFront + .13, c.paper);
  const receipt = box('receipt_curl', right - .44, bench.height + .016, benchFront + .008, right - .28, bench.height + .026, benchFront + .082, c.paper);
  receipt.rotation.x = -.6;
  box('unfinished_order', center - .3, bench.height + .006, benchFront + .2, center + .18, bench.height + .016, benchFront + .53, c.paper);
  box('order_pencil', center - .22, bench.height + .018, benchFront + .36, center + .06, bench.height + .038, benchFront + .385, c.red);
  box('parts_tray', center + .2, bench.height + .004, benchFront + .47, center + .74, bench.height + .06, benchFront + .72, c.plum);
  for (const [i, color] of [c.red, c.cabinet, 0x74c9bb].entries()) {
    const x = center + .25 + i * .16;
    box('tray_divider', x + .13, bench.height + .06, benchFront + .49, x + .15, bench.height + .105, benchFront + .7, c.cream);
    box('tray_part', x, bench.height + .065, benchFront + .53, x + .10, bench.height + .13, benchFront + .65, color);
  }

  // Parts cubbies down both side walls.
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? from + .045 : to - .48, x1 = x0 + .435;
    const facing = side < 0 ? 'x+' : 'x-';
    const signX = side < 0 ? x1 + .024 : x0 - .024;
    const z0 = front + 2.25, z1 = front + 5.4;
    kit.addCollider(x0, floorY, z0, x1, floorY + 2.46, z1);
    box('cubby_base', x0, 0, z0, x1, .42, z1, c.cream);
    box('cubby_back', side < 0 ? x0 : x1 - .04, .44, z0, side < 0 ? x0 + .04 : x1, 2.46, z1, c.plum);
    for (const h of side < 0 ? [.76, 1.21, 1.68, 2.13] : [1.68, 2.13]) { // (the east cubby's lower shelves are the Heart wall)
      box('shelf', x0 + .018, h, z0 + .055, x1 - .012, h + .048, z1 - .055, c.cream);
      for (let i = 0; i < 6; i++) {
        if ((i + Math.round(h * 10)) % 4 === 0 || (side < 0 && h < 1)) continue; // (the west cubby's bottom shelf holds the bins)
        const z = z0 + .17 + i * .47;
        const color = [0x74c9bb, 0xe57b79, 0xf7c75f, 0x94a9e6][(i + Math.round(h * 4)) % 4];
        box('parts_carton', x0 + .095, h + .051, z, x1 - .065, h + .20 + (i % 2) * .056, z + .27, color);
        const labelX = side < 0 ? x1 - .070 : x0 + .086;
        box('carton_label', labelX, h + .102, z + .091, labelX + .014, h + .158, z + .179, c.paper);
      }
    }
    sign(side < 0 ? '01  TODAY’S STUFFINGS' : '02  PICK A HEART', signX, 2.58,
      (z0 + z1) / 2, 2.48, .28, '#294679', '#fff0cb', facing);
  }

  // The bins: one per stuffing, on the west cubby's bottom shelf. The strip above a bin lights while it is in today's stock.
  const cubbyFace = from + .48, B0 = shop.bins, heartFace = to - .48, HW = shop.hearts;
  // (Shown and hidden at runtime: one dynamic group keeps them out of static batching, like the neon.)
  const binLamps = new THREE.Group();
  binLamps.name = 'workshop_bin_lamps';
  binLamps.userData.dynamic = true;
  kit.group.add(binLamps);
  const bins = Object.entries(workshopStuffings).map(([id, stuffing], i) => {
    const z = front + B0.firstOffsetZ + i * B0.spacing;
    box('bin', cubbyFace - .36, B0.sill, z - B0.width / 2, cubbyFace - .02, B0.top, z + B0.width / 2, stuffing.color);
    kit.sign(stuffing.name.toUpperCase(), { x: cubbyFace + .004, y: floorY + (B0.sill + B0.top) / 2, z, width: B0.width - .03, height: .11, facing: 'x+', background: '#fff0cb', color: '#253c87', font: 'toyBody' });
    const lamp = box('bin_lamp', cubbyFace - .12, B0.top + .012, z - B0.width / 2 + .02, cubbyFace - .03, B0.top + .04, z + B0.width / 2 - .02, stuffing.color,
      { emissive: stuffing.color, emissiveIntensity: .9 });
    binLamps.add(lamp);
    lamp.visible = false;
    return { id, position: new THREE.Vector3(cubbyFace + .1, floorY + B0.promptHeight, z), lamp };
  });
  // The Heart wall: 3D sculpted beveled hearts inside glowing recessed display niches + brass nameplates.
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.105);
  heartShape.bezierCurveTo(-0.02, -0.075, -0.115, -0.01, -0.115, 0.048);
  heartShape.bezierCurveTo(-0.115, 0.102, -0.048, 0.12, 0, 0.068);
  heartShape.bezierCurveTo(0.048, 0.12, 0.115, 0.102, 0.115, 0.048);
  heartShape.bezierCurveTo(0.115, -0.01, 0.02, -0.075, 0, -0.105);
  const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
    depth: 0.042, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.014, bevelSegments: 2, curveSegments: 8,
  });
  heartGeo.center();
  const heartNicheGlow = kit.mat(0xff9eb5, { emissive: 0xff6fae, emissiveIntensity: .45 });
  const heartBrass = 0xc9a14a;
  const heartStemGeo = new THREE.CylinderGeometry(.012, .018, .08, 6);
  const hearts = (Object.keys(workshopHearts) as (keyof typeof workshopHearts)[]).map((id, i) => {
    const z = front + HW.firstOffsetZ + i * HW.spacing, half = HW.size / 2;
    const ny0 = HW.height - half - .02, ny1 = HW.height + half + .05;
    const nz0 = z - half - .06, nz1 = z + half + .06;
    const nx0 = heartFace + .08, nx1 = heartFace + .39;
    // Recessed 4-sided display niche box (hollow front facing -X)
    box('heart_niche_back', nx1 - .06, ny0 + .035, nz0 + .035, nx1 - .02, ny1 - .035, nz1 - .035, 0xff9eb5, { emissive: 0xff6fae, emissiveIntensity: .45 });
    box('heart_plaque', nx0, ny1 - .035, nz0, nx1, ny1, nz1, c.plum); // top
    box('heart_plaque', nx0, ny0, nz0, nx1, ny0 + .035, nz1, c.plum); // bottom
    box('heart_plaque', nx0, ny0 + .035, nz0, nx1, ny1 - .035, nz0 + .035, c.plum); // south cheek
    box('heart_plaque', nx0, ny0 + .035, nz1 - .035, nx1, ny1 - .035, nz1, c.plum); // north cheek
    // Slim gold front bezel surrounding the niche opening
    box('heart_bezel', nx0 - .012, ny1 - .035, nz0, nx0, ny1, nz1, heartBrass);
    box('heart_bezel', nx0 - .012, ny0, nz0, nx0, ny0 + .035, nz1, heartBrass);
    box('heart_bezel', nx0 - .012, ny0 + .035, nz0, nx0, ny1 - .035, nz0 + .035, heartBrass);
    box('heart_bezel', nx0 - .012, ny0 + .035, nz1 - .035, nx0, ny1 - .035, nz1, heartBrass);
    // 3D beveled heart on a small brass pedestal inside the glowing recess
    const stem = new THREE.Mesh(heartStemGeo, kit.mat(heartBrass));
    stem.name = 'workshop_heart_stem';
    stem.position.set(heartFace + .22, floorY + ny0 + .075, z);
    kit.group.add(stem);
    const heartMesh = new THREE.Mesh(heartGeo, kit.mat(0xe04a68));
    heartMesh.name = 'workshop_heart_3d';
    heartMesh.position.set(heartFace + .22, floorY + HW.height + .04, z);
    heartMesh.rotation.y = -Math.PI / 2;
    kit.group.add(heartMesh);
    // Brass nameplate mounted cleanly below the niche
    box('heart_nameplate', heartFace + .068, ny0 - .11, z - half - .06, heartFace + .092, ny0 - .01, z + half + .06, heartBrass);
    kit.sign(workshopHearts[id].name.toUpperCase(), { x: heartFace + .06, y: floorY + ny0 - .06, z, width: HW.size + .08, height: .08, facing: 'x-', background: '#c9a14a', color: '#251a2e', font: 'toyBody' });
    return { id, position: new THREE.Vector3(heartFace - .1, floorY + HW.promptHeight, z) };
  });
  void heartNicheGlow;

  // Tucked beside the bench, outside the route between the doors.
  const stool = box('overturned_stool', right + .1, .11, benchBack - .46, right + .53, .20, benchBack, c.red);
  stool.rotation.z = -.36;
  for (const z of [benchBack - .4, benchBack - .08]) box('stool_leg', right + .34, .09, z, right + .7, .15, z + .045, c.metal);

  // --- Back hall ----------------------------------------------------------------------------------------------------------
  const H = hall, H0 = H.minZ - t, H1 = H.maxZ + t;
  const C = H.chute, chuteLeft = C.x - C.width / 2, chuteRight = C.x + C.width / 2;
  addFloor('workshop_hall_checkerboard', H.minX, H.minZ, H.maxX, H.maxZ);
  kit.wall({ along: 'x', from: H.minX - t, to: H.maxX + t, at0: H0, at1: H.minZ, bottom: floorY, height: H.height,
    openings: [{ from, to, top: H.mouthTop }] }, kit.mat(c.wall), { name: 'workshop_hall_front' });
  box('hall_west', H.minX - t, 0, H.minZ, H.minX, H.height, H.maxZ, c.hallWall, solid); // (workshop grey: the factory floor)
  box('hall_east', H.maxX, 0, H.minZ, H.maxX + t, H.height, H.maxZ, c.hallWall, solid);
  // Cut a real opening in hall_north for the Returns Chute tunnel, plus the sill below it and a sealing collider across the opening.
  kit.wall({ along: 'x', from: H.minX - t, to: H.maxX + t, at0: H.maxZ, at1: H1, bottom: floorY, height: H.height,
    openings: [{ from: chuteLeft, to: chuteRight, top: C.top }] }, kit.mat(c.hallWall), { name: 'workshop_hall_north' });
  box('hall_north_sill', chuteLeft, 0, H.maxZ, chuteRight, C.sill, H1, c.hallWall, solid);
  kit.addCollider(chuteLeft, floorY + C.sill, H.maxZ, chuteRight, floorY + C.top, H1);
  box('hall_roof', H.minX - t, H.height, H0, H.maxX + t, H.height + t, H1, c.hallRoof, solid);
  for (const [x, z] of H.panels) props.lightPanel(x - 1.1, z - .55, x + 1.1, z + .55, floorY + H.height, { tint: c.lamp, glow: 1.4 });

  // The island: a glass guard round the conveyor and the tank. One solid block stops feet but not bullets, so nothing
  // inside can be reached or stood on (a player in there would be out of every zombie's reach).
  const I = H.island, rail = .12;
  kit.addCollider(I.minX, floorY, I.minZ, I.maxX, floorY + I.solidHeight, I.maxZ).ignoreShots = true;
  const guardGlass = { transparent: true, opacity: .3, roughness: .1, depthWrite: false };
  for (const [x0, z0, x1, z1] of [[I.minX, I.minZ, I.maxX, I.minZ + rail], [I.minX, I.maxZ - rail, I.maxX, I.maxZ],
    [I.minX, I.minZ + rail, I.minX + rail, I.maxZ - rail], [I.maxX - rail, I.minZ + rail, I.maxX, I.maxZ - rail]]) {
    const thinX = x1 - x0 < z1 - z0;
    box('guard_glass', x0 + (thinX ? .04 : 0), .05, z0 + (thinX ? 0 : .04), x1 - (thinX ? .04 : 0), 1, z1 - (thinX ? 0 : .04), COLORS.balustradeGlass, guardGlass);
    box('guard_rail', x0 - .02, 1, z0 - .02, x1 + .02, 1.08, z1 + .02, COLORS.balustradeRail);
  }
  const belt = H.conveyor, bx0 = I.minX + belt.inset, bx1 = I.maxX - belt.inset, bz0 = I.minZ + belt.inset, bz1 = I.maxZ - belt.inset;
  // Preserve conveyor low colliders; rebuild visuals as a steel bed on open tubular legs with an under-deck motor housing.
  kit.addCollider(bx0, floorY, bz0, bx1, floorY + belt.height, bz0 + belt.width);
  kit.addCollider(bx0, floorY, bz0 + belt.width, bx0 + belt.width, floorY + belt.height, bz1 - belt.width);
  kit.addCollider(bx0, floorY, bz1 - belt.width, bx1, floorY + belt.height, bz1);
  const bedBot = belt.height - .17;
  box('conveyor_south', bx0, bedBot, bz0, bx1, belt.height, bz0 + belt.width, c.metal);
  box('conveyor_west', bx0, bedBot, bz0 + belt.width, bx0 + belt.width, belt.height, bz1 - belt.width, c.metal);
  box('conveyor_north', bx0, bedBot, bz1 - belt.width, bx1, belt.height, bz1, c.metal);
  // Open tubular legs, circular footplates, and cross-braces under the three conveyor runs
  const legGeo = new THREE.CylinderGeometry(.032, .032, bedBot, 8);
  const footGeo = new THREE.CylinderGeometry(.06, .068, .024, 8);
  const addLegPair = (xA: number, zA: number, xB: number, zB: number): void => {
    for (const [lx, lz] of [[xA, zA], [xB, zB]]) {
      const leg = new THREE.Mesh(legGeo, kit.mat(c.metal));
      leg.name = 'workshop_conveyor_leg';
      leg.position.set(lx, floorY + bedBot / 2, lz);
      kit.group.add(leg);
      const foot = new THREE.Mesh(footGeo, kit.mat(c.plum));
      foot.name = 'workshop_conveyor_foot';
      foot.position.set(lx, floorY + .024, lz);
      kit.group.add(foot);
    }
    const minLx = Math.min(xA, xB), maxLx = Math.max(xA, xB), minLz = Math.min(zA, zB), maxLz = Math.max(zA, zB);
    box('conveyor_brace', minLx - .018, .24, minLz - .018, maxLx + .018, .28, maxLz + .018, c.metal);
  };
  for (let x = bx0 + .22; x <= bx1 - .18; x += 1.45) {
    addLegPair(x, bz0 + .1, x, bz0 + belt.width - .1);
    addLegPair(x, bz1 - belt.width + .1, x, bz1 - .1);
  }
  for (let z = bz0 + belt.width + .75; z <= bz1 - belt.width - .5; z += 1.55) {
    addLegPair(bx0 + .1, z, bx0 + belt.width - .1, z);
  }
  // Industrial drive motor, gearbox, and yellow belt guard suspended beneath the west conveyor turn
  const motorX = bx0 + belt.width / 2, motorZ = (bz0 + bz1) / 2;
  const motorBarrel = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .42, 12), kit.mat(0x2b3648));
  motorBarrel.name = 'workshop_conveyor_motor';
  motorBarrel.rotation.x = Math.PI / 2;
  motorBarrel.position.set(motorX, floorY + .52, motorZ);
  kit.group.add(motorBarrel);
  for (const dz of [-.14, -.06, .02, .10]) {
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .025, 12), kit.mat(c.metal));
    fin.name = 'workshop_conveyor_motor_fin';
    fin.rotation.x = Math.PI / 2;
    fin.position.set(motorX, floorY + .52, motorZ + dz);
    kit.group.add(fin);
  }
  box('conveyor_gearbox', motorX - .14, .42, motorZ + .21, motorX + .14, .68, motorZ + .42, c.plum);
  box('conveyor_guard', motorX - .18, .50, motorZ + .34, motorX - .11, bedBot, motorZ + .46, c.cabinet); // yellow drive-belt guard
  box('conveyor_motor_mount', motorX - .12, .66, motorZ - .16, motorX + .12, bedBot, motorZ + .16, c.metal);
  // Hazard lips down both edges of the belt, then the belt itself: one texture, three strips, so a single offset runs them all.
  for (const [x0, z0, x1, z1] of [[bx0, bz0, bx1, bz0 + .05], [bx0 + belt.width, bz0 + belt.width - .05, bx1, bz0 + belt.width],
    [bx0, bz1 - .05, bx1, bz1], [bx0 + belt.width, bz1 - belt.width, bx1, bz1 - belt.width + .05],
    [bx0, bz0 + belt.width, bx0 + .05, bz1 - belt.width], [bx0 + belt.width - .05, bz0 + belt.width, bx0 + belt.width, bz1 - belt.width]]) {
    box('conveyor_lip', x0, belt.height, z0, x1, belt.height + .05, z1, c.cabinet);
  }
  const beltMaterial = new THREE.MeshStandardMaterial({ map: beltTexture(), roughness: .8 });
  const beltRig = new THREE.Group();
  beltRig.name = 'workshop_belt_rig';
  beltRig.userData.dynamic = true; // (its texture slides: keep it out of static batching)
  kit.group.add(beltRig);
  const beltY = floorY + belt.height + .012;
  const addBelt = (length: number, x: number, z: number, angle: number): void => {
    const geometry = new THREE.PlaneGeometry(length, belt.width - .1);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * length / belt.slatMeters);
    const strip = new THREE.Mesh(geometry, beltMaterial);
    strip.name = 'workshop_belt';
    strip.rotation.set(-Math.PI / 2, 0, angle);
    strip.position.set(x, beltY, z);
    beltRig.add(strip);
  };
  const beltMiddle = belt.width / 2;
  addBelt(bx1 - bx0, (bx0 + bx1) / 2, bz0 + beltMiddle, Math.PI); // south, running west
  addBelt(bz1 - bz0 - 2 * belt.width, bx0 + beltMiddle, (bz0 + bz1) / 2, Math.PI / 2); // west, running north
  addBelt(bx1 - bx0, (bx0 + bx1) / 2, bz1 - beltMiddle, 0); // north, running east

  // The Stuffing Tank: a glass drum with the quality marks painted up it, filling as the room does. A mascot on the lid, for the kids.
  const tank = H.tank, gaugeRange = tank.gaugeTop - tank.gaugeBase;
  kit.addCollider(tank.x - tank.radius, floorY, tank.z - tank.radius, tank.x + tank.radius, floorY + tank.height, tank.z + tank.radius);
  const cylinder = (
    name: string,
    r: number,
    h: number,
    y: number,
    color: number,
    options: THREE.MeshStandardMaterialParameters = {},
    x = tank.x,
    z = tank.z,
  ) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), kit.mat(color, options));
    mesh.name = 'workshop_' + name;
    mesh.position.set(x, floorY + y, z);
    kit.group.add(mesh);
    return mesh;
  };
  cylinder('tank_pedestal', tank.radius, tank.gaugeBase, tank.gaugeBase / 2, c.plum);
  cylinder('tank_band_low', tank.radius + .05, .12, tank.gaugeBase + .06, 0x4268bd);
  cylinder('tank_band_high', tank.radius + .05, .16, tank.height - .46, 0x4268bd);
  cylinder('tank_lid', tank.radius - .04, .3, tank.height - .2, c.cream);
  cylinder('tank_spindle', .07, tank.height - tank.gaugeBase, (tank.height + tank.gaugeBase) / 2, c.metal);
  const glassHeight = tank.height - tank.gaugeBase - .4;
  cylinder('tank_glass', tank.radius - .08, glassHeight, tank.gaugeBase + glassHeight / 2, 0xc8eaff,
    { transparent: true, opacity: .2, roughness: .15, depthWrite: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cylinder('tank_post', .035, glassHeight, tank.gaugeBase + glassHeight / 2, c.metal, {},
      tank.x + Math.cos(a) * (tank.radius - .04), tank.z + Math.sin(a) * (tank.radius - .04));
  }
  // The marks: a painted line at each quality's kill count, its name facing the room on both sides.
  const topKills = workshopRitual.qualities.at(-1)!.minKills;
  for (const quality of workshopRitual.qualities.slice(1)) {
    const y = tank.gaugeBase + (quality.minKills / topKills) * gaugeRange;
    cylinder('tank_mark', tank.radius - .065, .035, y, c.red);
    for (const [side, facing] of [[-1, -1], [1, 1]] as const) {
      kit.sign(quality.name.toUpperCase(), { x: tank.x, y: floorY + y + .09, z: tank.z + side * (tank.radius - .05), width: .95, height: .14, facing, background: 'transparent', color: '#c64140', font: 'toyBody' });
    }
  }
  sign('STUFFING TANK', tank.x, tank.gaugeBase / 2 + .06, tank.z - tank.radius - .03, 1.5, .28, '#ffe39b', '#253c87');
  sign('STUFF-O-MATIC', tank.x, tank.gaugeBase / 2 + .06, tank.z + tank.radius + .03, 1.5, .28, '#ffe39b', '#253c87', 1);
  const mascotAt = tank.height + .22, mascotColor = 0xf0b854;
  const mascot = (name: string, r: number, dx: number, dy: number, dz: number, sx = 1, sy = 1, sz = 1, color = mascotColor): void => {
    const part = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), kit.mat(color));
    part.name = 'workshop_' + name;
    part.position.set(tank.x + dx, floorY + mascotAt + dy, tank.z + dz);
    part.scale.set(sx, sy, sz);
    kit.group.add(part);
  };
  mascot('mascot', .34, 0, 0, 0, 1.14, 1, .87);
  mascot('mascot_ear', .17, -.27, .28, 0);
  mascot('mascot_ear', .17, .27, .28, 0);
  mascot('mascot_muzzle', .15, 0, -.07, -.25, 1, 1, 1, c.cream);
  for (const dx of [-.12, .12]) box('mascot_eye', tank.x + dx - .03, mascotAt + .07, tank.z - .3, tank.x + dx + .03, mascotAt + .13, tank.z - .25, c.metal);

  // What moves inside: stuffing rising in the drum, and fluff turning in it. One dynamic group, out of static batching.
  const fillRig = new THREE.Group();
  fillRig.name = 'workshop_tank_fill';
  fillRig.userData.dynamic = true;
  kit.group.add(fillRig);
  const fillGeometry = new THREE.CylinderGeometry(tank.radius - .16, tank.radius - .16, 1, 24);
  fillGeometry.translate(0, .5, 0); // scales up from the bottom
  const fillMaterial = new THREE.MeshStandardMaterial({ color: 0xfff5de, roughness: .9, flatShading: true });
  const fill = new THREE.Mesh(fillGeometry, fillMaterial);
  fill.name = 'workshop_tank_stuffing';
  fill.position.set(tank.x, floorY + tank.gaugeBase, tank.z);
  fill.scale.y = .02;
  fillRig.add(fill);
  const fluff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), kit.mat(0xfff5de, { roughness: .9 }), tank.fluffCount);
  fluff.name = 'workshop_stuffing';
  fluff.position.set(tank.x, floorY + tank.gaugeBase, tank.z);
  const rng = seededRandom(86), form = new THREE.Object3D();
  for (let i = 0; i < fluff.count; i++) {
    const angle = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (tank.radius - .4), size = .09 + rng() * .12;
    form.position.set(Math.cos(angle) * r, rng() * gaugeRange, Math.sin(angle) * r);
    form.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    form.scale.set(size * 1.14, size, size * .93);
    form.updateMatrix();
    fluff.setMatrixAt(i, form.matrix);
  }
  fluff.count = 0; // grows with the gauge
  fillRig.add(fluff);

  // Past the end of the conveyor: a gantry carries the gun over the lane to the Naming Booth's counter, and the lever is further along the wall.
  const B = H.booth, L = H.lever, A = H.arm, boothZ = (B.minZ + B.maxZ) / 2, armStartX = bx1 - .3;
  // Preserve exact outer booth collider; carve upper booth (counterHeight..height-0.45) into a real 1.08 m-deep lit interior cabin.
  kit.addCollider(B.minX, floorY, B.minZ, B.maxX, floorY + B.height, B.maxZ);
  const cabinTop = B.height - .45, winZ0 = B.minZ + .48, winZ1 = B.maxZ - .48, backX = B.maxX - .12;
  // Lower cabinet with recessed dark-plum toe-kick and decorative front panels
  box('booth_toekick', B.minX + .05, 0, B.minZ + .05, B.maxX - .02, .10, B.maxZ - .05, c.plum);
  box('naming_booth', B.minX, .10, B.minZ, B.maxX, B.counterHeight, B.maxZ, c.cabinet);
  for (const pz of [B.minZ + .65, boothZ, B.maxZ - .65]) {
    box('booth_panel_trim', B.minX - .014, .22, pz - .36, B.minX - .002, .86, pz + .36, c.plum);
    box('booth_panel_inlay', B.minX - .022, .27, pz - .30, B.minX - .014, .81, pz + .30, c.cream);
  }
  // Upper header fascia + south/north cabin cheeks (preserving south exterior wall for the name-tag board)
  box('booth_header', B.minX, cabinTop, B.minZ, B.maxX, B.height, B.maxZ, c.cabinet);
  box('booth_cheek_south', B.minX, B.counterHeight, B.minZ, B.maxX, cabinTop, winZ0, c.cabinet);
  box('booth_cheek_north', B.minX, B.counterHeight, winZ1, B.maxX, cabinTop, B.maxZ, c.cabinet);
  // Interior cabin back wall, inner wood work desk, certificate shelves, framed certificates & overhead interior lamp
  box('booth_cabin_back', backX, B.counterHeight, winZ0, B.maxX, cabinTop, winZ1, c.cream);
  box('booth_cabin_liner_s', B.minX + .06, B.counterHeight, winZ0, backX, cabinTop, winZ0 + .018, c.cream);
  box('booth_cabin_liner_n', B.minX + .06, B.counterHeight, winZ1 - .018, backX, cabinTop, winZ1, c.cream);
  box('booth_cabin_desk', B.minX + .02, B.counterHeight - .04, winZ0 + .018, backX, B.counterHeight + .012, winZ1 - .018, c.wood);
  box('booth_deal_tray', B.minX - .08, B.counterHeight + .004, boothZ - .32, B.minX + .14, B.counterHeight + .02, boothZ + .32, c.metal);
  // Certificate shelves + supplies + framed certificates on the cabin back wall
  for (const sy of [1.46, 1.80]) {
    box('booth_shelf', backX - .26, sy - .025, winZ0 + .12, backX - .006, sy, winZ1 - .12, c.wood);
    for (let k = 0; k < 4; k++) {
      const sz = winZ0 + .30 + k * .46;
      const col = [c.paper, c.red, 0x74c9bb, c.cabinet][(k + (sy > 1.6 ? 1 : 0)) % 4];
      box('booth_cert_box', backX - .22, sy, sz - .13, backX - .03, sy + .11 + (k % 2) * .04, sz + .13, col);
    }
  }
  for (const cz of [boothZ - .55, boothZ + .55]) {
    box('booth_cert_frame', backX - .032, 1.86, cz - .16, backX - .008, 2.08, cz + .16, c.wood);
    box('booth_cert_paper', backX - .038, 1.89, cz - .13, backX - .032, 2.05, cz + .13, c.paper);
  }
  // Overhead interior cabin lamp lighting the booth space
  box('booth_lamp_housing', B.minX + .44, cabinTop - .06, boothZ - .48, B.minX + .68, cabinTop - .008, boothZ + .48, c.metal);
  box('booth_lamp_glow', B.minX + .47, cabinTop - .085, boothZ - .44, B.minX + .65, cabinTop - .06, boothZ + .44, c.lamp,
    { emissive: c.lamp, emissiveIntensity: 1.4 });
  // Pass-through window frame, upper transparent glass pane (leaving open pass-through slot below), and speaking grille
  box('booth_win_frame', B.minX + .01, cabinTop - .045, winZ0, B.minX + .065, cabinTop, winZ1, c.plum);
  box('booth_win_frame', B.minX + .01, B.counterHeight, winZ0, B.minX + .065, cabinTop - .045, winZ0 + .045, c.plum);
  box('booth_win_frame', B.minX + .01, B.counterHeight, winZ1 - .045, B.minX + .065, cabinTop - .045, winZ1, c.plum);
  box('booth_win_transom', B.minX + .01, B.counterHeight + .30, winZ0 + .045, B.minX + .065, B.counterHeight + .34, winZ1 - .045, c.plum);
  box('booth_window', B.minX + .03, B.counterHeight + .34, winZ0 + .048, B.minX + .048, cabinTop - .048, winZ1 - .048, c.glass,
    { transparent: true, opacity: .24, roughness: .12, depthWrite: false });
  const grille = new THREE.Mesh(new THREE.CylinderGeometry(.095, .095, .026, 12), kit.mat(0xc9ccd1));
  grille.name = 'workshop_booth_grille';
  grille.rotation.z = Math.PI / 2;
  grille.position.set(B.minX + .038, floorY + B.counterHeight + .64, boothZ);
  kit.group.add(grille);
  for (const dy of [-.04, 0, .04]) {
    box('booth_grille_bar', B.minX + .02, B.counterHeight + .64 + dy - .007, boothZ - .065, B.minX + .056, B.counterHeight + .64 + dy + .007, boothZ + .065, c.plum);
  }
  box('booth_counter', B.minX - .28, B.counterHeight - .08, B.minZ + .3, B.minX, B.counterHeight, B.maxZ - .3, c.wood, solid);
  // Sloped striped awning (red & cream panels) with scalloped front valance and diagonal metal side brackets
  const stripeCount = 8;
  const awningZ0 = B.minZ - .06, awningZ1 = B.maxZ + .06, stripeW = (awningZ1 - awningZ0) / stripeCount;
  const scallopGeo = new THREE.CylinderGeometry(stripeW * .46, stripeW * .46, .024, 8);
  for (let i = 0; i < stripeCount; i++) {
    const sz0 = awningZ0 + i * stripeW, sz1 = sz0 + stripeW, scol = i % 2 ? c.cream : c.red;
    const panel = box('booth_awning', B.minX - .56, B.height - .12, sz0, B.minX + .02, B.height - .06, sz1, scol);
    panel.rotation.z = .38;
    // Scalloped front valance tab along the outer drip edge
    box('booth_valance', B.minX - .57, B.height - .27, sz0 + .004, B.minX - .545, B.height - .185, sz1 - .004, scol);
    const disc = new THREE.Mesh(scallopGeo, kit.mat(scol));
    disc.name = 'workshop_booth_scallop';
    disc.rotation.z = Math.PI / 2;
    disc.position.set(B.minX - .558, floorY + B.height - .275, (sz0 + sz1) / 2);
    kit.group.add(disc);
  }
  for (const bz of [B.minZ + .05, B.maxZ - .05]) {
    const brace = box('booth_awning_brace', B.minX - .46, B.height - .26, bz - .02, B.minX - .02, B.height - .22, bz + .02, c.metal);
    brace.rotation.z = -.46;
  }
  // Framed NAMING BOOTH header board seated cleanly atop the booth above the striped awning
  box('booth_sign_board', B.minX - .05, B.height + .04, boothZ - 1.26, B.minX + .04, B.height + .42, boothZ + 1.26, c.plum);
  box('booth_sign_cap', B.minX - .06, B.height + .42, boothZ - 1.28, B.minX + .05, B.height + .455, boothZ + 1.28, c.cabinet);
  sign('NAMING BOOTH', B.minX - .058, B.height + .23, boothZ, 2.4, .3, '#294679', '#fff0cb', 'x-');
  box('stamp_base', B.minX - .22, B.counterHeight, B.maxZ - .75, B.minX - .04, B.counterHeight + .09, B.maxZ - .5, c.plum);
  box('stamp_arm', B.minX - .16, B.counterHeight + .09, B.maxZ - .66, B.minX - .1, B.counterHeight + .3, B.maxZ - .6, c.metal);
  box('arm_rail', armStartX - .1, A.railHeight, boothZ - .07, B.minX + .4, A.railHeight + .14, boothZ + .07, c.metal);
  box('arm_post', armStartX - .1, belt.height, boothZ - .1, armStartX + .1, A.railHeight, boothZ + .1, c.metal, solid);
  box('arm_mount', B.minX + .1, B.height, boothZ - .1, B.minX + .4, A.railHeight, boothZ + .1, c.metal);
  const arm = new THREE.Group();
  arm.name = 'workshop_arm';
  arm.userData.dynamic = true;
  arm.position.set(armStartX, floorY + A.railHeight, boothZ);
  const armMaterial = kit.mat(c.metal), clawMaterial = kit.mat(c.red);
  const addArmPart = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    part.position.set(x, y, z);
    arm.add(part);
    return part;
  };
  addArmPart(.26, .1, .22, 0, -.06, 0, armMaterial); // the trolley on the rail
  const cable = addArmPart(.03, 1, .03, 0, -.5, 0, armMaterial);
  const claw = new THREE.Group();
  arm.add(claw);
  for (const side of [-1, 1]) {
    const prong = new THREE.Mesh(new THREE.BoxGeometry(.04, .2, .05), clawMaterial);
    prong.position.set(side * .1, -.1, 0);
    claw.add(prong);
  }
  kit.group.add(arm);

  const leverRig = new THREE.Group();
  leverRig.name = 'workshop_lever';
  leverRig.userData.dynamic = true;
  leverRig.position.set(H.maxX - L.depth - .03, floorY + L.height, L.z);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .42, 8), kit.mat(c.metal));
  handle.position.y = .21;
  const knob = new THREE.Mesh(new THREE.IcosahedronGeometry(.07, 1), kit.mat(c.red));
  knob.position.y = .44;
  leverRig.add(handle, knob);
  leverRig.rotation.z = L.upAngle;
  kit.group.add(leverRig);
  box('lever_box', H.maxX - L.depth, L.height - .45, L.z - .3, H.maxX, L.height + .45, L.z + .3, c.plum);
  sign('FINISH EARLY', H.maxX - L.depth - .025, L.height + .7, L.z, 1.2, .24, '#ffe39b', '#253c87', 'x-');

  // The Returns Chute: real cut opening in hall_north leading into a 1.3 m-deep dark sheet-metal tunnel with ribs, rails & dim warning lamp.
  const tunnelDepth = 1.3, tz0 = H.maxZ + .008, tz1 = H.maxZ + tunnelDepth;
  const chuteDark = 0x20242e, chuteSteel = 0x2e3545;
  // Tunnel shell (inset 8 mm from the cut hall_north opening edges so no face shares a plane with the wall)
  box('chute_tunnel_west', chuteLeft + .008, C.sill + .008, tz0, chuteLeft + .065, C.top - .008, tz1, chuteDark);
  box('chute_tunnel_east', chuteRight - .065, C.sill + .008, tz0, chuteRight - .008, C.top - .008, tz1, chuteDark);
  box('chute_tunnel_top', chuteLeft + .065, C.top - .065, tz0, chuteRight - .065, C.top - .008, tz1, chuteDark);
  box('chute_tunnel_floor', chuteLeft + .065, C.sill + .008, tz0, chuteRight - .065, C.sill + .065, tz1, chuteSteel);
  box('chute_tunnel_back', chuteLeft, C.sill, tz1, chuteRight, C.top, tz1 + .08, 0x13161d);
  // Interior sheet-metal ribs and side guide rails receding into the chute
  for (const rz of [H.maxZ + .34, H.maxZ + .72, H.maxZ + 1.08]) {
    box('chute_rib', chuteLeft + .065, C.top - .12, rz - .03, chuteRight - .065, C.top - .065, rz + .03, chuteSteel);
    box('chute_rib', chuteLeft + .065, C.sill + .065, rz - .03, chuteLeft + .12, C.top - .12, rz + .03, chuteSteel);
    box('chute_rib', chuteRight - .12, C.sill + .065, rz - .03, chuteRight - .065, C.top - .12, rz + .03, chuteSteel);
  }
  box('chute_rail', chuteLeft + .12, C.sill + .14, tz0, chuteLeft + .17, C.sill + .22, tz1 - .02, c.metal);
  box('chute_rail', chuteRight - .17, C.sill + .14, tz0, chuteRight - .12, C.sill + .22, tz1 - .02, c.metal);
  // Dim red warning lamp inside the tunnel ceiling, revealed when the flap swings open
  box('chute_lamp_base', C.x - .12, C.top - .10, H.maxZ + .82, C.x + .12, C.top - .065, H.maxZ + 1.02, c.metal);
  box('chute_lamp_lens', C.x - .08, C.top - .145, H.maxZ + .86, C.x + .08, C.top - .10, H.maxZ + .98, 0xff4b3e,
    { emissive: 0xff4b3e, emissiveIntensity: .9 });
  // Exterior steel surround frame, slide, signs, and animated swinging red flap
  for (const [x0, x1] of [[chuteLeft - .12, chuteLeft], [chuteRight, chuteRight + .12]]) box('chute_frame', x0, C.sill - .12, H.maxZ - .14, x1, C.top + .12, H.maxZ, c.metal);
  box('chute_frame', chuteLeft, C.top, H.maxZ - .14, chuteRight, C.top + .12, H.maxZ, c.metal);
  box('chute_frame', chuteLeft, C.sill - .12, H.maxZ - .14, chuteRight, C.sill, H.maxZ, c.metal);
  const slide = box('chute_slide', chuteLeft, .24, H.maxZ - .62, chuteRight, .29, H.maxZ - .02, c.metal);
  slide.rotation.x = -C.slideAngle;
  box('chute_sign_board', C.x - .79, C.top + .15, H.maxZ - .036, C.x + .79, C.top + .53, H.maxZ - .008, c.plum);
  sign('RETURNS', C.x, C.top + .34, H.maxZ - .044, 1.5, .34, '#c64140', '#fff0cb');
  sign('NO RECEIPT? NO PROBLEM.', C.x, C.top + .06, H.maxZ - .155, 1.7, .11, 'transparent', '#fff0cb');
  const flap = new THREE.Group();
  flap.name = 'workshop_chute_flap';
  flap.userData.dynamic = true;
  flap.position.set(C.x, floorY + C.top, H.maxZ - .1);
  const flapPanel = new THREE.Mesh(new THREE.BoxGeometry(C.width - .06, C.top - C.sill - .05, .04), kit.mat(c.red, { roughness: .6 }));
  flapPanel.position.y = -(C.top - C.sill - .05) / 2;
  flap.add(flapPanel);
  kit.group.add(flap);

  // Party bulbs: a string round the hall. One instanced draw, and no real lights: ritual mode recolours the two hall lamps instead.
  const bulbSpots = [];
  const bulbH = H.bulbs.height;
  for (let x = H.minX + .3; x < H.maxX - .2; x += H.bulbs.spacing) bulbSpots.push([x, H.minZ + .06], [x, H.maxZ - .06]);
  for (let z = H.minZ + .3; z < H.maxZ - .2; z += H.bulbs.spacing) bulbSpots.push([H.minX + .06, z], [H.maxX - .06, z]);
  const bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.055, 0), new THREE.MeshBasicMaterial(), bulbSpots.length);
  bulbs.name = 'workshop_bulbs';
  bulbSpots.forEach(([x, z], i) => {
    form.position.set(x, floorY + bulbH, z);
    form.rotation.set(0, 0, 0);
    form.scale.setScalar(1);
    form.updateMatrix();
    bulbs.setMatrixAt(i, form.matrix);
    bulbs.setColorAt(i, new THREE.Color(H.bulbs.idleColor));
  });
  const bulbRig = new THREE.Group();
  bulbRig.name = 'workshop_bulb_rig';
  bulbRig.userData.dynamic = true;
  bulbRig.add(bulbs);
  kit.group.add(bulbRig);

  // Work-order board on the north wall, opposite the mouth (framed wood surround + framed header sign).
  const boardX = (H.minX + H.maxX) / 2 + 3, boardZ = H.maxZ;
  box('pegboard', boardX - 1.55, 1.38, boardZ - .09, boardX + 1.55, 2.44, boardZ - .04, c.wood);
  box('pegboard_frame', boardX - 1.60, 2.44, boardZ - .10, boardX + 1.60, 2.49, boardZ - .03, c.plum);
  box('pegboard_frame', boardX - 1.60, 1.33, boardZ - .10, boardX + 1.60, 1.38, boardZ - .03, c.plum);
  box('pegboard_frame', boardX - 1.60, 1.38, boardZ - .10, boardX - 1.55, 2.44, boardZ - .03, c.plum);
  box('pegboard_frame', boardX + 1.55, 1.38, boardZ - .10, boardX + 1.60, 2.44, boardZ - .03, c.plum);
  for (let i = 0; i < 8; i++) {
    const x = boardX - 1.4 + i * .37;
    for (const y of [1.56, 1.82, 2.08, 2.30]) box('peg', x, y, boardZ - .11, x + .036, y + .036, boardZ - .094, c.metal);
    if (i % 3 === 1) continue; // gaps in the tool rack
    box('tool_handle', x - .01, 1.65 + i % 2 * .1, boardZ - .155, x + .056, 2.05, boardZ - .115, i % 2 ? c.metal : c.red);
    box('tool_head', x - .048, 2.05, boardZ - .15, x + .102, 2.13, boardZ - .117, c.metal);
  }
  box('work_order_sign_board', boardX - 2.0, 2.53, boardZ - .052, boardX + 2.0, 3.03, boardZ - .02, c.plum);
  sign('CUSTOM WORK ORDERS · WHILE YOU WAIT', boardX, 2.78, boardZ - .06, 3.9, .42);
  sign('WORK ORDER 018', boardX - 1.01, 1.57, boardZ - .183, .72, .19, '#f5ebd6', '#593c50');

  // The Limited Editions shelf is empty: the Limited Editions were retired (15 November 2026).
  sign('LIMITED EDITIONS · ASK A SHOPPER', center, 1.3, front + .68, 1.5, .2, '#c64140', '#fff0cb', 1);

  const lamp = shop.lamp;
  const rideY = floorY + belt.height + shop.rideHeight;
  const carryY = floorY + A.carryHeight, restY = floorY + B.counterHeight + .05;
  return {
    purchasePosition: new THREE.Vector3(center, floorY + bench.promptHeight, benchFront - bench.promptInset),
    arrival: { position: new THREE.Vector3(center, floorY, benchFront - 1.1), yaw: Math.PI }, // (debug: in front of the bench)
    stations: {
      rooms: layout.sections.filter(s => s.id.startsWith('workshop'))
        .map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ, minY: floorY - .5, maxY: floorY + H.height })),
      lever: new THREE.Vector3(H.maxX - L.depth - .08, floorY + L.height, L.z),
      booth: new THREE.Vector3(B.minX - .4, floorY + B.promptHeight, boothZ),
      bins,
      hearts,
      chute: [-1.1, 0, 1.1].map((dx, i) => ({ name: `spawn_workshop_chute_${i}`, zone: 'upstairs',
        position: new THREE.Vector3(C.x + dx, floorY, H.maxZ - C.spawnInset) })),
      path: [
        ...[[bx1 - .3, bz0 + beltMiddle], [bx0 + beltMiddle, bz0 + beltMiddle], [bx0 + beltMiddle, bz1 - beltMiddle], [armStartX, bz1 - beltMiddle]]
          .map(([x, z]) => new THREE.Vector3(x, rideY, z)),
        new THREE.Vector3(armStartX, carryY, boothZ), // lifted off the end of the belt, over the lane, down onto the counter
        new THREE.Vector3(B.minX - .16, carryY, boothZ),
        new THREE.Vector3(B.minX - .16, restY, boothZ),
      ],
      tank: { fill, fluff, fillRig, height: gaugeRange, mouth: new THREE.Vector3(tank.x, floorY + tank.height - .5, tank.z), fluffCount: tank.fluffCount },
      belt: beltMaterial.map,
      arm: { group: arm, cable, claw, railY: floorY + A.railHeight, minX: armStartX, maxX: B.minX - .16 },
      leverHandle: leverRig,
      leverAngles: { up: L.upAngle, down: L.downAngle },
      flap,
      bulbs,
      chuteMouth: new THREE.Vector3(C.x, floorY + C.top - .3, H.maxZ - .3),
    },
    light: { ...lamp, x: center + lamp.x, y: floorY + lamp.height, z: front + lamp.offsetZ },
    lamps: H.lamps.map((l) => ({ ...H.lampLight, x: l.x, y: floorY + H.lampLight.height, z: l.z })),
  };
}
