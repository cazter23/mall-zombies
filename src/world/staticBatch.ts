// =============================================================================
// STATIC BATCHING: merge the map's still, opaque meshes into a few big ones (fewer draw calls).
// The map kit builds every wall, trim and counter as its own mesh, so the mall is hundreds of separate draws. After the
// map is built (and before the first frame), batchStatic() merges meshes that SHARE A MATERIAL and sit in the same
// chunk of space (`cellSize` metres square, ground floor and upper floor apart), so the camera still skips chunks that
// are off screen. Material animation (an emissive flicker, a colour fade) keeps working: the merged mesh uses the
// same material object.
//
// Plain untextured MeshStandardMaterials that differ only in COLOUR also merge: they share one material with the colour
// stored per vertex (vertexColors), as long as everything else (roughness, metalness, emissive, shading, side) matches and
// the material isn't flagged userData.animated (changed at runtime, e.g. a flickering tube's glow).
//
// Left alone: anything flagged userData.dynamic (moved / shown / hidden at runtime, e.g. the escalator's barrier parts),
// shutters (userData.kind 'shutter'), hidden meshes (debug markers), transparent materials (glass: they need their
// own sort), instanced / skinned meshes, and materials used by only one mesh (nothing to merge).
//
//   batchStatic(root, { cellSize, upperY, shade }) -> { merged: n meshes removed, batches: n meshes added }
//   shade (optional, config/look.js bakedShade): darkens the colour-merged batches near each floor (shadeAt), for free.
// Browser-side only (main.js); headless tests and the map's own tests see the meshes exactly as built.
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { perf } from '../config/performance.ts';

export interface BakedShadeConfig {
  strength: number;
  fade: number;
  minHeight: number;
  floors: readonly number[];
}

export interface BatchStaticOptions {
  cellSize?: number;
  upperY?: number;
  shade?: BakedShadeConfig | null;
}

export interface BatchStaticResult {
  merged: number;
  batches: number;
}

export interface FreezeStaticResult {
  frozen: number;
  live: number;
}

type BatchableMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

interface ColourKeyInfo {
  key: string;
  roughness?: number;
  metalness?: number;
  shadeable: boolean;
}

interface AtlasItem {
  tex: THREE.CanvasTexture;
  img: HTMLImageElement | HTMLCanvasElement | ImageBitmap;
  w: number;
  h: number;
  meshes: THREE.Mesh<THREE.BufferGeometry, BatchableMaterial>[];
  layer: number;
}

interface AtlasPlacement {
  item: AtlasItem;
  x: number;
  y: number;
}

interface AtlasSheet {
  placements: AtlasPlacement[];
  usedW: number;
  usedH: number;
}

const center = new THREE.Vector3();
const bounds = new THREE.Box3();

function visibleInWorld(object: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o && o !== root.parent; o = o.parent) if (!o.visible) return false;
  return true;
}

function eligible(mesh: THREE.Object3D, root: THREE.Object3D): mesh is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh || mesh instanceof THREE.SkinnedMesh) return false;
  if (Array.isArray(mesh.material) || !mesh.material || mesh.material.transparent) return false;
  for (let o: THREE.Object3D | null = mesh; o && o !== root.parent; o = o.parent) {
    if (o.userData.dynamic || o.userData.kind === 'shutter') return false;
  }
  if (!visibleInWorld(mesh, root)) return false;
  const g = mesh.geometry;
  return !!(g?.isBufferGeometry && g.attributes.position && g.attributes.normal && !g.morphAttributes?.position);
}

/**
 * Baked grounding (config/look.js bakedShade): how much light a vertex keeps, from its height above the floor level
 * below it. 1 - strength at the floor, back to 1 by `fade` metres up. Only for things at least `minHeight` tall (walls,
 * counters, shelves), so floors, ceilings and slabs never darken. Vertex-coloured batches only: it costs nothing to draw.
 */
export function shadeAt(y: number, { strength, fade, floors }: { strength: number; fade: number; floors: readonly number[] }): number {
  let floor = -Infinity;
  for (const f of floors) if (f <= y + 1e-3 && f > floor) floor = f;
  if (floor === -Infinity) return 1;
  return 1 - strength * Math.min(1, Math.max(0, 1 - (y - floor) / fade));
}

