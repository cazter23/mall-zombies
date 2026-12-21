// =============================================================================
// THE PRIZE COUNTER's BOOTH ("REDEMPTION"; the feature: game/features/prizeCounter.js; numbers in config/clawMachine.js prizeCounter).
// A fixed booth against a wall where GRAB-A-GUN's prize tickets buy small things: a counter with five 3D miniature prizes on
// angled acrylic risers behind 3D framed glass, 3D ticket price tags & tilted placards, three 0.22 m-deep back-wall shelves
// stocked with 3D plushies, and a bored teenage animatronic in a staff polo and cap, chewing gum, who does not look up.
// ONE solid collider (2.3 m, so it can't be stood on), never moved.
//
//   buildPrizeCounter({ kit, back, faces, floorY }) -> { position, normal, slots: [{ id, position }] }
//     slots   one interaction point per prize, left to right as you face it (config order), on the counter's front edge
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clawMachine } from '../../config/clawMachine.js';
import { wallFrame } from './clawCabinet.js';
import { drawType } from '../../world/typeKit.js';

const PRIZE_BOOTH = {
  colors: {
    body: 0x6b3fa0, // grape (the claw is hot pink, the RESTOCK-O-MATIC orange)
    bodyDark: 0x45246e,
    top: 0xfff1c9,
    chrome: 0xc9ccd4,
    trim: 0x1d1626,
    glass: 0xbfe8ff,
    polo: 0x2fb7a8, // the staff polo
    skin: 0xf0c8a0,
    cap: 0xff4fa3,
    gum: 0xff8fc7,
  },
  slotSpacing: 0.52, // between prizes
  topY: 1.0, // the counter top
};

const FACING_YAW = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const texture = (c) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

const SHORT_NAMES = {
  ammo: 'AMMO REFILL',
  slowClaw: 'SLOW CLAW',
  attachment: 'ATTACHMENT',
  freeGrab: 'FREE GRAB',
  keychain: 'SUNNY CHARM',
};

let art = null;
function boothArt() {
  if (art) return art;
  // The header: "REDEMPTION" in tickets-orange on grape, a strip of ticket stubs under it.
  const header = canvas(512, 80);
  {
    const ctx = header.getContext('2d');
    ctx.fillStyle = '#45246e'; ctx.fillRect(0, 0, 512, 80);
    for (let x = 4; x < 512; x += 24) { ctx.fillStyle = x % 48 < 24 ? '#ffc83d' : '#ff9fd2'; ctx.fillRect(x, 66, 18, 10); }
    drawType(ctx, clawMachine.prizeCounter.name, 256, 34, { role: 'toyBrand', size: 50, fill: '#ffc83d', maxWidth: 480, outline: { color: '#1d1626', width: 0.12 } });
  }
  // Shared 6-tile atlas for the 5 small tilted prize placards + the back-wall "DISPLAY ONLY" plaque (1 draw call total).
  const placards = canvas(1024, 128);
  {
    const ctx = placards.getContext('2d');
    const tileW = 1024 / 6;
    clawMachine.prizeCounter.prizes.forEach((p, i) => {
      const x0 = Math.floor(i * tileW);
      const w = Math.floor((i + 1) * tileW) - x0;
      ctx.fillStyle = '#fff6e0'; ctx.fillRect(x0, 0, w, 128);
      ctx.strokeStyle = '#6b3fa0'; ctx.lineWidth = 6; ctx.strokeRect(x0 + 4, 4, w - 8, 120);
      ctx.fillStyle = '#45246e'; ctx.fillRect(x0 + 8, 8, w - 16, 48);
      drawType(ctx, SHORT_NAMES[p.id] ?? p.name.toUpperCase(), x0 + w / 2, 33, { role: 'toyBody', size: 22, fill: '#ffe3f1', maxWidth: w - 24 });
      drawType(ctx, `${p.tickets} TIX`, x0 + w / 2, 92, { role: 'priceTag', size: 48, fill: '#b8236f', maxWidth: w - 24 });
    });
    // Tile 5: "DISPLAY ONLY" plaque for the back wall shelves
    const dx0 = Math.floor(5 * tileW);
    const dw = 1024 - dx0;
    ctx.fillStyle = '#45246e'; ctx.fillRect(dx0, 0, dw, 128);
    ctx.strokeStyle = '#ffc83d'; ctx.lineWidth = 6; ctx.strokeRect(dx0 + 5, 5, dw - 10, 118);
    drawType(ctx, 'DISPLAY ONLY', dx0 + dw / 2, 66, { role: 'official', size: 26, fill: '#ffc83d', maxWidth: dw - 24 });
  }
  // The teen's face: eyelids at half mast, a flat mouth, a gum bubble on its way.
  const face = canvas(128, 128);
  {
    const ctx = face.getContext('2d');
    ctx.fillStyle = '#f0c8a0'; ctx.fillRect(0, 0, 128, 128);
    for (const x of [40, 88]) {
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x, 52, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b2a20'; ctx.beginPath(); ctx.arc(x, 56, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9a982'; ctx.fillRect(x - 15, 40, 30, 12); // the eyelid, half down
      ctx.strokeStyle = '#3b2a20'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 14, 52); ctx.lineTo(x + 14, 52); ctx.stroke();
    }
    ctx.strokeStyle = '#8a4b3a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(46, 94); ctx.lineTo(74, 92); ctx.stroke();
  }
  art = {
    header: new THREE.MeshBasicMaterial({ map: texture(header) }),
    placards: new THREE.MeshBasicMaterial({ map: texture(placards) }),
    face: new THREE.MeshBasicMaterial({ map: texture(face) }),
  };
  return art;
}

