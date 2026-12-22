// =============================================================================
// MAP KIT
// Shared building blocks for maps, so a new zone is a few short calls:
//   createMapKit(group, colliders) -> {
//     mat(color, options)        cached flat-shaded material
//     addCollider(...)           an invisible solid box (Box3 in the shared list)
//     box(...)                   a visible box; solid unless { collide: false }
//     sign(text, {...})          a flat sign with canvas-drawn text
//     tiledFloor(...)            a floor slab with a tile texture
//     slab(rect, y0, y1, ...)    a solid flat slab (ceiling) with an optional hole (an escalator well)
//     corridor(spec, look)       a whole corridor from a data spec (world/corridor.js): floors, walls,
//                                doorways, end caps, ceiling; returns its layout (pointAt, branchStart)
//     wall({...}, material)      a straight wall, with doorway openings (+ lintels)
//     shutterDoor({...})         a roll-up shutter in a doorway + the buyable door
//     markers({...})             debug markers for spawn points and wall buys
//     dispose()                  unload: take every collider it added out of the shared list
//                                and free the GPU memory (geometries, materials, textures)
//   }
// Everything is added to the map's `group` (so unloading the map removes it) and
// every solid box goes into the shared `colliders` list (the kit remembers which, for dispose). wallSegments() and slabPieces()
// are the pure geometry behind wall() and slab() (tested in tests/maps.test.js).
// =============================================================================

import * as THREE from 'three';
import { atmosphere } from '../config/environment.js';
import { look } from '../config/look.js';
import { makeTileRoughness, makeTileBump } from './atmosphereTextures.js';
import { makeTileTexture, makeSignTexture, makeShutterTexture } from './textures.js';
import { createShutter } from './shutter.js';
import { shutters, shutterFinish } from '../config/shutters.js';
import { createDoor } from './door.js';
import { corridorLayout } from './corridor.js';
import { markCollidersChanged, addRamp, removeRamp } from './collision.js';

/**
 * The boxes making up one straight wall with openings (pure math, no three.js).
 *   along:   'x' (the wall runs along X) or 'z' (runs along Z)
 *   from/to: where it starts and ends along that axis
 *   at0/at1: its thickness, on the other axis (at0 < at1)
 *   height:  wall height
 *   openings: [{ from, to, top }]  gaps along the wall; `top` = height of the gap (a doorway: a
 *            lintel fills top..height above it); no `top` = the gap goes all the way up
 * Returns [{ min: [x, y, z], max: [x, y, z], part: 'segment' | 'lintel' }]: the solid pieces
 * left to right, then the lintels in the order of `openings`.
 */
export function wallSegments({ along, from, to, at0, at1, height, bottom = 0, openings: rawOpenings = [] }) {
  // Openings are clipped to the wall; ones entirely off it are ignored.
  const openings = rawOpenings
    .map((o) => ({ ...o, from: Math.max(from, o.from), to: Math.min(to, o.to) }))
    .filter((o) => o.to > o.from);
  const sorted = [...openings].sort((a, b) => a.from - b.from);
  const toBox = (u0, u1, y0, y1, part) => (along === 'x' // (heights are relative to `bottom`: a wall standing on an upper floor)
    ? { min: [u0, bottom + y0, at0], max: [u1, bottom + y1, at1], part }
    : { min: [at0, bottom + y0, u0], max: [at1, bottom + y1, u1], part });
  const boxes = [];
  let cursor = from;
  for (const o of sorted) {
    if (o.from > cursor) boxes.push(toBox(cursor, o.from, 0, height, 'segment'));
    cursor = Math.max(cursor, o.to);
  }
  if (cursor < to) boxes.push(toBox(cursor, to, 0, height, 'segment'));
  // Overlapping openings are a mistake in the map data (each one gets its own lintel, so one
  // doorway's lintel would hang down into the other): say so instead of building it wrong.
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].from < sorted[i - 1].to - 1e-9) {
      throw new Error(`wall openings overlap: ${sorted[i - 1].from}..${sorted[i - 1].to} and ${sorted[i].from}..${sorted[i].to}`);
    }
  }
  for (const o of openings) {
    if (o.top !== undefined && o.top < height) boxes.push(toBox(o.from, o.to, o.top, height, 'lintel'));
  }
  return boxes;
}