// A world-space, indexed copy with exactly position / normal / uv (so any mix of shapes merges while keeping vertex sharing).
function bakedCopy(mesh: THREE.Mesh, colour: THREE.Color | null = null, shade: BakedShadeConfig | null = null): THREE.BufferGeometry {
  const g = mesh.geometry.clone();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.index) {
    const count = g.attributes.position.count;
    const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
    g.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  g.clearGroups();
  g.applyMatrix4(mesh.matrixWorld);
  if (colour) { // (the material's colour, per vertex, for a shared vertex-coloured material)
    const pos = g.attributes.position;
    let shaded = false;
    if (shade) {
      g.computeBoundingBox();
      shaded = g.boundingBox!.max.y - g.boundingBox!.min.y >= shade.minHeight;
    }
    const rgb = new Float32Array(pos.count * 3);
    for (let i = 0, v = 0; i < rgb.length; i += 3, v++) {
      const k = shaded && shade ? shadeAt(pos.getY(v), shade) : 1;
      rgb[i] = colour.r * k; rgb[i + 1] = colour.g * k; rgb[i + 2] = colour.b * k;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  }
  return g;
}

const MAP_SLOTS = ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'normalMap', 'alphaMap', 'aoMap', 'lightMap', 'envMap', 'displacementMap'] as const;

function quantize(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step : value;
}

function hasAnyMapSlot(m: THREE.Material, slots: readonly string[]): boolean {
  const rec = m as unknown as Record<string, unknown>;
  return slots.some((slot) => Boolean(rec[slot]));
}

// A plain colour-only material (Standard, Lambert, or Basic): the key of everything but its colour (or null: merge by the material itself).
function colourKey(m: THREE.Material): ColourKeyInfo | null {
  if (m.userData.animated || m.vertexColors || m instanceof THREE.MeshPhysicalMaterial) return null;
  if (hasAnyMapSlot(m, MAP_SLOTS)) return null;
  if (m instanceof THREE.MeshStandardMaterial) {
    const step = perf.batching?.materialQuantize ?? 0;
    const r = quantize(m.roughness, step);
    const mt = quantize(m.metalness, step);
    return {
      key: ['std', r, mt, m.emissive.getHexString(), m.emissiveIntensity, m.flatShading, m.side, m.opacity].join('|'),
      roughness: r,
      metalness: mt,
      shadeable: true,
    };
  }
  if (m instanceof THREE.MeshBasicMaterial) {
    return {
      key: ['basic', m.side, m.opacity, m.toneMapped].join('|'),
      shadeable: false, // unlit diffusers / glowing fixtures stay full brightness
    };
  }
  if (m instanceof THREE.MeshLambertMaterial) {
    return {
      key: ['lambert', m.emissive.getHexString(), m.emissiveIntensity, m.flatShading, m.side, m.opacity].join('|'),
      shadeable: true,
    };
  }
  return null;
}

// Pack static, opaque CanvasTexture signs/posters per room layer into shared 2048xH atlas sheets (with 2 px
// extruded borders inside 4 px gutters to prevent mipmap bleed) so batchStatic merges them into 1-2 draw calls.
const OTHER_MAP_SLOTS = ['roughnessMap', 'metalnessMap', 'bumpMap', 'normalMap', 'alphaMap', 'aoMap', 'lightMap', 'envMap', 'displacementMap'] as const;

function uvsInUnitSquare(geometry: THREE.BufferGeometry): boolean {
  const uv = geometry.attributes.uv;
  if (!uv || uv.count === 0) return false;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (u < -0.01 || u > 1.01 || v < -0.01 || v > 1.01) return false;
  }
  return true;
}

function isBatchableMaterial(m: THREE.Material): m is BatchableMaterial {
  return m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial;
}

