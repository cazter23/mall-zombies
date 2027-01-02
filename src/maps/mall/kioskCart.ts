// =============================================================================
// KIOSK KEVIN'S CARTS (one per site in config/kiosk.ts `sites`; game/features/kiosk.js keeps ONE live).
// Six products sit in three paired trays behind a rolling shutter. Kevin pops up as it clears the counter.
// Built in the cart's own frame: u runs across the front (to the right of a shopper facing it), v from the middle towards
// the front; `faces` turns that frame to the world (axis-aligned, so the collider stays a Box3).
// Moving parts (the notice, the product labels and models, the shutter, Kevin, his speech bubble and the beacon over an open cart)
// are in a `userData.dynamic` rig; the rest is static and gets batched.
//
// buildKioskCart(kit, site) -> { position, stand, normal, slots: [{ position }], show(state, stock, prices), say(line), animate(dt, time, viewer) }
//   position  the middle slot (where the prompt is);  stand  Kevin's spot behind the counter (the duck radius is measured from it)
//   show(state, stock, prices)  state: 'closed' (before round two), 'away' (Kevin is at another site), 'hiding', or a product id (Kevin's
//                       Pick). Stock and prices are aligned by slot. Repaint when the state, stock or live prices change.
//   say(line)           Kevin shouts: the line in a speech bubble over him ('kioskHawk', fx/kioskSpectacle.js)
//   animate(dt, time, viewer)   every rendered frame (fx/kioskSpectacle.js; never in the headless game): the shutter, Kevin's
//                       ducking, waving and turning to `viewer` (a world point: the camera), the bubble, the demo Sentry's spinner
// =============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cartArtwork, cartPrint, paintShutter, paintShutterSlats } from './kioskArt.ts';
import { kiosk, productOf } from '../../config/kiosk.ts';
import { economy } from '../../config/economy.ts';
import { look } from '../../config/look.ts';
import { createBeacon } from '../../fx/beacon.ts';
import { drawType } from '../../world/typeKit.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import { buildProductDisplay } from '../../world/kioskProducts.ts';
import { buildKevin, buildSpeechBubble } from './kioskKevin.ts';

type KioskMapKit = ReturnType<typeof createMapKit>;
type KioskFacing = '+z' | '-z' | '+x' | '-x';

export interface KioskSite {
  id: string;
  x: number;
  z: number;
  faces: KioskFacing;
  floorY?: number;
}

// World x/z from the cart's frame, per facing.
const FRAMES: Record<KioskFacing, { map: (x: number, z: number, u: number, v: number) => [number, number]; normal: [number, number]; sign: 1 | -1 | 'x+' | 'x-'; yaw: number }> = {
  '+z': { map: (x, z, u, v) => [x + u, z + v], normal: [0, 1], sign: 1, yaw: 0 },
  '-z': { map: (x, z, u, v) => [x - u, z - v], normal: [0, -1], sign: -1, yaw: Math.PI },
  '+x': { map: (x, z, u, v) => [x + v, z - u], normal: [1, 0], sign: 'x+', yaw: Math.PI / 2 },
  '-x': { map: (x, z, u, v) => [x - v, z + u], normal: [-1, 0], sign: 'x-', yaw: -Math.PI / 2 },
};

const railHeight = .17;
const star = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void => {
  ctx.fillStyle = '#e65368';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const r = i % 2 ? radius * .45 : radius;
    ctx.lineTo(x + r * Math.sin(angle), y - r * Math.cos(angle));
  }
  ctx.fill();
};

const nameOf = (id: string): string => productOf(id)?.name ?? kiosk.bubbleWrap.name;

interface SharedKioskAssets {
  sticker: THREE.CanvasTexture;
  sideShutterMap: THREE.CanvasTexture;
  shutterMapFor: (text: string) => THREE.CanvasTexture;
  liveRig: THREE.Group;
  labelsMesh: THREE.Mesh;
  drawLabels: (stock: string[], prices: number[], state: string) => void;
  displays: Record<string, THREE.Object3D>[];
  kevin: ReturnType<typeof buildKevin>;
  bubble: ReturnType<typeof buildSpeechBubble>;
  beacon: ReturnType<typeof createBeacon>;
  owner: unknown;
}

