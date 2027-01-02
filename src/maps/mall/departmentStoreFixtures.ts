// =============================================================================
// HOFFMAN'S FIXTURES: the layout you fight in (positions and sizes in config/departmentStore.js).
//   front   cosmetics + fragrance glass counters (vaultable)
//   middle  six round clothing racks and three mannequins on plinths (weave through; never stand on)
//   back    the fitting rooms (zombies step out of the middle curtain), the shoe wall, the LAYAWAY counter (vaultable)
// The collision rule: counters are 0.95 m and vaultable; everything else is solid to tallMinHeight (2.1 m), because a jump
// from a counter top reaches about 2.0 m. Rack toppers are see-through colliders (bullets pass), like the glass railings.
// All of it is still and opaque, so the static batcher merges it (world/staticBatch.js); the map kit frees it on unload.
//
//   buildDepartmentFixtures({ kit, layout }) -> { fittingRoomSpawn: { x, z } }
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from '../../world/textures.ts';
import type { createMapKit, MapSignOptions } from '../../world/mapKit.ts';
import type { departmentStore as departmentStoreConfig } from '../../config/departmentStore.ts';

type DeptFixturesMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'mat' | 'sign' | 'addCollider' | 'group'>;

export interface BuildDepartmentFixturesOptions {
  kit: DeptFixturesMapKit;
  layout: typeof departmentStoreConfig;
}

interface ShapeOptions {
  material?: THREE.Material;
  rx?: number;
  rz?: number;
  name?: string;
}

interface FramedDoubleSignOptions {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  background: string;
  color: string;
  border?: number;
  coreColor?: number;
}

interface CounterOptions {
  x0: number;
  x1: number;
  z: number;
  name: string;
  glow: number;
  sides?: number;
  glass?: boolean;
  register?: boolean;
}

const CHROME = 0xc9ccd1;
const GOLD = 0xc9a14a;
const CABINET = 0xf6efe4;
const BURGUNDY = 0x8c2f45;
const WOOD = 0x6d2638;
const PLUM = 0x3a2236;
const VELVET = 0x522b38;
const MANNEQUIN = 0xebe4d8;

