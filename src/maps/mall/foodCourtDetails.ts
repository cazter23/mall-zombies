// =============================================================================
// FOOD COURT DETAIL PASS (cosmetic only, zero colliders, merged per material):
// Brings the Food Court closer to the detail-passed wings without adding draw calls:
//   - Storytelling clutter on the dining tables (trays, cups, lids, straws, fry cartons, napkins)
//   - Condiment & napkin caddies on every table set
//   - Compact wall-mounted condiment / tray-return stations tucked clear of shortcuts and doors
//   - Perimeter decorative ceramic trim around the court's bench & planter corners
//   - Overhead 1986 pennant strands spanning the dining bays
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { atmosphere } from '../../config/environment.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import { drawType } from '../../world/typeKit.ts';

type FoodCourtDetailsKit = Pick<ReturnType<typeof createMapKit>, 'group' | 'mat'>;

export interface FoodCourtLayout {
  foodCourt: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    height: number;
  };
}

function makeTrayReturnPlaque(): THREE.MeshLambertMaterial {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5e9cf';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#28908e';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 86);
  drawType(ctx, 'THANK YOU · TRAYS HERE', 256, 48, { role: 'wayfinding', size: 42, fill: '#2f2836', maxWidth: 468 });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return printedMaterial(t);
}

