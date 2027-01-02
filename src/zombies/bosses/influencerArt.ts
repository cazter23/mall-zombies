// =============================================================================
// INFLUENCER ART: procedural 1986 vaporwave CanvasTexture kit for Skylar
// Sparkle's holographic LIVE stream overlay, SIGNAL LOST glitch card, hovering
// Ring-Light Camera Drones, expanding shutter-iris flash telegraph, and
// relocation vaporwave trail. Headless-safe (returns null in Node).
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

/**
 * Floating holographic "● LIVE" vaporwave stream ticker & heart chat overlay.
 */
export function createStreamOverlayTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Translucent midnight-violet glass backing
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, 'rgba(30, 14, 54, 0.84)');
    bg.addColorStop(0.55, 'rgba(54, 18, 72, 0.78)');
    bg.addColorStop(1, 'rgba(18, 36, 62, 0.84)');
    ctx.fillStyle = bg;
    ctx.fillRect(6, 6, w - 12, h - 12);

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let y = 8; y < h - 8; y += 6) {
      ctx.fillRect(8, y, w - 16, 2);
    }

    // Neon magenta -> cyan border
    const border = ctx.createLinearGradient(0, 0, w, h);
    border.addColorStop(0, '#ff4fd8');
    border.addColorStop(0.5, '#ffe66d');
    border.addColorStop(1, '#6ef7ff');
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Red-pink LIVE pill
    ctx.fillStyle = '#ff2a7a';
    ctx.fillRect(18, 18, 86, 32);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(34, 34, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = fontFor('wayfinding', 20);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('LIVE', 48, 35);

    // Channel 86 viewer counter
    ctx.fillStyle = '#6ef7ff';
    ctx.font = fontFor('terminal', 18);
    ctx.textAlign = 'right';
    ctx.fillText('86.4K', w - 20, 35);

    // Ticker headline
    ctx.fillStyle = '#fff5fb';
    ctx.font = fontFor('wayfinding', 22);
    ctx.textAlign = 'left';
    ctx.fillText('@SKYLAR_SPARKLE', 18, 76);

    // Vaporwave equalizer / engagement bar
    const barGrad = ctx.createLinearGradient(18, 0, w - 18, 0);
    barGrad.addColorStop(0, '#ff4fd8');
    barGrad.addColorStop(0.6, '#ffe66d');
    barGrad.addColorStop(1, '#6ef7ff');
    ctx.fillStyle = barGrad;
    ctx.fillRect(18, 96, w - 36, 10);

    // Floating hearts & scrolling chat ticker
    ctx.fillStyle = '#ff8de5';
    ctx.font = fontFor('official', 18);
    ctx.fillText('♥  ♥  ♥  TRENDING #1', 18, 130);
  });
}

/**
 * Retro SMPTE color-bar "SIGNAL LOST" glitch card shown during Feed Drop stagger.
 */
export function createSignalLostTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 160, (ctx, w, h) => {
    const bars = ['#e6e6e6', '#ffe64d', '#58f0ff', '#58ff8a', '#ff4fd8', '#ff3b4d', '#3a6bff'];
    const bw = w / bars.length;
    bars.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * bw, 0, bw + 1, h);
    });

    // Dark center banner
    ctx.fillStyle = 'rgba(16, 10, 26, 0.90)';
    ctx.fillRect(10, 40, w - 20, 80);
    ctx.strokeStyle = '#ff3b6b';
    ctx.lineWidth = 5;
    ctx.strokeRect(10, 40, w - 20, 80);

    ctx.fillStyle = '#ff4d6d';
    ctx.font = fontFor('wayfinding', 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SIGNAL LOST', w * 0.5, 68);

    ctx.fillStyle = '#6ef7ff';
    ctx.font = fontFor('terminal', 15);
    ctx.fillText('RECONNECTING FEED...', w * 0.5, 100);
  });
}

/**
 * Glowing neon ring-light bezel graphic for hovering Camera Drones.
 */
export function createDroneRingTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Outer neon magenta/cyan ring glow
    const ringGrad = ctx.createRadialGradient(cx, cy, 26, cx, cy, 60);
    ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    ringGrad.addColorStop(0.55, 'rgba(255, 79, 216, 0.95)');
    ringGrad.addColorStop(0.78, 'rgba(255, 255, 255, 1)');
    ringGrad.addColorStop(0.94, 'rgba(110, 247, 255, 0.9)');
    ringGrad.addColorStop(1, 'rgba(110, 247, 255, 0)');
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fill();

    // Dark center camera lens
    ctx.fillStyle = '#181326';
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    // Cyan specular glint
    ctx.fillStyle = '#9efaff';
    ctx.beginPath();
    ctx.arc(cx - 7, cy - 7, 6, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Expanding white-pink camera shutter-iris aperture blades for the 3D gaze-dodge
 * flash telegraph.
 */
export function createShutterIrisTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Outer white-pink starburst glow
    const glow = ctx.createRadialGradient(cx, cy, 14, cx, cy, 124);
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.32, 'rgba(255, 214, 244, 0.95)');
    glow.addColorStop(0.68, 'rgba(255, 79, 216, 0.72)');
    glow.addColorStop(1, 'rgba(255, 79, 216, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // 8 crisp shutter-iris aperture blades
    const blades = 8;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < blades; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / blades);
      ctx.beginPath();
      ctx.moveTo(26, -12);
      ctx.lineTo(108, -36);
      ctx.lineTo(116, 8);
      ctx.lineTo(34, 22);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 46, 166, 0.92)';
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Outer neon aperture ring
    ctx.beginPath();
    ctx.arc(cx, cy, 108, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Hot white center core
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  });
}

/**
 * Bright magenta-to-cyan vaporwave ribbon/chevron texture for Skylar's
 * Upper Ring <-> Court movement trail.
 */
export function createVaporTrailTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255, 79, 216, 0)');
    grad.addColorStop(0.18, 'rgba(255, 79, 216, 0.85)');
    grad.addColorStop(0.5, 'rgba(255, 240, 252, 0.95)');
    grad.addColorStop(0.82, 'rgba(110, 247, 255, 0.85)');
    grad.addColorStop(1, 'rgba(110, 247, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Vaporwave horizontal neon scan ribs
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let y = 16; y < h; y += 32) {
      ctx.fillRect(18, y, w - 36, 4);
    }
  }, { repeatY: true });
}
