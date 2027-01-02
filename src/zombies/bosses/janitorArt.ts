// =============================================================================
// JANITOR ART: procedural 1986 custodial textures for Mopwater Murray's gear,
// wet floor puddles, CAUTION A-frame signs, scrub rush lane, and suds waves.
// Headless-safe: returns null when `document` is unavailable (Node tests).
// =============================================================================

import * as THREE from 'three';
import { fontFor } from '../../world/typeKit.ts';

function makeRng(seed = 1986): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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
 * Organic multi-lobed soapy puddle with glossy tile-glint highlights and frothy
 * white bubbles clustered along the edges.
 */
export function createWetPuddleTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(512, 512, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rng = makeRng(8601);

    ctx.clearRect(0, 0, w, h);

    // Build an organic multi-lobed silhouette path.
    const drawOrganicPath = (scale: number, phase: number): void => {
      ctx.beginPath();
      const steps = 96;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wobble = 1
          + 0.08 * Math.sin(a * 3 + phase)
          + 0.05 * Math.cos(a * 5 - phase * 1.3)
          + 0.03 * Math.sin(a * 9 + phase * 0.7);
        const r = w * 0.43 * scale * wobble;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    // Soft outer wet halo
    ctx.save();
    drawOrganicPath(1.04, 0.4);
    const outerGrad = ctx.createRadialGradient(cx, cy, w * 0.12, cx, cy, w * 0.48);
    outerGrad.addColorStop(0, 'rgba(38, 165, 190, 0.82)');
    outerGrad.addColorStop(0.72, 'rgba(64, 198, 218, 0.68)');
    outerGrad.addColorStop(0.92, 'rgba(130, 232, 245, 0.34)');
    outerGrad.addColorStop(1, 'rgba(180, 248, 255, 0)');
    ctx.fillStyle = outerGrad;
    ctx.fill();
    ctx.restore();

    // Inner glossy mop-water pool
    ctx.save();
    drawOrganicPath(0.92, 0.4);
    ctx.clip();

    const poolGrad = ctx.createRadialGradient(cx - 42, cy - 48, 18, cx, cy, w * 0.45);
    poolGrad.addColorStop(0, 'rgba(155, 245, 255, 0.78)');
    poolGrad.addColorStop(0.45, 'rgba(56, 186, 208, 0.72)');
    poolGrad.addColorStop(0.85, 'rgba(26, 126, 148, 0.78)');
    poolGrad.addColorStop(1, 'rgba(180, 245, 255, 0.45)');
    ctx.fillStyle = poolGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle glossy skylight reflection bands across the water
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    const glint = ctx.createLinearGradient(-180, -180, 180, 180);
    glint.addColorStop(0, 'rgba(255,255,255,0)');
    glint.addColorStop(0.22, 'rgba(235,254,255,0.28)');
    glint.addColorStop(0.30, 'rgba(255,255,255,0.06)');
    glint.addColorStop(0.55, 'rgba(255,255,255,0)');
    glint.addColorStop(0.66, 'rgba(220,252,255,0.22)');
    glint.addColorStop(0.76, 'rgba(255,255,255,0)');
    ctx.fillStyle = glint;
    ctx.fillRect(-260, -260, 520, 520);
    ctx.restore();

    // Subtle interior soapy swirls
    ctx.strokeStyle = 'rgba(230, 252, 255, 0.24)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a0 = rng() * Math.PI * 2;
      const rad = 45 + rng() * 115;
      ctx.beginPath();
      ctx.arc(cx + (rng() - 0.5) * 40, cy + (rng() - 0.5) * 40, rad, a0, a0 + 0.9 + rng() * 0.9);
      ctx.stroke();
    }
    ctx.restore();

    // Frothy white soap bubbles clustered around the puddle rim and scattered inside
    for (let i = 0; i < 150; i++) {
      const onRim = i < 105;
      const a = rng() * Math.PI * 2;
      const wobble = 1 + 0.08 * Math.sin(a * 3 + 0.4) + 0.05 * Math.cos(a * 5 - 0.52);
      const dist = onRim
        ? w * (0.35 + rng() * 0.08) * wobble
        : w * Math.sqrt(rng()) * 0.34;
      const bx = cx + Math.cos(a) * dist;
      const by = cy + Math.sin(a) * dist;
      const br = onRim ? (3.5 + rng() * 9.5) : (2 + rng() * 6.5);

      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = onRim ? 'rgba(244, 253, 255, 0.62)' : 'rgba(240, 252, 255, 0.34)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Tiny specular dot on larger bubbles
      if (br > 5) {
        ctx.beginPath();
        ctx.arc(bx - br * 0.32, by - br * 0.32, br * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fill();
      }
    }
  });
}

/**
 * Classic 1986 molded yellow A-frame "CAUTION / WET FLOOR" sign with black
 * triangle, slipping-person pictogram, and handle cutout.
 */