function atlasCandidateKey(o: THREE.Mesh<THREE.BufferGeometry, THREE.Material>): string | null {
  const m = o.material;
  if (!m || m.transparent || m.alphaTest > 0 || m.vertexColors || m.userData.animated || m instanceof THREE.MeshPhysicalMaterial) return null;
  if (!isBatchableMaterial(m)) return null;
  const tex = m.map;
  if (!(tex instanceof THREE.CanvasTexture) || !tex.flipY) return null;
  const emissiveMap = 'emissiveMap' in m ? m.emissiveMap : null;
  if (emissiveMap && emissiveMap !== tex) return null;
  if (hasAnyMapSlot(m, OTHER_MAP_SLOTS)) return null;
  if (tex.repeat.x !== 1 || tex.repeat.y !== 1 || tex.offset.x !== 0 || tex.offset.y !== 0 || tex.rotation !== 0) return null;
  const img = tex.image as { width?: number; height?: number } | null;
  const maxSrc = perf.batching?.atlasMaxSource ?? 1024;
  const maxArea = perf.batching?.atlasMaxArea ?? (maxSrc * maxSrc);
  if (!img || !(img.width! > 0 && img.height! > 0 && img.width! <= maxSrc && img.height! <= maxSrc && img.width! * img.height! <= maxArea)) return null;
  if (!uvsInUnitSquare(o.geometry)) return null;
  const step = perf.batching?.materialQuantize ?? 0;
  const rough = m instanceof THREE.MeshStandardMaterial ? quantize(m.roughness, step) : '';
  const metal = m instanceof THREE.MeshStandardMaterial ? quantize(m.metalness, step) : '';
  const emissive = 'emissive' in m && m.emissive ? m.emissive.getHexString() : '';
  const emInt = 'emissiveIntensity' in m ? m.emissiveIntensity : 0;
  return [
    m.type, m.color?.getHexString() ?? '', emissive, emInt, emissiveMap === tex ? 1 : 0,
    rough, metal, m.side, m.polygonOffset ? 1 : 0, m.polygonOffsetFactor, m.polygonOffsetUnits,
    tex.colorSpace,
  ].join('|');
}

function drawPaddedTile(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number, border: number): void {
  ctx.drawImage(img, 0, 0, w, h, x, y, w, h);
  if (border <= 0) return;
  // Extrude 2 px edge pixels outward so bilinear/trilinear mipmaps never sample neighboring atlas tiles.
  ctx.drawImage(img, 0, 0, w, 1, x, y - border, w, border);
  ctx.drawImage(img, 0, h - 1, w, 1, x, y + h, w, border);
  ctx.drawImage(img, 0, 0, 1, h, x - border, y, border, h);
  ctx.drawImage(img, w - 1, 0, 1, h, x + w, y, border, h);
  ctx.drawImage(img, 0, 0, 1, 1, x - border, y - border, border, border);
  ctx.drawImage(img, w - 1, 0, 1, 1, x + w, y - border, border, border);
  ctx.drawImage(img, 0, h - 1, 1, 1, x - border, y + h, border, border);
  ctx.drawImage(img, w - 1, h - 1, 1, 1, x + w, y + h, border, border);
}

// Simple 2D Guillotine bin packer: packs mixed-height signs/posters tightly with minimal wasted canvas area.
function packRectsIntoSheets(items: AtlasItem[], maxSize: number, pad: number): AtlasSheet[] {
  const sheets: AtlasSheet[] = [];
  let remaining = items;
  while (remaining.length > 0) {
    const free: { x: number; y: number; w: number; h: number }[] = [{ x: 0, y: 0, w: maxSize, h: maxSize }];
    const placements: AtlasPlacement[] = [];
    const deferred: AtlasItem[] = [];
    let usedW = 0, usedH = 0;

    for (const item of remaining) {
      const pw = item.w + pad;
      const ph = item.h + pad;
      let bestIdx = -1;
      let bestScore = Infinity;
      for (let i = 0; i < free.length; i++) {
        const r = free[i];
        if (pw <= r.w && ph <= r.h) {
          // Best-short-side-fit with mild preference for keeping the sheet compact (small max(x+pw, y+ph)).
          const score = Math.min(r.w - pw, r.h - ph) + Math.max(r.x + pw, r.y + ph) * 0.25;
          if (score < bestScore) { bestScore = score; bestIdx = i; }
        }
      }
      if (bestIdx === -1) {
        deferred.push(item);
        continue;
      }
      const r = free[bestIdx];
      free.splice(bestIdx, 1);
      placements.push({ item, x: r.x, y: r.y });
      if (r.x + pw > usedW) usedW = r.x + pw;
      if (r.y + ph > usedH) usedH = r.y + ph;
      // Guillotine split the remaining L-shape along whichever split leaves the larger contiguous sub-rect.
      const rightW = r.w - pw;
      const bottomH = r.h - ph;
      if (rightW > 0 || bottomH > 0) {
        if (rightW * r.h >= r.w * bottomH) {
          if (rightW > 0) free.push({ x: r.x + pw, y: r.y, w: rightW, h: r.h });
          if (bottomH > 0) free.push({ x: r.x, y: r.y + ph, w: pw, h: bottomH });
        } else {
          if (bottomH > 0) free.push({ x: r.x, y: r.y + ph, w: r.w, h: bottomH });
          if (rightW > 0) free.push({ x: r.x + pw, y: r.y, w: rightW, h: ph });
        }
      }
    }
    if (placements.length === 0) break; // safety guard
    sheets.push({ placements, usedW, usedH });
    remaining = deferred;
  }
  return sheets;
}

