// Customer Service, in counter-local metres. +Z faces the shopper, +X is their right.
// Printed finishes use the mall's static sign atlas. No live displays or extra lights.
import * as THREE from 'three';
import { seededRandom } from '../../world/textures.ts';
import { drawType } from '../../world/typeKit.ts';
import { upgrades } from '../../config/upgrades.ts';

const ivory = '#fff1cd', green = '#103f40', gold = '#ce913e', mint = '#b7efd6';

type PaintFn = (c: CanvasRenderingContext2D, w: number, h: number) => void;

function print(w: number, h: number, paint: PaintFn): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d')!, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // Light and shadows are baked into the artwork. A single texture sample also
  // keeps the luminous lettering legible when the player passes under a light.
  return new THREE.MeshBasicMaterial({ map: texture, color: 0xe4dfd8 });
}

function fill(c: CanvasRenderingContext2D, color: string | CanvasGradient, x: number, y: number, w: number, h: number): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxWidth: number, color = green, role = 'wayfinding', tracking = .05): void {
  drawType(c, text, x, y, { role, size, maxWidth, fill: color, tracking, shadow: false });
}

function sun(c: CanvasRenderingContext2D, x: number, y: number, scale: number, color: string): void {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  for (let i = -4; i <= 4; i++) {
    c.save();
    c.rotate(i * Math.PI / 9);
    fill(c, color, -4, -47, 8, 16);
    c.restore();
  }
  c.beginPath();
  c.arc(0, 0, 27, Math.PI, 2 * Math.PI);
  c.fill();
  for (const dx of [-10, 7]) fill(c, green, dx, -14, 4, 8);
  for (const dy of [5, 16]) {
    c.beginPath();
    c.moveTo(-43, dy);
    c.bezierCurveTo(-13, dy - 12, 5, dy + 20, 43, dy - 4);
    c.bezierCurveTo(10, dy + 31, -16, dy, -43, dy + 7);
    c.fillStyle = dy === 5 ? color : '#d76c49';
    c.fill();
  }
  c.restore();
}

function header(c: CanvasRenderingContext2D, w: number, h: number): void {
  const light = c.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, '#d1aa67');
  light.addColorStop(.23, '#fff7d9');
  light.addColorStop(.75, '#fff2ce');
  light.addColorStop(1, '#dbb874');
  fill(c, light, 0, 0, w, h);
  sun(c, 93, 103, 1.5, gold);
  fill(c, gold, 186, 26, 3, 122);
  for (const x of [232, 806]) fill(c, gold, x, 39, 162, 3);
  label(c, 'SUNSET GALLERIA', 600, 39, 31, 380, green, 'hoffmanBrand', .19);
  label(c, 'CUSTOMER SERVICE', 600, 106, 89, 764, green, 'martBrand', .015);
}

// Baked walnut veneer with fine vertical grain, soft top/bottom ambient occlusion,
// and separate lit/shaded bevel and recessed-groove strips so the 3D beveled boards
// pack into the booth's static print atlas (MeshBasicMaterial) with zero lighting cost.
function walnut(): THREE.MeshBasicMaterial {
  return print(256, 256, (c, w, h) => {
    const rand = seededRandom(1986);
    const grain = (x0: number, sw: number, base: string, light: string, dark: string, count: number) => {
      fill(c, base, x0, 0, sw, h);
      c.save();
      c.beginPath();
      c.rect(x0, 0, sw, h);
      c.clip();
      for (let i = 0; i < count; i++) {
        const x = x0 + rand() * sw;
        const bend = 3.5 * Math.sin(x * .07);
        c.strokeStyle = i % 2 ? light : dark;
        c.lineWidth = .5 + rand() * 1.4;
        c.beginPath();
        c.moveTo(x, 0);
        c.bezierCurveTo(x + bend, 90, x - bend, 165, x + (rand() - .5) * 3, h);
        c.stroke();
      }
      const shade = c.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, '#0c040258');
      shade.addColorStop(.14, '#00000000');
      shade.addColorStop(.86, '#00000000');
      shade.addColorStop(1, '#0c040238');
      fill(c, shade, x0, 0, sw, h);
      c.restore();
    };
    grain(0, 180, '#5a301e', '#b67b5222', '#1b09072e', 520);    // main board faces
    grain(180, 28, '#734129', '#d2956726', '#2a110b22', 85);    // lit bevel strip
    grain(208, 28, '#3a1b10', '#8c55341c', '#12050436', 85);    // shaded bevel strip
    fill(c, '#150a0a', 236, 0, w - 236, h);                     // recessed shadow groove
  });
}