export function createWetFloorSignTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 384, (ctx, w, h) => {
    // Molded safety-yellow plastic gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#ffe14d');
    bg.addColorStop(0.5, '#f6c828');
    bg.addColorStop(1, '#d9a416');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle molded outer plastic bevel
    ctx.strokeStyle = 'rgba(255, 248, 196, 0.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.strokeStyle = 'rgba(120, 82, 8, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Top carry-handle slot
    ctx.fillStyle = '#2d2616';
    ctx.beginPath();
    ctx.roundRect(w * 0.32, 22, w * 0.36, 22, 10);
    ctx.fill();

    // Bold black CAUTION header bar
    ctx.fillStyle = '#181715';
    ctx.fillRect(22, 58, w - 44, 48);
    ctx.fillStyle = '#ffe14d';
    ctx.font = fontFor('wayfinding', 34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CAUTION', w * 0.5, 84);

    // Classic black warning triangle
    const tx = w * 0.5;
    const ty = 200;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 76);
    ctx.lineTo(tx + 78, ty + 62);
    ctx.lineTo(tx - 78, ty + 62);
    ctx.closePath();
    ctx.fillStyle = '#ffe55c';
    ctx.fill();
    ctx.lineWidth = 11;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#181715';
    ctx.stroke();

    // Iconic slipping stick-figure inside the triangle
    ctx.fillStyle = '#181715';
    ctx.strokeStyle = '#181715';
    ctx.lineCap = 'round';
    // Head
    ctx.beginPath();
    ctx.arc(tx + 12, ty - 26, 11, 0, Math.PI * 2);
    ctx.fill();
    // Leaning torso
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(tx + 8, ty - 12);
    ctx.lineTo(tx - 6, ty + 18);
    ctx.stroke();
    // Flailing arms
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(tx + 4, ty - 5);
    ctx.lineTo(tx - 24, ty - 16);
    ctx.moveTo(tx + 5, ty - 4);
    ctx.lineTo(tx + 34, ty + 6);
    ctx.stroke();
    // Slipping legs
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(tx - 6, ty + 18);
    ctx.lineTo(tx - 34, ty + 42);
    ctx.moveTo(tx - 6, ty + 18);
    ctx.lineTo(tx + 16, ty + 44);
    ctx.stroke();
    // Little puddle line under feet
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(tx - 44, ty + 49);
    ctx.lineTo(tx + 42, ty + 49);
    ctx.stroke();

    // Bold WET FLOOR text at bottom
    ctx.fillStyle = '#181715';
    ctx.font = fontFor('wayfinding', 34);
    ctx.fillText('WET', w * 0.5, 304);
    ctx.fillText('FLOOR', w * 0.5, 342);
  });
}

/**
 * Scrub Rush lane texture: black-and-yellow industrial hazard stripes on both
 * borders + soapy floor streaks + bold forward chevrons (tileable along Y for
 * smooth UV scrolling).
 */
export function createRushLaneTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);

    // Subtle soapy wet scrub tint in the lane center
    const centerGrad = ctx.createLinearGradient(0, 0, w, 0);
    centerGrad.addColorStop(0, 'rgba(255, 190, 48, 0.0)');
    centerGrad.addColorStop(0.14, 'rgba(255, 190, 48, 0.28)');
    centerGrad.addColorStop(0.5, 'rgba(255, 224, 110, 0.20)');
    centerGrad.addColorStop(0.86, 'rgba(255, 190, 48, 0.28)');
    centerGrad.addColorStop(1, 'rgba(255, 190, 48, 0.0)');
    ctx.fillStyle = centerGrad;
    ctx.fillRect(0, 0, w, h);

    // Left & right industrial hazard caution-tape borders (seamless 64px repeat)
    const borderW = 28;
    const stripeStep = 64;
    const drawHazardEdge = (x0: number): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, borderW, h);
      ctx.clip();
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(x0, 0, borderW, h);
      ctx.fillStyle = '#1b1c20';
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
    drawHazardEdge(4);
    drawHazardEdge(w - borderW - 4);

    // Faint longitudinal mop-bristle scrub lines
    ctx.strokeStyle = 'rgba(255, 248, 220, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 52; x <= w - 52; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Bold forward-pointing chevrons (pointing toward -V / +Z in lane plane)
    const chevronCount = 4;
    const cellH = h / chevronCount;
    for (let i = 0; i < chevronCount; i++) {
      const cy = i * cellH + cellH * 0.5;
      ctx.beginPath();
      ctx.moveTo(56, cy + 28);
      ctx.lineTo(w * 0.5, cy - 26);
      ctx.lineTo(w - 56, cy + 28);
      ctx.lineTo(w - 56, cy + 6);
      ctx.lineTo(w * 0.5, cy - 48);
      ctx.lineTo(56, cy + 6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 245, 200, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 24, 16, 0.45)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }, { repeatY: true });
}

/**
 * Painted dashed caution landing ring + soapy concentric splash ripples for
 * Murray's Bucket Toss target zone.
 */