function atlasStaticPrints(root: THREE.Object3D): void {
  if (typeof document === 'undefined' || !document.createElement) return;
  const maxSize = perf.batching?.atlasMaxSize ?? 2048;
  const pad = perf.batching?.atlasPad ?? 4;
  const border = Math.floor(pad / 2);

  // Count total references to every texture across the entire root so we only dispose replaced textures with 0 refs left.
  const texRefCount = new Map<THREE.Texture, number>();
  const matRefCount = new Map<THREE.Material, number>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      matRefCount.set(m, (matRefCount.get(m) ?? 0) + 1);
      if ('map' in m && m.map instanceof THREE.Texture) texRefCount.set(m.map, (texRefCount.get(m.map) ?? 0) + 1);
    }
  });

  const groups = new Map<string, { sample: BatchableMaterial; byTex: Map<THREE.CanvasTexture, THREE.Mesh<THREE.BufferGeometry, BatchableMaterial>[]> }>();
  root.traverse((o) => {
    if (!eligible(o, root)) return;
    const key = atlasCandidateKey(o);
    if (!key) return;
    const mat = o.material as BatchableMaterial;
    let g = groups.get(key);
    if (!g) { g = { sample: mat, byTex: new Map() }; groups.set(key, g); }
    const tex = mat.map as THREE.CanvasTexture;
    let list = g.byTex.get(tex);
    if (!list) { list = []; g.byTex.set(tex, list); }
    list.push(o as THREE.Mesh<THREE.BufferGeometry, BatchableMaterial>);
  });

  const disposedTex = new Set<THREE.Texture>();
  const disposedMat = new Set<THREE.Material>();

  for (const { sample, byTex } of groups.values()) {
    if (byTex.size < 2) continue;
    // Sort by room layer first (so every room's signs pack onto the same sheet for minimal draw calls),
    // then by area descending (so each room's signs fill the sheet tightly with minimal wasted VRAM).
    const items: AtlasItem[] = [...byTex.entries()].map(([tex, meshes]) => {
      const img = tex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
      return { tex, img, w: img.width, h: img.height, meshes, layer: meshes[0].layers.mask };
    }).sort((a, b) => (a.layer - b.layer) || (b.w * b.h - a.w * a.h) || (b.h - a.h));

    const sheets = packRectsIntoSheets(items, maxSize, pad);

    for (const s of sheets) {
      if (s.placements.length < 2) continue;
      const sheetW = Math.min(maxSize, Math.max(16, s.usedW));
      const sheetH = Math.min(maxSize, Math.max(16, s.usedH));
      // Only create an atlas sheet if packing doesn't bloat pixel area more than 25% over the sum of inputs.
      let srcArea = 0;
      for (const { item } of s.placements) srcArea += item.w * item.h;
      if (sheetW * sheetH > srcArea * 1.45 && s.placements.length < 4) continue;

      const canvas = document.createElement('canvas');
      canvas.width = sheetW;
      canvas.height = sheetH;
      const ctx = canvas.getContext('2d')!;
      for (const p of s.placements) {
        drawPaddedTile(ctx, p.item.img, p.x + border, p.y + border, p.item.w, p.item.h, border);
      }
      const atlasTex = new THREE.CanvasTexture(canvas);
      const sampleMap = sample.map!;
      atlasTex.colorSpace = sampleMap.colorSpace;
      atlasTex.anisotropy = Math.max(4, sampleMap.anisotropy ?? 1);
      atlasTex.needsUpdate = true;

      const atlasMat = sample.clone();
      atlasMat.map = atlasTex;
      if ('emissiveMap' in sample && 'emissiveMap' in atlasMat && sample.emissiveMap === sample.map) atlasMat.emissiveMap = atlasTex;
      if (atlasMat instanceof THREE.MeshStandardMaterial) {
        const step = perf.batching?.materialQuantize ?? 0;
        atlasMat.roughness = quantize(atlasMat.roughness, step);
        atlasMat.metalness = quantize(atlasMat.metalness, step);
      }
      atlasMat.name = 'static_print_atlas';

      for (const p of s.placements) {
        const x = p.x + border;
        const y = p.y + border;
        const item = p.item;
        const u0 = x / sheetW;
        const u1 = (x + item.w) / sheetW;
        const v0 = 1 - (y + item.h) / sheetH;
        const v1 = 1 - y / sheetH;
        const du = u1 - u0;
        const dv = v1 - v0;
        for (const mesh of item.meshes) {
          const oldMat = mesh.material;
          const oldTex = oldMat.map!;
          // Clone geometry before remapping UVs so any shared geometry elsewhere stays untouched.
          const g = mesh.geometry.clone();
          const uv = g.attributes.uv;
          const remapped = new Float32Array(uv.count * 2);
          for (let i = 0; i < uv.count; i++) {
            remapped[i * 2] = u0 + uv.getX(i) * du;
            remapped[i * 2 + 1] = v0 + uv.getY(i) * dv;
          }
          g.setAttribute('uv', new THREE.Float32BufferAttribute(remapped, 2));
          mesh.geometry = g;
          mesh.material = atlasMat;

          const mLeft = (matRefCount.get(oldMat) ?? 1) - 1;
          matRefCount.set(oldMat, mLeft);
          if (mLeft <= 0 && !disposedMat.has(oldMat)) { disposedMat.add(oldMat); oldMat.dispose(); }
          const tLeft = (texRefCount.get(oldTex) ?? 1) - 1;
          texRefCount.set(oldTex, tLeft);
          if (tLeft <= 0 && !disposedTex.has(oldTex)) { disposedTex.add(oldTex); oldTex.dispose(); }
        }
      }
    }
  }
}

