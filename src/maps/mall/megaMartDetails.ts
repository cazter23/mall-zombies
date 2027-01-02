// An ordinary shopping day interrupted. Layout data is shared with mall.js, so dressing and
// the existing solid fixtures cannot drift apart. Small static meshes are batched by material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from '../../world/textures.ts';
import { megaMartLighting, atmosphere } from '../../config/environment.ts';
import { martPrint, wrapPrint } from './martPrint.ts';
import { buildMartProduct, MART_PRODUCTS } from './martProducts.ts';
import type { createMapKit } from '../../world/mapKit.ts';

type MegaMartKit = Pick<ReturnType<typeof createMapKit>, 'group' | 'mat' | 'sign' | 'addCollider'>;

export interface MegaMartRoom {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export const MART_FIXTURES = {
  gondolas: [
    { x: 24, faces: ['outdoor', 'snacks'], seed: 31 },
    { x: 27.5, faces: ['snacks', 'holidays'], seed: 47 },
    { x: 31, faces: ['holidays', 'housewares'], seed: 61 },
  ],
  checkoutZs: [4.1, 1.3, -1.5, -4.3],
  // Overstock racks bolted high on the side walls, the way a big box keeps its back stock: two decks of boxed stock from
  // above head height (clear of the aisles, the spawns and the posters below), each with a department sign over it.
  // wall 'east' / 'west', z0..z1 along it; decks at these heights (m); depth out of the wall.
  overstock: {
    decks: [3.0, 3.72], depth: .62, uprightEvery: 1.6, signY: 4.62,
    racks: [
      { wall: 'east', z0: -9.6, z1: -3.1, sign: 'SEASONAL · OVERSTOCK', seed: 71 },
      { wall: 'west', z0: -14.8, z1: -11.1, sign: 'BULK · BACK STOCK', seed: 83 },
      { wall: 'west', z0: -5.6, z1: -1.3, sign: 'HOUSEWARES', seed: 97 },
    ],
  },
};

export function buildMegaMartDetails(kit: MegaMartKit, room: MegaMartRoom): THREE.Group {
  const details = new THREE.Group(); details.name = 'mega_mart_details'; kit.group.add(details);
  const meshes: THREE.Mesh[] = [];
  const mat = (color: number, options?: THREE.MeshStandardMaterialParameters) => kit.mat(color, options);
  const cream = mat(0xeee5ca), metal = mat(0x78868b, atmosphere.surfaces.metal), dark = mat(0x354044);
  const red = mat(0xc95045), blue = mat(0x4479a6), green = mat(0x638363);
  const cardboard = mat(0xb48b56, atmosphere.surfaces.cardboard), yellow = mat(0xe8bd56), white = mat(0xd8ded9);
  const orange = mat(0xf58a39, { roughness: .6 }), navy = mat(0x263d5c);
  const blisterGlass = mat(0xdceef5, { transparent: true, opacity: .34, roughness: .1, depthWrite: false });
  function addStock(product: THREE.Object3D): void {
    product.updateMatrixWorld(true);
    product.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.applyMatrix4(mesh.matrixWorld);
      mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); mesh.scale.setScalar(1);
      meshes.push(mesh);
    });
  }
  function shape(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation: [number, number, number] = [0, 0, 0]): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name;
    mesh.position.set(x, y, z); mesh.rotation.set(...rotation); meshes.push(mesh); return mesh;
  }
  const box = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material, rotation?: [number, number, number]) =>
    shape(name, new THREE.BoxGeometry(w, h, d), material, x, y, z, rotation);
  const cylinder = (name: string, x: number, y: number, z: number, radius: number, height: number, material: THREE.Material, rotation?: [number, number, number], top = radius) =>
    shape(name, new THREE.CylinderGeometry(top, radius, height, 8), material, x, y, z, rotation);
  function sign(name: string, text: string, x: number, y: number, z: number, width: number, height: number, facing: 1 | -1 | 'x-' | 'x+' = 1, background = '#244d79', color = '#f7e7b8', font = 'martBrand') {
    const mesh = kit.sign(text, { x, y, z, width, height, facing, background, color, font });
    mesh.name = name; details.add(mesh); return mesh;
  }
  const print = martPrint();
  const printedCard = (id: string, x: number, y: number, z: number, w: number, h: number, side: number) =>
    shape(id, wrapPrint(new THREE.PlaneGeometry(w, h), id), print, x, y, z, [0, side * Math.PI / 2, 0]);

  const tickets: Record<string, string> = {
    can: 'priceD', noodleCup: 'priceD', crisps: 'priceA', tissues: 'priceA', candyCane: 'priceA',
    biscuits: 'priceA', dishSoap: 'priceA', sodaPack: 'priceB', batteries: 'priceB', cereal: 'priceB',
    sprayBottle: 'priceB', jar: 'priceB', pumpkin: 'priceB', halloweenBucket: 'priceB', candy: 'priceB',
    cooler: 'priceE', stackedCoolers: 'priceE', lantern: 'priceE', foldingChair: 'priceE', pan: 'priceE',
  };
  const bayWidth = 11 / 8;
  for (const fixture of MART_FIXTURES.gondolas) {
    for (const [face, department] of fixture.faces.entries()) {
      const side = face === 0 ? -1 : 1;
      const rail = fixture.x + side * .516;
      for (const [level, y0] of [0.12, 0.62, 1.12, 1.62].entries()) {
        const random = seededRandom(fixture.seed * 1009 + face * 7919 + level * 104729);
        box('shelf_price_rail', fixture.x + side * .506, y0 - .015, -13.75, .014, .032, 11.46, white);
        for (let bay = 0; bay < 8; bay++) {
          const start = -19.25 + bay * bayWidth;
          const end = start + bayWidth;
          const reversed = face === 0 && department === 'snacks';
          const id = MART_PRODUCTS[department][level][reversed ? 7 - bay : bay];
          if (id === 'paper' && level > 0) {
            if (bay === 2 && level === 2) {
              const note = printedCard('limit', rail + .004, y0 - .102, end, .44, .255, side);
              note.rotateZ(-.055);
              box('tape', rail + .009, y0 + .02, end, .002, .042, .115, cardboard);
            }
            continue;
          }
          printedCard(tickets[id] ?? 'priceC', rail, y0 - .026, start + .18, .132, .057, side);
          if (department === 'holidays' && bay === 6 && level === 2 && side === 1) {
            printedCard('scary', rail + .003, y0 + .18, start + .65, .46, .46, side);
            box('standee_back', rail - .01, y0 + .18, start + .65, .022, .46, .46, cardboard);
          }
          const condition = id === 'can' ? 0 : random();
          const disturbed = condition >= .9, depleted = condition >= .7 && !disturbed;
          const tray = !disturbed && ['can','jar','noodleCup','batteries'].includes(id);
          const centre = (start + end) / 2;
          if (tray) {
            box('tray', fixture.x + side * .27, y0 + .006, centre, .42, .012, bayWidth - .02, cardboard);
            box('tray_lip', fixture.x + side * .48, y0 + .031, centre, .01, .05, bayWidth - .02, cardboard);
          }
          let cursor = start + .022 + (depleted ? .3 + random() * .46 : 0);
          while (cursor < end - .07) {
            const product = buildMartProduct(id, mat, print);
            product.rotation.y = (side > 0 ? Math.PI : 0) + (random() - .5) * (disturbed ? .74 : .035);
            if (disturbed && random() < .35) product.rotation.z = Math.PI / 2;
            const bounds = new THREE.Box3().setFromObject(product);
            const size = bounds.getSize(new THREE.Vector3());
            const scale = Math.min(1, .34 / size.x, (level === 3 ? .316 : .435) / size.y, .38 / size.z);
            product.scale.setScalar(scale);
            size.multiplyScalar(scale);
            if (cursor + size.z > end - .006) {
              product.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
              break;
            }
            const offset = bounds.getCenter(new THREE.Vector3()).multiplyScalar(scale);
            const front = tray ? .461 : .475;
            const recess = disturbed || depleted ? random() * (.40 - size.x) : 0;
            product.position.set(fixture.x + side * (front - recess - size.x / 2) - offset.x,
              y0 + (tray ? .013 : .002) - bounds.min.y * scale, cursor + size.z / 2 - offset.z);
            // A second row behind small packs. addStock bakes transforms into
            // geometry, so each copy needs its own vertices.
            if (!disturbed && !depleted && size.x < .185 && id !== 'batteries') {
              const back = product.clone();
              back.traverse((obj) => { const m = obj as THREE.Mesh; if (m.isMesh) m.geometry = m.geometry.clone(); });
              back.position.x -= side * (size.x + .015);
              addStock(back);
            }
            addStock(product);
            cursor += size.z + (disturbed ? .14 + random() * .36 : .012 + random() * .012);
          }
        }
      }
    }
    // Narrow endcap wire dump-bin beneath the north SALE! sign (z = -8.0..-7.64, clear of the crossing aisle).
    const ex = fixture.x, ez0 = -8.0, ez1 = -7.66, ezc = (ez0 + ez1) / 2, eW = 0.88, eD = ez1 - ez0;
    box('endcap_base', ex, 0.05, ezc, eW, 0.10, eD, dark);
    box('endcap_bin_floor', ex, 0.12, ezc, eW - 0.04, 0.025, eD - 0.04, metal);
    for (const sx of [-eW / 2 + 0.02, eW / 2 - 0.02]) {
      for (const sz of [ez0 + 0.02, ez1 - 0.02]) box('endcap_bin_post', ex + sx, 0.42, sz, 0.024, 0.66, 0.024, metal);
      for (const ry of [0.32, 0.54, 0.74]) box('endcap_bin_rail', ex + sx, ry, ezc, 0.018, 0.018, eD, metal);
    }
    for (const ry of [0.32, 0.54, 0.74]) box('endcap_bin_front_rail', ex, ry, ez1 - 0.015, eW, 0.02, 0.02, metal);
    for (let u = -0.32; u <= 0.33; u += 0.16) box('endcap_bin_bar', ex + u, 0.42, ez1 - 0.015, 0.014, 0.62, 0.014, metal);
    // Shipping cases under the clearance stock, including the 49-cent workout tapes.
    box('clearance_case', ex, .337, ezc, .79, .407, .27, cardboard);
    box('case_tape', ex, .338, ezc + .136, .07, .40, .002, cream);
    const deal = ex === 24 ? 'batteries' : ex === 31 ? 'vhs' : 'crisps';
    const count = deal === 'vhs' ? 6 : deal === 'crisps' ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const item = buildMartProduct(deal, mat, print);
      item.position.set(ex + (i - (count - 1) / 2) * .78 / count, .541, ezc);
      item.rotation.y = -Math.PI / 2;
      addStock(item);
    }
    if (deal === 'vhs') printedCard('priceD', ex + .19, .54, ez1, .21, .105, 0);
  }

  // Groceries and bags stay at the register ends (x>26.6). The belt's left 1.8m stays clear.
  for (const [i, z] of MART_FIXTURES.checkoutZs.entries()) {
    box('checkout_divider', 26.72, 1.045, z - 0.15, 0.32, 0.055, 0.045, yellow);
    box('abandoned_grocery', 26.91, 1.12, z + 0.21, 0.20, 0.23, 0.15, i % 2 ? blue : red);
    cylinder('checkout_can', 26.67, 1.105, z + 0.13, 0.065, 0.19, green);
    box('bag_dispenser', 27.22, 0.65, z - 0.422, 0.32, 0.20, 0.035, metal);
    box('hanging_bags', 27.22, 0.46, z - 0.45, 0.24, 0.30, 0.018, cream);
    box('checkout_receipt', 27.12, 0.85, z - 0.447, 0.08, 0.32, 0.008, cream);
    for (let j = 0; j < 4; j++) box('receipt_print', 27.12, 0.77 + j * 0.045, z - 0.456, 0.05, 0.009, 0.005, dark);
    box('shopping_list', 26.82, 1.022, z - 0.23, 0.16, 0.009, 0.18, cream, [0, 0.18, 0]);
  }
  // Solid wall beneath the checkout banner, clear of the atrium frame and the toy promotion.
  sign('express_lane', 'EXPRESS: APPROXIMATELY 12 ITEMS', 28.25, 2.2, room.maxZ - 0.04, 3.0, 0.30, -1);
  sign('holiday_slogan', 'ALL HOLIDAYS, ALL YEAR', 29.25, 4.05, -7.6, 2.7, 0.32);

  // Receiving doors: hardware sits against the existing wall, well behind spawn bodies.
  for (const x of [26.5, 31.8]) {
    box('door_kickplate', x, 0.42, room.minZ + 0.102, 1.50, 0.48, 0.024, metal);
    for (const dx of [-1.12, 1.12]) {
      box('rubber_bumper', x + dx, 0.73, room.minZ + 0.12, 0.13, 1.4, 0.12, dark);
    }
    for (let i = 0; i < 3; i++) box('receiving_scuff', x - 0.5 + i * 0.25, 0.42 + i * 0.11,
      room.minZ + 0.124, 0.22, 0.016, 0.01, cardboard, [0, 0, -0.12]);
  }
  sign('delivery_clipboard', 'DELIVERY: STILL WAITING', 29.05, 1.55, room.minZ + 0.04, 1.35, 0.31, 1, '#244d79', '#f7e7b8', 'typewriter');
  sign('delivery_label', 'FRAGILE. PROBABLY.', 31.8, 1.12, room.minZ + 0.115, 0.95, 0.19, 1, '#dfd2af', '#414337', 'marker');
  sign('safety_board', 'DAYS WITHOUT INCIDENT: 0', 23.9, 2.85, room.minZ + 0.04, 2.0, 0.38, 1, '#244d79', '#f7e7b8', 'stencil');
  box('safety_old_number', 24.57, 2.85, room.minZ + 0.05, 0.035, 0.30, 0.012, red, [0, 0, -0.55]);
  for (const dx of [-0.8, 0.8]) box('rear_vent_frame', 21.8 + dx, 0.90, room.minZ + 0.08, 0.07, 1.62, 0.12, metal);
  for (const y of [0.12, 1.68]) box('rear_vent_frame', 21.8, y, room.minZ + 0.08, 1.67, 0.07, 0.12, metal);

  // Wall buy: clear centre for the existing outline/weapon, with a toy-promotion surround and 3D blister-pack dart cards.
  box('foam_promo_back', 31.5, 2.30, room.maxZ - 0.025, 2.28, 0.39, 0.04, dark);
  sign('foam_promotion', 'TRY BEFORE YOU BUY', 31.5, 2.30, room.maxZ - 0.05, 2.2, 0.33, -1, '#944358');
  box('foam_promo_note_back', 31.5, 0.83, room.maxZ - 0.025, 2.28, 0.30, 0.04, dark);
  sign('foam_promotion_note', 'FOAM DARTS. REAL CONSEQUENCES.', 31.5, 0.83, room.maxZ - 0.05, 2.2, 0.24, -1);
  for (const x of [30.55, 32.45]) {
    // Pegboard mount bar + chrome peg hook + stacked blister-pack backing cards with 3D foam darts inside translucent shells.
    box('toy_peg_bar', x, 1.88, room.maxZ - 0.02, 0.36, 0.06, 0.03, metal);
    cylinder('toy_peg_hook', x, 1.88, room.maxZ - 0.095, 0.009, 0.15, metal, [Math.PI / 2, 0, 0]);
    cylinder('toy_peg_tip', x, 1.90, room.maxZ - 0.17, 0.009, 0.045, metal, [0.4, 0, 0]);
    for (const depth of [0.06, 0.125]) {
      const cz = room.maxZ - depth;
      box('toy_pack_card', x, 1.54, cz, 0.27, 0.72, 0.014, yellow);
      box('toy_pack_header', x, 1.78, cz - 0.009, 0.25, 0.18, 0.008, blue);
      box('toy_pack_blister', x, 1.44, cz - 0.028, 0.21, 0.44, 0.042, blisterGlass);
      for (const dx of [-0.055, 0, 0.055]) {
        cylinder('toy_foam_dart', x + dx, 1.44, cz - 0.024, 0.015, 0.26, orange);
        cylinder('toy_foam_tip', x + dx, 1.59, cz - 0.024, 0.016, 0.05, red);
      }
    }
  }

  // A dropped basket fits within an existing shelf end, rather than becoming a new aisle obstacle.
  const basketX = 31, basketZ = -8.45;
  box('dropped_basket_base', basketX, 0.19, basketZ, 0.57, 0.05, 0.42, red);
  for (const dz of [-0.21, 0.21]) {
    box('basket_rim', basketX, 0.43, basketZ + dz, 0.58, 0.035, 0.03, red);
    for (const dx of [-0.25, -0.08, 0.08, 0.25]) box('basket_slats', basketX + dx, 0.32, basketZ + dz, 0.025, 0.22, 0.025, red);
  }
  // Flat wear and spill at the perimeter do not hide bodies or alter footing.
  for (const [x, z, angle] of [[33.65, -4.8, 0.3], [33.5, -5.25, -0.2], [28.9, -23.65, 0.5], [22.8, 5.65, -0.4]]) {
    box('mart_floor_scuff', x, 0.008, z, 0.05, 0.008, 0.55, mat(0xb0a992), [0, angle, 0]);
  }
  shape('perimeter_spill', new THREE.CircleGeometry(0.36, 9), mat(0xa2b3a1, { transparent: true, opacity: 0.5, depthWrite: false }),
    33.55, 0.014, -7, [-Math.PI / 2, 0, 0]);
  // Wet-floor cone beside the east perimeter spill, outside the front cross-aisle.
  for (const side of [-1, 1]) {
    box('mart_wet_cone', 33.58, 0.28, -6.48 + side * 0.08, 0.26, 0.54, 0.02, yellow, [side * 0.18, 0.15, 0]);
    box('mart_wet_cone_stripe', 33.58, 0.30, -6.48 + side * 0.095, 0.18, 0.16, 0.012, red, [side * 0.18, 0.15, 0]);
  }
  box('mart_wet_cone_top', 33.58, 0.54, -6.48, 0.22, 0.03, 0.05, yellow, [0, 0.15, 0]);

  // Row of 3 nested chrome shopping carts tucked against the north-west wall (z ~ 5.52, clear of entrance z <= 3.9).
  for (let i = 0; i < 3; i++) {
    const cx = 21.25 + i * 0.55, cz = 5.52;
    for (const dx of [-0.32, 0.32]) for (const dz of [-0.18, 0.18]) {
      cylinder('nested_cart_wheel', cx + dx, 0.09, cz + dz, 0.08, 0.05, dark, [Math.PI / 2, 0, 0]);
      box('nested_cart_upright', cx + dx, 0.52, cz + dz, 0.022, 0.80, 0.022, metal);
    }
    for (const y of [0.24, 0.52, 0.80]) {
      for (const dz of [-0.20, 0.20]) box('nested_cart_wire', cx, y, cz + dz, 0.68, 0.022, 0.022, metal);
      for (const dx of [-0.34, 0.34]) box('nested_cart_wire', cx + dx, y, cz, 0.022, 0.022, 0.42, metal);
    }
    // The last returned cart still has a Halloween bucket and a box of cereal in it.
    if (i === 2) {
      box('cart_basket_floor', cx + .06, .52, cz, .51, .022, .38, metal);
      for (const [id, dx] of [['halloweenBucket', -.073], ['cereal', .17]] as const) {
        const stock = buildMartProduct(id, mat, print);
        stock.position.set(cx + dx, .531, cz);
        stock.rotation.y = -Math.PI / 2;
        stock.scale.setScalar(.92);
        addStock(stock);
      }
    }
    box('nested_cart_handle', cx - 0.36, 0.94, cz, 0.035, 0.035, 0.44, red);
  }

  // Receiving bay wooden pallet with stacked hardware & paint cartons (z = -23.48, behind rear cross-aisle z < -22.8).
  const px = 29.1, pz = -23.48;
  for (const dz of [-0.28, 0, 0.28]) box('pallet_runner', px, 0.035, pz + dz, 0.96, 0.07, 0.08, cardboard);
  for (let s = -2; s <= 2; s++) box('pallet_slat', px + s * 0.21, 0.082, pz, 0.15, 0.024, 0.68, cardboard);
  box('pallet_box_a', px - 0.18, 0.25, pz - 0.04, 0.44, 0.31, 0.42, cardboard, [0, 0.06, 0]);
  box('pallet_box_b', px + 0.22, 0.23, pz + 0.05, 0.36, 0.27, 0.38, blue, [0, -0.08, 0]);
  box('pallet_box_c', px - 0.14, 0.52, pz - 0.02, 0.34, 0.23, 0.32, red, [0, 0.14, 0]);
  for (const dx of [-0.22, 0.22]) cylinder('pallet_paint_bucket', px + 0.20 + dx * 0.35, 0.47, pz + 0.04, 0.09, 0.21, dx < 0 ? yellow : green);

  // A trolley parked snugly against the east wall; its ONE visible-size collider keeps it honest.
  // It never enters aisle 4 or the front crossing's central route.
  const tx = room.maxX - 0.33, tz = -5.5;
  for (const z of [tz - 0.35, tz + 0.35]) for (const x of [tx - 0.19, tx + 0.19]) {
    cylinder('trolley_wheel', x, 0.10, z, 0.09, 0.06, dark, [0, 0, Math.PI / 2]);
    box('trolley_upright', x, 0.56, z, 0.025, 0.85, 0.025, metal);
  }
  for (const y of [0.25, 0.55, 0.85]) {
    for (const dx of [-0.21, 0.21]) box('trolley_wire', tx + dx, y, tz, 0.025, 0.025, 0.76, metal);
    for (const dz of [-0.38, 0.38]) box('trolley_wire', tx, y, tz + dz, 0.44, 0.025, 0.025, metal);
  }
  box('trolley_handle', tx, 0.98, tz + 0.39, 0.46, 0.035, 0.04, red);
  box('trolley_deck', tx, .55, tz, .39, .022, .72, metal);
  for (const z of [tz - .17, tz + .17]) {
    box('restock_case', tx, .725, z, .369, .325, .329, cardboard);
    box('restock_tape', tx, .889, z, .366, .003, .054, cream);
    printedCard('staff', tx - .186, .727, z, .26, .15, -1);
  }
  kit.addCollider(tx - 0.24, 0, tz - 0.40, tx + 0.24, 1, tz + 0.42);

  // Slim housings around existing strips; missing/broken diffusers only on the dead fittings.
  const strips: { x: number; z: number; w: number; d: number; dead?: boolean }[] = [
    ...[21.9, 25.75, 29.25, 32.75].flatMap((x) => [
      { x, z: -16.5, w: 0.5, d: 5, dead: x === 29.25 }, { x, z: -10.5, w: 0.5, d: 5 },
    ]),
    { x: 27.25, z: 3, w: 11.5, d: 0.5 }, { x: 27.25, z: -3, w: 11.5, d: 0.5 },
    { x: 27.25, z: -21.75, w: 11.5, d: 0.5, dead: true },
  ];
  for (const s of strips) {
    for (const side of [-1, 1]) {
      box('strip_frame', s.x + side * (s.w / 2 + 0.025), room.height - 0.09, s.z, 0.045, 0.055, s.d + 0.1, metal);
      box('strip_frame', s.x, room.height - 0.09, s.z + side * (s.d / 2 + 0.025), s.w, 0.055, 0.045, metal);
    }
    if (s.dead) box('broken_diffuser', s.x, room.height - 0.14, s.z, Math.min(0.3, s.w), 0.035,
      Math.min(1.2, s.d), white, [0, 0, 0.10]);
  }
  for (const cfg of megaMartLighting) {
    const light = new THREE.PointLight(cfg.color, cfg.intensity, cfg.distance, 2);
    light.name = cfg.name; light.position.set(cfg.x, cfg.y, cfg.z); details.add(light);
  }

  // Overstock racks high on the side walls (MART_FIXTURES.overstock): orange uprights, navy beams, plywood decks, and boxed
  // stock in cardboard and the store's own colours, a few gaps where a box went missing.
  const O = MART_FIXTURES.overstock, ply = mat(0xc9a06b);
  const stockColors = [cardboard, cardboard, cardboard, mat(0xd2b48c), blue, red, white];
  for (const rack of O.racks) {
    const east = rack.wall === 'east';
    const wallX = east ? room.maxX : room.minX + 0.3; // (the west wall's inside face: the Mart's wall thickness)
    const out = east ? -1 : 1; // into the room
    const front = wallX + out * O.depth, mid = wallX + out * O.depth / 2;
    const length = rack.z1 - rack.z0, zc = (rack.z0 + rack.z1) / 2;
    const random = seededRandom(rack.seed);
    for (let z = rack.z0; z <= rack.z1 + 1e-6; z += Math.min(O.uprightEvery, length)) {
      box('overstock_upright', front - out * .03, (O.decks[0] - .1 + O.decks[1] + .7) / 2, z, .05, O.decks[1] + .7 - O.decks[0] + .1, .06, orange);
      box('overstock_bracket', mid, O.decks[0] - .06, z, O.depth, .06, .05, orange);
    }
    for (const y of O.decks) {
      box('overstock_deck', mid, y, zc, O.depth - .02, .035, length, ply);
      box('overstock_beam', front - out * .03, y - .04, zc, .06, .08, length + .06, navy);
      let z = rack.z0 + .04;
      while (z < rack.z1 - .3) {
        const w = .32 + random() * .34, h = .24 + random() * .36, d = .3 + random() * (O.depth - .38);
        if (random() > .14) {
          const bx = wallX + out * (.04 + d / 2), by = y + .0175 + h / 2, bz = z + w / 2;
          box('overstock_box', bx, by, bz, d, h, w, stockColors[Math.floor(random() * stockColors.length)]);
          // Packing-tape strip along top seam and folding down the aisle-facing side.
          box('overstock_tape_top', bx, by + h / 2 + .004, bz, d + .004, .008, .055, cream);
          box('overstock_tape_side', bx + out * (d / 2 + .004), by + h * .28, bz, .008, h * .42, .055, cream);
        }
        z += w + .03;
      }
    }
    const signW = Math.min(length - .2, 4.2);
    box('overstock_sign_back', wallX + out * .025, O.signY, zc, .05, .48, signW + .10, navy);
    sign('overstock_sign', rack.sign, wallX + out * .054, O.signY, zc, signW, .42, east ? 'x-' : 'x+', '#182b49', '#ffe2a3', 'clearance');
  }

  const batches = new Map<THREE.Material | THREE.Material[], THREE.BufferGeometry[]>();
  for (const mesh of meshes) {
    mesh.updateMatrix(); mesh.geometry.applyMatrix4(mesh.matrix);
    let list = batches.get(mesh.material);
    if (!list) {
      list = [];
      batches.set(mesh.material, list);
    }
    list.push(mesh.geometry);
  }
  for (const [material, geometries] of batches) {
    const merged = new THREE.Mesh(mergeGeometries(geometries), material);
    merged.name = 'mart_detail_batch'; details.add(merged);
    for (const geometry of geometries) geometry.dispose();
  }
  return details;
}