// Physical 3D beveled walnut boards with baked bevel UVs and recessed dark grooves.
// Optional `cutout` omits the hidden interior behind mounted frames (e.g. policy sign).
interface BoardCutout { x0: number; x1: number; y0: number; y1: number; }

function boards(width: number, height: number, count: number, { cutout = null, flipBevel = false }: { cutout?: BoardCutout | null; flipBevel?: boolean } = {}): THREE.BufferGeometry {
  const pitch = width / count;
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], idx: number[] = [];
  const uLit = flipBevel ? [214 / 256, 230 / 256] : [186 / 256, 202 / 256];
  const uShd = flipBevel ? [186 / 256, 202 / 256] : [214 / 256, 230 / 256];
  const uGrv = [242 / 256, 250 / 256];
  const addQuad = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, u0: number, u1: number, v0: number, v1: number, nx: number, nz: number) => {
    const base = pos.length / 3;
    pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0);
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const hy = height / 2;
  for (let i = 0; i < count; i++) {
    const x = i * pitch - width / 2;
    const gx0 = x, bx0 = x + .004, fx0 = x + .014, fx1 = x + pitch - .014, bx1 = x + pitch - .004, gx1 = x + pitch;
    const uFace0 = .02 + ((i * .193) % .53);
    const uFace1 = uFace0 + .13;
    const spans = cutout && gx0 >= cutout.x0 && gx1 <= cutout.x1
      ? [[-hy, cutout.y0], [cutout.y1, hy]]
      : [[-hy, hy]];
    for (const [y0, y1] of spans) {
      if (y1 - y0 < .002) continue;
      const v0 = (y0 + hy) / height, v1 = (y1 + hy) / height;
      addQuad(bx0, 0, fx0, .018, y0, y1, uLit[0], uLit[1], v0, v1, -.707, .707);
      addQuad(fx0, .018, fx1, .018, y0, y1, uFace0, uFace1, v0, v1, 0, 1);
      addQuad(fx1, .018, bx1, 0, y0, y1, uShd[0], uShd[1], v0, v1, .707, .707);
      if (i === 0) addQuad(gx0, 0, bx0, 0, y0, y1, uGrv[0], uGrv[1], v0, v1, 0, 1);
      addQuad(bx1, 0, i + 1 < count ? gx1 + .004 : gx1, 0, y0, y1, uGrv[0], uGrv[1], v0, v1, 0, 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  return geometry;
}

// Hollow rectangular bezel (front border + 4 outer sides, no hidden center or back face)
// to eliminate fragment overdraw behind mounted signage.
function hollowFrame(w: number, h: number, d: number, border: number): THREE.BufferGeometry {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const iw = Math.max(0, hw - border), ih = Math.max(0, hh - border);
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], idx: number[] = [];
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], e: [number, number, number], n: [number, number, number]) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c, ...e);
    norm.push(...n, ...n, ...n, ...n);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // Front rim (4 strips around the open center)
  quad([-hw, ih, hd], [hw, ih, hd], [hw, hh, hd], [-hw, hh, hd], [0, 0, 1]);
  quad([-hw, -hh, hd], [hw, -hh, hd], [hw, -ih, hd], [-hw, -ih, hd], [0, 0, 1]);
  quad([-hw, -ih, hd], [-iw, -ih, hd], [-iw, ih, hd], [-hw, ih, hd], [0, 0, 1]);
  quad([iw, -ih, hd], [hw, -ih, hd], [hw, ih, hd], [iw, ih, hd], [0, 0, 1]);
  // Outer perimeter sides
  quad([hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], [1, 0, 0]);
  quad([-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd], [-1, 0, 0]);
  quad([-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd], [0, 1, 0]);
  quad([-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd], [0, -1, 0]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(idx);
  return geometry;
}

function queue(c: CanvasRenderingContext2D): void {
  fill(c, '#201819', 0, 0, 256, 92);
  label(c, 'NOW', 55, 32, 26, 86, ivory);
  label(c, 'SERVING', 55, 61, 26, 86, ivory);
  for (const x of [114, 159, 204]) {
    fill(c, '#ff6741', x + 4, 14, 25, 6);
    fill(c, '#ff6741', x + 4, 72, 25, 6);
    fill(c, '#572326', x + 4, 43, 25, 6);
    for (const y of [19, 48]) {
      fill(c, '#ff6741', x, y, 6, 25);
      fill(c, '#ff6741', x + 27, y, 6, 25);
    }
  }
}