/**
 * The rectangles making up a flat slab (floor or ceiling) with one rectangular hole cut out of it
 * (pure math). rect / hole: { minX, maxX, minZ, maxZ }. Returns up to four rects: the full-depth
 * strips left and right of the hole, then the pieces in front of and behind it. No hole (or one
 * entirely outside the slab) = just the slab.
 */
export function slabPieces(rect, hole) {
  if (!hole) return [rect];
  const h = {
    minX: Math.max(rect.minX, hole.minX), maxX: Math.min(rect.maxX, hole.maxX),
    minZ: Math.max(rect.minZ, hole.minZ), maxZ: Math.min(rect.maxZ, hole.maxZ),
  };
  if (h.minX >= h.maxX || h.minZ >= h.maxZ) return [rect];
  return [
    { minX: rect.minX, maxX: h.minX, minZ: rect.minZ, maxZ: rect.maxZ },
    { minX: h.maxX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ },
    { minX: h.minX, maxX: h.maxX, minZ: rect.minZ, maxZ: h.minZ },
    { minX: h.minX, maxX: h.maxX, minZ: h.maxZ, maxZ: rect.maxZ },
  ].filter((r) => r.maxX - r.minX > 1e-6 && r.maxZ - r.minZ > 1e-6);
}

/** slabPieces with any number of holes (each cut from whatever pieces it overlaps). Holes must not overlap each other. */
export function slabPiecesWithHoles(rect, holes = []) {
  let pieces = [rect];
  for (const hole of holes) pieces = pieces.flatMap((piece) => slabPieces(piece, hole));
  return pieces;
}

