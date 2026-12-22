// =============================================================================
// LOOK KIT: the shared tools of the visual overhaul ("Grand Opening, Forever"), so every area of the mall is dressed the
// same way: pastel wall bands (wainscot + chrome rail + a colour band), neon (signs, slogans, trim), painted light pools
// (soft additive glows, no real lights), the corporate-cheer posters, and clutter. ONE kit for the whole map: it follows
// the Graphics settings for everything it made (look.runtime.neonGlow, look.runtime.clutter, atmosphere.ambient.enabled
// for flicker) and ticks every neon. Decoration only: no colliders. Neon, pools and clutter live in groups flagged
// userData.dynamic, so static batching (world/staticBatch.js) leaves them alone and the settings can switch them.
//
//   const looks = createLookKit({ kit, colliders })
//   looks.bands({ along, from, to, wallAt, facing, gaps, colors: { wainscot, rail, band }, heights }) round openings
//   looks.neon(name)            a neon builder (world/neon.js) for one area
//   looks.pool(x, y, z, w, h, facing, color, opacity, { wash })   facing: 1 | -1 | 'x+' | 'x-' | 'floor'
//   looks.poster(kind, options, x, y, z, w, h, facing)            world/posterTextures.js, facing as for signs
//   looks.clutter({ name, area, kinds, seed, perSquareMeter, keepClear })
//   looks.glowSet(name, 'soft' | 'streak')   many painted glows merged into ONE additive mesh (one draw call):
//                 .add({ x, y, z, width, depth, dir: [dx, dz], color, strength, ceiling }) a horizontal patch on a floor (or
//                 a ceiling), `dir` pointing away from its bright edge (streak: bright where it starts, fading along dir); .finish()
//   looks.parts.neonPlacements   every neon sign / text placed ({ area, x, y, z, facing, width, color }): floor reflections
//   looks.update(dt), looks.reset(), looks.parts (parts.neonsByName: each area's neon builder)
// =============================================================================

import * as THREE from 'three';
import { createNeon } from '../../world/neon.js';
import { createDecorKit } from '../../world/decor.js';
import { scatter } from '../../world/scatter.js';
import { makeSoftFootprint } from '../../world/atmosphereTextures.js';
import { makePosterTexture } from '../../world/posterTextures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { look } from '../../config/look.js';
import { printedMaterial } from '../../world/mapKit.js';
import { atmosphere } from '../../config/environment.js';

const facingRotation = (mesh, facing) => {
  if (facing === 'floor') mesh.rotation.x = -Math.PI / 2;
  else if (facing === -1) mesh.rotation.y = Math.PI;
  else if (facing === 'x+') mesh.rotation.y = Math.PI / 2;
  else if (facing === 'x-') mesh.rotation.y = -Math.PI / 2;
};