function policy(c: CanvasRenderingContext2D, colors: number[]): void {
  fill(c, green, 0, 0, 640, 192);
  sun(c, 72, 106, 1.12, '#edbf6c');
  label(c, 'Protect your purchase', 376, 33, 35, 460, ivory, 'hoffmanSub');
  colors.forEach((color, i) => {
    const x = 145 + i * 122;
    fill(c, '#0b252a', x + 3, 70, 110, 75);
    fill(c, '#' + color.toString(16).padStart(6, '0'), x, 66, 110, 75);
    fill(c, green, x, 79, 110, 12);
    fill(c, '#fff4bd', x + 10, 99, 19, 15);
    label(c, 'SG  86', x + 77, 123, 13, 52, '#18252d', 'ticket');
    label(c, upgrades.tiers[i].name, x + 55, 165, 21, 108, ivory);
  });
}

function officeBoard(c: CanvasRenderingContext2D, w: number, h: number): void {
  fill(c, '#a4714b', 0, 0, w, h);
  fill(c, ivory, 12, 10, 145, 141);
  label(c, 'STAFF  /  OCT 86', 85, 29, 18, 136);
  for (let i = 0; i < 7; i++) {
    fill(c, '#947d66', 20, 45 + i * 15, 129, 1);
    fill(c, '#947d66', 24 + i * 20, 45, 1, 90);
    fill(c, '#344763', 27 + ((i * 3) % 6) * 20, 49 + i * 13, 12, 4);
  }
  fill(c, '#b62926', 81, 11, 7, 7);
  c.translate(197, 78);
  c.rotate(.12);
  fill(c, '#bddecd', -31, -60, 78, 100);
  label(c, 'LOST', 8, -45, 19, 69);
  fill(c, green, -13, -27, 40, 33);
  fill(c, '#ffde79', -51, 22, 78, 61);
  label(c, 'Call Gary', -12, 49, 14, 70, '#32334e', 'marker');
}

function terminal(c: CanvasRenderingContext2D): void {
  fill(c, '#102624', 0, 0, 192, 128);
  for (let y = 0; y < 128; y += 4) fill(c, '#46797055', 0, y, 192, 1);
  for (const [i, line] of ['SG / CLAIMS', '----------------', 'REF  000042', 'STATUS: PENDING', '> _'].entries()) {
    drawType(c, line, 10, 17 + i * 23, { role: 'terminal', size: 22, align: 'left', fill: '#acffad', glow: false });
  }
}

export interface BuildServiceBoothOptions {
  group: THREE.Group;
  mat: (color: number, opts?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  along: 'x' | 'z';
  center: number;
  wallAt: number;
  facing: number;
  width: number;
  depth: number;
  chanceX: number;
  tierColors: number[];
}

export function buildServiceBooth({ group, mat, along, center, wallAt, facing, width, depth, chanceX, tierColors }: BuildServiceBoothOptions): void {
  const booth = new THREE.Group();
  booth.rotation.y = along === 'x' ? (facing > 0 ? 0 : Math.PI) : facing * Math.PI / 2;
  booth.position.set(along === 'x' ? center : wallAt, 0, along === 'x' ? wallAt : center);
  function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    booth.add(part);
    return part;
  }
  function block(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
    return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  }
  function panel(x: number, y: number, z: number, w: number, h: number, material: THREE.Material, yaw = 0): THREE.Mesh {
    const part = mesh(new THREE.PlaneGeometry(w, h), material, x, y, z);
    part.rotation.y = yaw;
    return part;
  }
  const wood = mat(0x44291e), dark = mat(0x24181a), teal = mat(0x164443);
  const brass = mat(0xd9ac5b, { roughness: .4, metalness: .35 });
  const cream = mat(0xffedc9), paper = mat(0xfff9e0), black = mat(0x222123);
  const veneer = walnut();
  const edge = width / 2, z = depth;
  const frame = (x: number, y: number, fz: number, w: number, h: number, d: number, border: number, material: THREE.Material) => mesh(hollowFrame(w, h, d, border), material, x, y, fz);

