// =============================================================================
// KIOSK KEVIN'S CARTS (one per site in config/kiosk.js `sites`; game/features/kiosk.js keeps ONE live).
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
import { cartArtwork, cartPrint, paintShutter, paintShutterSlats } from './kioskArt.js';
import { kiosk, productOf } from '../../config/kiosk.js';
import { economy } from '../../config/economy.js';
import { look } from '../../config/look.js';
import { createBeacon } from '../../fx/beacon.js';
import { drawType } from '../../world/typeKit.js';
import { printedMaterial } from '../../world/mapKit.js';
import { buildProductDisplay } from '../../world/kioskProducts.js';
import { buildKevin, buildSpeechBubble } from './kioskKevin.js';

// World x/z from the cart's frame, per facing.
const FRAMES = {
  '+z': { map: (x, z, u, v) => [x + u, z + v], normal: [0, 1], sign: 1, yaw: 0 },
  '-z': { map: (x, z, u, v) => [x - u, z - v], normal: [0, -1], sign: -1, yaw: Math.PI },
  '+x': { map: (x, z, u, v) => [x + v, z - u], normal: [1, 0], sign: 'x+', yaw: Math.PI / 2 },
  '-x': { map: (x, z, u, v) => [x - v, z + u], normal: [-1, 0], sign: 'x-', yaw: -Math.PI / 2 },
};

const railHeight = .17;
const star = (ctx, x, y, radius) => {
  ctx.fillStyle = '#e65368';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const r = i % 2 ? radius * .45 : radius;
    ctx.lineTo(x + r * Math.sin(angle), y - r * Math.cos(angle));
  }
  ctx.fill();
};

const nameOf = (id) => productOf(id)?.name ?? kiosk.bubbleWrap.name;