// A soft wash for long strips (under trim tubes): bright along its top edge, fading downwards, the same all along.
function makeWashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  const fade = c.createLinearGradient(0, 0, 0, 64);
  fade.addColorStop(0, 'rgba(255,255,255,0.85)');
  fade.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = fade;
  c.fillRect(0, 0, 4, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createLookKit({ kit, colliders }) {
  const { box, mat } = kit;
  const neons = [];
  const neonsByName = {}; // area name -> its neon builder (the horror layer cuts an area's power)
  const clutters = [];
  const posters = [];
  const groups = new Map();

  const dynamicGroup = (name) => {
    if (groups.has(name)) return groups.get(name);
    const g = new THREE.Group();
    g.name = name;
    g.userData.dynamic = true;
    kit.group.add(g);
    groups.set(name, g);
    return g;
  };
  const poolGroup = dynamicGroup('look_light_pools');

  /** Wainscot (baseboard .. heights.wainscot), a chrome rail on top, a colour band, and a subtle 0.03 m dark baseboard skirting strip at floor level, round `gaps` ([from, to]). `floorY`: an upper floor. */
  function bands({ along, from, to, wallAt, facing, gaps = [], colors, heights = {}, name = 'look_wainscot', floorY = 0 }) {
    const h = { baseboard: 0.11, wainscot: 1.1, rail: 0.05, band: [1.32, 1.5], ...heights };
    const showBaseboard = colors.baseboard !== false && (colors.wainscot != null || colors.baseboard != null);
    const baseboard = showBaseboard ? mat(colors.baseboard ?? 0x26212c, { roughness: 0.6 }) : null;
    const wainscot = colors.wainscot != null ? mat(colors.wainscot, { roughness: 0.6 }) : null;
    const rail = colors.rail != null ? mat(colors.rail, { roughness: 0.25, metalness: 0.8 }) : null;
    const band = colors.band != null ? mat(colors.band, { roughness: 0.55 }) : null;
    let cursor = from;
    const pieces = [];
    for (const g of [...gaps].sort((a, b) => a[0] - b[0])) {
      if (g[0] > cursor) pieces.push([cursor, g[0]]);
      cursor = Math.max(cursor, g[1]);
    }
    if (cursor < to) pieces.push([cursor, to]);
    const a = wallAt;
    const b = wallAt + facing * 0.02;
    const baseOut = wallAt + facing * 0.032;
    const c = wallAt + facing * 0.035;
    for (const [u0, u1] of pieces) {
      if (u1 - u0 < 0.05) continue;
      const place = (y0, y1, d0, d1, m) => (along === 'x'
        ? box(u0, floorY + y0, Math.min(d0, d1), u1, floorY + y1, Math.max(d0, d1), m, { collide: false, name })
        : box(Math.min(d0, d1), floorY + y0, u0, Math.max(d0, d1), floorY + y1, u1, m, { collide: false, name }));
      if (baseboard) place(0, h.baseboard, a, baseOut, baseboard);
      if (wainscot) place(baseboard ? h.baseboard : 0, h.wainscot, a, b, wainscot);
      if (rail) place(h.wainscot, h.wainscot + h.rail, a, c, rail);
      if (band) place(h.band[0], h.band[1], a, b, band);
    }
  }

  const neonPlacements = []; // where every neon sign and text went (the concourse pass reflects them on shiny floors)
  function neon(name) {
    const n = createNeon({ group: dynamicGroup(`look_neon_${name}`) });
    const record = (opts, made) => {
      if (opts?.x == null || opts?.y == null || opts?.z == null || !made?.width) return;
      neonPlacements.push({ area: name, x: opts.x, y: opts.y, z: opts.z, facing: opts.facing ?? 1, width: made.width, color: opts.color });
    };
    const { sign, text } = n;
    n.sign = (opts = {}) => { const made = sign(opts); record(opts, made); return made; };
    n.text = (string, opts = {}) => { const made = text(string, opts); record(opts, made); return made; };
    neons.push(n);
    neonsByName[name] = n;
    return n;
  }

  const soft = makeSoftFootprint();
  const wash = makeWashTexture();
  const poolMaterials = new Map();
  const poolMat = (color, opacity, texture, vertexColors = false) => {
    const key = `${color}|${opacity}|${texture.uuid}|${vertexColors}`;
    if (!poolMaterials.has(key)) {
      poolMaterials.set(key, new THREE.MeshBasicMaterial({
        map: texture, color, vertexColors, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
    }
    return poolMaterials.get(key);
  };
  /** A glow on a wall (facing as for signs) or on the floor ('floor'), centred at (x, y, z), w x h metres. */
  function pool(x, y, z, w, h, facing, color, opacity, { wash: isWash = false, animated = false } = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), poolMat(color, opacity, isWash ? wash : soft));
    m.position.set(x, y, z);
    facingRotation(m, facing);
    m.name = 'light_pool';
    if (!animated) m.userData._poolSpec = { x, y, z, w, h, facing, color, opacity, isWash };
    poolGroup.add(m);
    return m;
  }

  // Only group fixed additive patches within one room. RGBA keeps opacity separate
  // from tint through tone mapping. Animated pools (e.g. the projector) stay individual.
  function staticPools(name, paint) {
    const sheets = new Map();
    paint((x, y, z, w, h, facing, color, opacity, { wash: isWash = false } = {}) => {
      const texture = isWash ? wash : soft;
      const plane = new THREE.PlaneGeometry(w, h);
      const pose = new THREE.Object3D();
      facingRotation(pose, facing);
      plane.applyQuaternion(pose.quaternion).translate(x, y, z);
      const tint = new THREE.Color(color);
      const rgba = new THREE.Float32BufferAttribute(new Float32Array(16), 4);
      for (let i = 0; i < 4; i++) rgba.setXYZW(i, tint.r, tint.g, tint.b, opacity);
      plane.setAttribute('color', rgba);
      if (!sheets.has(texture)) sheets.set(texture, []);
      sheets.get(texture).push(plane);
    });
    for (const [texture, planes] of sheets) {
      const material = poolMat(0xffffff, 1, texture, true);
      const mesh = new THREE.Mesh(mergeGeometries(planes), material);
      mesh.name = `light_pool_${name}`;
      poolGroup.add(mesh);
      for (const plane of planes) plane.dispose();
    }
  }

  const posterCache = new Map();
  /**
   * A poster / banner / notice (world/posterTextures.js): printed, so it takes the room's light (world/mapKit.js printedMaterial).
   * Mounts onto a flush 0.025 m backing/bezel by default so wall posters never float in mid-air; casual handwritten flyers
   * default to lightweight tape tabs (`frame: 'taped'`), ghost murals default to `frame: false`.
   */
  function poster(kind, options, x, y, z, w, h, facing, mount = {}) {
    const key = JSON.stringify([kind, options ?? null]);
    let material = posterCache.get(key);
    if (!material) {
      const texture = makePosterTexture(kind, options);
      material = printedMaterial(texture);
      posterCache.set(key, material);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, z);
    facingRotation(m, facing);
    m.name = `poster_${kind}`;
    kit.group.add(m);
    posters.push(m);

    const mode = mount.frame ?? options?.frame ?? (kind === 'ghost' ? false : options?.typeface === 'handwritten' ? 'taped' : 'framed');
    if (mode && facing !== 'floor') {
      const alongX = facing === 1 || facing === -1;
      const dir = facing === 1 || facing === 'x+' ? 1 : -1;
      const wallCoord = alongX ? z : x;
      const centerU = alongX ? x : z;
      const place = (u0, y0, u1, y1, d0, d1, material) => {
        const a = wallCoord + dir * d0, b = wallCoord + dir * d1;
        return alongX
          ? box(u0, y0, Math.min(a, b), u1, y1, Math.max(a, b), material, { collide: false, name: `hallway_poster_mount_${kind}` })
          : box(Math.min(a, b), y0, u0, Math.max(a, b), y1, u1, material, { collide: false, name: `hallway_poster_mount_${kind}` });
      };
      const hw = w / 2, hh = h / 2;
      const frameMat = mat(mount.frameColor ?? 0x262030);
      // Flush backing seated cleanly behind wall light pools & wainscot (0.025 m behind poster plane)
      place(centerU - hw + 0.006, y - hh + 0.006, centerU + hw - 0.006, y + hh - 0.006, -0.029, -0.025, frameMat);
      if (mode === 'taped') {
        // Lightweight masking-tape tabs at the top corners for casual flyers
        const tapeMat = mat(0xe6dcc0);
        const tw = Math.min(0.11, w * 0.16), th = 0.032;
        for (const side of [-1, 1]) {
          const tu = centerU + side * (hw - tw * 0.45);
          place(tu - tw / 2, y + hh - th * 0.35, tu + tw / 2, y + hh + th * 0.65, 0.005, 0.009, tapeMat);
        }
      } else {
        // Slim perimeter bezel frame sharing frameMat, 5 mm proud of poster plane
        const bw = mount.border ?? 0.026;
        place(centerU - hw - bw, y + hh - 0.006, centerU + hw + bw, y + hh + bw, -0.029, 0.005, frameMat);
        place(centerU - hw - bw, y - hh - bw, centerU + hw + bw, y - hh + 0.006, -0.029, 0.005, frameMat);
        place(centerU - hw - bw, y - hh + 0.006, centerU - hw + 0.006, y + hh - 0.006, -0.029, 0.005, frameMat);
        place(centerU + hw - 0.006, y - hh + 0.006, centerU + hw + bw, y + hh - 0.006, -0.029, 0.005, frameMat);
      }
    }
    return m;
  }

  // A streak's texture: bright along its starting edge (v = 0), fading out along it, soft at both sides.
  function makeStreakTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32; canvas.height = 64;
    const c = canvas.getContext('2d');
    const along = c.createLinearGradient(0, 64, 0, 0); // canvas bottom = v 0 (CanvasTexture flips Y)
    along.addColorStop(0, 'rgba(255,255,255,1)'); along.addColorStop(0.35, 'rgba(255,255,255,0.45)'); along.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = along; c.fillRect(0, 0, 32, 64);
    c.globalCompositeOperation = 'destination-in';
    const across = c.createLinearGradient(0, 0, 32, 0);
    across.addColorStop(0, 'rgba(0,0,0,0)'); across.addColorStop(0.25, 'rgba(0,0,0,1)'); across.addColorStop(0.75, 'rgba(0,0,0,1)'); across.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = across; c.fillRect(0, 0, 32, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  let streak = null;
  /** Many glows as one additive, vertex-coloured mesh in the light-pool group (so Neon glow switches them). */
  function glowSet(name, kind = 'soft') {
    const quads = [];
    const tint = new THREE.Color();
    return {
      add({ x, y, z, width, depth, dir = [0, 1], color, strength = 0.2, ceiling = false }) {
        const [dx, dz] = dir, tx = -dz, tz = dx; // along the glow / across it
        const p = (a, b) => [x + tx * a + dx * b, y, z + tz * a + dz * b];
        const corners = [p(-width / 2, -depth / 2), p(width / 2, -depth / 2), p(width / 2, depth / 2), p(-width / 2, depth / 2)];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        tint.set(color).multiplyScalar(strength);
        g.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [tint.r, tint.g, tint.b]), 3));
        // (winding: up-facing for floors; flipped for a ceiling)
        const up = (corners[1][0] - corners[0][0]) * (corners[3][2] - corners[0][2]) - (corners[1][2] - corners[0][2]) * (corners[3][0] - corners[0][0]) < 0;
        g.setIndex(up !== ceiling ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
        quads.push(g.toNonIndexed());
      },
      finish() {
        if (!quads.length) return null;
        const geometry = mergeGeometries(quads, false);
        geometry.computeBoundingSphere();
        const map = kind === 'streak' ? (streak ??= makeStreakTexture()) : soft;
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
          map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }));
        mesh.name = `glow_${name}`;
        poolGroup.add(mesh);
        return mesh;
      },
    };
  }

  let decorKit = null;
  function clutter({ name, area, kinds, seed, perSquareMeter, keepClear = [] }) {
    decorKit ??= createDecorKit();
    const c = scatter({
      kit: decorKit, area, kinds, density: look.runtime.clutter, seed, perSquareMeter, keepClear, colliders,
      parent: dynamicGroup(`look_clutter_${name}`), name: `clutter_${name}`,
    });
    clutters.push(c);
    return c;
  }

  // Following the Graphics settings (only when they change).
  let shown = null;
  function follow() {
    const glow = look.runtime.neonGlow;
    const flicker = atmosphere.ambient.enabled;
    const density = look.runtime.clutter;
    const key = `${glow}|${flicker}|${density}|${neons.length}|${clutters.length}`;
    if (key === shown) return;
    shown = key;
    for (const n of neons) n.setQuality({ halo: glow, flicker });
    poolGroup.visible = glow;
    for (const c of clutters) c.setDensity(density);
  }

  // Merge steady neon tubes per area/cell and static light_pool quads per cell (zero visual change, big draw-call drop).
  function compact({ cellSize = 16, upperY = 6 } = {}) {
    for (const n of neons) n.compact({ cellSize, upperY });
    const buckets = new Map();
    for (const child of poolGroup.children) {
      const spec = child.userData?._poolSpec;
      if (!spec) continue;
      // Keep floor pools flat on the floor and wall pools grouped by wall facing so merged bounds stay tight.
      const key = `${spec.isWash ? 1 : 0}|${spec.facing}|${Math.floor(spec.x / cellSize)}|${Math.floor(spec.z / cellSize)}|${spec.y > upperY ? 1 : 0}`;
      let list = buckets.get(key);
      if (!list) { list = []; buckets.set(key, list); }
      list.push(child);
    }
    const pose = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const texture = list[0].userData._poolSpec.isWash ? wash : soft;
      const planes = [];
      for (const m of list) {
        const s = m.userData._poolSpec;
        const plane = new THREE.PlaneGeometry(s.w, s.h);
        pose.rotation.set(0, 0, 0);
        facingRotation(pose, s.facing);
        pose.updateMatrix();
        plane.applyQuaternion(pose.quaternion).translate(s.x, s.y, s.z);
        tint.set(s.color);
        const rgba = new THREE.Float32BufferAttribute(new Float32Array(16), 4);
        for (let i = 0; i < 4; i++) rgba.setXYZW(i, tint.r, tint.g, tint.b, s.opacity);
        plane.setAttribute('color', rgba);
        planes.push(plane);
      }
      const geometry = mergeGeometries(planes, false);
      for (const p of planes) p.dispose();
      if (!geometry) continue;
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mergedMesh = new THREE.Mesh(geometry, poolMat(0xffffff, 1, texture, true));
      mergedMesh.name = 'light_pool';
      poolGroup.add(mergedMesh);
      for (const m of list) {
        m.removeFromParent();
        m.geometry.dispose();
      }
    }
  }

  return {
    bands, neon, pool, staticPools, poster, clutter, glowSet, compact,
    parts: { neons, neonsByName, clutters, posters, pools: poolGroup, neonPlacements },
    update(dt) {
      follow();
      for (const n of neons) n.update(dt);
    },
    reset() {
      follow();
    },
  };
}
