// =============================================================================
// RESTOCK-O-MATIC: the ammo machine (the map feature kind 'ammoCache', game/features/ammoCache.js). A big hot-orange
// vending machine against a wall, built to be spotted from across the room: a glowing header sign, a blade sign
// sticking out of the wall ("AMMO") that reads down the wall from both ways, a yellow-and-black hazard pad on the
// floor where you stand and a soft glow on the tiles around it. Its screen is live: the ammo feature writes the gun
// in your hand, its ammo and the price to it (screen.show). Decoration plus ONE solid collider (like the old vending
// machine, so it can't be climbed and nobody gets behind it); the pad and glow add no collision. Everything lights
// itself (unlit materials, no real lights, no flicker).
//
//   buildRestockMachine({ kit, center, wallAt, facing, floorY = 0 }) -> { position, normal, screen }
//     a machine on a wall that runs along X (north / south walls): center = its x, wallAt = the wall's z, facing = +1 / -1
//     (the way its front faces, along Z)
//     position / normal   the buy spot on its front and the outward direction (the interaction point)
//     screen.show({ title, line, note, tone })   redraws only when the words change
// =============================================================================

import * as THREE from 'three';
import { drawType } from '../../world/typeKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';

type RestockMapKit = Pick<ReturnType<typeof createMapKit>, 'group' | 'mat' | 'box' | 'sign' | 'addCollider'>;

export interface RestockSpec {
  name: string;
  width: number;
  depth: number;
  height: number;
  colors: {
    body: number;
    bodyDark: number;
    trim: number;
    hazardYellow: string;
    hazardBlack: string;
    glow: number;
    glass: number;
    metal: number;
    slot: number;
    led: number;
    boxes: number[];
  };
}

export interface RestockScreen {
  texture: THREE.CanvasTexture;
  show: (opts: { title?: string; line?: string; note?: string; tone?: string }) => void;
}

export interface BuildRestockMachineOptions {
  kit: RestockMapKit;
  center: number;
  wallAt: number;
  facing: 1 | -1;
  floorY?: number;
  spec?: RestockSpec;
}

export const RESTOCK: RestockSpec = {
  name: 'RESTOCK-O-MATIC',
  width: 1.7,
  depth: 0.85,
  height: 2.35,
  colors: {
    body: 0xff6a13, // hot orange (the stores are teal and pastel)
    bodyDark: 0xb83f06,
    trim: 0x1d1626,
    hazardYellow: '#ffd23f',
    hazardBlack: '#1d1626',
    glow: 0xffe6b0,
    glass: 0x2a1b12,
    metal: 0x5d636b,
    slot: 0x1b1b20,
    led: 0x39ff88,
    boxes: [0xd62839, 0x3a86ff, 0xffd23f, 0x58c46b, 0xf2f2f2, 0x9b6bff], // boxes of rounds in the window
  },
};

const canvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const srgb = (texture: THREE.CanvasTexture): THREE.CanvasTexture => {
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** Diagonal yellow / black warning stripes, tileable. */
function hazardTexture(): THREE.CanvasTexture {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = RESTOCK.colors.hazardYellow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = RESTOCK.colors.hazardBlack;
  for (let i = -2; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 64, 128);
    ctx.lineTo(i * 64 + 32, 128);
    ctx.lineTo(i * 64 + 32 + 128, 0);
    ctx.lineTo(i * 64 + 128, 0);
    ctx.closePath();
    ctx.fill();
  }
  const texture = srgb(new THREE.CanvasTexture(c));
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** A soft warm radial glow (transparent edges), for the light pool on the floor. */
function glowTexture(): THREE.CanvasTexture {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 150, 60, 0.85)');
  gradient.addColorStop(0.5, 'rgba(255, 120, 40, 0.32)');
  gradient.addColorStop(1, 'rgba(255, 100, 30, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return srgb(new THREE.CanvasTexture(c));
}

/** The live LCD: a canvas redrawn only when the words change. */
function createScreen(): RestockScreen {
  const c = canvas(256, 160);
  const ctx = c.getContext('2d')!;
  const texture = srgb(new THREE.CanvasTexture(c));
  let key = '';
  function show({ title = '', line = '', note = '', tone = '#7dffb0' }: { title?: string; line?: string; note?: string; tone?: string }): void {
    const next = `${title}|${line}|${note}|${tone}`;
    if (next === key) return;
    key = next;
    ctx.fillStyle = '#06140d';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = 'rgba(125, 255, 176, 0.07)';
    for (let y = 0; y < 160; y += 4) ctx.fillRect(0, y, 256, 1); // scan lines
    drawType(ctx, title, 128, 24, { role: 'led', size: 28, fill: '#9ef0b5', maxWidth: 240 });
    drawType(ctx, line, 128, 78, { role: 'readout', size: 40, fill: tone, maxWidth: 240 });
    drawType(ctx, note, 128, 130, { role: 'led', size: 30, fill: '#9ef0b5', maxWidth: 240 });
    texture.needsUpdate = true;
  }
  show({ title: 'RESTOCK-O-MATIC', line: 'AMMO', note: 'PLEASE HOLD F' });
  return { texture, show };
}

export function buildRestockMachine({ kit, center, wallAt, facing, floorY = 0, spec = RESTOCK }: BuildRestockMachineOptions): { position: THREE.Vector3; normal: THREE.Vector3; screen: RestockScreen } {
  const { width, depth, height, colors } = spec;
  const solid = (hex: number, options: THREE.MeshStandardMaterialParameters = {}) => kit.mat(hex, { roughness: 0.55, flatShading: false, ...options });
  const glow = (hex: number) => kit.mat(hex, { emissive: hex, emissiveIntensity: 0.9, roughness: 0.3, flatShading: false });
  const glassMat = kit.mat(0xc9ecff, { transparent: true, opacity: 0.16, roughness: 0.08, depthWrite: false, flatShading: false });
  const d = (offset: number) => wallAt + facing * offset;
  // u = x along the wall, a..b = z away from it
  const place = (u0: number, y0: number, u1: number, y1: number, a: number, b: number, material: THREE.Material, options: { collide?: boolean; name?: string } = { collide: false }) =>
    kit.box(u0, floorY + y0, Math.min(a, b), u1, floorY + y1, Math.max(a, b), material, options);
  const sign = (text: string, options: Parameters<RestockMapKit['sign']>[1]) => kit.sign(text, { ...options, y: floorY + options.y });
  const signAt = (u: number, y: number, offset: number) => ({ x: u, y, z: d(offset), facing }); // a sign on the front, facing out
  const u0 = center - width / 2;
  const u1 = center + width / 2;
  const hazard = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.7 });
  hazard.map!.repeat.set(width / 0.5, 1);

  const bodyMat = solid(colors.body);
  const trimMat = solid(colors.trim);
  const metalMat = solid(colors.metal);
  const slotMat = solid(colors.slot);
  const glowMat = glow(colors.glow);

  // --- ONE solid collider covering the whole cabinet footprint ---
  kit.addCollider(u0, floorY, Math.min(d(-0.01), d(depth)), u1, floorY + height - 0.02, Math.max(d(-0.01), d(depth)));

  // --- Cabinet shell split around a real 0.25 m recessed display bay and recessed delivery chute ---
  const recess = 0.25;
  const bayBack = depth - recess;
  const winU0 = u0 + 0.1;
  const winU1 = u0 + width * 0.6;
  const winY0 = 0.50;
  const winY1 = 1.84;
  const chuteU0 = u0 + 0.14;
  const chuteU1 = u1 - 0.12;
  const chuteY0 = 0.16;
  const chuteY1 = 0.42;

  place(u0, 0, u1, height - 0.02, d(-0.01), d(bayBack), bodyMat, { collide: false, name: 'restock_body' }); // back core
  place(u0, 0, winU0, height - 0.02, d(bayBack), d(depth), bodyMat); // left cheek
  place(winU1, chuteY1, u1, height - 0.02, d(bayBack), d(depth), bodyMat); // right control column
  place(chuteU1, 0, u1, chuteY1, d(bayBack), d(depth), bodyMat); // right of chute
  place(winU0, 0, chuteU1, chuteY0, d(bayBack), d(depth), bodyMat); // below chute
  place(winU0, chuteY0, chuteU0, chuteY1, d(bayBack), d(depth), bodyMat); // left of chute
  place(winU0, chuteY1, winU1, winY0, d(bayBack), d(depth), bodyMat); // mid rail between chute and window
  place(winU0, winY1, winU1, height - 0.02, d(bayBack), d(depth), bodyMat); // header band above window

  // Base kick-plate, cap, glowing lip, side accent panels
  place(u0 - 0.03, 0, u1 + 0.03, 0.15, d(0), d(depth + 0.03), hazard); // hazard kick-plate across the bottom
  place(u0 - 0.05, height - 0.34, u1 + 0.05, height, d(0), d(depth + 0.06), trimMat); // the cap
  place(u0 - 0.06, height - 0.36, u1 + 0.06, height - 0.34, d(0), d(depth + 0.07), glowMat); // glowing edge under the cap
  for (const side of [u0 - 0.014, u1]) place(side, 0.15, side + 0.014, height - 0.36, d(0.04), d(depth - 0.04), solid(colors.bodyDark)); // side panels

  // --- Header: the big glowing name, then a tagline strip ---
  const header = { y: height - 0.17, width: width - 0.14, height: 0.26 };
  sign(spec.name, { ...signAt(center, header.y, depth + 0.075), width: header.width, height: header.height, background: '#1d1626', color: '#ffe14d', font: 'stencil' });
  sign('AMMO  ·  REFILLS  ·  NO QUESTIONS', { ...signAt(center, height - 0.425, depth + 0.025), width: width - 0.14, height: 0.10, background: '#b83f06', color: '#fff3d6', font: 'wayfinding' });

  // --- Recessed 0.25 m display bay: dark interior liner, lit back wall, 4 shelves + ammo boxes behind framed glass ---
  place(winU0 + 0.015, winY0 + 0.015, winU1 - 0.015, winY1 - 0.015, d(bayBack + 0.002), d(bayBack + 0.018), glowMat); // lit back wall
  place(winU0, winY0, winU0 + 0.015, winY1, d(bayBack), d(depth - 0.025), trimMat); // left inner liner
  place(winU1 - 0.015, winY0, winU1, winY1, d(bayBack), d(depth - 0.025), trimMat); // right inner liner
  place(winU0 + 0.015, winY0, winU1 - 0.015, winY0 + 0.015, d(bayBack), d(depth - 0.025), trimMat); // bottom inner liner
  place(winU0 + 0.015, winY1 - 0.015, winU1 - 0.015, winY1, d(bayBack), d(depth - 0.025), trimMat); // top inner liner

  let boxIndex = 0;
  for (let row = 0; row < 4; row++) {
    const sy = winY0 + 0.06 + row * 0.31;
    place(winU0 + 0.016, sy, winU1 - 0.016, sy + 0.02, d(bayBack + 0.02), d(depth - 0.052), metalMat); // shelf inside bay
    place(winU0 + 0.016, sy - 0.01, winU1 - 0.016, sy + 0.026, d(depth - 0.052), d(depth - 0.042), trimMat); // front price-rail lip
    const count = 4;
    const each = (winU1 - winU0 - 0.1) / count;
    for (let i = 0; i < count; i++) {
      const color = colors.boxes[boxIndex++ % colors.boxes.length];
      const h = 0.145 + ((i + row) % 3) * 0.016;
      const bx0 = winU0 + 0.055 + i * each;
      const bx1 = winU0 + 0.055 + (i + 0.8) * each;
      place(bx0, sy + 0.02, bx1, sy + 0.02 + h, d(bayBack + 0.04), d(depth - 0.085), solid(color, { roughness: 0.6 }));
      place(bx0 + 0.015, sy + 0.02 + h, bx1 - 0.015, sy + 0.02 + h + 0.012, d(bayBack + 0.055), d(depth - 0.10), solid(colors.trim)); // lid cap
    }
  }
  // Framed transparent glass pane sealing the recessed display bay
  place(winU0 + 0.004, winY0 + 0.004, winU1 - 0.004, winY1 - 0.004, d(depth - 0.024), d(depth - 0.014), glassMat);
  place(winU0 - 0.032, winY1, winU1 + 0.032, winY1 + 0.024, d(depth), d(depth + 0.018), trimMat); // top frame
  place(winU0 - 0.032, winY0 - 0.028, winU1 + 0.032, winY0, d(depth), d(depth + 0.018), trimMat); // bottom frame
  place(winU0 - 0.032, winY0, winU0, winY1, d(depth), d(depth + 0.018), trimMat); // left frame
  place(winU1, winY0, winU1 + 0.032, winY1, d(depth), d(depth + 0.018), trimMat); // right frame

  // --- Control column: deepened LCD bezel, keypad, card reader, coin slot ---
  const colU0 = u0 + width * 0.66;
  const colU1 = u1 - 0.08;
  const colMid = (colU0 + colU1) / 2;
  const screen = createScreen();
  // Deepened 4-sided LCD bezel + glare hood around recessed live screen
  place(colU0 - 0.035, 1.84, colU1 + 0.035, 1.88, d(depth), d(depth + 0.065), trimMat); // top glare hood
  place(colU0 - 0.035, 1.49, colU1 + 0.035, 1.53, d(depth), d(depth + 0.048), trimMat); // bottom bezel
  place(colU0 - 0.035, 1.53, colU0, 1.84, d(depth), d(depth + 0.052), trimMat); // left bezel
  place(colU1, 1.53, colU1 + 0.035, 1.84, d(depth), d(depth + 0.052), trimMat); // right bezel
  const screenMat = new THREE.MeshBasicMaterial({ map: screen.texture });
  screenMat.userData.animated = true;
  place(colU0, 1.53, colU1, 1.84, d(depth + 0.008), d(depth + 0.018), screenMat);

  place(colU0, 0.98, colU1, 1.44, d(depth), d(depth + 0.022), trimMat); // keypad panel
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const w = (colU1 - colU0 - 0.08) / 3;
      const ku = colU0 + 0.04 + c * w + 0.01;
      place(ku, 1.02 + r * 0.1, ku + w - 0.03, 1.02 + r * 0.1 + 0.07, d(depth + 0.022), d(depth + 0.042), metalMat);
    }
  }
  place(colU0, 0.84, colU1, 0.94, d(depth), d(depth + 0.026), trimMat); // card reader
  place(colU0 + 0.05, 0.88, colU0 + 0.11, 0.9, d(depth + 0.026), d(depth + 0.034), glow(colors.led)); // its green LED
  place(colU0 + 0.16, 0.885, colU1 - 0.04, 0.895, d(depth + 0.026), d(depth + 0.034), slotMat); // card slot
  place(colU0, 0.62, colU1, 0.78, d(depth), d(depth + 0.02), hazard); // striped coin-return plate

  // --- Recessed delivery chute with hinged push-flap and lit header lip ---
  place(chuteU0, chuteY0, chuteU1, chuteY1, d(bayBack), d(bayBack + 0.02), slotMat); // chute back wall
  place(chuteU0, chuteY0, chuteU1, chuteY0 + 0.015, d(bayBack + 0.02), d(depth), slotMat); // chute floor
  place(chuteU0, chuteY1 - 0.015, chuteU1, chuteY1, d(bayBack + 0.02), d(depth), slotMat); // chute ceiling
  place(chuteU0, chuteY0 + 0.015, chuteU0 + 0.015, chuteY1 - 0.015, d(bayBack + 0.02), d(depth), slotMat); // chute left wall
  place(chuteU1 - 0.015, chuteY0 + 0.015, chuteU1, chuteY1 - 0.015, d(bayBack + 0.02), d(depth), slotMat); // chute right wall
  // Chute perimeter bezel
  place(chuteU0 - 0.025, chuteY1, chuteU1 + 0.025, chuteY1 + 0.024, d(depth), d(depth + 0.025), glowMat); // lit top lip
  place(chuteU0 - 0.025, chuteY0 - 0.015, chuteU1 + 0.025, chuteY0, d(depth), d(depth + 0.022), trimMat); // bottom sill
  place(chuteU0 - 0.025, chuteY0, chuteU0, chuteY1, d(depth), d(depth + 0.022), trimMat); // left jamb
  place(chuteU1, chuteY0, chuteU1 + 0.025, chuteY1, d(depth), d(depth + 0.022), trimMat); // right jamb
  // Hinged push-flap hanging slightly inward inside the chute mouth
  place(chuteU0 + 0.02, chuteY1 - 0.03, chuteU1 - 0.02, chuteY1 - 0.014, d(depth - 0.06), d(depth - 0.04), metalMat); // hinge bar
  const flapW = (chuteU1 - chuteU0) - 0.05;
  const flapH = (chuteY1 - chuteY0) - 0.055;
  const pushFlap = new THREE.Mesh(new THREE.BoxGeometry(flapW, flapH, 0.016), metalMat);
  pushFlap.position.set((chuteU0 + chuteU1) / 2, floorY + chuteY0 + 0.03 + flapH / 2, d(depth - 0.075));
  pushFlap.rotation.x = facing * 0.22;
  pushFlap.name = 'restock_chute_flap';
  kit.group.add(pushFlap);

  // --- Side signs, so it reads when you walk past along the wall ---
  sign('AMMO', { x: u0 - 0.025, y: 1.5, z: d(depth / 2), facing: 'x-', width: depth - 0.1, height: 0.5, background: '#b83f06', color: '#fff3d6', font: 'stencil' });
  sign('AMMO', { x: u1 + 0.025, y: 1.5, z: d(depth / 2), facing: 'x+', width: depth - 0.1, height: 0.5, background: '#b83f06', color: '#fff3d6', font: 'stencil' });

  // --- The blade sign: a double-sided glowing "AMMO" arm with solid 0.06 m cabinet core + end-caps ---
  const bladeY = height + 0.95;
  const bladeLen = 1.15;
  const bladeStart = 0.14;
  const bladeEnd = 0.1 + bladeLen;
  const bladeCenter = d((bladeStart + bladeEnd - 0.03) / 2);
  place(center - 0.036, bladeY - 0.05, center + 0.036, bladeY + 0.02, d(0), d(bladeEnd + 0.02), trimMat); // top arm
  place(center - 0.036, bladeY - 0.60, center + 0.036, bladeY - 0.05, d(0.08), d(bladeStart), trimMat); // wall end-cap bracket
  place(center - 0.036, bladeY - 0.60, center + 0.036, bladeY - 0.55, d(0.08), d(bladeEnd + 0.02), trimMat); // bottom rail
  place(center - 0.036, bladeY - 0.55, center + 0.036, bladeY - 0.05, d(bladeEnd - 0.03), d(bladeEnd + 0.02), trimMat); // outer end-cap
  place(center - 0.03, bladeY - 0.55, center + 0.03, bladeY - 0.05, d(bladeStart), d(bladeEnd - 0.03), solid(colors.bodyDark)); // 0.06 m solid cabinet core
  for (const faceSide of [-1, 1]) {
    sign('AMMO ▸ ▸', {
      x: center + faceSide * 0.038, y: bladeY - 0.3, z: bladeCenter, facing: faceSide < 0 ? 'x-' : 'x+',
      width: bladeEnd - bladeStart - 0.06, height: 0.46, background: '#ff6a13', color: '#1d1626', font: 'stencil',
    });
  }

  // --- The floor: a hazard-striped stand pad (no collision, 2.5 cm high) and a warm light pool around it ---
  const pad = { u0: center - width / 2 - 0.1, u1: center + width / 2 + 0.1, a: d(depth + 0.12), b: d(depth + 1.12) };
  const padMaterial = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.8 });
  padMaterial.map!.repeat.set((pad.u1 - pad.u0) / 0.5, 1);
  place(pad.u0, 0, pad.u1, 0.025, pad.a, pad.b, padMaterial, { collide: false, name: 'restock_pad' });
  place(pad.u0 + 0.12, 0.04, pad.u1 - 0.12, 0.045, pad.a + 0.12 * facing, pad.b - 0.12 * facing, solid(0x2a2a30)); // dark inner mat, above decorative floor inlays
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 2.6, depth + 3.2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(center, floorY + 0.004, d(depth / 2 + 0.7));
  pool.name = 'restock_glow';
  pool.renderOrder = 1;
  kit.group.add(pool);

  // --- Where the player buys: on the keypad column, just in front of the machine ---
  const front = d(depth + 0.04);
  const position = new THREE.Vector3(colMid, floorY + 1.3, front);
  const normal = new THREE.Vector3(0, 0, facing);
  return { position, normal, screen };
}
