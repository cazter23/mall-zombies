import * as THREE from 'three';
import { drawType } from '../../world/typeKit.ts';

const ink = '#382832', teal = '#146b70', coral = '#e65368', cream = '#fff3d9', yellow = '#ffce45';

export type CartPaintFn = (c: CanvasRenderingContext2D, w: number, h: number) => void;

export function cartPrint(width: number, height: number, paint: CartPaintFn): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!, width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Kevin commissioned one portrait, then used it for everything, including his staff award.
function mascot(c: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  function patch(color: string, x: number, y: number, w: number, h: number, radius: number | number[]): void {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    c.fill();
    c.stroke();
  }
  c.strokeStyle = ink;
  c.lineWidth = 5;
  const skin = '#ffbf85';
  patch(yellow, -98, -98, 196, 196, 98);
  patch(teal, -58, 39, 116, 50, 21);
  patch(skin, -53, -56, 106, 116, 34);
  patch('#633422', -57, -79, 118, 41, 19);
  patch('#633422', -58, -60, 19, 51, 9);
  patch(ink, -66, -21, 22, 40, 9);
  patch(ink, -20, -14, 6, 12, 3);
  patch(ink, 25, -14, 6, 12, 3);
  patch(cream, -12, 15, 43, 19, [2, 2, 15, 15]);
  c.beginPath();
  c.moveTo(-55, 7);
  c.lineTo(-43, 25);
  c.lineTo(-25, 25);
  c.stroke();
  patch(skin, 52, 0, 19, 39, 10);
  patch(skin, 48, 26, 54, 43, 13);
  patch(cream, 40, 60, 41, 14, 5);
  c.restore();
}

export function cartArtwork(): { header: THREE.CanvasTexture; badge: THREE.CanvasTexture; award: THREE.CanvasTexture } {
  const header = cartPrint(1024, 192, (c, w, h) => {
    c.fillStyle = cream;
    c.fillRect(0, 0, w, h);
    mascot(c, 112, 96, .86);
    drawType(c, 'KIOSK KEVIN', 602, 78, { role: 'kevin', size: 131, tracking: .005, slant: .18,
      fill: teal, shadow: { color: coral, dx: .035, dy: .045 }, maxWidth: 780 });
    c.fillStyle = coral;
    for (const x of [220, 830]) c.fillRect(x, 154, 135, 10);
    drawType(c, 'DISCOUNT EMPORIUM', 592, 161, { role: 'priceTag', size: 40, tracking: .17, fill: ink, maxWidth: 450 });
  });
  const badge = cartPrint(384, 384, (c) => {
    c.fillStyle = cream;
    c.beginPath();
    c.arc(192, 192, 190, 0, Math.PI * 2);
    c.fill();
    mascot(c, 192, 153, 1.27);
    drawType(c, 'KEVIN', 192, 307, { role: 'kevin', size: 59, fill: teal, slant: .16 });
    drawType(c, 'EST. 1986', 192, 350, { role: 'priceTag', size: 24, tracking: .13, fill: ink });
  });
  const award = cartPrint(256, 304, (c, w, h) => {
    c.fillStyle = cream;
    c.fillRect(0, 0, w, h);
    drawType(c, 'EMPLOYEE OF THE MONTH', 128, 26, { role: 'priceTag', size: 27, fill: ink, maxWidth: 234 });
    mascot(c, 128, 144, .95);
    drawType(c, 'Kevin. Again!', 128, 269, { role: 'marker', size: 27, fill: coral, maxWidth: 226 });
  });
  return { header, badge, award };
}

export function paintShutterSlats(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#eddcbf';
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) {
    c.fillStyle = '#af9f87';
    c.fillRect(0, y, w, 4);
    c.fillStyle = cream;
    c.fillRect(0, y + 4, w, 3);
  }
}

export function paintShutter(c: CanvasRenderingContext2D, w: number, h: number, text: string): void {
  paintShutterSlats(c, w, h);
  c.save();
  c.translate(w / 2, h / 2);
  c.rotate(-.055);
  c.fillStyle = ink;
  c.fillRect(-300, -80, 600, 176);
  c.fillStyle = teal;
  c.fillRect(-300, -90, 600, 176);
  c.fillStyle = cream;
  c.fillRect(-292, -82, 584, 160);
  drawType(c, 'KIOSK KEVIN   ★   STORE HOURS', 0, -45, { role: 'priceTag', tracking: .1, size: 29, fill: teal });
  drawType(c, text, 0, 16, { role: 'typewriter', size: 54, tracking: .02, fill: ink, maxWidth: 540 });
  c.fillStyle = '#d3b075';
  for (const x of [-264, 180]) c.fillRect(x, -106, 84, 37);
  c.restore();
}
