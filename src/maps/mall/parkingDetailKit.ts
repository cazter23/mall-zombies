import * as THREE from 'three';
import type { MapSignOptions, createMapKit } from '../../world/mapKit.ts';

export type ParkingDetailFacing = 'floor' | 'x+' | 'x-' | 'z+' | 'z-';
export type ParkingDetailMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'sign' | 'mat' | 'group'>;

export interface ParkingDetailKit {
  box(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    rotation?: [number, number, number] | null,
  ): THREE.Mesh;
  rod(
    name: string,
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    material: THREE.Material,
    sides?: number,
  ): THREE.Mesh;
  sign(name: string, text: string, options: MapSignOptions): THREE.Mesh;
  plane(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    material: THREE.Material,
    facing?: ParkingDetailFacing,
  ): THREE.Mesh;
  labelMaterial(canvas: HTMLCanvasElement, options?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial;
  mat: ParkingDetailMapKit['mat'];
  group: THREE.Group;
}

// Small procedural props share the map kit's materials and resource lifecycle.
export function createParkingDetailKit(kit: ParkingDetailMapKit, prefix = 'parking_detail'): ParkingDetailKit {
  function box(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    rotation: [number, number, number] | null = null,
  ): THREE.Mesh {
    const mesh = kit.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2,
      material, { name: `${prefix}_${name}`, collide: false });
    if (rotation) mesh.rotation.set(...rotation);
    return mesh;
  }
  function rod(
    name: string,
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    material: THREE.Material,
    sides = 6,
  ): THREE.Mesh {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const delta = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), sides), material);
    mesh.position.copy(a).add(b).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    mesh.name = `${prefix}_${name}`;
    kit.group.add(mesh);
    return mesh;
  }
  function sign(name: string, text: string, options: MapSignOptions): THREE.Mesh {
    const mesh = kit.sign(text, options);
    mesh.name = `${prefix}_${name}`;
    return mesh;
  }
  function plane(
    name: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    material: THREE.Material,
    facing: ParkingDetailFacing = 'floor',
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    if (facing === 'floor') mesh.rotation.x = -Math.PI / 2;
    if (facing === 'x+') mesh.rotation.y = Math.PI / 2;
    if (facing === 'x-') mesh.rotation.y = -Math.PI / 2;
    mesh.name = `${prefix}_${name}`;
    kit.group.add(mesh);
    return mesh;
  }
  function labelMaterial(
    canvas: HTMLCanvasElement,
    options: THREE.MeshStandardMaterialParameters = {},
  ): THREE.MeshStandardMaterial {
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: .95, ...options });
  }
  return { box, rod, sign, plane, labelMaterial, mat: kit.mat, group: kit.group };
}
