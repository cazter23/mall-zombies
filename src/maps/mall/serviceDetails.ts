// =============================================================================
// SERVICE CORRIDOR, EAST WALL: back-of-house fittings on the long wall shared with the Food Court (the west wall already had
// pipes, vents, the electrical panel and the lockers; the east face only had posters and a dying tube).
// What goes up: two conduit runs with junction boxes, a recessed fire extinguisher cabinet, a circular-dial time clock,
// a framed staff corkboard, a first-aid box, hazard striping round the Food Court shortcut, a painted walkway line on the
// floor, and a wall-mounted broom & dustpan.
// Everything is decoration (collide:false), flush-mounted at d0 = 0.01 over paintPanel (zoneLooks.js) so nothing floats off
// the east wall, clear of the posters in zoneLooks.js and of the doorway at the south end.
//
// buildServiceDetails({ kit, eastX, zAt, endZ, shortcut })
//   eastX  the wall's face (x); things hang out to the west of it.   zAt(m)  world z, m metres down from the turn
//   shortcut  { minZ, maxZ }  the doorway to the Food Court
// =============================================================================
import * as THREE from 'three';

import type { createMapKit } from '../../world/mapKit.ts';

type ServiceDetailsKit = Pick<ReturnType<typeof createMapKit>, 'group' | 'mat' | 'box' | 'sign'>;

export interface BuildServiceDetailsOptions {
  kit: ServiceDetailsKit;
  eastX: number;
  zAt: (m: number) => number;
  endZ: number;
  shortcut: { minZ: number; maxZ: number };
}

