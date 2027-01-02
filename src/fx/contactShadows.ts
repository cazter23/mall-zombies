import * as THREE from 'three';
import { atmosphere } from '../config/environment.ts';
import { makeSoftFootprint } from '../world/atmosphereTextures.ts';
import { rampHeightAt, colliderSignature } from '../world/collision.ts';
import type { ColliderList, VaultCollider, VaultRamp } from '../world/collision.ts';
import { cellFor } from '../world/colliderGrid.ts';

interface ContactRamp extends VaultRamp {
  highY?: number;
  lowY?: number;
}

interface NearbyBoxes {
  x: number;
  z: number;
  signature: string;
  boxes: VaultCollider[];
}

export interface ContactShadowZombieLike {
  removed?: boolean;
  state?: string;
  prevPosition: THREE.Vector3;
  position: THREE.Vector3;
  type?: { radius?: number };
}

export interface ContactShadows {
  mesh: THREE.InstancedMesh;
  update(zombies: Iterable<ContactShadowZombieLike>, alpha?: number): void;
  clear(): void;
  dispose(): void;
}

/**
 * One instanced draw, independent of hitboxes, navigation and damage.
 * The floor under a zombie is the highest collider top below its feet. The mall has about 600 colliders, so each zombie
 * remembers the few whose footprint is within `searchMargin` of where it last looked and only checks those, until it has
 * walked further than that or the collider list changed (a door: world/collision.ts colliderSignature). Heights are read
 * from the boxes every frame, so a shutter rolling under a zombie is still followed; a box moved SIDEWAYS in place is not.
 */
export function createContactShadows(scene: THREE.Scene, colliders: ColliderList): ContactShadows {
  const cfg = atmosphere.contact;
  const geometry = new THREE.PlaneGeometry(1, 1); geometry.rotateX(-Math.PI / 2);
  const map = makeSoftFootprint();
  const material = new THREE.MeshBasicMaterial({
    map, color: 0x161c20, transparent: true,
    opacity: cfg.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, cfg.maxZombies);
  mesh.name = 'zombie_contact_shadows'; mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(mesh);
  const transform = new THREE.Object3D(), position = new THREE.Vector3();
  const nearby = new WeakMap<object, NearbyBoxes>(); // zombie -> { x, z, signature, boxes }: the colliders around where it last looked
  function boxesNear(zombie: ContactShadowZombieLike, signature: string): VaultCollider[] {
    let entry = nearby.get(zombie);
    const m = cfg.searchMargin;
    if (!entry) {
      entry = { x: NaN, z: 0, signature: '', boxes: [] };
      nearby.set(zombie, entry);
    }
    if (entry.signature !== signature || !(Math.abs(position.x - entry.x) <= m && Math.abs(position.z - entry.z) <= m)) {
      entry.x = position.x; entry.z = position.z; entry.signature = signature; entry.boxes.length = 0;
      const cell = cellFor(colliders, position.x, position.z, m);
      const source = cell ? cell.boxes : colliders;
      for (let i = 0; i < source.length; i++) {
        const b = source[i];
        if (b.min.x <= position.x + m && b.max.x >= position.x - m && b.min.z <= position.z + m && b.max.z >= position.z - m) entry.boxes.push(b);
      }
    }
    return entry.boxes;
  }
  return {
    mesh,
    update(zombies: Iterable<ContactShadowZombieLike>, alpha = 1) {
      let count = 0;
      const signature = colliderSignature(colliders);
      for (const zombie of zombies) {
        if (count === cfg.maxZombies) break;
        if (zombie.removed || zombie.state === 'spawning' || zombie.state === 'dead') continue;
        position.lerpVectors(zombie.prevPosition, zombie.position, alpha);
        let floor = -Infinity;
        let bestRamp: ContactRamp | null = null;
        for (const b of boxesNear(zombie, signature)) {
          if (b.max.y <= position.y + cfg.floorTolerance && b.max.y > floor && b.min.x <= position.x && b.max.x >= position.x
            && b.min.z <= position.z && b.max.z >= position.z) floor = b.max.y;
        }
        for (const ramp of colliders.ramps ?? []) { // (an escalator: its surface, not the blocks under it)
          const h = rampHeightAt(ramp, position.x, position.z);
          if (h !== null && h <= position.y + cfg.floorTolerance && h > floor) {
            floor = h;
            bestRamp = ramp;
          }
        }
        const height = position.y - floor;
        if (!Number.isFinite(floor) || height >= cfg.fadeHeight) continue;
        const sizeScale = zombie.type?.radius ? Math.max(0.75, Math.min(1.85, zombie.type.radius / 0.42)) : 1;
        const radius = cfg.radius * sizeScale * (1 - Math.max(0, height) / cfg.fadeHeight);
        if (bestRamp) {
          const span = bestRamp.axis === 'x' ? (bestRamp.maxX - bestRamp.minX) : (bestRamp.maxZ - bestRamp.minZ);
          const slope = span > 0 ? Math.atan2((bestRamp.highY ?? 0) - (bestRamp.lowY ?? 0), span) * (bestRamp.dir ?? 1) : 0;
          if (bestRamp.axis === 'x') transform.rotation.set(0, 0, slope);
          else transform.rotation.set(-slope, 0, 0);
          transform.position.set(position.x, floor + cfg.lift + 0.015, position.z);
        } else {
          transform.rotation.set(0, 0, 0);
          transform.position.set(position.x, floor + cfg.lift, position.z);
        }
        transform.scale.set(radius * 2, 1, radius * 2 * cfg.depthRatio); transform.updateMatrix();
        mesh.setMatrixAt(count++, transform.matrix);
      }
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { mesh.count = 0; },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); map.dispose(); },
  };
}
