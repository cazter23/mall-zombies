import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { atriumDetails } from '../../config/atrium.ts';
import { parkingLot } from '../../config/parkingLot.ts';
import type { MapSignOptions } from '../../world/mapKit.ts';

export interface MallExteriorLayout {
  atrium: { rect: { minX: number; maxX: number; minZ: number; maxZ: number }; upperHeight: number };
  hallway: { height: number };
  megaMart: { height: number };
}

// An opaque outer shell closes the Atrium's shop backs and upper floor when viewed
// from customer parking. Interior room culling can then hide the contents safely.
// All static shell geometry merges into a single vertex-colored alwaysVisible mesh so
// detailed pilasters, bay panels, roof parapets, skylight monitor & HVAC clusters cost 1 draw call.
export function buildMallExterior(kit: { group: THREE.Group; sign: (text: string, options: MapSignOptions) => THREE.Mesh }, layout: MallExteriorLayout): void {
  const E = parkingLot.exterior, A = layout.atrium.rect, T = E.thickness;
  const upperY = layout.hallway.height + .3;
  const height = upperY + layout.atrium.upperHeight + .3;
  const east = A.maxX + atriumDetails.shopInterior.depth + E.clearance;
  const west = A.minX - atriumDetails.shopInterior.depth - E.clearance;
  const north = A.maxZ + atriumDetails.shopInterior.depth + E.clearance;
  const south = parkingLot.rect.maxZ;
  const martTop = layout.megaMart.height + .32;
  const C_WALL = E.wall, C_TRIM = E.trim, C_CAP = 0xb7aaa6, C_DARK = 0x3a3d46, C_GLASS = 0xcadbe4, C_GLOW = 0xf4dcac;
  const geos: THREE.BufferGeometry[] = [];
  function pushGeo(geo: THREE.BufferGeometry, hex: number): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const col = new THREE.Color(hex), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geos.push(g);
  }
  function piece(_name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (w <= 0 || h <= 0 || d <= 0) return;
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    pushGeo(g, hex);
  }
  function cyl(_name: string, rt: number, rb: number, h: number, segs: number, x: number, y: number, z: number, hex: number): void {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    pushGeo(g, hex);
  }

  // Primary opaque shell walls (preserve west split so Pretzel Palace's recessed kitchen stays clear).
  piece('atrium_east', east, 0, south + .02, east + T, height, north, C_WALL);
  piece('atrium_north', west, 0, north, east, height, north + T, C_WALL);
  piece('atrium_west_lower', west - T, 0, A.minZ, west, upperY, north + T, C_WALL);
  // Start upper west shell past Pretzel Palace's recessed kitchen (z <= 8.45) so it never bisects the bay.
  piece('atrium_west', west - T, upperY, A.minZ + 1.95, west, height, north + T, C_WALL);
  // Above Mega Mart's roof, a return closes the upper building's exposed end.
  piece('atrium_south_return', A.maxX, martTop, south + .02, east, height, south + .02 + T, C_WALL);
  piece('atrium_corner', parkingLot.rect.minX + .14, 0, south - T, east, layout.megaMart.height + .31, south, C_WALL);
  piece('atrium_roof', west - T, height + .025, A.minZ, east + T, height + .17, north + T, C_CAP);

  // Stepped pilasters (0.28–0.34 m deep) and tilt-up concrete bay panels across all visible faces.
  const eastFace = east + T;
  const northFace = north + T;
  const westFace = west - T;
  const southFace = south + .02;
  const pilasterStep = (name: string, along: 'x' | 'z', u: number, y0: number, y1: number, face: number, dir: number): void => {
    const d0 = face, d1 = face + dir * .20, d2 = face + dir * .32;
    const put = (u0: number, a: number, b: number, yy0: number, yy1: number, hex: number) => (along === 'z'
      ? piece(name, Math.min(a, b), yy0, u0, Math.max(a, b), yy1, u0 + (u - u0) * 2, hex)
      : piece(name, u0, yy0, Math.min(a, b), u0 + (u - u0) * 2, yy1, Math.max(a, b), hex));
    put(u - .24, d0, d1, y0, y1, C_WALL);
    put(u - .12, d1, d2, y0 + .15, y1 - .15, C_CAP);
    put(u - .28, d0, d2 + dir * .03, y0, Math.min(y0 + .45, y1), C_CAP); // plinth base
    put(u - .28, d0, d2 + dir * .03, Math.max(y0, y1 - .32), y1, C_CAP); // capital head
  };
  const bayPanel = (name: string, along: 'x' | 'z', u0: number, u1: number, y0: number, y1: number, face: number, dir: number): void => {
    if (u1 - u0 < 1.2) return;
    const d0 = face, d1 = face + dir * .11;
    const put = (a0: number, a1: number, yy0: number, yy1: number, hex: number) => (along === 'z'
      ? piece(name, Math.min(d0, d1), yy0, a0, Math.max(d0, d1), yy1, a1, hex)
      : piece(name, a0, yy0, Math.min(d0, d1), a1, yy1, Math.max(d0, d1), hex));
    // Raised concrete panel borders around a recessed tilt-up center reveal.
    put(u0 + .30, u1 - .30, y0, y0 + .28, C_CAP);
    put(u0 + .30, u1 - .30, y1 - .28, y1, C_CAP);
    put(u0 + .30, u0 + .46, y0 + .28, y1 - .28, C_WALL);
    put(u1 - .46, u1 - .30, y0 + .28, y1 - .28, C_WALL);
  };

  // Horizontal stringcourses on east, north, south return, and upper west faces.
  for (const y of [1.1, upperY, height - .4]) {
    piece('east_band', eastFace, y, south + .04, eastFace + .14, y + .18, north - .04, C_TRIM);
    piece('north_band', west + .04, y, northFace, east - .04, y + .18, northFace + .14, C_TRIM);
  }
  for (const y of [upperY, height - .4]) {
    piece('south_return_band', A.maxX + .06, y, southFace - .14, east - .04, y + .18, southFace, C_TRIM);
    piece('west_band', westFace - .14, y, A.minZ + 2.05, westFace, y + .18, north + T - .04, C_TRIM);
  }

  // East face pilasters + recessed bay panels.
  const eastZs = [south + .35];
  for (let z = south + 1.5 + E.panelSpacing; z < north - 1.2; z += E.panelSpacing) eastZs.push(z);
  eastZs.push(north - .35);
  for (let i = 0; i < eastZs.length; i++) {
    pilasterStep('east_pilaster', 'z', eastZs[i], 0, height, eastFace, 1);
    if (i > 0) {
      bayPanel('east_panel', 'z', eastZs[i - 1], eastZs[i], 1.32, upperY - .06, eastFace, 1);
      bayPanel('east_panel', 'z', eastZs[i - 1], eastZs[i], upperY + .24, height - .48, eastFace, 1);
    }
  }

  // North face pilasters + recessed bay panels.
  const northXs = [west + .35];
  for (let x = west + E.panelSpacing; x < east - 1.2; x += E.panelSpacing) northXs.push(x);
  northXs.push(east - .35);
  for (let i = 0; i < northXs.length; i++) {
    pilasterStep('north_pilaster', 'x', northXs[i], 0, height, northFace, 1);
    if (i > 0) {
      bayPanel('north_panel', 'x', northXs[i - 1], northXs[i], 1.32, upperY - .06, northFace, 1);
      bayPanel('north_panel', 'x', northXs[i - 1], northXs[i], upperY + .24, height - .48, northFace, 1);
    }
  }

  // South return face (visible above Mega Mart's roof from Customer Parking).
  pilasterStep('south_return_pilaster', 'x', A.maxX + .35, martTop, height, southFace, -1);
  pilasterStep('south_return_pilaster', 'x', east - .35, martTop, height, southFace, -1);
  bayPanel('south_return_panel', 'x', A.maxX + .35, east - .35, upperY + .24, height - .48, southFace, -1);

  // Upper west face pilasters (clear of Pretzel Palace's recessed kitchen at z <= 8.45).
  const westZs = [A.minZ + 2.45];
  for (let z = A.minZ + 2.45 + E.panelSpacing; z < north - 1.2; z += E.panelSpacing) westZs.push(z);
  westZs.push(north - .35);
  for (let i = 0; i < westZs.length; i++) {
    pilasterStep('west_pilaster', 'z', westZs[i], upperY, height, westFace, -1);
    if (i > 0) bayPanel('west_panel', 'z', westZs[i - 1], westZs[i], upperY + .24, height - .48, westFace, -1);
  }

  // Raised roof parapet wall + overhanging coping cap around the atrium roof perimeter.
  const roofY = height + .17, paraTop = roofY + .76, copeTop = paraTop + .12;
  const rx0 = westFace, rx1 = eastFace, rz0 = A.minZ, rz1 = northFace;
  piece('parapet_east', rx1 - .28, roofY, rz0, rx1, paraTop, rz1, C_WALL);
  piece('parapet_west', rx0, roofY, rz0, rx0 + .28, paraTop, rz1, C_WALL);
  piece('parapet_north', rx0 + .28, roofY, rz1 - .28, rx1 - .28, paraTop, rz1, C_WALL);
  piece('parapet_south', rx0 + .28, roofY, rz0, rx1 - .28, paraTop, rz0 + .28, C_WALL);
  piece('coping_east', rx1 - .34, paraTop, rz0 - .06, rx1 + .08, copeTop, rz1 + .06, C_CAP);
  piece('coping_west', rx0 - .08, paraTop, rz0 - .06, rx0 + .34, copeTop, rz1 + .06, C_CAP);
  piece('coping_north', rx0 + .34, paraTop, rz1 - .34, rx1 - .34, copeTop, rz1 + .08, C_CAP);
  piece('coping_south', rx0 + .34, paraTop, rz0 - .08, rx1 - .34, copeTop, rz0 + .34, C_CAP);

  // Raised atrium skylight monitor ridge with stepped curb, clerestory glazing and mullions.
  const mx0 = A.minX + 3.2, mx1 = A.maxX - 3.2, mz0 = A.minZ + 4.0, mz1 = A.maxZ - 4.0;
  const mCurbTop = roofY + .68, mGlassTop = mCurbTop + .58, mRidgeY = mGlassTop + .42;
  piece('monitor_curb', mx0, roofY, mz0, mx1, mCurbTop, mz1, C_WALL);
  piece('monitor_curb_cap', mx0 - .1, mCurbTop, mz0 - .1, mx1 + .1, mCurbTop + .1, mz1 + .1, C_CAP);
  piece('monitor_glass', mx0 + .12, mCurbTop + .1, mz0 + .12, mx1 - .12, mGlassTop, mz1 - .12, C_GLASS);
  for (let z = mz0 + .2; z <= mz1 - .15; z += 3.2) {
    piece('monitor_mullion', mx0 + .06, mCurbTop + .08, z - .06, mx1 - .06, mGlassTop + .04, z + .06, C_CAP);
  }
  for (let x = mx0 + .2; x <= mx1 - .15; x += 3.4) {
    piece('monitor_mullion', x - .06, mCurbTop + .08, mz0 + .06, x + .06, mGlassTop + .04, mz1 - .06, C_CAP);
  }
  piece('monitor_roof_lower', mx0 - .08, mGlassTop, mz0 - .08, mx1 + .08, mGlassTop + .22, mz1 + .08, C_TRIM);
  piece('monitor_roof_ridge', mx0 + 1.1, mGlassTop + .22, mz0 + 1.1, mx1 - 1.1, mRidgeY, mz1 - 1.1, C_CAP);

  // Rooftop HVAC clusters with louver screens on the east/south atrium roof deck.
  for (const [hx, hz] of [[east - 2.4, south + 4.4], [east - 2.4, north - 5.4]]) {
    piece('hvac_curb', hx - 1.7, roofY, hz - 2.3, hx + 1.7, roofY + .24, hz + 2.3, C_CAP);
    // Primary air-handler unit + intake louver grille + exhaust fan shroud.
    piece('hvac_unit', hx - 1.4, roofY + .24, hz - 2.0, hx + 1.3, roofY + 1.48, hz + .35, C_CAP);
    piece('hvac_unit_cap', hx - 1.48, roofY + 1.48, hz - 2.08, hx + 1.38, roofY + 1.58, hz + .43, C_TRIM);
    piece('hvac_louver_back', hx + 1.28, roofY + .42, hz - 1.75, hx + 1.35, roofY + 1.28, hz + .1, C_DARK);
    for (let y = roofY + .52; y < roofY + 1.24; y += .18) {
      piece('hvac_louver_slat', hx + 1.33, y, hz - 1.72, hx + 1.39, y + .05, hz + .07, C_CAP);
    }
    cyl('hvac_fan_shroud', .52, .56, .34, 10, hx - .1, roofY + 1.75, hz - .82, C_DARK);
    cyl('hvac_fan_rim', .58, .58, .08, 10, hx - .1, roofY + 1.94, hz - .82, C_CAP);
    // Secondary condenser unit + duct elbow.
    piece('hvac_aux', hx - 1.1, roofY + .24, hz + .85, hx + 1.1, roofY + 1.12, hz + 2.05, C_CAP);
    piece('hvac_aux_louver', hx + 1.08, roofY + .38, hz + 1.0, hx + 1.15, roofY + .98, hz + 1.9, C_DARK);
    piece('hvac_duct', hx - .35, roofY + .55, hz + .35, hx + .35, roofY + .98, hz + .85, C_DARK);
    // Louvered equipment screen along the east edge facing the parking lot.
    for (const dz of [-2.4, 0, 2.4]) piece('hvac_screen_post', hx + 1.72, roofY, hz + dz - .06, hx + 1.84, roofY + 1.75, hz + dz + .06, C_TRIM);
    for (let y = roofY + .35; y <= roofY + 1.6; y += .25) {
      piece('hvac_screen_slat', hx + 1.76, y, hz - 2.38, hx + 1.82, y + .11, hz + 2.38, C_DARK);
    }
  }

  // 3D backlit marquee/channel sign cabinet on the east face (replaces flat floating sign).
  const signZ = (north + south) / 2, signY = height - 1.5, signW = 10.6, signH = 1.16;
  piece('atrium_sign_cabinet', eastFace, signY - signH / 2, signZ - signW / 2, eastFace + .28, signY + signH / 2, signZ + signW / 2, C_DARK);
  piece('atrium_sign_frame_top', eastFace + .04, signY + signH / 2 - .08, signZ - signW / 2 - .06, eastFace + .35, signY + signH / 2 + .06, signZ + signW / 2 + .06, C_CAP);
  piece('atrium_sign_frame_bot', eastFace + .04, signY - signH / 2 - .06, signZ - signW / 2 - .06, eastFace + .35, signY - signH / 2 + .08, signZ + signW / 2 + .06, C_CAP);
  for (const dz of [-signW / 2, signW / 2]) {
    piece('atrium_sign_frame_side', eastFace + .04, signY - signH / 2, signZ + dz - .06, eastFace + .35, signY + signH / 2, signZ + dz + .06, C_CAP);
  }
  piece('atrium_sign_glow_top', eastFace + .26, signY + signH / 2 - .14, signZ - signW / 2 + .1, eastFace + .31, signY + signH / 2 - .08, signZ + signW / 2 - .1, C_GLOW);
  piece('atrium_sign_glow_bot', eastFace + .26, signY - signH / 2 + .08, signZ - signW / 2 + .1, eastFace + .31, signY - signH / 2 + .14, signZ + signW / 2 - .1, C_GLOW);

  const shell = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }),
  );
  shell.name = 'mall_exterior_shell';
  shell.userData.alwaysVisible = true;
  kit.group.add(shell);
  for (const g of geos) g.dispose();

  const sign = kit.sign('SUNSET GALLERIA', { x: eastFace + .288, y: signY, z: signZ,
    width: 10, height: .82, facing: 'x+', background: '#486e70', color: '#f4dcac' });
  sign.name = 'mall_exterior_atrium_sign'; sign.userData.alwaysVisible = true;
}
