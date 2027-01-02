import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { parkingLot } from '../../config/parkingLot.ts';
import { drawType } from '../../world/typeKit.ts';
import type { MapSignOptions, createMapKit } from '../../world/mapKit.ts';

type ParkingSurroundingsKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'sign' | 'mat' | 'group'>;

// Scenic streets and businesses sit beyond the fenced play space. No colliders
// or real lights: distance, batching and the existing lighting keep this inexpensive.
export function buildParkingSurroundings(kit: ParkingSurroundingsKit): void {
  const S = parkingLot.scenery, R = S.road, C = S.crossStreet;
  const { mat, group } = kit;
  const concrete = mat(0xada4a3), asphalt = mat(0x484551), grass = mat(0x646e66);
  const paint = mat(0xd8c79d), metal = mat(0x5a5965), glass = mat(0x344453);
  const wood = mat(0x786968), leaf = mat(0x4a635c), darkLeaf = mat(0x405651);
  const dark = mat(0x303740), chrome = mat(0xa5afb4);
  const rubber = mat(0x24232c), rimSteel = mat(0x3a3d46);
  function box(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    rotation: [number, number, number] | null = null,
  ): THREE.Mesh {
    const mesh = kit.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2,
      material, { name: `parking_scenery_${name}`, collide: false });
    if (rotation) mesh.rotation.set(...rotation);
    return mesh;
  }
  function cyl(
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
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.name = `parking_scenery_${name}`; group.add(m); return m;
  }
  function label(name: string, text: string, options: MapSignOptions): THREE.Mesh {
    const mesh = kit.sign(text, options); mesh.name = `parking_scenery_${name}`; return mesh;
  }
  const G = S.ground;
  box('ground', (G.minX + G.maxX) / 2, -.16, (G.minZ + G.maxZ) / 2,
    G.maxX - G.minX, .1, G.maxZ - G.minZ, grass);
  box('street', (R.minX + R.maxX) / 2, -.035, (R.minZ + R.maxZ) / 2,
    R.maxX - R.minX, .05, R.maxZ - R.minZ, asphalt);
  for (const [from, to] of [[C.minX, R.minX], [R.maxX, C.maxX]]) {
    box('cross_street', (from + to) / 2, -.035, (C.minZ + C.maxZ) / 2,
      to - from, .05, C.maxZ - C.minZ, asphalt);
  }
  const sw = S.sidewalkWidth, curb = S.curbHeight;
  for (const x of [R.minX - sw / 2, R.maxX + sw / 2]) {
    for (const [from, to] of [[R.minZ, C.minZ], [C.maxZ, R.maxZ]]) {
      box('sidewalk', x, curb / 2 - .08, (from + to) / 2, sw, curb, to - from, concrete);
      for (let z = from + 2; z < to; z += 3) box('sidewalk_joint', x, curb - .073, z, sw - .04, .008, .025, metal);
    }
  }
  for (let z = R.minZ + 3; z < R.maxZ; z += 5) {
    if (z > C.minZ - 2 && z < C.maxZ + 2) continue;
    for (const dx of [-.1, .1]) box('road_center', 75 + dx, .008, z, .055, .012, 2.5, paint);
  }
  for (let x = C.minX + 3; x < C.maxX; x += 5) {
    if (x > R.minX - 2 && x < R.maxX + 2) continue;
    box('cross_center', x, .008, (C.minZ + C.maxZ) / 2, 2.5, .012, .08, paint);
  }
  for (let x = R.minX + .4; x < R.maxX; x += 1) {
    for (const z of [C.minZ - 1.5, C.maxZ + 1.5]) box('crosswalk', x, .015, z, .5, .012, 1.7, concrete);
  }

  // Hedge islands break up the fence line, with gaps preserving each spawn's silhouette.
  for (const z of [-19, -12, 1, 13, 28]) {
    box('hedge_bed', 65.7, .04, z, 2.4, .1, 4.8, concrete);
    box('hedge', 65.7, .57, z, 1.8, 1, 4.1, leaf);
  }
  for (const [i, [x, z]] of S.trees.entries()) {
    box('tree_trunk', x, 1.35, z, .3, 2.9, .3, wood);
    for (const [y, radius] of [[3.2, 1.6], [4.5, 1.25]]) {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(radius + (i % 3) * .13, 0), i % 2 ? leaf : darkLeaf);
      crown.name = 'parking_scenery_tree_crown'; crown.position.set(x, y, z); group.add(crown);
    }
  }

  for (const shop of S.shops) {
    const { x, z, width: w, depth: d, height: h } = shop;
    const front = x - d / 2, wall = mat(shop.color), accent = mat(shop.accent);
    box(`${shop.id}_body`, x, h / 2, z, d, h, w, wall);
    box(`${shop.id}_roof`, x, h + .12, z, d + .45, .24, w + .45, metal);
    box(`${shop.id}_fascia`, front - .10, h - .65, z, .20, .86, w - .08, accent);
    box(`${shop.id}_apron`, (front + R.maxX + sw) / 2, .015, z,
      front - R.maxX - sw, .05, w + 1.4, asphalt);
    // 0.18 m-deep framed storefront windows with jambs, headers, deep sills & recessed glazing.
    for (const dz of [-w * .3, w * .3]) {
      const winW = w * .29, wz = z + dz;
      box(`${shop.id}_window`, front - .025, 1.8, wz, .03, 1.5, winW, glass);
      box(`${shop.id}_win_sill`, front - .10, 1.00, wz, .20, .10, winW + .24, concrete);
      box(`${shop.id}_win_head`, front - .09, 2.58, wz, .18, .10, winW + .24, accent);
      for (const s of [-1, 1]) {
        box(`${shop.id}_win_jamb`, front - .09, 1.80, wz + s * (winW / 2 + .06), .18, 1.54, .12, accent);
      }
      for (const offset of [-.45, .45]) box('window_mullion', front - .065, 1.8, wz + offset, .05, 1.50, .045, dark);
    }
    // Recessed doorway alcove (0.22 m surround frame, transom, kickplate & chrome crash bar).
    box(`${shop.id}_door_frame_l`, front - .11, 1.24, z - .66, .22, 2.48, .14, accent);
    box(`${shop.id}_door_frame_r`, front - .11, 1.24, z + .66, .22, 2.48, .14, accent);
    box(`${shop.id}_door_head`, front - .11, 2.44, z, .22, .14, 1.46, accent);
    box(`${shop.id}_door_transom`, front - .06, 2.12, z, .08, .06, 1.18, dark);
    box(`${shop.id}_door`, front - .03, 1.15, z, .04, 2.3, 1.15, glass);
    box(`${shop.id}_door_kick`, front - .055, .18, z, .03, .32, 1.12, metal);
    box(`${shop.id}_door_crash`, front - .08, 1.02, z, .05, .06, .96, chrome);
    // Sloped ribbed awning with front valance lip & diagonal wall-brace brackets.
    const awnW = w * .82, awnD = 1.22, awnX = front - awnD / 2, awnY = 2.90;
    box(`${shop.id}_awning`, awnX, awnY, z, awnD, .10, awnW, accent, [0, 0, .26]);
    for (let i = -3; i <= 3; i++) {
      box(`${shop.id}_awning_rib`, awnX, awnY + .055, z + i * (awnW / 7), awnD - .04, .035, .16, i % 2 ? paint : dark, [0, 0, .26]);
    }
    box(`${shop.id}_awning_valance`, front - awnD + .02, awnY - .24, z, .06, .20, awnW, accent);
    for (const dz of [-awnW * .38, awnW * .38]) {
      box(`${shop.id}_awning_brace`, front - awnD * .44, awnY - .38, z + dz, .92, .055, .055, dark, [0, 0, .62]);
    }
    label(`${shop.id}_sign`, shop.sign, { x: front - .208, y: h - .65, z,
      width: w - .6, height: .65, facing: 'x-', background: '#394454', color: shop.ink, ...(shop.font ? { font: shop.font } : {}) });
    box(`${shop.id}_sub_back`, front - .055, .6, z, .04, .32, w - .74, dark);
    label(`${shop.id}_sub`, shop.sub, { x: front - .08, y: .6, z,
      width: w - .8, height: .28, facing: 'x-', background: '#d9c7aa', color: '#514451', font: 'typewriter' });
    // Wheel stops and bay stripes make these read as roadside businesses.
    for (let dz = -w / 2 + 1; dz < w / 2; dz += 3) {
      box('shop_bay', front - 3, .052, z + dz, 4.2, .012, .08, paint);
      box('shop_wheel_stop', front - .8, .17, z + dz + .9, .16, .25, 1.5, concrete);
    }
  }
  // Merge distant rooftop parapets, coping & HVAC boxes into one vertex-colored mesh so wide distant roofs never split across cells.
  const distantRooftopGeos: THREE.BufferGeometry[] = [];
  const addDistantRoofPart = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number): void => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    const col = new THREE.Color(hex), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    distantRooftopGeos.push(g);
  };
  for (const [x, z, w, h, d] of S.distantBuildings) {
    box('distant_building', x, h / 2 - .1, z, w, h, d, mat(0x7e7c8b));
    box('distant_roof', x, h, z, w + .3, .2, d + .3, metal);
    // Raised perimeter roof parapet + coping cap + rooftop HVAC units.
    const py = h + .42, pH = .64, pt = .32;
    addDistantRoofPart(x, py, z + d / 2 - pt / 2, w, pH, pt, 0x7e7c8b);
    addDistantRoofPart(x, py, z - d / 2 + pt / 2, w, pH, pt, 0x7e7c8b);
    addDistantRoofPart(x + w / 2 - pt / 2, py, z, pt, pH, d - pt * 2, 0x7e7c8b);
    addDistantRoofPart(x - w / 2 + pt / 2, py, z, pt, pH, d - pt * 2, 0x7e7c8b);
    addDistantRoofPart(x, h + .78, z + d / 2 - pt / 2, w + .16, .10, pt + .14, 0xada4a3);
    addDistantRoofPart(x, h + .78, z - d / 2 + pt / 2, w + .16, .10, pt + .14, 0xada4a3);
    for (const dx of [-w * .24, w * .22]) {
      addDistantRoofPart(x + dx, h + .62, z, 2.6, 1.05, 1.9, 0x5a5965);
      addDistantRoofPart(x + dx, h + .62, z + .97, 2.0, .65, .05, 0x303740);
      addDistantRoofPart(x + dx, h + 1.18, z, 2.75, .08, 2.05, 0xada4a3);
    }
    for (let dx = -w / 2 + 1.5; dx < w / 2; dx += 3) {
      for (const y of [2.5, 5.5]) {
        box('distant_window', x + dx, y, z + d / 2 + .025, 1.3, 1.3, .03, glass);
        box('distant_win_sill', x + dx, y - .68, z + d / 2 + .05, 1.44, .09, .10, concrete);
      }
    }
  }
  const distantRooftops = new THREE.Mesh(
    mergeGeometries(distantRooftopGeos),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }),
  );
  distantRooftops.name = 'parking_scenery_distant_rooftops';
  group.add(distantRooftops);
  for (const g of distantRooftopGeos) g.dispose();
  for (const [x, z, color] of S.parkedCars) {
    box('distant_car', x, .65, z, 4, .85, 1.8, mat(color, { roughness: .6 }));
    box('distant_car_cabin', x - .15, 1.25, z, 2.1, .65, 1.55, glass);
    box('distant_bumper_f', x + 2.04, .38, z, .10, .14, 1.84, chrome);
    box('distant_bumper_r', x - 2.04, .38, z, .10, .14, 1.84, chrome);
    for (const dx of [-1.2, 1.2]) for (const side of [-1, 1]) {
      const wz = z + side * .86;
      cyl('distant_tyre', .27, .27, .16, 10, x + dx, .27, wz, rubber, Math.PI / 2, 0, 0);
      cyl('distant_rim', .16, .16, .175, 10, x + dx, .27, wz + side * .006, rimSteel, Math.PI / 2, 0, 0);
      cyl('distant_hubcap', .09, .10, .19, 8, x + dx, .27, wz + side * .012, chrome, Math.PI / 2, 0, 0);
      box('distant_arch', x + dx, .58, z + side * .91, .46, .06, .08, dark);
    }
  }

  for (const [x, z] of S.poles) {
    box('utility_pole', x, 4.3, z, .24, 8.6, .24, wood);
    box('utility_crossbar', x, 7.9, z, .17, .15, 2.4, wood);
    box('street_light_arm', x - 1, 6.1, z, 2, .12, .12, metal);
    box('street_light', x - 1.9, 6.02, z, .65, .12, .36, mat(0xe8c895, { emissive: 0xc8a575, emissiveIntensity: .45 }));
  }
  // Thin cylinders batch with the poles; a shallow sag makes the overhead wires legible.
  for (let i = 1; i < S.poles.length; i++) {
    const [x0, z0] = S.poles[i - 1], [x1, z1] = S.poles[i];
    for (const offset of [-.8, .8]) {
      const points = [new THREE.Vector3(x0, 7.95, z0 + offset),
        new THREE.Vector3((x0 + x1) / 2, 7.2, (z0 + z1) / 2 + offset), new THREE.Vector3(x1, 7.95, z1 + offset)];
      for (let j = 1; j < points.length; j++) {
        const delta = points[j].clone().sub(points[j - 1]);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, delta.length(), 4), metal);
        wire.name = 'parking_scenery_wire'; wire.position.copy(points[j]).add(points[j - 1]).multiplyScalar(.5);
        wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()); group.add(wire);
      }
    }
  }
  const p = S.pylon;
  box('pylon_post', p.x, p.height / 2, p.z, .35, p.height, .35, metal);
  box('pylon_case', p.x, p.height - 1.3, p.z, .35, 2.7, 4.8, mat(0x557d7d));
  for (const side of [-1, 1]) {
    label('pylon_title', 'SUNSET GALLERIA', { x: p.x + side * .205, y: p.height - .7, z: p.z,
      width: 4.5, height: .75, facing: side < 0 ? 'x-' : 'x+', background: '#344954', color: '#edc986', font: 'mallBrand' });
    label('pylon_hours', 'OPEN FOREVER', { x: p.x + side * .205, y: p.height - 1.6, z: p.z,
      width: 4.5, height: .5, facing: side < 0 ? 'x-' : 'x+', background: '#344954', color: '#e8c9ca', font: 'wayfinding' });
  }
  // Octagonal 3D stop sign: extruded octagonal metal backing + post clamp collar + upright octagonal STOP face.
  const sx = R.minX - 1, sz = C.maxZ + 2;
  box('stop_post', sx, 1.3, sz, .08, 2.6, .08, metal);
  box('stop_collar', sx, 2.25, sz + .02, .12, .14, .10, dark);
  const stopBack = new THREE.Mesh(new THREE.CylinderGeometry(.41, .41, .035, 8, 1, false, Math.PI / 8), metal);
  stopBack.rotation.x = Math.PI / 2;
  stopBack.position.set(sx, 2.25, sz + .062);
  stopBack.name = 'parking_scenery_stop_sign_back';
  group.add(stopBack);
  const stopCanvas = document.createElement('canvas'); stopCanvas.width = stopCanvas.height = 256;
  const sc = stopCanvas.getContext('2d')!;
  const drawOct = (r: number, fill: string | null, stroke?: string, lw?: number): void => {
    sc.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      const px = 128 + Math.cos(a) * r, py = 128 + Math.sin(a) * r;
      if (i === 0) sc.moveTo(px, py); else sc.lineTo(px, py);
    }
    sc.closePath();
    if (fill) { sc.fillStyle = fill; sc.fill(); }
    if (stroke) { sc.strokeStyle = stroke; if (lw !== undefined) sc.lineWidth = lw; sc.stroke(); }
  };
  drawOct(124, '#954f61');
  drawOct(111, null, '#f7e4d7', 8);
  drawType(sc, 'STOP', 128, 130, { role: 'stencil', size: 70, fill: '#f7e4d7', maxWidth: 192 });
  const stopTex = new THREE.CanvasTexture(stopCanvas); stopTex.colorSpace = THREE.SRGBColorSpace;
  const stopFace = new THREE.Mesh(
    new THREE.CircleGeometry(.40, 8, Math.PI / 8),
    new THREE.MeshStandardMaterial({ map: stopTex, roughness: .75 }),
  );
  stopFace.position.set(sx, 2.25, sz + .082);
  stopFace.name = 'parking_scenery_stop_sign';
  group.add(stopFace);
}
