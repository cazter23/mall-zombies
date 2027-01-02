// =============================================================================
// MANAGER ART: procedural 1986 corporate CanvasTexture kit for Dennis
// Fairweather (General Manager) — Dry-Erase Q4 sales whiteboard, gold GENERAL
// MANAGER lapel pin, clipboard legal pad, spinning FINAL WARNING memos, and
// glowing green Employee of the Quarter badges. Headless-safe (returns null in Node).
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
 * 1986 Dry-Erase Easel Whiteboard texture: "MANDATORY MEETING", crashing Q4
 * sales line chart with red down-arrows, KPI bar chart, and "SYNERGY!" scribbles.
 */
export function createWhiteboardTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(512, 384, (ctx, w, h) => {
    // Glossy off-white porcelain enamel surface
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#faf8f2');
    bg.addColorStop(0.55, '#f2efe6');
    bg.addColorStop(1, '#e6e2d8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle dry-erase planning grid
    ctx.strokeStyle = 'rgba(130, 145, 165, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 24; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 66);
      ctx.lineTo(x, h - 18);
      ctx.stroke();
    }
    for (let y = 72; y < h - 16; y += 32) {
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(w - 18, y);
      ctx.stroke();
    }

    // Faint smudged dry-erase residue from prior meetings
    ctx.fillStyle = 'rgba(180, 60, 75, 0.06)';
    ctx.fillRect(36, 128, 170, 56);
    ctx.fillStyle = 'rgba(42, 115, 160, 0.05)';
    ctx.fillRect(280, 190, 180, 70);

    // Bold crimson header banner: MANDATORY MEETING
    ctx.fillStyle = '#c42838';
    ctx.fillRect(16, 14, w - 32, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('wayfinding', 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MANDATORY MEETING', w * 0.5, 38);

    // Left panel: Q4 SALES chart
    ctx.fillStyle = '#1f2937';
    ctx.font = fontFor('wayfinding', 18);
    ctx.textAlign = 'left';
    ctx.fillText('Q4 SALES / KPI', 28, 86);

    // Chart axes
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(34, 102);
    ctx.lineTo(34, 268);
    ctx.lineTo(256, 268);
    ctx.stroke();

    // Declining bar columns
    const bars = [
      { x: 52, h: 120, color: '#3b82a6' },
      { x: 96, h: 92, color: '#3b82a6' },
      { x: 140, h: 58, color: '#d97706' },
      { x: 184, h: 28, color: '#c42838' },
    ];
    for (const b of bars) {
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, 266 - b.h, 28, b.h);
    }

    // Crashing red marker trend line + big downward arrowhead
    ctx.strokeStyle = '#d62839';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, 120);
    ctx.lineTo(96, 152);
    ctx.lineTo(138, 140);
    ctx.lineTo(176, 206);
    ctx.lineTo(232, 248);
    ctx.stroke();
    // Arrowhead
    ctx.fillStyle = '#d62839';
    ctx.beginPath();
    ctx.moveTo(244, 256);
    ctx.lineTo(216, 252);
    ctx.lineTo(234, 228);
    ctx.closePath();
    ctx.fill();

    // Red down-arrows & "-42%" scribble
    ctx.fillStyle = '#c42838';
    ctx.font = fontFor('clearance', 30);
    ctx.fillText('↓↓↓ -42%', 44, 308);

    // Vertical divider
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(274, 74);
    ctx.lineTo(274, 344);
    ctx.stroke();

    // Right panel: SYNERGY & action items
    ctx.save();
    ctx.translate(388, 102);
    ctx.rotate(-0.07);
    ctx.fillStyle = '#1d4e89';
    ctx.font = fontFor('wayfinding', 28);
    ctx.textAlign = 'center';
    ctx.fillText('SYNERGY!', 0, 0);
    ctx.strokeStyle = '#c42838';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-74, 15);
    ctx.lineTo(74, 12);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1f2937';
    ctx.font = fontFor('official', 17);
    const items = [
      '• NO BREAKS',
      '• OVERTIME',
      '• UPSALE 200%',
      '• MORALE: N/A',
    ];
    items.forEach((line, i) => {
      ctx.fillText(line, 292, 156 + i * 36);
    });

    // Red circled "URGENT" stamp bottom-right
    ctx.strokeStyle = '#c42838';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(390, 314, 82, 24, -0.05, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#c42838';
    ctx.font = fontFor('clearance', 20);
    ctx.textAlign = 'center';
    ctx.fillText('NO EXCUSES', 390, 316);

    // Outer metallic inner bevel
    ctx.strokeStyle = '#9aa3b2';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
}

/**
 * Gold 1986 executive lapel nameplate ("GENERAL MANAGER / DENNIS").
 */
export function createLapelPinTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 64, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#fff0ad');
    grad.addColorStop(0.5, '#e6bd4f');
    grad.addColorStop(1, '#a97e1c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#4a350a';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = '#241a08';
    ctx.fillRect(7, 7, w - 14, 20);
    ctx.fillStyle = '#ffe580';
    ctx.font = fontFor('official', 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GENERAL MANAGER', w * 0.5, 17);

    ctx.fillStyle = '#1c160a';
    ctx.font = fontFor('wayfinding', 23);
    ctx.fillText('DENNIS', w * 0.5, 45);
  });
}