// Per-map shared assets & single active Kevin rig (only one of the 5 kiosk sites is live at a time).
const sharedByKit = new WeakMap<object, SharedKioskAssets>();

function cropPlaneTopUV(geometry: THREE.PlaneGeometry, remaining: number): void {
  const uv = geometry.attributes.uv;
  uv.setY(0, remaining);
  uv.setY(1, remaining);
  uv.setY(2, 0);
  uv.setY(3, 0);
  uv.needsUpdate = true;
}

function getSharedKioskAssets(kit: KioskMapKit): SharedKioskAssets {
  let assets = sharedByKit.get(kit);
  if (assets) return assets;
  const { depth, height, slotSpacing, productY } = kiosk.cart;
  const front = depth / 2;
  const back = -depth / 2;
  const slotU = (index: number) => (index - (kiosk.slots.length - 1) / 2) * slotSpacing;

  const sticker = cartPrint(256, 62, (c, w, h) => {
    c.fillStyle = '#fffaf1';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#b82b36';
    c.lineWidth = 4;
    c.strokeRect(4, 4, w - 8, h - 8);
    drawType(c, 'NO REFUNDS', w / 2, h / 2, { role: 'wayfinding', size: 43, fill: '#b82b36', maxWidth: w - 22 });
  });
  const sideShutterMap = cartPrint(256, 512, paintShutterSlats);
  const shutterCache = new Map<string, THREE.CanvasTexture>();
  const shutterMapFor = (text: string): THREE.CanvasTexture => {
    let tex = shutterCache.get(text);
    if (!tex) {
      tex = cartPrint(1024, 512, (ctx, w, h) => paintShutter(ctx, w, h, text));
      shutterCache.set(text, tex);
    }
    return tex;
  };

  // Single live actor rig (Kevin, 6 product displays, price labels strip, speech bubble, beacon) in cart-local space.
  // Parented to kit.group once and positioned at whichever site is currently live.
  const liveRig = new THREE.Group();
  liveRig.name = 'kevin_live_rig';
  liveRig.userData.dynamic = true;
  liveRig.visible = false;
  kit.group.add(liveRig);

  const labelsCanvas = document.createElement('canvas');
  labelsCanvas.width = kiosk.slots.length * 198;
  labelsCanvas.height = 96;
  const labelsCtx = labelsCanvas.getContext('2d')!;
  const labelsTex = new THREE.CanvasTexture(labelsCanvas);
  labelsTex.colorSpace = THREE.SRGBColorSpace;
  const labelsMesh = new THREE.Mesh(new THREE.PlaneGeometry(kiosk.slots.length * slotSpacing, railHeight), printedMaterial(labelsTex));
  labelsMesh.name = 'kevin_labels';
  labelsMesh.position.set(0, productY, front + .025);
  liveRig.add(labelsMesh);

  const displayScale = kiosk.slots.length > 3 ? 0.78 : 1;
  const displays = kiosk.slots.map((choices, index) => Object.fromEntries(choices.map((id) => {
    const model = buildProductDisplay(id, kit.mat);
    model.position.set(slotU(index), height + .104, .17);
    model.scale.setScalar(displayScale);
    model.visible = false;
    liveRig.add(model);
    return [id, model];
  })));

  const kevin = buildKevin(kit.mat);
  kevin.group.position.set(0, 0, back + .23);
  liveRig.add(kevin.group);

  const bubble = buildSpeechBubble();
  bubble.sprite.position.set(0, 2.18, front + .115);
  liveRig.add(bubble.sprite);

  const beacon = createBeacon({ color: look.beacons.kevin, ring: false, base: 1.95 });
  beacon.root.visible = false;
  liveRig.add(beacon.root);
  // liveRig sits at the origin (inside hallway) when room culling tags the map; keep it off any room layer so Kevin stays visible everywhere.
  liveRig.traverse((o) => {
    const obj = o as THREE.Object3D & { isMesh?: boolean; isSprite?: boolean; isPoints?: boolean; isLine?: boolean };
    if (obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) o.userData.alwaysVisible = true;
  });

  function drawLabels(stock: string[], prices: number[], state: string): void {
    const cell = labelsCanvas.width / kiosk.slots.length;
    labelsCtx.fillStyle = '#fff4dd';
    labelsCtx.fillRect(0, 0, labelsCanvas.width, labelsCanvas.height);
    stock.forEach((id, index) => {
      const x = (index + .5) * cell;
      if (index) {
        labelsCtx.fillStyle = '#999994';
        labelsCtx.fillRect(index * cell - 2, 0, 4, labelsCanvas.height);
      }
      drawType(labelsCtx, nameOf(id), x, 23, { role: 'cinemaBody', tracking: .015, size: 30, fill: '#382832', maxWidth: cell - 16 });
      const fill = prices[index] < economy.kiosk[id as keyof typeof economy.kiosk] ? '#b32532' : '#382832';
      drawType(labelsCtx, String(prices[index] ?? ''), x, 64, { role: 'wayfinding', tracking: .02, size: 48, fill, maxWidth: cell - 60 });
      if (id === state) {
        star(labelsCtx, x - cell / 2 + 23, 64, 13);
        labelsCtx.fillRect(x - cell / 2 + 6, labelsCanvas.height - 6, cell - 12, 6);
      }
    });
    labelsTex.needsUpdate = true;
  }

  assets = {
    sticker,
    sideShutterMap,
    shutterMapFor,
    liveRig,
    labelsMesh,
    drawLabels,
    displays,
    kevin,
    bubble,
    beacon,
    owner: null,
  };
  sharedByKit.set(kit, assets);
  return assets;
}

