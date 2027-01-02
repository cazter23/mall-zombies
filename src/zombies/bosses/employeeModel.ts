import * as THREE from 'three';
import type { PaintMarker } from '../shopperBake.ts';
import type { ArmJoints, ModelBlockFn } from '../zombieModel.ts';

interface CostumePiece {
  color: number;
  size: [number, number, number];
  at: [number, number, number];
  tilt?: number;
}

interface CostumeRing {
  radius: number;
  tube: number;
  radialSegments: number;
  segments: number;
  color: number;
  at: [number, number, number];
}

interface EmployeeCostume {
  torso?: CostumePiece[];
  head?: CostumePiece[];
  hand?: CostumePiece[];
  ring?: CostumeRing;
}

export interface DressEmployeeType {
  costume?: EmployeeCostume;
}

export interface DressEmployeeBones {
  upper: THREE.Group;
  neck: THREE.Group;
  arms: readonly ArmJoints[];
  mat: (color: number) => THREE.Material | PaintMarker;
  block: ModelBlockFn;
  ownedGeometry: THREE.BufferGeometry[];
}

export interface WhiteboardConfig {
  pieces: readonly CostumePiece[];
  offset: [number, number, number];
}

export interface WhiteboardHandle {
  show(position: THREE.Vector3, yaw: number): void;
  hide(): void;
  dispose(): void;
}

// Costume parts share the skeleton's materials/geometry ownership and animated bones.
export function dressEmployee(type: DressEmployeeType, { upper, neck, arms, mat, block, ownedGeometry }: DressEmployeeBones): void {
  const slots: [keyof Pick<EmployeeCostume, 'torso' | 'head' | 'hand'>, THREE.Object3D][] = [
    ['torso', upper],
    ['head', neck],
    ['hand', arms[1].elbow],
  ];
  for (const [key, bone] of slots) {
    for (const p of type.costume?.[key] ?? []) {
      const mesh = block(mat(p.color), ...p.size, ...p.at, bone);
      mesh.rotation.z = p.tilt ?? 0;
    }
  }
  const ring = type.costume?.ring;
  if (ring) {
    const geometry = new THREE.TorusGeometry(ring.radius, ring.tube, ring.radialSegments, ring.segments);
    ownedGeometry.push(geometry);
    block(mat(ring.color), 1, 1, 1, ...ring.at, arms[1].elbow, geometry);
  }
}

export function createWhiteboard(scene: THREE.Scene, cfg: WhiteboardConfig): WhiteboardHandle {
  const root = new THREE.Group();
  root.name = 'managerWhiteboard';
  root.userData.dynamic = true;
  root.visible = false;
  for (const p of cfg.pieces) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...p.size), new THREE.MeshStandardMaterial({ color: p.color }));
    mesh.position.set(...p.at);
    mesh.rotation.z = p.tilt ?? 0;
    root.add(mesh);
  }
  scene.add(root);
  return {
    show(position: THREE.Vector3, yaw: number): void {
      root.position.copy(position).add(new THREE.Vector3(...cfg.offset).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
      root.rotation.y = yaw;
      root.visible = true;
    },
    hide(): void { root.visible = false; },
    dispose(): void {
      root.removeFromParent();
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else if (m) m.dispose();
      });
    },
  };
}
