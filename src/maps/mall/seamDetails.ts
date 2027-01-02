// =============================================================================
// THE SEAM: where HOFFMAN'S and the cinema meet (data: config/departmentStoreDetails.js `seam`). Decoration only, built with the
// shared look kit; no collision, lights or purchases.
//   the connector     the stair connector's east wall IS the store's west wall: a painted RECEIVING door and dock plate on it
//   the front door    the Promenade side of the cinema's shutter: a row of now-showing one-sheets under Codex's banners, and a trail
//                     of dropped ticket stubs leading to it
//
//   buildSeamDetails({ kit, looks, props, floorY })
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from '../../world/textures.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import type { CinemaFacing } from './cinemaDecorKit.ts';
import { departmentStoreDetails } from '../../config/departmentStoreDetails.ts';
import { COLORS } from './palette.ts';

type SeamMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'mat' | 'sign' | 'group'>;

interface SeamLooks {
  poster(
    kind: string,
    options: Record<string, unknown>,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    facing: CinemaFacing,
    frameOptions?: { frame?: boolean },
  ): unknown;
}

interface SeamProps {
  wallDoor(options: Record<string, unknown>): unknown;
}

export interface BuildSeamDetailsOptions {
  kit: SeamMapKit;
  looks: SeamLooks;
  props: SeamProps;
  floorY: number;
}

