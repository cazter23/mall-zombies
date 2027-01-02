import * as THREE from 'three';
import type { WeaponMounts } from './upgradeParts.ts';

export interface ShortBarrelModel {
  root: THREE.Object3D;
  mounts?: WeaponMounts;
}

export interface ShortBarrelController {
  shift: number;
  show(on: boolean): void;
}

interface ShortBarrelVariant {
  mesh: THREE.Mesh;
  original: THREE.BufferGeometry;
  shortened: THREE.BufferGeometry;
}

// Reversible front-geometry variants, in mount-parent coordinates. The existing hinge and
// contact-trip animation transforms stay intact; no per-frame vertex work or allocation.
export function prepareShortBarrel(model: ShortBarrelModel, span: number, factor: number): ShortBarrelController | null {
  const mount = model.mounts?.barrel;
  if (!mount) return null;
  const parent = mount.parent ?? model.root;
  parent.updateWorldMatrix(true, true);
  const cut = mount.position[2] + span;
  const variants: ShortBarrelVariant[] = [];
  const into = new THREE.Matrix4(), back = new THREE.Matrix4(), point = new THREE.Vector3();
  parent.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    into.copy(parent.matrixWorld).invert().multiply(mesh.matrixWorld); back.copy(into).invert();
    const original = mesh.geometry, shortened = original.clone(), positions = shortened.attributes.position;
    let changed = false;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(into);
      if (point.z >= cut) continue;
      point.z = cut + (point.z - cut) * factor; point.applyMatrix4(back);
      positions.setXYZ(i, point.x, point.y, point.z); changed = true;
    }
    if (changed) { shortened.computeVertexNormals(); shortened.computeBoundingBox(); shortened.computeBoundingSphere(); variants.push({ mesh, original, shortened }); }
    else shortened.dispose();
  });
  for (const { original, shortened } of variants) {
    let disposing = false;
    original.addEventListener('dispose', () => { if (!disposing) { disposing = true; shortened.dispose(); } });
    shortened.addEventListener('dispose', () => { if (!disposing) { disposing = true; original.dispose(); } });
  }
  return { shift: span * (1 - factor), show(on: boolean) { for (const v of variants) v.mesh.geometry = on ? v.shortened : v.original; } };
}
