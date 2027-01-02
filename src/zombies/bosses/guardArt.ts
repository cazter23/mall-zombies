// =============================================================================
// GUARD ART: procedural 1986 mall-security CanvasTexture kit for Officer Doug
// Kettle's uniform patches, brass star badge, EAS theft-detector security
// pylon, and baton-lunge corridor stripes. Headless-safe (returns null in Node).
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
 * Navy & gold "GALLERIA SECURITY" crest patch for Kettle's shoulders and cap.
 */
export function createGuardPatchTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // Shield silhouette
    ctx.beginPath();
    ctx.moveTo(18, 14);
    ctx.lineTo(w - 18, 14);
    ctx.lineTo(w - 14, 72);
    ctx.quadraticCurveTo(w * 0.5, 118, w * 0.5, 118);
    ctx.quadraticCurveTo(14, 72, 14, 72);
    ctx.closePath();
    ctx.fillStyle = '#1b2c44';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#eac65b';
    ctx.stroke();

    ctx.fillStyle = '#eac65b';
    ctx.font = fontFor('wayfinding', 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GALLERIA', w * 0.5, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('wayfinding', 15);
    ctx.fillText('SECURITY', w * 0.5, 64);
    // Small brass star
    ctx.fillStyle = '#ffd23f';
    ctx.font = fontFor('official', 26);
    ctx.fillText('★', w * 0.5, 92);
  });
}

/**
 * 6-point brass "LOSS PREVENTION" chest star badge.
 */
export function createGuardBadgeTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(cx - 12, cy - 12, 8, cx, cy, 56);
    grad.addColorStop(0, '#fff2b0');
    grad.addColorStop(0.55, '#e8c152');
    grad.addColorStop(1, '#9c741d');

    ctx.beginPath();
    const pts = 6;
    for (let i = 0; i < pts * 2; i++) {
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const r = i % 2 === 0 ? 54 : 30;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6b4c0e';
    ctx.stroke();

    // Inner blue enamel ring
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#1b2c44';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe58f';
    ctx.stroke();

    ctx.fillStyle = '#ffe58f';
    ctx.font = fontFor('official', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('L.P.', cx, cy + 1);
  });
}

/**
 * 1986 mall EAS theft-detector security gate panel ("SECURITY CHECKPOINT").
 */
export function createEasPylonTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 512, (ctx, w, h) => {
    // Off-white molded 1986 retail plastic housing
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#cfd4dc');
    bg.addColorStop(0.18, '#edf0f4');
    bg.addColorStop(0.82, '#e4e8ee');
    bg.addColorStop(1, '#bcc3ce');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Outer dark recessed frame
    ctx.strokeStyle = '#2d3442';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Top red/navy SECURITY CHECKPOINT header
    ctx.fillStyle = '#1e2c44';
    ctx.fillRect(20, 22, w - 40, 74);
    ctx.fillStyle = '#ff4d5a';
    ctx.fillRect(20, 96, w - 40, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('wayfinding', 26);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SECURITY', w * 0.5, 48);
    ctx.fillStyle = '#ffe14d';
    ctx.font = fontFor('wayfinding', 18);
    ctx.fillText('LOCKDOWN NODE', w * 0.5, 78);

    // Vertical dark EAS RF sensor grille slots
    ctx.fillStyle = '#252b36';
    for (let y = 136; y <= 380; y += 22) {
      ctx.fillRect(36, y, w - 72, 10);
    }

    // Glowing red RF indicator band down center
    const glow = ctx.createLinearGradient(0, 136, 0, 390);
    glow.addColorStop(0, 'rgba(255, 65, 84, 0.85)');
    glow.addColorStop(0.5, 'rgba(255, 190, 92, 0.92)');
    glow.addColorStop(1, 'rgba(255, 65, 84, 0.85)');
    ctx.fillStyle = glow;
    ctx.fillRect(w * 0.5 - 10, 132, 20, 260);

    // Bottom warning plate
    ctx.fillStyle = '#181a20';
    ctx.fillRect(24, 418, w - 48, 66);
    ctx.fillStyle = '#ff5d6c';
    ctx.font = fontFor('wayfinding', 20);
    ctx.fillText('AREA SECURED', w * 0.5, 444);
    ctx.fillStyle = '#dce4ef';
    ctx.font = fontFor('official', 13);
    ctx.fillText('LOSS PREVENTION · 1986', w * 0.5, 468);
  });
}

/**
 * Security baton-lunge corridor floor tape: red/blue police border stripes +
 * crisp forward warning chevrons (tileable along Y for UV scrolling).
 */
export function createLungeLaneTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Subtle cool-blue security corridor wash
    const wash = ctx.createLinearGradient(0, 0, w, 0);
    wash.addColorStop(0, 'rgba(70, 150, 255, 0)');
    wash.addColorStop(0.16, 'rgba(70, 150, 255, 0.24)');
    wash.addColorStop(0.5, 'rgba(142, 247, 255, 0.16)');
    wash.addColorStop(0.84, 'rgba(255, 77, 96, 0.24)');
    wash.addColorStop(1, 'rgba(255, 77, 96, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // Red-and-blue alternating diagonal police hazard edge stripes
    const borderW = 24;
    const stripeStep = 64;
    const drawEdge = (x0: number, primary: string): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, borderW, h);
      ctx.clip();
      ctx.fillStyle = primary;
      ctx.fillRect(x0, 0, borderW, h);
      ctx.fillStyle = '#161b26';
      for (let y = -stripeStep; y < h + stripeStep; y += stripeStep) {
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + borderW, y + stripeStep * 0.5);
        ctx.lineTo(x0 + borderW, y + stripeStep);
        ctx.lineTo(x0, y + stripeStep * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };
    drawEdge(4, '#3ea8ff');
    drawEdge(w - borderW - 4, '#ff4d5a');

    // Bold forward chevrons
    const count = 4;
    const cellH = h / count;
    for (let i = 0; i < count; i++) {
      const cy = i * cellH + cellH * 0.5;
      ctx.beginPath();
      ctx.moveTo(58, cy + 26);
      ctx.lineTo(w * 0.5, cy - 24);
      ctx.lineTo(w - 58, cy + 26);
      ctx.lineTo(w - 58, cy + 6);
      ctx.lineTo(w * 0.5, cy - 44);
      ctx.lineTo(58, cy + 6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(220, 250, 255, 0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 28, 42, 0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }, { repeatY: true });
}
