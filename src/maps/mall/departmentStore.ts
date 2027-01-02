// =============================================================================
// HOFFMAN'S · Est. Forever: the department store north of the hallway's west half (config/departmentStore.js has every
// number). This module builds the room itself: floor, walls, roof, ceiling panels, the stockroom door and vent where
// zombies get in, and their spawn markers. mall.js builds its gate (in the hallway's north wall), the zone, the lamps and
// the map wiring (room culling, zone lighting, horror areas).
//
//   buildDepartmentStore({ kit, props, layout, thickness }) -> { spawns, lamps: [{ x, y, z }] }
//
// Walls: west and north are its own; the south wall is the hallway's north wall; on the east the start room's west wall
// (4m) stands below a strip of the store's own wall up to its 5m roof, and the store's own wall runs north of the start room.
// =============================================================================

import * as THREE from 'three';
import type { createMapKit } from '../../world/mapKit.ts';
import type { departmentStore as departmentStoreConfig } from '../../config/departmentStore.ts';
import { buildDepartmentFixtures } from './departmentStoreFixtures.ts';
import { buildDepartmentStoreDetails } from './departmentStoreDetails.ts';

type DeptStoreMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'mat' | 'tiledFloor' | 'wall' | 'sign' | 'addCollider' | 'group'>;

interface DeptStoreProps {
  lightPanel(x0: number, z0: number, x1: number, z1: number, y: number, options?: { dead?: boolean }): unknown;
  wallDoor(options: Record<string, unknown>): unknown;
  boardedVent(options: Record<string, unknown>): unknown;
}

export interface BuildDepartmentStoreOptions {
  kit: DeptStoreMapKit;
  props: DeptStoreProps;
  layout: typeof departmentStoreConfig;
  thickness: number;
}

type WallSide = 'west' | 'east' | 'south' | 'north';

