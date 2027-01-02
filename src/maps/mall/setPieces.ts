// =============================================================================
// SET PIECES (visual overhaul step 6): one signature scene per area, built from 3D sculpted silhouettes and canvas textures.
//   hallway     a bank of 4 distinct 1986 arcade cabinets on the north wall (Pac-Shopper, Galaxy Raiders live, Street Mall II 2P, broken Mall Drift racer)
//   startRoom   a wall of recessed-bezel CRT TVs on the back wall: static, rabbit ears, and two looping the store's last SALE ad
//   megaMart    a collapsed PYRAMID OF SAVINGS on a 3D cardboard plinth: metallic-rimmed cans spilled across the east corner
//   level2      a mannequin display in the Promenade's south-east corner: rounded heads, shoes, stepped circular plinths
// Each solid set piece is ONE collider, too tall to climb, placed off the routes, spawns and buy spots (tests/setPieces.test.js).
// Animated parts (screens, the attract mode) are in groups flagged userData.dynamic so static batching leaves them alone;
// they follow Graphics > Dust and flickering lights (atmosphere.ambient.enabled): off = the screens hold still.
//
// buildSetPieces({ kit, layout, floorY }) -> { update(dt), reset(), parts }   (floorY = level 2's floor height)
// =============================================================================

import * as THREE from 'three';
import { atmosphere, perchCap } from '../../config/environment.ts';
import { seededRandom } from '../../world/textures.ts';
import { drawType } from '../../world/typeKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';

type SetPieceMapKit = ReturnType<typeof createMapKit>;
interface SetPieceLayout { hallway: { minZ: number }; }

// Where they go (data, so moving one is one line). Footprints are x0, z0, x1, z1.
export const SET_PIECES = {
  arcade: { x0: -14.33, x1: -11.53, wallZ: 6, facing: -1, depth: 0.85, height: 1.9 }, // the hallway's north wall, east of HOFFMAN'S vitrine and west of the Sunny poster
  tvWall: { x0: -1.9, x1: 1.9, wallZ: 16, depth: 0.7 }, // the start room's back wall, under EVERYTHING MUST GO
  pyramid: { x0: 33.05, x1: 33.95, z0: -22.6, z1: -19.9 }, // the Mega Mart's back walkway, east corner
  mannequins: { x0: 17.5, x1: 19.6, z0: -1.95, z1: -0.85 }, // level 2's south-east corner
};

