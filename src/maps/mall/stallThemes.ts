// =============================================================================
// STALL THEMES: the extra, per-stall look that makes a Food Court stall read as what it is named, on top of the generic stall
// props.foodStall builds (facade, awning, counter, hood, gear). A theme is a function that gets the stall's frame and adds
// decoration only: every box is `collide: false`, hung at least 2 cm proud of a surface (the z-fight rule in CLAUDE.md), and
// kept below the ceiling duct (y 5.5). The stall's collision block is never touched.
//   c = { place(u0, y0, u1, y1, depthA, depthB, material, opts), d(offset), mat(color, opts), addMesh(...), along, facing,
//         sneezeGlass, steelMat, metalMat, from, to, mid, depth, counterHeight, sign: { width, y, height }, colors }
// =============================================================================

import * as THREE from 'three';

export interface StallThemeContext {
  place: (u0: number, y0: number, u1: number, y1: number, depthA: number, depthB: number, material: THREE.Material, opts?: { collide?: boolean }) => THREE.Mesh;
  d: (offset: number) => number;
  mat: (color: number, opts?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  addMesh: (
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    u: number,
    y: number,
    dep: number,
    rot?: [number, number, number],
    scale?: [number, number, number],
  ) => THREE.Mesh;
  along: 'x' | 'z';
  facing: number;
  sneezeGlass: THREE.Material;
  steelMat: THREE.Material;
  metalMat: THREE.Material;
  from: number;
  to: number;
  mid: number;
  depth: number;
  counterHeight: number;
  sign: { width: number; y: number; height: number };
  colors: { main: number; accent: number; [key: string]: number };
}

const FLAT = { collide: false };

/**
 * BURGER BARN: a red barn. Board-and-batten siding, white trim round the name sign, the hay-loft shoulders of a gambrel roof
 * either side of the Paper Hat burger (maps/mall/wardrobeShowpieces/foodCourt.js stands on a platform x -6.85..-4.65, so the
 * roof steps stop short of it), recessed hay-loft doors with real diagonal white X-braces, a 3D sculpted weathervane,
 * a checkerboard diner band on the counter, cylindrical squeeze bottles with conical tips, and a heat lamp.
 */
function barn(c: StallThemeContext): void {
  const { place, d, mat, addMesh, along, facing, steelMat, metalMat, from, to, mid, depth, counterHeight: ch, sign } = c;
  const red = mat(c.colors.main), dark = mat(c.colors.accent), white = mat(0xfff3e0), wood = mat(0x5b3421);
  const gold = mat(0xffd23f);

  // Siding: vertical battens up the facade, skipping the name sign's rectangle (the sign is 2 cm proud of the facade).
  const sx0 = mid - sign.width / 2 - 0.2, sx1 = mid + sign.width / 2 + 0.2;
  const sy0 = sign.y - sign.height / 2 - 0.2, sy1 = sign.y + sign.height / 2 + 0.2;
  for (let u = from + 0.1; u < to - 0.2; u += 0.42) {
    const inSign = u + 0.07 > sx0 && u < sx1;
    if (!inSign) place(u, 3.05, u + 0.07, 4.7, d(0.1), d(0.13), dark, FLAT);
    else {
      place(u, 3.05, u + 0.07, sy0, d(0.1), d(0.13), dark, FLAT);
      place(u, sy1, u + 0.07, 4.7, d(0.1), d(0.13), dark, FLAT);
    }
  }
  // White trim: a frame round the sign, and a fascia board along the top of the facade.
  const t = 0.07, z0 = d(0.1), z1 = d(0.16);
  place(sx0, sy0, sx1, sy0 + t, z0, z1, white, FLAT);
  place(sx0, sy1 - t, sx1, sy1, z0, z1, white, FLAT);
  place(sx0, sy0, sx0 + t, sy1, z0, z1, white, FLAT);
  place(sx1 - t, sy0, sx1, sy1, z0, z1, white, FLAT);
  place(from, 4.62, to, 4.7, d(0.1), d(0.2), white, FLAT);

  // Gambrel shoulders: two stepped hay-loft blocks, one each side of the burger platform.
  const wings = [[from, Math.max(from + 0.3, -6.95)], [Math.min(to - 0.3, -4.55), to]];
  for (const [w0, w1] of wings) {
    const lx = (w0 + w1) / 2;
    const dw = 0.28; // half-width of recessed hay-loft door
    // Split the lower gambrel block around the recessed hay-loft door cavity (0.06 m deep recess)
    place(w0, 4.7, w1, 5.0, d(0), d(0.49), red, FLAT);
    place(w0, 4.7, lx - dw, 5.0, d(0.49), d(0.55), red, FLAT);
    place(lx + dw, 4.7, w1, 5.0, d(0.49), d(0.55), red, FLAT);
    place(w0 + 0.18, 5.0, w1 - 0.18, 5.25, d(0), d(0.35), red, FLAT);
    place(w0 + 0.12, 4.98, w1 - 0.12, 5.02, d(0.01), d(0.57), white, FLAT); // white eave line
    // Recessed hay-loft door leaf inside the cavity + white perimeter frame + real diagonal white X-brace
    place(lx - dw, 4.72, lx + dw, 4.98, d(0.49), d(0.52), wood, FLAT);
    place(lx - dw - 0.03, 4.72, lx + dw + 0.03, 4.755, d(0.52), d(0.575), white, FLAT); // bottom frame
    place(lx - dw - 0.03, 4.945, lx + dw + 0.03, 4.98, d(0.52), d(0.575), white, FLAT); // top frame
    place(lx - dw - 0.03, 4.755, lx - dw + 0.01, 4.945, d(0.52), d(0.575), white, FLAT); // left stile
    place(lx + dw - 0.01, 4.755, lx + dw + 0.03, 4.945, d(0.52), d(0.575), white, FLAT); // right stile
    // Two real crossing diagonal white X-brace slats (offset 1 cm in depth so they never z-fight)
    const xLen = Math.hypot(dw * 1.85, 0.21);
    const xAng = Math.atan2(0.21, dw * 1.85);
    const barGeo = along === 'x' ? new THREE.BoxGeometry(xLen, 0.032, 0.012) : new THREE.BoxGeometry(0.012, 0.032, xLen);
    addMesh(barGeo, white, lx, 4.85, 0.534, along === 'x' ? [0, 0, xAng] : [xAng, 0, 0]);
    addMesh(barGeo, white, lx, 4.85, 0.548, along === 'x' ? [0, 0, -xAng] : [-xAng, 0, 0]);
    // Dark iron strap hinges on left edge
    for (const hy of [4.79, 4.91]) place(lx - dw + 0.01, hy - 0.012, lx - dw + 0.08, hy + 0.012, d(0.52), d(0.535), metalMat, FLAT);
  }

  // 3D sculpted weathervane on the right shoulder: mast, compass arms, arrow + arrowhead + tail fin, and golden rooster.
  const vx = wings[1][1] - 0.5;
  const vd = 0.185;
  addMesh(new THREE.CylinderGeometry(0.014, 0.018, 0.36, 8), metalMat, vx, 5.42, vd); // mast
  addMesh(new THREE.SphereGeometry(0.028, 8, 6), gold, vx, 5.34, vd); // mast orb
  // N/S & E/W compass crossbars
  addMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 6), metalMat, vx, 5.44, vd, [0, 0, Math.PI / 2]);
  addMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 6), metalMat, vx, 5.44, vd, [Math.PI / 2, 0, 0]);
  // Directional arrow shaft + conical arrowhead + tail fin
  addMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.44, 6), metalMat, vx, 5.56, vd, [0, 0, Math.PI / 2]);
  addMesh(new THREE.ConeGeometry(0.036, 0.095, 6), gold, vx + 0.25, 5.56, vd, [0, 0, -Math.PI / 2]); // arrowhead
  addMesh(new THREE.BoxGeometry(0.09, 0.075, 0.014), gold, vx - 0.21, 5.56, vd); // tail fin
  // Sculpted mini golden rooster silhouette perched on top of the arrow
  addMesh(new THREE.SphereGeometry(0.045, 8, 6), gold, vx + 0.01, 5.61, vd, [0, 0, 0], [1.25, 0.9, 0.65]); // body
  addMesh(new THREE.SphereGeometry(0.025, 7, 5), gold, vx + 0.065, 5.665, vd); // head
  addMesh(new THREE.BoxGeometry(0.024, 0.022, 0.012), red, vx + 0.068, 5.695, vd); // red comb
  addMesh(new THREE.ConeGeometry(0.026, 0.08, 5), gold, vx - 0.06, 5.65, vd, [0, 0, 0.75]); // tail plume

  // Checkerboard band on the counter front (two rows of 0.2 m tiles on a white strip).
  const bandZ: [number, number] = [d(depth), d(depth + 0.02)];
  place(from + 0.12, 0.84, to - 0.12, 1.08, ...bandZ, white, FLAT);
  const black = mat(0x16141a);
  for (let row = 0; row < 2; row++) {
    for (let u = from + 0.12 + (row ? 0.2 : 0); u + 0.2 <= to - 0.12 + 1e-6; u += 0.4) {
      place(u, 0.84 + row * 0.12, u + 0.2, 0.96 + row * 0.12, d(depth), d(depth + 0.03), black, FLAT);
    }
  }

  // Cylindrical squeeze bottles (ketchup & mustard) with shoulder collars and conical tips + heat lamp over the pass.
  for (const [u, color] of [[from + 0.66, 0xd62839], [from + 0.80, 0xffc62e]]) {
    const bMat = mat(color);
    addMesh(new THREE.CylinderGeometry(0.036, 0.038, 0.16, 8), bMat, u, ch + 0.08, depth - 0.46); // bottle body
    addMesh(new THREE.CylinderGeometry(0.022, 0.036, 0.032, 8), bMat, u, ch + 0.176, depth - 0.46); // tapered shoulder
    addMesh(new THREE.CylinderGeometry(0.023, 0.023, 0.018, 8), white, u, ch + 0.201, depth - 0.46); // cap collar
    addMesh(new THREE.CylinderGeometry(0.004, 0.015, 0.052, 8), white, u, ch + 0.236, depth - 0.46); // conical nozzle tip
  }
  const lamp = mat(0xff7a1a, { emissive: 0xff7a1a, emissiveIntensity: 0.9 });
  place(from + 0.5, 2.06, to - 0.5, 2.12, d(0.25), d(0.6), lamp, FLAT);
  for (const u of [from + 0.5, to - 0.56]) place(u, 2.12, u + 0.06, 2.15, d(0.25), d(0.6), steelMat, FLAT);
}

