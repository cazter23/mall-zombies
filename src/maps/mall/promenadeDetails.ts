// Fixed, map-owned upper-floor dressing. No collision, lights, purchases or timers.
// Low props sit on existing furniture; wall details stay within its capsule margin.
import * as THREE from 'three';
import { mascot } from './windowPrints.ts';
import { paintTenantSign } from '../../world/tenantSigns.ts';
import { atlasQuad, createCanvasAtlas } from '../../world/canvasAtlas.ts';
import { drawType } from '../../world/typeKit.ts';
import { printedMaterial, type createMapKit, type MapRect, type MapSignOptions } from '../../world/mapKit.ts';
import type { PromenadeShopLayout } from './promenadeShop.ts';

interface PromenadeLookKit {
  pool(x: number, y: number, z: number, w: number, d: number, facing: 1 | -1 | 'x+' | 'x-' | 'floor', color: string | number, opacity: number): unknown;
}

export interface PromenadeDetailsLayout extends PromenadeShopLayout {
  details: {
    colors: Record<string, number>;
    directory: { x: number; width: number; height: number };
    phones: { z: number[]; y: number };
    magazineRack: { x: number; width: number };
    skylight: MapRect;
    hangingSigns: { x: number; z: number; width: number; text: string; color: string }[];
    pretzel: { colors: number[]; menu: string; notice: string };
    shoe: { tickets: string[]; boxColors: number[] };
  };
  seating: {
    planterX: number;
    planterZ: number;
    landmark: { height: number; halfDepth: number };
    loungeBenches: [number, number, number, number][];
    wallBenches: [number, number][];
  };
  voids: MapRect[];
  shops: { id: string; from: number; to: number }[];
  workshop: { from: number; to: number; colors: { plum: number } };
}

export interface BuildPromenadeDetailsOptions {
  kit: ReturnType<typeof createMapKit>;
  looks: PromenadeLookKit;
  layout: PromenadeDetailsLayout;
  floorY: number;
}

