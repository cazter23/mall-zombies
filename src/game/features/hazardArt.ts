import * as THREE from 'three';
import { drawType } from '../../world/typeKit.ts';

// A 1x1 white DataTexture stands in for canvas art where no DOM canvas exists (Node/headless).
function headlessTexture(): THREE.DataTexture {
  const map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Static artwork baked once when each hazard is built. Keep decoration off the gameplay RNG.
export function printTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return headlessTexture();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return headlessTexture();
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function spillMap(oil: boolean): THREE.Texture {
  return printTexture(512, 512, c => {
    let seed = 86;
    const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;
    c.fillStyle = oil ? 'rgba(101,45,7,.55)' : 'rgba(68,135,165,.34)';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 190; i++) {
      const x = random() * 512, y = random() * 512;
      const r = i < 72 ? 28 + 39 * random() : 2 + random() * 10;
      c.beginPath();
      for (let j = 0; j <= 48; j++) {
        const a = j * Math.PI / 24;
        const d = r * (1 + .14 * Math.sin(3 * a + i) + .08 * Math.cos(7 * a - i));
        c.lineTo(x + d * Math.cos(a), y + d * Math.sin(a) * .74);
      }
      c.closePath();
      c.fillStyle = oil ? (i % 3 ? '#893808' : '#a7510b') : 'rgba(98,164,196,.38)';
      c.fill();
      c.strokeStyle = oil ? 'rgba(255,180,55,.62)' : 'rgba(208,253,255,.5)';
      c.lineWidth = oil ? 1.35 : 1;
      c.stroke();
      c.fillStyle = oil ? '#ffd57a' : '#efffff';
      c.fillRect(x - r * .45, y - r * .45, r * .48, 1.6);
    }
  });
}

export function lightMap(): THREE.Texture {
  return printTexture(256, 256, c => {
    const g = c.createLinearGradient(0, 0, 256, 0);
    for (const [x, a] of [[0, 0], [.18, .38], [.5, .94], [.82, .38], [1, 0]] as const) g.addColorStop(x, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 50; i++) {
      c.globalAlpha = .12 + .36 * (i % 4) / 3;
      c.fillRect(i * 73 % 256, 0, 1 + i % 7, 256);
    }
    const fade = c.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(.3, 'rgba(255,255,255,0)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalAlpha = 1;
    c.fillStyle = fade;
    c.fillRect(0, 0, 256, 256);
  });
}

export function saleTag(color: number): THREE.MeshBasicMaterial {
  const map = printTexture(128, 176, c => {
    c.fillStyle = '#' + new THREE.Color(color).getHexString();
    c.beginPath();
    for (const [x, y] of [[0, 36], [36, 0], [92, 0], [128, 36], [128, 176], [0, 176]] as const) c.lineTo(x, y);
    c.fill();
    c.fillStyle = '#fff1cd';
    c.fillRect(7, 43, 114, 125);
    c.beginPath();
    c.arc(64, 21, 10, 0, 2 * Math.PI);
    c.fill();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath();
    c.arc(64, 21, 6, 0, 2 * Math.PI);
    c.fill();
    c.globalCompositeOperation = 'source-over';
    drawType(c, '%', 64, 104, { role: 'marquee', size: 102, fill: '#ba183d' });
  });
  return new THREE.MeshBasicMaterial({ map, alphaTest: .45, side: THREE.DoubleSide });
}
