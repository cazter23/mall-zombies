// =============================================================================
// LAST CUSTOMER ART: procedural 1986 retail CanvasTexture kit for Lorraine
// Pruitt (The Last Customer) — trailing 10-foot thermal receipt banner,
// "EXPRESS LANE" charge corridor telegraph, expanding golden "CLEARANCE"
// jumpable floor ring, painted sale boxes, and glowing "STAMP RETURNED"
// Speechless beacon. Headless-safe (returns null in Node).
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
 * 10-foot trailing 1986 Sunset Galleria thermal receipt banner:
 * itemized return list + bold crimson "FINAL SALE · NO REFUNDS · 1986" stamp.
 */
export function createReceiptBannerTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 1024, (ctx, w, h) => {
    // Warm off-white thermal paper base
    const paper = ctx.createLinearGradient(0, 0, w, 0);
    paper.addColorStop(0, '#ebe2cf');
    paper.addColorStop(0.12, '#fbf6ea');
    paper.addColorStop(0.88, '#f8f1e1');
    paper.addColorStop(1, '#e5dac4');
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal dot-matrix paper creases
    ctx.strokeStyle = 'rgba(130, 114, 92, 0.14)';
    ctx.lineWidth = 2;
    for (let y = 128; y < h; y += 160) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Header
    ctx.fillStyle = '#241e26';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fontFor('typewriter', 24);
    ctx.fillText('SUNSET GALLERIA', w * 0.5, 48);
    ctx.font = fontFor('typewriter', 16);
    ctx.fillText('CUSTOMER RETURNS · 1986', w * 0.5, 80);
    ctx.fillText('========================', w * 0.5, 108);

    // Itemized return rows
    const items = [
      ['TOASTER (OPEN)', '$24.99'],
      ['FLOOR LAMP', '$39.95'],
      ['CORAL DRESS', '$49.00'],
      ['19" CRT TV', '$299.00'],
      ['SHOE BOX x2', '$64.50'],
      ['COUPON (EXP)', '-$5.00'],
      ['RESTCK FEE', 'WAIVED'],
    ];
    ctx.font = fontFor('typewriter', 16);
    let rowY = 148;
    for (const [name, price] of items) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#2d2630';
      ctx.fillText(name, 20, rowY);
      ctx.textAlign = 'right';
      ctx.fillText(price, w - 20, rowY);
      rowY += 36;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#241e26';
    ctx.fillText('------------------------', w * 0.5, rowY + 12);
    ctx.font = fontFor('typewriter', 20);
    ctx.fillText('TOTAL:  $472.44', w * 0.5, rowY + 46);

    // Giant crimson angled rubber-stamp block: FINAL SALE · NO REFUNDS · 1986
    ctx.save();
    ctx.translate(w * 0.5, 620);
    ctx.rotate(-0.08);
    ctx.strokeStyle = '#c82333';
    ctx.lineWidth = 8;
    ctx.strokeRect(-108, -110, 216, 220);
    ctx.lineWidth = 3;
    ctx.strokeRect(-98, -100, 196, 200);
    ctx.fillStyle = 'rgba(200, 35, 51, 0.08)';
    ctx.fillRect(-98, -100, 196, 200);

    ctx.fillStyle = '#c82333';
    ctx.font = fontFor('wayfinding', 34);
    ctx.fillText('FINAL SALE', 0, -56);
    ctx.font = fontFor('wayfinding', 28);
    ctx.fillText('NO REFUNDS', 0, 0);
    ctx.fillStyle = '#9c1b29';
    ctx.font = fontFor('wayfinding', 32);
    ctx.fillText('· 1986 ·', 0, 56);
    ctx.restore();

    // Footer barcode stripes
    ctx.fillStyle = '#241e26';
    const barY = 820;
    for (let x = 32; x < w - 32; x += 8) {
      const bw = ((x * 17) % 5) + 2;
      ctx.fillRect(x, barY, Math.min(bw, 5), 96);
    }
    ctx.font = fontFor('typewriter', 14);
    ctx.fillText('0 861986 00472 4', w * 0.5, 944);
    ctx.fillText('THANK YOU FOR SHOPPING', w * 0.5, 982);
  });
}

/**
 * Red & gold "EXPRESS LANE" matador bull-rush floor corridor telegraph
 * (tileable along Y for UV scrolling).
 */