/** Dress the Service Corridor's east wall. */
export function buildServiceDetails({ kit, eastX, zAt, endZ, shortcut }: BuildServiceDetailsOptions): void {
  const mat = (color: number, opts?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => kit.mat(color, opts);
  // A box flush on the painted east wall: z0..z1 along it, y0..y1 up it, d0..d1 out from eastX (d0 = 0.01 meets paintPanel).
  const B = (z0: number, y0: number, z1: number, y1: number, d0: number, d1: number, material: THREE.Material) => kit.box(
    eastX - d1, y0, Math.min(z0, z1), eastX - d0, y1, Math.max(z0, z1), material, { collide: false });
  const cyl = (rt: number, rb: number, h: number, segs: number, d: number, y: number, z: number, material: THREE.Material, rx = 0, ry = 0, rz = 0, sx = 1) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
    m.position.set(eastX - d, y, z);
    m.rotation.set(rx, ry, rz);
    if (sx !== 1) m.scale.x = sx;
    kit.group.add(m);
    return m;
  };
  const plaque = (text: string, z: number, y: number, width: number, height: number, background: string, color: string, backMat: THREE.Material) => {
    B(z - width / 2 - 0.015, y - height / 2 - 0.015, z + width / 2 + 0.015, y + height / 2 + 0.015, 0.01, 0.032, backMat);
    return kit.sign(text, { x: eastX - 0.042, y, z, width, height, facing: 'x-', background, color });
  };
  const steel = mat(0x7b8086);
  const darkSteel = mat(0x4a4e53);
  const chrome = mat(0xc4cbd0);
  const brass = mat(0xc9a34a);
  const red = mat(0xb3262f), white = mat(0xf3efe4), black = mat(0x1c1b1e);
  const yellow = mat(0xf2c230), paper = mat(0xf5eed8), cork = mat(0xb98a52), green = mat(0x2f7d4f);
  const woodFrame = mat(0x5e3b1f), broomWood = mat(0xa97c50), bristle = mat(0xd9c28a);
  const glass = mat(0xb8d4e0, { transparent: true, opacity: 0.28, roughness: 0.1, depthWrite: false });
  const top = zAt(0.1);

  // Two conduit runs above the dying tube (y 2.95), with flush saddle clamps and junction boxes. They break round the
  // EXIT · FOOD COURT plaque over the shortcut (mall.js: 2.6 m wide, y 3.075..3.425). (tests/shutters.test.js)
  const mid = (shortcut.minZ + shortcut.maxZ) / 2;
  const gapLo = mid - 1.4, gapHi = mid + 1.4;
  for (const [from, to] of [[top, gapHi], [gapLo, endZ]]) {
    B(from, 3.1, to, 3.15, 0.025, 0.075, steel);
    B(from, 3.22, to, 3.27, 0.025, 0.075, darkSteel);
    const zMin = Math.min(from, to), zMax = Math.max(from, to);
    for (let z = zMin + 0.8; z < zMax - 0.6; z += 1.9) {
      B(z - 0.025, 3.08, z + 0.025, 3.29, 0.01, 0.082, darkSteel); // flush wall saddle clamp
    }
  }
  for (const z of [gapLo - 0.14, gapHi + 0.14]) B(z - 0.14, 3.04, z + 0.14, 3.34, 0.01, 0.135, darkSteel);
  for (let m = 1.2; m < 15.5; m += 3.4) {
    const z = zAt(m);
    if (z > gapLo - 0.3 && z < gapHi + 0.3) continue; // (none in the gap)
    B(z - 0.14, 3.04, z + 0.14, 3.34, 0.01, 0.135, darkSteel);
    B(z - 0.1, 3.08, z + 0.1, 3.12, 0.135, 0.15, black); // (the cover screws' line)
  }

  // Recessed fire extinguisher cabinet: 4-sided red perimeter frame, dark interior cavity, cylindrical extinguisher + brass valve
  // & hose inside, behind a transparent glass front pane with chrome latch.
  const fz = zAt(4.2);
  B(fz - 0.22, 0.95, fz + 0.22, 1.75, 0.01, 0.028, darkSteel); // flush dark cavity back
  // Perimeter cabinet box & front door frame (leaves recessed opening fz +- 0.16, y 1.01..1.69).
  B(fz - 0.22, 0.95, fz + 0.22, 1.01, 0.01, 0.165, red); // bottom
  B(fz - 0.22, 1.69, fz + 0.22, 1.75, 0.01, 0.165, red); // top
  B(fz - 0.22, 1.01, fz - 0.16, 1.69, 0.01, 0.165, red); // left cheek
  B(fz + 0.16, 1.01, fz + 0.22, 1.69, 0.01, 0.165, red); // right cheek
  // Cylindrical red fire extinguisher tank + shoulder + brass valve, gauge & curved hose inside cavity.
  cyl(0.056, 0.056, 0.42, 10, 0.088, 1.24, fz, red);
  cyl(0.022, 0.056, 0.06, 10, 0.088, 1.48, fz, red);
  cyl(0.018, 0.022, 0.065, 8, 0.088, 1.54, fz, brass);
  B(fz - 0.04, 1.55, fz + 0.06, 1.585, 0.075, 0.105, black); // squeeze trigger lever
  cyl(0.018, 0.018, 0.012, 8, 0.112, 1.53, fz, white, 0, 0, Math.PI / 2); // pressure gauge
  cyl(0.011, 0.011, 0.34, 6, 0.095, 1.33, fz + 0.078, black, 0.08, 0, 0); // hose
  cyl(0.018, 0.011, 0.07, 6, 0.095, 1.14, fz + 0.092, black); // nozzle horn
  // Transparent glass front pane + slim chrome handle latch.
  B(fz - 0.16, 1.01, fz + 0.16, 1.69, 0.148, 0.158, glass);
  B(fz + 0.17, 1.30, fz + 0.20, 1.42, 0.165, 0.185, chrome);
  plaque('FIRE', fz, 1.88, 0.44, 0.14, '#b3262f', '#ffffff', red);

  // Time clock: flush steel housing with a circular framed dial, recessed card slot, status lights, and flush card rack.
  const tz = zAt(6.9);
  B(tz - 0.26, 1.15, tz + 0.26, 1.75, 0.01, 0.145, steel);
  B(tz - 0.24, 1.17, tz + 0.24, 1.73, 0.145, 0.155, darkSteel);
  // Circular framed clock dial facing x-.
  cyl(0.125, 0.125, 0.026, 16, 0.165, 1.55, tz, darkSteel, 0, 0, Math.PI / 2);
  cyl(0.108, 0.108, 0.012, 16, 0.178, 1.55, tz, white, 0, 0, Math.PI / 2);
  cyl(0.012, 0.012, 0.012, 8, 0.185, 1.55, tz, black, 0, 0, Math.PI / 2);
  B(tz - 0.008, 1.55, tz + 0.008, 1.635, 0.182, 0.19, black); // minute hand
  B(tz - 0.008, 1.542, tz + 0.068, 1.558, 0.182, 0.19, black); // hour hand
  // Recessed punch-card slot + status LEDs.
  B(tz - 0.17, 1.25, tz + 0.05, 1.32, 0.15, 0.17, chrome);
  B(tz - 0.15, 1.27, tz + 0.03, 1.30, 0.165, 0.178, black);
  B(tz + 0.1, 1.26, tz + 0.145, 1.31, 0.155, 0.172, red);
  B(tz + 0.17, 1.26, tz + 0.215, 1.31, 0.155, 0.172, green);
  B(tz + 0.3, 1.2, tz + 0.55, 1.55, 0.01, 0.075, darkSteel);
  for (let k = 0; k < 4; k++) B(tz + 0.33 + k * 0.05, 1.3, tz + 0.36 + k * 0.05, 1.5, 0.075, 0.095, paper);

  // Staff corkboard: 4 separate wood moulding strips framing a recessed cork backing, with pinned notices.
  const cz = zAt(8.2);
  B(cz - 0.46, 1.24, cz + 0.46, 1.96, 0.01, 0.032, cork);
  B(cz - 0.51, 1.96, cz + 0.51, 2.02, 0.01, 0.068, woodFrame); // top moulding
  B(cz - 0.51, 1.18, cz + 0.51, 1.24, 0.01, 0.068, woodFrame); // bottom moulding
  B(cz - 0.51, 1.24, cz - 0.45, 1.96, 0.01, 0.068, woodFrame); // left moulding
  B(cz + 0.45, 1.24, cz + 0.51, 1.96, 0.01, 0.068, woodFrame); // right moulding
  [[-0.38, 1.55, 0.3, 0.3], [-0.02, 1.45, 0.28, 0.4], [0.28, 1.6, 0.14, 0.3], [-0.3, 1.26, 0.2, 0.16], [0.05, 1.3, 0.3, 0.13]].forEach(([dz, y, w, h], i) => {
    B(cz + dz, y, cz + dz + w, y + h, 0.032, 0.04, i % 2 ? yellow : paper);
    cyl(0.012, 0.012, 0.012, 8, 0.045, y + h - 0.025, cz + dz + w / 2, red, 0, 0, Math.PI / 2);
  });

  // First-aid box: flush white steel cabinet with lid seam, side chrome latches, carry handle & green cross.
  const az = zAt(10.9);
  B(az - 0.22, 1.1, az + 0.22, 1.6, 0.01, 0.095, white);
  B(az - 0.225, 1.095, az + 0.225, 1.605, 0.095, 0.104, darkSteel); // recessed lid seam
  B(az - 0.22, 1.1, az + 0.22, 1.6, 0.104, 0.13, white); // front lid
  for (const ly of [1.22, 1.46]) B(az + 0.215, ly - 0.035, az + 0.24, ly + 0.035, 0.075, 0.118, chrome); // side latches
  B(az - 0.07, 1.6, az + 0.07, 1.64, 0.05, 0.085, chrome); // top handle
  B(az - 0.04, 1.2, az + 0.04, 1.5, 0.13, 0.142, green);
  B(az - 0.15, 1.31, az + 0.15, 1.39, 0.13, 0.142, green);
  plaque('FIRST AID', az, 1.72, 0.5, 0.13, '#2f7d4f', '#ffffff', green);

  // Hazard stripes (yellow and black blocks) flush up both jambs of the Food Court doorway (wainscot is gapped here).
  for (const [a, b] of [[shortcut.maxZ, shortcut.maxZ + 0.14], [shortcut.minZ - 0.14, shortcut.minZ]]) {
    for (let y = 0, k = 0; y < 3; y += 0.25, k++) B(a, y, b, Math.min(y + 0.25, 3), 0.01, 0.028, k % 2 ? black : yellow);
  }

  // A painted walkway line on the floor, dashed, 0.55 m off the east wall.
  for (let m = 0.4; m < 15; m += 1.1) {
    kit.box(eastX - 0.62, 0, zAt(m + 0.6), eastX - 0.55, 0.025, zAt(m), yellow, { collide: false });
  }

  // Wall-mounted broom (cylindrical handle + conical flared bristles) & dustpan on a flush bracket.
  const mz = zAt(9.6);
  B(mz - 0.18, 1.24, mz + 0.18, 1.31, 0.01, 0.058, darkSteel);
  for (const dz of [-0.075, 0.09]) B(mz + dz - 0.028, 1.25, mz + dz + 0.028, 1.30, 0.058, 0.088, black);
  // Broom: wooden pole + metal ferrule + flared conical bristle head (flattened slightly in X to hug the wall).
  cyl(0.015, 0.015, 1.22, 8, 0.072, 0.88, mz - 0.075, broomWood);
  cyl(0.024, 0.028, 0.06, 8, 0.072, 0.28, mz - 0.075, steel);
  cyl(0.028, 0.105, 0.23, 8, 0.072, 0.145, mz - 0.075, bristle, 0, 0, 0, 0.45);
  // Dustpan: cylindrical handle + red scoop pan with black rubber lip.
  cyl(0.011, 0.011, 0.56, 8, 0.07, 0.99, mz + 0.09, steel);
  B(mz + 0.0, 0.52, mz + 0.18, 0.72, 0.04, 0.12, red);
  B(mz + 0.0, 0.50, mz + 0.18, 0.525, 0.04, 0.125, black);
}
