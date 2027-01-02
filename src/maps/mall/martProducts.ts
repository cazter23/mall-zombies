// Small low-poly stock models, built at the origin with their feet on y=0. The stock arranger
// fits each whole product to its shelf cell before batching it; none of these add collision.
import * as THREE from 'three';
import { wrapPrint } from './martPrint.ts';

// Eight bays per shelf. Number from the back of the store towards the checkouts.
// Keep key displays together across tiers and use a fixed stock plan for each department.
export const MART_PRODUCTS: Record<string, string[][]> = {
  snacks: [
    ['sodaPack','sodaPack','jar','can','noodleCup','biscuits','sodaPack','crisps'],
    ['jar','can','can','can','noodleCup','biscuits','crisps','sodaPack'],
    ['crisps','biscuits','jar','noodleCup','cereal','cereal','crisps','cereal'],
    ['sodaPack','biscuits','crisps','noodleCup','cereal','crisps','cereal','cereal'],
  ],
  holidays: [
    ['gift','gift','giftWrap','wreath','halloweenBucket','pumpkin','pumpkin','halloweenBucket'],
    ['candyCane','giftWrap','wreath','gift','pumpkin','halloweenBucket','candy','candy'],
    ['wreath','gift','candyCane','giftWrap','candy','pumpkin','pumpkin','halloweenBucket'],
    ['giftWrap','candyCane','gift','wreath','pumpkin','candy','halloweenBucket','candy'],
  ],
  outdoor: [
    ['charcoal','charcoal','cooler','stackedCoolers','tackleBox','cooler','sleepingMat','foldingChair'],
    ['charcoal','lantern','thermos','tackleBox','batteries','lantern','sleepingMat','foldingChair'],
    ['lantern','thermos','batteries','tackleBox','lantern','thermos','foldingChair','sleepingMat'],
    ['cooler','sleepingMat','tackleBox','batteries','thermos','cooler','sleepingMat','lantern'],
  ],
  housewares: [
    ['buckets','pan','paper','paper','towels','detergent','detergent','buckets'],
    ['towels','pan','paper','paper','tissues','sprayBottle','dishSoap','detergent'],
    ['towels','tissues','paper','paper','tissues','dishSoap','detergent','detergent'],
    ['buckets','towels','tissues','tissues','sprayBottle','detergent','dishSoap','sprayBottle'],
  ],
};
export function buildMartProduct(id: string, mat: (color: number) => THREE.Material, print: THREE.Material): THREE.Group {
  const root = new THREE.Group(); root.name = id;
  const cream = mat(0xeee5ca), steel = mat(0x78868b), dark = mat(0x354044);
  const red = mat(0xc95045), blue = mat(0x4479a6), green = mat(0x638363);
  const yellow = mat(0xe8bd56), orange = mat(0xd68138), pink = mat(0xc8a4c5);
  const brown = mat(0x72503a);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rotation: [number, number, number] = [0, 0, 0]): THREE.Mesh => {
    // Polyhedra are non-indexed in Three.js; boxes/cylinders are indexed. Normalise here so
    // products sharing a material can all merge into the same draw call.
    if (!geometry.index) geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.set(...rotation); root.add(mesh); return mesh;
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material, rotation?: [number, number, number]) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, rotation);
  const cyl = (x: number, y: number, z: number, r: number, h: number, m: THREE.Material, top = r, rotation?: [number, number, number]) => add(new THREE.CylinderGeometry(top, r, h, 8), m, x, y, z, rotation);
  const ball = (x: number, y: number, z: number, r: number, m: THREE.Material) => add(new THREE.IcosahedronGeometry(r, 1), m, x, y, z);
  const ring = (x: number, y: number, z: number, r: number, tube: number, m: THREE.Material, rotation?: [number, number, number], arc = Math.PI * 2) =>
    add(new THREE.TorusGeometry(r, tube, 4, 12, arc), m, x, y, z, rotation);
  const carton = (depth: number, height: number, width: number, base = 0) =>
    add(wrapPrint(new THREE.BoxGeometry(depth, height, width), id), print, 0, base + height / 2, 0);
  function sleeve(y: number, r: number, h: number, top = r) {
    for (const start of [0, Math.PI]) {
      const half = new THREE.CylinderGeometry(top, r, h, 6, 1, true, start, Math.PI);
      add(wrapPrint(half, id), print, 0, y, 0);
    }
  }
  // The tapered ends of the bag pinch down into the heat seals.
  function bag() {
    const g = new THREE.BoxGeometry(.135, .285, .205, 1, 4, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.abs(pos.getY(i)) / .1425;
      pos.setX(i, pos.getX(i) * (1 - .91 * t ** 3));
      pos.setZ(i, pos.getZ(i) * (1 - .1 * t));
    }
    g.computeVertexNormals();
    add(wrapPrint(g, id), print, 0, .15, 0);
    for (const y of [.007, .293]) box(0, y, 0, .017, .014, .19, red);
  }
  const cooler = (base: number, color: THREE.Material) => {
    box(0, base + 0.075, 0, 0.24, 0.15, 0.31, color);
    box(0, base + 0.165, 0, 0.27, 0.03, 0.34, cream);
    for (const side of [-1, 1]) box(side * 0.13, base + 0.09, 0, 0.025, 0.045, 0.09, dark);
  };
  const bucket = (base: number, r: number, color: THREE.Material) => {
    add(new THREE.CylinderGeometry(r, r * 0.72, 0.16, 8, 1, true), color, 0, base + 0.08, 0);
    ring(0, base + 0.16, 0, r, 0.012, color, [Math.PI / 2, 0, 0]);
    cyl(0, base + 0.008, 0, r * 0.72, 0.016, color);
  };

  switch (id) {
    case 'charcoal': carton(.18, .34, .26); break;
    case 'batteries': carton(.055, .15, .16); break;
    case 'vhs': carton(.04, .205, .115); break;
    case 'cooler': cooler(0, blue); break;
    case 'stackedCoolers': cooler(0, blue); cooler(0.18, red); break;
    case 'sleepingMat': carton(.16, .31, .29); break;
    case 'lantern':
      box(0, 0.03, 0, 0.21, 0.06, 0.21, dark); box(0, 0.15, 0, 0.15, 0.18, 0.15, yellow);
      for (const x of [-0.09, 0.09]) for (const z of [-0.09, 0.09]) box(x, 0.15, z, 0.025, 0.22, 0.025, steel);
      box(0, 0.27, 0, 0.22, 0.045, 0.22, green);
      ring(0, 0.3, 0, 0.065, 0.012, dark, [0, Math.PI / 2, 0], Math.PI); break;
    case 'thermos':
      cyl(0, 0.15, 0, 0.075, 0.30, steel); cyl(0, 0.16, 0, 0.078, 0.13, green);
      cyl(0, 0.32, 0, 0.08, 0.04, dark); break;
    case 'foldingChair': carton(.11, .39, .24); break;
    case 'tackleBox':
      box(0, 0.07, 0, 0.25, 0.14, 0.32, green); box(0, 0.15, 0, 0.26, 0.025, 0.33, dark);
      for (const z of [-0.055, 0.055]) box(0, 0.185, z, 0.025, 0.055, 0.025, steel);
      box(0, 0.21, 0, 0.025, 0.02, 0.13, steel); break;
    case 'cereal': carton(.082, .33, .235); break;
    case 'can':
      for (const base of [0, .161]) {
        sleeve(base + .08, .066, .14);
        for (const y of [.006, .154]) cyl(0, base + y, 0, .069, .012, steel);
      } break;
    case 'crisps': bag(); break;
    case 'biscuits': carton(.155, .105, .24); carton(.155, .105, .24, .106); break;
    case 'sodaPack':
      carton(.16, .118, .24);
      for (const x of [-.039,.039]) for (const z of [-.078,0,.078])
        cyl(x, .125, z, .036, .014, steel);
      break;
    case 'jar':
      cyl(0, .107, 0, .075, .214, green);
      sleeve(.109, .082, .137);
      cyl(0, .226, 0, .079, .026, cream); break;
    case 'noodleCup':
      sleeve(.082, .058, .164, .088);
      cyl(0, .169, 0, .092, .012, cream); break;
    case 'candy': carton(.105, .265, .205); break;
    case 'pumpkin': {
      const squash = new THREE.SphereGeometry(.13, 16, 6);
      const v = squash.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const r = i % 17 % 2 ? 1.09 : .94;
        v.setXYZ(i, v.getX(i)*r, v.getY(i)*.85, v.getZ(i)*r);
      }
      squash.computeVertexNormals();
      add(squash, orange, 0, .111, 0);
      box(0, .241, 0, .038, .07, .038, green, [0,0,.24]); break;
    }
    case 'gift':
      box(0, 0.13, 0, 0.24, 0.26, 0.28, red); box(0, .13, 0, .244, .26, .035, cream);
      box(0, 0.266, 0, 0.24, 0.012, 0.035, cream); break;
    case 'egg': { const egg = ball(0, 0.143, 0, 0.11, pink); egg.scale.y = 1.3; break; }
    case 'wreath':
      ring(0, 0.17, 0, 0.12, 0.04, green, [0, Math.PI / 2, 0]);
      for (const z of [-0.045, 0.045]) box(-0.045, 0.075, z, 0.035, 0.065, 0.08, red, [0.15, 0, 0]); break;
    case 'candyCane':
      cyl(0, 0.14, -0.07, 0.023, 0.28, cream);
      ring(0, 0.28, 0, 0.07, 0.023, cream, [0, Math.PI / 2, 0], Math.PI);
      for (const y of [0.055, 0.13, 0.205]) cyl(0, y, -0.07, 0.024, 0.035, red); break;
    case 'halloweenBucket':
      bucket(0, 0.115, orange);
      for (const z of [-0.04, 0.04]) box(-0.092, 0.1, z, 0.025, 0.035, 0.025, dark);
      box(-0.087, 0.055, 0, 0.025, 0.025, 0.085, dark);
      ring(0, 0.17, 0, 0.10, 0.012, dark, [0, Math.PI / 2, 0], Math.PI); break;
    case 'giftWrap':
      for (const [i, color] of [red, green, pink].entries()) {
        cyl((i - 1) * 0.07, 0.17, 0, 0.031, 0.34, color);
        cyl((i - 1) * 0.07, 0.12, 0, 0.033, 0.025, cream);
      } break;
    case 'chocolateBunny':
      ball(0, 0.11, 0, 0.095, brown); ball(0, 0.245, 0, 0.065, brown);
      for (const z of [-0.035, 0.035]) box(0, 0.33, z, 0.045, 0.12, 0.035, brown, [z * 3, 0, 0]);
      box(-0.08, 0.16, 0, 0.02, 0.03, 0.13, red); break;
    case 'detergent':
      carton(.139, .175, .218);
      box(0, .21, -.031, .138, .07, .155, cream);
      box(0, .261, -.04, .11, .035, .12, cream);
      cyl(0, .305, -.051, .05, .055, orange);
      box(0, .231, .099, .045, .124, .022, cream);
      box(0, .281, .059, .045, .023, .097, cream);
      break;
    case 'paper':
      carton(.245, .199, .249);
      for (const x of [-.06, .06]) for (const z of [-.06,.06]) {
        cyl(x, .21, z, .059, .023, cream);
        cyl(x, .222, z, .017, .003, brown);
      } break;
    case 'buckets': bucket(0, 0.10, green); bucket(0.065, 0.11, blue); bucket(0.13, 0.12, green); break;
    case 'sprayBottle':
      cyl(0, 0.11, 0, 0.08, 0.22, blue, 0.055); sleeve(.103, .081, .112, .068); cyl(0, 0.25, 0, 0.035, 0.06, cream);
      box(0, 0.30, -0.025, 0.06, 0.045, 0.15, red); box(0, 0.255, -0.07, 0.022, 0.07, 0.025, red); break;
    case 'dishSoap':
      cyl(0, 0.125, 0, 0.085, 0.25, green, 0.045); cyl(0, 0.28, 0, 0.035, 0.06, red);
      sleeve(.115, .085, .115, .066); break;
    case 'tissues':
      carton(.17, .12, .255); box(0, 0.124, 0, 0.025, 0.008, 0.15, dark);
      box(0, 0.165, 0, 0.01, 0.08, 0.11, cream, [0.1, 0, 0.14]); break;
    case 'towels':
      for (const [i, color] of [cream, blue, cream].entries()) {
        box(0, 0.025 + i * 0.05, 0, 0.25, 0.045, 0.32, color);
        for (const x of [-0.115, 0.115]) box(x, 0.049 + i * 0.05, 0, 0.015, 0.006, 0.31, color === cream ? yellow : cream);
      } break;
    case 'pan':
      cyl(0, 0.025, -0.065, 0.11, 0.05, dark);
      ring(0, 0.05, -0.065, 0.105, 0.01, steel, [Math.PI / 2, 0, 0]);
      box(0, 0.03, 0.13, 0.055, 0.035, 0.22, dark); break;
    default: throw new Error(`Unknown Mega Mart product: ${id}`);
  }
  return root;
}