  // Interior walls (trimmed to what's visible through the window), kick plates and glass.
  panel(0, 1.9, .04, width - .2, 2.0, mat(0xdac7a5));
  block(0, .06, z - .055, width - .08, .12, .09, dark).name = 'service_booth';
  panel(0, 1.86, z - .048, width - .52, .91,
    new THREE.MeshBasicMaterial({ color: 0x9ed0cb, transparent: true, opacity: .11, depthWrite: false }));
  mesh(boards(width, .84, 24, { cutout: { x0: -.96, x1: .96, y0: -.32, y1: .31 } }), veneer, 0, .56, z);
  for (const side of [-1, 1]) {
    panel(side * (edge - .1), 1.9, z / 2, z, 2.0, wood, -side * Math.PI / 2);
    block(side * (edge - .05), .065, z / 2, .1, .13, z, dark);
    block(side * (edge - .04), 1.52, z - .03, .06, 2.74, .05, dark);
    block(side * (edge - .18), 1.685, z - .07, .16, 1.27, .14, wood);
    mesh(boards(z, 2.78, 10, { flipBevel: side < 0 }), veneer, side * edge, 1.52, z / 2).rotation.y = side * Math.PI / 2;
    mesh(boards(.25, 1.20, 2), veneer, side * (edge - .13), 1.71, z);
    block(side * (edge - .26), 1.72, z, .04, 1.2, .055, brass);
    block(side * .59, 1.86, z - .025, .026, .91, .05, brass);
    block(side * (edge + .02), 1.065, (z - .51) / 2, .02, .035, z - .51, brass);
  }
  for (const y of [1.412, 2.32]) block(0, y, z, width - .5, .025, .05, brass);
  for (const y of [2.155, 2.19]) panel(0, y, z - .04, width - .52, .012, cream);

  // Projecting lightbox (hollow wood & brass frames), soffit light and upper sign band.
  block(0, 2.98, z / 2 + .13, width + .12, .14, z + .26, dark);
  frame(0, 3.43, z + .065, width + .09, .76, .35, .045, wood);
  frame(0, 3.43, z + .25, width + .04, .71, .04, .055, brass);
  panel(0, 3.43, z + .276, width - .035, .63, print(1024, 176, header));
  block(0, 3.84, z + .06, width + .16, .06, .45, dark);
  block(0, 2.895, z + .11, width + .07, .03, .26, brass);
  block(0, 2.87, z + .12, width - .25, .02, .11, new THREE.MeshBasicMaterial({ color: 0xfff5d6 }));

  const chance = print(288, 96, c => {
    fill(c, mint, 0, 0, 288, 96);
    fill(c, green, 15, 40, 44, 16);
    fill(c, green, 29, 26, 16, 44);
    label(c, 'Second Chance', 172, 36, 35, 209, green, 'hoffmanSerif', 0);
    label(c, 'LIFE INSURANCE', 172, 70, 18, 202, green, 'martSub', .14);
  });
  const warranty = print(352, 96, c => {
    fill(c, ivory, 0, 0, 352, 96);
    label(c, 'Extended Warranty', 176, 48, 44, 326);
  });
  const upperSigns: [number, number, THREE.MeshBasicMaterial][] = [[-chanceX, .9, print(256, 92, queue)], [0, 1.27, warranty], [chanceX, .98, chance]];
  // Teal fascia split cleanly around the three upper signs (no hidden PBR fill behind them).
  block(0, 2.37, z - .08, width - .2, .10, .16, teal);
  block(0, 2.84, z - .08, width - .2, .14, .16, teal);
  panel(0, 2.615, z - .16, width - .2, .59, teal, Math.PI);
  const sortedSigns = [...upperSigns].sort((a, b) => a[0] - b[0]);
  let fasciaX = -(edge - .1);
  for (const [x, w] of sortedSigns) {
    const left = x - (w + .045) / 2;
    if (left - fasciaX > .005) block((fasciaX + left) / 2, 2.595, z - .08, left - fasciaX, .35, .16, teal);
    fasciaX = x + (w + .045) / 2;
  }
  if (edge - .1 - fasciaX > .005) block((fasciaX + edge - .1) / 2, 2.595, z - .08, edge - .1 - fasciaX, .35, .16, teal);
  for (const [x, w, face] of upperSigns) {
    frame(x, 2.593, z + .023, w + .045, .377, .046, .035, brass);
    const sign = panel(x, 2.593, z + .053, w, .33, face);
    sign.name = face === chance ? 'service_second_chance' : face === warranty ? 'service_warranty' : 'service_queue';
  }
  frame(0, .55, z + .03, 2.08, .676, .044, .05, brass);
  panel(0, .55, z + .058, 2.01, .61, print(640, 192, c => policy(c, tierColors)));
  block(0, .125, z + .02, width, .035, .045, brass);
  block(0, 1.005, z + .055, width, .09, .23, wood);
  block(0, 1.08, z - .1, width + .08, .06, .8, cream);
  block(0, 1.055, z + .305, width + .08, .025, .016, brass);