export function buildDepartmentStore({ kit, props, layout, thickness: T }: BuildDepartmentStoreOptions) {
  const { box, mat, tiledFloor, wall } = kit;
  const S = layout;
  const r = S.rect;
  const C = S.colors;
  const startRoomBack = 16.3; // the start room's back wall (outer face): the store's east wall carries on north of it
  const wallMat = mat(C.wall);

  // Floor (it reaches under the hallway's north wall, so the gate has floor beneath it) and roof.
  tiledFloor(r.minX, r.minZ - T, r.maxX, r.maxZ, C.floor);
  box(r.minX - T, S.height, r.minZ, r.maxX + T, S.height + 0.3, r.maxZ + T, mat(C.ceiling), { name: 'deptstore_ceiling' });

  // Walls.
  wall({ along: 'z', from: r.minZ, to: r.maxZ + T, at0: r.minX - T, at1: r.minX, height: S.height }, wallMat, { name: 'deptstore_wall_west' });
  wall({ along: 'x', from: r.minX, to: r.maxX + T, at0: r.maxZ, at1: r.maxZ + T, height: S.height }, wallMat, { name: 'deptstore_wall_north' });
  wall({ along: 'z', from: startRoomBack, to: r.maxZ, at0: r.maxX, at1: r.maxX + T, height: S.height }, wallMat, { name: 'deptstore_wall_east' });
  // Above the start room (its walls are 4m, its ceiling slab 4.0-4.3): the store's wall up to the roof.
  box(r.maxX, 4.3, r.minZ, r.maxX + T, S.height, startRoomBack, wallMat, { name: 'deptstore_wall_east_upper' });

  // Architectural millwork: brass-trimmed crown moulding, wall pilasters aligned with the ceiling beams, and framed
  // plum/burgundy wainscoting accents (decoration only, seated proud of zoneLooks' paint panels and wainscot bands).
  const trimDeco = { collide: false, name: 'deptstore_arch_trim' };
  const plumMat = mat(0x3a2236);
  const burgundyTrim = mat(0x6d2638);
  const creamTrim = mat(0xf4e7d0);
  const brassMat = mat(0xc9a14a);
  const wallBox = (side: WallSide, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, material: THREE.Material) => {
    if (side === 'west') return box(r.minX + d0, y0, u0, r.minX + d1, y1, u1, material, trimDeco);
    if (side === 'east') return box(r.maxX - d1, y0, u0, r.maxX - d0, y1, u1, material, trimDeco);
    if (side === 'south') return box(u0, y0, r.minZ + d0, u1, y1, r.minZ + d1, material, trimDeco);
    return box(u0, y0, r.maxZ - d1, u1, y1, r.maxZ - d0, material, trimDeco);
  };
  // Crown moulding around all four walls, split cleanly around the two ceiling beams (z = 13.25, 19.75).
  const crown = (side: WallSide, u0: number, u1: number, baseOffset = 0.008) => {
    wallBox(side, u0, u1, 4.76, 4.80, baseOffset, baseOffset + 0.10, brassMat);
    wallBox(side, u0, u1, 4.80, 4.992, baseOffset, baseOffset + 0.15, plumMat);
  };
  crown('south', r.minX + 0.008, r.maxX - 0.018, 0.016);
  crown('north', r.minX + 0.008, r.maxX - 0.008, 0.008);
  for (const [z0, z1] of [[r.minZ + 0.18, 13.04], [13.46, 19.54], [19.96, r.maxZ - 0.18]]) {
    crown('west', z0, z1, 0.008);
    crown('east', z0, z1, z0 < startRoomBack ? 0.016 : 0.008);
  }
  // Wall pilasters (full-height columns and upper beam corbels where doors/signs occupy the lower wall).
  const pilaster = (side: WallSide, center: number, y0 = 0, y1 = 4.76, base = 0.008) => {
    if (y0 <= 0.01) {
      wallBox(side, center - 0.12, center + 0.12, 0.006, 0.32, base, base + 0.13, plumMat);
      wallBox(side, center - 0.13, center + 0.13, 0.32, 0.35, base, base + 0.145, brassMat);
    }
    const shaftY0 = y0 <= 0.01 ? 0.35 : y0;
    const shaftY1 = y1 - 0.16;
    if (shaftY1 > shaftY0 + 0.05) {
      wallBox(side, center - 0.10, center + 0.10, shaftY0, shaftY1, base, base + 0.105, creamTrim);
      wallBox(side, center - 0.045, center + 0.045, shaftY0 + 0.08, shaftY1 - 0.08, base + 0.105, base + 0.118, burgundyTrim);
    }
    wallBox(side, center - 0.13, center + 0.13, y1 - 0.16, y1 - 0.10, base, base + 0.14, brassMat);
    wallBox(side, center - 0.14, center + 0.14, y1 - 0.10, y1, base, base + 0.155, plumMat);
  };
  pilaster('west', 6.65);
  pilaster('west', 13.25); // aligned with south ceiling beam
  pilaster('west', 19.75); // aligned with north ceiling beam
  pilaster('east', 10.4, 0, 4.76, 0.016);
  pilaster('east', 13.25, 4.22, 4.76, 0.016); // beam corbel above side door & opening banner
  pilaster('east', 16.75);
  pilaster('east', 19.75, 3.72, 4.76); // beam corbel above shoe wall sign
  pilaster('south', -19.75, 0, 4.76, 0.016);
  pilaster('south', -15.10, 0, 4.76, 0.016);
  pilaster('south', -8.60, 0, 4.76, 0.016);
  pilaster('south', -5.65, 0, 4.76, 0.016);
  pilaster('north', -7.20);
  // Framed burgundy/plum wainscoting dado panels & stepped skirting along open wall stretches.
  const dadoRun = (side: WallSide, u0: number, u1: number, base = 0.044) => {
    wallBox(side, u0, u1, 0.008, 0.13, base, base + 0.012, plumMat); // stepped baseboard skirting
    wallBox(side, u0, u1, 1.07, 1.11, base, base + 0.012, brassMat); // brass dado bead
    const count = Math.max(1, Math.floor((u1 - u0) / 1.45));
    const span = (u1 - u0) / count;
    for (let i = 0; i < count; i++) {
      const p0 = u0 + i * span + 0.12, p1 = u0 + (i + 1) * span - 0.12;
      if (p1 - p0 < 0.35) continue;
      wallBox(side, p0, p1, 0.24, 0.29, base, base + 0.012, plumMat);
      wallBox(side, p0, p1, 0.90, 0.95, base, base + 0.012, plumMat);
      wallBox(side, p0, p0 + 0.05, 0.29, 0.90, base, base + 0.012, plumMat);
      wallBox(side, p1 - 0.05, p1, 0.29, 0.90, base, base + 0.012, plumMat);
      wallBox(side, p0 + 0.06, p1 - 0.06, 0.30, 0.89, base, base + 0.006, burgundyTrim);
    }
  };
  dadoRun('south', -14.90, -8.80, 0.050);
  dadoRun('south', -8.40, -5.85, 0.050);
  dadoRun('west', 13.45, 17.05, 0.042);
  dadoRun('east', 6.60, 10.15, 0.050);
  dadoRun('north', -7.80, -6.00, 0.042);

  // Ceiling light panels.
  for (const p of S.panels) props.lightPanel(p.x - 1.2, p.z - 0.6, p.x + 1.2, p.z + 0.6, S.height, { dead: p.dead });

  // Where zombies get in: the stockroom door in the back wall and a boarded vent in the west wall.
  props.wallDoor({
    along: 'x', center: S.stockroomDoorX, wallAt: r.maxZ, facing: -1, width: 1.8, color: C.serviceDoor,
    label: 'STOCKROOM · EMPLOYEES ONLY',
  });
  props.boardedVent({ along: 'z', center: S.westVentZ, wallAt: r.minX, facing: 1 });
  // The fixtures (counters, racks, mannequins, fitting rooms, shoe wall, layaway): maps/mall/departmentStoreFixtures.js
  const fixtures = buildDepartmentFixtures({ kit, layout: S });
  const detailing = buildDepartmentStoreDetails({ kit, layout: S }); // the detail pass: stock, scenes, ceiling, ambience
  const spawns = [
    { name: 'spawn_departmentStore_stockroom', zone: 'departmentStore', position: new THREE.Vector3(S.stockroomDoorX, 0, r.maxZ - 0.8) },
    { name: 'spawn_departmentStore_ventWest', zone: 'departmentStore', position: new THREE.Vector3(r.minX + 0.8, 0, S.westVentZ) },
    // Out of the middle fitting room's curtain
    { name: 'spawn_departmentStore_fittingRoom', zone: 'departmentStore', position: new THREE.Vector3(fixtures.fittingRoomSpawn.x, 0, fixtures.fittingRoomSpawn.z) },
  ];

  const lamps = S.lamps.map((l) => ({ x: l.x, y: S.height * 0.6, z: l.z }));
  return { spawns, lamps, emitters: detailing.emitters };
}
