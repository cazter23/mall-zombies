import * as THREE from 'three';
import { parkingLot as config } from '../../config/parkingLot.ts';
import { closingTime } from '../../config/closingTime.ts';
import { economy } from '../../config/economy.ts';
import { seededRandom } from '../../world/textures.ts';
import { buildParkingSurroundings } from './parkingSurroundings.ts';
import { buildParkingStreetDetails } from './parkingStreetDetails.ts';
import type { createMapKit } from '../../world/mapKit.ts';

type ParkingVehicle = (typeof config.vehicles)[number];

export interface BuildParkingLotOptions {
  zones: Parameters<ReturnType<typeof createMapKit>['shutterDoor']>[0]['zones'];
  mallWallX: number;
  wallThickness: number;
}

// All geometry, lights and textures belong to the mall kit and unload with it.
export function buildParkingLot(kit: ReturnType<typeof createMapKit>, { zones, mallWallX, wallThickness }: BuildParkingLotOptions) {
  const P = config, R = P.rect, C = P.palette, G = P.gate;
  const { box, mat, sign, group } = kit;
  const solid = (name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, material: THREE.Material) =>
    box(x0, y0, z0, x1, y1, z1, material, { name: `parking_${name}` });
  const detail = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) =>
    box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2,
      material, { name: `parking_${name}`, collide: false });
  const concrete = mat(C.concrete), paint = mat(C.stripe), metal = mat(C.fence, { metalness: .45 });
  const darkTrim = mat(0x343741), teal = mat(0x628c8c), warmGlow = mat(0xffe6b8);
  const rubber = mat(C.rubber), chrome = mat(C.chrome, { roughness: .4, metalness: .65 });
  const glass = mat(C.glass, { roughness: .3, metalness: .35 }), rimSteel = mat(0x3a3d46);
  const cyl = (
    name: string,
    rt: number,
    rb: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.name = `parking_${name}`; group.add(m); return m;
  };
  const asphalt = asphaltMaterial();
  buildParkingSurroundings(kit);
  buildParkingStreetDetails(kit);
  solid('asphalt', mallWallX, -.22, R.minZ, R.maxX, 0, R.maxZ, asphalt);
  // A flush walkway keeps the player and navigation on one continuous floor (below contact shadows at 0.007).
  detail('sidewalk', R.minX + P.sidewalkWidth / 2, .002, (R.minZ + R.maxZ) / 2,
    P.sidewalkWidth, .004, R.maxZ - R.minZ, concrete);
  for (let z = R.minZ + 2; z < R.maxZ; z += 2) {
    detail('sidewalk_joint', R.minX + P.sidewalkWidth / 2, .0045, z, P.sidewalkWidth, .001, .025, metal);
  }
  // The shared mall wall has the opening; this thin exterior finish clears its outer face.
  const wallX = R.minX + .13;
  kit.wall({ along: 'z', from: R.minZ, to: R.maxZ, at0: R.minX + .015, at1: wallX,
    height: 6.4, openings: [{ from: G.from, to: G.to, top: G.height }] }, mat(C.wall), { name: 'parking_facade' });
  detail('facade_band', wallX + .035, 4.1, (R.minZ + R.maxZ) / 2, .07, .5, R.maxZ - R.minZ - .04, teal);
  detail('facade_coping', R.minX + .20, 6.26, (R.minZ + R.maxZ) / 2, .36, .16, R.maxZ - R.minZ, concrete);
  detail('facade_cornice', wallX + .09, 6.14, (R.minZ + R.maxZ) / 2, .18, .10, R.maxZ - R.minZ - .04, mat(C.wall));

  // Vertical concrete pilasters every ~5-6 m breaking up the 30 m Mega Mart east facade (clear of vents, notices, downpipes & sign).
  for (const [pz, topY] of [[-23.7, 6.14], [-15.8, 6.14], [-7.0, 4.38], [-1.75, 6.14], [5.70, 6.14]]) {
    detail('facade_pilaster_base', wallX + .11, topY / 2, pz, .22, topY, .44, mat(C.wall));
    detail('facade_pilaster_rib', wallX + .25, topY / 2, pz, .12, Math.max(.4, topY - .2), .22, concrete);
    detail('facade_pilaster_plinth', wallX + .16, .22, pz, .34, .44, .50, concrete);
    detail('facade_pilaster_cap', wallX + .16, topY - .12, pz, .34, .22, .50, concrete);
  }

  // Recessed service-door alcove on the Mega Mart east facade (z = -3.2, clear of -4.5 vent & -1.75 pilaster).
  const sdZ = -3.2;
  detail('service_alcove_back', wallX + .02, 1.20, sdZ, .04, 2.32, 1.14, darkTrim);
  detail('service_alcove_left', wallX + .13, 1.24, sdZ - .64, .26, 2.48, .14, concrete);
  detail('service_alcove_right', wallX + .13, 1.24, sdZ + .64, .26, 2.48, .14, concrete);
  detail('service_alcove_head', wallX + .14, 2.42, sdZ, .28, .16, 1.44, concrete);
  detail('service_alcove_sill', wallX + .13, .02, sdZ, .26, .04, 1.16, metal);
  detail('service_door_leaf', wallX + .065, 1.16, sdZ, .05, 2.26, 1.06, metal);
  detail('service_door_kick', wallX + .095, .21, sdZ, .016, .32, 1.02, chrome);
  detail('service_door_bar', wallX + .125, 1.02, sdZ, .05, .055, .84, chrome);
  detail('service_door_glass_rim', wallX + .098, 1.66, sdZ + .22, .022, .42, .26, darkTrim);
  detail('service_door_glass', wallX + .116, 1.66, sdZ + .22, .012, .34, .18, glass);
  detail('service_bulkhead_base', wallX + .18, 2.66, sdZ, .14, .16, .30, darkTrim);
  detail('service_bulkhead_lens', wallX + .25, 2.66, sdZ, .04, .10, .22, warmGlow);

  // Cantilevered entrance canopy above the Mega Mart entrance vestibule (y = 3.04..3.28, clear of vestibule roof at 2.95).
  const canZ0 = -.15, canZ1 = 5.15, canZc = (canZ0 + canZ1) / 2, canLen = canZ1 - canZ0, canD = 2.22;
  detail('canopy_deck', wallX + canD / 2, 3.16, canZc, canD, .22, canLen, darkTrim);
  detail('canopy_fascia', wallX + canD + .02, 3.18, canZc, .06, .28, canLen + .06, teal);
  for (const cz of [canZ0 - .02, canZ1 + .02]) detail('canopy_fascia_side', wallX + canD / 2, 3.18, cz, canD + .06, .28, .06, teal);
  for (const cz of [canZ0 + .4, canZc - .9, canZc + .9, canZ1 - .4]) {
    detail('canopy_soffit_rib', wallX + canD / 2, 3.03, cz, canD - .12, .05, .08, concrete);
  }
  for (const cz of [canZ0 + .55, canZc, canZ1 - .55]) {
    detail('canopy_anchor', wallX + .04, 4.32, cz, .08, .20, .20, darkTrim);
    const a = new THREE.Vector3(wallX + .06, 4.32, cz), b = new THREE.Vector3(wallX + canD - .22, 3.26, cz);
    const delta = b.clone().sub(a);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, delta.length(), 6), metal);
    rod.position.copy(a).add(b).multiplyScalar(.5);
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    rod.name = 'parking_canopy_tierod'; group.add(rod);
  }

  // 3D backlit MEGA MART sign cabinet + framed RETURN TO MEGA MART fascia box.
  detail('facade_sign_cab', wallX + .12, 4.95, -8, .24, 1.06, 12.26, darkTrim);
  detail('facade_sign_trim_top', wallX + .15, 5.48, -8, .30, .08, 12.34, chrome);
  detail('facade_sign_trim_bot', wallX + .15, 4.42, -8, .30, .08, 12.34, chrome);
  for (const dz of [-6.14, 6.14]) detail('facade_sign_trim_side', wallX + .15, 4.95, -8 + dz, .30, .98, .08, chrome);
  detail('facade_sign_glow_top', wallX + .23, 5.41, -8, .05, .05, 12.06, warmGlow);
  detail('facade_sign_glow_bot', wallX + .23, 4.49, -8, .05, .05, 12.06, warmGlow);
  sign('MEGA MART · CUSTOMER PARKING', { x: wallX + .246, y: 4.95, z: -8,
    width: 12, height: .85, facing: 'x+', background: '#264653', color: '#ffe2a3', font: 'martBrand' }).name = 'parking_facade_sign';
  detail('return_sign_cab', wallX + .06, 3.55, 2.5, .12, .50, 3.54, darkTrim);
  sign('RETURN TO MEGA MART', { x: wallX + .126, y: 3.55, z: 2.5,
    width: 3.4, height: .4, facing: 'x+', background: '#264653', color: '#fff0ce', font: 'wayfinding' }).name = 'parking_return_sign';
  const door = kit.shutterDoor({ id: 'parkingLot', label: 'Customer Parking', price: economy.doors.parkingLot,
    opensZone: 'parkingLot', zones, doorway: { minX: mallWallX, maxX: mallWallX + wallThickness,
      minZ: G.from, maxZ: G.to, height: G.height }, text: 'PARKING CLOSED' });

  // Concrete base and metal fence: one faithful collider per side, with no climbable ledges.
  const B = P.boundary;
  fence('north', R.minX, R.maxZ, R.maxX, R.maxZ + B.thickness);
  fence('south', R.minX, R.minZ - B.thickness, R.maxX, R.minZ);
  fence('east', R.maxX, R.minZ - B.thickness, R.maxX + B.thickness, R.maxZ + B.thickness);
  function fence(id: string, x0: number, z0: number, x1: number, z1: number): void {
    // Closely spaced bars match the boundary volume; bullets pass through the gaps.
    const collider = kit.addCollider(x0, 0, z0, x1, B.height, z1);
    collider.ignoreShots = true;
    const alongX = x1 - x0 > z1 - z0, length = alongX ? x1 - x0 : z1 - z0;
    detail(`${id}_base`, (x0 + x1) / 2, .15, (z0 + z1) / 2, x1 - x0, .3, z1 - z0, concrete);
    for (const y of [.65, 2.9]) detail(`${id}_rail`, (x0 + x1) / 2, y, (z0 + z1) / 2,
      alongX ? length : .075, .07, alongX ? .075 : length, metal);
    for (let at = .12; at < length; at += .42) detail(`${id}_bar`, alongX ? x0 + at : (x0 + x1) / 2,
      1.83, alongX ? (z0 + z1) / 2 : z0 + at, .045, 3.06, .045, metal);
  }
  // A locked vehicle gate makes the perimeter's dead end legible.
  detail('exit_notice_back', 51, 2.1, R.minZ + .07, 6.48, .66, .03, metal);
  sign('EXIT CLOSED · PLEASE REMAIN A CUSTOMER', { x: 51, y: 2.1, z: R.minZ + .09,
    width: 6.4, height: .6, facing: 1, background: '#93566b', color: '#ffe7bb', font: 'stencil' }).name = 'parking_exit_notice';
  for (const spawn of P.spawns) {
    const east = spawn.id === 'eastFence';
    detail(`spawn_notice_back_${spawn.id}`, east ? R.maxX - .07 : spawn.x, .72,
      east ? spawn.z : spawn.z > 0 ? R.maxZ - .07 : R.minZ + .07,
      east ? .03 : 1.66, .34, east ? 1.66 : .03, metal);
    sign('KEEP CLEAR', { x: east ? R.maxX - .09 : spawn.x, y: .72,
      z: east ? spawn.z : spawn.z > 0 ? R.maxZ - .09 : R.minZ + .09,
      width: 1.6, height: .3, facing: east ? 'x-' : spawn.z > 0 ? -1 : 1,
      background: '#d6b16e', color: '#3f3543', style: 'hazard', font: 'hazard' }).name = `parking_spawn_notice_${spawn.id}`;
  }

  // One row with empty bays between the vehicles and broad lanes on all four sides.
  const bays = P.bays;
  for (let x = bays.fromX; x <= bays.toX + .01; x += bays.spacing) {
    detail('bay_line', x, .014, (bays.minZ + bays.maxZ) / 2, .09, .012, bays.maxZ - bays.minZ, paint);
    if (x < bays.toX) detail('bay_end', x + 1.75, .014, bays.minZ, 3.42, .012, .09, paint);
  }
  for (let x = 39; x < 60; x += 4) detail('lane_dash', x, .015, -3.5, 1.7, .012, .11, paint);
  for (let z = -20; z < -14; z += .6) detail('crosswalk', 36.5, .026, z, 3.2, .012, .28, paint);
  for (const vehicle of P.vehicles) buildVehicle(vehicle);

  function buildVehicle(v: ParkingVehicle): void {
    const { x, z, width: w, length: d, height: h } = v;
    const front = z + d / 2, back = z - d / 2, hoodLen = .28;
    const body = mat(v.color, { roughness: .66, metalness: .18 }), trim = mat(v.stripe);
    // Full-height body silhouettes and matching colliders prevent safe spots on roofs.
    solid(`${v.id}_body`, x - w / 2, .25, z - d / 2, x + w / 2, h, z + d / 2, body);
    detail(`${v.id}_roof`, x, h + .045, z, w + .08, .09, d + .06, trim);

    // Stepped front hood nose (+Z end) + recessed grille cavity with horizontal slats + headlights.
    detail('car_hood', x, .79, front + hoodLen / 2, w - .10, .74, hoodLen, body);
    detail('car_hood_lip', x, 1.18, front + hoodLen * .42, w - .16, .06, hoodLen * .84, trim);
    detail('car_grille_recess', x, .83, front + hoodLen + .005, w * .48, .28, .025, darkTrim);
    for (const gy of [.76, .83, .90]) detail('car_grille_slat', x, gy, front + hoodLen + .022, w * .44, .022, .018, chrome);
    // Heavy front & rear bumpers with black rubber bumperettes.
    detail('car_bumper_front', x, .44, front + hoodLen + .055, w + .06, .18, .11, chrome);
    detail('car_bumper_rear', x, .44, back - .055, w + .08, .18, .10, chrome);
    for (const bx of [-w * .28, w * .28]) {
      detail('car_bumperette', x + bx, .46, front + hoodLen + .11, .11, .21, .04, rubber);
      detail('car_bumperette', x + bx, .46, back - .11, .11, .21, .04, rubber);
    }

    // Slightly raked recessed front windshield + dark perimeter frame.
    const wsY = h - .54, wsZ = front + .075, wsW = w - .24, wsH = .72;
    const wsFrame = detail('car_windshield_frame', x, wsY, wsZ - .012, wsW + .10, wsH + .09, .045, darkTrim);
    wsFrame.rotation.x = -.15;
    const wsPane = detail('car_windshield', x, wsY, wsZ + .012, wsW, wsH, .016, glass);
    wsPane.rotation.x = -.15;
    const wsPillar = detail('car_windshield_pillar', x, wsY, wsZ + .022, .045, wsH + .04, .02, darkTrim);
    wsPillar.rotation.x = -.15;
    // Framed rear window.
    detail('car_rear_window_frame', x, h - .55, back - .012, w - .20, .74, .03, darkTrim);
    detail('car_rear_window', x, h - .55, back - .030, w - .30, .64, .016, glass);

    // Front headlights & amber turn signals on the hood nose; rear tail lights on the back face.
    for (const dx of [-w * .36, w * .36]) {
      detail('car_light_bezel', x + dx, .88, front + hoodLen + .014, .38, .26, .03, darkTrim);
      detail('car_light', x + dx, .88, front + hoodLen + .03, .30, .20, .025, mat(0xe7ce8e));
      detail('car_taillight_bezel', x + dx, .90, back - .015, .36, .25, .03, darkTrim);
      detail('car_taillight', x + dx, .90, back - .03, .28, .19, .025, mat(0xa24c60));
    }

    for (const side of [-1, 1]) {
      const sx = x + side * (w / 2);
      detail('car_side_stripe', sx + side * .016, .83, z, .024, .24, d - .15, trim);
      // Rotated CylinderGeometry wheels (outer tyre + recessed rim + hubcap + wheel-arch flares).
      for (const dz of [-d * .29, d * .29]) {
        const wz = z + dz;
        cyl('car_tyre', .32, .32, .16, 12, sx + side * .015, .32, wz, rubber, 0, 0, Math.PI / 2);
        cyl('car_rim', .20, .20, .175, 12, sx + side * .022, .32, wz, rimSteel, 0, 0, Math.PI / 2);
        cyl('car_hubcap', .11, .13, .19, 10, sx + side * .028, .32, wz, chrome, 0, 0, Math.PI / 2);
        // 3-piece wheel-arch flare framing the tyre.
        detail('car_arch_top', sx + side * .045, .67, wz, .09, .065, .52, darkTrim);
        const fCheek = detail('car_arch_cheek', sx + side * .045, .51, wz + .32, .085, .34, .065, darkTrim);
        fCheek.rotation.x = -.42;
        const rCheek = detail('car_arch_cheek', sx + side * .045, .51, wz - .32, .085, .34, .065, darkTrim);
        rCheek.rotation.x = .42;
      }
      // Framed side windows + chrome door handles.
      for (const dz of [-d * .29, 0, d * .29]) {
        const winL = d * .22;
        detail('car_window_frame', sx + side * .014, h - .55, z + dz, .028, .72, winL + .08, darkTrim);
        detail('car_window', sx + side * .025, h - .55, z + dz, .016, .62, winL, glass);
        detail('car_handle', sx + side * .04, h - 1.03, z + dz + .3, .045, .045, .23, chrome);
      }
    }
    if (v.id === 'delivery') sign('SUNSET GALLERIA · SAME DAY DELIVERY*', { x: x + w / 2 + .04, y: 1.12, z,
      width: 3.7, height: .32, facing: 'x+', background: '#b86476', color: '#fff0ce', font: 'mallBrand' }).name = 'parking_van_logo';
  }
  // The ticket machine rides on the van's west side, opposite the east-side start prompt. It adds no solid in the
  // gaps between vans, the routes around their ends, the Mega Mart exit approach or any fence spawn.
  const van = P.vehicles.find(({ id }) => id === 'abandoned')!;
  const machine = closingTime.validation;
  const machineX = van.x - van.width / 2;
  for (const { name, min, max, color } of machine.parts) {
    box(machineX + min[0], min[1], van.z + min[2], machineX + max[0], max[1], van.z + max[2],
      mat(color), { name, collide: false });
  }
  const { text, offset, ...machineSign } = machine.sign;
  sign(text, { ...machineSign, x: machineX - offset, z: van.z, facing: 'x-' }).name = 'validation_sign';
  const validation = {
    position: new THREE.Vector3(machineX - machine.promptOffset, machine.promptHeight, van.z),
    normal: new THREE.Vector3(-1, 0, 0),
  };

  const lamps = P.lamps.map(l => {
    solid('lamp_post', l.x - .11, 0, l.z - .11, l.x + .11, l.y + .3, l.z + .11, metal);
    // Octagonal concrete bumper base (~0.52 m tall) + hazard collar + luminaire brace.
    cyl('lamp_bumper', .28, .32, .50, 8, l.x, .25, l.z, concrete);
    cyl('lamp_bumper_cap', .22, .28, .06, 8, l.x, .53, l.z, concrete);
    cyl('lamp_bumper_band', .295, .30, .08, 8, l.x, .40, l.z, paint);
    detail('lamp_arm', l.x + .55, l.y + .2, l.z, 1.2, .14, .15, metal);
    const brace = detail('lamp_brace', l.x + .38, l.y - .02, l.z, .64, .06, .06, metal);
    brace.rotation.z = .62;
    detail('lamp_housing', l.x + 1.1, l.y + .1, l.z, .8, .22, .5, metal);
    detail('lamp_lens', l.x + 1.1, l.y - .025, l.z, .66, .025, .4,
      mat(l.color, { emissive: l.color, emissiveIntensity: .7 }));
    const light = new THREE.PointLight(l.color, l.intensity, l.distance, 2);
    light.position.set(l.x + 1.1, l.y - .1, l.z); group.add(light); return light;
  });
  // Empty bags and oil stains sit on the asphalt and never shrink the routes.
  const random = seededRandom(198610);
  for (let i = 0; i < 20; i++) {
    const x = 38 + random() * 23, z = R.minZ + .4 + random() * 1.2;
    const litter = detail('litter', x, .025, z, .12 + random() * .18, .018, .14, mat(0xc6b29d));
    litter.rotation.y = random() * Math.PI;
  }
  const sky = buildSky();

  return { door, lamps, validation, sky, // (sky: the sunset dome; the dusk recolours it, maps/mall/mall.js setDusk)
    spawns: P.spawns.map(s => ({ name: `spawn_parkingLot_${s.id}`, zone: 'parkingLot', position: new THREE.Vector3(s.x, 0, s.z) })),
    // (outdoors: what stands outside every room can be seen from here, over the fence: fx/roomCulling.js tagOutside)
    room: { id: 'parkingLot', ...R, minY: -.3, maxY: 12, outdoors: true },
    portal: { a: 'megaMart', b: 'parkingLot', door: door.id, minX: mallWallX, maxX: R.minX + .14,
      minY: 0, maxY: G.height, minZ: G.from, maxZ: G.to },
  };

  function asphaltMaterial() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!, random = seededRandom(863);
    ctx.fillStyle = C.asphalt; ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = random() > .5 ? '#57535d' : '#3c3a46';
      ctx.fillRect(random() * 128, random() * 128, 1, 1);
    }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(12, 12);
    return new THREE.MeshStandardMaterial({ map: texture, roughness: .98 });
  }
  function buildSky() {
    const geometry = new THREE.SphereGeometry(P.sky.radius, 32, 16);
    const canvas = document.createElement('canvas');
    const W = 512, H = 256;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const rand = seededRandom(198609);

    // Multi-stop sunset gradient from horizon (y = H * 0.5) up to zenith (y = 0) and dusk ground below.
    const zenithHex = '#' + P.sky.zenith.toString(16).padStart(6, '0');
    const horizonHex = '#' + P.sky.horizon.toString(16).padStart(6, '0');
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0.0, zenithHex);
    skyGrad.addColorStop(0.24, '#4c3e68');
    skyGrad.addColorStop(0.40, '#a66b85');
    skyGrad.addColorStop(0.50, horizonHex);
    skyGrad.addColorStop(0.54, '#c77c6d');
    skyGrad.addColorStop(1.0, '#2d2638');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Faint upper-sky stars (stand out more once dusk multiplies the sky colour down).
    for (let i = 0; i < 95; i++) {
      const sx = rand() * W;
      const sy = rand() * H * 0.34;
      const alpha = (0.25 + rand() * 0.55) * (1 - sy / (H * 0.38));
      const r = rand() > 0.85 ? 1.4 : 0.85;
      ctx.fillStyle = `rgba(255,244,228,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Low warm sun disc and soft atmospheric halo near the eastern/south-eastern horizon.
    const sunX = W * 0.62, sunY = H * 0.455;
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 68);
    halo.addColorStop(0, 'rgba(255,232,188,0.85)');
    halo.addColorStop(0.28, 'rgba(255,178,128,0.42)');
    halo.addColorStop(0.65, 'rgba(232,126,136,0.12)');
    halo.addColorStop(1, 'rgba(232,126,136,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 70, sunY - 70, 140, 140);
    ctx.fillStyle = '#fff1cf';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 10, 0, Math.PI * 2);
    ctx.fill();

    // Soft layered sunset clouds with warm underside glow (built from overlapping radial puffs).
    for (let i = 0; i < 24; i++) {
      const cx = rand() * W;
      const cy = H * (0.24 + rand() * 0.21);
      const puffs = 3 + Math.floor(rand() * 3);
      for (let j = 0; j < puffs; j++) {
        const px = cx + (j - puffs / 2) * (10 + rand() * 14);
        const py = cy + (rand() - 0.5) * 6;
        const rx = 18 + rand() * 24;
        const cg = ctx.createRadialGradient(px, py + rx * 0.14, 1, px, py, rx);
        cg.addColorStop(0, 'rgba(255,204,166,0.22)');
        cg.addColorStop(0.55, 'rgba(130,86,120,0.16)');
        cg.addColorStop(1, 'rgba(92,68,108,0)');
        ctx.fillStyle = cg;
        ctx.fillRect(px - rx, py - rx * 0.45, rx * 2, rx * 0.9);
      }
    }

    // Subtle dark treeline and strip-mall silhouette hugging the horizon.
    ctx.fillStyle = '#2a2234';
    const hy = H * 0.51;
    ctx.fillRect(0, hy + 2, W, H * 0.08);
    for (let x = 0; x < W; x += 6) {
      const h = 3 + rand() * 6 + (Math.sin(x * 0.045) > 0.45 ? 4 : 0);
      ctx.fillRect(x, hy - h + 3, 7, h + 2);
    }

    const skyTex = new THREE.CanvasTexture(canvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false }));
    // (fog: false: the haze would wash a sky 135 m away to a flat colour)
    sky.name = 'parking_sunset_sky'; sky.position.fromArray(P.sky.center); sky.renderOrder = -100;
    // Preserve the authored sunset texture through static batching.
    sky.userData.dynamic = true; group.add(sky);
    return sky;
  }
}
