// A lit pegboard and printed fascia. Only the paper ticket changes during play.
import * as THREE from 'three';
import { seededRandom } from './textures.ts';
import { drawType } from './typeKit.ts';

export interface WallBuyOffer {
  cost: number;
  kind: string;
}

export interface WallBuyPanel {
  map: THREE.CanvasTexture;
  updateTicket(): void;
}

export function makeWallBuyPanel(name: string, offer: WallBuyOffer, onSale: () => boolean): WallBuyPanel {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 432;
  const ctx = canvas.getContext('2d')!;
  const cream = '#ffefcb', teal = '#125158', ink = '#102f38';
  const rand = seededRandom(name.charCodeAt(0) * 103 + name.length);
  function rect(color: string | CanvasGradient | CanvasPattern, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function disc(color: string, x: number, y: number, radius: number) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  function shade(y: number, height: number, colors: string[]): CanvasGradient {
    const g = ctx.createLinearGradient(0, y, 0, y + height);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  rect(cream, 0, 0, 768, 432);
  rect(teal, 12, 10, 744, 412);
  rect(ink, 20, 60, 728, 280);
  rect(shade(70, 260, ['#50736e', '#d9f3dc', '#b5d7c6', '#93b8ae', '#618680']), 26, 70, 716, 260);
  for (let x = 39; x < 742; x += 23) {
    for (let y = 97; y < 328; y += 23) {
      disc('#ffffff69', x, y + 2, 3.5);
      disc('#274449a8', x, y, 3.5);
    }
  }
  ctx.save();
  ctx.shadowBlur = 28;
  ctx.shadowColor = '#fffcd7';
  rect('#ffffec', 62, 68, 644, 9);
  ctx.restore();

  // Galleria sunburst and the original safety decal.
  ctx.save();
  ctx.translate(53, 42);
  for (let i = -4; i <= 4; i++) {
    ctx.save();
    ctx.rotate(i * 0.35);
    rect('#ffbc62', -2, -24, 4, 8);
    ctx.restore();
  }
  disc('#ffbc62', 0, 0, 13);
  rect(teal, -25, 0, 50, 14);
  rect(cream, -21, 1, 42, 4);
  rect('#ff8467', -15, 8, 30, 3);
  ctx.restore();
  drawType(ctx, 'Emergency Equipment', 93, 35, { role: 'wayfinding', align: 'left', size: 34, tracking: .09, fill: cream, maxWidth: 396 });
  rect('#f79b63', 510, 18, 225, 34);
  drawType(ctx, 'Employee use only', 623, 35, { role: 'martSub', size: 23, fill: ink, maxWidth: 208 });

  // A note left on masking tape, tucked below the gun.
  ctx.save();
  ctx.translate(126, 309);
  ctx.rotate(-.07);
  rect('#243c3959', -91, -13, 184, 35);
  rect('#ffeab0ed', -93, -17, 184, 35);
  drawType(ctx, 'Put it back!  - Gary', 0, 0, { role: 'marker', size: 18, fill: '#293d66', maxWidth: 170 });
  ctx.restore();
  rect(cream, 20, 340, 728, 74);
  for (const [i, color] of ['#ec7050', '#ffad48', teal].entries()) rect(color, 28 + i * 12, 348, 10, 58);
  drawType(ctx, name, 78, 377, { role: 'industrial', shadow: false, align: 'left', size: 56, maxWidth: 409, fill: ink });
  for (const x of [19, 749]) {
    for (const y of [18, 414]) {
      disc(ink, x, y, 7);
      disc('#c7c4ad', x, y - 1, 5);
      rect('#4d615e', x - 4, y - 2, 8, 2);
    }
  }
  for (let i = 0; i < 130; i++) {
    const x = rand() * 768;
    const y = rand() * 8;
    rect('#72583f88', x, i % 2 ? y : 430 - y, rand() * 10, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  let lastPrice: number | undefined;
  let lastKind: string | undefined;
  let lastSale: boolean | undefined;
  function updateTicket() {
    const { cost, kind } = offer;
    const sale = onSale();
    if (cost === lastPrice && kind === lastKind && sale === lastSale) return;
    lastPrice = cost;
    lastKind = kind;
    lastSale = sale;
    const print = sale ? '#fff8da' : ink;
    rect(ink, 502, 342, 240, 70);
    rect(sale ? '#c52f27' : '#ffcf5f', 506, 346, 232, 62);
    drawType(ctx, sale ? 'Clearance' : 'Points', 559, 364, { role: 'martSub', size: 20, fill: print, maxWidth: 95 });
    drawType(ctx, kind === 'ammo' ? 'Refill' : 'Weapon', 559, 388, { role: 'martSub', size: 22, fill: print });
    drawType(ctx, String(cost), 671, 380, { role: 'priceTag', size: 64, fill: print, maxWidth: 120 });
    map.needsUpdate = true;
  }
  updateTicket();
  return { map, updateTicket };
}
