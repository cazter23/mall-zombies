import * as THREE from 'three';
import { parkingDetails as D } from '../../config/parkingDetails.ts';
import { parkingLot as P } from '../../config/parkingLot.ts';
import { createParkingDetailKit, type ParkingDetailMapKit } from './parkingDetailKit.ts';

export function buildParkingStreetDetails(kit: ParkingDetailMapKit): void {
  const { box, rod, sign, plane, mat } = createParkingDetailKit(kit, 'parking_street');
  const metal = mat(0x727d85, { metalness: .35 }), dark = mat(0x303740), cream = mat(0xc2b49c);
  const teal = mat(0x668e88), coral = mat(0xaf7f6e), glass = mat(0x6f8f98, { transparent: true, opacity: .22, depthWrite: false });
  const chrome = mat(0xa5afb4), rubber = mat(0x24232c);
  const rimSteel = mat(0x3a3d46);
  const adGlow = cream;
  const B = D.street.busStop;
  for (const dx of [-B.width * .4, B.width * .4]) for (const dz of [-B.length * .43, B.length * .43]) {
    rod('bus_shelter_post', [B.x + dx, .08, B.z + dz], [B.x + dx, B.height, B.z + dz], .035, metal);
  }
  box('bus_shelter_roof', B.x, B.height + .06, B.z, B.width + .25, .12, B.length + .3, teal);
  // Rear glazing with kickplate, top/bottom rails, vertical mullions & horizontal crash bar.
  const rearX = B.x - B.width * .4, rearL = B.length * .84;
  box('bus_shelter_rear_glass', rearX, 1.38, B.z, .025, 2.10, rearL, glass);
  box('bus_shelter_rear_kick', rearX, .20, B.z, .07, .24, rearL + .06, dark);
  box('bus_shelter_rear_top', rearX, B.height - .08, B.z, .07, .08, rearL + .06, dark);
  box('bus_shelter_rear_crash', rearX, 1.02, B.z, .09, .06, rearL, chrome);
  for (const dz of [-B.length * .16, B.length * .16]) {
    box('bus_shelter_rear_mullion', rearX, 1.38, B.z + dz, .065, 2.14, .055, dark);
  }
  // Side glazing with kickplates, rails, center mullions & crash bars.
  for (const dz of [-B.length * .42, B.length * .42]) {
    box('bus_shelter_side_glass', B.x, 1.38, B.z + dz, B.width * .78, 2.10, .025, glass);
    box('bus_shelter_side_kick', B.x, .20, B.z + dz, B.width * .80, .24, .07, dark);
    box('bus_shelter_side_top', B.x, B.height - .08, B.z + dz, B.width * .80, .08, .07, dark);
    box('bus_shelter_side_crash', B.x, 1.02, B.z + dz, B.width * .76, .06, .09, chrome);
    box('bus_shelter_side_mullion', B.x, 1.38, B.z + dz, .055, 2.14, .065, dark);
  }
  box('bus_bench_seat', B.x - .1, .55, B.z, .48, .1, B.length * .65, cream);
  box('bus_bench_back', B.x - .3, .85, B.z, .08, .5, B.length * .65, teal);
  for (const dz of [-.85, .85]) box('bus_bench_leg', B.x - .1, .28, B.z + dz, .32, .5, .12, metal);
  // Framed timetable display case on the inner face + 3D backlit ad-box on the outer face.
  box('bus_timetable_case', rearX + .05, 1.72, B.z, .06, .82, 1.72, dark);
  sign('bus_timetable', 'ROUTE 86 · SUNSET LOOP', { x: rearX + .085, y: 1.9, z: B.z,
    width: 1.6, height: .3, facing: 'x+', background: '#d4c7ae', color: '#3b4c51', font: 'wayfinding' });
  sign('bus_timetable_sub', 'NEXT BUS: PLEASE WAIT', { x: rearX + .085, y: 1.55, z: B.z,
    width: 1.6, height: .3, facing: 'x+', background: '#d4c7ae', color: '#5c4c55', font: 'officialBody' });
  box('bus_ad_cabinet', rearX - .10, 1.80, B.z, .16, .74, 2.18, dark);
  for (const dy of [-.35, .35]) box('bus_ad_bezel', rearX - .14, 1.80 + dy, B.z, .12, .05, 2.22, metal);
  for (const dz of [-1.07, 1.07]) box('bus_ad_bezel', rearX - .14, 1.80, B.z + dz, .12, .74, .05, metal);
  box('bus_ad_glow', rearX - .175, 1.80, B.z, .02, .62, 2.06, adGlow);
  sign('bus_ad', 'YOUR NEXT STOP: SUNSET GALLERIA', { x: rearX - .19, y: 1.8, z: B.z,
    width: 2, height: .55, facing: 'x-', background: '#536e78', color: '#ead3a5', font: 'mallBrand' });
  rod('bus_stop_pole', [69.5, .1, B.z - 2.5], [69.5, 3, B.z - 2.5], .035, metal);
  box('bus_stop_back', 69.46, 2.7, B.z - 2.5, .03, .49, 1.09, metal);
  sign('bus_stop', '86 · BUS STOP', { x: 69.44, y: 2.7, z: B.z - 2.5,
    width: 1.05, height: .45, facing: 'x-', background: '#547a7d', color: '#eadbc0', font: 'wayfinding' });

  for (const [x, z] of D.street.bins) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(.25, .22, .85, 8), teal);
    bin.name = 'parking_street_bin'; bin.position.set(x, .5, z); kit.group.add(bin);
    box('bin_lid', x, .95, z, .53, .09, .53, metal);
    box('bin_slot', x - .26, .76, z, .022, .12, .3, dark);
    for (const dz of [-.3, -.08]) box('bin_litter', x + .4, .035, z + dz, .12, .015, .17, cream, [0, .4, 0]);
  }
  const N = D.street.streetNames;
  rod('street_name_post', [N.x, .1, N.z], [N.x, 3, N.z], .035, metal);
  box('street_name_back', N.x - .032, 2.85, N.z, .028, .34, 2.24, metal);
  sign('street_name', 'SUNSET BOULEVARD', { x: N.x - .05, y: 2.85, z: N.z,
    width: 2.2, height: .3, facing: 'x-', background: '#52796d', color: '#e0d8c5', font: 'wayfinding' });
  box('street_name_cross_back', N.x, 2.5, N.z + .032, 2.04, .34, .028, metal);
  sign('street_name_cross', 'GALLERIA DRIVE', { x: N.x, y: 2.5, z: N.z + .05,
    width: 2, height: .3, facing: 1, background: '#52796d', color: '#e0d8c5', font: 'wayfinding' });

  const W = D.street.roadworks;
  box('road_repair_patch', W.x, .023, W.z, W.width, .02, W.length, dark);
  for (const dx of [-W.width / 2, W.width / 2]) for (const dz of [-W.length / 2, 0, W.length / 2]) {
    box('cone_base', W.x + dx, .05, W.z + dz, .34, .07, .34, dark);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(.14, .48, 6), coral);
    cone.name = 'parking_street_traffic_cone'; cone.position.set(W.x + dx, .32, W.z + dz); kit.group.add(cone);
    box('cone_band', W.x + dx, .32, W.z + dz, .17, .08, .17, cream);
  }
  for (const dx of [-.8, .8]) rod('barricade_leg', [W.x + dx, .1, W.z - 2.8], [W.x + dx, 1.5, W.z - 2.8], .035, metal);
  box('barricade', W.x, .95, W.z - 2.8, 2.2, .3, .1, coral);
  for (const dx of [-.7, -.1, .5]) box('barricade_stripe', W.x + dx, .95, W.z - 2.86, .28, .3, .02, cream, [0, 0, -.3]);
  box('roadworks_notice_back', W.x, 1.45, W.z - 2.78, 2.24, .39, .03, metal);
  sign('roadworks_notice', 'ROAD WORK · NO END IN SIGHT', { x: W.x, y: 1.45, z: W.z - 2.8,
    width: 2.2, height: .35, facing: -1, background: '#ba8b61', color: '#4b4146', font: 'hazard' });

  const C = D.street.stoppedCar, car = new THREE.Group();
  car.name = 'parking_street_stopped_car'; car.position.set(C.x, 0, C.z); car.rotation.y = C.yaw; kit.group.add(car);
  function carBox(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    material: THREE.Material,
    rotation: [number, number, number] | null = null,
  ): THREE.Mesh {
    const mesh = box(name, x, y, z, w, h, depth, material, rotation); car.add(mesh); return mesh;
  }
  function carCyl(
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
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.name = `parking_street_${name}`; car.add(m); return m;
  }
  carBox('stopped_body', 0, .65, 0, 1.8, .85, 4.1, mat(0x9b8f85));
  carBox('stopped_cabin', 0, 1.2, -.1, 1.55, .6, 2, dark);
  carBox('raised_bonnet', 0, 1.17, 1.28, 1.7, .06, 1.35, mat(0x9b8f85), [.5, 0, 0]);
  carBox('stopped_bumper_f', 0, .38, 2.09, 1.84, .14, .10, chrome);
  carBox('stopped_bumper_r', 0, .38, -2.09, 1.84, .14, .10, chrome);
  carBox('stopped_grille', 0, .66, 2.06, .74, .22, .03, dark);
  for (const side of [-1, 1]) for (const dz of [-1.25, 1.25]) {
    carCyl('stopped_tyre', .28, .28, .16, 12, side * .86, .28, dz, rubber, 0, 0, Math.PI / 2);
    carCyl('stopped_rim', .17, .17, .175, 12, side * .865, .28, dz, rimSteel, 0, 0, Math.PI / 2);
    carCyl('stopped_hubcap', .09, .10, .19, 10, side * .872, .28, dz, chrome, 0, 0, Math.PI / 2);
    carBox('stopped_arch', side * .91, .59, dz, .08, .06, .48, dark);
  }
  for (const dx of [-.57, .57]) carBox('stopped_lamp', dx, .75, 2.08, .25, .17, .04, cream);

  // Warm windows recessed inside the strip-mall window frames, with no additional point lights.
  for (const shop of P.scenery.shops) {
    const front = shop.x - shop.depth / 2;
    const windowGlow = mat(shop.id === 'video' ? 0x8f91ae : 0xc3ac86,
      { emissive: shop.id === 'video' ? 0x565675 : 0x9e7849, emissiveIntensity: .35 });
    for (const side of [-1, 1]) plane('shop_window_glow', front - .050, 1.8, shop.z + side * shop.width * .3,
      shop.width * .26, 1.32, windowGlow, 'x-');
    sign('shop_delivery_notice', shop.id === 'diner' ? 'BACK IN 5 MINUTES' : 'DELIVERIES AT REAR',
      { x: front - .065, y: 1.35, z: shop.z, width: .75, height: .24,
        facing: 'x-', background: '#cfbea1', color: '#564b4e', font: 'marker' });
    box('shop_aircon', shop.x + .7, shop.height + .5, shop.z + 1.2, 1.5, .65, 1.1, metal);
    for (let dz = -.4; dz <= .4; dz += .2) box('shop_aircon_grille', shop.x - .06, shop.height + .5,
      shop.z + 1.2 + dz, .025, .4, .06, dark);
  }
}
