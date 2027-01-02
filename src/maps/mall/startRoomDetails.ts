// Parker's Office Supply (Est. 1974): an independently operated stationery & business-machine store
// undergoing a multi-week liquidation. Decoration only: no colliders, interactables or spawn changes.
// Positions in buildStartRoomDetails are relative to the room's centre X / front Z. All printed signs,
// packaging, cartons, receipts, register LED, and employee notes pack with exact aspect ratios into one
// compact 1024x768 CanvasAtlas (1 draw call), and static boxes merge by shared material for performance neutrality.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { startRoomLighting } from '../../config/environment.ts';
import { drawType } from '../../world/typeKit.ts';
import { atlasQuad } from '../../world/canvasAtlas.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import { seededRandom } from '../../world/textures.ts';

type StartRoomMapKit = ReturnType<typeof createMapKit>;
export interface StartRoomRect { minX: number; maxX: number; minZ: number; maxZ: number; height: number; }
export interface ExactAtlasCell {
  name: string;
  w: number;
  h: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}
export interface ExactAtlas {
  texture: THREE.CanvasTexture;
  width: number;
  height: number;
  uv: (i: number) => [number, number, number, number];
}
export interface StartRoomMaterials {
  carpet: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  laminate: THREE.MeshStandardMaterial;
}

// Shared palette for Parker's Office Supply (distinct from mall pastels, liquidation neon, and brands).
const PARKER = {
  burgundy: '#5c222e',
  burgundyDark: '#3f151e',
  mustard: '#c89632',
  gold: '#e0b85c',
  ivory: '#efe5cf',
  walnut: '#6f4b2b',
  walnutDark: '#472e19',
  ink: '#2a1d19',
};

/** Draws the Parker's Office Supply fountain-nib & ledger shield emblem centred at (cx, cy). */
export function drawParkerCrest(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, { fg = PARKER.gold, bg = PARKER.burgundyDark, accent = PARKER.ivory } = {}): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = bg;
  ctx.strokeStyle = fg;
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath();
  ctx.roundRect(-r, -r, r * 2, r * 2, r * 0.24);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(224,184,92,0.32)';
  ctx.lineWidth = Math.max(1, r * 0.045);
  for (let i = -2; i <= 2; i++) {
    const ly = i * r * 0.26;
    ctx.beginPath();
    ctx.moveTo(-r * 0.68, ly);
    ctx.lineTo(r * 0.68, ly);
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.72);
  ctx.lineTo(r * 0.42, r * 0.02);
  ctx.lineTo(r * 0.24, r * 0.64);
  ctx.lineTo(-r * 0.24, r * 0.64);
  ctx.lineTo(-r * 0.42, r * 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.fillRect(-r * 0.035, -r * 0.72, r * 0.07, r * 0.56);
  ctx.beginPath();
  ctx.arc(0, -r * 0.06, r * 0.11, 0, Math.PI * 2);
  ctx.fill();
  drawType(ctx, 'P', 0, r * 0.06, { role: 'slab', size: Math.round(r * 1.08), fill: accent, shadow: { color: 'rgba(0,0,0,0.45)', dx: 0.04, dy: 0.05 } });
  ctx.restore();
}

/** Shelf-packs explicit (w, h) cells into a compact power-of-two/tight canvas with zero aspect distortion. */
export function packExactAtlas(cells: ExactAtlasCell[], { width = 1024, padding = 4 } = {}): ExactAtlas {
  const slots: { x: number; y: number; w: number; h: number }[] = [];
  let x = 0, y = 0, rowH = 0;
  for (const cell of cells) {
    const w = Math.min(width, Math.max(16, Math.round(cell.w)));
    const h = Math.max(16, Math.round(cell.h));
    if (x + w > width) {
      x = 0;
      y += rowH + padding;
      rowH = 0;
    }
    slots.push({ x, y, w, h });
    x += w + padding;
    if (h > rowH) rowH = h;
  }
  const height = Math.max(32, y + rowH);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  cells.forEach((cell, i) => {
    const s = slots[i];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.beginPath();
    ctx.rect(0, 0, s.w, s.h);
    ctx.clip();
    cell.draw(ctx, s.w, s.h);
    ctx.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return {
    texture,
    width,
    height,
    uv: (i) => {
      const s = slots[i];
      return [s.x / width, 1 - (s.y + s.h) / height, (s.x + s.w) / width, 1 - s.y / height];
    },
  };
}

function makeRepeatingTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Commercial 1986 low-pile office carpet tiles (4x4 50cm tiles per 2m repeat) in warm faded oatmeal-taupe. */
function makeCarpetTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(1974);
  const tiles = 4;
  const step = size / tiles;

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * step;
      const y0 = ty * step;
      const replacement = tx === 2 && ty === 1;
      const baseL = replacement ? 186 : 172 + Math.round((rand() - 0.5) * 10);
      const r = baseL;
      const g = Math.round(baseL * 0.92);
      const b = Math.round(baseL * 0.79);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x0, y0, step, step);

      const horiz = (tx + ty) % 2 === 0;
      for (let i = 0; i < step; i += 4) {
        const dark = (i / 4) % 2 === 0;
        ctx.fillStyle = dark ? 'rgba(54,42,30,0.065)' : 'rgba(255,248,232,0.045)';
        if (horiz) ctx.fillRect(x0, y0 + i, step, 2);
        else ctx.fillRect(x0 + i, y0, 2, step);
      }

      for (let f = 0; f < 44; f++) {
        const fx = x0 + 3 + rand() * (step - 6);
        const fy = y0 + 3 + rand() * (step - 6);
        ctx.fillStyle = rand() > 0.48 ? 'rgba(72,44,36,0.075)' : 'rgba(244,234,210,0.065)';
        ctx.fillRect(fx, fy, horiz ? 5 : 2, horiz ? 2 : 5);
      }

      ctx.strokeStyle = 'rgba(42,32,24,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 1, y0 + 1, step - 2, step - 2);
      ctx.strokeStyle = 'rgba(255,248,235,0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 2.5, y0 + 2.5, step - 5, step - 5);
    }
  }
  return makeRepeatingTexture(canvas);
}

/** Suspended 2'x4' commercial acoustic drop-ceiling panels with aluminum T-bar grid and mismatched replacement tiles. */
function makeCeilingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(1986);
  const cols = 4; // 1m wide per 4m repeat
  const rows = 8; // 0.5m deep per 4m repeat
  const cw = size / cols;
  const rh = size / rows;

  ctx.fillStyle = '#a4a096';
  ctx.fillRect(0, 0, size, size);

  for (let ry = 0; ry < rows; ry++) {
    for (let cx = 0; cx < cols; cx++) {
      const x0 = cx * cw + 3;
      const y0 = ry * rh + 2;
      const w = cw - 6;
      const h = rh - 4;
      const fresh = (cx === 1 && ry === 2) || (cx === 3 && ry === 5) || (cx === 0 && ry === 6);
      const aged = !fresh && ((cx + ry * 3) % 7 === 0);
      ctx.fillStyle = fresh ? '#ece8dc' : aged ? '#d5ccb6' : '#e0d8c4';
      ctx.fillRect(x0, y0, w, h);

      ctx.strokeStyle = 'rgba(60,54,44,0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);

      ctx.fillStyle = 'rgba(85,78,65,0.12)';
      for (let p = 0; p < 18; p++) {
        ctx.fillRect(x0 + 4 + rand() * (w - 8), y0 + 4 + rand() * (h - 8), 1.5 + rand() * 2, 1.5);
      }

      if (aged && cx === 2) {
        const g = ctx.createRadialGradient(x0 + w * 0.65, y0 + h * 0.55, 2, x0 + w * 0.65, y0 + h * 0.55, h * 0.65);
        g.addColorStop(0, 'rgba(138,112,76,0.22)');
        g.addColorStop(0.65, 'rgba(138,112,76,0.09)');
        g.addColorStop(1, 'rgba(138,112,76,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, w, h);
      }
    }
  }
  return makeRepeatingTexture(canvas);
}

