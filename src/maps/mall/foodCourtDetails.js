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
import { atmosphere } from '../../config/environment.js';

export function buildFoodCourtDetails(kit, layout) {
  const F = layout.foodCourt;
  const FZ = (F.minZ + F.maxZ) / 2;
  const group = new THREE.Group();
  group.name = 'food_court_details';
  kit.group.add(group);

  const batches = new Map();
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

  function push(geo, material, x, y, z, rx = 0, ry = 0, rz = 0) {
    tmpE.set(rx, ry, rz);
    tmpQ.setFromEuler(tmpE);
    tmpV.set(x, y, z);
    tmpM.compose(tmpV, tmpQ, one);
    geo.applyMatrix4(tmpM);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geo);
  }
  const box = (x, y, z, w, h, d, m, rx = 0, ry = 0, rz = 0) =>
    push(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  const cyl = (x, y, z, rt, rb, h, m, seg = 8, rx = 0, ry = 0, rz = 0) =>
    push(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, rx, ry, rz);

  // --- Condiment & napkin caddy on every table (y = 0.75 table top) ----------
  const tables = [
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
    const lx = (ox, oz) => tx + ox * cs - oz * sn;
    const lz = (ox, oz) => tz + ox * sn + oz * cs;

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
  for (const s of stations) {
    const face = (d) => s.x + s.dir * d;
    // Cabinet + counter top + backsplash.
    box(s.x, 0.5, s.z, 0.34, 1.0, 1.65, matWood);
    box(face(0.02), 1.02, s.z, 0.38, 0.05, 1.72, matCream);
    box(face(-0.14), 1.24, s.z, 0.04, 0.42, 1.68, matTeal);
    // Swing trash-chute flap.
    box(face(0.175), 0.66, s.z - 0.35, 0.025, 0.28, 0.42, matDark);
    box(face(0.19), 0.77, s.z - 0.35, 0.016, 0.03, 0.26, matMetal);
    // Stacked return trays on top.
    for (let i = 0; i < 4; i++) {
      box(face(0.02), 1.06 + i * 0.028, s.z - 0.42, 0.3, 0.022, 0.42, i % 2 ? matCoral : matTeal);
    }
    // Condiment pumps + napkin stack + straw box.
    box(face(0.03), 1.13, s.z + 0.12, 0.22, 0.17, 0.18, matMetal);
    box(face(0.12), 1.13, s.z + 0.12, 0.06, 0.13, 0.13, matPaper);
    for (const [oz, mat] of [[0.36, matCoral], [0.5, matYellow], [0.64, matCream]]) {
      cyl(face(0.04), 1.12, s.z + oz, 0.04, 0.042, 0.16, mat, 7);
      cyl(face(0.04), 1.22, s.z + oz, 0.008, 0.008, 0.05, matMetal, 6);
    }
    // Wall sign rim above the station.
    box(face(-0.13), 1.62, s.z, 0.05, 0.22, 1.1, matCoral);
    box(face(-0.105), 1.62, s.z, 0.02, 0.16, 1.0, matCream);
  }

  // --- Overhead festive pennant strands spanning the dining hall (well above jump/headroom) ---
  const pennantColors = [matCoral, matTeal, matYellow, matCream];
  for (const bz of [FZ + 2.8, FZ - 2.6]) {
    const x0 = -10.5, x1 = 10.5, y = 4.95;
    box(0, y, bz, x1 - x0, 0.018, 0.018, matDark);
    const count = 22;
    for (let i = 0; i < count; i++) {
      const px = x0 + ((i + 0.5) / count) * (x1 - x0);
      const sag = Math.sin((i / (count - 1)) * Math.PI) * 0.28;
      const geo = new THREE.ConeGeometry(0.14, 0.34, 3);
      push(geo, pennantColors[i % pennantColors.length], px, y - sag - 0.17, bz, Math.PI, 0, 0);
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
