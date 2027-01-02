// Original instant-film artwork. Each panel is painted once in its shop's print atlas.
import { paintTenantSign } from '../../world/tenantSigns.ts';

export type WindowPrintPainter = (c: CanvasRenderingContext2D, w: number, h: number) => void;

function oval(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

// The same employee sits for three different campaigns.
function portrait(c: CanvasRenderingContext2D, mood: number, ghost = false, mask = false): void {
  const ink = '#301632', skin = mask ? '#a8f5ce' : '#ffba8c';
  c.fillStyle = '#45205e'; c.fillRect(0, 0, 100, 100);
  for (let i = 0; i < 6; i++) {
    c.fillStyle = ['#ec5088', '#ff9669', '#ffdf86'][i % 3];
    c.fillRect(0, 18 + i * 8, 100, 5);
  }
  if (ghost) {
    oval(c, 80, 37, 13, 17, ink);
    oval(c, 80, 86, 20, 38, ink);
    for (const x of [74, 85]) oval(c, x, 36, 2, 3, '#baffdf');
  }
  oval(c, 42, 46, 30, 37, ink);
  oval(c, 42, 102, 42, 29, '#ff487a');
  oval(c, 42, 46, 23, 29, skin);
  oval(c, 32, 21, 16, 8, ink);
  c.fillStyle = '#41ded9'; c.fillRect(17, 27, 50, 5);
  for (const x of [17, 67]) oval(c, x, 57, 3, 6, '#ffdf72');
  c.fillStyle = '#fff4dc'; c.beginPath(); c.moveTo(29, 76); c.lineTo(55, 76);
  c.lineTo(42, 94); c.fill();
  for (const x of [32, 52]) {
    oval(c, x, 43, 7, 7, '#fff5dc');
    oval(c, x, 43, mask ? 1.7 : 4, 5, ink);
  }
  c.lineWidth = 4; c.strokeStyle = ink;
  c.beginPath(); c.moveTo(30, 59); c.quadraticCurveTo(42, 59 + mood * 15, 54, 59); c.stroke();
  if (mask) {
    // The corner of the rejuvenating mask is peeling away.
    c.fillStyle = '#fff6df'; c.beginPath(); c.moveTo(63, 50); c.lineTo(46, 73);
    c.lineTo(69, 68); c.fill();
  }
}

export function skincare(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.scale(w / 200, h / 110);
  c.fillStyle = '#ffe6cc'; c.fillRect(0, 0, 200, 110);
  for (const i of [0, 1]) {
    c.save(); c.translate(4 + i * 98, 5); c.scale(.94, 1);
    portrait(c, i ? 1 : 0, false, !!i); c.restore();
  }
}

export function developing(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.scale(w / 210, h / 125);
  c.fillStyle = '#fff4d8'; c.fillRect(0, 0, 210, 125);
  for (const i of [0, 1]) {
    c.save(); c.translate(5 + i * 103, 5); c.scale(.97, .97);
    portrait(c, 1, !!i);
    if (!i) { c.fillStyle = 'rgba(240,201,145,.48)'; c.fillRect(0, 0, 100, 100); }
    c.restore();
  }
}

export function proofs(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.scale(w / 320, h / 110);
  c.fillStyle = '#fff4d8'; c.fillRect(0, 0, 320, 110);
  for (let i = 0; i < 3; i++) {
    c.save(); c.translate(5 + i * 105, 5); portrait(c, 1 - i); c.restore();
  }
}

export function mascot(worried: boolean): WindowPrintPainter {
  return (c: CanvasRenderingContext2D, w: number, h: number): void => {
    paintTenantSign(c, w, h, 'PRETZEL PALACE', true);
    c.scale(w / 100, h / 100);
    for (const x of [39, 61]) {
      oval(c, x, 39, 8, 10, '#fff1c6');
      oval(c, x + (worried ? -3 : 0), 39, 4, 6, '#321128');
    }
    c.lineWidth = 5; c.strokeStyle = '#ffb538'; c.beginPath();
    c.moveTo(41, 73); c.quadraticCurveTo(50, worried ? 60 : 86, 59, 73); c.stroke();
  };
}