function dressCart({ kit, box, point, yaw, half, front, back, height, slotSpacing }) {
  const { roofY, width, depth } = kiosk.cart;
  const cream = kit.mat(0xf2e4c8), teal = kit.mat(0x146b70), coral = kit.mat(0xe65368);
  const chrome = kit.mat(0xb9bcbc, { metalness: .35 }), dark = kit.mat(0x382832);
  const art = cartArtwork();
  const add = (geometry, material, u, y, v, angle = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(point(u, y, v));
    mesh.rotation.y = yaw + angle;
    kit.group.add(mesh);
    return mesh;
  };
  const block = (x0, y0, z0, x1, y1, z1, mat) => box(x0, y0, z0, x1, y1, z1, mat, { collide: false });
  // Three builds the rounded shell from a unit cube. Keep its reported dimensions
  // in sync with the final vertices for tools that inspect flat faces.
  function shell(width, height, depth, radius) {
    const geometry = new RoundedBoxGeometry(width, height, depth, 1, radius);
    Object.assign(geometry.parameters, { width, height, depth });
    return geometry;
  }
  const rounded = (w, h, d, r, mat, y) => add(shell(w, h, d, r), mat, 0, y, 0);
  const decal = (map, w, h, u, y, v, angle = 0) =>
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
  const sticker = cartPrint(256, 62, (c, w, h) => {
    c.fillStyle = '#fffaf1';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#b82b36';
    c.lineWidth = 4;
    c.strokeRect(4, 4, w - 8, h - 8);
    drawType(c, 'NO REFUNDS', w / 2, h / 2, { role: 'wayfinding', size: 43, fill: '#b82b36', maxWidth: w - 22 });
  });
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

export function buildKioskCart(kit, site) {
  const frame = FRAMES[site.faces];
  if (!frame) throw new Error(`kiosk site "${site.id}": faces must be one of ${Object.keys(FRAMES).join(', ')}`);
  const { width, depth, height, slotSpacing, signWidth, productY } = kiosk.cart;
  const fy = site.floorY ?? 0;
  const at = (u, v) => frame.map(site.x, site.z, u, v);
  const point = (u, y, v) => { const [x, z] = at(u, v); return new THREE.Vector3(x, fy + y, z); };
  // An axis-aligned box from two corners in the cart's frame.
  const box = (u0, y0, v0, u1, y1, v1, material, options) => {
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
    kit.addCollider(Math.min(ax, bx), fy, Math.min(az, bz), Math.max(ax, bx), fy + kiosk.cart.roofY + kiosk.cart.roofThickness, Math.max(az, bz))
      .kioskCart = site.id; // (tagged: tests/showpieces.test.js knowingly lets a cart hide a display, see there)
  }
  const trim = dressCart({ kit, box, point, yaw: frame.yaw, half, front, back, height, slotSpacing });
  const slotU = (index) => (index - (kiosk.slots.length - 1) / 2) * slotSpacing;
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
  const noticeFor = (state) => (state === 'away' ? kiosk.lid.notices[awayCount % kiosk.lid.notices.length] : notices[state]);
  // A canvas strip on the front (the notice above the counter, and the product labels: they change with the round).
  const strip = (name, w, h, pixels, y) => {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = name === 'kevin_labels' ? 96 : 50;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), printedMaterial(texture));
    mesh.name = name;
    mesh.position.copy(point(0, y, front + (name === "kevin_notice" ? .05 : .025)));
    mesh.rotation.y = frame.yaw;
    rig.add(mesh);
    return { canvas, ctx, texture, mesh };
  };
  const notice = strip('kevin_notice', signWidth + .1, .092, 768, height + .078);
  const labelsWidth = kiosk.slots.length * slotSpacing;
  const labels = strip('kevin_labels', labelsWidth, railHeight, kiosk.slots.length * 198, productY);
  function drawLabels(stock, prices, state) {
    const { canvas, ctx, texture } = labels;
    const cell = canvas.width / kiosk.slots.length;
    ctx.fillStyle = '#fff4dd';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    stock.forEach((id, index) => {
      const x = (index + .5) * cell;
      if (index) {
        ctx.fillStyle = '#999994';
        ctx.fillRect(index * cell - 2, 0, 4, canvas.height);
      }
      drawType(ctx, nameOf(id), x, 23, { role: 'cinemaBody', tracking: .015, size: 30, fill: '#382832', maxWidth: cell - 16 });
      const fill = prices[index] < economy.kiosk[id] ? '#b32532' : '#382832';
      drawType(ctx, prices[index] ?? '', x, 64, { role: 'wayfinding', tracking: .02, size: 48, fill, maxWidth: cell - 60 });
      if (id === state) {
        star(ctx, x - cell / 2 + 23, 64, 13);
        ctx.fillRect(x - cell / 2 + 6, canvas.height - 6, cell - 12, 6);
      }
    });
    texture.needsUpdate = true;
  }

  // The products on the counter: one model per product a slot can sell, the round's one shown (and only while the shutter is up).
  const displayScale = kiosk.slots.length > 3 ? 0.78 : 1;
  const displays = kiosk.slots.map((choices, index) => Object.fromEntries(choices.map((id) => {
    const model = buildProductDisplay(id, kit.mat);
    model.position.copy(point(slotU(index), height + .104, .17));
    model.scale.setScalar(displayScale);
    model.rotation.y = frame.yaw;
    model.visible = false;
    rig.add(model);
    return [id, model];
  })));

  // Crop the shutter texture at the top as it rolls into the canopy, keeping the slats the same size.
  const shutterHeight = kiosk.cart.roofY - .04 - height - .125;
  const shutterFront = front + .042;
  const sideBack = back + .154;
  const sideSpan = shutterFront - sideBack;
  const sideCenterV = (sideBack + shutterFront) / 2;
  const shutterMap = cartPrint(1024, 512, () => {});
  const sideShutterMap = cartPrint(256, 512, paintShutterSlats);
  const shutter = new THREE.Mesh(new THREE.PlaneGeometry(width, shutterHeight),
    new THREE.MeshStandardMaterial({ map: shutterMap, roughness: .52, metalness: .35, side: THREE.DoubleSide }));
  shutter.name = 'kevin_lid';
  shutter.rotation.y = frame.yaw;
  rig.add(shutter);
  const sideShutters = [-1, 1].map((side) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sideSpan, shutterHeight),
      new THREE.MeshStandardMaterial({ map: sideShutterMap, roughness: .52, metalness: .35, side: THREE.DoubleSide }));
    mesh.name = 'kevin_lid_side';
    mesh.rotation.y = frame.yaw + side * Math.PI / 2;
    rig.add(mesh);
    return { side, mesh };
  });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.34, .036, .045), kit.mat(0xb9bcbc));
  handle.rotation.y = frame.yaw;
  rig.add(handle);
  function rollShutter(open) {
    const remaining = 1 - open;
    shutter.visible = remaining > 0;
    handle.visible = remaining > .07;
    shutter.scale.y = shutterMap.repeat.y = sideShutterMap.repeat.y = remaining;
    const top = kiosk.cart.roofY - .04;
    const midY = top - shutterHeight * remaining / 2;
    shutter.position.copy(point(0, midY, shutterFront));
    handle.position.copy(point(0, top - shutterHeight * remaining + .04, front + .064));
    for (const { side, mesh } of sideShutters) {
      mesh.visible = remaining > 0;
      mesh.scale.y = remaining;
      mesh.position.copy(point(side * half, midY, sideCenterV));
    }
  }
  rollShutter(0);

  // Kevin himself (mall/kioskKevin.js) on his stand point, facing out of the front, and the bubble over his head.
  const stand = point(0, 0, back + .23);
  const kevin = buildKevin(kit.mat);
  kevin.group.position.copy(stand);
  kevin.group.rotation.y = frame.yaw;
  rig.add(kevin.group);
  const bubble = buildSpeechBubble();
  bubble.sprite.position.copy(point(0, 2.18, front + .115));
  rig.add(bubble.sprite);
  // While Kevin is at this cart, a light column rises over it (fx/beacon.js), so the open cart reads across a room.
  const beacon = createBeacon({ color: look.beacons.kevin, ring: false, base: 1.95 });
  beacon.root.position.copy(point(0, 0, 0));
  beacon.root.visible = false;
  rig.add(beacon.root);

  let shown;
  let shownStock = '';
  let products = kiosk.slots.map((choices) => choices[0]);
  let shutterOpen = 0; // 0 = shut over the counter, 1 = rolled into the canopy (animate eases it)
  const here = () => shown !== undefined && shown !== 'closed' && shown !== 'away';
  const facing = new THREE.Vector3(frame.normal[0], 0, frame.normal[1]);
  const toViewer = new THREE.Vector3();
  return {
    position: point(0, height + .1, front + .09),
    stand,
    normal: facing.clone(),
    slots,
    show(state, stock = null, prices = []) {
      const key = stock ? stock.join() + '/' + prices.join() : shownStock;
      if (state === shown && key === shownStock) return;
      if (stock) {
        shownStock = key;
        products = [...stock];
        drawLabels(stock, prices, state);
      }
      if (state === 'away' && here()) awayCount++; // (he's just left: the next notice)
      shown = state;
      const text = noticeFor(state);
      const { canvas, ctx, texture } = notice;
      const scared = state === 'hiding';
      trim.lights.color.set(scared ? 0xffae28 : here() ? 0xffefbf : 0x807973);
      trim.logo.color.set(here() ? 0xffffff : 0xb5ada5);
      trim.logo.emissiveIntensity = here() ? look.print.glow : 0.08;
      labels.mesh.visible = here();
      ctx.fillStyle = scared ? '#ffae28' : '#10585c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawType(ctx, here() ? text : 'KIOSK KEVIN   ·   EST. 1986', canvas.width / 2, canvas.height / 2,
        { role: 'wayfinding', size: 40, tracking: here() ? .065 : .13,
          fill: scared ? '#382832' : '#fff3d9', maxWidth: canvas.width - 110 });
      if (here() && !scared) star(ctx, 31, 25, 18);
      texture.needsUpdate = true;
      if (!here()) {
        paintShutter(shutterMap.image.getContext('2d'), 1024, 512, text);
        shutterMap.needsUpdate = true;
        bubble.hide();
      }
      beacon.root.visible = here();
    },
    say(line) {
      if (here()) bubble.say(line);
    },
    animate(dt, time, viewer = null) {
      // The shutter rolls up once he's here (he springs up as it clears the counter) and shuts once he's gone.
      const was = shutterOpen;
      shutterOpen = THREE.MathUtils.clamp(shutterOpen + (here() ? dt : -dt) / kiosk.lid.seconds, 0, 1);
      if (was < .5 && shutterOpen >= .5) kevin.popUp();
      if (was !== shutterOpen) {
        rollShutter(shutterOpen * shutterOpen * (3 - 2 * shutterOpen));
        if (here()) {
          const lit = shutterOpen >= .25;
          trim.logo.color.set(lit ? 0xffffff : 0xb5ada5);
          trim.logo.emissiveIntensity = lit ? look.print.glow : 0.08;
        }
      }
      const goods = shutterOpen > .35;
      displays.forEach((models, index) => {
        for (const [id, model] of Object.entries(models)) model.visible = goods && products[index] === id;
      });
      const demo = displays.find((models) => models.sentry)?.sentry;
      if (demo?.visible) demo.userData.spinner.rotation.y += dt * 9; // (the demo unit spins on the counter)
      // Kevin: gone until the shutter is half open, ducked while hiding, otherwise turned to the viewer.
      let look = null;
      if (viewer) {
        toViewer.set(viewer.x - stand.x, 0, viewer.z - stand.z);
        // (the angle from his front to the viewer, positive to his left: a turn about +y)
        if (toViewer.lengthSq() > 1e-4) look = Math.atan2(facing.z * toViewer.x - facing.x * toViewer.z, facing.dot(toViewer));
      }
      kevin.animate(dt, time, { mode: shutterOpen < .5 ? 'gone' : shown === 'hiding' ? 'hiding' : 'open', talking: bubble.talking, look });
      bubble.animate(dt);
    },
  };
}
