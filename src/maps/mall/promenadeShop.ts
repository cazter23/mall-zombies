import type { createMapKit, MapRect } from '../../world/mapKit.ts';

export interface PromenadeShopRect {
  maxZ: number;
}

export interface PromenadeShopLayout {
  rect: MapRect;
  wallThickness: number;
  height: number;
  shoeStore: {
    from: number;
    to: number;
    depth: number;
    entrances: { from: number; to: number; top: number }[];
    floor: Parameters<ReturnType<typeof createMapKit>['tiledFloor']>[4];
    colors: {
      wall: number;
      ceiling: number;
      trim: number;
      sole: number;
      lamp: number;
      shoes: number[];
      cabinet: number;
      display: number;
      mirror: number;
      bench: number;
      boxes: number[];
    };
    shelfHeights: number[];
    pairs: number;
    island: { width: number; depth: number; offsetZ: number; height: number };
  };
}

export interface BuildPromenadeShopOptions {
  kit: ReturnType<typeof createMapKit>;
  floorY: number;
  rect: PromenadeShopRect;
  layout: PromenadeShopLayout;
}

// Small two-entrance shoe-store loop. Walls/floor sections are authored by the
// Promenade shell; this builder owns its interior, roof and fixed merchandise.
export function buildPromenadeShop({ kit, floorY, rect, layout }: BuildPromenadeShopOptions): void {
  const { box, mat, sign } = kit;
  const s = layout.shoeStore, T = layout.wallThickness, y = (h: number) => floorY + h;
  const front = rect.maxZ, back = front + s.depth;
  const c = s.colors, mid = (s.from + s.to) / 2;
  const decor = { collide: false };
  const fasciaMat = mat(0x4b3356);
  const brassMat = mat(c.trim, { roughness: 0.38, metalness: 0.45 });
  const darkTrim = mat(0x2c2235);
  const velvetMat = mat(0x3a243b);
  const glassMat = mat(0xbdd6d4, { transparent: true, opacity: 0.22, roughness: 0.12, depthWrite: false });
  box(s.from - T, floorY, front + T, s.from, y(layout.height), back + T, mat(c.wall), { name: 'shoe_store_west' });
  box(s.to, floorY, front + T, s.to + T, y(layout.height), back + T, mat(c.wall), { name: 'shoe_store_east' });
  box(s.from, floorY, back, s.to, y(layout.height), back + T, mat(c.wall), { name: 'shoe_store_back' });
  box(s.from - T, y(layout.height), front + T, s.to + T, y(layout.height) + T, back + T,
    mat(c.ceiling), { name: 'shoe_store_roof' });

  // Exterior Promenade storefront facade: pilasters, doorway jamb trim, 3D fascia header box (below y 3.0 soffit), and center-pier shoe vitrine.
  // Stays within 0.16 m of front wall (z: front - 0.16 .. front - 0.005) so both doorway thresholds keep full standing clearance and zero soffit overlap.
  box(s.from, y(2.64), front - 0.16, s.to, y(2.96), front - 0.005, fasciaMat, { ...decor, name: 'shoe_store_fascia' });
  box(s.from - 0.04, y(2.96), front - 0.20, s.to + 0.04, y(2.995), front - 0.005, brassMat, decor); // stepped crown cornice (clears y 3.0 soffit)
  box(s.from - 0.02, y(2.60), front - 0.18, s.to + 0.02, y(2.64), front - 0.005, brassMat, decor); // fascia lower trim
  // Outer pilasters and doorway jamb trim framing both entrances (-9.8..-7.7 and -6.3..-4.2), kept 2 cm clear of doorway jamb casings
  for (const [x0, x1] of [[s.from, -9.825], [-7.675, -7.52], [-6.48, -6.325], [-4.175, s.to]]) {
    box(x0, floorY, front - 0.14, x1, y(2.60), front - 0.005, fasciaMat, decor);
    box(x0 + 0.035, y(0.12), front - 0.155, x1 - 0.035, y(2.54), front - 0.14, brassMat, decor);
  }
  // Racing stripes wrap over each opening, above the jambs and below the wordmark.
  for (const ent of s.entrances) {
    box(ent.from, y(2.56), front - .49, ent.to, y(2.635), front - .18, fasciaMat, { ...decor, name: 'shoe_visor' });
    for (const z of [.28, .42])
      box(ent.from + .06, y(2.54), front - z, ent.to - .06, y(2.56), front - z + .054, brassMat, decor);
    box(ent.from - 0.02, floorY, front - 0.04, ent.from + 0.03, y(ent.top - 0.04), front + T + 0.03, darkTrim, decor);
    box(ent.to - 0.03, floorY, front - 0.04, ent.to + 0.02, y(ent.top - 0.04), front + T + 0.03, darkTrim, decor);
    box(ent.from - 0.02, y(ent.top - 0.04), front - 0.04, ent.to + 0.02, y(ent.top + 0.02), front + T + 0.03, darkTrim, decor);
  }
  sign('SHOE-PER SALE', { x: mid, y: y(2.80), z: front - 0.175,
    width: s.to - s.from - .35, height: .31, facing: -1, tenant: true, background: '#35263e', color: '#e0c6f4', style: 'shoe' });
  sign('SHOE-PER SALE', { x: mid, y: y(2.95), z: front + T + .035,
    width: s.to - s.from - .3, height: .48, facing: 1, tenant: true, background: '#35263e', color: '#e0c6f4', style: 'shoe' });

  function shoe(x: number, h: number, z: number, color: number, reversed = false): void {
    const d = reversed ? -1 : 1;
    box(x - .07, y(h), z - .15, x + .07, y(h + .035), z + .15, mat(c.sole), decor);
    box(x - .065, y(h + .035), z - .13, x + .065, y(h + .12), z + .12, mat(color), decor);
    box(x - .05, y(h + .12), z - .035 + d * .045, x + .05, y(h + .17), z + .035 + d * .045, mat(color), decor);
    box(x - .04, y(h + .12), z - .025 - d * .04, x + .04, y(h + .125), z + .025 - d * .04, mat(c.sole), decor);
  }

  // Shallow glass shoe vitrine on the center pier (x: -7.52 .. -6.48)
  const vx0 = -7.52, vx1 = -6.48, vy0 = 0.72, vy1 = 2.22;
  box(vx0, floorY, front - 0.12, vx1, y(vy0), front - 0.005, darkTrim, decor); // pier base kick
  box(vx0 + 0.045, y(vy0 + 0.06), front - 0.03, vx1 - 0.045, y(vy1 - 0.05), front - 0.005, velvetMat, { ...decor, name: 'shoe_vitrine_back' });
  box(vx0, y(vy0), front - 0.17, vx1, y(vy0 + 0.06), front - 0.005, brassMat, decor); // vitrine sill
  box(vx0, y(vy1 - 0.05), front - 0.17, vx1, y(vy1), front - 0.005, brassMat, decor); // vitrine top header
  box(vx0, y(vy0 + 0.06), front - 0.17, vx0 + 0.045, y(vy1 - 0.05), front - 0.005, brassMat, decor); // left frame
  box(vx1 - 0.045, y(vy0 + 0.06), front - 0.17, vx1, y(vy1 - 0.05), front - 0.005, brassMat, decor); // right frame
  box(vx0 + 0.06, y(vy1 - 0.075), front - 0.14, vx1 - 0.06, y(vy1 - 0.05), front - 0.04,
    mat(c.lamp, { emissive: c.lamp, emissiveIntensity: 0.75 }), decor); // vitrine downlight strip
  // Two stepped velvet display risers + 3D display shoes inside the center-pier vitrine
  box(vx0 + 0.10, y(vy0 + 0.06), front - 0.14, vx0 + 0.48, y(vy0 + 0.34), front - 0.03, fasciaMat, decor);
  box(vx1 - 0.48, y(vy0 + 0.06), front - 0.14, vx1 - 0.10, y(vy0 + 0.56), front - 0.03, fasciaMat, decor);
  box(vx0 + 0.10, y(vy0 + 0.34), front - 0.14, vx0 + 0.48, y(vy0 + 0.365), front - 0.03, brassMat, decor);
  box(vx1 - 0.48, y(vy0 + 0.56), front - 0.14, vx1 - 0.10, y(vy0 + 0.585), front - 0.03, brassMat, decor);
  // Display shoes placed horizontally within the shallow showcase cavity
  box(vx0 + 0.16, y(vy0 + 0.365), front - 0.13, vx0 + 0.42, y(vy0 + 0.395), front - 0.04, mat(c.sole), decor);
  box(vx0 + 0.18, y(vy0 + 0.395), front - 0.125, vx0 + 0.40, y(vy0 + 0.485), front - 0.045, mat(c.shoes[0]), decor);
  box(vx1 - 0.42, y(vy0 + 0.585), front - 0.13, vx1 - 0.16, y(vy0 + 0.615), front - 0.04, mat(c.sole), decor);
  box(vx1 - 0.40, y(vy0 + 0.615), front - 0.125, vx1 - 0.18, y(vy0 + 0.705), front - 0.045, mat(c.shoes[1]), decor);
  box(vx0 + 0.045, y(vy0 + 0.06), front - 0.162, vx1 - 0.045, y(vy1 - 0.05), front - 0.152, glassMat, decor);
  // Back-wall shelving has one matching floor-standing solid footprint. All stock
  // stays over the shelf, leaving both door approaches and the side aisles open.
  kit.addCollider(s.from + .15, floorY, back - .57, s.to - .15, y(2.25), back);
  box(s.from + .15, floorY, back - .06, s.to - .15, y(2.25), back, mat(c.cabinet), { ...decor, name: 'shoe_shelf_back' });
  for (const x of [s.from + .15, s.to - .23]) box(x, floorY, back - .55, x + .08, y(2.25), back - .06, mat(c.cabinet), decor);
  box(s.from + .15, floorY, back - .57, s.to - .15, y(.2), back - .06, mat(c.cabinet), decor);
  for (const h of s.shelfHeights) {
    box(s.from + .18, y(h - .045), back - .57, s.to - .18, y(h), back - .06, mat(c.trim), decor);
    for (let i = 0; i < s.pairs; i++) {
      const x = s.from + .55 + i * (s.to - s.from - 1.1) / (s.pairs - 1);
      const color = c.shoes[(i + Math.round(h * 10)) % c.shoes.length];
      shoe(x - .085, h, back - .32, color); shoe(x + .085, h, back - .32, color);
    }
  }
  // Central display is a single vaultable volume. Merchandise is deliberately
  // confined to its end caps, leaving a clean middle crossing above the collider.
  const island = { minX: mid - s.island.width / 2, maxX: mid + s.island.width / 2,
    minZ: front + s.island.offsetZ, maxZ: front + s.island.offsetZ + s.island.depth };
  kit.addCollider(island.minX, floorY, island.minZ, island.maxX, y(s.island.height), island.maxZ).vaultable = true;
  // Recessed dark toe-kick plinth + stepped cabinet body + brass corner trim + overhanging top cap
  box(island.minX + 0.05, floorY, island.minZ + 0.05, island.maxX - 0.05, y(0.09), island.maxZ - 0.05, darkTrim, decor);
  box(island.minX + 0.01, y(0.09), island.minZ + 0.01, island.maxX - 0.01, y(s.island.height - 0.055), island.maxZ - 0.01,
    mat(c.display), { ...decor, name: 'shoe_display' });
  for (const sx of [island.minX, island.maxX - 0.04]) for (const sz of [island.minZ, island.maxZ - 0.04]) {
    box(sx, y(0.09), sz, sx + 0.04, y(s.island.height - 0.055), sz + 0.04, brassMat, decor);
  }
  box(island.minX - 0.02, y(s.island.height - 0.055), island.minZ - 0.02, island.maxX + 0.02, y(s.island.height), island.maxZ + 0.02,
    brassMat, decor);
  box(island.minX, y(s.island.height - 0.02), island.minZ, island.maxX, y(s.island.height + 0.004), island.maxZ,
    mat(c.display), decor);
  for (const [i, x] of [island.minX + .15, island.maxX - .15].entries()) {
    shoe(x, s.island.height + .01, (island.minZ + island.maxZ) / 2, c.shoes[i], !!i);
  }
  // Framed silvered fitting mirror: opaque, inexpensive, and never promises a
  // live reflected scene. A bench sits against the opposite side wall.
  const mirrorZ = front + 2.65;
  box(s.from, y(.4), mirrorZ - .5, s.from + .08, y(2.3), mirrorZ + .5, mat(c.trim), decor);
  box(s.from + .08, y(.46), mirrorZ - .44, s.from + .095, y(2.24), mirrorZ + .44,
    mat(c.mirror, { roughness: .23, metalness: .65 }), decor);
  // Fitting bench: exact vaultable collider, sculpted with legs, apron rail, and tufted cushion trim.
  const bx0 = s.to - 0.48, bx1 = s.to - 0.08, bz0 = front + 2.2, bz1 = front + 3.5;
  kit.addCollider(bx0, floorY, bz0, bx1, y(0.45), bz1).vaultable = true;
  for (const lx of [bx0 + 0.03, bx1 - 0.08]) for (const lz of [bz0 + 0.06, bz1 - 0.11]) {
    box(lx, floorY, lz, lx + 0.05, y(0.32), lz + 0.05, darkTrim, decor);
  }
  box(bx0 + 0.04, y(0.14), bz0 + 0.08, bx0 + 0.075, y(0.175), bz1 - 0.08, darkTrim, decor); // stretcher rail
  box(bx0 + 0.02, y(0.32), bz0 + 0.02, bx1 - 0.02, y(0.385), bz1 - 0.02, brassMat, decor); // brass seat apron
  box(bx0, y(0.385), bz0, bx1, y(0.45), bz1, mat(c.bench), { ...decor, name: 'shoe_fitting_bench' });
  box(bx0 - 0.008, y(0.38), bz0, bx0 + 0.012, y(0.405), bz1, brassMat, decor); // cushion piping trim
  for (let i = 0; i < 3; i++) {
    const x = mid - .55 + i * .45;
    box(x, y(.04), back - .82, x + .35, y(.22), back - .54, mat(c.boxes[i % c.boxes.length]), decor);
    box(x - .008, y(.22), back - .83, x + .358, y(.255), back - .53, mat(c.sole), decor);
  }
  sign('EVERY PAIR HAS A SOLE MATE', { x: mid, y: y(2.65), z: back - .03, width: 4.7, height: .3,
    facing: -1, background: '#725c82', color: '#fff0d8', style: 'ribbon' });
  const glow = mat(c.lamp, { emissive: c.lamp, emissiveIntensity: .75 });
  box(s.from + .8, y(layout.height - .08), front + 1.2, s.to - .8, y(layout.height - .025), front + 1.55, glow, decor);
}