export function createLandingRingTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    // Soft aqua interior splash preview
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.46);
    grad.addColorStop(0, 'rgba(130, 240, 255, 0.34)');
    grad.addColorStop(0.75, 'rgba(72, 206, 226, 0.22)');
    grad.addColorStop(0.95, 'rgba(255, 214, 64, 0.45)');
    grad.addColorStop(1, 'rgba(255, 214, 64, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Dashed black & safety-yellow outer ring
    const dashes = 16;
    const step = (Math.PI * 2) / dashes;
    for (let i = 0; i < dashes; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.44, i * step + 0.05, (i + 1) * step - 0.05);
      ctx.strokeStyle = i % 2 === 0 ? '#ffe14d' : '#1b1d22';
      ctx.lineWidth = 11;
      ctx.stroke();
    }

    // Inner foam ripple circle
    ctx.beginPath();
    ctx.arc(cx, cy, w * 0.28, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(240, 253, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

/**
 * Feathered soapy crescent arc with sweeping brush-motion trails for Murray's
 * close-range mop sweep.
 */
export function createSweepArcTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(cx, cy, w * 0.14, cx, cy, w * 0.49);
    grad.addColorStop(0, 'rgba(255, 200, 72, 0.0)');
    grad.addColorStop(0.45, 'rgba(255, 175, 58, 0.34)');
    grad.addColorStop(0.84, 'rgba(255, 224, 108, 0.72)');
    grad.addColorStop(0.95, 'rgba(255, 250, 230, 0.92)');
    grad.addColorStop(1, 'rgba(255, 250, 230, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Concentric mop-sweep streak rings
    for (const frac of [0.32, 0.38, 0.43, 0.46]) {
      ctx.beginPath();
      ctx.arc(cx, cy, w * frac, 0, Math.PI * 2);
      ctx.strokeStyle = frac > 0.42 ? 'rgba(255, 252, 240, 0.65)' : 'rgba(255, 235, 180, 0.35)';
      ctx.lineWidth = frac > 0.42 ? 4 : 2;
      ctx.setLineDash([20, 12]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  });
}

/**
 * Frothy soapy foam wall texture for Murray's Phase 2 Suds Wave (tileable in X
 * around the ring, rising from translucent aqua water at bottom to thick white
 * soap suds at the top crest).
 */
export function createSudsWaveTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(512, 256, (ctx, w, h) => {
    const rng = makeRng(8642);

    // Vertical water-to-foam gradient (V=0 bottom floor -> V=1 top crest)
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(32, 168, 194, 0.76)');
    grad.addColorStop(0.45, 'rgba(82, 218, 236, 0.88)');
    grad.addColorStop(0.78, 'rgba(218, 251, 255, 0.96)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 1.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Dense overlapping soap bubbles (wrapped horizontally so X tiles seamlessly)
    for (let i = 0; i < 240; i++) {
      const yFrac = Math.pow(rng(), 0.72); // denser near top (y=0)
      const x = rng() * w;
      const y = yFrac * h;
      const r = 5 + rng() * 16 * (1.15 - yFrac * 0.45);
      const alpha = 0.25 + (1 - yFrac) * 0.55;

      for (const ox of [-w, 0, w]) {
        if (x + ox + r < 0 || x + ox - r > w) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(244, 253, 255, ${alpha.toFixed(2)})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (r > 8) {
          ctx.beginPath();
          ctx.arc(x + ox - r * 0.3, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.fill();
        }
      }
    }

    // Crisp frothy white lip along the top crest
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.fillRect(0, 0, w, 14);
  }, { repeatX: true, repeatY: false });
}

/**
 * 1986 Sunset Galleria custodial chest name badge ("MURRAY / NIGHT CREW").
 */
export function createNameBadgeTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f8e9b8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1b4744';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#1b4744';
    ctx.fillRect(6, 6, w - 12, 18);
    ctx.fillStyle = '#ffe14d';
    ctx.font = fontFor('official', 11);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NIGHT CREW', w * 0.5, 16);
    ctx.fillStyle = '#1a1b20';
    ctx.font = fontFor('wayfinding', 24);
    ctx.fillText('MURRAY', w * 0.5, 44);
  });
}

/**
 * Circular brass-rimmed pressure gauge dial for Murray's backpack bleach tank.
 */
export function createPressureGaugeTexture(): THREE.CanvasTexture | null {
  return createCanvasTex(128, 128, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.fillStyle = '#f8f5ea';
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();

    // Colored pressure zones: green -> yellow -> red danger
    const arcZone = (a0: number, a1: number, color: string): void => {
      ctx.beginPath();
      ctx.arc(cx, cy, 44, a0, a1);
      ctx.strokeStyle = color;
      ctx.lineWidth = 10;
      ctx.stroke();
    };
    arcZone(Math.PI * 0.8, Math.PI * 1.35, '#2eb872');
    arcZone(Math.PI * 1.35, Math.PI * 1.75, '#f6c828');
    arcZone(Math.PI * 1.75, Math.PI * 2.2, '#e63946');

    // Brass rim
    ctx.beginPath();
    ctx.arc(cx, cy, 57, 0, Math.PI * 2);
    ctx.strokeStyle = '#b98b2c';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Red needle pinned in the high-pressure danger zone
    ctx.strokeStyle = '#c81d25';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 36, cy - 16);
    ctx.stroke();
    ctx.fillStyle = '#1e2026';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  });
}