export function createExpressLaneTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Warm crimson/gold express-lane wash
    const wash = ctx.createLinearGradient(0, 0, w, 0);
    wash.addColorStop(0, 'rgba(217, 45, 58, 0)');
    wash.addColorStop(0.15, 'rgba(217, 45, 58, 0.34)');
    wash.addColorStop(0.5, 'rgba(255, 208, 72, 0.24)');
    wash.addColorStop(0.85, 'rgba(217, 45, 58, 0.34)');
    wash.addColorStop(1, 'rgba(217, 45, 58, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h);

    // Red-and-gold diagonal checkout border stripes
    const borderW = 24;
    const stripeStep = 64;
    const drawEdge = (x0: number): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, borderW, h);
      ctx.clip();
      ctx.fillStyle = '#d92d3a';
      ctx.fillRect(x0, 0, borderW, h);
      ctx.fillStyle = '#ffd23f';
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
    drawEdge(4);
    drawEdge(w - borderW - 4);

    // Forward gold chevrons + EXPRESS LANE stencil
    const count = 3;
    const cellH = h / count;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const cy = i * cellH + cellH * 0.5;
      ctx.beginPath();
      ctx.moveTo(54, cy + 32);
      ctx.lineTo(w * 0.5, cy - 22);
      ctx.lineTo(w - 54, cy + 32);
      ctx.lineTo(w - 54, cy + 12);
      ctx.lineTo(w * 0.5, cy - 42);
      ctx.lineTo(54, cy + 12);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 224, 102, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(140, 18, 28, 0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#fff5cc';
      ctx.font = fontFor('wayfinding', 20);
      ctx.fillText('EXPRESS LANE', w * 0.5, cy + 52);
    }
  }, { repeatY: true });
}

/**
 * Expanding golden procedural "CLEARANCE" floor shockwave ring texture
 * for Lorraine's jumpable "Price Check" Purse Slam.
 */
export function createClearanceRingTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(512, 512, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Golden-crimson radial ring band
    const grad = ctx.createRadialGradient(cx, cy, 150, cx, cy, 250);
    grad.addColorStop(0.0, 'rgba(255, 210, 63, 0)');
    grad.addColorStop(0.22, 'rgba(255, 190, 56, 0.38)');
    grad.addColorStop(0.55, 'rgba(255, 224, 102, 0.92)');
    grad.addColorStop(0.78, 'rgba(217, 45, 58, 0.95)');
    grad.addColorStop(0.92, 'rgba(255, 240, 170, 0.96)');
    grad.addColorStop(1.0, 'rgba(255, 210, 63, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 252, 0, Math.PI * 2);
    ctx.fill();

    // Crisp gold inner & outer double-stroke tracks
    ctx.strokeStyle = '#fff3b8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 236, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#d92d3a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 186, 0, Math.PI * 2);
    ctx.stroke();

    // Radial "CLEARANCE" stamps around the perimeter
    const stamps = 8;
    ctx.font = fontFor('wayfinding', 22);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < stamps; i++) {
      const a = (i / stamps) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 212, cy + Math.sin(a) * 212);
      ctx.rotate(a + Math.PI * 0.5);
      ctx.fillStyle = '#3b0b12';
      ctx.fillText(i % 2 === 0 ? 'CLEARANCE' : 'PRICE CHECK', 0, 1);
      ctx.fillStyle = '#fff9d6';
      ctx.fillText(i % 2 === 0 ? 'CLEARANCE' : 'PRICE CHECK', 0, -1);
      ctx.restore();
    }
  });
}

/**
 * Painted 1986 retail sale box texture for overflowing cart boxes and
 * wall-crash spilled merchandise.
 */
export function createSaleBoxTexture(label = '50% OFF', accentHex = '#d92d3a'): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f2e5cc';
    ctx.fillRect(0, 0, w, h);

    // Cardboard tape & colored banner
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 18, w, 46);
    ctx.strokeStyle = '#2b2024';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = '#fff7d6';
    ctx.font = fontFor('wayfinding', 24);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w * 0.5, 42);

    // Yellow starburst price sticker
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.76, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b31d2b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#b31d2b';
    ctx.font = fontFor('official', 13);
    ctx.fillText('SALE', w * 0.72, h * 0.77);

    // Mini barcode on bottom-left
    ctx.fillStyle = '#241e26';
    for (let x = 14; x < 54; x += 5) {
      ctx.fillRect(x, 80, (x % 2) + 2, 30);
    }
  });
}

/**
 * Glowing golden-and-crimson "STAMP RETURNED" beacon sign pulsing above
 * Lorraine's kneeling Speechless pose.
 */
export function createStampReturnedTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Glowing gold plaque
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fff2a8');
    bg.addColorStop(0.5, '#ffd23f');
    bg.addColorStop(1, '#e69f24');
    ctx.fillStyle = bg;
    ctx.fillRect(8, 12, w - 16, h - 24);

    // Double crimson rubber-stamp border
    ctx.strokeStyle = '#b81d2c';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 18, w - 28, h - 36);
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 28, w - 48, h - 56);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7a0f1b';
    ctx.font = fontFor('wayfinding', 26);
    ctx.fillText('STAMP', w * 0.5, 49);
    ctx.fillStyle = '#b81d2c';
    ctx.font = fontFor('wayfinding', 34);
    ctx.fillText('RETURNED', w * 0.5, 84);
  });
}
