// Bounded cosmetic world impacts. Collision decides whether a bullet reached world geometry;
// a visual ray then finds the real surface (simplified collision boxes aren't always visible).
//
// THE SURFACE CACHE. A shot must not walk the map: the mall is ~2,200 meshes after batching. The meshes a mark can land
// on are listed once, in two sets:
//   still   everything not under a userData.dynamic parent, each with its world box. The map's rule is that these never
//           move; a shot only ray-tests the ones whose box its ray crosses. Whether one is hidden (Graphics > Small
//           detail hides far posters) is still asked at the shot, of those few.
//   moving  everything under a userData.dynamic parent (the claw cabinet, Kevin's cart, hazard rigs...): no box is kept;
//           their matrices are refreshed and they are ray-tested at every shot, as before.
// The lists are rebuilt on the next shot after refresh(): createGame calls it when a barrier starts or finishes opening,
// main.ts after static batching, and clear() (a new run) does it too. Code that adds, removes or re-parents map meshes
// some other way must call refresh().
// A big still mesh (a static batch) is also not ray-tested triangle by triangle: it gets a triangle grid the first time
// a ray needs it (fx/triangleGrid.ts, impacts.grid), or at start-up in the browser (prepare()).
import * as THREE from 'three';
import { impacts } from '../config/impacts.ts';
import { perf } from '../config/performance.ts';
import { seededRandom } from '../world/textures.ts';
import { buildImpactModel } from './impactModels.ts';
import { canGrid, buildTriangleGrid, gridRaycast } from './triangleGrid.ts';
import type { TriangleGrid, TriangleGridHit } from './triangleGrid.ts';

interface StillEntry {
  mesh: THREE.Mesh;
  box: THREE.Box3;
}

interface StillGrid {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  cols: number;
  rows: number;
  cellSize: number;
  cells: number[][];
  stamp: Uint32Array;
  stampGen: number;
}

interface SurfaceCache {
  still: StillEntry[];
  moving: THREE.Mesh[];
  rootGroups: { root: THREE.Object3D; meshes: THREE.Mesh[] }[];
  grid: StillGrid | null;
}

interface ImpactSlot {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
  surface: THREE.Object3D;
  local: THREE.Matrix4;
  world: THREE.Matrix4;
  live: boolean;
}

interface ImpactSignature {
  kind: string;
  variants: number;
  radius: number;
  rotationDegrees?: number;
}

type ImpactHit = TriangleGridHit | THREE.Intersection<THREE.Object3D>;

export interface ImpactWorldHitLike {
  point: THREE.Vector3;
  box: THREE.Box3 & { noImpactMarks?: boolean };
}

export interface ImpactMarks {
  readonly count: number;
  readonly surfaceCounts: { still: number; moving: number };
  refresh(): void;
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, options?: { lazyGrids?: boolean }): void;
  stepPrepare(budgetMs?: number): boolean;
  add(gunId: string, origin: THREE.Vector3, worldHit: ImpactWorldHitLike | null | undefined): boolean;
  update(): void;
  clear(): void;
  dispose(): void;
}

const Z = new THREE.Vector3(0, 0, 1);