export function buildPromenadeDetails({ kit, looks, layout, floorY }: BuildPromenadeDetailsOptions): THREE.Object3D[] {
  const d = layout.details, c = d.colors, r = layout.rect;
  const y = (h: number) => floorY + h;
  const made: THREE.Object3D[] = [];
  function tag<T extends THREE.Object3D>(mesh: T): T { mesh.userData.promenadeDetail = true; made.push(mesh); return mesh; }
  function box(
    name: string,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    depth: number,
    color: number,
    options: THREE.MeshStandardMaterialParameters = {},
  ): THREE.Mesh {
    return tag(kit.box(x - w / 2, y(h), z - depth / 2, x + w / 2, y(h + height), z + depth / 2,
      kit.mat(color, options), { name: `promenade_detail_${name}`, collide: false }));
  }
  function sign(
    name: string,
    text: string,
    x: number,
    h: number,
    z: number,
    width: number,
    height: number,
    facing: MapSignOptions['facing'] = -1,
    background = '#56415d',
    color = '#f2e6ce',
    font: MapSignOptions['font'] = 'wayfinding',
  ): THREE.Mesh {
    const mesh = kit.sign(text, { x, y: y(h), z, width, height, facing, background, color, font,
      tenant: name === 'pretzel_header' || name === 'workshop_wordmark' });
    mesh.name = `promenade_detail_${name}`; return tag(mesh);
  }
  function disc(name: string, radius: number, thickness: number, x: number, h: number, z: number, color: number, upright = false): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 12),
      kit.mat(color, { roughness: .4, metalness: .45 }));
    mesh.position.set(x, y(h), z); if (upright) mesh.rotation.x = Math.PI / 2;
    mesh.name = `promenade_detail_${name}`; kit.group.add(mesh); return tag(mesh);
  }

  const prints = createCanvasAtlas([
    { aspect: 1, draw: mascot(false) }, { aspect: 1, draw: mascot(true) },
    { aspect: 1, draw: (ctx, w, h) => paintTenantSign(ctx, w, h, 'CASSETTE CITY', true) },
    { aspect: 1, draw: (ctx, w, h) => paintTenantSign(ctx, w, h, 'SHOE-PER SALE', true) },
  ], { width: 1024, rowHeight: 240 });
  const stockPrint = printedMaterial(prints.texture);
  function decal(name: string, cell: number, size: number, x: number, h: number, z: number, yaw = 0): THREE.Mesh {
    const m = new THREE.Mesh(atlasQuad(size, size, prints.uv(cell)), stockPrint);
    m.position.set(x, y(h), z); m.rotation.y = yaw;
    m.name = 'promenade_detail_' + name; kit.group.add(m); return tag(m);
  }

  // Low sculptural sunburst medallion on the central landmark plinth.
  const seating = layout.seating, px = seating.planterX, pz = seating.planterZ;
  const topH = seating.landmark.height;
  disc('sun_base_ring', .38, .022, px, topH + .011, pz, c.dark);
  disc('sun_outer_ring', .34, .028, px, topH + .026, pz, c.brass);
  disc('sun_medallion', .22, .055, px, topH + .048, pz, c.brass);
  disc('sun_dome', .13, .035, px, topH + .082, pz, c.peach);
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const longRay = i % 2 === 0;
    const dist = longRay ? .34 : .29;
    const ray = box('sun_ray', px + Math.sin(angle) * dist, topH + .016,
      pz + Math.cos(angle) * (dist * 0.78), longRay ? .036 : .026, longRay ? .026 : .02, longRay ? .14 : .09, c.brass);
    ray.rotation.y = angle;
  }
  sign('landmark_plaque', 'SUNSET · FOREVER', px, .35, pz - seating.landmark.halfDepth - .018, .8, .16, -1, '#56415d', '#f2e6ce', 'hoffmanBrand');
  // Upholstered perimeter seats (east lounge AND west wall benches), brass trim, and a forgotten shopping bag.
  const allBenches = [
    ...seating.loungeBenches,
    ...seating.wallBenches.map(([x0, x1]) => [x0, r.minZ + .1, x1, r.minZ + .6]),
  ];
  for (const [x0, z0, x1, z1] of allBenches) {
    box('seat_cushion', (x0 + x1) / 2, .452, (z0 + z1) / 2, x1 - x0 - .06, .038, z1 - z0 - .06, c.plum);
    const alongX = x1 - x0 > z1 - z0;
    if (alongX) {
      box('seat_inlay', (x0 + x1) / 2, .368, z1 + .004, x1 - x0 - .08, .022, .016, c.brass);
      box('seat_inlay', (x0 + x1) / 2, .368, z0 - .004, x1 - x0 - .08, .022, .016, c.brass);
    } else {
      box('seat_inlay', x0 - .004, .368, (z0 + z1) / 2, .016, .022, z1 - z0 - .08, c.brass);
    }
  }
  box('bag', 14.15, .49, -4.17, .25, .27, .19, c.teal);
  decal('bag_stamp', 2, .21, 14.15, .625, -4.071);
  // One cassette left out of its bag, with the tape pulled loose.
  box('cassette', 13.84, .49, -4.16, .18, .024, .115, c.dark);
  box('cassette_label', 13.84, .514, -4.16, .15, .003, .072, c.cream);
  for (const x of [13.80, 13.88]) disc('cassette_reel', .019, .005, x, .519, -4.16, c.dark);
  for (const z of [-4.18, -4.13]) box('loose_tape', 13.65, .49, z, .20, .005, .01, c.dark);
  box('loose_tape', 13.55, .49, -4.155, .01, .005, .05, c.dark);
  box('bag_handle_l', 14.07, .76, -4.17, .025, .10, .025, c.cream);
  box('bag_handle_r', 14.23, .76, -4.17, .025, .10, .025, c.cream);
  box('bag_handle_top', 14.15, .85, -4.17, .18, .025, .025, c.cream);

  // Directory artwork uses the actual footprint and connection positions.
  const directory = document.createElement('canvas'); directory.width = 512; directory.height = 640;
  const ctx = directory.getContext('2d')!;
  ctx.fillStyle = '#e6d7bd'; ctx.fillRect(0, 0, 512, 640);
  ctx.fillStyle = '#56415d'; ctx.fillRect(0, 0, 512, 95);
  drawType(ctx, 'Sunset Promenade', 256, 42, { role: 'hoffmanSerif', size: 36, maxWidth: 470, fill: '#f2e6ce', baseline: 'alphabetic' });
  drawType(ctx, 'Level Two · Directory', 256, 74, { role: 'hoffmanSub', size: 21, maxWidth: 470, fill: '#f2e6ce', baseline: 'alphabetic' });
  const mx = (x: number) => 32 + (x - r.minX) / (r.maxX - r.minX) * 448;
  const mz = (z: number) => 340 - (z - r.minZ) / (r.maxZ - r.minZ) * 170;
  ctx.fillStyle = '#c4adbe'; ctx.fillRect(32, 170, 448, 170);
  for (const v of layout.voids) { ctx.fillStyle = '#f2e6ce'; ctx.fillRect(mx(v.minX), mz(v.maxZ), mx(v.maxX) - mx(v.minX), mz(v.minZ) - mz(v.maxZ)); }
  ctx.fillStyle = '#638e90'; ctx.fillRect(mx(layout.shoeStore.from), 140, mx(layout.shoeStore.to) - mx(layout.shoeStore.from), 30);
  ctx.fillStyle = '#a87973'; ctx.fillRect(mx(-3), 140, mx(3) - mx(-3), 30);
  ctx.fillStyle = '#bba16f'; ctx.fillRect(mx(4), 140, mx(10) - mx(4), 30);
  drawType(ctx, 'Shops ↑                       Atrium ↑', 256, 123, { role: 'wayfinding', size: 22, maxWidth: 440, fill: '#56415d', baseline: 'alphabetic' });
  ctx.fillStyle = '#b3545c'; ctx.beginPath(); ctx.arc(mx(d.directory.x), mz(r.minZ + .2), 8, 0, Math.PI * 2); ctx.fill();
  drawType(ctx, 'You are here', mx(d.directory.x), 380, { role: 'wayfinding', size: 22, fill: '#b3545c', baseline: 'alphabetic' });
  for (const [i, text] of ['01  Shoe-per Sale', '02  Build-a-Blaster · Workshop', '03  Pretzel Palace', '04  Grand Atrium  →', '05  ← Sunset Cinema'].entries()) {
    drawType(ctx, text, 30, 435 + i * 36, { role: 'officialBody', size: 24, maxWidth: 450, fill: '#56415d', align: 'left', baseline: 'alphabetic' });
  }
  drawType(ctx, 'East Wing · Future Expansion', 30, 622, { role: 'officialBody', size: 18, maxWidth: 450, fill: '#56415d', align: 'left', baseline: 'alphabetic' });
  const texture = new THREE.CanvasTexture(directory); texture.colorSpace = THREE.SRGBColorSpace;
  const dx = d.directory.x, dz = r.minZ + .11, dh = d.directory.height;
  box('directory_frame', dx, dh - .9, dz - .05, d.directory.width + .12, 1.92, .10, c.brass);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(d.directory.width, 1.8), printedMaterial(texture, { glow: 0.4 }));
  panel.position.set(dx, y(dh), dz + .015); panel.name = 'promenade_detail_directory'; kit.group.add(panel); tag(panel);

  // Two wall phones inside brushed-steel acoustic half-hoods (<= 0.24 m deep: east walking/spawn lane stays clear).
  const steelOpts = { roughness: .32, metalness: .62 };
  const steelCol = 0xb6c0c7;
  for (const [i, z] of d.phones.z.entries()) {
    const x = r.maxX - .06, h = d.phones.y;
    // Brushed-steel acoustic half-hood (top canopy + side privacy wings + perforated dark acoustic liner)
    box('phone_hood_top', r.maxX - .12, h + .43, z, .24, .035, .44, steelCol, steelOpts);
    box('phone_hood_back', r.maxX - .015, h - .42, z, .03, .88, .44, steelCol, steelOpts);
    for (const side of [-1, 1]) {
      box('phone_hood_wing', r.maxX - .12, h - .26, z + side * .205, .24, .70, .03, steelCol, steelOpts);
      box('phone_hood_liner', r.maxX - .11, h - .22, z + side * .185, .20, .62, .014, c.dark);
    }
    box('phone_shelf', r.maxX - .11, h - .42, z, .22, .03, .42, steelCol, steelOpts);
    box('phone_case', x, h - .34, z, .11, .72, .32, c.plum);
    box('phone_face', x - .062, h - .22, z, .018, .44, .25, c.brass);
    box('receiver', x - .085, h - .16, z - .075, .035, .30, .06, c.dark);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) box('phone_key', x - .085, h - .11 + row * .048,
      z + col * .042 - .015, .018, .026, .026, c.cream);
    for (let j = 0; j < 6; j++) box('phone_cord', x - .085, h - .27 - j * .022, z - .07 + (j % 2) * .014, .018, .022, .018, c.dark);
    sign('phone_label', i ? 'No answer' : 'Local calls', r.maxX - .245, h + .40, z, .34, .11, 'x-');
  }
  // Magazine rack: framed shallow wall display with angled pockets & dividers (clear of southern sprint lane).
  const rackX = d.magazineRack.x, rackZ = r.minZ + .08, rackW = d.magazineRack.width;
  box('magazine_back', rackX, .62, rackZ - .03, rackW, 1.00, .05, c.plum);
  for (const side of [-1, 1]) box('magazine_cheek', rackX + side * (rackW / 2 + .02), .62, rackZ + .035, .04, 1.00, .14, c.brass);
  box('magazine_cap', rackX, 1.62, rackZ + .035, rackW + .09, .04, .15, c.brass);
  for (let row = 0; row < 2; row++) {
    const baseH = .72 + row * .42;
    box('magazine_shelf', rackX, baseH, rackZ + .04, rackW, .025, .11, c.dark);
    for (let i = 0; i < 3; i++) {
      const x = rackX + (i - 1) * .31;
      const mag = box('magazine', x, baseH + .03, rackZ + .045, .24, .32, .022, [c.teal, c.peach, c.cream][(row + i) % 3]);
      mag.rotation.x = -0.14; // tilted back into its pocket
      const pocket = box('magazine_pocket', x, baseH + .02, rackZ + .095, .26, .12, .016, c.glass,
        { transparent: true, opacity: .28, roughness: .2, depthWrite: false });
      pocket.rotation.x = -0.08;
      sign('magazine_title', ['SOLE', 'MALL LIFE', 'AFTER HOURS'][i], x, baseH + .24, rackZ + .065, .22, .07, 1, '#56415d', '#f2e6ce', (['chrome', 'hoffmanSerif', 'marquee'] as const)[i]);
    }
    for (const dx of [-.155, .155]) box('magazine_divider', rackX + dx, baseH + .02, rackZ + .055, .016, .16, .09, c.brass);
    box('magazine_lip', rackX, baseH + .12, rackZ + .10, rackW + .02, .022, .024, c.brass);
  }

  // Backlit eastern ceiling feature with stepped coffer trim & cross-mullion grid.
  const sky = d.skylight, sx = (sky.minX + sky.maxX) / 2, sz = (sky.minZ + sky.maxZ) / 2;
  const skyW = sky.maxX - sky.minX, skyD = sky.maxZ - sky.minZ;
  box('skylight_coffer', sx, layout.height - .13, sz, skyW + .24, .06, skyD + .24, c.plum);
  box('skylight_frame', sx, layout.height - .155, sz, skyW + .12, .035, skyD + .12, c.brass);
  for (let i = 0; i < 3; i++) box('skylight_diffuser', sx, layout.height - .17, sky.minZ + .5 + i,
    skyW - .08, .022, .94, [0xe9b183, 0xe4c29c, 0xd4adc8][i],
    { emissive: [0xe9b183, 0xe4c29c, 0xd4adc8][i], emissiveIntensity: .45, roughness: .8 });
  // Closed pelmet and stepped ends over the east lounge.
  box('lounge_pelmet', sx, layout.height - .07, sz, skyW + .16, .07, skyD + .16, c.plum);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++)
    box('lounge_fin', sx, layout.height - .15 + i * .025, sz + side * (skyD / 2 + .23 + .19 * i),
      skyW - i * .35, .15 - i * .025, .09, i === 1 ? c.brass : c.plum);
  // Cross-mullions framing the 3 diffuser bays
  for (const mz of [sky.minZ + 1.0, sky.minZ + 2.0]) box('skylight_mullion', sx, layout.height - .185, mz, skyW, .025, .035, c.brass);
  box('skylight_mullion', sx, layout.height - .185, sz, .035, .025, skyD, c.brass);

  // Hanging signs are readable from both sides and above jumping/vault headroom.
  for (const s of d.hangingSigns) {
    box('hanging_back', s.x, 3.05, s.z, s.width + .08, .36, .04, c.brass);
    for (const facing of [-1, 1] as const) sign('hanging_sign', facing === 1 ? s.text.replace('→', '←') : s.text,
      s.x, 3.23, s.z + facing * .032, s.width, .30, facing, '#56415d', s.color);
    for (const side of [-1, 1]) box('sign_drop', s.x + side * (s.width / 2 - .16), 3.41, s.z, .018, layout.height - 3.41, .018, c.brass);
  }

  const front = r.maxZ;
  const workshop = layout.workshop;
  const center = (workshop.from + workshop.to) / 2;
  box('workshop_header', center, 2.79, front - .09, workshop.to - workshop.from, .58, .16, workshop.colors.plum);
  sign('workshop_wordmark', 'BUILD-A-BLASTER', center, 2.79, front - .19, workshop.to - workshop.from - .1, .54);
  looks.pool(center, y(.018), front - .62, 5.8, 2.2, 'floor', '#ffc588', .26);

  // PRETZEL PALACE: real recessed 3D storefront & kitchen behind sealed glass + half-lowered security grille.
  // West bay (x: 4.22..7.55) recesses 2.15 m north behind level2_wall_north (clear of Grand Atrium at x >= 7.7);
  // east bay (x: 7.80..9.78) recesses 0.50 m inside the storefront + wall thickness in front of the Atrium south wall.
  const pretzel = layout.shops.find(s => s.id === 'pretzel')!, pc = (pretzel.from + pretzel.to) / 2;
  const pW = pretzel.to - pretzel.from;
  const terra = 0x946c57, warmCream = 0xf0dec0, tileDark = 0x5c3626, steel = steelCol;
  const steelMatOpts = steelOpts;
  const glassOpts = { transparent: true, opacity: .24, roughness: .15, depthWrite: false };
  const ovenGlowOpts = { emissive: 0xff8c2b, emissiveIntensity: 1.15, roughness: .25 };
  const kitchenLightOpts = { emissive: 0xffe0a8, emissiveIntensity: .85, roughness: .3 };

  // Storefront surround: outer pilasters, dividing pier (x: 7.55..7.80), 3D fascia header box & brass crown cornice (below y 3.0 soffit)
  box('pretzel_pilaster_w', pretzel.from + .11, 0, front - .115, .22, 2.48, .21, terra);
  box('pretzel_pilaster_e', pretzel.to - .11, 0, front - .115, .22, 2.48, .21, terra);
  box('pretzel_pier', 7.675, 0, front - .09, .25, 2.48, .38, terra);
  for (const x of [pretzel.from + .11, 7.675, pretzel.to - .11]) {
    const depth = x === 7.675 ? .28 : .22;
    for (let row = 0; row < 10; row++)
      box('pretzel_tile', x, .05 + row * .243, front - depth - .014, .19, .222, .028, row % 3 ? warmCream : c.brass);
  }
  box('pretzel_fascia', pc, 2.48, front - .115, pW, .46, .21, terra);
  box('pretzel_cornice', pc, 2.94, front - .135, pW + .08, .048, .25, c.brass);
  sign('pretzel_header', 'PRETZEL PALACE', pc, 2.71, front - .235, 5.2, .38, -1, '#5c2e12', '#ffd9a8', 'marquee');

  // --- West bay recessed 3D kitchen (x: 4.22..7.55, z: 6.0..8.35) ---
  const kw0 = 4.22, kw1 = 7.55, kw = kw1 - kw0, kcx = (kw0 + kw1) / 2;
  const kBack = front + 2.35; // z = 8.35 (clears BAGGAGE CLAIM at z >= 8.7)
  const kDepth = kBack - front;
  // Kitchen floor, walls (side walls inset 1.6 cm inside the cutout so they never Z-fight with wall_north_5 or pilasters), ceiling
  box('pretzel_floor', kcx, -.02, front + kDepth / 2, kw + .12, .05, kDepth + .12, 0x6b5c54);
  box('pretzel_back_wall', kcx, .035, kBack, kw + .08, 2.545, .08, warmCream);
  box('pretzel_side_w', kw0 + .04, .035, front + kDepth / 2 + .02, .05, 2.48, kDepth + .04, warmCream);
  box('pretzel_side_e', kw1 - .04, .035, front + kDepth / 2 + .02, .05, 2.48, kDepth + .04, warmCream);
  box('pretzel_ceiling', kcx, 2.52, front + kDepth / 2, kw + .14, .08, kDepth + .12, c.dark);
  box('pretzel_ceiling_light', kcx, 2.48, front + 1.18, kw - .5, .035, .36, 0xffe0a8, kitchenLightOpts);
  // Tiled backsplash along the kitchen back wall (alternating terracotta & cream tiles above rear counter)
  const bCols = 10, bW = (kw - .16) / bCols;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < bCols; col++) {
      if ((row + col) % 2 === 0) continue; // alternating pattern over the warmCream back wall
      box('pretzel_tile', kw0 + .08 + (col + .5) * bW, 1.0 + row * .24, kBack - .05, bW - .02, .21, .02, tileDark);
    }
  }
  // Front stainless serving counter spanning the west bay opening (z: front - 0.14 .. front + 0.50)
  box('pretzel_counter_kick', kcx, 0, front + .16, kw, .10, .54, c.dark);
  box('pretzel_counter', kcx, .10, front + .18, kw, .86, .62, c.plum);
  box('pretzel_counter_top', kcx, .96, front + .17, kw + .04, .05, .68, steel, steelMatOpts);
  box('pretzel_counter_trim', kcx, .94, front - .175, kw + .06, .035, .035, c.brass);
  // Matching counter medallions. The one nearest the oven has doubts.
  for (const side of [-1, 1]) {
    const x = kcx + side * .94;
    box('mascot_frame', x, .205, front - .149, .64, .64, .036, c.brass);
    decal('pretzel_king', side < 0 ? 1 : 0, .584, x, .525, front - .172, Math.PI);
  }
  // Deep glass pretzel warmer on the front counter with 3D twisted pretzel tree inside
  const wx = 5.45, wz = front + .14;
  box('warmer_base', wx, 1.01, wz, 1.38, .06, .48, steel, steelMatOpts);
  box('warmer_top', wx, 1.72, wz, 1.38, .05, .48, c.brass);
  box('warmer_lamp', wx, 1.69, wz, 1.18, .025, .22, 0xffd27a, { emissive: 0xffb347, emissiveIntensity: .95 });
  for (const ox of [-.66, .66]) for (const oz of [-.21, .21]) {
    box('warmer_post', wx + ox, 1.07, wz + oz, .035, .65, .035, c.brass);
  }
  box('warmer_glass_f', wx, 1.07, wz - .21, 1.28, .65, .012, c.glass, glassOpts);
  box('warmer_glass_s', wx - .66, 1.07, wz, .012, .65, .38, c.glass, glassOpts);
  box('warmer_glass_s', wx + .66, 1.07, wz, .012, .65, .38, c.glass, glassOpts);
  // 3D twisted pretzel tree inside the warmer (central chrome pole + tiered radial arms + 8 twisted pretzels)
  for (const tx of [wx - .32, wx + .32]) {
    disc('pretzel_tree_base', .10, .025, tx, 1.08, wz, steel);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .54, 8), kit.mat(steel, steelMatOpts));
    pole.position.set(tx, y(1.35), wz);
    pole.name = 'promenade_detail_pretzel_pole'; kit.group.add(pole); tag(pole);
    for (const [tier, th] of [[0, 1.24], [1, 1.48]]) {
      box('pretzel_tree_arm', tx, th, wz, .32, .016, .016, steel, steelMatOpts);
      for (const side of [-1, 1]) {
        const torus = new THREE.Mesh(new THREE.TorusGeometry(.056, .016, 4, 10), kit.mat(d.pretzel.colors[(tier + (side > 0 ? 1 : 0)) % 3]));
        torus.position.set(tx + side * .12, y(th - .04), wz - .015);
        torus.name = 'promenade_detail_pretzel'; kit.group.add(torus); tag(torus);
      }
    }
  }
  // Rear kitchen prep counter, glowing pretzel oven with exhaust hood, and commercial dough mixer
  const rearZ = kBack - .42;
  box('pretzel_rear_counter', kcx, 0, rearZ, kw - .16, .92, .68, c.dark);
  box('pretzel_rear_top', kcx, .92, rearZ, kw - .12, .045, .72, steel, steelMatOpts);
  // Glowing pretzel oven (west side of rear counter)
  const ox = 5.18;
  box('pretzel_oven_body', ox, .965, rearZ, 1.32, .72, .62, steel, steelMatOpts);
  box('pretzel_oven_door', ox, 1.06, rearZ - .315, 1.08, .44, .03, c.dark);
  box('pretzel_oven_glow', ox, 1.12, rearZ - .33, .92, .26, .016, 0xff9b3d, ovenGlowOpts);
  box('pretzel_oven_handle', ox, 1.54, rearZ - .34, .88, .028, .035, c.brass);
  // Stainless oven exhaust canopy & riser duct
  box('pretzel_hood', ox, 1.98, rearZ, 1.46, .24, .74, steel, steelMatOpts);
  box('pretzel_flue', ox, 2.22, rearZ + .1, .34, .32, .34, steel, steelMatOpts);
  // Commercial dough mixer (east side of rear counter)
  const mixX = 6.72;
  box('mixer_base', mixX, .965, rearZ, .42, .08, .48, c.cream);
  box('mixer_column', mixX, 1.045, rearZ + .12, .22, .62, .24, c.cream);
  box('mixer_head', mixX, 1.54, rearZ - .02, .26, .18, .44, c.cream);
  disc('mixer_bowl', .17, .24, mixX, 1.20, rearZ - .06, steel);
  // Mount the menu on the customer side of the glass, clear of the grille behind it.
  box('pretzel_menu_board', kcx, 2.04, front - .136, 2.75, .34, .04, tileDark);
  sign('pretzel_menu', d.pretzel.menu, kcx, 2.21, front - .16, 2.62, .26, -1, '#3b1f12', '#ffd9a8');
  // Half-lowered brass security grille + sealed glass pane across the west bay serving hatch
  for (let i = 0; i < 6; i++) box('pretzel_grille', kcx, 1.92 + i * .085, front - .08, kw - .06, .018, .022, c.brass);
  for (const gx of [kw0 + .6, kcx, kw1 - .6]) box('pretzel_grille_v', gx, 1.92, front - .08, .02, .54, .022, c.brass);
  box('pretzel_glass_w', kcx, 1.01, front - .11, kw - .04, 1.46, .012, c.glass, glassOpts);

  // --- East bay recessed pickup/condiment niche (x: 7.80..9.78, z: front - 0.14 .. front + 0.28, clear of Atrium) ---
  const ew0 = 7.80, ew1 = 9.78, ew = ew1 - ew0, ecx = (ew0 + ew1) / 2;
  box('pretzel_east_back', ecx, 0, front + .26, ew - .02, 2.48, .04, warmCream);
  box('pretzel_east_counter', ecx, 0, front + .08, ew, .96, .34, c.plum);
  box('pretzel_east_top', ecx, .96, front + .07, ew + .04, .045, .38, steel, steelMatOpts);
  box('pretzel_east_light', ecx, 2.42, front + .08, ew - .25, .03, .16, 0xffe0a8, kitchenLightOpts);
  // Dipping-sauce dispenser & rock-salt jar on the east pickup shelf
  disc('pretzel_cheese_warmer', .09, .24, ecx - .45, 1.12, front + .10, c.brass);
  disc('pretzel_salt_jar', .065, .18, ecx - .22, 1.09, front + .10, c.cream);
  // Framed employee service pass-through door outline on the east recess wall
  box('pretzel_service_door', ecx + .36, 1.01, front + .22, .74, 1.24, .04, steel, steelMatOpts);
  box('pretzel_service_port', ecx + .36, 1.72, front + .195, .28, .28, .02, c.dark);
  for (let i = 0; i < 6; i++) box('pretzel_grille_e', ecx, 1.92 + i * .085, front - .08, ew - .06, .018, .022, c.brass);
  box('pretzel_glass_e', ecx, 1.01, front - .11, ew - .04, 1.46, .012, c.glass, glassOpts);
  sign('pretzel_notice', d.pretzel.notice, ecx, 1.50, front - .13, 1.32, .38, -1, '#f4f0e0', '#3b2f44', 'marker');

  // Shoe-store sale tickets and an abandoned fitting pair, within existing fixtures.
  const s = layout.shoeStore, back = r.maxZ + s.depth;
  for (const [i, text] of d.shoe.tickets.entries()) sign('shoe_ticket', text, s.from + 1 + i * 2, 1.0, back - .59, 1.2, .15);
  for (let i = 0; i < 2; i++) {
    // Both toes point toward +X with the same instep and L stitched onto each tongue.
    const x = s.to - .28, z = front + 2.63 + i * .25;
    const red = d.shoe.boxColors[0];
    box('fitting_shoe_sole', x, .45, z, .31, .026, .14, c.cream);
    box('fitting_shoe', x - .052, .476, z, .19, .085, .135, red);
    box('toe_cap', x + .096, .476, z + .01, .106, .056, .12, c.cream);
    box('ankle', x - .092, .561, z, .11, .05, .134, red);
    box('opening', x - .095, .611, z, .074, .004, .084, c.dark);
    box('left_stitch', x + .005, .561, z - .026, .07, .005, .018, c.cream);
    box('left_stitch', x - .021, .561, z + .008, .018, .005, .05, c.cream);
  }
  box('clearance_box', s.to - .28, .45, front + 3.24, .32, .14, .30, c.plum);
  box('clearance_lid', s.to - .28, .59, front + 3.24, .34, .03, .32, c.cream);
  decal('clearance_mark', 3, .245, s.to - .28, .624, front + 3.24)
    .rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
  return made;
}