interface DressCartOptions {
  kit: KioskMapKit;
  box: (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, material: THREE.Material, options?: { collide?: boolean }) => THREE.Mesh;
  point: (u: number, y: number, v: number) => THREE.Vector3;
  yaw: number;
  half: number;
  front: number;
  back: number;
  height: number;
  slotSpacing: number;
  sticker: THREE.CanvasTexture;
}

function dressCart({ kit, box, point, yaw, half, front, back, height, slotSpacing, sticker }: DressCartOptions) {
  const { roofY, width, depth } = kiosk.cart;
  const cream = kit.mat(0xf2e4c8), teal = kit.mat(0x146b70), coral = kit.mat(0xe65368);
  const chrome = kit.mat(0xb9bcbc, { metalness: .35 }), dark = kit.mat(0x382832);
  const art = cartArtwork();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, u: number, y: number, v: number, angle = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(point(u, y, v));
    mesh.rotation.y = yaw + angle;
    kit.group.add(mesh);
    return mesh;
  };
  const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material) => box(x0, y0, z0, x1, y1, z1, mat, { collide: false });
  // Three builds the rounded shell from a unit cube. Keep its reported dimensions
  // in sync with the final vertices for tools that inspect flat faces.
  function shell(width: number, height: number, depth: number, radius: number) {
    const geometry = new RoundedBoxGeometry(width, height, depth, 1, radius);
    Object.assign(geometry.parameters, { width, height, depth });
    return geometry;
  }
  const rounded = (w: number, h: number, d: number, r: number, mat: THREE.Material, y: number) => add(shell(w, h, d, r), mat, 0, y, 0);
  const decal = (map: THREE.CanvasTexture, w: number, h: number, u: number, y: number, v: number, angle = 0) =>
    add(new THREE.PlaneGeometry(w, h), printedMaterial(map, { alphaTest: .5 }), u, y, v, angle);

  // Laminate cabinet, continuous wraparound stripes, kick plate and inset casters.
  rounded(width, height - .19, depth, .055, cream, (height + .11) / 2).name = 'kevin_cart';
  rounded(width - .12, .09, depth - .1, .025, dark, .125);
  rounded(width + .012, .115, depth + .012, .048, teal, .39);
  rounded(width + .016, .045, depth + .016, .02, coral, .49);
  rounded(width + .04, .056, depth + .04, .023, chrome, height - .036);
  rounded(width + .06, .048, depth + .06, .02, cream, height + .006).name = 'kevin_countertop';
  for (const side of [-1, 1]) {
    const x = side * (half - .085);
    for (const v of [-.22, .22]) {
      const wheel = new THREE.CylinderGeometry(.065, .065, .07, 12);
      add(wheel.rotateZ(Math.PI / 2), dark, x * .92, .065, v);
      block(x * .92 - .046, .058, v - .035, x * .92 + .046, .13, v + .035, chrome);
    }
    block(x - .073, height + .03, back, x + .073, roofY, back + .154, teal);
    block(x - .04, height + .03, back + .154, x + .04, roofY, back + .168, chrome);
    decal(art.badge, .59, .59, side * (half + .015), .582, 0, side * Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const y = .65 + i * .048;
      block(x * .84 - .11, y, back - .009, x * .84 + .11, y + .02, back, dark);
    }
  }
  decal(art.badge, .36, .36, 0, .446, front + .016);
  decal(art.badge, .55, .55, 0, .5, back - .016, Math.PI);

  // Low lightbox canopy. The rear gets the same wordmark for approaches from the other aisle.
  rounded(width + .14, .13, depth + .13, .06, teal, roofY + .025);
  rounded(width + .15, .036, depth + .14, .015, coral, roofY + .04);
  const head = add(shell(width + .12, .49, .19, .085), teal, 0, roofY + .31, front - .028);
  head.name = 'kevin_lightbox';
  const logo = decal(art.header, 2.13, .394, 0, roofY + .31, front + .074);
  add(logo.geometry, logo.material, 0, roofY + .31, front - .13, Math.PI);

  // Framed stock board. Keep the space behind his head clear.
  block(-.94, height + .03, back, .94, roofY - .04, back + .047, cream);
  block(-.94, 1.235, back + .047, .94, 2.19, back + .06, kit.mat(0xd0bb97));
  for (const x of [-.76, -.51, .5, .75]) {
    for (const y of [1.53, 1.88]) {
      if (x < 0 && y > 1.6) continue;
      block(x - .09, y, -.31, x + .09, y + .24, -.285, cream);
      block(x - .09, y + .18, -.285, x + .09, y + .24, -.272, y > 1.6 ? coral : teal);
      block(x - .056, y + .025, -.285, x + .056, y + .15, -.225, Math.abs(x) > .6 ? coral : teal);
      block(x - .009, y + .203, -.318, x + .009, y + .223, -.25, chrome);
    }
  }
  block(-.814, 1.803, -.31, -.45, 2.225, -.27, dark);
  decal(art.award, .334, .39, -.632, 2.014, -.263);

  // A chunky register with receipt roll, keypad and a crooked policy sticker.
  block(.53, height + .03, -.29, .91, 1.19, -.018, dark);
  block(.55, 1.19, -.28, .89, 1.34, -.046, cream);
  block(.58, 1.237, -.046, .86, 1.311, -.035, dark);
  for (let i = 0; i < 4; i++) {
    const x = .58 + i * .048;
    block(x, 1.34, -.14, x + .035, 1.355, -.09, i === 3 ? coral : dark);
  }
  add(new THREE.CylinderGeometry(.05, .05, .115, 12).rotateZ(Math.PI / 2), cream, .68, 1.374, -.21);
  decal(sticker, .26, .064, .715, 1.271, -.026).rotation.z = -.07;
  // Empty business card holder and pocket calculator.
  block(-.88, 1.08, -.205, -.65, 1.155, -.19, chrome);
  block(-.88, 1.08, -.19, -.65, 1.109, -.125, teal);
  block(-.6, 1.08, -.19, -.46, 1.104, -.025, dark);
  block(-.59, 1.104, -.183, -.47, 1.11, -.15, chrome);
  for (let i = 0; i < 3; i++) {
    const z = -.14 + i * .037;
    block(-.588, 1.104, z, -.472, 1.112, z + .024, cream);
  }
  // Three trays with a pair of products apiece.
  const lights = new THREE.MeshBasicMaterial();
  for (const u of [-2 * slotSpacing, 0, 2 * slotSpacing]) {
    const r = slotSpacing - .012;
    block(u - r, height + .03, .008, u + r, height + .097, front, teal);
    block(u - r + .015, height + .097, .024, u + r - .015, height + .104, front - .016, dark);
    block(u - r, roofY - .064, .056, u + r, roofY - .04, .19, lights);
  }
  const railY = kiosk.cart.productY;
  const edge = kiosk.slots.length * slotSpacing / 2;
  block(-edge - .012, railY - .104, front, edge + .012, railY + .104, front + .017, chrome);
  for (const side of [-1, 1]) {
    const y = railY + side * (railHeight / 2 + .009);
    block(-edge, y - .009, front + .017, edge, y + .009, front + .033, chrome);
  }
  block(-1.035, height + .03, front + .031, 1.035, height + .123, front + .04, teal);
  return { lights, logo: logo.material };
}