export function createImpactMarks(scene: THREE.Scene, surfaces: readonly THREE.Object3D[] = []): ImpactMarks {
  const signatures = impacts.signatures as Record<string, ImpactSignature | undefined>;
  const group = new THREE.Group(); group.name = 'impact_marks'; group.visible = false; scene.add(group);
  const batches = new Map<string, THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>>();
  const slots: (ImpactSlot | null)[] = new Array(impacts.maxMarks).fill(null);
  const random = seededRandom(1979); // cosmetics never consume gameplay's random stream
  const ray = new THREE.Raycaster(), point = new THREE.Vector3(), direction = new THREE.Vector3();
  ray.layers.enableAll(); // (room culling puts map meshes on per-room layers: fx/roomCulling.ts)
  const normal = new THREE.Vector3(), probe = new THREE.Vector3(), corner = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3(), rotation = new THREE.Quaternion(), twist = new THREE.Quaternion();
  const surfaceMatrix = new THREE.Matrix4(), instanceMatrix = new THREE.Matrix4();
  const matrix = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let next = 0, used = 0, moving = 0; // (used: marks alive; moving: how many of them sit on a surface that can move or hide)
  let prepareCursor = 0;
  let cache: SurfaceCache | null = null;
  const candidates: THREE.Mesh[] = [], boxHit = new THREE.Vector3();
  const dynamicRoot = (object: THREE.Object3D): THREE.Object3D | null => {
    let root: THREE.Object3D | null = null;
    for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o.userData.dynamic) root = o;
    return root; // (the outermost flagged parent, or null: a still surface)
  };
  function buildStillGrid(still: readonly StillEntry[]): StillGrid | null {
    if (!still.length) return null;
    const cs = perf.impactGrid?.cellSize ?? 4;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < still.length; i++) {
      const b = still[i].box;
      if (b.isEmpty()) continue;
      if (b.min.x < minX) minX = b.min.x;
      if (b.max.x > maxX) maxX = b.max.x;
      if (b.min.z < minZ) minZ = b.min.z;
      if (b.max.z > maxZ) maxZ = b.max.z;
    }
    if (!Number.isFinite(minX)) return null;
    minX -= 0.1; minZ -= 0.1; maxX += 0.1; maxZ += 0.1;
    const cols = Math.max(1, Math.ceil((maxX - minX) / cs));
    const rows = Math.max(1, Math.ceil((maxZ - minZ) / cs));
    if (cols * rows > 100000) return null;
    const cells: number[][] = new Array(cols * rows);
    for (let i = 0; i < cells.length; i++) cells[i] = [];
    const clamp = (v: number, hi: number): number => (v < 0 ? 0 : (v > hi ? hi : v));
    for (let i = 0; i < still.length; i++) {
      const b = still[i].box;
      if (b.isEmpty()) continue;
      const c0 = clamp(Math.floor((b.min.x - minX) / cs), cols - 1);
      const c1 = clamp(Math.floor((b.max.x - minX) / cs), cols - 1);
      const r0 = clamp(Math.floor((b.min.z - minZ) / cs), rows - 1);
      const r1 = clamp(Math.floor((b.max.z - minZ) / cs), rows - 1);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) cells[r * cols + c].push(i);
      }
    }
    return {
      minX, minZ, maxX: minX + cols * cs, maxZ: minZ + rows * cs,
      cols, rows, cellSize: cs, cells,
      stamp: new Uint32Array(still.length), stampGen: 0,
    };
  }
  function buildCache(): SurfaceCache {
    const still: StillEntry[] = [], live: THREE.Mesh[] = [], rootMap = new Map<THREE.Object3D, THREE.Mesh[]>();
    surfaces.forEach((root) => root.updateWorldMatrix(true, true));
    // Debug labels are camera-facing Sprites, not physical surfaces (Sprite.raycast requires a render camera): meshes only.
    surfaces.forEach((root) => root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const flagged = dynamicRoot(mesh);
      if (flagged) {
        live.push(mesh);
        let list = rootMap.get(flagged);
        if (!list) { list = []; rootMap.set(flagged, list); }
        list.push(mesh);
        return;
      }
      if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox(); // (Mesh.raycast only skips a missed mesh's triangles when it has one)
      still.push({ mesh, box: new THREE.Box3().setFromObject(mesh) });
    }));
    const rootGroups: { root: THREE.Object3D; meshes: THREE.Mesh[] }[] = [];
    for (const [root, meshes] of rootMap) rootGroups.push({ root, meshes });
    cache = { still, moving: live, rootGroups, grid: buildStillGrid(still) };
    return cache;
  }
  function gatherStillByGrid(grid: StillGrid, still: readonly StillEntry[], far: number): void {
    const ox = ray.ray.origin.x, oz = ray.ray.origin.z;
    const dx = ray.ray.direction.x, dz = ray.ray.direction.z;
    let tStart = 0, tEnd = far;
    if (dx === 0) {
      if (ox < grid.minX || ox > grid.maxX) return;
    } else {
      const inv = 1 / dx;
      let a = (grid.minX - ox) * inv, b = (grid.maxX - ox) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      if (a > tStart) tStart = a;
      if (b < tEnd) tEnd = b;
      if (tStart > tEnd) return;
    }
    if (dz === 0) {
      if (oz < grid.minZ || oz > grid.maxZ) return;
    } else {
      const inv = 1 / dz;
      let a = (grid.minZ - oz) * inv, b = (grid.maxZ - oz) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      if (a > tStart) tStart = a;
      if (b < tEnd) tEnd = b;
      if (tStart > tEnd) return;
    }
    const cs = grid.cellSize, cols = grid.cols, rows = grid.rows, cells = grid.cells, stamp = grid.stamp;
    let gen = (grid.stampGen + 1) >>> 0;
    if (gen === 0) { stamp.fill(0); gen = 1; }
    grid.stampGen = gen;
    let c = Math.floor((ox + dx * tStart - grid.minX) / cs);
    let r = Math.floor((oz + dz * tStart - grid.minZ) / cs);
    if (c < 0) c = 0; else if (c >= cols) c = cols - 1;
    if (r < 0) r = 0; else if (r >= rows) r = rows - 1;
    const stepC = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
    const stepR = dz > 0 ? 1 : (dz < 0 ? -1 : 0);
    const tDeltaX = dx !== 0 ? Math.abs(cs / dx) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(cs / dz) : Infinity;
    let tMaxX = dx !== 0 ? ((grid.minX + (c + (dx > 0 ? 1 : 0)) * cs) - ox) / dx : Infinity;
    let tMaxZ = dz !== 0 ? ((grid.minZ + (r + (dz > 0 ? 1 : 0)) * cs) - oz) / dz : Infinity;
    const farSq = far * far;
    for (;;) {
      const list = cells[r * cols + c];
      for (let k = 0; k < list.length; k++) {
        const idx = list[k];
        if (stamp[idx] === gen) continue;
        stamp[idx] = gen;
        const { mesh, box } = still[idx];
        if (!box.containsPoint(ray.ray.origin)) {
          if (!ray.ray.intersectBox(box, boxHit) || boxHit.distanceToSquared(ray.ray.origin) > farSq) continue;
        }
        if (visible(mesh)) candidates.push(mesh);
      }
      if (stepC === 0 && stepR === 0) break;
      if (tMaxX < tMaxZ) {
        if (tMaxX > tEnd + 1e-5) break;
        c += stepC;
        if (c < 0 || c >= cols) break;
        tMaxX += tDeltaX;
      } else {
        if (tMaxZ > tEnd + 1e-5) break;
        r += stepR;
        if (r < 0 || r >= rows) break;
        tMaxZ += tDeltaZ;
      }
    }
  }
  /** The meshes this ray could touch within `far` metres: still ones via their 2D spatial grid, plus visible dynamic roots. */
  function gather(far: number): THREE.Mesh[] {
    const activeCache = cache ?? buildCache();
    candidates.length = 0;
    if (activeCache.grid) {
      gatherStillByGrid(activeCache.grid, activeCache.still, far);
    } else {
      const farSq = far * far;
      for (const { mesh, box } of activeCache.still) {
        if (!box.containsPoint(ray.ray.origin)) {
          if (!ray.ray.intersectBox(box, boxHit) || boxHit.distanceToSquared(ray.ray.origin) > farSq) continue;
        }
        if (visible(mesh)) candidates.push(mesh);
      }
    }
    for (let i = 0; i < activeCache.rootGroups.length; i++) {
      const { root, meshes } = activeCache.rootGroups[i];
      if (!visible(root)) continue; // skip hidden dynamic roots (e.g., arenas during a normal mall run)
      root.updateWorldMatrix(true, true);
      for (let j = 0; j < meshes.length; j++) {
        const mesh = meshes[j];
        if (visible(mesh)) candidates.push(mesh);
      }
    }
    return candidates;
  }
  // The nearest face the ray meets on one mesh (what Raycaster.intersectObject(mesh)[0] gives): a big still mesh through
  // its triangle grid (built on first use, kept for as long as the mesh lives), any other by three's own test.
  const grids = new WeakMap<THREE.Mesh, TriangleGrid | null>(), found: THREE.Intersection<THREE.Object3D>[] = [];
  function gridOf(mesh: THREE.Mesh): TriangleGrid | null {
    if (!grids.has(mesh)) {
      grids.set(mesh, !dynamicRoot(mesh) && canGrid(mesh, impacts.grid.minTriangles) ? buildTriangleGrid(mesh.geometry, impacts.grid) : null);
    }
    return grids.get(mesh) ?? null;
  }
  function nearestOn(mesh: THREE.Mesh): ImpactHit | null {
    const grid = gridOf(mesh);
    if (grid) return gridRaycast(grid, mesh, ray);
    found.length = 0;
    return ray.intersectObject(mesh, false, found).find((h) => h.face) ?? null;
  }
  const inScene = (object: THREE.Object3D): boolean => {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) if (o === scene) return true;
    return false;
  };
  function visible(object: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible || o.userData.kind === 'shutter' || o.name === 'markers') return false;
    return true;
  }
  function batch(kind: string, variant: number): THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial> {
    const key = `${kind}:${variant}`;
    let mesh = batches.get(key);
    if (!mesh) {
      const { geometry, material } = buildImpactModel(kind, variant);
      mesh = new THREE.InstancedMesh(geometry, material, impacts.maxMarks);
      mesh.name = `impact_${key}`; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.count = 0;
      for (let i = 0; i < impacts.maxMarks; i++) mesh.setMatrixAt(i, zero);
      group.add(mesh); batches.set(key, mesh);
    }
    return mesh;
  }
  function remove(i: number): void {
    const slot = slots[i];
    if (!slot) return;
    slot.mesh.setMatrixAt(i, zero); slot.mesh.instanceMatrix.needsUpdate = true;
    used--; if (slot.live) moving--;
    slots[i] = null;
  }
  function faceNormal(hit: ImpactHit, out: THREE.Vector3): THREE.Vector3 {
    surfaceMatrix.copy(hit.object.matrixWorld);
    const instanceId = (hit as THREE.Intersection).instanceId;
    if (instanceId !== undefined) {
      (hit.object as THREE.InstancedMesh).getMatrixAt(instanceId, instanceMatrix); surfaceMatrix.multiply(instanceMatrix);
    }
    return out.copy(hit.face!.normal).applyMatrix3(normalMatrix.getNormalMatrix(surfaceMatrix)).normalize();
  }
  return {
    get count() { return used; },
    /** How many meshes a shot can mark, by set (for tests and debugging): { still, moving }. */
    get surfaceCounts() {
      const activeCache = cache ?? buildCache();
      return { still: activeCache.still.length, moving: activeCache.moving.length };
    },
    /**
     * The map's meshes changed (a barrier opened, static batching merged them, a map unloaded): list them again at the next
     * shot, and drop every mark whose surface is gone or hidden now (marks on still surfaces are not re-checked per frame).
     */
    refresh() {
      cache = null;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (slot && (!inScene(slot.surface) || !visible(slot.surface))) remove(i);
      }
      if (!used) group.visible = false;
    },
    // Browser startup: compile only the shared impact materials against the world's lights.
    // Headless games stay lazy; with lazyGrids: true, browser builds triangle grids incrementally behind the title.
    prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, { lazyGrids = false } = {}) {
      for (const signature of Object.values(signatures)) {
        if (!signature) continue;
        for (let v = 0; v < signature.variants; v++) batch(signature.kind, v);
      }
      renderer.compile(group, camera, scene);
      for (const mesh of batches.values()) if (mesh.material.map) renderer.initTexture(mesh.material.map);
      // The big meshes' triangle grids too (the map is batched by now): the first shot at a wall must not stop to sort it.
      const activeCache = buildCache();
      prepareCursor = 0;
      if (!lazyGrids) {
        for (const { mesh } of activeCache.still) gridOf(mesh);
        prepareCursor = activeCache.still.length;
      }
    },
    /** Build a few still-mesh triangle grids within `budgetMs` (called behind the title screen). Returns true when done. */
    stepPrepare(budgetMs = 4) {
      if (!cache || prepareCursor >= cache.still.length) return true;
      const t0 = performance.now();
      while (prepareCursor < cache.still.length) {
        gridOf(cache.still[prepareCursor++].mesh);
        if (performance.now() - t0 >= budgetMs) return false;
      }
      return true;
    },
    add(gunId: string, origin: THREE.Vector3, worldHit: ImpactWorldHitLike | null | undefined) {
      const signature = signatures[gunId];
      if (!signature || !worldHit || worldHit.box.noImpactMarks) return false;
      direction.subVectors(worldHit.point, origin);
      const distance = direction.length();
      if (distance < 1e-6) return false;
      ray.set(origin, direction.divideScalar(distance)); ray.near = 0; ray.far = distance + impacts.projectionSlack;
      // The whole ray is tested, not just its end: a decoration it meets first (no collision box, so the bullet "passed"
      // it) still takes the mark or, when it is further than the slack from the collision point, rejects it.
      let hit: ImpactHit | null = null;
      for (const mesh of gather(ray.far)) {
        const nearest = nearestOn(mesh);
        if (nearest && (!hit || nearest.distance < hit.distance)) hit = nearest;
      }
      if (!hit || hit.point.distanceTo(worldHit.point) > impacts.projectionSlack) return false;
      point.copy(hit.point); faceNormal(hit, normal);
      rotation.setFromUnitVectors(Z, normal);
      twist.setFromAxisAngle(Z, (random() * 2 - 1) * (signature.rotationDegrees ?? 180) * Math.PI / 180);
      rotation.multiply(twist);
      const hitInstanceId = (hit as THREE.Intersection).instanceId;
      // Four corners must land on the same flat face. Skip tiny edges/curved objects rather
      // than leave a sticker or cluster hanging in midair or wrapping through another face.
      for (const x of [-signature.radius, signature.radius]) for (const y of [-signature.radius, signature.radius]) {
        corner.set(x, y, 0).applyQuaternion(rotation).add(point);
        probe.copy(corner).addScaledVector(normal, impacts.edgeProbe);
        ray.set(probe, direction.copy(normal).negate()); ray.near = 0; ray.far = impacts.edgeProbe * 2;
        const edge = hitInstanceId === undefined ? nearestOn(hit.object as THREE.Mesh)
          : ray.intersectObject(hit.object, false).find((h) => h.face && h.instanceId === hitInstanceId);
        if (!edge || edge.point.distanceTo(corner) > impacts.offset || faceNormal(edge, direction).dot(normal) < impacts.normalMatch) return false;
      }
      const mesh = batch(signature.kind, Math.floor(random() * signature.variants));
      remove(next);
      matrix.compose(point.addScaledVector(normal, impacts.offset + next * impacts.layerStep), rotation, new THREE.Vector3(1, 1, 1));
      const local = hit.object.matrixWorld.clone().invert().multiply(matrix);
      const live = !!dynamicRoot(hit.object);
      slots[next] = { mesh, surface: hit.object, local, world: hit.object.matrixWorld.clone(), live };
      used++; if (live) moving++;
      group.visible = true;
      mesh.setMatrixAt(next, matrix); mesh.count = Math.max(mesh.count, next + 1); mesh.instanceMatrix.needsUpdate = true;
      next = (next + 1) % slots.length;
      return true;
    },
    // Every frame: marks on a surface that can move or hide follow it (or go with it). Marks on still surfaces need nothing.
    update() {
      for (let i = 0; moving > 0 && i < slots.length; i++) {
        const slot = slots[i]; if (!slot?.live) continue;
        if (!inScene(slot.surface) || !visible(slot.surface)) { remove(i); continue; }
        slot.surface.updateWorldMatrix(true, false);
        if (!slot.world.equals(slot.surface.matrixWorld)) {
          slot.world.copy(slot.surface.matrixWorld);
          matrix.multiplyMatrices(slot.world, slot.local);
          slot.mesh.setMatrixAt(i, matrix); slot.mesh.instanceMatrix.needsUpdate = true;
        }
      }
      if (!used) group.visible = false;
    },
    clear() {
      for (let i = 0; i < slots.length; i++) remove(i);
      for (const mesh of batches.values()) mesh.count = 0;
      next = 0;
      group.visible = false;
      cache = null; // (a new run: the map was put back, list its surfaces again at the first shot)
    },
    dispose() {
      this.clear();
      for (const mesh of batches.values()) {
        mesh.dispose(); mesh.geometry.dispose(); mesh.material.map?.dispose(); mesh.material.dispose();
      }
      batches.clear(); group.removeFromParent();
    },
  };
}
