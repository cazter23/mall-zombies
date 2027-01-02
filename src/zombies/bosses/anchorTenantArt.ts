// =============================================================================
// ANCHOR TENANT ART: procedural 1986 Channel 86 broadcast CanvasTexture kit.
// SMPTE TV color bars, CRT scanlines & static snow, Channel Relay overload
// reticles, Clearance Rift test-pattern sigils, Broadcast Beam halo, and
// jumpable Signal Nova waveform rings. Headless-safe (returns null in Node).
// =============================================================================

import * as THREE from 'three';
import { fontFor } from '../../world/typeKit.ts';

function createCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  { repeatX = false, repeatY = false }: { repeatX?: boolean; repeatY?: boolean } = {},
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX) tex.wrapS = THREE.RepeatWrapping;
  if (repeatY) tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function drawScanlines(ctx: CanvasRenderingContext2D, w: number, h: number, step = 4, alpha = 0.24): void {
  ctx.fillStyle = `rgba(10, 6, 18, ${alpha})`;
  for (let y = 0; y < h; y += step) {
    ctx.fillRect(0, y, w, Math.max(1, Math.floor(step * 0.45)));
  }
}

function drawCrtVignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.55): void {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.68);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, `rgba(10, 4, 20, ${strength})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

/**
 * 1986 SMPTE color bars + CRT scanlines + "CH. 86 · SIGNAL OVERRIDE" plate.
 * Used on the central CRT eye backdrop and idle orbiting Channel Relay TVs.
 */
export function createSmpteBarsTexture({ label = 'CH. 86', sublabel = 'SIGNAL OVERRIDE' }: { label?: string; sublabel?: string } = {}): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const mainBars = ['#dcdcdc', '#e6df3c', '#3ef2ff', '#38d962', '#ff2ea6', '#e63244', '#2c4cff'];
    const castBars = ['#2c4cff', '#14111c', '#ff2ea6', '#14111c', '#3ef2ff', '#14111c', '#dcdcdc'];
    const barW = w / mainBars.length;
    const topH = Math.floor(h * 0.66);
    const midH = Math.floor(h * 0.10);

    for (let i = 0; i < mainBars.length; i++) {
      ctx.fillStyle = mainBars[i];
      ctx.fillRect(i * barW, 0, Math.ceil(barW), topH);
      ctx.fillStyle = castBars[i];
      ctx.fillRect(i * barW, topH, Math.ceil(barW), midH);
    }

    // Bottom PLUGE calibration strip
    const botY = topH + midH;
    const botH = h - botY;
    const pluge = [
      { w: 0.18, color: '#1b2c5c' },
      { w: 0.18, color: '#f2f2f2' },
      { w: 0.18, color: '#3b155e' },
      { w: 0.14, color: '#100d18' },
      { w: 0.08, color: '#07050c' },
      { w: 0.08, color: '#1c1828' },
      { w: 0.16, color: '#100d18' },
    ];
    let px = 0;
    for (const seg of pluge) {
      const sw = seg.w * w;
      ctx.fillStyle = seg.color;
      ctx.fillRect(px, botY, Math.ceil(sw), botH);
      px += sw;
    }

    // Dark broadcast ID plate in center
    ctx.fillStyle = 'rgba(16, 10, 28, 0.84)';
    ctx.fillRect(28, h * 0.34, w - 56, 68);
    ctx.strokeStyle = '#3ef2ff';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, h * 0.34, w - 56, 68);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff0f8';
    ctx.font = fontFor('wayfinding', 28);
    ctx.fillText(label, w * 0.5, h * 0.34 + 24);
    ctx.fillStyle = '#ff2ea6';
    ctx.font = fontFor('wayfinding', 14);
    ctx.fillText(sublabel, w * 0.5, h * 0.34 + 50);

    drawScanlines(ctx, w, h, 4, 0.28);
    drawCrtVignette(ctx, w, h, 0.48);
  });
}

/**
 * Deterministic CRT static snow + scanlines + "OFF AIR" watermark.
 * Used for shattered Channel Relays and Dead-Air Backlash screen flicker.
 */
export function createCrtStaticTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#120c1c';
    ctx.fillRect(0, 0, w, h);

    // Deterministic LCG grain so headless/browser builds stay repeatable
    let seed = 19860086;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const cell = 4;
    for (let y = 0; y < h; y += cell) {
      const bandShift = next() > 0.88 ? 0.35 : 0;
      for (let x = 0; x < w; x += cell) {
        const v = Math.min(1, next() + bandShift);
        const lum = Math.floor(32 + v * 215);
        const tintM = v > 0.82 ? 32 : 0;
        const tintC = v < 0.22 ? 26 : 0;
        ctx.fillStyle = `rgb(${Math.min(255, lum + tintM)}, ${lum}, ${Math.min(255, lum + tintM + tintC)})`;
        ctx.fillRect(x, y, cell, cell);
      }
    }

    // Horizontal tear bar
    ctx.fillStyle = 'rgba(255, 46, 166, 0.38)';
    ctx.fillRect(0, h * 0.46, w, 12);
    ctx.fillStyle = 'rgba(62, 242, 255, 0.34)';
    ctx.fillRect(0, h * 0.52, w, 7);

    // "OFF AIR" dark stamp
    ctx.fillStyle = 'rgba(14, 8, 24, 0.78)';
    ctx.fillRect(44, h * 0.38, w - 88, 56);
    ctx.strokeStyle = '#ff2ea6';
    ctx.lineWidth = 3;
    ctx.strokeRect(44, h * 0.38, w - 88, 56);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff0f8';
    ctx.font = fontFor('wayfinding', 26);
    ctx.fillText('OFF AIR', w * 0.5, h * 0.38 + 22);
    ctx.fillStyle = '#3ef2ff';
    ctx.font = fontFor('terminal', 12);
    ctx.fillText('NO SIGNAL · CH. 86', w * 0.5, h * 0.38 + 44);

    drawScanlines(ctx, w, h, 3, 0.34);
    drawCrtVignette(ctx, w, h, 0.52);
  }, { repeatX: true, repeatY: true });
}

/**
 * Hot-magenta & white Channel Relay overload screen texture (active weakpoint).
 */
export function createRelayOverloadTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.62);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(0.32, '#ff5cc2');
    bg.addColorStop(0.74, '#ff2ea6');
    bg.addColorStop(1, '#5a0e42');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Concentric broadcast calibration rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 86, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#3ef2ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.stroke();

    // Target crosshair lines
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, 12); ctx.lineTo(cx, cy - 30);
    ctx.moveTo(cx, cy + 30); ctx.lineTo(cx, h - 12);
    ctx.moveTo(12, cy); ctx.lineTo(cx - 30, cy);
    ctx.moveTo(cx + 30, cy); ctx.lineTo(w - 12, cy);
    ctx.stroke();

    // Corner lock brackets
    const b = 34;
    const m = 16;
    ctx.strokeStyle = '#fff0f8';
    ctx.lineWidth = 6;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x0 = sx > 0 ? m : w - m;
      const y0 = sy > 0 ? m : h - m;
      ctx.beginPath();
      ctx.moveTo(x0 + sx * b, y0);
      ctx.lineTo(x0, y0);
      ctx.lineTo(x0, y0 + sy * b);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#18061c';
    ctx.font = fontFor('wayfinding', 20);
    ctx.fillText('CH. 86 RELAY', cx, cy);

    drawScanlines(ctx, w, h, 4, 0.22);
  });
}

/**
 * Radial 1986 broadcast test-pattern sigil for Clearance Rift floor cores.
 * SMPTE rim ticks, concentric calibration circles, and "CH. 86 · SIGNAL OVERRIDE".
 */
export function createRiftSigilTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    const wash = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.49);
    wash.addColorStop(0, 'rgba(255, 240, 248, 0.92)');
    wash.addColorStop(0.28, 'rgba(62, 242, 255, 0.65)');
    wash.addColorStop(0.72, 'rgba(255, 46, 166, 0.45)');
    wash.addColorStop(1, 'rgba(255, 46, 166, 0)');
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // SMPTE 7-color outer calibration arcs
    const smpte = ['#ffffff', '#ffe14d', '#3ef2ff', '#38d962', '#ff2ea6', '#ff4d5a', '#4b6cff'];
    const segAngle = (Math.PI * 2) / smpte.length;
    for (let i = 0; i < smpte.length; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, 108, i * segAngle + 0.06, (i + 1) * segAngle - 0.06);
      ctx.strokeStyle = smpte[i];
      ctx.lineWidth = 10;
      ctx.stroke();
    }

    // Concentric test-pattern rings & cardinal crosshairs
    ctx.strokeStyle = 'rgba(255, 240, 248, 0.88)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 82, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#3ef2ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, 16); ctx.lineTo(cx, h - 16);
    ctx.moveTo(16, cy); ctx.lineTo(w - 16, cy);
    ctx.stroke();

    // Central glyph banner
    ctx.fillStyle = 'rgba(18, 8, 30, 0.85)';
    ctx.fillRect(46, cy - 22, w - 92, 44);
    ctx.strokeStyle = '#ff2ea6';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(46, cy - 22, w - 92, 44);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff0f8';
    ctx.font = fontFor('wayfinding', 17);
    ctx.fillText('CH. 86', cx, cy - 7);
    ctx.fillStyle = '#3ef2ff';
    ctx.font = fontFor('wayfinding', 11);
    ctx.fillText('SIGNAL OVERRIDE', cx, cy + 10);

    drawScanlines(ctx, w, h, 4, 0.18);
  });
}

/**
 * Broadcast Beam aperture halo texture (muzzle reticle & pillar-block flare).
 */
export function createBeamHaloTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, w * 0.49);
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.24, 'rgba(255, 46, 166, 0.86)');
    glow.addColorStop(0.55, 'rgba(62, 242, 255, 0.42)');
    glow.addColorStop(1, 'rgba(62, 242, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Precision reticle ticks around aperture
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 52 : 66;
      const r1 = 98;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.strokeStyle = i % 2 === 0 ? '#fff0f8' : '#3ef2ff';
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.stroke();
    }

    drawScanlines(ctx, w, h, 4, 0.16);
  });
}

/**
 * Jumpable Signal Nova expanding static-wave ring texture.
 */
export function createNovaRingTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Chroma-shifted outer magenta & inner cyan bands
    ctx.beginPath();
    ctx.arc(cx, cy, 110, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 46, 166, 0.92)';
    ctx.lineWidth = 18;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 86, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(62, 242, 255, 0.85)';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Radial CRT waveform static teeth around the ring
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const spike = (i % 3 === 0 ? 18 : i % 2 === 0 ? 11 : 6);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (94 - spike * 0.5), cy + Math.sin(a) * (94 - spike * 0.5));
      ctx.lineTo(cx + Math.cos(a) * (108 + spike), cy + Math.sin(a) * (108 + spike));
      ctx.strokeStyle = i % 2 === 0 ? '#ffffff' : '#3ef2ff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  });
}
