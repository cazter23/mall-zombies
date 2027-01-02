// =============================================================================
// THE ATRIUM'S MURALS (config/atrium.js murals): the ground floor's long south wall (the one shared with the Main Hallway)
// was 18 m of bare beige between its two doorways. Three painted 1986 sunset panels now run above the doors' height, each in
// a brass frame: a striped retro sun over a neon grid, palm silhouettes, and the mall's promises lettered across them.
// Paint, so they take the room's light (world/mapKit.js printedMaterial); one canvas and one draw call per panel, the frame
// is plain geometry the static batcher merges. Decoration only: nothing here collides.
//
//   buildAtriumMurals({ kit, layout })   layout = LAYOUT.atrium (rect: the room)
// =============================================================================

import * as THREE from 'three';
import { atriumDetails } from '../../config/atrium.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import { printedMaterial } from '../../world/mapKit.ts';
import { seededRandom } from '../../world/textures.ts';
import { drawType } from '../../world/typeKit.ts';

export interface MuralPanelSpec {
  title: string;
  sub?: string;
  seed?: number;
  sunAt?: number;
}

export interface AtriumMuralsLayout {
  rect: { minZ: number };
}

export interface BuildAtriumMuralsOptions {
  kit: ReturnType<typeof createMapKit>;
  layout: AtriumMuralsLayout;
}