export function buildSeamDetails({ kit, looks, props, floorY }: BuildSeamDetailsOptions) {
  const D = departmentStoreDetails.seam;
  const rand = seededRandom(1986);
  const deco = { collide: false };

  // The receiving door: painted on the connector's east wall (the store's west wall), facing into the corridor (-X).
  const R = D.receiving;
  props.wallDoor({ along: 'z', center: R.z, wallAt: R.wallX, facing: -1, width: 1.6, color: 0x8c2f45, label: R.label, labelBackground: '#2b2d42' });
  const dock = (name: string, z0: number, z1: number, y0: number, y1: number, color: THREE.ColorRepresentation) =>
    kit.box(R.wallX - 0.05, y0, z0, R.wallX - 0.012, y1, z1, kit.mat(color), { collide: false, name: `seam_${name}` });
  dock('dock_bumper', R.z - 0.95, R.z + 0.95, 0.12, 0.3, 0x2b2d42); // a rubber bumper strip across the foot of the door
  dock('dock_plate', R.z - 0.4, R.z + 0.4, 2.62, 2.82, COLORS.shopFrame);
  kit.sign(R.note, { x: R.wallX - 0.058, y: 2.72, z: R.z, width: 0.78, height: 0.17, facing: 'x-', background: '#c9a14a', color: '#2b2d42' });

  // Steel safety bollards flanking Hoffman's Receiving door (decoration only, hugging the wall clear of corridor lane)
  const bollardPostGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.82, 10);
  const bollardBandGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.12, 10);
  const bollardCapGeo = new THREE.SphereGeometry(0.065, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const bollardBaseGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.04, 10);
  for (const dz of [-1.05, 1.05]) {
    const bx = R.wallX - 0.28, bz = R.z + dz;
    const placePart = (geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, y: number, name: string) => {
      const m = new THREE.Mesh(geo, kit.mat(color));
      m.position.set(bx, y, bz);
      m.name = `seam_${name}`;
      kit.group.add(m);
    };
    placePart(bollardBaseGeo, 0x2b2d42, 0.02, 'bollard_base');
    placePart(bollardPostGeo, 0xf2c230, 0.45, 'bollard_post');
    placePart(bollardBandGeo, 0x2b2d42, 0.72, 'bollard_band');
    placePart(bollardCapGeo, 0xf2c230, 0.86, 'bollard_cap');
  }

  // Caged industrial bulkhead light mounted over the Receiving door
  const lightY = 3.0;
  kit.box(R.wallX - 0.045, lightY - 0.09, R.z - 0.17, R.wallX - 0.01, lightY + 0.09, R.z + 0.17, kit.mat(0x2b2d42), { ...deco, name: 'seam_bulkhead_base' });
  kit.box(R.wallX - 0.11, lightY - 0.06, R.z - 0.13, R.wallX - 0.045, lightY + 0.06, R.z + 0.13, kit.mat(0xffd68a, { emissive: 0xffc864, emissiveIntensity: 0.9 }), { ...deco, name: 'seam_bulkhead_lens' });
  // Protective wire-cage ribs around the glowing bulkhead lens
  for (const dy of [-0.072, 0.0, 0.072]) {
    kit.box(R.wallX - 0.126, lightY + dy - 0.008, R.z - 0.15, R.wallX - 0.045, lightY + dy + 0.008, R.z + 0.15, kit.mat(0x3a3f47), { ...deco, name: 'seam_bulkhead_cage' });
  }
  for (const dz of [-0.145, -0.05, 0.05, 0.145]) {
    kit.box(R.wallX - 0.128, lightY - 0.08, R.z + dz - 0.008, R.wallX - 0.114, lightY + 0.08, R.z + dz + 0.008, kit.mat(0x3a3f47), { ...deco, name: 'seam_bulkhead_cage' });
  }

  // --- Cinema Service Connector Room Dressing (x = -23.3..-20.3, z = 3.5..10.1, height = 3.5) ---
  // Continues cinemaServiceFinish's industrial dado/kickrail/joist/pipe language into the connector and dresses the
  // bare east (Receiving) & north (Cinema ->) walls with freight props, fire riser, intercom, and a backlit notice case.
  const connMinX = -23.3, connMaxX = R.wallX, connMaxZ = 10.1, connH = 3.5;
  const inkMat = kit.mat(0x2b2d42);
  const dadoMat = kit.mat(0x636e6c);
  const mintRail = kit.mat(0x87c3ad);
  const steelMat = kit.mat(0x7c848c, { metalness: 0.45, roughness: 0.55 });
  const pipeRed = kit.mat(0xb83232, { metalness: 0.3, roughness: 0.45 });
  const woodMat = kit.mat(0xa97d4f);
  const cardboardA = kit.mat(0xc99c68);
  const cardboardB = kit.mat(0x8c2f45);
  const tapeMat = kit.mat(0xe7d6b0);
  const labelMat = kit.mat(0xf5efe0);
  const hazardY = kit.mat(0xf2c230);
  const rubberMat = kit.mat(0x24262e, { roughness: 0.92 });
  const amberGlow = kit.mat(0xffc864, { emissive: 0xffb840, emissiveIntensity: 0.8 });

  // 1. Continuous kickboards, dado panels, mint bumper rails & vertical steel battens on north, east-south, and west walls
  // North wall (z = 10.1, facing -Z)
  kit.box(connMinX + 0.02, 0.01, connMaxZ - 0.055, connMaxX - 0.06, 0.14, connMaxZ - 0.008, inkMat, { ...deco, name: 'seam_conn_kick' });
  kit.box(connMinX + 0.02, 0.14, connMaxZ - 0.026, connMaxX - 0.06, 0.98, connMaxZ - 0.008, dadoMat, { ...deco, name: 'seam_conn_dado' });
  kit.box(connMinX + 0.02, 0.98, connMaxZ - 0.055, connMaxX - 0.06, 1.06, connMaxZ - 0.008, mintRail, { ...deco, name: 'seam_conn_rail' });
  for (const bx of [-22.85, -21.20]) {
    kit.box(bx - 0.035, 1.06, connMaxZ - 0.05, bx + 0.035, 2.22, connMaxZ - 0.008, steelMat, { ...deco, name: 'seam_conn_batten' });
    kit.box(bx - 0.035, 2.68, connMaxZ - 0.05, bx + 0.035, 3.24, connMaxZ - 0.008, steelMat, { ...deco, name: 'seam_conn_batten' });
  }
  // 3D steel backing housing behind the "Cinema ->" sign (z = 10.065) so it doesn't float flat on bare grey
  kit.box(-23.09, 2.24, connMaxZ - 0.028, -20.51, 2.66, connMaxZ - 0.006, inkMat, { ...deco, name: 'seam_cinema_sign_back' });

  // East wall left of Receiving (x = -20.3, z = 3.88..6.95, facing -X)
  kit.box(connMaxX - 0.055, 0.01, 3.88, connMaxX - 0.008, 0.14, 6.95, inkMat, { ...deco, name: 'seam_conn_kick' });
  kit.box(connMaxX - 0.026, 0.14, 3.88, connMaxX - 0.008, 0.98, 6.95, dadoMat, { ...deco, name: 'seam_conn_dado' });
  kit.box(connMaxX - 0.055, 0.98, 3.88, connMaxX - 0.008, 1.06, 6.95, mintRail, { ...deco, name: 'seam_conn_rail' });
  kit.box(connMaxX - 0.05, 1.06, 5.42, connMaxX - 0.008, 3.24, 5.49, steelMat, { ...deco, name: 'seam_conn_batten' });

  // West wall (x = -23.3, z = 3.88..7.02, facing +X)
  kit.box(connMinX + 0.008, 0.01, 3.88, connMinX + 0.055, 0.14, 7.02, inkMat, { ...deco, name: 'seam_conn_kick' });
  kit.box(connMinX + 0.008, 0.14, 3.88, connMinX + 0.026, 0.98, 7.02, dadoMat, { ...deco, name: 'seam_conn_dado' });
  kit.box(connMinX + 0.008, 0.98, 3.88, connMinX + 0.055, 1.06, 7.02, mintRail, { ...deco, name: 'seam_conn_rail' });

  // 2. Overhead steel ceiling joists + wall brackets + twin service conduit pipes
  for (const jz of [5.10, 7.05]) {
    kit.box(connMinX + 0.02, 3.28, jz - 0.06, connMaxX - 0.02, 3.40, jz + 0.06, steelMat, { ...deco, name: 'seam_conn_joist' });
    kit.box(connMaxX - 0.10, 2.96, jz - 0.07, connMaxX - 0.008, 3.28, jz + 0.07, inkMat, { ...deco, name: 'seam_conn_joist_bracket' });
    if (jz < 7.0) kit.box(connMinX + 0.008, 2.96, jz - 0.07, connMinX + 0.10, 3.28, jz + 0.07, inkMat, { ...deco, name: 'seam_conn_joist_bracket' });
  }
  for (const [py, pMat] of [[3.02, steelMat], [3.17, mintRail]] as const) {
    const northPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.92, 8), pMat);
    northPipe.rotation.z = Math.PI / 2;
    northPipe.position.set((connMinX + connMaxX) / 2, py, connMaxZ - 0.085);
    northPipe.name = 'seam_conn_pipe';
    kit.group.add(northPipe);
    const eastPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 6.12, 8), pMat);
    eastPipe.rotation.x = Math.PI / 2;
    eastPipe.position.set(connMaxX - 0.085, py, 6.96);
    eastPipe.name = 'seam_conn_pipe';
    kit.group.add(eastPipe);
  }
  for (const cz of [4.4, 6.2, 7.6, 8.8, 9.6]) {
    kit.box(connMaxX - 0.125, 2.96, cz - 0.02, connMaxX - 0.008, 3.24, cz + 0.02, inkMat, { ...deco, name: 'seam_conn_pipe_clamp' });
  }

  // 3. Floor details: ribbed rubber mat at Receiving door + yellow/black loading zone border + west corridor guide stripe
  kit.box(connMaxX - 1.08, 0.003, R.z - 0.88, connMaxX - 0.36, 0.015, R.z + 0.88, rubberMat, { ...deco, name: 'seam_receiving_mat' });
  for (let r = -3; r <= 3; r++) {
    kit.box(connMaxX - 1.04, 0.015, R.z + r * 0.22 - 0.025, connMaxX - 0.40, 0.020, R.z + r * 0.22 + 0.025, inkMat, { ...deco, name: 'seam_mat_rib' });
  }
  // Yellow/black loading-zone stripe framing the Receiving apron
  for (let i = 0; i < 8; i++) {
    const sz0 = 7.05 + i * 0.29;
    kit.box(connMaxX - 1.32, 0.004, sz0, connMaxX - 1.24, 0.011, sz0 + 0.26, i % 2 ? inkMat : hazardY, { ...deco, name: 'seam_zone_stripe' });
  }
  for (const sz of [7.05, 9.35]) {
    kit.box(connMaxX - 1.24, 0.004, sz - 0.035, connMaxX - 0.36, 0.011, sz + 0.035, hazardY, { ...deco, name: 'seam_zone_stripe' });
  }
  // West wall floor border continuing cinemaServiceFinish's corridor guide
  kit.box(connMinX + 0.16, 0.004, 3.92, connMinX + 0.23, 0.012, 7.06, inkMat, { ...deco, name: 'seam_floor_guide' });
  for (const dz of [4.4, 5.5, 6.6]) kit.box(connMinX + 0.16, 0.012, dz - 0.05, connMinX + 0.23, 0.018, dz + 0.05, hazardY, { ...deco, name: 'seam_floor_dash' });

  // 4. East Wall Receiving Bay Props (hugging x = -20.3 within 0.48 m so > 2.5 m corridor stays clear)
  // Wooden shipping pallet + 3 stacked taped Hoffman's delivery cartons (z = 5.05..6.15)
  const palX0 = connMaxX - 0.48, palX1 = connMaxX - 0.06, palZ0 = 5.08, palZ1 = 6.12;
  for (const dz of [0.06, 0.52, 0.98]) {
    kit.box(palX0, 0.0, palZ0 + dz - 0.04, palX1, 0.085, palZ0 + dz + 0.04, woodMat, { ...deco, name: 'seam_pallet' });
  }
  for (let p = 0; p < 5; p++) {
    const pz = palZ0 + 0.04 + p * 0.22;
    kit.box(palX0 - 0.02, 0.085, pz, palX1 + 0.02, 0.115, pz + 0.15, woodMat, { ...deco, name: 'seam_pallet' });
  }
  // Stacked cartons with packing tape & white shipping labels
  const cartons: [number, number, number, number, number, number, THREE.Material][] = [
    [palX0 + 0.02, 0.115, 5.14, palX1 - 0.02, 0.58, 5.66, cardboardA],
    [palX0 + 0.04, 0.115, 5.69, palX1 - 0.02, 0.50, 6.08, cardboardB],
    [palX0 + 0.06, 0.58, 5.22, palX1 - 0.04, 0.96, 5.74, cardboardA],
  ];
  for (const [cx0, cy0, cz0, cx1, cy1, cz1, cm] of cartons) {
    kit.box(cx0, cy0, cz0, cx1, cy1, cz1, cm, { ...deco, name: 'seam_carton' });
    kit.box(cx0 - 0.005, cy1 - 0.03, (cz0 + cz1) / 2 - 0.03, cx1 + 0.005, cy1 + 0.005, (cz0 + cz1) / 2 + 0.03, tapeMat, { ...deco, name: 'seam_carton_tape' });
    kit.box(cx0 - 0.006, (cy0 + cy1) / 2 - 0.06, cz0 + 0.06, cx0, (cy0 + cy1) / 2 + 0.07, cz0 + 0.22, labelMat, { ...deco, name: 'seam_carton_label' });
  }
  // Red tubular hand-truck dolly resting against the east wall (z = 4.25..4.75)
  const dz = 4.50;
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.18, 6), pipeRed);
    rail.position.set(connMaxX - 0.14, 0.62, dz + s * 0.18);
    rail.rotation.z = -0.10;
    rail.name = 'seam_dolly_rail';
    kit.group.add(rail);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.045, 10), rubberMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(connMaxX - 0.12, 0.085, dz + s * 0.22);
    wheel.name = 'seam_dolly_wheel';
    kit.group.add(wheel);
  }
  for (const hy of [0.34, 0.68, 1.02]) {
    kit.box(connMaxX - 0.18 + hy * 0.08, hy, dz - 0.18, connMaxX - 0.14 + hy * 0.08, hy + 0.03, dz + 0.18, pipeRed, { ...deco, name: 'seam_dolly_bar' });
  }
  kit.box(connMaxX - 0.42, 0.02, dz - 0.21, connMaxX - 0.14, 0.042, dz + 0.21, steelMat, { ...deco, name: 'seam_dolly_plate' });

  // Receiving intercom box + vertical conduit + mounted delivery log clipboard (z = 6.35..6.78)
  kit.box(connMaxX - 0.085, 1.36, 6.56, connMaxX - 0.01, 1.68, 6.80, steelMat, { ...deco, name: 'seam_intercom' });
  for (let i = 0; i < 4; i++) {
    kit.box(connMaxX - 0.092, 1.54 + i * 0.024, 6.60, connMaxX - 0.085, 1.552 + i * 0.024, 6.76, inkMat, { ...deco, name: 'seam_intercom_slot' });
  }
  kit.box(connMaxX - 0.098, 1.42, 6.65, connMaxX - 0.085, 1.48, 6.71, amberGlow, { ...deco, name: 'seam_intercom_btn' });
  kit.box(connMaxX - 0.045, 1.68, 6.665, connMaxX - 0.015, 3.02, 6.695, steelMat, { ...deco, name: 'seam_intercom_conduit' });
  // Framed receiving manifest clipboard beside the intercom
  kit.box(connMaxX - 0.035, 1.38, 6.08, connMaxX - 0.012, 1.84, 6.42, woodMat, { ...deco, name: 'seam_clipboard' });
  kit.box(connMaxX - 0.044, 1.43, 6.12, connMaxX - 0.035, 1.77, 6.38, labelMat, { ...deco, name: 'seam_clipboard_sheet' });
  kit.box(connMaxX - 0.056, 1.75, 6.19, connMaxX - 0.035, 1.81, 6.31, steelMat, { ...deco, name: 'seam_clipboard_clip' });

  // 5. North Wall Under "CINEMA ->": Backlit Cinema Service Poster Case + Fire Riser Pipe & Red Valve Wheel
  const cpx = -22.05, cpy = 1.54, cpW = 0.92, cpH = 0.84;
  const cpZ0 = connMaxZ - 0.095, cpZ1 = connMaxZ - 0.012;
  kit.box(cpx - cpW / 2 - 0.04, cpy + cpH / 2, cpZ0, cpx + cpW / 2 + 0.04, cpy + cpH / 2 + 0.04, cpZ1, inkMat, { ...deco, name: 'seam_conn_case' });
  kit.box(cpx - cpW / 2 - 0.04, cpy - cpH / 2 - 0.04, cpZ0, cpx + cpW / 2 + 0.04, cpy - cpH / 2, cpZ1, inkMat, { ...deco, name: 'seam_conn_case' });
  kit.box(cpx - cpW / 2 - 0.04, cpy - cpH / 2, cpZ0, cpx - cpW / 2, cpy + cpH / 2, cpZ1, inkMat, { ...deco, name: 'seam_conn_case' });
  kit.box(cpx + cpW / 2, cpy - cpH / 2, cpZ0, cpx + cpW / 2 + 0.04, cpy + cpH / 2, cpZ1, inkMat, { ...deco, name: 'seam_conn_case' });
  kit.box(cpx - cpW / 2, cpy - cpH / 2, cpZ1 - 0.015, cpx + cpW / 2, cpy + cpH / 2, cpZ1, kit.mat(0xfff1d0, { emissive: 0xffe2a8, emissiveIntensity: 0.4 }), { ...deco, name: 'seam_conn_case_back' });
  looks.poster('notice', { title: 'SUNSET CINEMA · SERVICE', body: 'Delivery access only.\nKeep fire riser & stair lane clear.\nShowtimes subject to power.', header: '#8c2f45', typeface: 'cinema' }, cpx, cpy, cpZ1 - 0.025, cpW - 0.06, cpH - 0.06, -1, { frame: false });

  // Vertical red fire-suppression riser pipe + red handwheel valve + pressure gauge in the NE corner
  const rx = -20.72, rz = connMaxZ - 0.14;
  const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, connH, 10), pipeRed);
  riser.position.set(rx, connH / 2, rz);
  riser.name = 'seam_fire_riser';
  kit.group.add(riser);
  for (const fy of [0.35, 1.45, 2.65]) {
    kit.box(rx - 0.075, fy - 0.025, rz - 0.01, rx + 0.075, fy + 0.025, fy < 1.0 ? connMaxZ - 0.03 : connMaxZ - 0.012, inkMat, { ...deco, name: 'seam_riser_clamp' });
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 12), pipeRed);
  wheel.position.set(rx, 1.32, rz - 0.095);
  wheel.name = 'seam_valve_wheel';
  kit.group.add(wheel);
  const valveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.10, 6), steelMat);
  valveStem.rotation.x = Math.PI / 2;
  valveStem.position.set(rx, 1.32, rz - 0.045);
  valveStem.name = 'seam_valve_stem';
  kit.group.add(valveStem);
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10), labelMat);
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(rx - 0.095, 1.62, rz - 0.02);
  gauge.name = 'seam_riser_gauge';
  kit.group.add(gauge);

  // 6. West Wall Breaker / Junction Cabinet (x = -23.3, z = 5.45)
  kit.box(connMinX + 0.008, 1.18, 5.10, connMinX + 0.14, 2.02, 5.80, steelMat, { ...deco, name: 'seam_west_panel' });
  kit.box(connMinX + 0.14, 1.24, 5.16, connMinX + 0.156, 1.96, 5.74, dadoMat, { ...deco, name: 'seam_west_panel_door' });
  kit.box(connMinX + 0.156, 1.52, 5.64, connMinX + 0.18, 1.68, 5.70, inkMat, { ...deco, name: 'seam_west_panel_latch' });
  kit.box(connMinX + 0.156, 1.84, 5.24, connMinX + 0.164, 1.90, 5.66, hazardY, { ...deco, name: 'seam_west_panel_stripe' });
  for (const cz of [5.28, 5.62]) {
    kit.box(connMinX + 0.045, 2.02, cz - 0.018, connMinX + 0.08, connH, cz + 0.018, steelMat, { ...deco, name: 'seam_west_conduit' });
  }

  // The cinema's front door from the Promenade: 5 one-sheets enclosed in real 0.09 m-deep 3D backlit glass poster cases
  const P = D.posters;
  const caseMat = kit.mat(0x2b2233);
  const trimMat = kit.mat(0xc9a14a);
  const backGlowMat = kit.mat(0xfff1d0, { emissive: 0xffe2a8, emissiveIntensity: 0.45 });
  const caseGlassGeos: THREE.BufferGeometry[] = [];
  const bw = 0.042; // frame border width
  const caseD0 = P.x + 0.026, caseD1 = P.x + 0.116; // 0.09 m deep backlit display case, proud of west wainscot (0.02 m)
  P.zs.forEach((z, i) => {
    const cy = floorY + P.y, hw = P.w / 2 + 0.016, hh = P.h / 2 + 0.016;
    // Recessed backlit backing board behind the poster plane
    kit.box(caseD0, cy - hh, z - hw, caseD0 + 0.016, cy + hh, z + hw, backGlowMat, { ...deco, name: 'seam_poster_back' });
    // 4-sided 0.09 m-deep dark bronze perimeter case
    kit.box(caseD0, cy + hh, z - hw - bw, caseD1, cy + hh + bw, z + hw + bw, caseMat, { ...deco, name: 'seam_poster_case' });
    kit.box(caseD0, cy - hh - bw, z - hw - bw, caseD1, cy - hh, z + hw + bw, caseMat, { ...deco, name: 'seam_poster_case' });
    kit.box(caseD0, cy - hh, z - hw - bw, caseD1, cy + hh, z - hw, caseMat, { ...deco, name: 'seam_poster_case' });
    kit.box(caseD0, cy - hh, z + hw, caseD1, cy + hh, z + hw + bw, caseMat, { ...deco, name: 'seam_poster_case' });
    // Slim brass front bezel lip
    kit.box(caseD1, cy + hh, z - hw - bw, caseD1 + 0.01, cy + hh + bw, z + hw + bw, trimMat, { ...deco, name: 'seam_poster_trim' });
    kit.box(caseD1, cy - hh - bw, z - hw - bw, caseD1 + 0.01, cy - hh, z + hw + bw, trimMat, { ...deco, name: 'seam_poster_trim' });
    kit.box(caseD1, cy - hh, z - hw - bw, caseD1 + 0.01, cy + hh, z - hw, trimMat, { ...deco, name: 'seam_poster_trim' });
    kit.box(caseD1, cy - hh, z + hw, caseD1 + 0.01, cy + hh, z + hw + bw, trimMat, { ...deco, name: 'seam_poster_trim' });
    // Interior top glow strip
    kit.box(caseD0 + 0.025, cy + hh - 0.016, z - hw + 0.02, caseD1 - 0.016, cy + hh - 0.004, z + hw - 0.02, backGlowMat, { ...deco, name: 'seam_poster_light' });
    // Poster mounted cleanly inside the recess (no duplicate default lookKit frame)
    looks.poster('notice', { title: P.films[i][0], body: P.films[i][1], header: i === 4 ? '#6b4a8c' : '#c9a14a', typeface: 'cinema' }, caseD0 + 0.028, cy, z, P.w, P.h, 'x+', { frame: false });
    // Queue front glass pane for single merged transparent mesh
    const pane = new THREE.BoxGeometry(0.006, hh * 2 - 0.008, hw * 2 - 0.008);
    pane.translate(caseD1 - 0.012, cy, z);
    caseGlassGeos.push(pane.index ? pane.toNonIndexed() : pane);
  });
  if (caseGlassGeos.length) {
    const mergedGlass = mergeGeometries(caseGlassGeos, false)!;
    for (const g of caseGlassGeos) g.dispose();
    const glassMesh = new THREE.Mesh(mergedGlass, kit.mat(0xd8eef5, { transparent: true, opacity: 0.2, roughness: 0.12, depthWrite: false }));
    glassMesh.name = 'seam_poster_glass';
    kit.group.add(glassMesh);
  }

  const S = D.stubs;
  for (let i = 0; i < S.count; i++) {
    const t = i / (S.count - 1);
    const x = S.from[0] + (S.to[0] - S.from[0]) * t + (rand() - 0.5) * 0.35;
    const z = S.from[1] + (S.to[1] - S.from[1]) * t + (rand() - 0.5) * 0.35;
    const stub = kit.box(x - 0.035, floorY + 0.02, z - 0.05, x + 0.035, floorY + 0.023, z + 0.05, kit.mat(i % 3 ? 0xf4e7c0 : 0xe8b4bc), { collide: false, name: 'seam_ticket_stub' });
    stub.rotation.y = rand() * Math.PI;
  }
}