export function buildPrizeCounter({ kit, back, faces = '+z', floorY = 0, spec = PRIZE_BOOTH }) {
  const { frame, normal, world, place, sign, picture, collider } = wallFrame({ kit, back, faces, floorY });
  const { width, depth, height } = clawMachine.prizeCounter.size;
  const { colors, topY } = spec;
  const half = width / 2;
  const looks = boothArt();
  const yaw = FACING_YAW[faces] ?? 0;

  // Shared material buckets so batchStatic() collapses all solid parts into 2 draw calls + 1 merged glass mesh.
  const solid = (hex, options = {}) => kit.mat(hex, { roughness: 0.6, flatShading: false, ...options });
  const chrome = solid(colors.chrome, { metalness: 0.6, roughness: 0.3 });
  const bulbMat = solid(0xffd23f, { emissive: 0xffc83d, emissiveIntensity: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: colors.glass, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false });

  // Helper: place an arbitrary BufferGeometry in booth-local (u, y, a) coordinates, transformed into world space.
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const addPart = (geo, material, u, y, a, rot = [0, 0, 0], scale = [1, 1, 1], name) => {
    const m = new THREE.Mesh(geo, material);
    world(u, y, a, m.position);
    tmpE.set(rot[0], rot[1], rot[2]);
    tmpQ.setFromEuler(tmpE);
    m.quaternion.copy(yawQ).multiply(tmpQ);
    m.scale.set(scale[0], scale[1], scale[2]);
    if (name) m.name = name;
    kit.group.add(m);
    return m;
  };
  // Collect all translucent glass panels & angled acrylic risers into one merged BufferGeometry (1 draw call).
  const glassGeos = [];
  const pushGlass = (geo, u, y, a, rot = [0, 0, 0]) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    world(u, y, a, tmpP);
    tmpE.set(rot[0], rot[1], rot[2]);
    tmpQ.setFromEuler(tmpE);
    tmpQ.premultiply(yawQ);
    tmpS.set(1, 1, 1);
    tmpM.compose(tmpP, tmpQ, tmpS);
    g.applyMatrix4(tmpM);
    glassGeos.push(g);
  };
  // Helper: UV-sliced tile from the shared 6-tile placard atlas.
  const atlasPlane = (w, h, tileIndex) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    const u0 = tileIndex / 6 + 0.003;
    const u1 = (tileIndex + 1) / 6 - 0.003;
    for (let k = 0; k < uv.count; k++) uv.setX(k, u0 + uv.getX(k) * (u1 - u0));
    return geo;
  };

  // --- The one collider: the whole booth, 2.3 m (can't be stood on), its back just inside the wall ---
  collider(-half, 0, half, height, -0.01, depth);

  // --- The counter: recessed decorative front paneling, chrome kick plate, overhanging cream top ---
  place(-half, 0.135, half, topY, 0, depth - 0.035, solid(colors.body), { collide: false, name: 'prize_counter' });
  // Raised grape front rails & stiles framing 3 recessed dark-grape decorative panels
  place(-half, 0.135, half, 0.22, depth - 0.035, depth, solid(colors.body)); // bottom front rail
  place(-half, 0.90, half, topY, depth - 0.035, depth, solid(colors.body)); // top front rail
  for (const [u0, u1] of [[-half, -half + 0.09], [-0.46, -0.38], [0.38, 0.46], [half - 0.09, half]]) {
    place(u0, 0.22, u1, 0.90, depth - 0.035, depth, solid(colors.body)); // vertical stiles
  }
  for (const [p0, p1] of [[-half + 0.10, -0.47], [-0.37, 0.37], [0.47, half - 0.10]]) {
    place(p0, 0.23, p1, 0.89, depth - 0.035, depth - 0.02, solid(colors.bodyDark)); // recessed panel
    place(p0 + 0.02, 0.25, p1 - 0.02, 0.27, depth - 0.02, depth - 0.008, chrome); // lower trim beading
    place(p0 + 0.02, 0.85, p1 - 0.02, 0.87, depth - 0.02, depth - 0.008, chrome); // upper trim beading
  }
  place(-half - 0.02, 0, half + 0.02, 0.135, 0, depth + 0.02, chrome); // kick plate
  place(-half - 0.03, topY, half + 0.03, topY + 0.05, 0, depth + 0.06, solid(colors.top)); // overhanging counter top

  // --- Five real 3D miniature prize models on angled acrylic risers + tilted price placards ---
  const prizes = clawMachine.prizeCounter.prizes;
  const slotU = (i) => (i - (prizes.length - 1) / 2) * spec.slotSpacing;
  const deckY = topY + 0.05;
  const goldMat = solid(0xffc83d);
  const goldDeep = solid(0xd98a00);
  const orangeMat = solid(0xff6a13);
  const blueMat = solid(0x3a86ff);
  const greenMat = solid(0x58c46b);
  const purpleMat = solid(0x9b6bff);
  const pinkMat = solid(0xff4fa3);
  const creamMat = solid(0xfff6e0);
  const darkMat = solid(colors.trim);

  prizes.forEach((prize, i) => {
    const su = slotU(i);
    // Front counter ticket sign (clear of raised rails at depth + 0.015)
    sign(`${prize.tickets} TICKETS`, su, 0.72, depth + 0.016,
      { width: 0.44, height: 0.16, background: '#ffc83d', color: '#45246e', font: 'priceTag' });

    // Angled acrylic riser on counter deck + small dark cleat base + tilted price placard
    const rA = depth - 0.23; // 0.67
    place(su - 0.12, deckY, su + 0.12, deckY + 0.024, rA - 0.09, rA + 0.06, solid(colors.bodyDark));
    pushGlass(new THREE.BoxGeometry(0.26, 0.018, 0.18), su, deckY + 0.048, rA - 0.01, [0.18, 0, 0]);
    pushGlass(new THREE.BoxGeometry(0.26, 0.055, 0.014), su, deckY + 0.042, rA - 0.092); // rear acrylic leg
    // Small tilted price placard perched on the front lip of the riser
    const cardA = depth - 0.11;
    addPart(new THREE.BoxGeometry(0.25, 0.088, 0.010), solid(colors.bodyDark), su, deckY + 0.042, cardA, [-0.52, 0, 0]);
    addPart(atlasPlane(0.24, 0.080, i), looks.placards, su, deckY + 0.046, cardA + 0.008, [-0.52, 0, 0], [1, 1, 1], 'prize_placard');

    // 3D miniature prize model centered on top of the angled riser
    const py = deckY + 0.068;
    const pa = rA - 0.015;
    if (prize.id === 'ammo') {
      // Rugged orange ammo crate with yellow band, metal clasps, handle & brass rounds
      addPart(new THREE.BoxGeometry(0.18, 0.11, 0.12), orangeMat, su - 0.015, py + 0.055, pa, [0, 0.14, 0], [1, 1, 1], 'prize_model_ammo');
      addPart(new THREE.BoxGeometry(0.194, 0.022, 0.132), orangeMat, su - 0.015, py + 0.115, pa, [0, 0.14, 0]); // lid
      addPart(new THREE.BoxGeometry(0.188, 0.026, 0.126), goldMat, su - 0.015, py + 0.06, pa, [0, 0.14, 0]); // yellow stencil band
      addPart(new THREE.TorusGeometry(0.024, 0.005, 5, 8, Math.PI), chrome, su - 0.015, py + 0.126, pa, [0, 0.14, 0]); // handle
      for (let r = 0; r < 3; r++) {
        addPart(new THREE.CylinderGeometry(0.009, 0.009, 0.055, 6), goldDeep, su + 0.095, py + 0.028, pa - 0.03 + r * 0.028);
        addPart(new THREE.ConeGeometry(0.009, 0.022, 6), orangeMat, su + 0.095, py + 0.066, pa - 0.03 + r * 0.028);
      }
    } else if (prize.id === 'slowClaw') {
      // Sculpted snail (green body + eye stalks + purple spiral shell) with miniature 3-prong chrome claw gripping it
      addPart(new THREE.BoxGeometry(0.16, 0.028, 0.055), greenMat, su, py + 0.014, pa, [0, -0.1, 0], [1, 1, 1], 'prize_model_slowClaw');
      addPart(new THREE.SphereGeometry(0.024, 8, 6), greenMat, su - 0.075, py + 0.028, pa + 0.005); // snail head
      for (const dz of [-0.014, 0.014]) {
        addPart(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 5), greenMat, su - 0.088, py + 0.052, pa + dz, [0, 0, 0.35]);
        addPart(new THREE.SphereGeometry(0.007, 6, 5), darkMat, su - 0.095, py + 0.068, pa + dz);
      }
      addPart(new THREE.CylinderGeometry(0.052, 0.052, 0.044, 12), purpleMat, su + 0.015, py + 0.064, pa, [Math.PI / 2, 0, 0]); // spiral shell
      addPart(new THREE.TorusGeometry(0.028, 0.008, 5, 10), creamMat, su + 0.015, py + 0.064, pa + 0.024); // spiral highlight
      // Miniature 3-prong chrome gantry claw descending onto the shell
      addPart(new THREE.CylinderGeometry(0.006, 0.006, 0.085, 6), chrome, su + 0.015, py + 0.165, pa);
      addPart(new THREE.CylinderGeometry(0.022, 0.016, 0.022, 8), chrome, su + 0.015, py + 0.125, pa);
      for (let p = 0; p < 3; p++) {
        const ang = (p / 3) * Math.PI * 2;
        addPart(new THREE.BoxGeometry(0.008, 0.055, 0.008), chrome, su + 0.015 + Math.cos(ang) * 0.028, py + 0.095, pa + Math.sin(ang) * 0.028, [0, -ang, 0.35]);
      }
    } else if (prize.id === 'attachment') {
      // Wrapped blue gift box with proud golden cross-ribbons and 3D looped ribbon bow
      addPart(new THREE.BoxGeometry(0.135, 0.115, 0.135), blueMat, su, py + 0.058, pa, [0, -0.22, 0], [1, 1, 1], 'prize_model_attachment');
      addPart(new THREE.BoxGeometry(0.145, 0.123, 0.024), goldMat, su, py + 0.060, pa, [0, -0.22, 0]);
      addPart(new THREE.BoxGeometry(0.024, 0.123, 0.145), goldMat, su, py + 0.060, pa, [0, -0.22, 0]);
      addPart(new THREE.SphereGeometry(0.018, 7, 5), goldMat, su, py + 0.126, pa); // bow knot
      for (const s of [-1, 1]) {
        addPart(new THREE.TorusGeometry(0.026, 0.008, 5, 10), goldMat, su + s * 0.028, py + 0.138, pa, [0.2, -0.22, s * -0.45]);
      }
    } else if (prize.id === 'freeGrab') {
      // Chunky gold arcade token resting upright in a slotted cradle, with raised rim & hot-pink center emblem
      addPart(new THREE.BoxGeometry(0.10, 0.024, 0.055), darkMat, su, py + 0.012, pa);
      addPart(new THREE.CylinderGeometry(0.086, 0.086, 0.024, 14), goldMat, su, py + 0.096, pa, [Math.PI / 2, 0, 0], [1, 1, 1], 'prize_model_freeGrab');
      addPart(new THREE.TorusGeometry(0.074, 0.010, 6, 14), goldDeep, su, py + 0.096, pa + 0.011);
      addPart(new THREE.CylinderGeometry(0.042, 0.042, 0.028, 8), pinkMat, su, py + 0.096, pa, [Math.PI / 2, 0, 0]);
    } else {
      // 3D sculpted Sunny medallion on a chrome split keyring
      const sy = py + 0.092;
      addPart(new THREE.CylinderGeometry(0.068, 0.068, 0.022, 14), goldMat, su, sy, pa, [Math.PI / 2, 0, 0], [1, 1, 1], 'prize_model_keychain');
      for (let r = 0; r < 10; r++) {
        const ang = (r / 10) * Math.PI * 2;
        addPart(new THREE.ConeGeometry(0.014, 0.032, 4), goldDeep, su + Math.cos(ang) * 0.078, sy + Math.sin(ang) * 0.078, pa, [0, 0, ang - Math.PI / 2]);
      }
      // 3D face relief (staring eye + blue button eye + smile bar)
      addPart(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 8), creamMat, su - 0.024, sy + 0.014, pa + 0.014, [Math.PI / 2, 0, 0]);
      addPart(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6), darkMat, su - 0.024, sy + 0.014, pa + 0.016, [Math.PI / 2, 0, 0]);
      addPart(new THREE.CylinderGeometry(0.015, 0.015, 0.010, 8), blueMat, su + 0.024, sy + 0.014, pa + 0.014, [Math.PI / 2, 0, 0]);
      addPart(new THREE.BoxGeometry(0.044, 0.008, 0.008), darkMat, su, sy - 0.022, pa + 0.014);
      // Chrome split keyring + connecting link at top
      addPart(new THREE.CylinderGeometry(0.005, 0.005, 0.024, 6), chrome, su, sy + 0.092, pa);
      addPart(new THREE.TorusGeometry(0.026, 0.005, 6, 12), chrome, su, sy + 0.124, pa);
    }
  });

  // Disclaimer mounted cleanly on the solid bottom purple rail (y = 0.135..0.22), clear of vertical stiles & chrome trim
  sign('ALL PRIZES FINAL. TICKETS HAVE NO CASH VALUE. OR ANY VALUE.', 0, 0.178, depth + 0.012,
    { width: 2.34, height: 0.068, background: '#45246e', color: '#ffe3f1', font: 'officialBody' });

  // --- Behind the glass: recessed pink backdrop, 3 real 0.22 m-deep 3D shelves stocked with 3D plushies ---
  place(-half, topY + 0.05, half, 2.05, 0, 0.055, solid(colors.bodyDark)); // structural back panel
  place(-half + 0.055, topY + 0.07, half - 0.055, 2.03, 0.055, 0.07, solid(0xffe3f1)); // pastel backdrop
  // Three real 0.22 m-deep horizontal 3D shelves (a = 0.07..0.29) with magenta front fascia edge
  const shelfYs = [1.22, 1.54, 1.84];
  const shelfMat = solid(0xfff1c9);
  const shelfEdgeMat = solid(0xb8236f);
  const bearBrown = solid(0xb87e4e);
  const bearTan = solid(0xd9a97c);
  const duckYellow = solid(0xffd23f);
  const beakOrange = solid(0xff7a1a);
  const tu = 0.78; // animatronic teen U position (kept clear on the bottom two shelves)

  shelfYs.forEach((sy, row) => {
    place(-half + 0.055, sy - 0.024, half - 0.055, sy, 0.07, 0.278, shelfMat, { collide: false, name: 'prize_shelf' });
    place(-half + 0.055, sy - 0.028, half - 0.055, sy + 0.004, 0.278, 0.292, shelfEdgeMat); // front lip
    // Stock each shelf with low-poly batched 3D plushies (ducks, bears, Sunny discs)
    const count = 8;
    for (let j = 0; j < count; j++) {
      const pu = -half + 0.22 + (j / (count - 1)) * (width - 0.44);
      if (row < 2 && pu > tu - 0.34 && pu < tu + 0.34) continue; // keep clear behind the teen on lower shelves
      const pa = 0.18 + ((j + row) % 2) * 0.02;
      const kind = (j + row) % 3;
      if (kind === 0) {
        // 3D Sunny plush disc
        const cy = sy + 0.092;
        addPart(new THREE.CylinderGeometry(0.068, 0.068, 0.042, 10), duckYellow, pu, cy, pa, [Math.PI / 2, 0, 0]);
        for (let r = 0; r < 8; r++) {
          const ang = (r / 8) * Math.PI * 2;
          addPart(new THREE.ConeGeometry(0.015, 0.032, 4), beakOrange, pu + Math.cos(ang) * 0.076, cy + Math.sin(ang) * 0.076, pa, [0, 0, ang - Math.PI / 2]);
        }
        addPart(new THREE.SphereGeometry(0.010, 5, 4), darkMat, pu - 0.022, cy + 0.014, pa + 0.022);
        addPart(new THREE.SphereGeometry(0.010, 5, 4), blueMat, pu + 0.022, cy + 0.014, pa + 0.022);
      } else if (kind === 1) {
        // 3D Plush duck (round body + head + flat orange beak + eyes)
        addPart(new THREE.SphereGeometry(0.064, 8, 6), duckYellow, pu, sy + 0.056, pa, [0, 0, 0], [1.0, 0.85, 1.15]);
        addPart(new THREE.SphereGeometry(0.044, 8, 6), duckYellow, pu, sy + 0.128, pa + 0.018);
        addPart(new THREE.BoxGeometry(0.032, 0.014, 0.034), beakOrange, pu, sy + 0.122, pa + 0.064);
        for (const s of [-1, 1]) addPart(new THREE.SphereGeometry(0.007, 5, 4), darkMat, pu + s * 0.020, sy + 0.140, pa + 0.052);
      } else {
        // 3D Plush teddy bear (torso + head + 2 ears + pale muzzle + stubby legs)
        const fur = j % 2 ? bearBrown : (row === 2 ? pinkMat : bearTan);
        addPart(new THREE.SphereGeometry(0.062, 8, 6), fur, pu, sy + 0.062, pa, [0, 0, 0], [0.95, 1.05, 0.85]);
        addPart(new THREE.SphereGeometry(0.046, 8, 6), fur, pu, sy + 0.146, pa);
        for (const s of [-1, 1]) {
          addPart(new THREE.SphereGeometry(0.018, 6, 5), fur, pu + s * 0.036, sy + 0.184, pa); // ears
          addPart(new THREE.SphereGeometry(0.020, 6, 5), fur, pu + s * 0.036, sy + 0.020, pa + 0.042); // feet
        }
        addPart(new THREE.SphereGeometry(0.018, 6, 5), creamMat, pu, sy + 0.136, pa + 0.040); // muzzle
      }
    }
  });
  // Small "DISPLAY ONLY" plaque mounted cleanly on the upper right of the back wall
  addPart(atlasPlane(0.38, 0.085, 5), looks.placards, half - 0.28, 1.98, 0.078, [0, 0, 0], [1, 1, 1], 'prize_display_only');

  // --- Upper/lower chrome glass channels, 4 corner chrome posts & 3D front + side glass panels ---
  for (const side of [-1, 1]) {
    const u0 = side < 0 ? -half : half - 0.05;
    const u1 = side < 0 ? -half + 0.05 : half;
    place(u0, deckY, u1, 2.05, depth - 0.05, depth, chrome); // front corner posts
    place(u0, deckY, u1, 2.05, 0.055, 0.105, chrome); // rear corner posts
    // Side lower & upper chrome glass channels
    place(u0 + 0.008, deckY, u1 - 0.008, deckY + 0.035, 0.105, depth - 0.05, chrome);
    place(u0 + 0.008, 2.015, u1 - 0.008, 2.05, 0.105, depth - 0.05, chrome);
    // 3D side glass panel (collected into merged glass mesh)
    pushGlass(new THREE.BoxGeometry(0.012, 2.015 - (deckY + 0.035), depth - 0.155), side * (half - 0.025), (deckY + 0.035 + 2.015) / 2, (0.105 + depth - 0.05) / 2);
  }
  // Front lower & upper chrome glass channels + front glass panel
  place(-half + 0.05, deckY, half - 0.05, deckY + 0.035, depth - 0.045, depth - 0.012, chrome);
  place(-half + 0.05, 2.015, half - 0.05, 2.05, depth - 0.045, depth - 0.012, chrome);
  pushGlass(new THREE.BoxGeometry(width - 0.10, 2.015 - (deckY + 0.035), 0.012), 0, (deckY + 0.035 + 2.015) / 2, depth - 0.028);

  // Merge all booth glass & acrylic risers into ONE transparent mesh (1 draw call!)
  const mergedGlass = new THREE.Mesh(mergeGeometries(glassGeos, false), glassMat);
  mergedGlass.name = 'prize_glass';
  kit.group.add(mergedGlass);
  for (const g of glassGeos) g.dispose();

  // --- The animatronic teen (shifted 9 cm forward so it sits cleanly clear of the 0.22 m back shelves) ---
  place(tu - 0.17, deckY, tu + 0.17, deckY + 0.45, 0.31, 0.51, solid(colors.polo), { collide: false, name: 'prize_teen' }); // torso
  place(tu - 0.24, deckY + 0.02, tu - 0.17, deckY + 0.08, 0.39, 0.66, solid(colors.polo)); // left arm, on the counter
  place(tu + 0.17, deckY + 0.02, tu + 0.24, deckY + 0.33, 0.39, 0.47, solid(colors.skin)); // right forearm, propping the head
  place(tu - 0.1, deckY + 0.45, tu + 0.1, deckY + 0.69, 0.30, 0.52, solid(colors.skin), { collide: false, name: 'prize_teen' }); // head
  picture(looks.face, tu, deckY + 0.57, 0.528, 0.19, 0.22, frame.sign, 'prize_teen_face');
  place(tu - 0.115, deckY + 0.69, tu + 0.115, deckY + 0.75, 0.29, 0.53, solid(colors.cap)); // cap
  place(tu - 0.09, deckY + 0.695, tu + 0.09, deckY + 0.715, 0.53, 0.64, solid(colors.cap)); // its brim
  const gum = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), solid(colors.gum));
  world(tu + 0.03, deckY + 0.50, 0.57, gum.position);
  gum.name = 'prize_teen_gum';
  kit.group.add(gum);
  sign('NOW SERVING: NOBODY', tu, 1.92, depth - 0.008, { width: 0.6, height: 0.09, background: '#1d1626', color: '#7dffb0', font: 'led' });

  // --- Framed header lightbox with recessed glowing header art & golden marquee bulb studs ---
  place(-half - 0.03, 2.05, half + 0.03, height, 0, depth + 0.015, solid(colors.trim)); // lightbox body
  // 4-sided protruding chrome bezel framing the recessed backlit REDEMPTION sign
  place(-half - 0.03, 2.05, half + 0.03, 2.082, depth + 0.015, depth + 0.055, chrome); // bottom bezel
  place(-half - 0.03, height - 0.032, half + 0.03, height, depth + 0.015, depth + 0.055, chrome); // top bezel
  place(-half - 0.03, 2.082, -half + 0.02, height - 0.032, depth + 0.015, depth + 0.055, chrome); // left bezel
  place(half - 0.02, 2.082, half + 0.03, height - 0.032, depth + 0.015, depth + 0.055, chrome); // right bezel
  picture(looks.header, 0, 2.175, depth + 0.028, width - 0.06, 0.18, frame.sign, 'prize_header');
  for (let b = 0; b < 11; b++) {
    const bu = -half + 0.12 + (b / 10) * (width - 0.24);
    for (const by of [2.066, height - 0.016]) {
      addPart(new THREE.SphereGeometry(0.012, 6, 5), bulbMat, bu, by, depth + 0.058);
    }
  }

  // --- One interaction point per prize, on the counter's front edge ---
  const slots = prizes.map((prize, i) => ({ id: prize.id, position: world(slotU(i), topY + 0.1, depth + 0.09) }));
  return { position: world(0, topY + 0.1, depth + 0.09), normal, slots };
}