// Build a 3D sinusoidal pleated curtain mesh (closed wavy ribbon) so flat shading catches vertical fabric folds.
function makePleatedCurtainGeometry(width: number, height: number, amplitude: number, waves: number, thickness = 0.016): THREE.BufferGeometry {
  const segs = Math.max(8, Math.round(waves * 4));
  const dx = width / segs;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < segs; i++) {
    const u0 = -width / 2 + i * dx;
    const u1 = u0 + dx;
    const z0 = Math.sin((i / segs) * waves * Math.PI * 2) * amplitude;
    const z1 = Math.sin(((i + 1) / segs) * waves * Math.PI * 2) * amplitude;
    const len = Math.hypot(dx, z1 - z0) + 0.004;
    const g = new THREE.BoxGeometry(len, height, thickness);
    const yaw = -Math.atan2(z1 - z0, dx);
    g.rotateY(yaw);
    g.translate((u0 + u1) / 2, 0, (z0 + z1) / 2);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function buildDepartmentFixtures({ kit, layout: S }: BuildDepartmentFixturesOptions) {
  const { box, mat, addCollider, group } = kit;
  const sign = (text: string, opts: MapSignOptions) => kit.sign(text, { font: 'hoffmanBrand', ...opts }); // HOFFMAN'S house engraved caps
  const r = S.rect;
  const rand = seededRandom(1987);
  const deco = { collide: false };
  const tall = S.tallMinHeight;
  const mirrorMat = mat(0xb8cbd6, { metalness: 0.85, roughness: 0.12 });
  const brassMat = mat(GOLD, { metalness: 0.6, roughness: 0.35 });
  const vitrineGlassGeos: THREE.BufferGeometry[] = [];
  const addVitrinePane = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    vitrineGlassGeos.push(g.index ? g.toNonIndexed() : g);
  };

  // A mesh from any geometry, placed and turned (decoration: no collider).
  const shape = (geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number, ry = 0, opts: ShapeOptions = {}) => {
    const mesh = new THREE.Mesh(geometry, opts.material ?? mat(color));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.rz) mesh.rotation.z = opts.rz;
    if (opts.name) mesh.name = opts.name;
    group.add(mesh);
    return mesh;
  };

  // Helper for solid brass-framed double-sided sign boards (sandwiched cleanly between front/back planes).
  function framedDoubleSign(text: string, { x, y, z, width, height, background, color, border = 0.026, coreColor = PLUM }: FramedDoubleSignOptions) {
    const hw = width / 2, hh = height / 2;
    box(x - hw, y - hh, z - 0.016, x + hw, y + hh, z + 0.016, mat(coreColor), deco);
    // 4-sided brass frame surrounding the sign perimeter (zero overlap with sign planes)
    box(x - hw - border, y + hh, z - 0.022, x + hw + border, y + hh + border, z + 0.022, brassMat, deco);
    box(x - hw - border, y - hh - border, z - 0.022, x + hw + border, y - hh, z + 0.022, brassMat, deco);
    box(x - hw - border, y - hh, z - 0.022, x - hw, y + hh, z + 0.022, brassMat, deco);
    box(x + hw, y - hh, z - 0.022, x + hw + border, y + hh, z + 0.022, brassMat, deco);
    for (const facing of [-1, 1] as const) {
      sign(text, { x, y, z: z + facing * 0.026, width, height, facing, background, color });
    }
  }

  // Shared miniature geometries for vitrine displays (merged by batchStatic into 1 draw call).
  const miniCyl = new THREE.CylinderGeometry(0.024, 0.028, 0.095, 8);
  const miniTall = new THREE.CylinderGeometry(0.018, 0.022, 0.135, 8);
  const miniNeck = new THREE.CylinderGeometry(0.009, 0.011, 0.028, 6);
  const miniStopper = new THREE.IcosahedronGeometry(0.015, 0);
  const miniCompact = new THREE.CylinderGeometry(0.036, 0.036, 0.014, 10);
  const miniLipstick = new THREE.CylinderGeometry(0.008, 0.009, 0.055, 6);
  const miniBust = new THREE.CylinderGeometry(0.026, 0.044, 0.13, 8);

  // --- Glass counters (cosmetics, fragrance, layaway) --------------------------------------------------------------------
  function counter({ x0, x1, z, name, glow, sides = CABINET, glass = true, register = false }: CounterOptions) {
    const h = S.counterHeight;
    const d = S.counterDepth / 2;
    const len = x1 - x0;
    // Keep the exact 0..0.95 m vaultable collider unchanged for every counter.
    addCollider(x0, 0, z - d, x1, h, z + d).vaultable = true;

    // Recessed burgundy toe-kick (0..0.09 m)
    box(x0 + 0.03, 0, z - d + 0.035, x1 - 0.03, 0.09, z + d - 0.035, mat(BURGUNDY), deco);

    if (glass) {
      // Solid lower cabinet (0.09..0.48 m) with brass panel molding on both sides
      box(x0, 0.09, z - d, x1, 0.48, z + d, mat(sides), { collide: false, name: `deptstore_counter_${name}` });
      for (const side of [-1, 1]) {
        const faceZ = z + side * d;
        const zA = side < 0 ? faceZ - 0.012 : faceZ + 0.002;
        const zB = side < 0 ? faceZ - 0.002 : faceZ + 0.012;
        box(x0 + 0.12, 0.15, zA, x1 - 0.12, 0.18, zB, brassMat, deco);
        box(x0 + 0.12, 0.39, zA, x1 - 0.12, 0.42, zB, brassMat, deco);
        box(x0 + 0.12, 0.18, zA, x0 + 0.15, 0.39, zB, brassMat, deco);
        box(x1 - 0.15, 0.18, zA, x1 - 0.12, 0.39, zB, brassMat, deco);
      }

      // Brass sill rail (0.48..0.51 m) + plush velvet display deck (0.50..0.53 m)
      box(x0 - 0.01, 0.48, z - d - 0.01, x1 + 0.01, 0.51, z + d + 0.01, brassMat, deco);
      box(x0 + 0.04, 0.51, z - d + 0.04, x1 - 0.04, 0.535, z + d - 0.055, mat(VELVET), deco);

      // Clerk-side (+Z) solid backing panel with sliding-door trim on outside and mirrored interior facing the vitrine
      box(x0 + 0.04, 0.51, z + d - 0.036, x1 - 0.04, 0.91, z + d - 0.006, mat(WOOD), deco);
      box(x0 + 0.06, 0.525, z + d - 0.052, x1 - 0.06, 0.895, z + d - 0.042, mirrorMat, deco);
      // Clerk-side sliding door seam & brass handles
      box((x0 + x1) / 2 - 0.01, 0.53, z + d - 0.005, (x0 + x1) / 2 + 0.01, 0.89, z + d + 0.008, mat(PLUM), deco);
      for (const hx of [(x0 + x1) / 2 - 0.14, (x0 + x1) / 2 + 0.14]) {
        box(hx - 0.015, 0.66, z + d - 0.004, hx + 0.015, 0.78, z + d + 0.016, brassMat, deco);
      }

      // Brass corner posts & front center mullion (0.51..0.91 m)
      for (const px of [x0, x1 - 0.04]) {
        for (const pz of [z - d, z + d - 0.04]) {
          box(px, 0.51, pz, px + 0.04, 0.91, pz + 0.04, brassMat, deco);
        }
      }
      box((x0 + x1) / 2 - 0.018, 0.51, z - d, (x0 + x1) / 2 + 0.018, 0.91, z - d + 0.036, brassMat, deco);

      // Top open brass perimeter rim (0.91..0.956 m) so the glass top is clearly framed and transparent
      const rim = 0.048;
      box(x0 - 0.015, h - 0.04, z - d - 0.015, x1 + 0.015, h + 0.006, z - d + rim, brassMat, deco);
      box(x0 - 0.015, h - 0.04, z + d - rim, x1 + 0.015, h + 0.006, z + d + 0.015, brassMat, deco);
      box(x0 - 0.015, h - 0.04, z - d + rim, x0 + rim, h + 0.006, z + d - rim, brassMat, deco);
      box(x1 - rim, h - 0.04, z - d + rim, x1 + 0.015, h + 0.006, z + d - rim, brassMat, deco);

      // Warm interior vitrine light bar tucked under the front top rim
      box(x0 + 0.06, 0.882, z - d + 0.052, x1 - 0.06, 0.904, z - d + 0.088, mat(glow, { emissive: glow, emissiveIntensity: 0.45 }), deco);

      // Transparent glass panes (front, left, right, top) queued for a single merged draw call
      addVitrinePane(x0 + 0.044, 0.515, z - d + 0.014, x1 - 0.044, 0.908, z - d + 0.022); // front
      addVitrinePane(x0 + 0.014, 0.515, z - d + 0.044, x0 + 0.022, 0.908, z + d - 0.044); // west
      addVitrinePane(x1 - 0.022, 0.515, z - d + 0.044, x1 - 0.014, 0.908, z + d - 0.044); // east
      addVitrinePane(x0 + rim + 0.004, h - 0.022, z - d + rim + 0.004, x1 - rim - 0.004, h - 0.01, z + d - rim - 0.004); // top

      // 3D miniature displays inside the recessed vitrine: stepped jewelry risers, perfume bottles, compacts & lipsticks
      const deckY = 0.535;
      const isCosmetics = name === 'COSMETICS';
      // 3 stepped velvet/cream display risers across the counter width
      for (let k = 0; k < 3; k++) {
        const rx = x0 + 0.52 + k * ((len - 1.04) / 2);
        const rw = 0.34, rd = 0.16;
        const rh = k === 1 ? 0.09 : 0.06;
        box(rx - rw, deckY, z - 0.02, rx + rw, deckY + rh, z + rd, mat(k === 1 ? CABINET : 0x6d2638), deco);
        box(rx - rw - 0.006, deckY + rh, z - 0.026, rx + rw + 0.006, deckY + rh + 0.01, z + rd + 0.006, brassMat, deco);
        const topY = deckY + rh + 0.01;
        // Arrange miniature perfume bottles, compacts, or jewelry busts on each riser + front deck
        if (isCosmetics) {
          // Open compacts on the riser
          for (const dx of [-0.18, 0.0, 0.18]) {
            const cx = rx + dx, cz = z + 0.05;
            shape(miniCompact, dx === 0 ? GOLD : 0x2b2d42, cx, topY + 0.007, cz);
            shape(miniCompact, 0xe8b4bc, cx, topY + 0.015, cz, 0, { rx: 0 });
            // Angled open compact lid
            const lid = box(cx - 0.032, topY + 0.012, cz + 0.024, cx + 0.032, topY + 0.072, cz + 0.034, mat(GOLD), deco);
            lid.rotation.x = -0.35;
          }
          // Lipstick tubes along the front velvet deck
          for (let j = 0; j < 4; j++) {
            const lx = rx - 0.22 + j * 0.145, lz = z - 0.18 + (j % 2) * 0.04;
            shape(miniLipstick, j % 2 ? GOLD : 0x2b2d42, lx, deckY + 0.028, lz);
            shape(miniLipstick, [0xc1121f, 0xe5989b, 0x8c2f45, 0xf4a259][j], lx, deckY + 0.068, lz);
          }
        } else {
          // Fragrance bottles (varied heights, necks, faceted stoppers) + center velvet jewelry bust
          for (const [idx, dx] of [-0.21, 0.0, 0.21].entries()) {
            const bx = rx + dx, bz = z + 0.06;
            if (k === 1 && idx === 1) {
              shape(miniBust, VELVET, bx, topY + 0.065, bz);
              box(bx - 0.03, topY + 0.085, bz - 0.035, bx + 0.03, topY + 0.097, bz - 0.025, brassMat, deco); // gold pendant bar
            } else {
              const bottleCol = [0xffb3c7, 0xd8c2ff, 0xbfe3ee, 0xf4d58d][Math.floor(rand() * 4)];
              const tallB = (k + idx) % 2 === 0;
              shape(tallB ? miniTall : miniCyl, bottleCol, bx, topY + (tallB ? 0.068 : 0.048), bz);
              shape(miniNeck, GOLD, bx, topY + (tallB ? 0.145 : 0.105), bz);
              shape(miniStopper, 0xf6efe4, bx, topY + (tallB ? 0.168 : 0.128), bz);
            }
          }
          // Front deck miniature vials & boxed scents
          for (let j = 0; j < 3; j++) {
            const vx = rx - 0.18 + j * 0.18, vz = z - 0.17;
            if (j === 1) {
              box(vx - 0.045, deckY, vz - 0.035, vx + 0.045, deckY + 0.09, vz + 0.035, mat(0xf6efe4), deco);
              box(vx - 0.052, deckY + 0.035, vz - 0.042, vx + 0.052, deckY + 0.055, vz + 0.042, brassMat, deco);
            } else {
              shape(miniCyl, [0xd8c2ff, 0xe8b4bc, 0xc9a14a][j], vx, deckY + 0.048, vz);
              shape(miniStopper, GOLD, vx, deckY + 0.108, vz);
            }
          }
        }
      }
    } else {
      // Solid cabinet counter (LAYAWAY): recessed toe-kick, paneled front, brass top lip
      box(x0, 0.09, z - d, x1, h - 0.04, z + d, mat(sides), { collide: false, name: `deptstore_counter_${name}` });
      box(x0 - 0.02, h - 0.04, z - d - 0.02, x1 + 0.02, h + 0.006, z + d + 0.02, brassMat, deco);
      for (const px of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2]) {
        box(px - 0.015, 0.16, z - d - 0.012, px + 0.015, h - 0.1, z - d - 0.002, brassMat, deco);
      }
      box(x0 + 0.2, 0.16, z - d - 0.012, x1 - 0.2, 0.19, z - d - 0.002, brassMat, deco);
      box(x0 + 0.2, h - 0.13, z - d - 0.012, x1 - 0.2, h - 0.1, z - d - 0.002, brassMat, deco);
    }

    if (register) {
      box(x1 - 0.55, h + 0.006, z - 0.2, x1 - 0.1, h + 0.12, z + 0.2, mat(0x2b2d42), deco);
      box(x1 - 0.52, h + 0.025, z - 0.215, x1 - 0.13, h + 0.09, z - 0.202, mat(CHROME), deco); // cash drawer face
      box(x1 - 0.51, h + 0.12, z - 0.14, x1 - 0.14, h + 0.32, z - 0.04, mat(0x2b2d42), deco); // CRT hood
      box(x1 - 0.48, h + 0.15, z - 0.15, x1 - 0.17, h + 0.29, z - 0.142, mat(0x1d1626, { emissive: 0x63e6be, emissiveIntensity: 0.25 }), deco);
    }
    // Hanging double-sided sign with solid brass-framed board sandwiched between both faces.
    const sw = Math.min(2.6, len);
    framedDoubleSign(name, { x: (x0 + x1) / 2, y: 3.2, z, width: sw, height: 0.4, background: '#8c2f45', color: '#f6e7c8', border: 0.032 });
    for (const x of [x0 + 0.3, x1 - 0.3]) {
      box(x - 0.01, 3.462, z - 0.01, x + 0.01, S.height - 0.03, z + 0.01, mat(CHROME), deco);
      box(x - 0.03, 3.432, z - 0.03, x + 0.03, 3.462, z + 0.03, brassMat, deco);
      box(x - 0.03, S.height - 0.03, z - 0.03, x + 0.03, S.height, z + 0.03, brassMat, deco);
    }
  }
  for (const c of S.counters) counter(c);
  counter({ ...S.layaway, name: 'LAYAWAY', glow: 0xffd6a5, sides: WOOD, glass: false, register: true });

  // Merge all counter vitrine glass panes into a single shared transparent draw call.
  if (vitrineGlassGeos.length) {
    const mergedGlass = mergeGeometries(vitrineGlassGeos, false)!;
    for (const g of vitrineGlassGeos) g.dispose();
    const glassMesh = new THREE.Mesh(mergedGlass, mat(0xd8eef5, { transparent: true, opacity: 0.22, roughness: 0.15, depthWrite: false }));
    glassMesh.name = 'deptstore_vitrine_glass';
    group.add(glassMesh);
  }

  // --- Mannequins on plinths ------------------------------------------------------------------------------------------
  const P = S.plinth;
  const limb = new THREE.CylinderGeometry(0.055, 0.045, 1, 6);
  const torsoGeo = new THREE.CylinderGeometry(0.17, 0.13, 0.55, 6);
  const hipGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.2, 6);
  const headGeo = new THREE.IcosahedronGeometry(0.11, 0);
  const dressGeo = new THREE.CylinderGeometry(0.17, 0.3, 0.75, 6);
  const POSES: Record<string, [number, number][]> = { // shoulder swing (forward, out) per arm in radians: [left, right]
    hip: [[0.2, 0.9], [0.1, -0.25]],
    wave: [[0.05, 0.25], [-0.2, -2.6]],
    point: [[0.1, 0.25], [1.4, -0.15]],
  };
  S.mannequins.forEach((m, i) => {
    const half = P.size / 2;
    box(m.x - half, 0, m.z - half, m.x + half, P.height, m.z + half, mat(0x2b2d42), { name: 'deptstore_plinth' });
    box(m.x - half - 0.02, P.height - 0.03, m.z - half - 0.02, m.x + half + 0.02, P.height + 0.006, m.z + half + 0.02, mat(GOLD), deco); // (6 mm proud)
    const b = P.body / 2;
    addCollider(m.x - b, P.height, m.z - b, m.x + b, tall, m.z + b); // the figure: nothing to stand on
    const fig = new THREE.Group();
    fig.position.set(m.x, P.height, m.z);
    fig.rotation.y = m.yaw;
    group.add(fig);
    const part = (geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, rz = 0, sy = 1) => {
      const mesh = new THREE.Mesh(geo, mat(color));
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, 0, rz);
      mesh.scale.y = sy;
      fig.add(mesh);
    };
    const outfit = S.rackColors[(i * 3 + 1) % S.rackColors.length];
    for (const s of [-1, 1]) part(limb, MANNEQUIN, s * 0.09, 0.42, 0, 0, s * 0.04, 0.84); // legs
    part(hipGeo, MANNEQUIN, 0, 0.9, 0);
    part(dressGeo, outfit, 0, 0.92, 0); // a shift dress over the hips
    part(torsoGeo, outfit, 0, 1.28, 0);
    part(limb, MANNEQUIN, 0, 1.62, 0, 0, 0, 0.14); // neck
    part(headGeo, MANNEQUIN, 0, 1.76, 0);
    POSES[m.pose].forEach(([forward, out], k) => {
      const s = k === 0 ? -1 : 1;
      const len = 0.62;
      // The arm hangs from the shoulder, swung forward and out (a big negative `out` raises it overhead)
      const dirX = s * Math.sin(out);
      const dirY = -Math.cos(forward) * Math.cos(out);
      const dirZ = Math.sin(forward);
      const mesh = new THREE.Mesh(limb, mat(MANNEQUIN));
      mesh.position.set(s * 0.21 + (dirX * len) / 2, 1.5 + (dirY * len) / 2, (dirZ * len) / 2);
      mesh.scale.y = len;
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dirX, dirY, dirZ).normalize());
      fig.add(mesh);
    });
    fig.updateMatrixWorld(true);
  });

  // --- Round clothing racks -------------------------------------------------------------------------------------------
  const R = S.rackRadius;
  const ring = new THREE.TorusGeometry(R - 0.08, 0.018, 4, 16);
  const pole = new THREE.CylinderGeometry(0.028, 0.028, 1, 6);
  const base = new THREE.CylinderGeometry(0.34, 0.38, 0.06, 8);
  const tagGeo = new THREE.BoxGeometry(0.07, 0.1, 0.012);
  S.racks.forEach((k, i) => {
    const dept = S.departments[k.dept as keyof typeof S.departments];
    addCollider(k.x - R, 0, k.z - R, k.x + R, S.rackHeight, k.z + R); // the clothes (stop bullets)
    addCollider(k.x - R, S.rackHeight, k.z - R, k.x + R, tall, k.z + R).ignoreShots = true; // the topper: nothing to stand on
    shape(base, CHROME, k.x, 0.03, k.z);
    shape(pole, CHROME, k.x, 1.05, k.z).scale.y = 2.0;
    shape(ring, CHROME, k.x, S.rackHeight - 0.05, k.z, 0, { rx: Math.PI / 2 });
    // Garments hang from the ring: the department sets their length, colours and how picked over the rack is.
    const garment = new THREE.BoxGeometry(0.34, dept.length, 0.05);
    const n = 14;
    const keep = new Set();
    while (keep.size < dept.filled) keep.add(Math.floor(rand() * n));
    for (let j = 0; j < n; j++) {
      if (!keep.has(j)) continue;
      const a = (j / n) * Math.PI * 2 + rand() * 0.08;
      const rr = R - 0.1;
      const gx = k.x + Math.cos(a) * rr, gz = k.z + Math.sin(a) * rr;
      shape(garment, dept.colors[j % dept.colors.length], gx, S.rackHeight - 0.07 - dept.length / 2, gz, -a + Math.PI / 2, { rz: (rand() - 0.5) * 0.08 });
      if (dept.tags) shape(tagGeo, 0xffd23f, gx + Math.cos(a) * 0.04, S.rackHeight - 0.2, gz + Math.sin(a) * 0.04, -a + Math.PI / 2);
    }
    // The topper: the department's name, sandwiched on a solid brass-framed board readable from both sides.
    framedDoubleSign(dept.sign, {
      x: k.x, y: 1.95, z: k.z, width: 1.02, height: 0.26,
      background: i % 2 ? '#8c2f45' : '#2b2d42', color: '#f6e7c8', border: 0.022,
    });
    box(k.x - 0.045, 1.77, k.z - 0.032, k.x + 0.045, 1.80, k.z + 0.032, brassMat, deco);
  });

  // --- Fitting rooms (north-west corner): carved recessed booths behind the preserved outer collider envelope ----------
  const F = S.fittingRooms;
  const front = r.maxZ - F.depth;
  // Keep exact outer collider envelope (2.4 m tall) so spawn clearance, nav, and no-perch invariants stay identical.
  addCollider(F.x0, 0, front, F.x1, F.height, r.maxZ);
  const boothW = (F.x1 - F.x0) / F.booths;
  const boothBounds = (b: number) => ({ x0: F.x0 + b * boothW + 0.18, x1: F.x0 + (b + 1) * boothW - 0.18 });
  const headerY = 2.08;
  // Continuous header soffit above all 3 booths
  box(F.x0, headerY, front, F.x1, F.height, r.maxZ, mat(CABINET), { collide: false, name: 'deptstore_fitting_rooms' });
  // Structural partition piers framing the 3 booths (full depth)
  const pierSpans = [
    [F.x0, boothBounds(0).x0],
    [boothBounds(0).x1, boothBounds(1).x0],
    [boothBounds(1).x1, boothBounds(2).x0],
    [boothBounds(2).x1, F.x1],
  ];
  for (const [px0, px1] of pierSpans) {
    box(px0, 0, front, px1, headerY, r.maxZ, mat(CABINET), deco);
    box(px0 + 0.015, 0.008, front - 0.012, px1 - 0.015, 0.11, front, mat(PLUM), deco); // pier baseboard trim
  }
  const rodGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 8);
  const ringGeo = new THREE.TorusGeometry(0.026, 0.006, 4, 8);
  const flangeGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.014, 8);
  for (let b = 0; b < F.booths; b++) {
    const { x0: bx0, x1: bx1 } = boothBounds(b);
    const cx = (bx0 + bx1) / 2;
    const isOpen = b === F.openBooth;
    const alcoveDepth = isOpen ? 1.45 : 0.48; // 1.45 m real recessed alcove for open booth; shallow vestibule for closed booths
    const backZ = front + alcoveDepth;
    // Solid backing behind the carved booth depth
    box(bx0, 0, backZ, bx1, headerY, r.maxZ, mat(CABINET), deco);
    // Recessed booth carpet mat & vestibule inner liners
    box(bx0 + 0.012, 0.008, front + 0.02, bx1 - 0.012, 0.022, backZ - 0.01, mat(VELVET), deco);
    if (!isOpen) {
      box(bx0 + 0.012, 0.022, backZ - 0.018, bx1 - 0.012, headerY - 0.01, backZ - 0.006, mat(PLUM), deco);
    }
    // Cylindrical chrome rod with wall end-flanges, recessed inside the booth opening
    const rodZ = front + 0.14;
    const rod = shape(rodGeo, CHROME, cx, 2.02, rodZ, 0, { rz: Math.PI / 2 });
    rod.scale.y = (bx1 - bx0) + 0.02;
    for (const fx of [bx0 + 0.008, bx1 - 0.008]) shape(flangeGeo, CHROME, fx, 2.02, rodZ, 0, { rz: Math.PI / 2 });
    // Sinusoidal/pleated 3D curtains hanging from chrome rings
    const spans = isOpen ? [[bx0 + 0.02, bx0 + 0.44], [bx1 - 0.44, bx1 - 0.02]] : [[bx0 + 0.02, bx1 - 0.02]];
    for (const [u0, u1] of spans) {
      const spanW = u1 - u0;
      const waves = isOpen ? 3.5 : 6.5;
      const amp = isOpen ? 0.048 : 0.04;
      const curtainGeo = makePleatedCurtainGeometry(spanW, 1.88, amp, waves, 0.016);
      shape(curtainGeo, F.curtain, (u0 + u1) / 2, 1.05, rodZ, 0, { name: 'deptstore_curtain' });
      const ringCount = isOpen ? 4 : 8;
      for (let k = 0; k < ringCount; k++) {
        const rx = u0 + 0.04 + (k / (ringCount - 1)) * (spanW - 0.08);
        shape(ringGeo, CHROME, rx, 2.02, rodZ, Math.PI / 2);
      }
    }
    // Gold booth number plaque with printed booth number (1, 2, 3)
    box(cx - 0.14, 2.15, front - 0.022, cx + 0.14, 2.33, front - 0.006, brassMat, deco);
    sign(String(b + 1), { x: cx, y: 2.24, z: front - 0.029, width: 0.22, height: 0.14, facing: -1, background: '#c9a14a', color: '#3a2236' });
  }
  box(F.x0 - 0.02, F.height - 0.08, front - 0.06, F.x1 + 0.02, F.height, front, brassMat, deco); // cornice
  for (const sx of [(F.x0 + F.x1) / 2 - 1.1, (F.x0 + F.x1) / 2 + 1.1]) {
    box(sx - 0.02, F.height, front - 0.03, sx + 0.02, 2.66, front - 0.01, brassMat, deco); // mounting posts
  }
  sign('FITTING ROOMS', { x: (F.x0 + F.x1) / 2, y: 2.8, z: front - 0.038, width: 3.4, height: 0.45, facing: -1, background: '#8c2f45', color: '#f6e7c8', style: 'ovalPlaque' });

  // --- Shoe wall (east wall, north of the start room): real 0.42 m recessed shelving with 3D shoe pairs & boxes --------
  const W = S.shoeWall;
  const wx = r.maxX - W.depth;
  addCollider(wx, 0, W.z0, r.maxX, W.height, W.z1); // keep exact solid collider (2.2 m tall)
  const shelfBackX = r.maxX - 0.055;
  // Recessed plum back panel, burgundy toe-kick plinth, vertical uprights, and brass cornice cap
  box(shelfBackX, 0.08, W.z0 + 0.015, r.maxX - 0.012, W.height - 0.01, W.z1 - 0.015, mat(PLUM), { collide: false, name: 'deptstore_shoe_wall' });
  box(wx + 0.04, 0, W.z0, shelfBackX, 0.10, W.z1, mat(WOOD), deco);
  const bayCount = 5;
  const baySpan = (W.z1 - W.z0) / bayCount;
  for (let i = 0; i <= bayCount; i++) {
    const uz = W.z0 + i * baySpan;
    const z0 = i === 0 ? uz : uz - 0.022;
    const z1 = i === bayCount ? uz : uz + 0.022;
    box(wx + 0.024, 0, z0, shelfBackX, W.height, z1, mat(WOOD), deco);
  }
  box(wx - 0.03, W.height, W.z0 - 0.03, r.maxX - 0.01, W.height + 0.07, W.z1 + 0.03, brassMat, deco);

  // Helper: place a 3D shoe (sole + heel + toe box + ankle upper) on a shelf, facing out toward -X.
  const placeShoe = (cx: number, baseY: number, cz: number, color: THREE.ColorRepresentation, yaw = 0, tilt = 0) => {
    const shoeG = new THREE.Group();
    shoeG.position.set(cx, baseY, cz);
    shoeG.rotation.set(0, yaw, tilt);
    const addPart = (w: number, h: number, d: number, ox: number, oy: number, oz: number, col: THREE.ColorRepresentation) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(col));
      m.position.set(ox, oy, oz);
      shoeG.add(m);
    };
    addPart(0.22, 0.02, 0.082, 0, 0.01, 0, 0x2b2d42); // sole
    addPart(0.06, 0.034, 0.076, 0.075, 0.027, 0, 0x1d1626); // heel block
    addPart(0.115, 0.048, 0.078, -0.045, 0.044, 0, color); // toe box
    addPart(0.095, 0.082, 0.078, 0.052, 0.062, 0, color); // upper/collar
    group.add(shoeG);
    shoeG.updateMatrixWorld(true);
  };
  const shoeColors = [0xf6efe4, 0x2b2d42, 0xc1121f, 0xf4a259, 0x8c2f45, 0x5b8e7d];
  const boxColors = [0xc8a97e, 0xe8b4bc, 0xf4ecda, 0x8c2f45];
  const shelfYs = [0.35, 0.80, 1.25, 1.70];
  for (const [si, y] of shelfYs.entries()) {
    box(wx + 0.024, y - 0.03, W.z0 + 0.022, shelfBackX, y, W.z1 - 0.022, mat(WOOD), deco); // shelf board
    box(wx + 0.008, y - 0.042, W.z0 + 0.022, wx + 0.024, y, W.z1 - 0.022, brassMat, deco); // brass front lip proud of uprights
    const angled = si === 1 || si === 2;
    for (let bay = 0; bay < bayCount; bay++) {
      const bz0 = W.z0 + bay * baySpan + 0.05;
      const bz1 = W.z0 + (bay + 1) * baySpan - 0.05;
      if (angled) {
        // Angled wooden display ledge tilted toward the shopper
        const ledge = box(wx + 0.08, y + 0.018, bz0 + 0.02, shelfBackX - 0.04, y + 0.038, bz1 - 0.02, mat(CABINET), deco);
        ledge.rotation.z = 0.14;
      }
      if (si === 0) {
        // Bottom shelf: stacked shoeboxes with overhanging lids and end labels
        for (let slot = 0; slot < 4; slot++) {
          if (rand() < 0.18) continue;
          const sz = bz0 + 0.16 + slot * 0.36;
          const stack = 1 + Math.floor(rand() * 2);
          for (let k = 0; k < stack; k++) {
            const by = y + k * 0.135;
            const bcol = boxColors[Math.floor(rand() * boxColors.length)];
            box(wx + 0.08, by, sz - 0.12, shelfBackX - 0.05, by + 0.11, sz + 0.12, mat(bcol), deco);
            box(wx + 0.072, by + 0.108, sz - 0.128, shelfBackX - 0.042, by + 0.132, sz + 0.128, mat(CABINET), deco); // lid
            box(wx + 0.072, by + 0.03, sz - 0.055, wx + 0.08, by + 0.08, sz + 0.055, mat(0xf4ecda), deco); // label
          }
        }
      } else {
        // Display shelves: 3D shoe pairs interspersed with occasional shoeboxes
        for (let slot = 0; slot < 3; slot++) {
          if (rand() < 0.18) continue;
          const sz = bz0 + 0.24 + slot * 0.48;
          if (si === 3 && slot === 1 && bay % 2 === 0) {
            // Top shelf accent shoebox stack
            const bcol = boxColors[bay % boxColors.length];
            box(wx + 0.09, y, sz - 0.14, shelfBackX - 0.05, y + 0.12, sz + 0.14, mat(bcol), deco);
            box(wx + 0.082, y + 0.118, sz - 0.148, shelfBackX - 0.042, y + 0.142, sz + 0.148, mat(CABINET), deco);
          } else {
            const scol = shoeColors[Math.floor(rand() * shoeColors.length)];
            const baseY = angled ? y + 0.036 : y + 0.004;
            const tilt = angled ? 0.14 : 0;
            const shoeX = wx + 0.24;
            placeShoe(shoeX, baseY, sz - 0.07, scol, 0.15, tilt);
            placeShoe(shoeX, baseY, sz + 0.07, scol, -0.22, tilt);
          }
        }
      }
    }
  }
  // Support posts grounding the SHOES oval sign on the shoe-wall cornice
  for (const sz of [(W.z0 + W.z1) / 2 - 0.72, (W.z0 + W.z1) / 2 + 0.72]) {
    box(wx + 0.01, W.height + 0.07, sz - 0.02, wx + 0.05, 2.48, sz + 0.02, brassMat, deco);
  }
  sign('SHOES', { x: wx - 0.01, y: 2.6, z: (W.z0 + W.z1) / 2, width: 2.2, height: 0.45, facing: 'x-', background: '#8c2f45', color: '#f6e7c8', style: 'ovalPlaque' });

  return { fittingRoomSpawn: { x: (F.x0 + F.x1) / 2, z: front - 0.8 } };
}