export function createMapKit(group, colliders) {
  const materials = new Map();
  const ownColliders = []; // every Box3 this map put in `colliders` (shutters' too), for dispose()
  const ownRamps = []; // every walkable ramp this map registered (world/collision.js addRamp), for dispose()

  function mat(color, options = {}) {
    const key = `${color}-${JSON.stringify(options)}`;
    if (!materials.has(key)) {
      materials.set(
        key,
        new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...options }),
      );
    }
    return materials.get(key);
  }

  function addCollider(minX, minY, minZ, maxX, maxY, maxZ) {
    const b = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
    colliders.push(b);
    ownColliders.push(b);
    return b;
  }

  /** A walkable ramp / stairs surface (see world/collision.js: it only holds feet up; add boxes for walls and undersides). */
  function ramp(spec) {
    const r = addRamp(colliders, spec);
    ownRamps.push(r);
    return r;
  }

  /** Adds a box spanning min..max. Solid (collides) unless { collide: false }. */
  function box(minX, minY, minZ, maxX, maxY, maxZ, material, { collide = true, name, vaultable = false } = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, maxY - minY, maxZ - minZ), material);
    mesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    if (name) mesh.name = name;
    group.add(mesh);
    if (collide) addCollider(minX, minY, minZ, maxX, maxY, maxZ).vaultable = vaultable;
    return mesh;
  }

  const signCache = new Map();
  /** A flat sign. `facing` is +1 (faces +Z) or -1 (faces -Z); or 'x+'/'x-' for side walls. */
  function sign(text, { x, y, z, width, height, facing, background, color, ...extra }) {
    const aspect = width / height;
    const pixelsWide = signPixels(width);
    const cacheKey = JSON.stringify([text, background ?? null, color ?? null, Math.round(aspect * 1000), pixelsWide, extra]);
    let entry = signCache.get(cacheKey);
    if (!entry) {
      const texture = makeSignTexture(text, { background, color, aspect, pixelsWide, ...extra });
      const material = printedMaterial(texture, { transparent: Boolean(texture.userData?.transparent) });
      entry = { texture, material };
      signCache.set(cacheKey, entry);
    }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), entry.material);
    mesh.position.set(x, y, z);
    if (facing === -1) mesh.rotation.y = Math.PI;
    if (facing === 'x+') mesh.rotation.y = Math.PI / 2;
    if (facing === 'x-') mesh.rotation.y = -Math.PI / 2;
    group.add(mesh);
    return mesh;
  }

  let sharedTileRoughness = null;
  let sharedTileBump = null;
  const tileMaterials = new Map();
  /**
   * A 0.2m floor slab (top at y = 0) with a procedural tile texture (1 texture repeat = 2m).
   * `top`, `thickness` and `collide` place it elsewhere: a thin tiled skin over an existing floor (collide: false).
   * `textureOptions.roughness` overrides the shared tile surface's (a matte floor has softer lamp glare).
   */
  function tiledFloor(minX, minZ, maxX, maxZ, textureOptions, { top = 0, thickness = 0.2, collide = true } = {}) {
    const { roughness, ...tileOptions } = textureOptions ?? {};
    const key = JSON.stringify([roughness ?? null, tileOptions]);
    let material = tileMaterials.get(key);
    if (!material) {
      sharedTileRoughness ??= makeTileRoughness();
      sharedTileBump ??= makeTileBump();
      const texture = makeTileTexture(tileOptions);
      material = new THREE.MeshStandardMaterial({
        map: texture, roughnessMap: sharedTileRoughness, bumpMap: sharedTileBump, ...atmosphere.surfaces.tile,
        ...(roughness != null ? { roughness } : {}),
      });
      tileMaterials.set(key, material);
    }
    const mesh = box(minX, top - thickness, minZ, maxX, top, maxZ, material, { name: 'floor', collide });
    // Scale UVs on the slab geometry instead of mutating texture.repeat so all floor slabs share textures & batch cleanly.
    const rx = (maxX - minX) / 2;
    const rz = (maxZ - minZ) / 2;
    const uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * rz);
    uv.needsUpdate = true;
    return mesh;
  }

  /** A flat solid slab from y0 to y1 (a ceiling, say), optionally with a hole or several `holes` (see slabPieces). */
  function slab(rect, y0, y1, material, { hole = null, holes = null, name = 'slab' } = {}) {
    return slabPiecesWithHoles(rect, holes ?? (hole ? [hole] : [])).map((r) => box(r.minX, y0, r.minZ, r.maxX, y1, r.maxZ, material, { name }));
  }

  /**
   * A corridor built from a data spec (see world/corridor.js for the format): tiled floors, side walls
   * (with doorways / shared-wall gaps), end caps and a ceiling, all solid.
   *   look: { floor: tile texture options, wall: material, ceiling: material, name }
   * Returns the layout: use layout.pointAt(run, at, side) to place props, spawns and doors along it,
   * and layout.branchStart(run, at, side) to start a branch corridor through a side opening.
   */
  function corridor(spec, { floor = {}, wall: wallMaterial, ceiling: ceilingMaterial, name = 'corridor' } = {}) {
    const layout = corridorLayout(spec);
    for (const f of layout.floors) tiledFloor(f.minX, f.minZ, f.maxX, f.maxZ, floor);
    for (const w of [...layout.walls, ...layout.caps]) wall(w, wallMaterial, { name: `${name}_wall` });
    for (const f of layout.floors) {
      box(f.minX, layout.height, f.minZ, f.maxX, layout.height + 0.3, f.maxZ, ceilingMaterial, { name: `${name}_ceiling` });
    }
    return layout;
  }

  /** A straight wall with openings (see wallSegments for the options); every piece is solid. */
  function wall(options, material, { name = 'wall' } = {}) {
    return wallSegments(options).map((piece, i) => box(
      ...piece.min, ...piece.max, material,
      { name: piece.part === 'lintel' ? `${name}_lintel` : `${name}_${i}` },
    ));
  }

  /**
   * A roll-up shutter filling a doorway, wrapped in a buyable door.
   *   doorway: { minX, maxX, minZ, maxZ, height }  the opening it fills (full wall thickness)
   *   id, label, price, opensZone / opensZones, zones: see world/door.js
   *   text: painted on the shutter ('CLOSED')
   * The player buys it standing near the middle of the doorway (1.5m up).
   */
  function shutterDoor({ id, label, price, opensZone, opensZones, zones, doorway, text = 'CLOSED' }) {
    const finish = shutterFinish(id);
    const width = Math.max(doorway.maxX - doorway.minX, doorway.maxZ - doorway.minZ);
    const material = new THREE.MeshStandardMaterial({ map: makeShutterTexture(text, { width, height: doorway.height, finish }), ...shutters.paint });
    const shutter = createShutter({ name: `shutter_${id}`, ...doorway, material, finish, colliders });
    ownColliders.push(shutter.collider); // (in the list only while closed)
    group.add(shutter.mesh, shutter.frame);
    return createDoor({
      id, label, price, opensZone, opensZones, zones,
      barrier: shutter,
      position: new THREE.Vector3((doorway.minX + doorway.maxX) / 2, (doorway.minY ?? 0) + 1.5, (doorway.minZ + doorway.maxZ) / 2),
    });
  }

  /** Debug markers: red pillars at spawn points, green boxes at wall-buy spots (hidden unless `visible`). */
  function markers({ spawnPoints, wallBuys, visible }) {
    const markerGroup = new THREE.Group();
    markerGroup.name = 'markers';
    markerGroup.visible = visible;
    group.add(markerGroup);
    const spawnMaterial = new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.5 });
    for (const s of spawnPoints) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.8, 8), spawnMaterial);
      m.name = s.name;
      m.position.copy(s.position).setY(s.position.y + 0.9);
      markerGroup.add(m);
    }
    const wallBuyMaterial = new THREE.MeshBasicMaterial({ color: 0x33ff88, transparent: true, opacity: 0.6 });
    for (const w of wallBuys) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 1.2), wallBuyMaterial);
      m.name = w.name;
      m.position.copy(w.position);
      m.scale.set(w.normal.x !== 0 ? 0.05 : 1, 1, w.normal.z !== 0 ? 0.05 : 1);
      markerGroup.add(m);
    }
    return markerGroup;
  }

  /**
   * Unload: remove every collider this map added from the shared list (so nothing invisible is
   * left behind and the nav grid rebuilds), and free the GPU memory of everything in the group.
   * The caller removes the group from the scene.
   */
  function dispose() {
    let removed = 0;
    for (const box of ownColliders) {
      const i = colliders.indexOf(box);
      if (i !== -1) {
        colliders.splice(i, 1);
        removed++;
      }
    }
    ownColliders.length = 0;
    for (const r of ownRamps) removeRamp(colliders, r);
    ownRamps.length = 0;
    if (removed) markCollidersChanged(colliders);
    const geometries = new Set();
    const mats = new Set();
    group.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      for (const m of [o.material].flat()) if (m) mats.add(m);
    });
    for (const g of geometries) g.dispose();
    const textures = new Set();
    for (const m of mats) {
      for (const value of Object.values(m)) if (value?.isTexture && !value.userData?.sharedEnvMap) textures.add(value);
      m.dispose();
    }
    for (const texture of textures) texture.dispose();
    materials.clear();
  }

  return { group, colliders, mat, addCollider, ramp, box, sign, tiledFloor, slab, wall, corridor, shutterDoor, markers, dispose };
}

/**
 * A printed sign or poster: it takes the room's light like the wall it hangs on (so it dims in a dark corridor, a dying
 * lamp or a power cut instead of glowing like a sticker on the screen), plus a little of its own glow so it stays
 * readable (config/look.js print). Neon, screens and light boxes stay unlit; this is for paper, card and paint.
 */
/** How many pixels across a sign's canvas gets for its width in metres (config/look.js signTexture). */
export function signPixels(metres) {
  const { pixelsPerMetre, min, max } = look.signTexture;
  return Math.min(max, Math.max(min, Math.round(metres * pixelsPerMetre)));
}

export function printedMaterial(texture, { glow = look.print.glow, transparent = false, alphaTest = transparent ? 0.08 : 0 } = {}) {
  return new THREE.MeshLambertMaterial({
    map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: glow,
    ...(transparent ? { transparent: true } : {}),
    ...(alphaTest > 0 ? { alphaTest } : {}),
  });
}