/**
 * WOK THIS WAY: a night-market noodle shop. A low two-tier pagoda eave with upturned tips (kept under FRESH MEAT DAILY's neon,
 * y 4.9+), gold trim round the sign, a lattice band under it, spherical/ribbed paper lanterns with tassels hanging from the awning,
 * flames under the woks, cylindrical stacked bamboo steamers with woven lid rim, and a cylindrical glass fortune-cookie jar.
 */
function wok(c: StallThemeContext): void {
  const { place, d, mat, addMesh, sneezeGlass, from, to, mid, depth, counterHeight: ch, sign } = c;
  const lacquer = mat(0xa3141f), dark = mat(c.colors.accent), gold = mat(0xffd23f), bamboo = mat(0xc89b5a);
  const bambooDark = mat(0xa97b40);

  // Two-tier eave: a wide lower tier with raised tips, a narrower upper one, a gold drip edge on the lower.
  place(from - 0.2, 4.62, to + 0.2, 4.74, d(0), d(0.5), lacquer, FLAT);
  place(from - 0.2, 4.74, from + 0.15, 4.86, d(0), d(0.5), lacquer, FLAT);
  place(to - 0.15, 4.74, to + 0.2, 4.86, d(0), d(0.5), lacquer, FLAT);
  place(from + 0.5, 4.74, to - 0.5, 4.86, d(0), d(0.36), dark, FLAT);
  place(from - 0.2, 4.6, to + 0.2, 4.62, d(0.02), d(0.52), gold, FLAT);

  // Gold frame round the name sign, and a gold-on-red lattice band between it and the awning.
  const sx0 = mid - sign.width / 2 - 0.2, sx1 = mid + sign.width / 2 + 0.2;
  const sy0 = sign.y - sign.height / 2 - 0.2, sy1 = sign.y + sign.height / 2 + 0.2;
  const t = 0.05, z0 = d(0.1), z1 = d(0.16);
  place(sx0, sy0, sx1, sy0 + t, z0, z1, gold, FLAT);
  place(sx0, sy1 - t, sx1, sy1, z0, z1, gold, FLAT);
  place(sx0, sy0, sx0 + t, sy1, z0, z1, gold, FLAT);
  place(sx1 - t, sy0, sx1, sy1, z0, z1, gold, FLAT);
  place(from, 3.07, to, 3.27, d(0.1), d(0.12), lacquer, FLAT);
  for (let u = from + 0.1; u < to - 0.1; u += 0.2) place(u, 3.07, u + 0.03, 3.27, d(0.12), d(0.14), gold, FLAT);
  place(from, 3.15, to, 3.18, d(0.12), d(0.14), gold, FLAT);

  // Spherical/ribbed paper lanterns with bottom tassels hanging under the sloped awning's front edge (above head height).
  const lantern = mat(0xe0192d, { emissive: 0xff2a3b, emissiveIntensity: 0.55 });
  const lanD = depth + 0.37;
  // Frame the menu so no tassel hangs over the text from the queue.
  for (const u of [from + 0.52, to - 0.52]) {
    addMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.10, 6), gold, u, 2.63, lanD); // hanging cord
    addMesh(new THREE.CylinderGeometry(0.068, 0.075, 0.028, 10), gold, u, 2.575, lanD); // top collar
    addMesh(new THREE.SphereGeometry(0.145, 10, 8), lantern, u, 2.435, lanD, [0, 0, 0], [1.08, 0.94, 1.08]); // paper lantern globe
    // Three subtle horizontal bamboo/gold rib bands wrapping the globe
    for (const [ry, rr] of [[-0.065, 0.142], [0, 0.160], [0.065, 0.142]]) {
      addMesh(new THREE.TorusGeometry(rr, 0.006, 5, 12), dark, u, 2.435 + ry, lanD, [Math.PI / 2, 0, 0]);
    }
    addMesh(new THREE.CylinderGeometry(0.075, 0.064, 0.028, 10), gold, u, 2.295, lanD); // bottom collar
    addMesh(new THREE.CylinderGeometry(0.012, 0.030, 0.11, 6), gold, u, 2.225, lanD); // hanging tassel
  }

  // Flames under the two woks (the wok gear is laid out in foodStall: slot = (width - 0.4) / 3).
  const slot = (to - from - 0.4) / 3;
  const flame = mat(0xff8a1a, { emissive: 0xff8a1a, emissiveIntensity: 1.1 });
  for (let i = 0; i < 2; i++) {
    const u0 = from + 0.3 + i * slot, u1 = u0 + slot - 0.2;
    place((u0 + u1) / 2 - 0.1, 0.92, (u0 + u1) / 2 + 0.1, 1.04, d(0.32), d(0.44), flame, FLAT);
  }

  // Counter: cylindrical stacked bamboo steamers with woven lid rim, and a cylindrical glass fortune-cookie jar.
  const sxu = to - 1.72;
  const sxd = depth - 0.50;
  for (let k = 0; k < 3; k++) {
    const ty = ch + 0.045 + k * 0.095;
    addMesh(new THREE.CylinderGeometry(0.155, 0.155, 0.088, 12), k % 2 ? bambooDark : bamboo, sxu, ty, sxd);
    addMesh(new THREE.CylinderGeometry(0.164, 0.164, 0.018, 12), bambooDark, sxu, ty + 0.042, sxd); // woven rim hoop
  }
  // Domed woven steamer lid + rim + arched bamboo handle
  const lidY = ch + 3 * 0.095;
  addMesh(new THREE.CylinderGeometry(0.168, 0.168, 0.022, 12), bambooDark, sxu, lidY + 0.011, sxd); // woven lid rim
  addMesh(new THREE.CylinderGeometry(0.115, 0.162, 0.046, 12), bamboo, sxu, lidY + 0.042, sxd); // domed lid
  addMesh(new THREE.TorusGeometry(0.036, 0.008, 5, 8, Math.PI), bambooDark, sxu, lidY + 0.062, sxd); // handle loop

  // Cylindrical glass fortune-cookie jar with curved 3D cookies inside + gold screw lid
  const jarU = from + 0.72;
  const jarD = depth - 0.50;
  addMesh(new THREE.CylinderGeometry(0.092, 0.092, 0.016, 10), gold, jarU, ch + 0.008, jarD); // base rim
  addMesh(new THREE.CylinderGeometry(0.096, 0.096, 0.22, 12), sneezeGlass, jarU, ch + 0.124, jarD); // glass jar
  addMesh(new THREE.CylinderGeometry(0.102, 0.102, 0.034, 12), gold, jarU, ch + 0.251, jarD); // gold lid
  addMesh(new THREE.SphereGeometry(0.022, 8, 6), gold, jarU, ch + 0.278, jarD); // lid knob
  const cookieMat = mat(0xffc24d);
  const cookies = [
    [-0.032, 0.045, -0.02, 0.3, 0.4, 0.5],
    [0.034, 0.052, 0.022, -0.4, 1.2, 0.2],
    [0.002, 0.088, -0.03, 0.8, 0.2, -0.4],
    [-0.028, 0.122, 0.025, 0.2, 2.1, 0.6],
    [0.030, 0.135, -0.018, -0.6, 0.9, -0.3],
    [-0.004, 0.172, 0.006, 0.5, 1.7, 0.1],
  ];
  for (const [du, dy, dd, rx, ry, rz] of cookies) {
    addMesh(new THREE.TorusGeometry(0.025, 0.012, 5, 8, Math.PI * 1.25), cookieMat, jarU + du, ch + dy, jarD + dd, [rx, ry, rz]);
  }
}

