// =============================================================================
// WALL BUY DISPLAY
// The employee equipment station shares its price tag with the interaction system.
// The gun never moves on the wall, so its parts are merged into one mesh per material (mergeByMaterial): a gun model is
// 25-50 meshes, and seven wall buys were ~260 draw calls the static batcher never saw (they aren't in the map's group).
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeWallBuyPanel, type WallBuyOffer } from './wallBuyPanel.ts';

export interface WallBuyDisplayConfig {
  width: number;
  height: number;
  gunScale: number;
  standOff: number;
}

export interface CreateWallBuyDisplayOptions {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  name: string;
  offer: WallBuyOffer;
  onSale: () => boolean;
  gunModel: THREE.Object3D;
  cfg: WallBuyDisplayConfig;
}

interface MergePart {
  g: THREE.BufferGeometry;
  mesh: THREE.Mesh;
}

/** Merges a still model's meshes into one per material, in the model's own space (same look, far fewer draw calls). Parts that
 * can't merge (instanced, multi-material, odd attributes) are kept as they are. Returns a new Group to use in its place. */
export function mergeByMaterial(model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const toModel = model.matrixWorld.clone().invert();
  const groups = new Map<THREE.Material, MergePart[]>(); // material -> [geometry in model space]
  const keep: THREE.Mesh[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o instanceof THREE.InstancedMesh || Array.isArray(o.material) || !o.visible) { keep.push(o); return; }
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toModel, o.matrixWorld));
    let list = groups.get(o.material);
    if (!list) { list = []; groups.set(o.material, list); }
    list.push({ g, mesh: o });
  });
  const out = new THREE.Group();
  out.name = model.name;
  out.position.copy(model.position); // (the root's own place carries over: the parts were baked relative to it)
  out.rotation.copy(model.rotation);
  out.scale.copy(model.scale);
  for (const [material, parts] of groups) {
    // Every part needs the same attributes to merge: drop uv where some part has none (an untextured material ignores it).
    const hasUv = parts.every((p) => p.g.attributes.uv);
    if (!hasUv) for (const p of parts) if (p.g.attributes.uv) p.g.deleteAttribute('uv');
    const merged = parts.length > 1 ? mergeGeometries(parts.map((p) => p.g), false) : parts[0].g;
    if (!merged) { for (const p of parts) keep.push(p.mesh); continue; }
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `${model.name || 'model'}_merged`;
    out.add(mesh);
  }
  for (const o of keep) { // (unmerged parts keep their exact place)
    const copy = o.clone();
    copy.matrixAutoUpdate = false;
    copy.matrix.multiplyMatrices(toModel, o.matrixWorld);
    out.add(copy);
  }
  return out;
}

/**
 * @param position  point on the wall surface (center of the display)
 * @param normal    unit vector pointing out of the wall
 * @param name      weapon name for the printed label
 * @param gunModel  the gun (no hands), pointing down its -Z; it's hung sideways along the wall
 * @param cfg       { width, height, gunScale, standOff } (config/feel.ts -> wallBuyDisplay)
 */
export function createWallBuyDisplay({ position, normal, name, offer, onSale, gunModel, cfg }: CreateWallBuyDisplayOptions): THREE.Group {
  const group = new THREE.Group();
  group.position.copy(position);
  // Face out of the wall: the group's +Z points along the wall normal.
  group.lookAt(position.x + normal.x, position.y + normal.y, position.z + normal.z);

  const { width, height, standOff } = cfg;
  const { map, updateTicket } = makeWallBuyPanel(name, offer, onSale);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
  face.name = 'equipmentPanel';
  face.position.z = 0.031;
  face.onBeforeRender = updateTicket;
  group.add(face);

  // Recess the lit face inside a single enamel shell with raised lips and two mounting pegs (flush at z=0, never behind the wall).
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(width, height, 0.03).translate(0, 0, 0.015)];
  for (const side of [-1, 1]) {
    parts.push(new THREE.BoxGeometry(width, 0.012, 0.065).translate(0, side * (height / 2 - 0.006), 0.06));
    parts.push(new THREE.BoxGeometry(0.012, height - 0.024, 0.045).translate(side * (width / 2 - 0.006), 0, 0.05));
    parts.push(new THREE.CylinderGeometry(0.012, 0.012, standOff - 0.03, 8)
      .rotateX(Math.PI / 2).translate(side * 0.12, 0.04, (standOff + 0.03) / 2));
  }
  group.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0x276164, roughness: 0.45 })));

  const gun = mergeByMaterial(gunModel); // (built at the origin, so merging bakes only its own parts' places)
  gun.rotation.y = Math.PI / 2; // muzzle points along the wall (to the left), left side faces out
  // Fit and center on the pegboard between the tube and nameplate.
  const rawBounds = new THREE.Box3().setFromObject(gun);
  const rawSize = rawBounds.getSize(new THREE.Vector3());
  const fitScale = Math.min(
    cfg.gunScale,
    (cfg.width * 0.80) / Math.max(rawSize.x, 1e-3),
    (cfg.height * 0.51) / Math.max(rawSize.y, 1e-3),
  );
  gun.scale.setScalar(fitScale);
  gun.updateMatrixWorld(true);
  const fittedBounds = new THREE.Box3().setFromObject(gun);
  const fittedCenter = fittedBounds.getCenter(new THREE.Vector3());
  const zOffset = Math.max(cfg.standOff - fittedCenter.z, 0.036 - fittedBounds.min.z);
  gun.position.set(-fittedCenter.x, 0.03 - fittedCenter.y, zOffset);
  group.add(gun);

  return group;
}