export function batchStatic(root: THREE.Object3D, { cellSize = 12, upperY = 6, shade = null }: BatchStaticOptions = {}): BatchStaticResult {
  atlasStaticPrints(root);
  root.updateWorldMatrix(true, true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; look: ColourKeyInfo | null; meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] }>();
  root.traverse((o) => {
    if (!eligible(o, root)) return;
    bounds.setFromObject(o).getCenter(center);
    const look = colourKey(o.material);
    // (layers: room culling's rooms, fx/roomCulling.js: meshes of different rooms never share a batch)
    // Print atlases are flat 2-triangle quads already scoped by room layer: merge over 2x cell size for fewer draw calls.
    const cs = o.material.name === 'static_print_atlas' ? cellSize * 2 : cellSize;
    const key = `${look?.key ?? o.material.uuid}|${Math.floor(center.x / cs)}|${Math.floor(center.z / cs)}|${center.y > upperY ? 1 : 0}|${o.layers.mask}`;
    let entry = groups.get(key);
    if (!entry) { entry = { material: o.material, look, meshes: [] }; groups.set(key, entry); }
    entry.meshes.push(o);
  });

  // Materials used by one mesh only (across all chunks) have nothing to merge with.
  const uses = new Map<string | THREE.Material, number>();
  for (const { material, look, meshes } of groups.values()) {
    const id = look?.key ?? material;
    uses.set(id, (uses.get(id) ?? 0) + meshes.length);
  }
  const shared = new Map<string, THREE.Material>(); // look.key -> the one vertex-coloured material standing in for every colour of it

  let merged = 0;
  let batches = 0;
  for (const { material, look, meshes } of groups.values()) {
    if (meshes.length < 2 || (uses.get(look?.key ?? material) ?? 0) < 2) continue;
    let batchMaterial = material;
    if (look) {
      let cachedMat = shared.get(look.key);
      if (!cachedMat) {
        const m = material.clone() as BatchableMaterial;
        m.color.set(0xffffff);
        m.vertexColors = true;
        if (m instanceof THREE.MeshStandardMaterial) {
          if (look.roughness !== undefined) m.roughness = look.roughness;
          if (look.metalness !== undefined) m.metalness = look.metalness;
        }
        m.name = 'static_vertexColour';
        shared.set(look.key, m);
        cachedMat = m;
      }
      batchMaterial = cachedMat;
    }
    const applyShade = look?.shadeable ? shade : null;
    const geometry = mergeGeometries(meshes.map((m) => bakedCopy(m, look ? (m.material as BatchableMaterial).color : null, applyShade)), false);
    if (!geometry) continue;
    geometry.applyMatrix4(inverseRoot); // (back into the root's own space)
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const batch = new THREE.Mesh(geometry, batchMaterial);
    batch.name = `static_${meshes[0].name || 'batch'}`;
    batch.userData.staticBatch = meshes.length;
    batch.layers.mask = meshes[0].layers.mask;
    root.add(batch);
    batches++;
    for (const mesh of meshes) {
      mesh.removeFromParent();
      merged++;
    }
  }
  return { merged, batches };
}