/** Printed 1970s/80s walnut woodgrain Formica laminate for retail counters, shelving trim, and frames. */
function makeWalnutLaminateTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(412);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, '#734a29');
  grad.addColorStop(0.35, '#865832');
  grad.addColorStop(0.7, '#674122');
  grad.addColorStop(1, '#734a29');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * size;
    const amp = 4 + rand() * 9;
    const freq = (1 + Math.floor(rand() * 2)) * (Math.PI * 2 / size);
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(40,22,10,0.30)' : i % 3 === 1 ? 'rgba(170,122,74,0.16)' : 'rgba(54,31,15,0.19)';
    ctx.lineWidth = 1.5 + rand() * 2.5;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(35,20,10,0.14)';
  for (let i = 0; i < 90; i++) ctx.fillRect(rand() * size, rand() * size, 6 + rand() * 14, 1);
  return makeRepeatingTexture(canvas);
}

/**
 * Creates the minimal 3-texture localized material set for Parker's Office Supply (owned & disposed by kit.dispose()).
 * Walls & steel shelving stay untextured kit.mat() so they keep free baked floor-grounding in staticBatch.js and share 1 draw call.
 */
export function createStartRoomMaterials(_kit?: StartRoomMapKit): StartRoomMaterials {
  const carpet = new THREE.MeshStandardMaterial({
    map: makeCarpetTexture(),
    roughness: 0.92,
    metalness: 0.0,
  });
  const ceiling = new THREE.MeshStandardMaterial({
    map: makeCeilingTexture(),
    roughness: 0.92,
    metalness: 0.0,
  });
  const laminate = new THREE.MeshStandardMaterial({
    map: makeWalnutLaminateTexture(),
    roughness: 0.58,
    metalness: 0.03,
  });
  return { carpet, ceiling, laminate };
}

// ---- Unified Start Room Print & Packaging Atlas (exact-aspect packed into <= 1024x768, 1 draw call) ----

function drawMaskingTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, angle = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(232,217,174,0.88)';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = 'rgba(255,248,225,0.28)';
  ctx.fillRect(-w / 2, -h / 2, w, h * 0.25);
  ctx.restore();
}