export function buildKioskCart(kit: KioskMapKit, site: KioskSite) {
  const frame = FRAMES[site.faces];
  if (!frame) throw new Error(`kiosk site "${site.id}": faces must be one of ${Object.keys(FRAMES).join(', ')}`);
  const { width, depth, height, slotSpacing, signWidth, productY } = kiosk.cart;
  const fy = site.floorY ?? 0;
  const at = (u: number, v: number) => frame.map(site.x, site.z, u, v);
  const point = (u: number, y: number, v: number) => { const [x, z] = at(u, v); return new THREE.Vector3(x, fy + y, z); };
  // An axis-aligned box from two corners in the cart's frame.
  const box = (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, material: THREE.Material, options?: { collide?: boolean }) => {
    const [ax, az] = at(u0, v0);
    const [bx, bz] = at(u1, v1);
    return kit.box(Math.min(ax, bx), fy + y0, Math.min(az, bz), Math.max(ax, bx), fy + y1, Math.max(az, bz), material, options);
  };
  const front = depth / 2;
  const back = -depth / 2;
  const half = width / 2;

  // The full footprint remains solid to the roof, including the open counter.
  {
    const [ax, az] = at(-half, back), [bx, bz] = at(half, front);
    Object.assign(
      kit.addCollider(Math.min(ax, bx), fy, Math.min(az, bz), Math.max(ax, bx), fy + kiosk.cart.roofY + kiosk.cart.roofThickness, Math.max(az, bz)),
      { kioskCart: site.id },
    ); // (tagged: tests/showpieces.test.js knowingly lets a cart hide a display, see there)
  }
  const shared = getSharedKioskAssets(kit);
  const trim = dressCart({ kit, box, point, yaw: frame.yaw, half, front, back, height, slotSpacing, sticker: shared.sticker });
  const slotU = (index: number) => (index - (kiosk.slots.length - 1) / 2) * slotSpacing;
  const slots = kiosk.slots.map((_, index) => ({ position: point(slotU(index), height + .1, front + .09) }));

  const rig = new THREE.Group();
  rig.name = `kevin_rig_${site.id}`;
  rig.userData.dynamic = true;
  kit.group.add(rig);
  const productIds = kiosk.slots.flat();
  const notices = Object.fromEntries([
    ['closed', 'OPENS ROUND TWO'],
    ['hiding', 'TEMPORARILY TERRIFIED'],
    ...productIds.map((id) => [id, `KEVIN'S PICK · ${nameOf(id)}`]),
  ]);
  let awayCount = 0; // each time this cart is left, its notice is the next of kiosk.lid.notices
  const noticeFor = (state: string) => (state === 'away' ? kiosk.lid.notices[awayCount % kiosk.lid.notices.length] : notices[state]);
  // The header notice strip on each cart (repainted only when this cart's state changes).
  const noticeCanvas = document.createElement('canvas');
  noticeCanvas.width = 768;
  noticeCanvas.height = 50;
  const noticeCtx = noticeCanvas.getContext('2d')!;
  const noticeTex = new THREE.CanvasTexture(noticeCanvas);
  noticeTex.colorSpace = THREE.SRGBColorSpace;
  const noticeMesh = new THREE.Mesh(new THREE.PlaneGeometry(signWidth + .1, .092), printedMaterial(noticeTex));
  noticeMesh.name = 'kevin_notice';
  noticeMesh.position.copy(point(0, height + .078, front + .05));
  noticeMesh.rotation.y = frame.yaw;
  rig.add(noticeMesh);

  // Crop the shutter UVs at the top as it rolls into the canopy, keeping slats the same size while sharing textures.
  const shutterHeight = kiosk.cart.roofY - .04 - height - .125;
  const shutterFront = front + .042;
  const sideBack = back + .154;
  const sideSpan = shutterFront - sideBack;
  const sideCenterV = (sideBack + shutterFront) / 2;
  const shutterMat = new THREE.MeshStandardMaterial({ map: shared.shutterMapFor('OPENS ROUND TWO'), roughness: .52, metalness: .35, side: THREE.DoubleSide });
  const shutterGeo = new THREE.PlaneGeometry(width, shutterHeight);
  const shutter = new THREE.Mesh(shutterGeo, shutterMat);
  shutter.name = 'kevin_lid';
  shutter.rotation.y = frame.yaw;
  rig.add(shutter);
  const sideShutterMat = new THREE.MeshStandardMaterial({ map: shared.sideShutterMap, roughness: .52, metalness: .35, side: THREE.DoubleSide });
  const sideShutters = [-1, 1].map((side) => {
    const geo = new THREE.PlaneGeometry(sideSpan, shutterHeight);
    const mesh = new THREE.Mesh(geo, sideShutterMat);
    mesh.name = 'kevin_lid_side';
    mesh.rotation.y = frame.yaw + side * Math.PI / 2;
    rig.add(mesh);
    return { side, mesh, geo };
  });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.34, .036, .045), kit.mat(0xb9bcbc));
  handle.rotation.y = frame.yaw;
  rig.add(handle);
  function rollShutter(open: number): void {
    const remaining = 1 - open;
    shutter.visible = remaining > 0;
    handle.visible = remaining > .07;
    shutter.scale.y = remaining;
    cropPlaneTopUV(shutterGeo, remaining);
    const top = kiosk.cart.roofY - .04;
    const midY = top - shutterHeight * remaining / 2;
    shutter.position.copy(point(0, midY, shutterFront));
    handle.position.copy(point(0, top - shutterHeight * remaining + .04, front + .064));
    for (const { side, mesh, geo } of sideShutters) {
      mesh.visible = remaining > 0;
      mesh.scale.y = remaining;
      cropPlaneTopUV(geo, remaining);
      mesh.position.copy(point(side * half, midY, sideCenterV));
    }
  }
  rollShutter(0);

  const stand = point(0, 0, back + .23);
  let shown: string | undefined;
  let shownStock = '';
  let products = kiosk.slots.map((choices) => choices[0]);
  let shutterOpen = 0; // 0 = shut over the counter, 1 = rolled into the canopy (animate eases it)
  const here = () => shown !== undefined && shown !== 'closed' && shown !== 'away';
  const facing = new THREE.Vector3(frame.normal[0], 0, frame.normal[1]);
  const toViewer = new THREE.Vector3();
  const cartApi = {
    position: point(0, height + .1, front + .09),
    stand,
    normal: facing.clone(),
    slots,
    show(state: string, stock: string[] | null = null, prices: number[] = []) {
      const key = stock ? stock.join() + '/' + prices.join() : shownStock;
      if (state === shown && key === shownStock) return;
      const wasHere = here();
      if (state === 'away' && wasHere) awayCount++; // (he's just left: the next notice)
      shown = state;
      const isHere = here();
      if (isHere) {
        shared.owner = cartApi;
        shared.liveRig.position.set(site.x, fy, site.z);
        shared.liveRig.rotation.y = frame.yaw;
        shared.liveRig.visible = true;
        shared.labelsMesh.visible = true;
        shared.beacon.root.visible = true;
      } else if (shared.owner === cartApi) {
        shared.labelsMesh.visible = false;
        shared.beacon.root.visible = false;
        shared.bubble.hide();
        shared.liveRig.visible = false;
        shared.owner = null;
      }
      if (stock) {
        shownStock = key;
        products = [...stock];
        if (isHere) shared.drawLabels(stock, prices, state);
      }
      const text = noticeFor(state);
      const scared = state === 'hiding';
      const logoMat = trim.logo as THREE.MeshLambertMaterial;
      trim.lights.color.set(scared ? 0xffae28 : isHere ? 0xffefbf : 0x807973);
      logoMat.color.set(isHere ? 0xffffff : 0xb5ada5);
      logoMat.emissiveIntensity = isHere ? look.print.glow : 0.08;
      noticeCtx.fillStyle = scared ? '#ffae28' : '#10585c';
      noticeCtx.fillRect(0, 0, noticeCanvas.width, noticeCanvas.height);
      drawType(noticeCtx, isHere ? text : 'KIOSK KEVIN   ·   EST. 1986', noticeCanvas.width / 2, noticeCanvas.height / 2,
        { role: 'wayfinding', size: 40, tracking: isHere ? .065 : .13,
          fill: scared ? '#382832' : '#fff3d9', maxWidth: noticeCanvas.width - 110 });
      if (isHere && !scared) star(noticeCtx, 31, 25, 18);
      noticeTex.needsUpdate = true;
      if (!isHere) {
        shutterMat.map = shared.shutterMapFor(text);
        shutterMat.needsUpdate = true;
      }
    },
    say(line: string) {
      if (here() && shared.owner === cartApi) shared.bubble.say(line);
    },
    animate(dt: number, time: number, viewer: { x: number; z: number } | null = null) {
      // The shutter rolls up once he's here (he springs up as it clears the counter) and shuts once he's gone.
      const isHere = here();
      const was = shutterOpen;
      shutterOpen = THREE.MathUtils.clamp(shutterOpen + (isHere ? dt : -dt) / kiosk.lid.seconds, 0, 1);
      if (was < .5 && shutterOpen >= .5 && shared.owner === cartApi) shared.kevin.popUp();
      if (was !== shutterOpen) {
        rollShutter(shutterOpen * shutterOpen * (3 - 2 * shutterOpen));
        if (isHere) {
          const lit = shutterOpen >= .25;
          const logoMat = trim.logo as THREE.MeshLambertMaterial;
          logoMat.color.set(lit ? 0xffffff : 0xb5ada5);
          logoMat.emissiveIntensity = lit ? look.print.glow : 0.08;
        }
      }
      if (shared.owner !== cartApi) return;
      const goods = shutterOpen > .35;
      shared.displays.forEach((models, index) => {
        for (const [id, model] of Object.entries(models)) model.visible = goods && products[index] === id;
      });
      const demo = shared.displays.find((models) => models.sentry)?.sentry;
      if (demo?.visible) demo.userData.spinner.rotation.y += dt * 9; // (the demo unit spins on the counter)
      // Kevin: gone until the shutter is half open, ducked while hiding, otherwise turned to the viewer.
      let lookAngle = null;
      if (viewer) {
        toViewer.set(viewer.x - stand.x, 0, viewer.z - stand.z);
        // (the angle from his front to the viewer, positive to his left: a turn about +y)
        if (toViewer.lengthSq() > 1e-4) lookAngle = Math.atan2(facing.z * toViewer.x - facing.x * toViewer.z, facing.dot(toViewer));
      }
      shared.kevin.animate(dt, time, { mode: shutterOpen < .5 ? 'gone' : shown === 'hiding' ? 'hiding' : 'open', talking: shared.bubble.talking, look: lookAngle });
      shared.bubble.animate(dt);
    },
  };
  return cartApi;
}