// ---- canvas textures -------------------------------------------------------------------------------------------------------

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// TV static: grey noise with faint horizontal banding. One image; each screen shows a different window of it.
function makeStaticTexture(): THREE.CanvasTexture {
  const c = canvas(128, 96);
  const g = c.getContext('2d')!;
  const rand = seededRandom(77);
  for (let y = 0; y < 96; y++) {
    const band = 0.85 + 0.15 * Math.sin(y * 0.7);
    for (let x = 0; x < 128; x++) {
      const v = Math.floor(255 * band * (0.25 + 0.75 * rand()));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Parker's Office Supply liquidation broadcast, two frames: PARKER'S STORE CLOSING / EVERYTHING MUST GO.
function makeAdTexture(frame: number): THREE.CanvasTexture {
  const c = canvas(128, 96);
  const g = c.getContext('2d')!;
  if (frame) {
    g.fillStyle = '#c81622';
    g.fillRect(0, 0, 128, 96);
    g.fillStyle = '#ffe500';
    g.fillRect(0, 0, 128, 16);
    drawType(g, 'APEX LIQUIDATION', 64, 8, { role: 'wayfinding', size: 11, fill: '#141418', maxWidth: 116 });
    drawType(g, 'EVERYTHING', 64, 42, { role: 'clearance', size: 26, fill: '#ffffff', maxWidth: 116 });
    drawType(g, 'MUST GO!', 64, 70, { role: 'clearance', size: 28, fill: '#ffe500', maxWidth: 116 });
  } else {
    g.fillStyle = '#541c28';
    g.fillRect(0, 0, 128, 96);
    g.strokeStyle = '#d4a648';
    g.lineWidth = 3;
    g.strokeRect(5, 5, 118, 86);
    drawType(g, "PARKER'S", 64, 30, { role: 'slab', size: 24, fill: '#f3e7cf', maxWidth: 112 });
    drawType(g, 'STORE CLOSING', 64, 58, { role: 'clearance', size: 19, fill: '#ffe500', maxWidth: 112 });
    drawType(g, 'UP TO 70% OFF', 64, 78, { role: 'wayfinding', size: 14, fill: '#ffffff', maxWidth: 112 });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Pixel-art attract-mode & glass canvas screens (nearest-filtered for crisp 1986 pixels).
function makeArcadeAttractTexture(kind: string): THREE.CanvasTexture {
  const c = canvas(128, 96);
  const g = c.getContext('2d')!;
  if (kind === 'cracked') {
    // Dark dead CRT glass with faint reflection and diagonal spiderweb cracks
    const grad = g.createLinearGradient(0, 0, 128, 96);
    grad.addColorStop(0, '#14171c');
    grad.addColorStop(0.5, '#0b0d11');
    grad.addColorStop(1, '#12151a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 96);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.beginPath();
    g.moveTo(10, 0); g.lineTo(48, 0); g.lineTo(18, 96); g.lineTo(0, 96); g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(210,225,240,0.42)';
    g.lineWidth = 1.5;
    const rays = [[0, 6], [128, 30], [108, 96], [24, 96], [0, 64], [78, 0]];
    for (const [rx, ry] of rays) {
      g.beginPath(); g.moveTo(46, 36); g.lineTo(rx, ry); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(64, 24); g.lineTo(86, 46); g.lineTo(74, 70); g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 128, 1);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  }

  g.fillStyle = '#070916';
  g.fillRect(0, 0, 128, 96);
  if (kind === 'space') {
    // Starfield
    const rand = seededRandom(404);
    for (let s = 0; s < 32; s++) {
      g.fillStyle = s % 3 ? '#ffffff' : '#63e6ff';
      g.fillRect(Math.floor(rand() * 126), Math.floor(14 + rand() * 72), 2, 2);
    }
    // HUD score line
    drawType(g, '1UP 042800', 64, 9, { role: 'led', size: 14, fill: '#22e8ff', maxWidth: 120 });
    // Alien invader formation rows
    const rowColors = ['#ff4fa3', '#ffd23f', '#63ff9b'];
    for (let r = 0; r < 3; r++) {
      g.fillStyle = rowColors[r];
      for (let col = 0; col < 5; col++) {
        const ax = 18 + col * 22;
        const ay = 22 + r * 14;
        g.fillRect(ax + 2, ay, 8, 4);
        g.fillRect(ax, ay + 4, 12, 4);
        g.fillRect(ax + 2, ay + 8, 2, 2);
        g.fillRect(ax + 8, ay + 8, 2, 2);
      }
    }
    // Laser bolts + player starfighter
    g.fillStyle = '#ff6b1a';
    g.fillRect(63, 56, 2, 8);
    g.fillRect(63, 40, 2, 6);
    g.fillStyle = '#ffffff';
    g.fillRect(62, 68, 4, 4);
    g.fillRect(58, 72, 12, 4);
    g.fillRect(55, 76, 18, 3);
    drawType(g, 'INSERT COIN', 64, 89, { role: 'led', size: 14, fill: '#ffd23f', maxWidth: 116 });
  } else if (kind === 'fighter') {
    // Dusk dojo backdrop
    const sky = g.createLinearGradient(0, 16, 0, 62);
    sky.addColorStop(0, '#2a1638');
    sky.addColorStop(0.6, '#7a2540');
    sky.addColorStop(1, '#d96b27');
    g.fillStyle = sky;
    g.fillRect(0, 0, 128, 62);
    // Mall skyline silhouette
    g.fillStyle = '#181024';
    g.fillRect(0, 44, 24, 18); g.fillRect(28, 36, 18, 26); g.fillRect(52, 46, 24, 16); g.fillRect(84, 34, 22, 28); g.fillRect(108, 42, 20, 20);
    // Checkered arcade floor
    g.fillStyle = '#3f2e3a';
    g.fillRect(0, 62, 128, 34);
    g.fillStyle = '#5a4352';
    for (let x = 0; x < 128; x += 16) g.fillRect(x, 62, 8, 12);
    // Health bars + timer
    g.fillStyle = '#140c18';
    g.fillRect(8, 8, 44, 8); g.fillRect(76, 8, 44, 8);
    g.fillStyle = '#ffd23f';
    g.fillRect(9, 9, 36, 6); g.fillRect(94, 9, 25, 6);
    g.fillStyle = '#e0352b';
    g.fillRect(45, 9, 6, 6); g.fillRect(77, 9, 17, 6);
    drawType(g, '88', 64, 13, { role: 'led', size: 12, fill: '#ffffff', maxWidth: 20 });
    // P1 fighter (white gi, red headband)
    g.fillStyle = '#f2f2f2';
    g.fillRect(30, 42, 12, 16); g.fillRect(28, 58, 6, 14); g.fillRect(38, 58, 6, 14);
    g.fillStyle = '#f0c49a';
    g.fillRect(32, 32, 8, 10); g.fillRect(42, 44, 10, 5);
    g.fillStyle = '#e0352b';
    g.fillRect(31, 32, 10, 3); g.fillRect(22, 33, 9, 2);
    // P2 fighter (crimson gi)
    g.fillStyle = '#d9364f';
    g.fillRect(86, 42, 12, 16); g.fillRect(84, 58, 6, 14); g.fillRect(94, 58, 6, 14);
    g.fillStyle = '#e3b088';
    g.fillRect(88, 32, 8, 10); g.fillRect(76, 46, 10, 5);
    g.fillStyle = '#22e8ff';
    g.fillRect(62, 42, 12, 8); // clash spark
    g.fillStyle = '#ffffff';
    g.fillRect(65, 44, 6, 4);
    drawType(g, 'ROUND 1', 64, 26, { role: 'arcade', size: 11, fill: '#ffd23f', maxWidth: 96 });
    drawType(g, 'FIGHT!', 64, 86, { role: 'led', size: 14, fill: '#ff7a1f', maxWidth: 116 });
  } else {
    // Classic pixel maze attract screen
    drawType(g, 'HIGH 99500', 64, 9, { role: 'led', size: 14, fill: '#ffd23f', maxWidth: 120 });
    g.strokeStyle = '#2b55ff';
    g.lineWidth = 3;
    g.strokeRect(8, 16, 112, 62);
    g.strokeRect(22, 26, 28, 16);
    g.strokeRect(78, 26, 28, 16);
    g.strokeRect(48, 46, 32, 18);
    // Pellets
    g.fillStyle = '#ffe699';
    for (let px = 15; px <= 112; px += 10) {
      g.fillRect(px, 20, 2, 2);
      g.fillRect(px, 70, 2, 2);
    }
    // Chaser + ghosts
    g.fillStyle = '#ffd23f';
    g.fillRect(30, 52, 9, 9);
    g.fillStyle = '#ff4fa3';
    g.fillRect(88, 52, 8, 9);
    g.fillStyle = '#22e8ff';
    g.fillRect(102, 52, 8, 9);
    drawType(g, 'READY!', 64, 88, { role: 'led', size: 14, fill: '#ff7a1f', maxWidth: 116 });
  }
  // Subtle CRT scanlines
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 128, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Per-cabinet retro graphic marquee textures (stripes, borders, stars, checkered corners).
function makeArcadeMarqueeTexture(kind: string, title: string): THREE.CanvasTexture {
  const c = canvas(256, 84);
  const g = c.getContext('2d')!;
  if (kind === 'pac') {
    const bg = g.createLinearGradient(0, 0, 0, 84);
    bg.addColorStop(0, '#ffd23f');
    bg.addColorStop(1, '#ff981a');
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 84);
    g.strokeStyle = '#1b3d8f';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 246, 74);
    // Retro corner pellets
    g.fillStyle = '#fff5cc';
    for (const [px, py] of [[22, 22], [22, 62], [234, 22], [234, 62]]) {
      g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill();
    }
    drawType(g, title, 128, 46, { role: 'arcade', size: 30, fill: '#d92121', outline: { color: '#1b3d8f', width: 5 / 30 }, maxWidth: 204 });
  } else if (kind === 'galaxy') {
    const bg = g.createLinearGradient(0, 0, 0, 84);
    bg.addColorStop(0, '#0a0e2c');
    bg.addColorStop(1, '#26104a');
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 84);
    g.fillStyle = '#ff4fa3'; g.fillRect(0, 62, 256, 5);
    g.fillStyle = '#22e8ff'; g.fillRect(0, 70, 256, 5);
    const rand = seededRandom(901);
    for (let s = 0; s < 28; s++) {
      g.fillStyle = s % 3 ? '#ffffff' : '#63e6ff';
      g.fillRect(Math.floor(rand() * 252), Math.floor(rand() * 56), 2, 2);
    }
    g.strokeStyle = '#22e8ff';
    g.lineWidth = 3;
    g.strokeRect(4, 4, 248, 76);
    drawType(g, title, 128, 38, { role: 'arcade', size: 28, fill: '#22e8ff', outline: { color: '#ff4fa3', width: 4 / 28 }, maxWidth: 224 });
  } else if (kind === 'fighter') {
    const bg = g.createLinearGradient(0, 0, 256, 84);
    bg.addColorStop(0, '#3a0b1d');
    bg.addColorStop(0.5, '#b82534');
    bg.addColorStop(1, '#ff7a1f');
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 84);
    // Diagonal slash accent
    g.fillStyle = 'rgba(255,210,63,0.28)';
    g.beginPath(); g.moveTo(18, 84); g.lineTo(74, 0); g.lineTo(104, 0); g.lineTo(48, 84); g.closePath(); g.fill();
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 5;
    g.strokeRect(4, 4, 248, 76);
    drawType(g, title, 128, 44, { role: 'arcade', size: 30, fill: '#fff4c2', outline: { color: '#290710', width: 6 / 30 }, maxWidth: 228 });
  } else {
    // Unlit faded racer marquee with checkered flag edges
    g.fillStyle = '#1f2930';
    g.fillRect(0, 0, 256, 84);
    g.fillStyle = '#b83d78'; g.fillRect(0, 56, 256, 10);
    g.fillStyle = '#3c8ea6'; g.fillRect(0, 68, 256, 6);
    for (let cx = 0; cx < 2; cx++) {
      for (let r = 0; r < 6; r++) {
        for (let col = 0; col < 2; col++) {
          g.fillStyle = (r + col) % 2 ? '#cfd4d8' : '#161a1e';
          g.fillRect(cx ? 232 + col * 10 : 4 + col * 10, 8 + r * 11, 10, 11);
        }
      }
    }
    drawType(g, title, 128, 34, { role: 'arcade', size: 28, fill: '#a9b3ba', outline: { color: '#101418', width: 4 / 28 }, maxWidth: 196 });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Diagonal black-and-yellow hazard tape for the broken arcade cabinet.
function makeCautionTapeTexture(): THREE.CanvasTexture {
  const c = canvas(128, 24);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2c230';
  g.fillRect(0, 0, 128, 24);
  g.fillStyle = '#1a1b1f';
  for (let x = -24; x < 152; x += 24) {
    g.beginPath();
    g.moveTo(x, 24); g.lineTo(x + 12, 0); g.lineTo(x + 22, 0); g.lineTo(x + 10, 24);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Masking-taped paper note slapped on the dead CRT glass.
function makeOutOfOrderNoteTexture(): THREE.CanvasTexture {
  const c = canvas(128, 84);
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe8d5';
  g.fillRect(4, 6, 120, 72);
  g.strokeStyle = '#c4baa0';
  g.lineWidth = 2;
  g.strokeRect(4, 6, 120, 72);
  // Masking tape strips
  g.fillStyle = 'rgba(222,202,148,0.88)';
  g.fillRect(42, 0, 44, 14);
  drawType(g, 'OUT OF', 64, 34, { role: 'clearance', size: 24, fill: '#b81d24', maxWidth: 108 });
  drawType(g, 'ORDER', 64, 60, { role: 'clearance', size: 24, fill: '#1a1b1f', maxWidth: 108 });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Bold retro stripes for the two outer end cheeks visible down the hallway.
function makeArcadeSideArtTexture(baseHex: string, stripeA: string, stripeB: string, checkered = false): THREE.CanvasTexture {
  const c = canvas(128, 160);
  const g = c.getContext('2d')!;
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 128, 160);
  g.fillStyle = stripeA;
  g.beginPath(); g.moveTo(0, 118); g.lineTo(128, 38); g.lineTo(128, 66); g.lineTo(0, 146); g.closePath(); g.fill();
  g.fillStyle = stripeB;
  g.beginPath(); g.moveTo(0, 142); g.lineTo(128, 62); g.lineTo(128, 80); g.lineTo(0, 160); g.closePath(); g.fill();
  if (checkered) {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#e4e8ec' : '#161a1e';
      g.fillRect(10 + i * 16, 18, 16, 14);
      g.fillStyle = i % 2 ? '#161a1e' : '#e4e8ec';
      g.fillRect(10 + i * 16, 32, 16, 14);
    }
  } else {
    g.fillStyle = '#fff5cc';
    g.beginPath(); g.arc(42, 42, 16, 0.35, Math.PI * 2 - 0.35); g.lineTo(42, 42); g.closePath(); g.fill();
    g.fillRect(72, 38, 9, 9);
    g.fillRect(94, 38, 9, 9);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildSetPieces({ kit, layout, floorY }: { kit: SetPieceMapKit; layout: SetPieceLayout; floorY: number }) {
  const { box, mat, sign, addCollider } = kit;
  const animated = new THREE.Group();
  animated.name = 'setpiece_animated';
  animated.userData.dynamic = true;
  kit.group.add(animated);
  const ticking: ((dt: number) => void)[] = []; // (dt) => void
  const resets: (() => void)[] = [];
  const parts: Record<string, unknown> = {};

  // A box in the animated group (kit.box puts everything in the map group; these must stay out of static batching).
  const liveBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, material: THREE.Material, name: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.name = name;
    animated.add(m);
    return m;
  };
  const liveMat = (options: THREE.MeshBasicMaterialParameters) => {
    const m = new THREE.MeshBasicMaterial(options);
    m.userData.animated = true;
    return m;
  };

  // --- Hallway: 4 distinct 1986 arcade cabinets (varied silhouettes, widths, controls, CRTs, marquees & end art) ---------
  {
    const A = SET_PIECES.arcade;
    const f = A.facing; // -1: north wall at wallZ, cabinets face -z (into the hallway)
    const at = (a: number) => A.wallZ + f * a; // a point `a` metres out from the wall
    const span = (a0: number, a1: number): [number, number] => [Math.min(at(a0), at(a1)), Math.max(at(a0), at(a1))];
    const zBox = (x0: number, y0: number, a0: number, x1: number, y1: number, a1: number, material: THREE.Material, opts: { collide?: boolean; name?: string } = {}) => {
      const [z0, z1] = span(a0, a1);
      return box(x0, y0, z0, x1, y1, z1, material, { collide: false, ...opts });
    };
    const [c0, c1] = span(0, A.depth);
    Object.assign(addCollider(A.x0, 0, c0, A.x1, A.height, c1), { name: 'setpiece_arcade' });
    addCollider(A.x0, A.height, c0, A.x1, A.height + perchCap, c1).ignoreShots = true; // the topper: nothing to stand on (a hop from the prop beside it)
    const games = [
      {
        name: 'PAC-SHOPPER', kind: 'pac', width: 0.60, height: 1.76, depth: 0.78, pedA: 0.64,
        crtBotA: 0.54, crtTopA: 0.50, mqA: 0.72, mqBotY: 1.52,
        body: 0xc99c2a, trim: 0x244c9e, bezelAccent: 0xffd23f, ball: 0xe0352b,
        screen: 'maze', controls: 'maze', marqueeGlow: 0.42, litCoin: true,
        sideArt: { face: 'west', base: '#c99c2a', a: '#244c9e', b: '#d92121', checkered: false },
      },
      {
        name: 'GALAXY RAIDERS', kind: 'galaxy', width: 0.70, height: 1.90, depth: 0.85, pedA: 0.68,
        crtBotA: 0.58, crtTopA: 0.54, mqA: 0.82, mqBotY: 1.62,
        body: 0x1c1f2b, trim: 0x22e8ff, bezelAccent: 0x22e8ff, ball: 0x22e8ff,
        screen: 'space', controls: 'shooter', marqueeGlow: 0.82, litCoin: true, live: true,
      },
      {
        name: 'STREET MALL II', kind: 'fighter', width: 0.84, height: 1.84, depth: 0.85, pedA: 0.68,
        crtBotA: 0.59, crtTopA: 0.56, mqA: 0.78, mqBotY: 1.57,
        body: 0x8f1f3a, trim: 0xff7a1f, bezelAccent: 0xff7a1f, ball: 0xff4fa3,
        screen: 'fighter', controls: 'fighter', marqueeGlow: 0.45, litCoin: true,
      },
      {
        name: 'MALL DRIFT', kind: 'racer', width: 0.66, height: 1.80, depth: 0.82, pedA: 0.66,
        crtBotA: 0.56, crtTopA: 0.54, mqA: 0.74, mqBotY: 1.56,
        body: 0x35434c, trim: 0xd43b8c, bezelAccent: null, ball: 0x555961,
        screen: 'cracked', controls: 'racer', marqueeGlow: 0.04, litCoin: false, broken: true,
        sideArt: { face: 'east', base: '#35434c', a: '#d43b8c', b: '#3ca8bf', checkered: true },
      },
    ];
    const dark = mat(0x0c0d10, { roughness: 0.2 });
    const panel = mat(0x23242b);
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const coinDoorMat = mat(0x1b1c22, atmosphere.surfaces.metal);
    const rejectGlow = mat(0xff6b1a, { emissive: 0xff6b1a, emissiveIntensity: 0.9 });
    const rejectDead = mat(0x523026, { roughness: 0.8 });
    const btnColors = [mat(0xe0352b), mat(0xffd23f), mat(0x3a86ff)];
    const btnWhite = mat(0xf4f1e8);
    const btnRed = mat(0xe0352b);
    const wheelRubber = mat(0x16171a, { roughness: 0.7 });
    const attractSpaceTex = makeArcadeAttractTexture('space');
    const attractMazeTex = makeArcadeAttractTexture('maze');
    const attractFighterTex = makeArcadeAttractTexture('fighter');
    const crackedTex = makeArcadeAttractTexture('cracked');
    const cautionTex = makeCautionTapeTexture();
    const noteTex = makeOutOfOrderNoteTexture();
    const dimMazeMat = new THREE.MeshBasicMaterial({ map: attractMazeTex, color: 0xb89c6c });
    const dimFighterMat = new THREE.MeshBasicMaterial({ map: attractFighterTex, color: 0x9aa4b4 });
    const crackedMat = new THREE.MeshStandardMaterial({ map: crackedTex, roughness: 0.25, metalness: 0.15 });
    const cautionMat = new THREE.MeshStandardMaterial({ map: cautionTex, roughness: 0.55 });
    const noteMat = new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.9 });

    const addJoystick = (x: number, y: number, z: number, ballColor: number) => {
      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 8), dark);
      washer.position.set(x, y, z);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.068, 6), chrome);
      shaft.position.set(x, y + 0.036, z);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), mat(ballColor));
      ball.position.set(x, y + 0.074, z);
      kit.group.add(washer, shaft, ball);
    };
    const addButton = (x: number, y: number, z: number, material: THREE.Material, r = 0.016) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.002, 0.015, 8), material);
      btn.position.set(x, y, z);
      kit.group.add(btn);
    };

    let cursorX = A.x0;
    games.forEach((game) => {
      const x0 = cursorX + 0.02;
      const x1 = cursorX + game.width - 0.02;
      cursorX += game.width;
      const cx = (x0 + x1) / 2;
      const cw = x1 - x0;
      const cheekT = 0.036;
      const bodyMat = mat(game.body);
      const trimMat = mat(game.trim);
      const deckW = cw - cheekT * 2;
      const d = game.depth;
      const topY = game.height;
      const mqBotY = game.mqBotY;
      const deckBotY = 0.86;
      const deckTopY = game.controls === 'racer' ? 1.02 : 1.00;
      const crtTopY = mqBotY - 0.06;

      // Per-cabinet side-cheek silhouette (extruded in X, spanning local a = 0.02..d, y = 0..topY)
      const sideProfile = new THREE.Shape();
      sideProfile.moveTo(0.02, 0);
      sideProfile.lineTo(game.pedA, 0);
      sideProfile.lineTo(game.pedA, deckBotY);
      sideProfile.lineTo(d, deckBotY + 0.03);
      sideProfile.lineTo(d, deckTopY);
      sideProfile.lineTo(game.crtBotA, deckTopY + 0.04);
      sideProfile.lineTo(game.crtTopA, crtTopY);
      sideProfile.lineTo(game.mqA, mqBotY);
      sideProfile.lineTo(game.mqA, topY);
      sideProfile.lineTo(0.02, topY);
      sideProfile.closePath();

      // Left & right stepped side cheeks + contrasting T-molding edge strips
      for (const sx of [x0, x1 - cheekT]) {
        const cheek = new THREE.Mesh(new THREE.ExtrudeGeometry(sideProfile, { depth: cheekT, bevelEnabled: false }), bodyMat);
        cheek.rotation.y = f > 0 ? -Math.PI / 2 : Math.PI / 2;
        cheek.position.set(f > 0 ? sx + cheekT : sx, 0, A.wallZ);
        cheek.name = 'arcade_cabinet';
        kit.group.add(cheek);
        zBox(sx + 0.006, 0.06, game.pedA - 0.005, sx + cheekT - 0.006, deckBotY, game.pedA + 0.012, trimMat);
        zBox(sx + 0.006, deckBotY + 0.02, d - 0.01, sx + cheekT - 0.006, deckTopY + 0.005, d + 0.006, trimMat);
        zBox(sx + 0.006, mqBotY - 0.005, game.mqA - 0.005, sx + cheekT - 0.006, topY, game.mqA + 0.012, trimMat);
      }

      // Outer end-cheek retro side art decals (only on the two faces visible down the hallway)
      if (game.sideArt) {
        const artTex = makeArcadeSideArtTexture(game.sideArt.base, game.sideArt.a, game.sideArt.b, game.sideArt.checkered);
        const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.68), new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.72 }));
        const isWest = game.sideArt.face === 'west';
        artMesh.position.set(isWest ? x0 - 0.008 : x1 + 0.008, 0.48, at(0.35));
        artMesh.rotation.y = isWest ? -Math.PI / 2 : Math.PI / 2;
        kit.group.add(artMesh);
      }

      // Lower pedestal core (with recessed dark toe-kick) & upper rear cabinet carcass
      zBox(x0 + cheekT, 0, 0.02, x1 - cheekT, 0.08, game.pedA - 0.08, dark);
      zBox(x0 + cheekT, 0.08, 0.02, x1 - cheekT, deckBotY + 0.02, game.pedA - 0.02, bodyMat);
      zBox(x0 + cheekT, deckBotY + 0.02, 0.02, x1 - cheekT, mqBotY, game.crtTopA - 0.08, bodyMat);

      // Recessed coin door (wider spacing on 2P fighter; dead slots & slightly askew door on broken racer)
      const cdW = game.controls === 'fighter' ? 0.34 : 0.28;
      const rejectMat = game.litCoin ? rejectGlow : rejectDead;
      const coinTilt = game.broken ? 0.04 : 0;
      const doorFrame = zBox(cx - cdW / 2, 0.34, game.pedA - 0.025, cx + cdW / 2, 0.72, game.pedA + 0.004, coinDoorMat, { name: 'arcade_coin_door' });
      if (coinTilt) doorFrame.rotation.z = coinTilt;
      zBox(cx - cdW / 2 + 0.025, 0.365, game.pedA - 0.015, cx + cdW / 2 - 0.025, 0.695, game.pedA - 0.005, dark);
      const slotSpan = game.controls === 'fighter' ? 0.08 : 0.055;
      for (const dx of [-slotSpan, slotSpan]) {
        zBox(cx + dx - 0.022, 0.56, game.pedA - 0.006, cx + dx + 0.022, 0.62, game.pedA + 0.014, rejectMat);
        zBox(cx + dx - 0.020, 0.42, game.pedA - 0.006, cx + dx + 0.020, 0.48, game.pedA + 0.006, coinDoorMat);
      }
      zBox(cx - 0.01, 0.51, game.pedA - 0.006, cx + 0.01, 0.535, game.pedA + 0.014, chrome);

      // Protruding angled control deck + per-game controls
      zBox(x0 + cheekT + 0.005, deckBotY, game.crtBotA - 0.02, x1 - cheekT - 0.005, 0.94, d - 0.01, panel, { name: 'arcade_controls' });
      const deckTop = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.036, d - game.crtBotA + 0.02), panel);
      deckTop.position.set(cx, 0.96, at((d + game.crtBotA) / 2 - 0.01));
      deckTop.rotation.x = f * 0.16;
      kit.group.add(deckTop);

      const jy = 0.975;
      const sxSign = -f; // facing -Z, player's left is +X
      if (game.controls === 'maze') {
        // Authentic classic maze cab: single centered joystick + 1P/2P start buttons
        addJoystick(cx, jy, at(0.69), game.ball);
        addButton(cx + sxSign * 0.12, jy + 0.01, at(0.65), btnWhite, 0.012);
        addButton(cx + sxSign * 0.17, jy + 0.01, at(0.65), btnWhite, 0.012);
      } else if (game.controls === 'shooter') {
        // Space shooter: joystick left, twin wide fire buttons right, 1P/2P start
        addJoystick(cx + sxSign * 0.13, jy, at(0.73), game.ball);
        addButton(cx - sxSign * 0.06, jy + 0.004, at(0.74), btnRed, 0.021);
        addButton(cx - sxSign * 0.13, jy + 0.008, at(0.71), btnWhite, 0.019);
        addButton(cx + sxSign * 0.02, jy + 0.015, at(0.65), btnWhite, 0.012);
        addButton(cx + sxSign * 0.07, jy + 0.015, at(0.65), btnWhite, 0.012);
      } else if (game.controls === 'fighter') {
        // Wide 2P fighter: dual joysticks + two 2x3 button clusters
        for (const [playerOffset, ballCol] of [[0.27, 0xe0352b], [-0.09, 0x3a86ff]]) {
          addJoystick(cx + sxSign * playerOffset, jy, at(0.73), ballCol);
          for (let col = 0; col < 3; col++) {
            const bx = cx + sxSign * (playerOffset - 0.10 - col * 0.042);
            const arch = col === 1 ? -0.01 : 0;
            addButton(bx, jy + 0.004, at(0.76 + arch), btnColors[col], 0.013);
            addButton(bx, jy + 0.011, at(0.715 + arch), btnColors[col], 0.013);
          }
        }
        addButton(cx + sxSign * 0.04, jy + 0.016, at(0.65), btnWhite, 0.011);
        addButton(cx - sxSign * 0.01, jy + 0.016, at(0.65), btnWhite, 0.011);
      } else {
        // Broken racer: crooked steering wheel + side stick shifter
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(cx + sxSign * 0.06, jy + 0.075, at(0.74));
        wheelGroup.rotation.set(f * -0.58, 0, 0.24); // tilted toward player and slightly crooked
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 8, 16), wheelRubber);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 8), dark);
        hub.rotation.x = Math.PI / 2;
        const spokeA = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.012), chrome);
        const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.085, 0.012), chrome);
        spokeB.position.set(0, -0.045, 0);
        wheelGroup.add(rim, hub, spokeA, spokeB);
        kit.group.add(wheelGroup);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.09, 8), dark);
        col.position.set(cx + sxSign * 0.06, jy + 0.025, at(0.71));
        col.rotation.x = f * 0.5;
        kit.group.add(col);
        // Side stick shifter (pushed crookedly into gear)
        const shBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.022, 8), dark);
        shBoot.position.set(cx - sxSign * 0.16, jy + 0.008, at(0.72));
        const shShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.085, 6), chrome);
        shShaft.position.set(cx - sxSign * 0.16, jy + 0.048, at(0.72));
        shShaft.rotation.x = -0.22;
        const shKnob = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), btnRed);
        shKnob.position.set(cx - sxSign * 0.16, jy + 0.086, at(0.72) - 0.018);
        kit.group.add(shBoot, shShaft, shKnob);
      }

      // Deeply recessed tilted CRT bezel + per-game screen texture
      const scrH = Math.min(0.42, crtTopY - 1.11);
      const scrW = deckW - 0.09;
      const scrY = (1.11 + (1.11 + scrH)) / 2;
      const scrA = (game.crtBotA + game.crtTopA) / 2 - 0.03;
      const scrTilt = -f * 0.22; // tilted slightly upward toward standing player
      zBox(x0 + cheekT, deckTopY + 0.03, game.crtTopA - 0.08, x1 - cheekT, 1.11, game.crtBotA, dark);
      zBox(x0 + cheekT, 1.11 + scrH, game.crtTopA - 0.08, x1 - cheekT, mqBotY, game.crtTopA + 0.02, dark);
      zBox(x0 + cheekT, 1.11, game.crtTopA - 0.08, x0 + cheekT + 0.045, 1.11 + scrH, game.crtTopA + 0.02, dark);
      zBox(x1 - cheekT - 0.045, 1.11, game.crtTopA - 0.08, x1 - cheekT, 1.11 + scrH, game.crtTopA + 0.02, dark);
      if (game.bezelAccent) {
        const accentMat = mat(game.bezelAccent);
        zBox(x0 + cheekT + 0.012, 1.13, game.crtTopA + 0.02, x0 + cheekT + 0.026, 1.11 + scrH - 0.02, game.crtTopA + 0.028, accentMat);
        zBox(x1 - cheekT - 0.026, 1.13, game.crtTopA + 0.02, x1 - cheekT - 0.012, 1.11 + scrH - 0.02, game.crtTopA + 0.028, accentMat);
      }

      if (game.live) {
        // GALAXY RAIDERS runs its live pixel-art attract mode inside `animated` so static batching leaves it alone.
        const screenMat = liveMat({ map: attractSpaceTex, color: 0xffffff, toneMapped: false });
        const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), screenMat);
        scrMesh.position.set(cx, scrY, at(scrA));
        scrMesh.rotation.set(scrTilt, f < 0 ? Math.PI : 0, 0);
        scrMesh.name = 'arcade_attract_screen';
        animated.add(scrMesh);
        let t = 0;
        ticking.push((dt) => {
          t += dt;
          const pulse = Math.sin(t * 7) > 0.6 ? 0.10 : 0;
          screenMat.color.setHSL((0.52 + t * 0.09) % 1, 0.42, 0.76 + pulse);
        });
        resets.push(() => { t = 0; screenMat.color.setHex(0xffffff); });
      } else if (game.screen === 'maze' || game.screen === 'fighter') {
        const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), game.screen === 'fighter' ? dimFighterMat : dimMazeMat);
        scrMesh.position.set(cx, scrY, at(scrA));
        scrMesh.rotation.set(scrTilt, f < 0 ? Math.PI : 0, 0);
        scrMesh.name = 'arcade_dead_screen';
        kit.group.add(scrMesh);
      } else {
        const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), crackedMat);
        scrMesh.position.set(cx, scrY, at(scrA));
        scrMesh.rotation.set(scrTilt, f < 0 ? Math.PI : 0, 0);
        scrMesh.name = 'arcade_dead_screen';
        const note = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), noteMat);
        note.position.set(0, 0.09, 0.010);
        note.rotation.z = -0.08;
        scrMesh.add(note);
        // Diagonal caution tape pinned flush inside the recessed CRT bay from cheek to cheek
        const tapeLen = deckW + 0.01;
        const tapeA = new THREE.Mesh(new THREE.BoxGeometry(tapeLen, 0.046, 0.008), cautionMat);
        tapeA.position.set(0, -0.06, 0.024);
        tapeA.rotation.z = 0.26;
        const tapeB = new THREE.Mesh(new THREE.BoxGeometry(tapeLen, 0.046, 0.008), cautionMat);
        tapeB.position.set(0, -0.06, 0.034);
        tapeB.rotation.z = -0.26;
        scrMesh.add(tapeA, tapeB);
        kit.group.add(scrMesh);
      }

      // Overhanging graphic marquee box with retainer rails & per-game glow
      zBox(x0 + cheekT, mqBotY, 0.02, x1 - cheekT, topY, game.mqA - 0.01, bodyMat);
      zBox(x0 + cheekT, mqBotY - 0.005, game.mqA - 0.01, x1 - cheekT, mqBotY + 0.02, game.mqA + 0.015, dark);
      zBox(x0 + cheekT, topY - 0.025, game.mqA - 0.01, x1 - cheekT, topY, game.mqA + 0.015, dark);
      const marqueeTex = makeArcadeMarqueeTexture(game.kind, game.name);
      const mqH = topY - mqBotY - 0.04;
      const mqMat = new THREE.MeshStandardMaterial({
        map: marqueeTex,
        emissive: 0xffffff,
        emissiveMap: marqueeTex,
        emissiveIntensity: game.marqueeGlow,
        roughness: game.broken ? 0.85 : 0.35,
      });
      const mqMesh = new THREE.Mesh(new THREE.PlaneGeometry(deckW - 0.01, mqH), mqMat);
      mqMesh.position.set(cx, (mqBotY + topY) / 2, at(game.mqA + 0.006));
      mqMesh.rotation.y = f < 0 ? Math.PI : 0;
      kit.group.add(mqMesh);
    });
    parts.arcade = { collider: [A.x0, c0, A.x1, c1] };
  }

  // --- Start room: the recessed-bezel CRT TV wall with speaker louvers, knobs & rabbit ears --------------------------------
  {
    const T = SET_PIECES.tvWall;
    const front = T.wallZ - T.depth;
    const standTop = 0.45;
    Object.assign(addCollider(T.x0, 0, front, T.x1, 1.95, T.wallZ), { name: 'setpiece_tv_wall' });
    addCollider(T.x0, 1.95, front, T.x1, 1.95 + perchCap, T.wallZ).ignoreShots = true; // the topper: nothing to stand on (a hop from the crates)
    // Wood TV credenza stand with recessed toe-kick & overhanging top lip
    box(T.x0 + 0.06, 0, front + 0.06, T.x1 - 0.06, 0.06, T.wallZ - 0.01, mat(0x1f1713), { collide: false });
    box(T.x0 + 0.02, 0.06, front + 0.02, T.x1 - 0.02, standTop - 0.04, T.wallZ - 0.01, mat(0x3b2a20), { collide: false, name: 'tv_stand' });
    box(T.x0, standTop - 0.04, front, T.x1, standTop, T.wallZ - 0.01, mat(0x4f3829), { collide: false });

    const staticTexture = makeStaticTexture();
    const ads = [makeAdTexture(0), makeAdTexture(1)];
    const cols = 4;
    const rows = 3;
    const cw = (T.x1 - T.x0) / cols;
    const rh = 0.5;
    const shell = [mat(0x2a2a2e), mat(0x6b5a48), mat(0x3a3530)];
    const bezelMat = mat(0x1a1a1f);
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const louverMat = mat(0x0f1014);
    const powerRed = mat(0xd62839);
    const screens: { material: THREE.MeshBasicMaterial; texture: THREE.CanvasTexture; dead: boolean; ad: boolean }[] = [];
    const rand = seededRandom(31);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = T.x0 + c * cw + 0.03;
        const x1 = x0 + cw - 0.06;
        const y0 = standTop + r * rh + 0.02;
        const y1 = y0 + rh - 0.04;
        const z0 = front + 0.07 + rand() * 0.06; // slightly uneven stack
        const shMat = shell[(r + c) % shell.length];
        // Main rear CRT cabinet housing (behind the beveled front bezel)
        box(x0, y0, z0 + 0.035, x1, y1, T.wallZ - 0.02, shMat, { collide: false, name: 'tv_shell' });
        // Front beveled bezel surround (45 mm deep recess around the CRT screen on the left, control strip on the right)
        const scrX0 = x0 + 0.048, scrX1 = x1 - 0.145;
        const scrY0 = y0 + 0.052, scrY1 = y1 - 0.052;
        box(x0, y0, z0 - 0.01, x1, scrY0, z0 + 0.035, shMat, { collide: false }); // bottom bezel
        box(x0, scrY1, z0 - 0.01, x1, y1, z0 + 0.035, shMat, { collide: false }); // top bezel
        box(x0, scrY0, z0 - 0.01, scrX0, scrY1, z0 + 0.035, shMat, { collide: false }); // left bezel
        box(scrX1, scrY0, z0 - 0.01, x1, scrY1, z0 + 0.035, shMat, { collide: false }); // right control panel cheek
        // Inner dark CRT bevel collar
        box(scrX0, scrY0, z0 + 0.002, scrX1, scrY0 + 0.016, z0 + 0.035, bezelMat, { collide: false });
        box(scrX0, scrY1 - 0.016, z0 + 0.002, scrX1, scrY1, z0 + 0.035, bezelMat, { collide: false });
        box(scrX0, scrY0 + 0.016, z0 + 0.002, scrX0 + 0.016, scrY1 - 0.016, z0 + 0.035, bezelMat, { collide: false });
        box(scrX1 - 0.016, scrY0 + 0.016, z0 + 0.002, scrX1, scrY1 - 0.016, z0 + 0.035, bezelMat, { collide: false });

        // Right-hand control strip: twin VHF/UHF tuning knobs, power button & 4 speaker louver slits
        const ctrlX = (scrX1 + x1) / 2;
        for (const ky of [y1 - 0.11, y1 - 0.19]) {
          const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.026, 8), chrome);
          knob.position.set(ctrlX, ky, z0 - 0.02);
          knob.rotation.x = Math.PI / 2;
          kit.group.add(knob);
        }
        box(ctrlX - 0.014, y1 - 0.255, z0 - 0.022, ctrlX + 0.014, y1 - 0.235, z0 - 0.01, powerRed, { collide: false }); // power switch
        for (let lv = 0; lv < 4; lv++) {
          const ly = y0 + 0.065 + lv * 0.032;
          box(scrX1 + 0.022, ly, z0 - 0.016, x1 - 0.022, ly + 0.014, z0 - 0.01, louverMat, { collide: false });
        }

        // Recessed CRT screen inside the bezel
        const texture = staticTexture.clone();
        texture.offset.set(rand(), rand());
        const material = liveMat({ map: texture, color: 0xdfe8ee });
        liveBox(scrX0 + 0.016, scrY0 + 0.016, z0 + 0.022, scrX1 - 0.016, scrY1 - 0.016, z0 + 0.034, material, 'tv_screen');
        const dead = r === 2 && c === 0; // one set has died for good
        if (dead) { material.map = null; material.color.set(0x0b0c0e); }
        screens.push({ material, texture, dead, ad: (r === 1 && (c === 1 || c === 2)) });

        // Top row: V-shaped telescoping chrome rabbit-ear antennas
        if (r === rows - 1) {
          const ax = (x0 + x1) / 2;
          const az = z0 + 0.16;
          const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.028, 8), bezelMat);
          puck.position.set(ax, y1 + 0.014, az);
          kit.group.add(puck);
          for (const side of [-1, 1]) {
            const len = 0.36 + ((c + (side > 0 ? 1 : 0)) % 2) * 0.08;
            const tilt = side * (0.44 + (c % 2) * 0.08);
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, len, 6), chrome);
            rod.position.set(ax + Math.sin(tilt) * (len / 2), y1 + 0.02 + Math.cos(tilt) * (len / 2), az);
            rod.rotation.z = -tilt;
            const tip = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 5), chrome);
            tip.position.set(ax + Math.sin(tilt) * len, y1 + 0.02 + Math.cos(tilt) * len, az);
            kit.group.add(rod, tip);
          }
        }
      }
    }
    let t = 0;
    let frameTimer = 0;
    ticking.push((dt) => {
      t += dt;
      frameTimer -= dt;
      if (frameTimer > 0) return;
      frameTimer = 1 / 15; // static at 15 fps
      const adOn = (t % 7) < 4; // the ad plays 4 s out of every 7, then dissolves into static
      const adFrame = Math.floor(t / 1.2) % 2;
      for (const s of screens) {
        if (s.dead) continue;
        if (s.ad && adOn) {
          s.material.map = ads[adFrame];
        } else {
          s.material.map = s.texture;
          s.texture.offset.set(Math.random(), Math.random());
        }
      }
    });
    resets.push(() => { t = 0; frameTimer = 0; });
    parts.tvWall = { screens, collider: [T.x0, front, T.x1, T.wallZ] };
  }

  // --- Mega Mart: the collapsed PYRAMID OF SAVINGS on a 3D cardboard plinth, metallic-rimmed cans (zero collision) ----------
  {
    const P = SET_PIECES.pyramid;
    const canGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.118, 10);
    const rimGeo = new THREE.CylinderGeometry(0.057, 0.057, 0.010, 10);
    const labels = [mat(0xc8102e), mat(0xffd23f), mat(0x2f6fb5), mat(0x3aa35b)];
    const rimMat = mat(0xc8cfd6, atmosphere.surfaces.metal);
    const cardboard = mat(0xc79a5b, atmosphere.surfaces.cardboard);
    const cardboardDark = mat(0x9a7340, atmosphere.surfaces.cardboard);
    const rand = seededRandom(19);
    const cans = new THREE.Group();
    cans.name = 'setpiece_pyramid';
    kit.group.add(cans);

    // 3D corrugated cardboard display plinth base under the standing pyramid
    const plinthH = 0.12;
    box(P.x0 + 0.18, 0, P.z0 + 0.12, P.x0 + 0.60, 0.02, P.z0 + 1.04, cardboardDark, { collide: false }); // recessed base skirt
    box(P.x0 + 0.15, 0.02, P.z0 + 0.09, P.x0 + 0.63, plinthH - 0.015, P.z0 + 1.07, cardboard, { collide: false, name: 'pyramid_plinth' });
    box(P.x0 + 0.13, plinthH - 0.015, P.z0 + 0.07, P.x0 + 0.65, plinthH, P.z0 + 1.09, cardboardDark, { collide: false }); // top tray lip

    const tmpQ = new THREE.Quaternion();
    const tmpE = new THREE.Euler();
    const up = new THREE.Vector3();
    const put = (x: number, y: number, z: number, rx: number, rz: number, i: number) => {
      const ry = rand() * Math.PI;
      const body = new THREE.Mesh(canGeo, labels[i % labels.length]);
      body.position.set(x, y, z);
      body.rotation.set(rx, ry, rz);
      body.name = 'pyramid_can';
      cans.add(body);
      // Metallic aluminum top & bottom rims aligned with the can's axis
      tmpE.set(rx, ry, rz);
      tmpQ.setFromEuler(tmpE);
      for (const s of [-1, 1]) {
        up.set(0, s * 0.062, 0).applyQuaternion(tmpQ);
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(x + up.x, y + up.y, z + up.z);
        rim.quaternion.copy(tmpQ);
        cans.add(rim);
      }
    };
    // What's left standing: the bottom two rows of a pyramid perched squarely on the cardboard plinth.
    let i = 0;
    for (let row = 0; row < 2; row++) {
      for (let k = 0; k < 6 - row * 2; k++) {
        put(P.x0 + 0.39 + (row % 2) * 0.06, plinthH + 0.067 + row * 0.134, P.z0 + 0.25 + row * 0.12 + k * 0.12, 0, 0, i++);
      }
    }
    // The rest: rolled across the corner on the floor, on their sides.
    for (let k = 0; k < 26; k++) {
      put(P.x0 + 0.06 + rand() * (P.x1 - P.x0 - 0.12), 0.057, P.z0 + 1.12 + rand() * (P.z1 - P.z0 - 1.12), Math.PI / 2, rand() * Math.PI, i++);
    }
    // Its sign, knocked flat.
    const card = sign('PYRAMID OF SAVINGS!', { x: P.x0 + 0.45, y: 0.02, z: P.z1 - 0.5, width: 0.8, height: 0.3, facing: 1, background: '#ffd23f', color: '#c8102e', style: 'ribbon', font: 'clearance' });
    card.rotation.set(-Math.PI / 2, 0, 0.3);
    parts.pyramid = { cans };
  }

  // --- Level 2: the mannequin display (rounded heads, sculpted shoes, stepped circular plinths) ----------------------------
  {
    const M = SET_PIECES.mannequins;
    const y = (h: number) => floorY + h;
    Object.assign(addCollider(M.x0, floorY, M.z0, M.x1, y(2.0), M.z1), { name: 'setpiece_mannequins' });
    box(M.x0 + 0.03, floorY, M.z0 + 0.03, M.x1 - 0.03, y(0.04), M.z1 - 0.03, mat(0x2a1838), { collide: false }); // dark recessed skirt
    box(M.x0, y(0.04), M.z0, M.x1, y(0.15), M.z1, mat(0xe9dcc8), { collide: false, name: 'mannequin_platform' });
    const skin = mat(0xe8dccb, { roughness: 0.35 });
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const shoeMat = mat(0x26202c);
    const clothes = [mat(0xff8ab3), mat(0x7fd3c8), mat(0xc9b6e4)];
    const figure = (x: number, z: number, turn: number, { headless = false, tilt = 0, point = false, outfit }: { headless?: boolean; tilt?: number; point?: boolean; outfit: THREE.Material }) => {
      const g = new THREE.Group();
      g.position.set(x, y(0.15), z);
      g.rotation.y = turn;
      const part = (w: number, h: number, d: number, px: number, py: number, material: THREE.Material, rz = 0, pz = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        m.position.set(px, py, pz);
        m.rotation.z = rz;
        g.add(m);
        return m;
      };
      const addCyl = (rt: number, rb: number, h: number, px: number, py: number, material: THREE.Material, seg = 12) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
        m.position.set(px, py, 0);
        g.add(m);
        return m;
      };
      // Stepped circular chrome/cream plinth + cylindrical chrome stand pole (matching atriumStorefronts.js)
      addCyl(0.24, 0.26, 0.034, 0, 0.017, chrome, 14);
      addCyl(0.18, 0.19, 0.024, 0, 0.046, mat(0xf6efe4), 14);
      addCyl(0.022, 0.022, 0.14, 0, 0.12, chrome, 8);
      // Shoes + legs
      for (const sx of [-0.095, 0.095]) {
        part(0.115, 0.068, 0.21, sx, 0.092, shoeMat, 0, 0.04);
        part(0.105, 0.72, 0.115, sx, 0.48, skin);
      }
      part(0.36, 0.2, 0.22, 0, 0.92, outfit); // hips
      part(0.38, 0.04, 0.23, 0, 1.02, shoeMat); // waist belt
      part(0.42, 0.54, 0.24, 0, 1.30, outfit); // torso
      addCyl(0.052, 0.058, 0.11, 0, 1.62, skin, 8); // cylindrical neck
      part(0.095, 0.58, 0.10, -0.28, 1.28, skin, 0.1); // left arm, hanging
      if (point) { // the right arm raised, pointing out at the walkway
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.095, 0.10), skin); // (reaches ~10 cm past the collider)
        arm.position.set(0.41, 1.48, 0);
        arm.rotation.z = 0.25;
        g.add(arm);
      } else part(0.095, 0.58, 0.10, 0.28, 1.28, skin, -0.1);
      if (!headless) {
        const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), skin);
        head.position.set(0, 1.81, 0);
        head.scale.set(0.92, 1.12, 0.98);
        head.rotation.z = tilt;
        g.add(head);
      }
      g.name = 'mannequin';
      kit.group.add(g);
      return g;
    };
    figure(M.x0 + 0.4, (M.z0 + M.z1) / 2, -Math.PI / 2, { outfit: clothes[0], tilt: 0.35, point: true }); // head cocked, pointing out at you
    figure((M.x0 + M.x1) / 2, (M.z0 + M.z1) / 2, Math.PI, { outfit: clothes[1] }); // facing the wall
    figure(M.x1 - 0.4, (M.z0 + M.z1) / 2, -0.4, { outfit: clothes[2], headless: true });
    // Rounded severed head resting on the floor in front
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), skin);
    head.scale.set(0.92, 1.12, 0.98);
    head.position.set(M.x1 - 0.55, y(0.27), M.z1 + 0.35);
    head.rotation.set(0.4, 0.8, Math.PI / 2);
    head.name = 'mannequin_head';
    kit.group.add(head);
    sign('NEW SEASON · SAME SHOPPERS', { x: (M.x0 + M.x1) / 2, y: y(2.25), z: layout.hallway.minZ + 0.02, width: 2.0, height: 0.32, facing: 1, background: '#2a1838', color: '#ff9ec7', style: 'boutique', font: 'hoffmanSub' });
    parts.mannequins = { collider: [M.x0, M.z0, M.x1, M.z1] };
  }

  return {
    parts,
    update(dt: number) {
      if (!atmosphere.ambient.enabled) return; // (Graphics > Dust and flickering lights off: the screens hold still)
      for (const tick of ticking) tick(dt);
    },
    reset() {
      for (const r of resets) r();
    },
  };
}