function drawHazardStripes(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gap = 12): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#ffe500';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#151518';
  for (let sx = x - h; sx < x + w + h; sx += gap * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + gap, y);
    ctx.lineTo(sx + gap - h * 0.7, y + h);
    ctx.lineTo(sx - h * 0.7, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function buildStartRoomPrintAtlas(): { atlas: ExactAtlas; index: Record<string, number> } {
  const cells: ExactAtlasCell[] = [
    // SOURCE 1 (Original Retailer) — Permanent back-wall department header (5.20 x 0.68 -> 768x100 exact aspect)
    {
      name: 'parkerBackHeader',
      w: 768,
      h: 100,
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#622330');
        g.addColorStop(0.5, PARKER.burgundy);
        g.addColorStop(1, '#441620');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,245,220,0.06)';
        ctx.fillRect(0, 0, w, h * 0.16);
        ctx.strokeStyle = PARKER.gold;
        ctx.lineWidth = 3;
        ctx.strokeRect(7, 6, w - 14, h - 12);
        ctx.strokeStyle = 'rgba(224,184,92,0.55)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(13, 12, w - 26, h - 24);
        drawParkerCrest(ctx, h * 0.62, h * 0.5, h * 0.31);
        drawParkerCrest(ctx, w - h * 0.62, h * 0.5, h * 0.31);
        drawType(ctx, "PARKER'S OFFICE SUPPLY", w * 0.5, h * 0.41, {
          role: 'slab', size: Math.round(h * 0.44), maxWidth: w * 0.74, fill: ['#fff6e0', PARKER.ivory],
          shadow: { color: 'rgba(20,6,10,0.65)', dx: 0.03, dy: 0.05 },
        });
        drawType(ctx, 'STATIONERY  ·  FILING  ·  BUSINESS MACHINES  ·  EST. 1974', w * 0.5, h * 0.76, {
          role: 'hoffmanSub', size: Math.round(h * 0.18), maxWidth: w * 0.72, fill: PARKER.gold,
        });
      },
    },
    // Register green LED screen (0.32 x 0.11 -> 240x82) — merged into atlas to save a draw call & texture
    {
      name: 'registerLed',
      w: 240,
      h: 82,
      draw(ctx, w, h) {
        ctx.fillStyle = '#14261f';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#384640';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        drawType(ctx, '888.88', w * 0.5, h * 0.52, { role: 'readout', size: Math.round(h * 0.58), fill: 'rgba(140,220,160,0.08)' });
        drawType(ctx, '0.00', w * 0.5, h * 0.52, { role: 'readout', size: Math.round(h * 0.58), fill: '#a9f0a4', glow: { color: '#70e088', blur: 0.2 } });
      },
    },
    // SOURCE 2 (Liquidation Company) — Crooked vinyl clearance banner over Parker's header (3.92 x 0.72 -> 640x118 exact)
    {
      name: 'liqMainBanner',
      w: 640,
      h: 118,
      draw(ctx, w, h) {
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(0, 0, w, h);
        const sw = Math.round(w * 0.085);
        drawHazardStripes(ctx, 0, 0, sw, h, 9);
        drawHazardStripes(ctx, w - sw, 0, sw, h, 9);
        ctx.fillStyle = '#ffe600';
        ctx.fillRect(sw, 0, w - sw * 2, h * 0.21);
        ctx.fillRect(sw, h * 0.81, w - sw * 2, h * 0.19);
        drawType(ctx, 'APEX LIQUIDATION CO.  —  STORE CLOSING', w * 0.5, h * 0.11, {
          role: 'wayfinding', size: Math.round(h * 0.15), maxWidth: w * 0.76, fill: '#141418',
        });
        drawType(ctx, 'EVERYTHING MUST GO!', w * 0.5, h * 0.52, {
          role: 'clearance', size: Math.round(h * 0.52), maxWidth: w * 0.76, fill: '#ffffff',
          shadow: { color: '#690910', dx: 0.04, dy: 0.04 },
        });
        drawType(ctx, 'UP TO 70% OFF  ·  ALL FIXTURES FOR SALE', w * 0.5, h * 0.905, {
          role: 'wayfinding', size: Math.round(h * 0.145), maxWidth: w * 0.76, fill: '#141418',
        });
        for (const [gx, gy] of [[sw + 12, 12], [w - sw - 12, 12], [sw + 12, h - 12], [w - sw - 12, h - 12]]) {
          ctx.fillStyle = '#c89b3c';
          ctx.beginPath(); ctx.arc(gx, gy, 5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#241a12';
          ctx.beginPath(); ctx.arc(gx, gy, 2.5, 0, Math.PI * 2); ctx.fill();
        }
        drawMaskingTape(ctx, sw + 30, 7, 42, 12, -0.32);
      },
    },
    // SOURCE 2 (Liquidation Company) — Double-sided hanging ceiling clearance placard (1.62 x 0.40 -> 372x92 exact)
    {
      name: 'liqHangingPlacard',
      w: 372,
      h: 92,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(6, 6, w - 12, h * 0.62);
        ctx.fillStyle = '#ffe500';
        ctx.fillRect(6, h * 0.68, w - 12, h * 0.24);
        ctx.strokeStyle = '#141418';
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, w - 6, h - 6);
        drawType(ctx, 'FINAL DAYS  ·  70% OFF', w * 0.5, h * 0.38, { role: 'clearance', size: Math.round(h * 0.48), maxWidth: w * 0.88, fill: '#ffffff' });
        drawType(ctx, 'STORE CLOSING  —  FIXTURES FOR SALE', w * 0.5, h * 0.80, { role: 'wayfinding', size: Math.round(h * 0.17), maxWidth: w * 0.88, fill: '#141418' });
      },
    },
    // SOURCE 1 (Original Retailer) — Shelf top aisle rail (3.26 x 0.18 -> 768x44 exact aspect!)
    {
      name: 'parkerShelfHeader',
      w: 768,
      h: 44,
      draw(ctx, w, h) {
        ctx.fillStyle = PARKER.burgundy;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = PARKER.mustard;
        ctx.fillRect(0, h - 4, w, 4);
        ctx.fillRect(0, 0, w, 3);
        drawType(ctx, "PARKER'S  ·  PAPER  ·  BINDERS  ·  DESK SUPPLIES", w * 0.5, h * 0.50, {
          role: 'wayfinding', size: Math.round(h * 0.58), maxWidth: w * 0.92, fill: PARKER.ivory, tracking: 0.08,
        });
      },
    },
    // SOURCE 2 (Liquidation Company) — Counter front NO REFUNDS card (1.18 x 0.30 -> 244x62 exact)
    {
      name: 'liqCounterSign',
      w: 244,
      h: 62,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ffe500';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#141418';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(6, 6, w - 12, h * 0.55);
        drawType(ctx, 'ALL SALES FINAL', w * 0.5, h * 0.35, { role: 'clearance', size: Math.round(h * 0.46), maxWidth: w * 0.88, fill: '#ffffff' });
        drawType(ctx, 'NO REFUNDS  ·  NO EXCHANGES  ·  AS-IS', w * 0.5, h * 0.79, { role: 'wayfinding', size: Math.round(h * 0.21), maxWidth: w * 0.90, fill: '#141418' });
        drawMaskingTape(ctx, 16, 7, 24, 7, -0.45);
        drawMaskingTape(ctx, w - 16, 7, 24, 7, 0.45);
      },
    },
    // SOURCE 1 (Original Retailer) — Shelf price-channel rail (half-length 1.62 x 0.072 -> 640x28 exact aspect!)
    {
      name: 'parkerShelfStripA',
      w: 640,
      h: 28,
      draw(ctx, w, h) {
        ctx.fillStyle = '#474b48';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(0, 0, w, 2);
        for (const [frac, title, price] of [[0.06, '20LB BOND REAM', '$4.99'], [0.54, '3-RING BINDERS', '$2.49']] as const) {
          const tx = w * frac, tw = w * 0.38;
          ctx.fillStyle = '#f2e8cf';
          ctx.fillRect(tx, 3, tw, h - 6);
          ctx.fillStyle = PARKER.burgundy;
          ctx.fillRect(tx, 3, tw, 5);
          drawType(ctx, title, tx + tw * 0.39, h * 0.62, { role: 'official', size: 12, maxWidth: tw * 0.68, fill: '#2a201b' });
          drawType(ctx, price, tx + tw * 0.85, h * 0.62, { role: 'priceTag', size: 18, maxWidth: tw * 0.26, fill: PARKER.burgundy });
        }
      },
    },
    {
      name: 'parkerShelfStripB',
      w: 640,
      h: 28,
      draw(ctx, w, h) {
        ctx.fillStyle = '#474b48';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(0, 0, w, 2);
        for (const [frac, title, price] of [[0.06, 'MANILA FOLDERS', '$3.29'], [0.54, 'TYPEWRITER RIBBON', '$5.49']] as const) {
          const tx = w * frac, tw = w * 0.38;
          ctx.fillStyle = '#f2e8cf';
          ctx.fillRect(tx, 3, tw, h - 6);
          ctx.fillStyle = PARKER.burgundy;
          ctx.fillRect(tx, 3, tw, 5);
          drawType(ctx, title, tx + tw * 0.39, h * 0.62, { role: 'official', size: 12, maxWidth: tw * 0.68, fill: '#2a201b' });
          drawType(ctx, price, tx + tw * 0.85, h * 0.62, { role: 'priceTag', size: 18, maxWidth: tw * 0.26, fill: PARKER.burgundy });
        }
      },
    },
    // SOURCE 2 (Liquidation Company) — East slatwall liquidation header strip (1.85 x 0.22 -> 372x44 exact)
    {
      name: 'liqSlatHeader',
      w: 372,
      h: 44,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ffe500';
        ctx.fillRect(0, 0, w, h);
        drawHazardStripes(ctx, 0, 0, w * 0.08, h, 7);
        drawHazardStripes(ctx, w * 0.92, 0, w * 0.08, h, 7);
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(w * 0.08, 3, w * 0.84, h - 6);
        drawType(ctx, 'LIQUIDATION  ·  ALL HOOKS 99¢', w * 0.5, h * 0.52, { role: 'clearance', size: Math.round(h * 0.62), maxWidth: w * 0.78, fill: '#ffffff' });
      },
    },
    // SOURCE 1 + SOURCE 5 — Counter Charge Accounts plaque with taped CASH ONLY (0.62 x 0.31 -> 180x90 exact)
    {
      name: 'parkerChargePlaque',
      w: 180,
      h: 90,
      draw(ctx, w, h) {
        ctx.fillStyle = PARKER.ivory;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = PARKER.burgundy;
        ctx.fillRect(0, 0, w, h * 0.36);
        ctx.strokeStyle = PARKER.mustard;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        drawType(ctx, "PARKER'S CHARGE", w * 0.5, h * 0.19, { role: 'slab', size: 15, maxWidth: w * 0.86, fill: PARKER.ivory });
        drawType(ctx, 'ACCOUNTS WELCOME', w * 0.5, h * 0.55, { role: 'official', size: 13, maxWidth: w * 0.86, fill: '#5b4b42' });
        drawType(ctx, 'LOCAL BUSINESS BILLING', w * 0.5, h * 0.77, { role: 'hoffmanSub', size: 11, maxWidth: w * 0.84, fill: '#7c6a5c' });
        ctx.save();
        ctx.translate(w * 0.52, h * 0.67);
        ctx.rotate(-0.07);
        ctx.fillStyle = '#e7dab2';
        ctx.fillRect(-w * 0.44, -h * 0.21, w * 0.88, h * 0.42);
        ctx.strokeStyle = 'rgba(80,66,44,0.35)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-w * 0.44, -h * 0.21, w * 0.88, h * 0.42);
        drawType(ctx, 'CASH ONLY!', 0, 1, { role: 'marker', size: 22, maxWidth: w * 0.78, fill: '#1a1820' });
        ctx.restore();
      },
    },
    // SOURCE 1 + SOURCE 5 — Parker's framed store hours with employee Sharpie strike-through (0.62 x 0.48 -> 176x136 exact)
    {
      name: 'parkerHoursPlaque',
      w: 176,
      h: 136,
      draw(ctx, w, h) {
        ctx.fillStyle = PARKER.ivory;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = PARKER.burgundy;
        ctx.fillRect(0, 0, w, h * 0.28);
        ctx.strokeStyle = PARKER.mustard;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        drawType(ctx, 'STORE HOURS', w * 0.5, h * 0.15, { role: 'slab', size: 18, maxWidth: w * 0.84, fill: PARKER.ivory });
        drawType(ctx, "PARKER'S OFFICE SUPPLY", w * 0.5, h * 0.39, { role: 'wayfinding', size: 14, maxWidth: w * 0.84, fill: PARKER.burgundy });
        drawType(ctx, 'MON–SAT  9:30 – 9:00', w * 0.5, h * 0.56, { role: 'official', size: 13, maxWidth: w * 0.82, fill: '#4c3f37' });
        drawType(ctx, 'SUNDAY  12:00 – 6:00', w * 0.5, h * 0.70, { role: 'official', size: 13, maxWidth: w * 0.82, fill: '#4c3f37' });
        ctx.strokeStyle = '#18141c';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(w * 0.12, h * 0.55); ctx.lineTo(w * 0.88, h * 0.60); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w * 0.14, h * 0.70); ctx.lineTo(w * 0.86, h * 0.68); ctx.stroke();
        ctx.save();
        ctx.translate(w * 0.5, h * 0.84);
        ctx.rotate(-0.04);
        drawType(ctx, 'CLOSING SOON!', 0, 0, { role: 'marker', size: 18, maxWidth: w * 0.84, fill: '#b81d24' });
        ctx.restore();
      },
    },
    // SOURCE 1 — Staff Recognition board with missing photo sun-fade & leftover tape (0.66 x 0.84 -> 136x172 exact)
    {
      name: 'parkerEmpFrame',
      w: 136,
      h: 172,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ddd0b3';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = PARKER.burgundy;
        ctx.fillRect(6, 6, w - 12, h * 0.18);
        ctx.strokeStyle = PARKER.mustard;
        ctx.lineWidth = 2;
        ctx.strokeRect(6, 6, w - 12, h - 12);
        drawType(ctx, "PARKER'S", w * 0.5, h * 0.085, { role: 'slab', size: 12, maxWidth: w * 0.82, fill: PARKER.gold });
        drawType(ctx, 'STAFF RECOGNITION', w * 0.5, h * 0.155, { role: 'wayfinding', size: 9, maxWidth: w * 0.82, fill: PARKER.ivory });
        ctx.fillStyle = '#ece2c8';
        ctx.fillRect(w * 0.16, h * 0.25, w * 0.68, h * 0.54);
        ctx.strokeStyle = 'rgba(110,92,68,0.28)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(w * 0.16, h * 0.25, w * 0.68, h * 0.54);
        drawMaskingTape(ctx, w * 0.25, h * 0.26, w * 0.18, h * 0.045, -0.35);
        drawMaskingTape(ctx, w * 0.75, h * 0.26, w * 0.18, h * 0.045, 0.32);
        ctx.fillStyle = '#b98f3f';
        ctx.fillRect(w * 0.20, h * 0.84, w * 0.60, h * 0.085);
        drawType(ctx, '1985 · THANK YOU', w * 0.5, h * 0.885, { role: 'hoffmanSub', size: 8, maxWidth: w * 0.56, fill: '#2a1a0e' });
      },
    },
    // SOURCE 1 — Branded kraft paper shopping bag face (0.19 x 0.285 -> 112x168 exact)
    {
      name: 'parkerBagFace',
      w: 112,
      h: 168,
      draw(ctx, w, h) {
        ctx.fillStyle = '#c29c68';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(72,48,24,0.12)';
        ctx.fillRect(0, 0, w * 0.08, h);
        ctx.fillRect(w * 0.92, 0, w * 0.08, h);
        ctx.fillStyle = 'rgba(72,48,24,0.18)';
        ctx.fillRect(0, h * 0.86, w, 2);
        drawParkerCrest(ctx, w * 0.5, h * 0.30, w * 0.24);
        drawType(ctx, "PARKER'S", w * 0.5, h * 0.55, { role: 'slab', size: 19, maxWidth: w * 0.84, fill: PARKER.burgundyDark, shadow: false });
        drawType(ctx, 'OFFICE SUPPLY', w * 0.5, h * 0.67, { role: 'wayfinding', size: 13, maxWidth: w * 0.82, fill: PARKER.burgundy });
        ctx.strokeStyle = PARKER.burgundy;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.74); ctx.lineTo(w * 0.84, h * 0.74); ctx.stroke();
        drawType(ctx, 'SUNSET GALLERIA', w * 0.5, h * 0.81, { role: 'officialBody', size: 9, maxWidth: w * 0.82, fill: '#4e2a24' });
      },
    },
    // SOURCE 1 — Dot-matrix checkout receipt (0.19 x 0.50 -> 96x252 exact)
    {
      name: 'parkerReceipt',
      w: 96,
      h: 252,
      draw(ctx, w, h) {
        ctx.fillStyle = '#f8f3e6';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#241f1c';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let x = 0; x <= w; x += 6) ctx.lineTo(x + 3, (x / 6) % 2 === 0 ? 4 : 0);
        ctx.lineTo(w, 0);
        ctx.closePath();
        ctx.fill();
        const ink = '#2d2638';
        const lines: [string, number, number][] = [
          ["PARKER'S OFFICE", 700, 1.05],
          ['GALLERIA #104', 400, 0.82],
          ['04/18/86  REG 01', 400, 0.78],
          ['- - - - - - - -', 400, 0.72],
          ['LEGAL PAD   2.99', 400, 0.82],
          ['BOND REAM   4.99', 400, 0.82],
          ['STAPLES     1.49', 400, 0.82],
          ['LIQ -70%   -6.63', 400, 0.82],
          ['- - - - - - - -', 400, 0.72],
          ['TOTAL      $2.84', 700, 0.96],
          ['* FINAL SALE *', 700, 0.92],
          ['NO RETURNS', 700, 0.85],
        ];
        const rowH = (h - 36) / lines.length;
        lines.forEach(([txt, weight, scale], i) => {
          drawType(ctx, txt, w * 0.5, 14 + i * rowH, { role: 'led', size: Math.round(rowH * 0.86 * scale), weight, fill: ink, maxWidth: w * 0.90 });
        });
        ctx.fillStyle = ink;
        let bx = w * 0.14;
        for (const bw of [2, 1, 3, 1, 2, 3, 1, 2, 1, 3, 2, 1, 3, 2, 1]) {
          ctx.fillRect(bx, h - 20, bw, 14);
          bx += bw + 1.8;
        }
      },
    },
    // SOURCE 5 (Employee) — Yellow legal-pad liquidation clipboard sheet (0.19 x 0.285 -> 112x168 exact)
    {
      name: 'empClipboard',
      w: 112,
      h: 168,
      draw(ctx, w, h) {
        ctx.fillStyle = '#f8f0b6';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#8b3a2e';
        ctx.fillRect(0, 0, w, h * 0.08);
        ctx.strokeStyle = 'rgba(72,148,186,0.38)';
        ctx.lineWidth = 1;
        for (let ly = h * 0.16; ly < h; ly += h * 0.085) {
          ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(w, ly); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(204,58,58,0.55)';
        ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.08); ctx.lineTo(w * 0.16, h); ctx.stroke();
        const pen = '#142c66';
        ['WK 5 COUNT', 'BOND PAPER: 2', 'BINDERS: 2', 'RIBBONS: 1', 'SHELF $35', 'KEY -> DAVE'].forEach((line, i) => {
          ctx.save();
          ctx.translate(w * 0.20, h * (0.20 + i * 0.125));
          ctx.rotate(i % 2 ? -0.025 : 0.02);
          drawType(ctx, line, 0, 0, { role: i === 0 ? 'marker' : 'note', size: i === 0 ? 15 : 14, fill: pen, align: 'left', maxWidth: w * 0.76 });
          ctx.restore();
        });
      },
    },
    // SOURCE 2 — Harsh 70% OFF starburst sticker (0.68 x 0.36 -> 160x85 exact)
    {
      name: 'liqSticker70',
      w: 160,
      h: 85,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ffe500';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(5, 5, w - 10, h - 10);
        drawType(ctx, '70% OFF', w * 0.5, h * 0.44, { role: 'clearance', size: 44, maxWidth: w * 0.82, fill: '#ffe500' });
        drawType(ctx, 'ENTIRE DEPARTMENT', w * 0.5, h * 0.81, { role: 'wayfinding', size: 13, maxWidth: w * 0.84, fill: '#ffffff' });
        ctx.fillStyle = '#f5f0e0';
        ctx.beginPath(); ctx.moveTo(w - 22, 0); ctx.lineTo(w, 0); ctx.lineTo(w, 22); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath(); ctx.moveTo(w - 22, 0); ctx.lineTo(w - 17, 19); ctx.lineTo(w, 22); ctx.closePath(); ctx.fill();
      },
    },
    // SOURCE 2 — Shelf markdown tags (0.30 x 0.12 -> 108x44 exact)
    {
      name: 'liqTag99',
      w: 108,
      h: 44,
      draw(ctx, w, h) {
        ctx.fillStyle = '#ffe600';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#141418';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        drawType(ctx, '99¢', w * 0.5, h * 0.54, { role: 'priceTag', size: 34, maxWidth: w * 0.84, fill: '#141418' });
      },
    },
    {
      name: 'liqTagSold',
      w: 108,
      h: 44,
      draw(ctx, w, h) {
        ctx.fillStyle = '#d11c24';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 3;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        drawType(ctx, 'SOLD', w * 0.5, h * 0.54, { role: 'clearance', size: 28, maxWidth: w * 0.84, fill: '#ffffff' });
      },
    },
    // SOURCE 3 (Product Manufacturers) — KLEER-COPY 20lb Bond Ream Paper (0.30 x 0.10 -> 160x54 exact)
    {
      name: 'mfgKleerCopy',
      w: 160,
      h: 54,
      draw(ctx, w, h) {
        ctx.fillStyle = '#f4f6f8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1b4f9c';
        ctx.fillRect(0, 0, w, h * 0.46);
        ctx.fillStyle = '#2d82d6';
        ctx.fillRect(0, h * 0.46, w, h * 0.10);
        drawType(ctx, 'KLEER-COPY', w * 0.5, h * 0.25, { role: 'industrial', size: 20, maxWidth: w * 0.88, fill: '#ffffff', shadow: false });
        drawType(ctx, '20 LB BOND · 500 SHEETS', w * 0.5, h * 0.78, { role: 'wayfinding', size: 12, maxWidth: w * 0.90, fill: '#1b365d' });
      },
    },
    // SOURCE 3 — ROYALTON Typewriter Ribbon Box (0.24 x 0.20 -> 124x104 exact)
    {
      name: 'mfgRoyalton',
      w: 124,
      h: 104,
      draw(ctx, w, h) {
        ctx.fillStyle = '#1e5238';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f3ebd4';
        ctx.fillRect(6, h * 0.36, w - 12, h * 0.54);
        ctx.strokeStyle = '#d4b464';
        ctx.lineWidth = 2;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        drawType(ctx, 'ROYALTON', w * 0.5, h * 0.20, { role: 'hoffmanBrand', size: 18, maxWidth: w * 0.84, fill: '#f3ebd4' });
        drawType(ctx, 'RIBBON', w * 0.5, h * 0.55, { role: 'official', size: 19, maxWidth: w * 0.78, fill: '#1e5238' });
        drawType(ctx, 'MODEL 400', w * 0.5, h * 0.78, { role: 'typewriter', size: 12, maxWidth: w * 0.78, fill: '#47574c' });
      },
    },
    // SOURCE 3 — ACME-GRIP Heavy Duty Staples (0.24 x 0.21 -> 120x105 exact)
    {
      name: 'mfgAcmeGrip',
      w: 120,
      h: 105,
      draw(ctx, w, h) {
        ctx.fillStyle = '#1b1d22';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#c92a2a';
        ctx.fillRect(0, 0, w, h * 0.52);
        ctx.fillStyle = '#d2d7dc';
        ctx.fillRect(0, h * 0.52, w, h * 0.08);
        drawType(ctx, 'ACME-GRIP', w * 0.5, h * 0.27, { role: 'martBrand', size: 22, maxWidth: w * 0.88, fill: '#ffffff' });
        drawType(ctx, 'STAPLES 5000', w * 0.5, h * 0.78, { role: 'wayfinding', size: 18, maxWidth: w * 0.86, fill: '#f2f4f6' });
      },
    },
    // SOURCE 3 — DATA-TEK 5.25" Floppy Diskettes (0.22 x 0.22 -> 108x108 exact)
    {
      name: 'mfgDataTek',
      w: 108,
      h: 108,
      draw(ctx, w, h) {
        ctx.fillStyle = '#252830';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#eb6b1e';
        ctx.fillRect(0, 0, w, h * 0.34);
        ctx.fillStyle = '#ffb347';
        ctx.fillRect(0, h * 0.34, w, h * 0.08);
        drawType(ctx, 'DATA-TEK', w * 0.5, h * 0.18, { role: 'hifi', size: 16, maxWidth: w * 0.88, fill: '#ffffff' });
        ctx.fillStyle = '#14161a';
        ctx.fillRect(w * 0.26, h * 0.48, w * 0.48, h * 0.36);
        ctx.fillStyle = '#e8ecf0';
        ctx.fillRect(w * 0.32, h * 0.51, w * 0.36, h * 0.10);
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.70, h * 0.06, 0, Math.PI * 2); ctx.fill();
        drawType(ctx, '5.25" DS/DD', w * 0.5, h * 0.92, { role: 'led', size: 13, maxWidth: w * 0.88, fill: '#ffb347' });
      },
    },
    // SOURCE 3 — Shipping Cartons (156x156 each, exact square aspect)
    {
      name: 'mfgCartonKleer',
      w: 156,
      h: 156,
      draw(ctx, w, h) {
        ctx.fillStyle = '#be9057';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(65,42,18,0.08)';
        for (let y = 0; y < h; y += 7) ctx.fillRect(0, y, w, 2);
        ctx.strokeStyle = '#183a6e';
        ctx.lineWidth = 3.5;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#183a6e';
        ctx.fillRect(8, 8, w - 16, h * 0.24);
        drawType(ctx, 'KLEER-COPY MILL', w * 0.5, h * 0.20, { role: 'stencil', size: 19, maxWidth: w * 0.82, fill: '#e8d7b6' });
        drawType(ctx, '10 REAMS · 20LB BOND', w * 0.5, h * 0.45, { role: 'wayfinding', size: 15, maxWidth: w * 0.82, fill: '#221c16' });
        drawType(ctx, '↑↑ THIS SIDE UP ↑↑', w * 0.5, h * 0.63, { role: 'stencil', size: 13, maxWidth: w * 0.78, fill: '#2a221a' });
        ctx.fillStyle = '#f2ead4';
        ctx.fillRect(w * 0.12, h * 0.73, w * 0.46, h * 0.17);
        drawType(ctx, 'LOT 86-412 · #104', w * 0.35, h * 0.82, { role: 'typewriter', size: 9, maxWidth: w * 0.42, fill: '#221c16' });
        ctx.save();
        ctx.translate(w * 0.76, h * 0.81);
        ctx.rotate(0.12);
        ctx.fillStyle = '#ff6a1a';
        ctx.fillRect(-w * 0.14, -h * 0.07, w * 0.28, h * 0.14);
        drawType(ctx, 'CLEAR', 0, 0, { role: 'clearance', size: 13, maxWidth: w * 0.24, fill: '#141418' });
        ctx.restore();
      },
    },
    {
      name: 'mfgCartonRoyalton',
      w: 156,
      h: 156,
      draw(ctx, w, h) {
        ctx.fillStyle = '#a87d48';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(54,36,16,0.09)';
        for (let y = 0; y < h; y += 7) ctx.fillRect(0, y, w, 2);
        ctx.strokeStyle = '#1e422e';
        ctx.lineWidth = 3;
        ctx.strokeRect(10, 10, w - 20, h - 20);
        drawType(ctx, 'ROYALTON', w * 0.5, h * 0.26, { role: 'hoffmanBrand', size: 22, maxWidth: w * 0.80, fill: '#1b3b29' });
        drawType(ctx, 'BUSINESS MACHINES', w * 0.5, h * 0.40, { role: 'wayfinding', size: 12, maxWidth: w * 0.80, fill: '#1b3b29' });
        ctx.fillStyle = '#8b2424';
        ctx.fillRect(w * 0.18, h * 0.49, w * 0.64, h * 0.13);
        drawType(ctx, 'FRAGILE · HANDLE WITH CARE', w * 0.5, h * 0.555, { role: 'wayfinding', size: 11, maxWidth: w * 0.60, fill: '#f0e4cc' });
        ctx.save();
        ctx.translate(w * 0.5, h * 0.79);
        ctx.rotate(-0.08);
        drawType(ctx, 'EMPTY — FLATTEN', 0, 0, { role: 'marker', size: 18, maxWidth: w * 0.82, fill: '#18161a' });
        ctx.restore();
      },
    },
    {
      name: 'mfgCartonAcme',
      w: 156,
      h: 156,
      draw(ctx, w, h) {
        ctx.fillStyle = '#d3bc92';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#222834';
        ctx.fillRect(0, h * 0.08, w, h * 0.22);
        drawType(ctx, 'ACME-GRIP', w * 0.5, h * 0.19, { role: 'martBrand', size: 22, maxWidth: w * 0.86, fill: '#f4f0e4' });
        drawType(ctx, '24 BOXES · #AG-50', w * 0.5, h * 0.44, { role: 'stencil', size: 15, maxWidth: w * 0.84, fill: '#2a221c' });
        ctx.fillStyle = PARKER.ivory;
        ctx.fillRect(w * 0.14, h * 0.60, w * 0.72, h * 0.26);
        ctx.strokeStyle = PARKER.burgundy;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(w * 0.14, h * 0.60, w * 0.72, h * 0.26);
        drawType(ctx, "PARKER'S #104", w * 0.5, h * 0.69, { role: 'slab', size: 12, maxWidth: w * 0.66, fill: PARKER.burgundy, shadow: false });
        drawType(ctx, "REC'D 03/86", w * 0.5, h * 0.80, { role: 'typewriter', size: 10, maxWidth: w * 0.66, fill: '#3c2a24' });
      },
    },
    // SOURCE 3 — Hanging blister-pack card for slatwall hooks (0.17 x 0.25 -> 88x130 exact)
    {
      name: 'mfgBlisterCard',
      w: 88,
      h: 130,
      draw(ctx, w, h) {
        ctx.fillStyle = '#f2efe6';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1d6f7a';
        ctx.fillRect(0, 0, w, h * 0.32);
        ctx.fillStyle = '#242424';
        ctx.fillRect(w * 0.34, h * 0.06, w * 0.32, h * 0.05);
        drawType(ctx, 'OFFICE', w * 0.5, h * 0.22, { role: 'wayfinding', size: 13, maxWidth: w * 0.86, fill: '#ffe57a' });
        ctx.fillStyle = 'rgba(180,218,228,0.45)';
        ctx.strokeStyle = 'rgba(40,68,78,0.4)';
        ctx.lineWidth = 2;
        ctx.fillRect(w * 0.16, h * 0.38, w * 0.68, h * 0.44);
        ctx.strokeRect(w * 0.16, h * 0.38, w * 0.68, h * 0.44);
        ctx.fillStyle = '#c83e32';
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.60, w * 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2efe6';
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.60, w * 0.10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffe500';
        ctx.beginPath(); ctx.arc(w * 0.78, h * 0.88, w * 0.17, 0, Math.PI * 2); ctx.fill();
        drawType(ctx, '99¢', w * 0.78, h * 0.89, { role: 'priceTag', size: 11, fill: '#141418' });
      },
    },
    // SOURCE 5 (Employee) — Torn index card taped to shelving ("SHELF UNIT $35 OBO") (0.42 x 0.26 -> 152x94 exact)
    {
      name: 'empFixtureNote',
      w: 152,
      h: 94,
      draw(ctx, w, h) {
        ctx.fillStyle = '#f4ebd4';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(100,145,190,0.32)';
        ctx.lineWidth = 1.5;
        for (let y = h * 0.26; y < h; y += h * 0.16) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
        drawMaskingTape(ctx, w * 0.5, 6, w * 0.34, 11, -0.04);
        drawType(ctx, 'SHELF UNIT', w * 0.5, h * 0.32, { role: 'marker', size: 20, maxWidth: w * 0.86, fill: '#191820' });
        drawType(ctx, '$60   $35 OBO', w * 0.5, h * 0.60, { role: 'marker', size: 21, maxWidth: w * 0.86, fill: '#b51d24' });
        ctx.strokeStyle = '#191820';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.58); ctx.lineTo(w * 0.39, h * 0.63); ctx.stroke();
        drawType(ctx, 'ASK CASHIER', w * 0.5, h * 0.84, { role: 'note', size: 15, maxWidth: w * 0.84, fill: '#1f3668' });
      },
    },
    // SOURCE 5 (Employee) — Crooked sticky note on empty slatwall (0.30 x 0.22 -> 124x92 exact)
    {
      name: 'empSlatNote',
      w: 124,
      h: 92,
      draw(ctx, w, h) {
        ctx.fillStyle = '#fae87a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, 0, w, h * 0.14);
        drawMaskingTape(ctx, w * 0.5, 6, w * 0.38, 10, 0.06);
        drawType(ctx, 'ALL GONE', w * 0.5, h * 0.42, { role: 'marker', size: 21, maxWidth: w * 0.86, fill: '#1b1b22' });
        drawType(ctx, 'CHECK BACK RM', w * 0.5, h * 0.74, { role: 'note', size: 17, maxWidth: w * 0.88, fill: '#22335c' });
      },
    },
  ];

  const atlas = packExactAtlas(cells, { width: 1024, padding: 4 });
  const index = Object.fromEntries(cells.map((c, i) => [c.name, i]));
  return { atlas, index };
}

