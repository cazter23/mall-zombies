// Canvas artwork with a distinct cinema print language; textures belong to the
// returned mesh and are disposed with the map. No font downloads are needed.
import { cinemaDecorKit, type CinemaDecorKit, type CinemaDecorMapKit, type CinemaDecorPalette, type CinemaFacing } from './cinemaDecorKit.ts';
import * as THREE from 'three';
import { drawType } from '../../world/typeKit.ts';
import { printedMaterial } from '../../world/mapKit.ts';

interface CinemaPrintAtlas {
  sheet: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  material: THREE.MeshLambertMaterial;
  next: number;
}

const atlases = new WeakMap<object, CinemaPrintAtlas>();

export interface CinemaPrintKit<P extends CinemaDecorPalette = CinemaDecorPalette> extends CinemaDecorKit<P> {
  printPanel(
    name: string,
    art: HTMLCanvasElement,
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
  ): THREE.Mesh;
  form(
    name: string,
    lines: string[],
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
  ): THREE.Mesh;
  label(
    name: string,
    title: string,
    sub: string,
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
    base?: string,
  ): THREE.Mesh;
}

export function cinemaPrint<P extends CinemaDecorPalette = CinemaDecorPalette>(
  kit: CinemaDecorMapKit,
  palette: P,
  floorY = 0,
): CinemaPrintKit<P> {
  const h = cinemaDecorKit(kit, palette, floorY);
  // A map-local sheet lets printed props share material and static batches.
  function printPanel(
    name: string,
    art: HTMLCanvasElement,
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing: CinemaFacing = 1,
  ): THREE.Mesh {
    let a = atlases.get(kit);
    if (!a) {
      const sheet = h.canvas(2048, 2048);
      const texture = new THREE.CanvasTexture(sheet);
      texture.colorSpace = THREE.SRGBColorSpace;
      a = { sheet, texture, material: printedMaterial(texture), next: 0 };
      atlases.set(kit, a);
    }
    const slot = a.next++;
    if (slot >= 32) throw new Error('Cinema print sheet is full');
    const col = slot % 4, row = Math.floor(slot / 4);
    a.sheet.getContext('2d')!.drawImage(art, col * 512 + 2, row * 256 + 2, 508, 252);
    a.texture.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(w, height);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (col * 512 + 3 + uv.getX(i) * 506) / 2048,
        1 - (row * 256 + 3 + (1 - uv.getY(i)) * 250) / 2048);
    }
    const m = new THREE.Mesh(geo, a.material);
    m.position.set(x, floorY + y, z);
    m.rotation.y = facing === -1 ? Math.PI : facing === 'x+' ? Math.PI / 2 : facing === 'x-' ? -Math.PI / 2 : 0;
    kit.group.add(m);
    return h.tag(m, name);
  }
  function form(
    name: string,
    lines: string[],
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
  ): THREE.Mesh {
    const cv = h.canvas(512, 640);
    const c = cv.getContext('2d')!;
    c.fillStyle = '#eee3c8'; c.fillRect(0, 0, 512, 640);
    c.fillStyle = '#494d49'; c.textAlign = 'left';
    const ink = '#494d49';
    const ab = { align: 'left' as const, baseline: 'alphabetic' as const };
    drawType(c, 'SUNSET CINEMA', 34, 52, { role: 'marquee', size: 26, fill: ink, maxWidth: 440, ...ab });
    drawType(c, 'OPERATIONS / COPY 02', 34, 79, { role: 'typewriter', size: 15, fill: ink, maxWidth: 440, ...ab });
    c.strokeStyle = '#a9b5ac'; c.lineWidth = 2;
    for (let ly = 125; ly < 600; ly += 54) { c.beginPath(); c.moveTo(25, ly); c.lineTo(487, ly); c.stroke(); }
    lines.forEach((line, i) => drawType(c, line, 34, 115 + i * 108, { role: 'typewriter', size: 21, fill: ink, maxWidth: 450, ...ab }));
    c.save(); c.translate(300, 535); c.rotate(-.12); c.strokeStyle = '#97554d';
    c.strokeRect(-125, -26, 250, 48);
    drawType(c, 'RETAIN INDEFINITELY', -117, 6, { role: 'stencil', size: 22, fill: '#97554d', maxWidth: 236, ...ab });
    c.restore();
    return printPanel(name, cv, x, y, z, w, height, facing);
  }
  function label(
    name: string,
    title: string,
    sub: string,
    x: number,
    y: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
    base = '#52374d',
  ): THREE.Mesh {
    const cv = h.canvas(768, 256);
    const c = cv.getContext('2d')!;
    c.fillStyle = base; c.fillRect(0, 0, 768, 256);
    c.strokeStyle = '#c6a675'; c.lineWidth = 4; c.strokeRect(12, 12, 744, 232);
    drawType(c, title, 384, 110, { role: 'marquee', size: 80, fill: ['#f8e9c4', '#d8b878'], maxWidth: 690, outline: { color: '#2a1a28', width: 0.05 } });
    drawType(c, sub, 384, 198, { role: 'cinemaBody', size: 26, fill: '#f2e2bf', maxWidth: 690, caps: 'upper', tracking: 0.12 });
    return printPanel(name, cv, x, y, z, w, height, facing);
  }
  return { ...h, printPanel, form, label };
}