/** Paints one mural panel onto a canvas context (pixels). Pure drawing: no textures, no scene. */
export function paintMural(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  { title, sub, seed = 1, sunAt = 0.5 }: MuralPanelSpec,
): void {
  const rand = seededRandom(seed);
  const horizon = h * 0.64;
  // Sky: dusk purple down to a hot orange horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#2b1a4a');
  sky.addColorStop(0.45, '#8c2f6b');
  sky.addColorStop(0.8, '#f0605e');
  sky.addColorStop(1, '#ffb35c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  // The retro sun: a disc, cut by horizontal stripes that thicken towards the horizon.
  const sx = w * sunAt, r = h * 0.34;
  const sun = ctx.createLinearGradient(0, horizon - r, 0, horizon);
  sun.addColorStop(0, '#ffe58a');
  sun.addColorStop(1, '#ff6f91');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(sx, horizon, r, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#e8546a';
  for (let i = 0; i < 5; i++) {
    const t = i / 5;
    const y = horizon - r * (0.62 - t * 0.6);
    ctx.fillRect(sx - r, y, r * 2, 2 + i * (h * 0.012));
  }
  // The ground: a plum floor with a neon perspective grid running to the horizon.
  ctx.fillStyle = '#2a1838';
  ctx.fillRect(0, horizon, w, h - horizon);
  ctx.strokeStyle = 'rgba(255, 94, 168, 0.75)';
  ctx.lineWidth = Math.max(1, h * 0.006);
  for (let i = -14; i <= 14; i++) {
    ctx.beginPath();
    ctx.moveTo(sx + i * (w / 28), horizon);
    ctx.lineTo(sx + i * (w / 5), h);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(99, 230, 255, 0.6)';
  for (let i = 1; i <= 5; i++) {
    const y = horizon + (h - horizon) * (i / 5) ** 1.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // Palm silhouettes at both ends.
  ctx.fillStyle = '#1d1028';
  for (const [x, lean] of [[w * 0.06, 1], [w * 0.94, -1]]) {
    const base = h * 0.98, top = h * (0.18 + rand() * 0.08);
    const tipX = x + lean * h * 0.12;
    ctx.beginPath();
    ctx.moveTo(x - h * 0.025, base);
    ctx.quadraticCurveTo(x + lean * h * 0.02, (base + top) / 2, tipX - h * 0.012, top);
    ctx.lineTo(tipX + h * 0.012, top);
    ctx.quadraticCurveTo(x + lean * h * 0.05, (base + top) / 2, x + h * 0.025, base);
    ctx.fill();
    for (let f = 0; f < 6; f++) { // fronds: long curved leaves from the crown
      const a = -Math.PI * (0.05 + f * 0.18) + (rand() - 0.5) * 0.2;
      const len = h * (0.2 + rand() * 0.08);
      ctx.beginPath();
      ctx.moveTo(tipX, top);
      ctx.quadraticCurveTo(tipX + Math.cos(a) * len * 0.6, top + Math.sin(a) * len * 0.4 - h * 0.03,
        tipX + Math.cos(a) * len, top + Math.sin(a) * len * 0.5 + h * 0.05);
      ctx.quadraticCurveTo(tipX + Math.cos(a) * len * 0.5, top + Math.sin(a) * len * 0.3, tipX, top);
      ctx.fill();
    }
  }
  // Lettering: the title in a chunky display face with a hot-pink drop shadow, the line under it in a clean grotesk.
  drawType(ctx, title, w / 2, h * 0.27, { role: 'chrome', size: h * 0.24, maxWidth: w * 0.78, fill: '#fff1d6', shadow: { color: '#ff3d8b', dx: 0.06, dy: 0.06 } });
  if (sub) drawType(ctx, sub, w / 2, h * 0.45, { role: 'wayfinding', size: h * 0.1, maxWidth: w * 0.7, fill: '#ffe9b8' });
}

export function buildAtriumMurals({ kit, layout }: BuildAtriumMuralsOptions): THREE.Group {
  const M = atriumDetails.murals;
  const A = layout.rect;
  const group = new THREE.Group();
  group.name = 'atrium_murals';
  kit.group.add(group);
  const brass = kit.mat(M.frame.color, { roughness: 0.4, metalness: 0.45 });
  const surround = kit.mat(0x4b304e);
  const warmLamp = kit.mat(0xffebd0, { emissive: 0xffd59e, emissiveIntensity: 0.85, roughness: 0.3 });
  const wallZ = A.minZ; // (the south wall's face inside the room)
  M.panels.forEach((panel, i) => {
    const w = panel.to - panel.from, h = M.top - M.bottom;
    const cx = (panel.from + panel.to) / 2, cy = (M.bottom + M.top) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(2048, Math.round(w * M.pixelsPerMetre));
    canvas.height = Math.round(h * M.pixelsPerMetre);
    const ctx = canvas.getContext('2d');
    if (ctx) paintMural(ctx, canvas.width, canvas.height, { ...panel, seed: 1986 + i });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), printedMaterial(texture));
    mesh.position.set(cx, cy, wallZ + M.standOff);
    mesh.name = `atrium_mural_${i}`;
    group.add(mesh);
    // Stepped moulding surround: recessed inner brass bead (proud to +0.095) + deeper outer plum casing (+0.070).
    const t = M.frame.width, ot = 0.085;
    const z0 = wallZ, zInner = wallZ + 0.095, zOuter = wallZ + 0.068;
    // Inner stepped brass frame
    kit.box(panel.from - t, M.bottom - t, z0, panel.to + t, M.bottom, zInner, brass, { collide: false, name: 'atrium_mural_frame' });
    kit.box(panel.from - t, M.top, z0, panel.to + t, M.top + t, zInner, brass, { collide: false, name: 'atrium_mural_frame' });
    kit.box(panel.from - t, M.bottom, z0, panel.from, M.top, zInner, brass, { collide: false, name: 'atrium_mural_frame' });
    kit.box(panel.to, M.bottom, z0, panel.to + t, M.top, zInner, brass, { collide: false, name: 'atrium_mural_frame' });
    // Outer stepped architectural casing surround (no overlap with inner frame)
    kit.box(panel.from - t - ot, M.bottom - t - ot, z0, panel.to + t + ot, M.bottom - t, zOuter, surround, { collide: false, name: 'atrium_mural_surround' });
    kit.box(panel.from - t - ot, M.top + t, z0, panel.to + t + ot, M.top + t + ot, zOuter, surround, { collide: false, name: 'atrium_mural_surround' });
    kit.box(panel.from - t - ot, M.bottom - t, z0, panel.from - t, M.top + t, zOuter, surround, { collide: false, name: 'atrium_mural_surround' });
    kit.box(panel.to + t, M.bottom - t, z0, panel.to + t + ot, M.top + t, zOuter, surround, { collide: false, name: 'atrium_mural_surround' });
    // Brass picture-light sconces mounted above each mural (well below arcade neon tube at y = 5.4)
    const sconceXs = w > 4.0 ? [cx - w * 0.26, cx + w * 0.26] : [cx];
    const sconceY = M.top + t + ot + 0.12;
    for (const sx of sconceXs) {
      kit.box(sx - 0.11, sconceY - 0.05, wallZ, sx + 0.11, sconceY + 0.05, wallZ + 0.03, brass, { collide: false, name: 'mural_sconce_plate' });
      kit.box(sx - 0.02, sconceY - 0.018, wallZ + 0.03, sx + 0.02, sconceY + 0.018, wallZ + 0.30, brass, { collide: false, name: 'mural_sconce_arm' });
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.58, 8), brass);
      shade.rotation.z = Math.PI / 2;
      shade.position.set(sx, sconceY - 0.01, wallZ + 0.32);
      shade.name = 'mural_sconce_hood';
      group.add(shade);
      kit.box(sx - 0.26, sconceY - 0.06, wallZ + 0.295, sx + 0.26, sconceY - 0.046, wallZ + 0.345, warmLamp, { collide: false, name: 'mural_sconce_bulb' });
    }
  });
  return group;
}