export function buildStartRoomDetails(kit: StartRoomMapKit, room: StartRoomRect, mats: StartRoomMaterials | null = null): THREE.Group {
  const details = new THREE.Group();
  details.name = 'start_room_details';
  kit.group.add(details);
  const cx = (room.minX + room.maxX) / 2;
  const front = room.minZ;
  const boxes: THREE.Mesh[] = [];

  // Keep untextured detail materials on kit.mat(color) default roughness/metalness so staticBatch merges them
  // into a single shared vertex-coloured draw call!
  const material = (color: number, options?: THREE.MeshStandardMaterialParameters) => kit.mat(color, options);
  const walnut = mats?.laminate ?? material(0x6e4827);
  const walnutTrim = material(0x472e19);
  const pine = material(0xb38a56);
  const dark = material(0x2d3034);
  const metal = material(0x757d80);
  const beigePlastic = material(0xdcd3b8); // slightly yellowed 1986 ABS plastic
  const cream = material(0xede4ce);
  const burgundy = material(0x5c222e);
  const red = material(0xc4312d);
  const mustard = material(0xc89632);
  const dust = material(0xb4a790);
  const tape = material(0xd2bd84);
  const blotterGreen = material(0x304a3c);

  function box(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material): THREE.Mesh {
    const mesh = kit.box(cx + x0, y0, front + z0, cx + x1, y1, front + z1, mat, { collide: false, name });
    details.add(mesh);
    boxes.push(mesh);
    return mesh;
  }

  // Single-draw-call exact-aspect atlas quad accumulator (all printed decals, labels, packaging, receipts, employee notes).
  const { atlas, index } = buildStartRoomPrintAtlas();
  const printGeos: THREE.BufferGeometry[] = [];
  function decal(cellName: string, x: number, y: number, z: number, width: number, height: number, facing: number | 'x+' | 'x-' | 'floor', { rotX = 0, rotY = 0, rotZ = 0 } = {}): void {
    const g = atlasQuad(width, height, atlas.uv(index[cellName]));
    const pose = new THREE.Object3D();
    pose.position.set(cx + x, y, front + z);
    if (facing === -1) pose.rotation.y = Math.PI;
    else if (facing === 'x+') pose.rotation.y = Math.PI / 2;
    else if (facing === 'x-') pose.rotation.y = -Math.PI / 2;
    else if (facing === 'floor') pose.rotation.x = -Math.PI / 2;
    if (rotX) pose.rotation.x += rotX;
    if (rotY) pose.rotation.y += rotY;
    if (rotZ) pose.rotation.z += rotZ;
    pose.updateMatrix();
    g.applyMatrix4(pose.matrix);
    printGeos.push(g);
  }

  // --- 1. Checkout counter: used by an actual cashier; right 1.8m (x > -2.8) stays clear for vaulting ---
  box('counter_blotter', -4.16, 1.021, 7.62, -3.02, 1.027, 8.38, blotterGreen);
  box('register_drawer', -4.03, 1.027, 7.75, -3.43, 1.15, 8.22, dark);
  box('register_body', -3.98, 1.15, 7.83, -3.48, 1.43, 8.19, beigePlastic);
  box('register_display', -3.93, 1.44, 8.02, -3.53, 1.62, 8.14, dark);
  decal('registerLed', -3.73, 1.53, 8.008, 0.32, 0.11, -1);
  box('register_keypad', -3.93, 1.43, 7.82, -3.53, 1.45, 7.99, metal);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    const kx = -3.90 + col * 0.09, kz = 7.83 + row * 0.05;
    box('register_key', kx, 1.45, kz, kx + 0.055, 1.465, kz + 0.032, row === 2 && col === 3 ? red : cream);
  }
  box('receipt_top', -4.01, 1.027, 7.55, -3.82, 1.037, 7.75, cream);
  decal('parkerReceipt', -3.915, 0.76, 7.535, 0.19, 0.50, -1);

  for (const [bx, bz] of [[-3.34, 7.90], [-3.28, 8.23]]) {
    box('shopping_bag', bx, 1.027, bz, bx + 0.20, 1.32, bz + 0.19, pine);
    for (const hx of [bx + 0.04, bx + 0.15]) box('bag_handle', hx, 1.32, bz + 0.08, hx + 0.015, 1.425, bz + 0.10, tape);
    box('bag_handle', bx + 0.04, 1.41, bz + 0.08, bx + 0.165, 1.425, bz + 0.10, tape);
    decal('parkerBagFace', bx + 0.10, 1.174, bz - 0.008, 0.19, 0.285, -1);
  }

  box('cashier_pen_mug', -3.14, 1.027, 7.68, -3.05, 1.125, 7.77, burgundy);
  box('cashier_pen_a', -3.12, 1.12, 7.71, -3.105, 1.205, 7.725, mustard).rotation.z = 0.14;
  box('cashier_pen_b', -3.085, 1.12, 7.72, -3.07, 1.195, 7.735, cream).rotation.z = -0.18;
  box('cashier_tape_disp', -3.32, 1.027, 7.64, -3.19, 1.085, 7.72, dark);
  box('cashier_tape_roll', -3.27, 1.055, 7.655, -3.21, 1.095, 7.705, tape);

  box('inventory_clipboard', -4.14, 1.027, 8.05, -3.90, 1.038, 8.40, walnutTrim);
  box('clipboard_clip', -4.05, 1.038, 8.06, -3.99, 1.052, 8.095, metal);
  decal('empClipboard', -4.02, 1.044, 8.235, 0.19, 0.285, 'floor', { rotZ: -0.10 });

  // Customer-facing counter front signs: 2.3 cm proud of vertical slats (7.575) — zero clipping
  decal('parkerChargePlaque', -3.48, 0.57, 7.552, 0.62, 0.31, -1);
  decal('liqCounterSign', -2.22, 0.56, 7.552, 1.18, 0.30, -1, { rotZ: 0.015 });

  // --- 2. West metal shelving: unevenly depleted stock, exact-aspect SKU strips, manufacturer packaging ---
  const scuffEdge = material(0x8a918e);
  for (const y of [0.60, 1.20, 1.80]) {
    box('shelf_dust', -4.93, y + 0.052, 2.08, -4.41, y + 0.057, 5.42, dust);
    // Subtle scuffed bare-metal wear along the shelf lip where cartons slid in and out
    box('shelf_scuff', -4.41, y + 0.052, 2.25, -4.385, y + 0.058, 3.25, scuffEdge);
    box('shelf_scuff', -4.41, y + 0.052, 4.10, -4.385, y + 0.058, 5.15, scuffEdge);
    for (const z of [2.85, 3.55, 4.70]) {
      box('stock_outline', -4.68, y + 0.058, z, -4.42, y + 0.062, z + 0.32, material(0xd7ceb8));
    }
    decal('parkerShelfStripA', -4.368, y + 0.025, 2.94, 1.62, 0.072, 'x+');
    decal('parkerShelfStripB', -4.368, y + 0.025, 4.56, 1.62, 0.072, 'x+');
  }
  decal('parkerShelfHeader', -4.368, 2.01, 3.75, 3.26, 0.18, 'x+');

  // Remaining odd-lot manufacturer-branded office merchandise
  for (const [ry, rz] of [[0.655, 2.26], [0.765, 2.28]]) {
    box('prod_kleercopy', -4.68, ry, rz, -4.41, ry + 0.105, rz + 0.31, cream);
    decal('mfgKleerCopy', -4.402, ry + 0.052, rz + 0.155, 0.30, 0.10, 'x+');
  }
  box('empty_packaging', -4.70, 0.655, 4.18, -4.41, 0.725, 4.54, pine);
  box('prod_legal_pads', -4.66, 0.655, 4.86, -4.43, 0.70, 5.12, material(0xf2e394));
  box('prod_binder_a', -4.66, 1.255, 2.40, -4.42, 1.54, 2.47, burgundy);
  box('prod_binder_b', -4.66, 1.255, 2.52, -4.42, 1.53, 2.59, mustard).rotation.x = 0.18;
  box('prod_royalton', -4.66, 1.255, 4.78, -4.41, 1.465, 5.03, material(0x1f5138));
  decal('mfgRoyalton', -4.402, 1.36, 4.905, 0.24, 0.20, 'x+');
  box('prod_datatek', -4.66, 1.855, 2.86, -4.41, 2.085, 3.09, dark);
  decal('mfgDataTek', -4.402, 1.97, 2.975, 0.22, 0.22, 'x+');
  box('prod_acmegrip', -4.66, 1.855, 3.66, -4.41, 2.075, 3.91, red);
  decal('mfgAcmeGrip', -4.402, 1.965, 3.785, 0.24, 0.21, 'x+');

  decal('liqTag99', -4.354, 0.59, 2.62, 0.30, 0.12, 'x+', { rotX: 0.05 });
  decal('liqTagSold', -4.354, 1.19, 4.08, 0.30, 0.12, 'x+', { rotX: -0.04 });
  // Employee fixture-for-sale note taped cleanly onto the open back steel panel of the empty middle shelf bay
  decal('empFixtureNote', -4.925, 1.53, 3.55, 0.42, 0.26, 'x+', { rotX: 0.05 });

  // Above west shelves: matte un-yellowed paint ghost where permanent Parker's sign was unscrewed (blends seamlessly with lit wall)
  box('wall_sign_ghost_edge', -4.994, 2.34, 2.92, -4.988, 3.22, 4.32, material(0xd7cbb2));
  box('wall_sign_ghost_clean', -4.988, 2.37, 2.95, -4.981, 3.19, 4.29, material(0xf1e8d3));
  for (const [hy, hz] of [[2.44, 3.04], [2.44, 4.20], [3.12, 3.04], [3.12, 4.20]]) {
    box('sign_mount_hole', -4.981, hy - 0.015, hz - 0.015, -4.974, hy + 0.015, hz + 0.015, dark);
  }
  for (const hz of [3.18, 4.02]) box('sign_tape_remnant', -4.981, 3.10, hz, -4.974, 3.16, hz + 0.14, tape);
  decal('liqSticker70', -4.962, 2.64, 3.84, 0.68, 0.36, 'x+', { rotX: -0.06 });

  // --- 3. Back wall: Parker's permanent fascia partially covered by crooked liquidation banner ---
  box('parker_back_frame', -2.64, 2.86, 9.955, 2.64, 3.62, 10.0, walnutTrim);
  decal('parkerBackHeader', 0, 3.24, 9.946, 5.20, 0.68, -1);
  decal('liqMainBanner', 0.22, 2.68, 9.918, 3.92, 0.72, -1, { rotZ: -0.026 });

  // --- 4. Boarded entrances: crisp silhouette & weathered pine planks (all behind z=15.80, clear of spawns) ---
  for (const vx of [-3.5, 3.5]) {
    box('vent_shadow', vx - 0.75, 0.18, 9.975, vx + 0.75, 1.70, 9.985, material(0x181c1f));
    for (const dx of [-0.82, 0.75]) box('vent_frame', vx + dx, 0.12, 9.84, vx + dx + 0.07, 1.78, 9.97, metal);
    for (const y of [0.12, 1.70]) box('vent_frame', vx - 0.82, y, 9.84, vx + 0.82, y + 0.08, 9.97, metal);
    for (const y of [0.38, 0.70, 1.05, 1.40]) {
      const grille = box('bent_grille', vx - 0.71, y, 9.91, vx + 0.71, y + 0.035, 9.94, dark);
      grille.rotation.z = y === 1.40 ? 0.07 : -0.025;
    }
    for (const [i, y] of [0.45, 0.80, 1.15].entries()) {
      const plank = box('vent_board', vx - 0.70, y, 9.82, vx + 0.70, y + 0.20, 9.88, pine);
      plank.rotation.z = (i - 1) * 0.042;
      for (const dx of [-0.60, 0.60]) box('board_nail', vx + dx, y + 0.08, 9.811, vx + dx + 0.024, y + 0.104, 9.819, dark);
    }
    for (let i = 0; i < 3; i++) {
      const scrape = box('vent_scrape', vx + 0.85 + i * 0.06, 0.58 + i * 0.09, 9.972, vx + 0.87 + i * 0.06, 1.08 + i * 0.09, 9.978, dust);
      scrape.rotation.z = -0.11;
    }
  }

  // --- 5. East wall: quiet framing for mall-owned Price Gun cabinet + Staff board + depleted slatwall ---
  box('pricing_station_sill', 4.74, 0.92, 3.30, 4.99, 0.975, 4.70, walnut);
  for (const z of [3.46, 4.46]) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10), cream);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(cx + 4.85, 1.05, front + z);
    roll.name = 'price_label_roll';
    details.add(roll);
    box('label_roll_core', 4.782, 1.03, z - 0.02, 4.792, 1.07, z + 0.02, walnutTrim);
  }

  const ex = room.maxX - cx;
  box('employee_frame', ex - 0.07, 2.02, 6.38, ex - 0.01, 2.94, 7.10, walnut);
  decal('parkerEmpFrame', ex - 0.08, 2.48, 6.74, 0.66, 0.84, 'x-');

  const slat0 = 7.20, slat1 = 9.35;
  box('slatwall', ex - 0.026, 1.65, slat0, ex - 0.005, 2.75, slat1, cream);
  for (let y = 1.72; y < 2.72; y += 0.11) box('slat_groove', ex - 0.032, y, slat0 + 0.02, ex - 0.026, y + 0.012, slat1 - 0.02, dust);
  let hook = 0;
  for (const y of [2.34, 1.98]) {
    for (let z = slat0 + 0.28; z < slat1 - 0.20; z += 0.44, hook++) {
      box('slat_hook', ex - 0.19, y, z - 0.006, ex - 0.032, y + 0.012, z + 0.006, metal);
      if (hook === 1 || hook === 4 || hook === 7) {
        box('slat_stock', ex - 0.175, y - 0.26, z - 0.085, ex - 0.145, y - 0.01, z + 0.085, cream);
        decal('mfgBlisterCard', ex - 0.184, y - 0.135, z, 0.17, 0.25, 'x-');
      }
    }
  }
  decal('liqSlatHeader', ex - 0.042, 2.63, (slat0 + slat1) / 2, 1.85, 0.22, 'x-', { rotX: 0.025 });
  decal('empSlatNote', ex - 0.042, 1.92, 8.75, 0.30, 0.22, 'x-', { rotX: -0.09 });

  // --- 6. Front interior wall (east of the shutter, clear of Everything Must Go's west-side RESTOCK-O-MATIC) ---
  // Kept out of the room-wide merged meshes so its AABB stays local on the east wall (staticBatch merges it at runtime).
  const printMat = printedMaterial(atlas.texture);
  const hoursFrame = kit.box(cx + 3.02, 1.79, front + 0.305, cx + 3.68, 2.31, front + 0.335, walnutTrim, { collide: false, name: 'parker_hours_frame' });
  details.add(hoursFrame);
  const hoursPlaque = new THREE.Mesh(atlasQuad(0.62, 0.48, atlas.uv(index.parkerHoursPlaque)), printMat);
  hoursPlaque.name = 'parker_hours_plaque';
  hoursPlaque.position.set(cx + 3.35, 2.05, front + 0.344);
  details.add(hoursPlaque);

  // --- 7. Mismatched manufacturer shipping cartons (dressing the 3 solid crates in mall.js) ---
  const cartonSpecs = [
    { min: [2.9, 0, 8.2], max: [3.5, 0.6, 8.8], cell: 'mfgCartonKleer' },
    { min: [3.6, 0, 8.3], max: [4.1, 0.5, 8.8], cell: 'mfgCartonRoyalton' },
    { min: [3.0, 0.6, 8.3], max: [3.45, 1.05, 8.75], cell: 'mfgCartonAcme' },
  ];
  for (const { min: [x0, y0, z0], max: [x1, y1, z1], cell } of cartonSpecs) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
    const cw = x1 - x0, ch = y1 - y0, cd = z1 - z0;
    box('crate_seam', x0 + 0.01, y1, mz - 0.008, x1 - 0.01, y1 + 0.006, mz + 0.008, dark);
    box('crate_tape_top', x0 - 0.005, y1 + 0.003, mz - 0.032, x1 + 0.005, y1 + 0.009, mz + 0.032, tape);
    box('crate_tape_side', x0 - 0.006, y1 - 0.12, mz - 0.032, x0, y1 + 0.006, mz + 0.032, tape);
    box('crate_tape_side', x1, y1 - 0.12, mz - 0.032, x1 + 0.006, y1 + 0.006, mz + 0.032, tape);
    decal(cell, mx, my, z0 - 0.008, cw * 0.94, ch * 0.94, -1);
    decal(cell, x0 - 0.008, my, mz, cd * 0.92, ch * 0.92, 'x-');
  }
  box('flattened_carton', 3.48, 0.005, 9.04, 4.35, 0.016, 9.48, pine);
  box('carton_fold', 3.91, 0.017, 9.05, 3.93, 0.020, 9.47, tape);

  // --- 8. Floor environmental storytelling: subtle matte dragged-display dust outline & perimeter scraps ---
  // Thin dust-ring outline on the carpet where a central display island sat for years (blends naturally with carpet lighting)
  const ghostEdge = material(0x8e806b);
  for (const [x0, z0, x1, z1] of [
    [1.62, 3.12, 3.48, 3.17], [1.62, 3.12, 1.67, 5.38],
    [3.43, 3.12, 3.48, 5.38], [1.62, 5.33, 3.48, 5.38],
  ]) box('old_display_footprint', x0, 0.003, z0, x1, 0.005, z1, ghostEdge);
  // Subtle drag scuffs leading south from the old display's front corners
  for (const sx of [1.85, 3.22]) box('display_drag_mark', sx, 0.003, 2.45, sx + 0.035, 0.005, 3.12, ghostEdge);
  for (const z of [8.65, 9.45]) {
    box('queue_marker_worn', -2.65, 0.004, z, -1.95, 0.006, z + 0.06, tape);
  }
  for (const [x, z, angle] of [[-4.12, 6.65, 0.3], [4.18, 6.95, -0.25], [3.95, 8.85, 0.6]]) {
    const paper = box('floor_receipt', x, 0.010, z, x + 0.11, 0.013, z + 0.24, cream);
    paper.rotation.y = angle;
  }

  // --- 9. Overhead fixtures: hanging clearance placard, subtle pennant line, broken troffer ---
  for (const z of [3.4, 7.0]) {
    for (const x of [-1.05, 1.0]) box('light_housing', x, room.height - 0.11, z - 0.05, x + 0.05, room.height - 0.065, z + 1.05, metal);
    for (const zz of [z - 0.05, z + 1.0]) box('light_housing', -1.0, room.height - 0.11, zz, 1.0, room.height - 0.065, zz + 0.05, metal);
  }
  box('damaged_diffuser', 0.58, room.height - 0.18, 7.12, 0.94, room.height - 0.13, 7.86, dust).rotation.z = -0.14;
  for (const z of [7.25, 7.70]) box('broken_light_tube', -0.72, room.height - 0.12, z, 0.42, room.height - 0.08, z + 0.035, dark);

  const top = room.height - 0.26;
  const pennants = [burgundy, mustard, red, cream];
  box('pennant_string', -4.85, top, 3.05 - 0.005, 4.85, top + 0.010, 3.05 + 0.005, dark);
  let k = 0;
  for (let x = -4.5; x <= 4.5; x += 0.48, k++) {
    box('pennant', x - 0.085, top - 0.19, 3.05 - 0.004, x + 0.085, top - 0.02, 3.05 + 0.004, pennants[k % pennants.length]).rotation.z = Math.PI / 4;
  }

  const hangY = room.height - 0.82;
  for (const x of [-0.70, 0.70]) box('sign_wire', x - 0.006, hangY + 0.21, 4.994, x + 0.006, room.height, 5.006, metal);
  box('hanging_sign_board', -0.84, hangY - 0.21, 4.988, 0.84, hangY + 0.21, 5.012, cream);
  decal('liqHangingPlacard', 0, hangY, 5.020, 1.62, 0.40, 1);
  decal('liqHangingPlacard', 0, hangY, 4.980, 1.62, 0.40, -1);

  // Merge all printed atlas quads into ONE mesh / ONE draw call
  const printMesh = new THREE.Mesh(mergeGeometries(printGeos, false), printMat);
  printMesh.name = 'start_room_print_atlas';
  details.add(printMesh);
  for (const g of printGeos) g.dispose();

  for (const cfg of startRoomLighting) {
    const light = new THREE.PointLight(cfg.color, cfg.intensity, cfg.distance, 2);
    light.name = cfg.name;
    light.position.set(cx + cfg.x, cfg.y, front + cfg.z);
    details.add(light);
  }

  const batches = new Map<THREE.Material | THREE.Material[], THREE.BufferGeometry[]>();
  for (const mesh of boxes) {
    mesh.updateMatrix();
    mesh.geometry.applyMatrix4(mesh.matrix);
    let list = batches.get(mesh.material);
    if (!list) { list = []; batches.set(mesh.material, list); }
    list.push(mesh.geometry);
    mesh.removeFromParent();
  }
  for (const [mat, geometries] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), mat);
    mesh.name = 'start_room_detail_batch';
    details.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
  return details;
}