export function buildFoodCourtDetails(kit: FoodCourtDetailsKit, layout: FoodCourtLayout): void {
  const F = layout.foodCourt;
  const FZ = (F.minZ + F.maxZ) / 2;
  const group = new THREE.Group();
  group.name = 'food_court_details';
  kit.group.add(group);

  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const matMetal = kit.mat(0xb8c2ca, atmosphere.surfaces.metal);
  const matCream = kit.mat(0xf5e9cf, atmosphere.surfaces.plastic);
  const matTeal = kit.mat(0x28908e, atmosphere.surfaces.plastic);
  const matCoral = kit.mat(0xe05a52, atmosphere.surfaces.plastic);
  const matYellow = kit.mat(0xf5c83c, atmosphere.surfaces.plastic);
  const matDark = kit.mat(0x2f2836);
  const matWood = kit.mat(0xb88652, atmosphere.surfaces.wood);
  const matPaper = kit.mat(0xf7f1e0, atmosphere.surfaces.cardboard);

  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpV = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  function push(geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    tmpE.set(rx, ry, rz);
    tmpQ.setFromEuler(tmpE);
    tmpV.set(x, y, z);
    tmpM.compose(tmpV, tmpQ, one);
    geo.applyMatrix4(tmpM);
    let list = batches.get(material);
    if (!list) {
      list = [];
      batches.set(material, list);
    }
    list.push(geo);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material, rx = 0, ry = 0, rz = 0) =>
    push(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  const cyl = (x: number, y: number, z: number, rt: number, rb: number, h: number, m: THREE.Material, seg = 8, rx = 0, ry = 0, rz = 0) =>
    push(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, rx, ry, rz);

  // --- Condiment & napkin caddy on every table (y = 0.75 table top) ----------
  const tables: [number, number, boolean][] = [
    [-9, 1.8, true],   // already has an atmosphere.js lunch tray
    [-9, -1.2, false],
    [-5.5, 0.8, false],
    [-5.5, -2.3, false],
    [9, 1.8, false],
    [9, -1.2, false],
    [5.5, 0.8, false],
    [5.5, -2.3, true], // already has an atmosphere.js lunch tray
  ];

  tables.forEach(([tx, dz, hasTray], idx) => {
    const tz = FZ + dz;
    const yaw = (idx % 2 === 0 ? 1 : -1) * 0.22 + (idx - 3.5) * 0.06;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const lx = (ox: number, oz: number) => tx + ox * cs - oz * sn;
    const lz = (ox: number, oz: number) => tz + ox * sn + oz * cs;

    // Small napkin dispenser + ketchup/mustard squeeze bottles in one corner.
    const cx = hasTray ? 0.26 : -0.22;
    const cz = hasTray ? -0.18 : 0.16;
    box(lx(cx, cz), 0.815, lz(cx, cz), 0.11, 0.13, 0.08, matMetal, 0, yaw);
    box(lx(cx, cz), 0.815, lz(cx, cz), 0.085, 0.105, 0.086, matPaper, 0, yaw);
    cyl(lx(cx + 0.09, cz + 0.02), 0.825, lz(cx + 0.09, cz + 0.02), 0.024, 0.028, 0.15, matCoral, 7);
    cyl(lx(cx + 0.09, cz + 0.02), 0.912, lz(cx + 0.09, cz + 0.02), 0.006, 0.015, 0.03, matCoral, 6);
    cyl(lx(cx - 0.09, cz + 0.02), 0.825, lz(cx - 0.09, cz + 0.02), 0.024, 0.028, 0.15, matYellow, 7);
    cyl(lx(cx - 0.09, cz + 0.02), 0.912, lz(cx - 0.09, cz + 0.02), 0.006, 0.015, 0.03, matYellow, 6);

    if (hasTray) return;

    // Abandoned trays, cups, lids, straws, fry cartons, and crumpled napkins.
    const trayMat = idx % 3 === 0 ? matCoral : idx % 3 === 1 ? matTeal : matYellow;
    if (idx % 4 !== 1) {
      box(lx(0.08, -0.08), 0.761, lz(0.08, -0.08), 0.44, 0.022, 0.3, trayMat, 0, yaw);
      box(lx(0.08, -0.08), 0.774, lz(0.08, -0.08), 0.38, 0.006, 0.25, matPaper, 0, yaw);
      box(lx(-0.02, -0.09), 0.805, lz(-0.02, -0.09), 0.11, 0.06, 0.11, matCream, 0, yaw + 0.15);
      box(lx(0.14, -0.04), 0.82, lz(0.14, -0.04), 0.075, 0.095, 0.055, matCoral, 0, yaw - 0.2);
      for (let f = -1; f <= 1; f++) {
        box(lx(0.14 + f * 0.018, -0.04), 0.88, lz(0.14 + f * 0.018, -0.04), 0.011, 0.05, 0.011, matYellow, 0.15, yaw, f * 0.18);
      }
    }
    // Striped soda cup + lid + straw.
    cyl(lx(-0.14, -0.18), 0.825, lz(-0.14, -0.18), 0.044, 0.032, 0.15, matPaper, 8);
    cyl(lx(-0.14, -0.18), 0.83, lz(-0.14, -0.18), 0.041, 0.038, 0.045, idx % 2 ? matCoral : matTeal, 8);
    cyl(lx(-0.14, -0.18), 0.903, lz(-0.14, -0.18), 0.048, 0.048, 0.012, matCream, 8);
    cyl(lx(-0.14, -0.18), 0.945, lz(-0.14, -0.18), 0.004, 0.004, 0.09, matCoral, 5, 0.12, yaw, -0.1);
    // Scattered napkin.
    box(lx(0.24, 0.16), 0.755, lz(0.24, 0.16), 0.12, 0.008, 0.1, matPaper, 0, yaw + 0.6);
  });

  // --- Wall-mounted tray-return / condiment stations (shallow, zero collider) ---
  // Positioned flush on the far west/east wall stretches clear of doorways, shortcuts, and benches.
  const stations = [
    { x: F.minX + 0.18, z: -4.2, dir: 1 },
    { x: F.maxX - 0.18, z: -4.2, dir: -1 },
  ];
  const plaqueMat = makeTrayReturnPlaque();
  for (const s of stations) {
    const face = (d: number) => s.x + s.dir * d;
    const chuteZ = s.z - 0.35;
    // Recessed cabinet: full-height back half + front half split cleanly around the 0.18 m-deep trash-chute pocket.
    box(face(-0.085), 0.5, s.z, 0.17, 1.0, 1.65, matWood); // rear carcass
    box(face(0.085), 0.5, s.z - 0.6975, 0.17, 1.0, 0.255, matWood); // front south wing
    box(face(0.085), 0.5, s.z + 0.3475, 0.17, 1.0, 0.955, matWood); // front north wing
    box(face(0.085), 0.24, chuteZ, 0.17, 0.48, 0.44, matWood); // below chute
    box(face(0.085), 0.92, chuteZ, 0.17, 0.16, 0.44, matWood); // above chute
    // Counter top + backsplash.
    box(face(0.02), 1.025, s.z, 0.38, 0.05, 1.72, matCream);
    box(face(-0.14), 1.25, s.z, 0.04, 0.40, 1.68, matTeal);
    // Recessed dark chute pocket + stainless side cheeks, surround bezel & angled push-flap.
    box(face(0.012), 0.66, chuteZ, 0.024, 0.35, 0.42, matDark); // dark back of chute
    box(face(0.095), 0.488, chuteZ, 0.16, 0.016, 0.42, matDark); // pocket floor liner
    box(face(0.095), 0.832, chuteZ, 0.16, 0.016, 0.42, matDark); // pocket ceiling liner
    box(face(0.105), 0.66, chuteZ - 0.21, 0.16, 0.36, 0.024, matMetal); // south stainless cheek
    box(face(0.105), 0.66, chuteZ + 0.21, 0.16, 0.36, 0.024, matMetal); // north stainless cheek
    box(face(0.178), 0.848, chuteZ, 0.022, 0.028, 0.46, matMetal); // top stainless frame
    box(face(0.178), 0.472, chuteZ, 0.022, 0.028, 0.46, matMetal); // bottom stainless sill
    // Hinge rod + angled inward stainless push-flap + embossed push lip.
    cyl(face(0.155), 0.818, chuteZ, 0.01, 0.01, 0.40, matMetal, 6, Math.PI / 2);
    box(face(0.125), 0.675, chuteZ, 0.018, 0.27, 0.38, matMetal, 0, 0, -s.dir * 0.24);
    box(face(0.112), 0.59, chuteZ, 0.012, 0.026, 0.28, matDark, 0, 0, -s.dir * 0.24);
    // Stacked return trays on top.
    for (let i = 0; i < 4; i++) {
      box(face(0.02), 1.06 + i * 0.028, s.z - 0.42, 0.3, 0.022, 0.42, i % 2 ? matCoral : matTeal);
    }
    // Condiment pumps + napkin stack + straw box.
    box(face(0.03), 1.135, s.z + 0.12, 0.22, 0.17, 0.18, matMetal);
    box(face(0.12), 1.135, s.z + 0.12, 0.06, 0.13, 0.13, matPaper);
    for (const [oz, mat] of [[0.36, matCoral], [0.5, matYellow], [0.64, matCream]] as const) {
      cyl(face(0.04), 1.13, s.z + oz, 0.04, 0.042, 0.16, mat, 7);
      cyl(face(0.04), 1.23, s.z + oz, 0.008, 0.008, 0.05, matMetal, 6);
    }
    // Framed sign board above the station with printed "THANK YOU · TRAYS HERE" plaque.
    box(face(-0.135), 1.62, s.z, 0.05, 0.24, 1.14, matCoral);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.18), plaqueMat);
    plaque.position.set(face(-0.098), 1.62, s.z);
    plaque.rotation.y = s.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    plaque.name = 'tray_return_plaque';
    group.add(plaque);
  }

  // --- Overhead festive pennant strands spanning the dining hall (well above jump/headroom) ---
  const pennantColors = [matCoral, matTeal, matYellow, matCream];
  // Keep the north run clear of the two campaign banners at z = -5.5.
  for (const bz of [FZ + 2.1, FZ - 2.6]) {
    const x0 = -10.5, x1 = 10.5, y = 4.95;
    const count = 22;
    const step = (x1 - x0) / count;
    // Two sloping runs meet in the middle. Seat the flags on the cord, even at the dip.
    const half = (x1 - x0) / 2, sag = 0.28;
    for (const side of [-1, 1]) {
      box(side * half, (y + F.height) / 2, bz, .018, F.height - y, .018, matDark);
      box(side * half / 2, y - sag / 2, bz, Math.hypot(half, sag), 0.018, 0.018, matDark, 0, 0, side * Math.atan2(sag, half));
    }
    for (let i = 0; i < count; i++) {
      const px = x0 + (i + 0.5) * step;
      const cy = y - sag * (1 - Math.abs(px) / half);
      const geo = new THREE.ConeGeometry(0.14, 0.34, 3);
      push(geo, pennantColors[i % pennantColors.length], px, cy - 0.17, bz, Math.PI, 0, 0);
    }
  }

  // --- Static batch merge: one draw call per material ------------------------
  for (const [material, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.name = 'food_court_detail_batch';
    group.add(mesh);
    for (const geo of geometries) geo.dispose();
  }
}