  // A real bell silhouette, a carbon copy, pen and a stack of insurance brochures.
  const bellX = -Math.sign(chanceX) * .84;
  mesh(new THREE.CylinderGeometry(.077, .081, .022, 10), black, bellX, 1.121, z + .16);
  mesh(new THREE.SphereGeometry(.065, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), brass, bellX, 1.132, z + .16);
  mesh(new THREE.CylinderGeometry(.015, .009, .025, 8), brass, bellX, 1.203, z + .16);
  const note = panel(bellX - .14, 1.54, z - .033, .30, .17, print(160, 96, c => {
    fill(c, '#ffdf90', 0, 0, 160, 96);
    fill(c, '#e9c777', 0, 0, 160, 9);
    label(c, 'Please stop ringing.', 80, 34, 15, 146, '#3a3343', 'marker', 0);
    label(c, 'I can see you.', 80, 68, 18, 146, '#3a3343', 'marker', 0);
  }));
  note.rotation.z = .08;
  const form = print(128, 160, c => {
    fill(c, '#fff1ce', 0, 0, 128, 160);
    label(c, 'WARRANTY CLAIM', 64, 17, 15, 114);
    for (let i = 0; i < 7; i++) fill(c, '#957f69', 9, 35 + i * 16, 110, 2);
    label(c, 'Pending', 62, 118, 22, 98, '#bd3c20', 'marker');
  });
  const slip = panel(-.16, 1.113, z + .13, .19, .235, form);
  slip.rotation.set(-Math.PI / 2, 0, -.13);
  block(.008, 1.117, z + .15, .012, .012, .16, teal).rotation.y = .26;
  block(chanceX, 1.15, z + .12, .275, .08, .13, dark);
  block(chanceX, 1.275, z + .105, .23, .17, .04, paper);
  panel(chanceX, 1.275, z + .132, .23, .17, print(128, 96, c => {
    fill(c, mint, 0, 0, 128, 96);
    sun(c, 64, 36, .55, gold);
    label(c, 'Second Chance', 64, 70, 18, 118, green, 'hoffmanSerif', 0);
  }));

  // File drawers, clock and shift board are offset so the clerk doesn't hide them.
  for (const x of [-1.31, -.77]) {
    block(x, 1.105, .365, .525, .51, .58, mat(0x898e84));
    block(x, 1.23, .67, .22, .045, .03, dark);
    panel(x, 1.166, .662, .112, .045, paper);
  }
  panel(-1.27, 1.84, .06, .46, .46, print(128, 128, c => {
    fill(c, '#432d21', 0, 0, 128, 128);
    c.translate(64, 64);
    c.fillStyle = ivory;
    c.beginPath(); c.arc(0, 0, 59, 0, 2 * Math.PI); c.fill();
    for (let i = 0; i < 12; i++) {
      fill(c, green, -2, -53, 4, 9);
      c.rotate(Math.PI / 6);
    }
    fill(c, green, -2, -42, 4, 44);
    fill(c, green, -31, -3, 32, 6);
  }));
  frame(.84, 1.87, .07, .96, .64, .05, .035, dark);
  panel(.84, 1.87, .101, .91, .59, print(256, 168, officeBoard));
  block(.59, .89, .38, 2.15, .10, .65, wood);
  block(1.16, 1.02, .43, .34, .16, .29, cream);
  block(1.16, 1.285, .43, .48, .37, .39, cream);
  panel(1.16, 1.29, .633, .39, .275, print(192, 128, terminal));
  for (let i = 0; i < 3; i++) {
    block(.45, .96 + i * .047, .5, .29, .04, .345, i === 1 ? paper : teal).rotation.y = i * .09;
  }

  // Keep the map kit's flat, world-space layout for face checks and room tagging.
  for (const part of [...booth.children]) {
    part.position.applyQuaternion(booth.quaternion).add(booth.position);
    if (part.rotation.x || part.rotation.z) part.quaternion.premultiply(booth.quaternion);
    else part.rotation.y += booth.rotation.y;
    group.add(part);
  }
}