// -----------------------------------------------------------------------------
// FREEZING: what never moves stops rebuilding its matrix every frame.
// three recomposes every object's local matrix (position, rotation, scale -> matrix) on every frame it draws, moved or
// not: about 2,800 objects under the map after batching, of which about 1,650 never move. freezeStatic() switches that
// off (matrixAutoUpdate = false) for everything that is NOT under a userData.dynamic parent or a shutter, after bringing
// every world matrix up to date once, and prunes 100%-frozen subtrees out of the per-frame updateMatrixWorld walk.
// Call it after batchStatic (main.js); the map's own tests see the map unfrozen.
//
// THE RULE THIS LEANS ON (the same one the batcher leans on): anything moved, turned or resized at runtime is under a
// parent flagged userData.dynamic. A frozen object whose position is changed later simply stays where it was, with no
// error. movedWhileFrozen(root) lists such objects (tests/staticBatch.test.js plays a run and expects none; in the browser:
// __mall.movedWhileFrozen()). Objects added under the map later are not frozen (a new object updates itself as usual).
//
//   freezeStatic(root)      -> { frozen: n objects frozen, live: n objects left updating themselves }
//   movedWhileFrozen(root)  -> [objects frozen by freezeStatic whose position / rotation / scale no longer match their matrix]
// -----------------------------------------------------------------------------

const frozenObjects = new WeakSet<THREE.Object3D>();
const composed = new THREE.Matrix4();

function updatePrunedMatrixWorld(this: THREE.Object3D, force?: boolean): void {
  if (force || this.matrixWorldNeedsUpdate) {
    THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
    return;
  }
  const children = this.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child.userData._frozenSubtree) child.updateMatrixWorld(false);
  }
}

export function freezeStatic(root: THREE.Object3D): FreezeStaticResult {
  root.updateMatrixWorld(true);
  let frozen = 0;
  let live = 0;
  (function visit(object: THREE.Object3D, moving: boolean): boolean {
    moving ||= !!object.userData.dynamic || object.userData.kind === 'shutter';
    if (moving) live++;
    else if (object.matrixAutoUpdate) {
      object.matrixAutoUpdate = false;
      frozenObjects.add(object);
      frozen++;
    }
    let allChildrenFrozen = !moving;
    for (const child of object.children) {
      if (!visit(child, moving)) allChildrenFrozen = false;
    }
    if (allChildrenFrozen) {
      object.matrixWorldAutoUpdate = false;
      object.userData._frozenSubtree = true;
    } else if (!moving && object.children.length > 0) {
      // A frozen parent (like map.group) with both frozen and dynamic children: skip frozen children on normal frames.
      object.updateMatrixWorld = updatePrunedMatrixWorld;
    }
    return allChildrenFrozen;
  })(root, false);
  return { frozen, live };
}

export function movedWhileFrozen(root: THREE.Object3D): THREE.Object3D[] {
  const moved: THREE.Object3D[] = [];
  root.traverse((object) => {
    if (!frozenObjects.has(object) || object.matrixAutoUpdate) return;
    composed.compose(object.position, object.quaternion, object.scale);
    const a = composed.elements;
    const b = object.matrix.elements;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(a[i] - b[i]) > 1e-6) { moved.push(object); break; }
    }
  });
  return moved;
}