/**
 * Yellow legal-pad clipboard sheet ("EMPLOYEE OF THE QUARTER").
 */
export function createClipboardTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 192, (ctx, w, h) => {
    ctx.fillStyle = '#fbf0b2';
    ctx.fillRect(0, 0, w, h);

    // Legal pad horizontal cyan rules
    ctx.strokeStyle = 'rgba(72, 130, 180, 0.35)';
    ctx.lineWidth = 1.5;
    for (let y = 36; y < h - 10; y += 16) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(w - 10, y);
      ctx.stroke();
    }
    // Red vertical margin line
    ctx.strokeStyle = 'rgba(204, 52, 64, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(24, h);
    ctx.stroke();

    // Header
    ctx.fillStyle = '#1b3b28';
    ctx.font = fontFor('wayfinding', 12);
    ctx.textAlign = 'center';
    ctx.fillText('E.O.Q. ROSTER', w * 0.5 + 4, 24);

    // Green checkmarks & dark scribbles
    for (let i = 0; i < 4; i++) {
      const y = 52 + i * 28;
      ctx.fillStyle = '#18a85a';
      ctx.font = fontFor('official', 18);
      ctx.textAlign = 'left';
      ctx.fillText('✓', 28, y);
      ctx.fillStyle = '#2d3440';
      ctx.fillRect(48, y - 9, 58 - (i % 2) * 12, 6);
    }

    // Red urgent circle at bottom
    ctx.strokeStyle = '#d62839';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(w * 0.5 + 4, 166, 36, 12, -0.08, 0, Math.PI * 2);
    ctx.stroke();
  });
}

/**
 * Spinning red "FINAL WARNING" paper memo projectile texture.
 */
export function createMemoTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 160, (ctx, w, h) => {
    ctx.fillStyle = '#fff6df';
    ctx.fillRect(0, 0, w, h);

    // Bold red warning border
    ctx.strokeStyle = '#e02438';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    // Red top bar
    ctx.fillStyle = '#e02438';
    ctx.fillRect(10, 12, w - 20, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('wayfinding', 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HR MEMO', w * 0.5, 26);

    // Mock body lines
    ctx.fillStyle = '#334155';
    for (let y = 56; y <= 128; y += 16) {
      ctx.fillRect(18, y, w - 36 - (y % 32 === 0 ? 18 : 0), 6);
    }

    // Angled bright red "FINAL WARNING" stamp across center
    ctx.save();
    ctx.translate(w * 0.5, h * 0.58);
    ctx.rotate(-0.26);
    ctx.fillStyle = 'rgba(224, 36, 56, 0.92)';
    ctx.fillRect(-52, -22, 104, 44);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(-49, -19, 98, 38);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('clearance', 14);
    ctx.fillText('FINAL', 0, -6);
    ctx.fillText('WARNING', 0, 10);
    ctx.restore();
  });
}

/**
 * Glowing neon-green "EMPLOYEE OF THE QUARTER" overhead badge texture for
 * Dennis's tethered interns.
 */
export function createEmployeeBadgeTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 58);
    grad.addColorStop(0, '#c8ffd8');
    grad.addColorStop(0.55, '#34d37a');
    grad.addColorStop(1, '#126b3c');

    ctx.beginPath();
    ctx.arc(cx, cy, 54, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#eafff0';
    ctx.stroke();

    ctx.fillStyle = '#09341d';
    ctx.font = fontFor('official', 42);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', cx, cy - 10);

    ctx.fillStyle = '#ffffff';
    ctx.font = fontFor('wayfinding', 15);
    ctx.fillText('E.O.Q.', cx, cy + 28);
  });
}