/**
 * CORN DOG CORRAL: a rodeo fairground stand. A rounded tapered giant roof corn dog with wavy mustard bead on a wooden stick,
 * a wooden frame round the sign with mustard drips below it, triangular prism bunting flags along the awning, fairground-striped
 * counter panels (the Fryer Valve stands on the counter's centre, x 5.75: that stays clear), a cylindrical clear lemonade dispenser
 * with lemon slices & curved tap, and cylindrical condiment pumps.
 */
function cornDog(c: StallThemeContext): void {
  const { place, d, mat, addMesh, along, sneezeGlass, steelMat, metalMat, from, to, mid, depth, counterHeight: ch, sign } = c;
  const wood = mat(0x7a4a24), batter = mat(0xe0a030), mustard = mat(0xffd23f), white = mat(0xf6f1e6);
  const red = mat(0xc4262e);

  // Giant roof corn dog: red platform + cradle saddles + rounded tapered batter cylinder + wooden stick + wavy mustard bead.
  place(mid - 0.95, 4.7, mid + 0.95, 4.78, d(0.08), d(0.5), mat(0xb83239), FLAT);
  for (const su of [mid - 0.42, mid + 0.22]) {
    place(su - 0.05, 4.78, su + 0.05, 4.92, d(0.18), d(0.40), wood, FLAT); // cradle supports
  }
  const dogY = 5.02;
  const dogD = 0.29;
  const dogRot: [number, number, number] = along === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
  addMesh(new THREE.CylinderGeometry(0.145, 0.175, 1.12, 12), batter, mid - 0.10, dogY, dogD, dogRot); // tapered batter body
  addMesh(new THREE.SphereGeometry(0.145, 10, 8), batter, mid - 0.66, dogY, dogD); // rounded left end
  addMesh(new THREE.SphereGeometry(0.175, 10, 8), batter, mid + 0.46, dogY, dogD); // rounded right end
  addMesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), wood, mid + 0.72, dogY, dogD, dogRot); // wooden stick
  // Wavy sinusoidal mustard bead along the top crest
  const beadCount = 11;
  for (let k = 0; k < beadCount; k++) {
    const frac = k / (beadCount - 1);
    const bu = mid - 0.58 + frac * 0.96;
    const wave = Math.sin(frac * Math.PI * 4) * 0.075;
    const rad = 0.145 + frac * 0.030;
    addMesh(new THREE.SphereGeometry(0.028, 7, 5), mustard, bu, dogY + rad + 0.01, dogD + wave, [0, 0, 0], [1.4, 0.85, 1.0]);
  }

  // Wooden frame round the name sign, with a rope row (tan studs) under it and mustard drips below that.
  const sx0 = mid - sign.width / 2 - 0.2, sx1 = mid + sign.width / 2 + 0.2;
  const sy0 = sign.y - sign.height / 2 - 0.2, sy1 = sign.y + sign.height / 2 + 0.2;
  const t = 0.08, z0 = d(0.1), z1 = d(0.17);
  place(sx0, sy0, sx1, sy0 + t, z0, z1, wood, FLAT);
  place(sx0, sy1 - t, sx1, sy1, z0, z1, wood, FLAT);
  place(sx0, sy0, sx0 + t, sy1, z0, z1, wood, FLAT);
  place(sx1 - t, sy0, sx1, sy1, z0, z1, wood, FLAT);
  for (let u = sx0 + 0.1; u < sx1 - 0.1; u += 0.14) place(u, sy1 - 0.17, u + 0.07, sy1 - t, d(0.17), d(0.19), mat(0xd8b98a), FLAT);
  for (let u = from + 0.15, k = 0; u < to - 0.2; u += 0.28, k++) place(u, sy0 - (k % 3 ? 0.08 : 0.2), u + 0.12, sy0, d(0.1), d(0.13), mustard, FLAT);

  // Triangular prism bunting flags hung along the awning's front valance edge.
  const flagMats = [mat(0xd62839), mustard, white];
  const bunD = depth + 0.415;
  place(from + 0.04, 2.64, to - 0.04, 2.66, d(bunD - 0.01), d(bunD + 0.01), mat(0x2a242c), FLAT);
  for (let u = from + 0.18, k = 0; u < to - 0.14; u += 0.28, k++) {
    addMesh(
      new THREE.ConeGeometry(0.105, 0.20, 3),
      flagMats[k % 3], u, 2.55, bunD,
      [Math.PI, 0, 0],
      along === 'x' ? [1.0, 1.0, 0.28] : [0.28, 1.0, 1.0],
    );
  }

  // Fairground-striped panels on the counter front, each side of the valve (x 5.3..6.2): cream with red bands and a mustard cap.
  for (const [a, b] of [[from + 0.15, mid - 0.5], [mid + 0.5, to - 0.15]]) {
    place(a, 0.15, b, 1.02, d(depth), d(depth + 0.02), white, FLAT);
    for (let u = a; u < b - 0.02; u += 0.18) place(u, 0.15, Math.min(u + 0.09, b), 0.95, d(depth + 0.02), d(depth + 0.03), red, FLAT);
    place(a, 0.95, b, 1.02, d(depth + 0.02), d(depth + 0.03), mustard, FLAT);
  }

  // Counter: cylindrical condiment pumps (mustard & ketchup) with chrome collars and curved dispenser spouts.
  for (const [u, color] of [[from + 0.66, 0xffd23f], [from + 0.84, 0xd62839]]) {
    const pD = depth - 0.49;
    addMesh(new THREE.CylinderGeometry(0.052, 0.056, 0.16, 10), mat(color), u, ch + 0.08, pD); // jar body
    addMesh(new THREE.CylinderGeometry(0.056, 0.056, 0.022, 10), steelMat, u, ch + 0.171, pD); // chrome collar
    addMesh(new THREE.CylinderGeometry(0.011, 0.011, 0.085, 8), steelMat, u, ch + 0.224, pD); // pump stem
    addMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 8), white, u, ch + 0.270, pD); // pump cap
    addMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.085, 6), white, u, ch + 0.258, pD + 0.038, [1.35, 0, 0]); // angled spout
  }

  // Cylindrical clear lemonade dispenser with inner yellow lemonade, floating lemon-slice discs, lid & curved chrome tap.
  const lemU = to - 1.72;
  const lemD = depth - 0.50;
  addMesh(new THREE.CylinderGeometry(0.132, 0.145, 0.09, 12), steelMat, lemU, ch + 0.045, lemD); // pedestal base
  addMesh(new THREE.CylinderGeometry(0.122, 0.122, 0.27, 12), mat(0xfff078), lemU, ch + 0.225, lemD); // yellow lemonade fill
  addMesh(new THREE.CylinderGeometry(0.136, 0.136, 0.34, 12), sneezeGlass, lemU, ch + 0.26, lemD); // clear glass tank
  // Floating lemon-slice discs pressed inside the tank wall + decorative lemon finial on the white lid
  const sliceRot: [number, number, number] = along === 'x' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
  for (const [du, dy, dd] of [[-0.04, 0.24, 0.123], [0.055, 0.18, 0.112], [-0.01, 0.31, 0.124]]) {
    addMesh(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 8), mustard, lemU + du, ch + dy, lemD + dd, sliceRot);
    addMesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 8), white, lemU + du, ch + dy, lemD + dd, sliceRot);
  }
  addMesh(new THREE.CylinderGeometry(0.144, 0.144, 0.034, 12), white, lemU, ch + 0.447, lemD); // lid
  addMesh(new THREE.SphereGeometry(0.048, 8, 6), mustard, lemU, ch + 0.495, lemD, [0, 0, 0], [1.25, 0.85, 0.85]); // lemon finial
  // Curved chrome spigot tap on the front base
  addMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.075, 8), metalMat, lemU, ch + 0.11, lemD + 0.155, [Math.PI / 2, 0, 0]);
  addMesh(new THREE.CylinderGeometry(0.011, 0.009, 0.055, 8), metalMat, lemU, ch + 0.088, lemD + 0.188); // downward nozzle
  addMesh(new THREE.BoxGeometry(0.018, 0.042, 0.012), red, lemU, ch + 0.135, lemD + 0.175); // tap handle
}

export type StallThemeBuilder = (c: StallThemeContext) => void;
export const stallThemes: Record<string, StallThemeBuilder> = { barn, wok, cornDog };
