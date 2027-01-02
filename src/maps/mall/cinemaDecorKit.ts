// Small map-owned primitives for cinema dressing. World coordinates keep the
// existing coplanar checks meaningful; no collision is added by these helpers.
import * as THREE from 'three';
import { drawType } from '../../world/typeKit.ts';
import { printedMaterial, type createMapKit } from '../../world/mapKit.ts';

export type CinemaFacing = 1 | -1 | 'x+' | 'x-' | 'floor';
export type CinemaDecorMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'mat' | 'group'>;
export type CinemaDecorPalette = Record<string, number>;

export interface CinemaDecorKit<P extends CinemaDecorPalette = CinemaDecorPalette> {
  box(
    name: string,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    d: number,
    color: THREE.ColorRepresentation,
    options?: THREE.MeshStandardMaterialParameters,
  ): THREE.Mesh;
  cyl(
    name: string,
    x: number,
    h: number,
    z: number,
    radius: number,
    height: number,
    color: THREE.ColorRepresentation,
    rotation?: [number, number, number],
    options?: THREE.MeshStandardMaterialParameters,
    sides?: number,
  ): THREE.Mesh;
  panel(
    name: string,
    canvas: HTMLCanvasElement,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
  ): THREE.Mesh;
  canvas(w?: number, h?: number): HTMLCanvasElement;
  placard(
    name: string,
    lines: string,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    facing?: CinemaFacing,
    base?: string,
    ink?: string,
  ): THREE.Mesh;
  tag<T extends THREE.Object3D>(m: T, name: string): T;
  y(h: number): number;
  colors: P;
}

export function cinemaDecorKit<P extends CinemaDecorPalette = CinemaDecorPalette>(
  kit: CinemaDecorMapKit,
  palette: P,
  floorY = 0,
): CinemaDecorKit<P> {
  const y = (h: number): number => floorY + h;
  function tag<T extends THREE.Object3D>(m: T, name: string): T {
    m.name = `cinema_decor_${name}`;
    m.userData.cinemaDetail = true;
    return m;
  }
  function box(
    name: string,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    d: number,
    color: THREE.ColorRepresentation,
    options: THREE.MeshStandardMaterialParameters = {},
  ): THREE.Mesh {
    return tag(kit.box(x - w / 2, y(h), z - d / 2, x + w / 2, y(h + height), z + d / 2,
      kit.mat(color, options), { collide: false }), name);
  }
  function cyl(
    name: string,
    x: number,
    h: number,
    z: number,
    radius: number,
    height: number,
    color: THREE.ColorRepresentation,
    rotation: [number, number, number] = [0, 0, 0],
    options: THREE.MeshStandardMaterialParameters = {},
    sides = 10,
  ): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, sides), kit.mat(color, options));
    m.position.set(x, y(h), z);
    m.rotation.set(...rotation);
    kit.group.add(m);
    return tag(m, name);
  }
  function panel(
    name: string,
    canvas: HTMLCanvasElement,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    facing: CinemaFacing = 1,
  ): THREE.Mesh {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, height), printedMaterial(texture));
    m.position.set(x, y(h), z);
    m.rotation.y = facing === -1 ? Math.PI : facing === 'x+' ? Math.PI / 2 : facing === 'x-' ? -Math.PI / 2 : 0;
    if (facing === 'floor') m.rotation.x = -Math.PI / 2;
    kit.group.add(m);
    return tag(m, name);
  }
  function canvas(w = 512, h = 384): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function placard(
    name: string,
    lines: string,
    x: number,
    h: number,
    z: number,
    w: number,
    height: number,
    facing: CinemaFacing = 1,
    base = '#49354d',
    ink = '#efdfbf',
  ): THREE.Mesh {
    const c = canvas(512, Math.round(512 * height / w));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = base; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.strokeRect(9, 9, c.width - 18, c.height - 18);
    const text = lines.split('\n');
    const size = Math.min(34, c.height / (text.length + 1) * .7);
    text.forEach((s, i) => drawType(ctx, s, c.width / 2, c.height * (i + 1) / (text.length + 1),
      { role: 'wayfinding', size, fill: ink, maxWidth: c.width - 50 }));
    return panel(name, c, x, h, z, w, height, facing);
  }
  return { box, cyl, panel, canvas, placard, tag, y, colors: palette };
}
