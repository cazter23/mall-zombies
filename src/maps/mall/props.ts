// =============================================================================
// MALL PROPS
// Reusable mall furniture built with the map kit (world/mapKit.js):
//   shopFront   a decorative shop facade on a wall (colored front, dark window, sign)
//   pillar      a full-height pillar with a wider base (one solid collider)
//   bench       a low bench you can jump onto or vault over
//   planter     a planter box with a bush or a small tree
//   lightPanel  a glowing ceiling light panel (or a dead one)
//   gondola     a double-sided store shelf stocked with product boxes (Mega Mart)
//   checkout    a vaultable checkout counter with belt, register and lane light
//   wallDoor    a painted-on service / exit door with an optional sign
//   boardedVent planks over a vent (zombie spawn dressing)
//   wallStripe  a painted stripe along a wall
//   escalator   an escalator up through the ceiling (sealed: rope barrier, OUT OF ORDER, unclimbable)
//   elevatorDoors sealed elevator doors on a wall (taped off, floor indicator, call button)
//   foodStall   a food-court stall (facade, awning, counter, gear); one solid 1.2m block you can't get onto
//   tableSet    a round table with four stools (hop on; zombies walk round)
//   trashCan    a solid bin
//   lockerBank  staff lockers against a wall (solid, too tall to climb)
//   electricalPanel a panel + DANGER sign on a wall (decorative; a future "power" switch spot)
//   pipeRun     exposed pipes along a wall near the ceiling (decorative)
//   vendingMachine  the ammo cache: a solid, lit vending machine against a wall; returns where to buy from it
//   serviceDesk     the Customer Service booth (gun tiers): a walled office with a service window, clerk and signs
//                   against a wall, one solid collider; returns its buy spot
//   clerk           a zombie shop clerk in an apron behind a counter (decoration)
//   attachmentDisplay  a store's attachment counter: a glass case in front of a shop, or a pegboard on a wall, showing
//                   its attachments (big copies of the gun parts); returns a buy spot per attachment
// createMallProps(kit) returns these as functions; maps/mall/mall.js places them.
// =============================================================================

import * as THREE from 'three';
import { COLORS } from './palette.ts';
import { atmosphere, perchCap } from '../../config/environment.ts';
import { concourse } from '../../config/concourse.ts';
import { seededRandom } from '../../world/textures.ts';
import { buildServiceBooth } from './serviceDesk.ts';
import { stallThemes } from './stallThemes.ts';
import { buildAttachmentPart } from '../../weapons/models/upgradeParts.ts';
import { buildClerkFigure } from '../../zombies/zombieModel.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import type { VaultCollider } from '../../world/collision.ts';

type PropsMapKit = ReturnType<typeof createMapKit>;
type BoxOpts = { collide?: boolean; name?: string };
type Along = 'x' | 'z';
type Facing = 1 | -1;

export interface LightPanelRecord {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  ceilingY: number;
  dead: boolean;
  tint: number;
  mesh: THREE.Mesh;
}

export interface AttachmentDisplayItem {
  id: string;
  name: string;
}

export interface AttachmentDisplaySpot {
  id: string;
  position: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface AttachmentDisplayOptions {
  along: Along;
  center: number;
  wallAt: number;
  facing: Facing;
  floorY?: number;
  style?: 'case' | 'pegboard';
  items: readonly AttachmentDisplayItem[];
  title?: string;
  titleColor?: string;
  gap?: number;
  width?: number;
  height?: number;
  capTo?: number | null;
  bottom?: number;
  top?: number;
}

const METAL_COLORS = new Set([
  COLORS.metal, COLORS.tableLeg, COLORS.stainless, COLORS.elevatorSteel, COLORS.elevatorFrame,
  COLORS.escalatorBody, COLORS.escalatorStep, COLORS.escalatorPlate, COLORS.gondolaBase,
  COLORS.gondolaPanel, COLORS.gondolaShelf, COLORS.checkoutTop, COLORS.serviceDoor,
  COLORS.pipeGrey, COLORS.pipeRed, COLORS.locker, COLORS.lockerVent, COLORS.electricalPanel,
  COLORS.deskBell, COLORS.grill,
]);
const PLASTIC_COLORS = new Set([
  COLORS.stool, COLORS.stoolAlt, COLORS.tableTop, COLORS.trashCan, COLORS.safetyYellow,
  COLORS.vendBody, COLORS.vendTrim, COLORS.checkoutBody, COLORS.register,
]);
const WOOD_COLORS = new Set([
  COLORS.wood, COLORS.woodDark, COLORS.plank, COLORS.plywood, COLORS.pegboard, COLORS.deskTop,
]);
const GLASS_COLORS = new Set([
  COLORS.glass, COLORS.doorWindow, COLORS.balustradeGlass, COLORS.caseGlass, COLORS.vendGlass,
]);

export function createMallProps(kit: PropsMapKit) {
  const { box, sign, addCollider, group } = kit;
  const mat = (color: number, options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => kit.mat(color, {
    ...(METAL_COLORS.has(color) ? atmosphere.surfaces.metal : {}),
    ...(PLASTIC_COLORS.has(color) ? atmosphere.surfaces.plastic : {}),
    ...(WOOD_COLORS.has(color) ? atmosphere.surfaces.wood : {}),
    ...(GLASS_COLORS.has(color) ? atmosphere.surfaces.glass : {}),
    ...(color === COLORS.cardboard ? atmosphere.surfaces.cardboard : {}),
    ...options,
  });

  /**
   * A shop facade on a wall (decorative, not enterable).
   *   along:   'x' (the wall runs along X, like the concourse's long walls) or 'z' (a side wall)
   *   from/to: the shop's extent along the wall
   *   wallAt:  the wall's inner face (z for along 'x', x for along 'z')
   *   facing:  +1 or -1, the direction the shop front faces (into the room)
   */
  function shopFront({ along = 'x', from, to, wallAt, facing, color, text, textColor }: { along?: Along; from: number; to: number; wallAt: number; facing: Facing; color: number; text: string; textColor: string }): void {
    const d = (offset: number) => wallAt + facing * offset; // depth out from the wall
    const depth = (a: number, b: number): [number, number] => [Math.min(d(a), d(b)), Math.max(d(a), d(b))];
    // A box from u0..u1 along the wall, y0..y1 high, a..b out from the wall.
    const place = (u0: number, y0: number, u1: number, y1: number, [a, b]: [number, number], material: THREE.Material, options?: BoxOpts) => (along === 'x'
      ? box(u0, y0, a, u1, y1, b, material, options)
      : box(a, y0, u0, b, y1, u1, material, options));

    // Colored facade
    place(from, 0, to, 4.7, depth(0, 0.12), mat(color), { collide: false, name: `shop_${text}` });
    // Dark glass window
    place(from + 0.6, 0.35, to - 0.6, 3.15, depth(0.12, 0.15), mat(COLORS.glass), { collide: false });
    // Window frame mullions
    const frame = mat(COLORS.shopFrame);
    for (let i = 1; i < 3; i++) {
      const u = from + 0.6 + ((to - from - 1.2) * i) / 3;
      place(u - 0.05, 0.35, u + 0.05, 3.15, depth(0.15, 0.18), frame, { collide: false });
    }
    // Sign band
    const mid = (from + to) / 2;
    sign(text, {
      ...(along === 'x' ? { x: mid, z: d(0.14), facing } : { x: d(0.14), z: mid, facing: facing > 0 ? 'x+' : 'x-' }),
      y: 3.9, width: to - from - 1, height: 0.85,
      background: '#1f1a24', color: textColor,
    });
  }

  /** A full-height pillar centered at (x, z). The collider includes the wider base. */
  function pillar(x: number, z: number, height: number): void {
    box(x - 0.4, 0.3, z - 0.4, x + 0.4, height, z + 0.4, mat(COLORS.pillar), { collide: false, name: 'pillar' });
    const wrap = concourse.fixtures.pillarWraps; // a mirrored wrap at eye level (2 cm proud), very 1986
    box(x - 0.42, wrap.from, z - 0.42, x + 0.42, wrap.to, z + 0.42, kit.mat(wrap.color, atmosphere.surfaces.metal), { collide: false, name: 'pillar_wrap' });
    box(x - 0.45, 0, z - 0.45, x + 0.45, 0.3, z + 0.45, mat(COLORS.pillarBase), { collide: false });
    addCollider(x - 0.45, 0, z - 0.45, x + 0.45, height, z + 0.45);
  }

  /** A bench: low enough (0.45m) to jump onto, and marked vaultable. */
  function bench(x0: number, z0: number, x1: number, z1: number): void {
    const legs = mat(COLORS.metal);
    const wood = mat(COLORS.wood);
    const alongX = x1 - x0 > z1 - z0;
    if (alongX) {
      for (const lx of [x0 + 0.14, x1 - 0.24]) {
        box(lx, 0.03, z0 + 0.06, lx + 0.1, 0.36, z1 - 0.06, legs, { collide: false });
        box(lx - 0.03, 0, z0 + 0.03, lx + 0.13, 0.03, z1 - 0.03, legs, { collide: false }); // foot plate
      }
      // Under-seat metal support rails connecting the legs
      box(x0 + 0.08, 0.36, z0 + 0.09, x1 - 0.08, 0.395, z0 + 0.15, legs, { collide: false });
      box(x0 + 0.08, 0.36, z1 - 0.15, x1 - 0.08, 0.395, z1 - 0.09, legs, { collide: false });
      // 4 slatted wood planks across Z
      const slats = 4, gap = 0.024, slatW = ((z1 - z0) - gap * (slats - 1)) / slats;
      for (let i = 0; i < slats; i++) {
        const sz0 = z0 + i * (slatW + gap);
        box(x0, 0.395, sz0, x1, 0.45, sz0 + slatW, wood, { collide: false, ...(i === 0 ? { name: 'bench' } : {}) });
      }
    } else {
      for (const lz of [z0 + 0.14, z1 - 0.24]) {
        box(x0 + 0.06, 0.03, lz, x1 - 0.06, 0.36, lz + 0.1, legs, { collide: false });
        box(x0 + 0.03, 0, lz - 0.03, x1 - 0.03, 0.03, lz + 0.13, legs, { collide: false }); // foot plate
      }
      box(x0 + 0.09, 0.36, z0 + 0.08, x0 + 0.15, 0.395, z1 - 0.08, legs, { collide: false });
      box(x1 - 0.15, 0.36, z0 + 0.08, x1 - 0.09, 0.395, z1 - 0.08, legs, { collide: false });
      const slats = 4, gap = 0.024, slatW = ((x1 - x0) - gap * (slats - 1)) / slats;
      for (let i = 0; i < slats; i++) {
        const sx0 = x0 + i * (slatW + gap);
        box(sx0, 0.395, z0, sx0 + slatW, 0.45, z1, wood, { collide: false, ...(i === 0 ? { name: 'bench' } : {}) });
      }
    }
    addCollider(x0, 0, z0, x1, 0.45, z1).vaultable = true;
  }

  /**
   * A planter box (0.6m) with low-poly greenery: a bush; a tree with { tree: true }; a TALL tree ({ tree: 'tall' }: the
   * canopy above eye-level signage, for courts open to a high roof); or a hedge ({ hedge: true }: a row of bushes along
   * the long side, low enough to see the signs beyond). Each planter turns and sizes its foliage a little by where it
   * stands (no Math.random: the map must build the same every time), so repeated trees don't read as copies.
   */
  function planter(x0: number, z0: number, x1: number, z1: number, { tree = false, hedge = false }: { tree?: boolean | 'tall'; hedge?: boolean } = {}): void {
    const h = 0.6;
    const bodyMat = mat(COLORS.planter);
    const copingMat = mat(COLORS.pillarBase);
    addCollider(x0, 0, z0, x1, h, z1);
    // Recessed soil bed inside a 4-sided rim + overhanging stone coping cap
    const rim = 0.12;
    const soilY = h - 0.09;
    box(x0, 0, z0, x1, soilY, z1, bodyMat, { collide: false, name: 'planter' });
    box(x0 + rim, soilY, z0 + rim, x1 - rim, soilY + 0.025, z1 - rim, mat(COLORS.soil), { collide: false });
    box(x0, soilY, z0, x1, h, z0 + rim, bodyMat, { collide: false });
    box(x0, soilY, z1 - rim, x1, h, z1, bodyMat, { collide: false });
    box(x0, soilY, z0 + rim, x0 + rim, h, z1 - rim, bodyMat, { collide: false });
    box(x1 - rim, soilY, z0 + rim, x1, h, z1 - rim, bodyMat, { collide: false });
    // Overhanging stone coping rim
    const ov = 0.04, cp = rim + 0.02;
    box(x0 - ov, h, z0 - ov, x1 + ov, h + 0.048, z0 + cp, copingMat, { collide: false });
    box(x0 - ov, h, z1 - cp, x1 + ov, h + 0.048, z1 + ov, copingMat, { collide: false });
    box(x0 - ov, h, z0 + cp, x0 + cp, h + 0.048, z1 - cp, copingMat, { collide: false });
    box(x1 - cp, h, z0 + cp, x1 + ov, h + 0.048, z1 - cp, copingMat, { collide: false });

    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const vary = seededRandom(Math.abs(Math.round(cx * 73 + cz * 151)) + 1);
    const leafy = (radius: number, color: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), mat(color));
      m.position.set(x, y, z);
      m.rotation.set(vary() * Math.PI, vary() * Math.PI, 0);
      m.scale.setScalar(0.9 + vary() * 0.2);
      group.add(m);
      return m;
    };
    if (tree) {
      const tall = tree === 'tall';
      const trunkTop = tall ? 4.0 : 2.1;
      addCollider(cx - 0.15, h, cz - 0.15, cx + 0.15, h + trunkTop, cz + 0.15);
      const barkMat = mat(COLORS.woodDark);
      const trunkH = trunkTop + 0.08;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.165, trunkH, 8), barkMat);
      trunk.position.set(cx, soilY + 0.02 + trunkH / 2, cz);
      trunk.name = 'tree_trunk';
      const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.22, 0.18, 8), barkMat);
      flare.position.set(cx, soilY + 0.10, cz);
      group.add(trunk, flare);
      // Two short upper branch limbs into the foliage
      for (const [ang, tilt] of [[0.6, 0.45], [3.5, 0.4]]) {
        const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 0.65, 6), barkMat);
        limb.position.set(cx + Math.cos(ang) * 0.18, h + trunkTop - 0.12, cz + Math.sin(ang) * 0.18);
        limb.rotation.set(Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt);
        group.add(limb);
      }
      const [main, top] = vary() < 0.5 ? [COLORS.leaves, COLORS.leavesDark] : [COLORS.leavesDark, COLORS.leaves];
      leafy(1.25, main, cx, h + trunkTop + 0.8, cz);
      leafy(0.8, top, cx + 0.3, h + trunkTop + 1.6, cz - 0.2);
    } else if (hedge) {
      const alongX = x1 - x0 >= z1 - z0;
      const length = alongX ? x1 - x0 : z1 - z0;
      const count = Math.max(1, Math.round(length / 1.1));
      for (let i = 0; i < count; i++) {
        const u = -length / 2 + (i + 0.5) * (length / count);
        const bush = leafy(0.55, i % 2 ? COLORS.leavesDark : COLORS.leaves, alongX ? cx + u : cx, h + 0.35, alongX ? cz : cz + u);
        bush.scale.y *= 0.8;
      }
    } else {
      const bush = leafy(0.55, COLORS.leaves, cx, h + 0.35, cz);
      bush.scale.y *= 0.8;
    }
  }

  /** A ceiling light panel spanning x0..x1 / z0..z1, just under a ceiling at `ceilingY`. */
  const panels: LightPanelRecord[] = []; // every light panel built (the concourse pass paints a soft pool on the floor under the lit ones)
  function lightPanel(x0: number, z0: number, x1: number, z1: number, ceilingY: number, { dead = false, tint = COLORS.lightPanel, glow = 1.35 } = {}): void {
    const material = dead
      ? mat(COLORS.deadLightPanel, { roughness: 0.45, metalness: 0.15 })
      : mat(tint, { emissive: tint, emissiveIntensity: glow, roughness: 0.2 });
    const frameMat = mat(COLORS.metal);
    const rim = Math.min(0.045, (x1 - x0) * 0.15, (z1 - z0) * 0.15);
    // Slim metallic perimeter troffer frame + recessed glowing diffuser + cross-mullion grid
    const mesh = box(x0 + rim, ceilingY - 0.045, z0 + rim, x1 - rim, ceilingY - 0.005, z1 - rim, material, { collide: false });
    box(x0, ceilingY - 0.065, z0, x1, ceilingY, z0 + rim, frameMat, { collide: false });
    box(x0, ceilingY - 0.065, z1 - rim, x1, ceilingY, z1, frameMat, { collide: false });
    box(x0, ceilingY - 0.065, z0 + rim, x0 + rim, ceilingY, z1 - rim, frameMat, { collide: false });
    box(x1 - rim, ceilingY - 0.065, z0 + rim, x1, ceilingY, z1 - rim, frameMat, { collide: false });
    const mw = 0.022;
    const sx = x1 - x0, sz = z1 - z0;
    const cols = Math.max(1, Math.min(3, Math.round(sx / 1.1)));
    const rows = Math.max(1, Math.min(3, Math.round(sz / 1.1)));
    for (let i = 1; i < cols; i++) {
      const mx = x0 + (sx * i) / cols;
      box(mx - mw / 2, ceilingY - 0.06, z0 + rim, mx + mw / 2, ceilingY - 0.045, z1 - rim, frameMat, { collide: false });
    }
    for (let j = 1; j < rows; j++) {
      const mz = z0 + (sz * j) / rows;
      box(x0 + rim, ceilingY - 0.06, mz - mw / 2, x1 - rim, ceilingY - 0.045, mz + mw / 2, frameMat, { collide: false });
    }
    panels.push({ x0, z0, x1, z1, ceilingY, dead, tint, mesh }); // (mesh: the horror layer dims lit panels with their lamps)
  }

  // --- Big-box store props (Mega Mart) ----------------------------------------

  // Maps a position along a wall + depth out of it to x/z, for props that can sit on either kind of
  // wall: along 'x' -> (u, depth) = (x, z); along 'z' -> (u, depth) = (z, x).
  function wallPlacer(along: Along) {
    return (u0: number, y0: number, u1: number, y1: number, a: number, b: number, material: THREE.Material, options?: BoxOpts) => (along === 'x'
      ? box(u0, y0, Math.min(a, b), u1, y1, Math.max(a, b), material, options)
      : box(Math.min(a, b), y0, u0, Math.max(a, b), y1, u1, material, options));
  }

  /**
   * A double-sided shelving unit ("gondola") stocked with product boxes. One solid collider
   * (blocks walking, sight and bullets). Runs along its longer side. Products are one
   * InstancedMesh per gondola (hundreds of boxes, one draw call); `seed` keeps the stock the
   * same every load; about `looted` of the slots are empty.
   */
  function gondola(x0: number, z0: number, x1: number, z1: number, { height = 2.0, seed = 1, looted = 0.12, stock = true } = {}): void {
    addCollider(x0, 0, z0, x1, height, z1);
    addCollider(x0, height, z0, x1, height + perchCap, z1).ignoreShots = true; // the topper: nothing to stand on (2.0 m is one sprint-jump from a checkout counter)
    const alongX = x1 - x0 >= z1 - z0;
    // Work in (u = along the gondola, w = across it) and map back to (x, z).
    const [u0, u1, w0, w1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    const wMid = (w0 + w1) / 2;
    const put = (a0: number, y0: number, a1: number, y1: number, b0: number, b1: number, material: THREE.Material) => (alongX
      ? box(a0, y0, b0, a1, y1, b1, material, { collide: false })
      : box(b0, y0, a0, b1, y1, a1, material, { collide: false }));

    put(u0, 0, u1, 0.12, w0, w1, mat(COLORS.gondolaBase)); // base / kick plate
    put(u0, 0.12, u1, height, wMid - 0.03, wMid + 0.03, mat(COLORS.gondolaPanel)); // center spine
    put(u0, height - 0.04, u1, height, w0 + 0.05, w1 - 0.05, mat(COLORS.gondolaShelf)); // top cap
    const levels = [0.12, 0.62, 1.12, 1.62]; // shelf tops (the base is the bottom shelf)
    for (const y of levels.slice(1)) {
      put(u0 + 0.02, y - 0.03, u1 - 0.02, y, w0, wMid - 0.03, mat(COLORS.gondolaShelf));
      put(u0 + 0.02, y - 0.03, u1 - 0.02, y, wMid + 0.03, w1, mat(COLORS.gondolaShelf));
    }

    // A map can supply its own themed stock while keeping this exact shelving/collision.
    if (!stock) return;
    // Product boxes on every shelf, both faces.
    const rand = seededRandom(seed);
    const items = [];
    for (const side of [-1, 1]) {
      const face = side < 0 ? w0 : w1; // the shelf's open edge on this side
      for (const y of levels) {
        let u = u0 + 0.06;
        while (u < u1 - 0.3) {
          const width = 0.22 + rand() * 0.2;
          if (u + width > u1 - 0.06) break;
          if (rand() > looted) {
            const h = 0.18 + rand() * 0.24;
            const depth = 0.24 + rand() * 0.12;
            items.push({ u: u + width / 2, y: y + h / 2, w: face - side * (0.03 + depth / 2), width, h, depth, color: COLORS.products[Math.floor(rand() * COLORS.products.length)] });
          }
          u += width + 0.02 + rand() * 0.05;
        }
      }
    }
    const products = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true }),
      items.length,
    );
    products.name = 'products';
    const m = new THREE.Matrix4();
    const color = new THREE.Color();
    items.forEach((it, i) => {
      if (alongX) m.makeScale(it.width, it.h, it.depth).setPosition(it.u, it.y, it.w);
      else m.makeScale(it.depth, it.h, it.width).setPosition(it.w, it.y, it.u);
      products.setMatrixAt(i, m);
      products.setColorAt(i, color.setHex(it.color));
    });
    group.add(products);
  }

  /**
   * A checkout counter running along X (vaultable across its short side, like the start room's
   * counter) with a belt, a register at the +X end and a numbered lane light.
   */
  function checkout(x0: number, z0: number, x1: number, z1: number, lane: number, { drawerOpen = false } = {}): void {
    addCollider(x0, 0, z0, x1, 0.95, z1).vaultable = true;
    const bodyMat = mat(COLORS.checkoutBody);
    const kickMat = mat(COLORS.shopFrame);
    const chromeMat = mat(COLORS.stainless);
    const regMat = mat(COLORS.register);
    // Recessed base kick-plate + main counter cabinet + top deck
    box(x0 + 0.05, 0, z0 + 0.05, x1 - 0.05, 0.11, z1 - 0.05, kickMat, { collide: false });
    box(x0, 0.11, z0, x1, 0.95, z1, bodyMat, { collide: false, name: 'checkout' });
    box(x0 - 0.04, 0.95, z0 - 0.04, x1 + 0.04, 1.0, z1 + 0.04, mat(COLORS.checkoutTop), { collide: false });
    // Chrome cart-bumper rails along both long sides with standoff brackets
    for (const [rz0, rz1, bz0, bz1] of [[z0 - 0.04, z0 - 0.018, z0 - 0.018, z0], [z1 + 0.018, z1 + 0.04, z1, z1 + 0.018]]) {
      box(x0 + 0.06, 0.24, rz0, x1 - 0.06, 0.285, rz1, chromeMat, { collide: false });
      for (const bx of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2]) {
        box(bx - 0.02, 0.245, bz0, bx + 0.02, 0.28, bz1, chromeMat, { collide: false });
      }
    }
    // Conveyor belt + recessed glass laser-scanner plate with stainless bezel
    const beltEnd = x1 - 0.95;
    box(x0 + 0.1, 1.0, z0 + 0.15, beltEnd, 1.015, z1 - 0.15, mat(COLORS.checkoutBelt), { collide: false });
    const scanX0 = beltEnd + 0.04, scanX1 = x1 - 0.64;
    const scanZ0 = z0 + 0.18, scanZ1 = z1 - 0.18;
    box(scanX0, 1.0, scanZ0, scanX1, 1.018, scanZ0 + 0.035, chromeMat, { collide: false });
    box(scanX0, 1.0, scanZ1 - 0.035, scanX1, 1.018, scanZ1, chromeMat, { collide: false });
    box(scanX0, 1.0, scanZ0 + 0.035, scanX0 + 0.035, 1.018, scanZ1 - 0.035, chromeMat, { collide: false });
    box(scanX1 - 0.035, 1.0, scanZ0 + 0.035, scanX1, 1.018, scanZ1 - 0.035, chromeMat, { collide: false });
    box(scanX0 + 0.035, 1.0, scanZ0 + 0.035, scanX1 - 0.035, 1.011, scanZ1 - 0.035,
      mat(0x16262c, { emissive: 0xd62839, emissiveIntensity: 0.35, roughness: 0.15 }), { collide: false });

    // Small impulse-buy candy/gum rack on customer-facing side (+Z)
    const rackX0 = x0 + 0.25, rackX1 = Math.min(x0 + 1.1, beltEnd - 0.1);
    if (rackX1 - rackX0 > 0.35) {
      box(rackX0, 0.44, z1, rackX0 + 0.025, 0.9, z1 + 0.1, kickMat, { collide: false });
      box(rackX1 - 0.025, 0.44, z1, rackX1, 0.9, z1 + 0.1, kickMat, { collide: false });
      for (const [ty, row] of [[0.52, 0], [0.74, 1]]) {
        box(rackX0 + 0.025, ty, z1, rackX1 - 0.025, ty + 0.02, z1 + 0.1, chromeMat, { collide: false });
        box(rackX0 + 0.025, ty + 0.02, z1 + 0.085, rackX1 - 0.025, ty + 0.055, z1 + 0.1, chromeMat, { collide: false });
        const nPacks = 4, pw = (rackX1 - rackX0 - 0.08) / nPacks;
        for (let k = 0; k < nPacks; k++) {
          const px0 = rackX0 + 0.04 + k * pw;
          box(px0, ty + 0.02, z1 + 0.015, px0 + pw - 0.02, ty + 0.13, z1 + 0.08,
            mat(COLORS.products[(lane + row * 3 + k) % COLORS.products.length]), { collide: false });
        }
      }
    }

    // Sculpted register: cash drawer base, angled keypad deck, receipt stub, elevated customer CRT display
    box(x1 - 0.56, 1.0, z0 + 0.18, x1 - 0.12, 1.13, z1 - 0.18, regMat, { collide: false });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, (z1 - z0) - 0.42), regMat);
    deck.position.set(x1 - 0.35, 1.18, (z0 + z1) / 2);
    deck.rotation.z = 0.28;
    group.add(deck);
    const keys = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, (z1 - z0) - 0.5), mat(0xd8dde3));
    keys.position.set(x1 - 0.37, 1.245, (z0 + z1) / 2);
    keys.rotation.z = 0.28;
    group.add(keys);
    box(x1 - 0.25, 1.21, z0 + 0.24, x1 - 0.17, 1.31, z0 + 0.32, mat(0xf4f1e6), { collide: false }); // receipt roll stub
    box(x1 - 0.49, 1.22, (z0 + z1) / 2 - 0.03, x1 - 0.43, 1.31, (z0 + z1) / 2 + 0.03, kickMat, { collide: false }); // display neck
    box(x1 - 0.53, 1.31, z0 + 0.27, x1 - 0.41, 1.5, z1 - 0.27, regMat, { collide: false }); // monitor bezel
    box(x1 - 0.542, 1.335, z0 + 0.30, x1 - 0.53, 1.475, z1 - 0.30,
      mat(COLORS.registerScreen, { emissive: COLORS.registerScreen, emissiveIntensity: 0.65 }), { collide: false });
    if (drawerOpen) { // the cash drawer, left open mid-sale, a few notes still in it
      box(x1 - 0.52, 1.02, z0 - 0.1, x1 - 0.16, 1.1, z0 + 0.18, regMat, { collide: false, name: 'register_drawer' });
      for (let i = 0; i < 3; i++) box(x1 - 0.49 + i * 0.11, 1.1, z0 - 0.06, x1 - 0.4 + i * 0.11, 1.108, z0 + 0.14, mat(0x7fb07a), { collide: false, name: 'register_notes' });
    }
    // Lane light: a thin pole with the lane number on top, readable from both sides.
    const px = x1 - 0.08;
    const pz = (z0 + z1) / 2;
    // The pole enters a solid housing; two detached planes left a visible gap above the old post.
    box(px - 0.03, 1.0, pz - 0.03, px + 0.03, 2.48, pz + 0.03, mat(COLORS.metal), { collide: false, name: 'checkout_lane_post' });
    box(px - 0.16, 2.32, pz - 0.04, px + 0.16, 2.64, pz + 0.04, mat(0x1d4e89), { collide: false, name: 'checkout_lane_housing' });
    for (const facing of [1, -1] as const) {
      sign(String(lane), {
        x: px, y: 2.48, z: pz + facing * 0.045, width: 0.32, height: 0.32, facing,
        background: '#1d4e89', color: '#ffd23f',
      });
    }
  }

  /**
   * A (closed, decorative) door on a wall: a service door, double doors, or an exit, with deep perimeter
   * jambs, recessed door leaves, framed vision glass, stainless crash/push bars, hinges, threshold plate,
   * and an optional sign above.
   *   along/wallAt/facing as for shopFront; `center` = middle of the door along the wall.
   */
  function wallDoor({ along, center, wallAt, facing, width = 1.6, height = 2.2, leaves = 2, color, label, labelColor = '#ffffff', labelBackground = '#2b2b2b' }: { along: Along; center: number; wallAt: number; facing: Facing; width?: number; height?: number; leaves?: number; color: number; label?: string; labelColor?: string; labelBackground?: string }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const half = width / 2;
    const leafW = width / leaves;
    const frameMat = mat(COLORS.shopFrame);
    const leafMat = mat(color);
    const steelMat = mat(COLORS.stainless);
    const glassMat = mat(COLORS.doorWindow);
    const seamMat = mat(0x16161c);

    // Deep perimeter jambs (0.15 m) so door leaves sit recessed inside the frame
    place(center - half - 0.09, 0, center - half, height + 0.09, d(0), d(0.15), frameMat, { collide: false }); // left jamb
    place(center + half, 0, center + half + 0.09, height + 0.09, d(0), d(0.15), frameMat, { collide: false }); // right jamb
    place(center - half, height, center + half, height + 0.09, d(0), d(0.15), frameMat, { collide: false }); // head jamb
    // Stainless threshold plate + dark reveal backing
    place(center - half - 0.04, 0, center + half + 0.04, 0.022, d(0), d(0.165), steelMat, { collide: false });
    place(center - half, 0.022, center + half, height, d(0.005), d(0.02), seamMat, { collide: false });

    for (let i = 0; i < leaves; i++) {
      const a = center - half + i * leafW;
      const l0 = a + 0.015, l1 = a + leafW - 0.015;
      place(l0, 0.022, l1, height - 0.01, d(0.02), d(0.068), leafMat, { collide: false }); // recessed door leaf
      // Framed vision-lite window
      const wc = (l0 + l1) / 2;
      const wy0 = height * 0.61, wy1 = height * 0.81, whalf = Math.min(0.13, (l1 - l0) * 0.24);
      place(wc - whalf, wy0, wc + whalf, wy1, d(0.068), d(0.078), glassMat, { collide: false });
      place(wc - whalf - 0.024, wy1, wc + whalf + 0.024, wy1 + 0.024, d(0.068), d(0.092), frameMat, { collide: false });
      place(wc - whalf - 0.024, wy0 - 0.024, wc + whalf + 0.024, wy0, d(0.068), d(0.092), frameMat, { collide: false });
      place(wc - whalf - 0.024, wy0, wc - whalf, wy1, d(0.068), d(0.092), frameMat, { collide: false });
      place(wc + whalf, wy0, wc + whalf + 0.024, wy1, d(0.068), d(0.092), frameMat, { collide: false });
      // Horizontal stainless crash/push bar + end brackets
      const barPad = (l1 - l0) * 0.14;
      place(l0 + barPad, 0.94, l1 - barPad, 1.00, d(0.112), d(0.138), steelMat, { collide: false });
      place(l0 + barPad, 0.945, l0 + barPad + 0.045, 0.995, d(0.068), d(0.112), frameMat, { collide: false });
      place(l1 - barPad - 0.045, 0.945, l1 - barPad, 0.995, d(0.068), d(0.112), frameMat, { collide: false });
      // Hinges on outer stile of each leaf
      const hingeU = leaves === 2 && i === 1 ? l1 - 0.015 : l0;
      for (const hy of [0.34, 1.12, 1.88]) {
        place(hingeU, hy - 0.045, hingeU + 0.018, hy + 0.045, d(0.068), d(0.09), steelMat, { collide: false });
      }
    }
    if (label) {
      sign(label, {
        ...(along === 'x' ? { x: center, z: d(0.16), facing } : { x: d(0.16), z: center, facing: facing > 0 ? 'x+' : 'x-' }),
        y: height + 0.35, width: Math.max(width, 1.8), height: 0.36,
        background: labelBackground, color: labelColor,
      });
    }
  }

  /** A boarded-up vent low on a wall (where zombies crawl in): recessed dark duct, metal flange frame, bent louvers & crooked planks with nails. */
  function boardedVent({ along, center, wallAt, facing, width = 1.4 }: { along: Along; center: number; wallAt: number; facing: Facing; width?: number }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const half = width / 2;
    const y0 = 0.36, y1 = 1.44;
    const frameMat = mat(COLORS.metal);
    const louverMat = mat(COLORS.lockerVent);
    const plankMat = mat(COLORS.plank);
    const nailMat = mat(COLORS.shopFrame);

    // Recessed dark duct cavity backing (proud of 0.035 m wainscot rail) + 4-sided flanged metal vent frame
    place(center - half + 0.06, y0 + 0.06, center + half - 0.06, y1 - 0.06, d(0.038), d(0.044), mat(0x16161c), { collide: false });
    place(center - half, y1 - 0.06, center + half, y1, d(0), d(0.064), frameMat, { collide: false }); // top flange
    place(center - half, y0, center + half, y0 + 0.06, d(0), d(0.064), frameMat, { collide: false }); // bottom flange
    place(center - half, y0 + 0.06, center - half + 0.06, y1 - 0.06, d(0), d(0.064), frameMat, { collide: false }); // left flange
    place(center + half - 0.06, y0 + 0.06, center + half, y1 - 0.06, d(0), d(0.064), frameMat, { collide: false }); // right flange

    // Bent interior louver slats
    const innerW = width - 0.14;
    [0.52, 0.70, 0.88, 1.06, 1.24].forEach((ly, idx) => {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(along === 'x' ? innerW : 0.016, 0.055, along === 'x' ? 0.016 : innerW),
        louverMat,
      );
      if (along === 'x') {
        slat.position.set(center, ly, d(0.054));
        slat.rotation.x = facing * (idx === 2 ? -0.45 : 0.35);
        if (idx === 2) slat.rotation.z = 0.07; // slightly bent louver from crawling zombies
      } else {
        slat.position.set(d(0.054), ly, center);
        slat.rotation.z = -facing * (idx === 2 ? -0.45 : 0.35);
        if (idx === 2) slat.rotation.x = 0.07;
      }
      group.add(slat);
    });

    // Three slightly crooked wooden planks with metallic nail heads
    const plankW = width + 0.12;
    const tilts = [-0.042, 0.036, -0.028];
    [0.54, 0.90, 1.24].forEach((py, idx) => {
      const tilt = tilts[idx];
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(along === 'x' ? plankW : 0.028, 0.17, along === 'x' ? 0.028 : plankW),
        plankMat,
      );
      if (along === 'x') {
        plank.position.set(center, py, d(0.078));
        plank.rotation.z = tilt;
      } else {
        plank.position.set(d(0.078), py, center);
        plank.rotation.x = tilt;
      }
      group.add(plank);
      // Nail heads near both ends of each plank
      for (const side of [-1, 1]) {
        const nu = center + side * (plankW / 2 - 0.09);
        const ny = py + side * Math.sin(tilt) * (plankW / 2 - 0.09) * (along === 'x' ? 1 : -1);
        place(nu - 0.014, ny - 0.014, nu + 0.014, ny + 0.014, d(0.092), d(0.102), nailMat, { collide: false });
      }
    });
  }

  /** A painted stripe along a wall's inner face (decorative), from..to along the wall, y0..y1 high. */
  function wallStripe({ along, from, to, wallAt, facing, y0, y1, color }: { along: Along; from: number; to: number; wallAt: number; facing: Facing; y0: number; y1: number; color: number }): void {
    wallPlacer(along)(from, y0, to, y1, wallAt, wallAt + facing * 0.02, mat(color), { collide: false });
  }

  // --- Escalator + elevator (the way up to a second floor; sealed for now) -------

  /**
   * An escalator running along X up to the floor above, SEALED for now: a rope barrier, an
   * OUT OF ORDER sign and colliders nobody can climb (the jump peaks at ~1.05m).
   *   bottomX:  x of its bottom end; dir: -1 = rises toward -X, +1 = toward +X
   *   minZ/maxZ: its width (balustrades included)
   *   upperY:   the upper floor's level (top of the ceiling slab it passes through)
   *   ceilingY: underside of that ceiling (where the hole has to start for a rider's head)
   * Shape: a flat landing at each end and a 30deg slope between. Under its low end it's solid to
   * the floor; where its underside is higher than `walkUnder` it's open, so you (and zombies) can
   * walk under the high end, like a real mall escalator.
   * Colliders follow the slope in steps: on the floor where it's low (blocks walking, bullets and
   * zombie routes), overhead where it's high. Returns { hole, topLanding }: the rect the ceiling
   * must leave open above it, and the x range of the flat top landing (over the upper floor).
   */
  function escalator({ bottomX, dir = -1, minZ, maxZ, upperY, ceilingY, landing = 1.4, angleDegrees = 30, walkUnder = 2.0, headroom = 2.1, sealed = true, hangingSign = true, cladding = null, skirtSign = null }: { bottomX: number; dir?: 1 | -1; minZ: number; maxZ: number; upperY: number; ceilingY: number; landing?: number; angleDegrees?: number; walkUnder?: number; headroom?: number; sealed?: boolean; hangingSign?: boolean; cladding?: number | null; skirtSign?: ({ text: string } & Partial<Parameters<PropsMapKit['sign']>[1]>) | null }) {
    const tan = Math.tan((angleDegrees * Math.PI) / 180);
    const plate = 0.12; // bottom landing plate height (the steps start here)
    const truss = 1.0; // depth of the structure under the steps
    const rail = 1.0; // balustrade + handrail height above the steps
    const run = (upperY - plate) / tan; // horizontal length of the slope
    const slopeEnd = landing + run;
    const length = slopeEnd + landing;
    const xAt = (u: number) => bottomX + dir * u; // u = meters along the escalator from its bottom end
    const surface = (u: number) => (u <= landing ? plate : u >= slopeEnd ? upperY : plate + (u - landing) * tan);
    const uOpen = Math.min(slopeEnd, landing + (walkUnder + truss - plate) / tan); // underside reaches walkUnder
    const width = maxZ - minZ;
    const zMid = (minZ + maxZ) / 2;
    const span = (u0: number, u1: number): [number, number] => [Math.min(xAt(u0), xAt(u1)), Math.max(xAt(u0), xAt(u1))];

    // Body: one extruded side profile (bottom landing, solid skirt, open truss, top landing).
    const profile = new THREE.Shape();
    const points = [
      [0, 0], [uOpen, 0], [uOpen, walkUnder], [slopeEnd, upperY - truss], [length, upperY - truss],
      [length, upperY], [slopeEnd, upperY], [landing, plate], [0, plate],
    ];
    points.forEach(([u, y], i) => (i === 0 ? profile.moveTo(xAt(u), y) : profile.lineTo(xAt(u), y)));
    // `cladding`: a painted (matte) colour for the body instead of bare steel, so a big side reads as part of the room.
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: width, bevelEnabled: false }), mat(cladding ?? COLORS.escalatorBody));
    body.position.z = minZ;
    body.name = 'escalator';
    group.add(body);

    // `skirtSign` { text, subtext, width, height, background, color }: one sign on each side of the solid skirt, just short
    // of where you can walk under, sized to stay below the slope. Both sides share one texture (one material to batch).
    if (skirtSign) {
      const sw = skirtSign.width ?? 1;
      const sh = skirtSign.height ?? 0.5;
      const u1 = uOpen - 0.25, u0 = u1 - sw;
      const top = surface(u0) - 0.12, y = top - sh / 2;
      if (u0 > 0 && y - sh / 2 > 0.15) {
        const [sx0, sx1] = span(u0, u1);
        const { text, ...style } = skirtSign;
        const south = sign(text, { ...style, width: sw, height: sh, x: (sx0 + sx1) / 2, y, z: minZ - 0.025, facing: -1 });
        const north = south.clone();
        north.rotation.y = 0;
        north.position.z = maxZ + 0.025;
        group.add(north);
      }
    }

    // A band following the escalator's top surface, from `low` to `high` above it (glass, handrails).
    function band(u0: number, u1: number, low: number, high: number, z0: number, thickness: number, material: THREE.Material) {
      const lower = [[u0, surface(u0)]];
      for (const corner of [landing, slopeEnd]) if (corner > u0 && corner < u1) lower.push([corner, surface(corner)]);
      lower.push([u1, surface(u1)]);
      const shape = new THREE.Shape();
      lower.forEach(([u, y], i) => (i === 0 ? shape.moveTo(xAt(u), y + low) : shape.lineTo(xAt(u), y + low)));
      for (const [u, y] of [...lower].reverse()) shape.lineTo(xAt(u), y + high);
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }), material);
      mesh.position.z = z0;
      group.add(mesh);
    }
    const glass = mat(COLORS.balustradeGlass, { transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false });
    const handrail = mat(COLORS.handrail);
    for (const z of [minZ + 0.2, maxZ - 0.24]) band(0.3, length - 0.3, 0, rail - 0.1, z, 0.04, glass);
    for (const z of [minZ + 0.17, maxZ - 0.27]) band(0.15, length - 0.15, rail - 0.1, rail, z, 0.1, handrail);

    // Steps: a sawtooth of treads up the slope, each with a yellow edge (two InstancedMeshes).
    const stepRun = 0.4;
    const treadWidth = width - 0.9;
    const count = Math.floor(run / stepRun);
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const steps = new THREE.InstancedMesh(unit, mat(COLORS.escalatorStep), count);
    const edges = new THREE.InstancedMesh(unit, mat(COLORS.safetyYellow), count);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const u0 = landing + i * stepRun;
      const top = plate + (i + 1) * stepRun * tan;
      steps.setMatrixAt(i, m4.makeScale(stepRun, 0.25, treadWidth).setPosition(xAt(u0 + stepRun / 2), top - 0.125, zMid));
      edges.setMatrixAt(i, m4.makeScale(0.05, 0.012, treadWidth).setPosition(xAt(u0 + stepRun - 0.025), top + 0.006, zMid));
    }
    group.add(steps, edges);
    // Landing plates (with a yellow comb line where the steps begin)
    let [x0, x1] = span(0, landing);
    box(x0, 0, minZ + 0.45, x1, plate + 0.005, maxZ - 0.45, mat(COLORS.escalatorPlate), { collide: false });
    [x0, x1] = span(landing - 0.066, landing - 0.006); // (just short of the plate's end face: they'd share it and flicker)
    box(x0, plate, minZ + 0.45, x1, plate + 0.01, maxZ - 0.45, mat(COLORS.safetyYellow), { collide: false });
    [x0, x1] = span(slopeEnd, length);
    box(x0, upperY, minZ + 0.45, x1, upperY + 0.03, maxZ - 0.45, mat(COLORS.escalatorPlate), { collide: false });

    // The barrier: two posts and a rope across the bottom, an OUT OF ORDER sandwich board in front,
    // and a hanging sign. `out` = the direction the bottom end faces (where people walk up from).
    const out = -dir;
    const facing = out > 0 ? 'x+' : 'x-';
    const postX = xAt(-0.3);
    const barrierParts: THREE.Mesh[] = []; // everything that goes away when the escalator is repaired
    for (const z of sealed ? [minZ + 0.1, maxZ - 0.1] : []) {
      barrierParts.push(box(postX - 0.035, 0, z - 0.035, postX + 0.035, 1.0, z + 0.035, mat(COLORS.metal), { collide: false }));
      barrierParts.push(box(postX - 0.12, 0, z - 0.12, postX + 0.12, 0.04, z + 0.12, mat(COLORS.metal), { collide: false }));
    }
    const boardX = xAt(-0.6);
    if (sealed) {
      barrierParts.push(box(postX - 0.015, 0.84, minZ + 0.1, postX + 0.015, 0.87, maxZ - 0.1, mat(COLORS.rope), { collide: false }));
      barrierParts.push(box(boardX - 0.03, 0, zMid - 0.5, boardX + 0.03, 1.0, zMid + 0.5, mat(COLORS.safetyYellow), { collide: false }));
      barrierParts.push(sign('OUT OF ORDER', {
        x: boardX + out * 0.035, y: 0.62, z: zMid, width: 0.92, height: 0.5, facing,
        background: '#ffd23f', color: '#1d1626',
      }));
    }
    // The Promenade can be reached via the Atrium before this repair is bought.
    // Seal the upper landing too, with matching visible maintenance barriers.
    const topPostX = xAt(length - .3);
    if (sealed) {
      for (const z of [minZ + .1, maxZ - .1]) {
        barrierParts.push(box(topPostX - .035, upperY, z - .035, topPostX + .035, upperY + 1, z + .035, mat(COLORS.metal), { collide: false }));
        barrierParts.push(box(topPostX - .12, upperY, z - .12, topPostX + .12, upperY + .04, z + .12, mat(COLORS.metal), { collide: false }));
      }
      barrierParts.push(box(topPostX - .015, upperY + .84, minZ + .1, topPostX + .015, upperY + .87, maxZ - .1, mat(COLORS.rope), { collide: false }));
      barrierParts.push(box(topPostX - .03, upperY, zMid - .5, topPostX + .03, upperY + 1, zMid + .5, mat(COLORS.safetyYellow), { collide: false }));
      barrierParts.push(sign('OUT OF ORDER', {
        x: topPostX + dir * .035, y: upperY + .62, z: zMid, width: .92, height: .5,
        facing: dir > 0 ? 'x+' : 'x-', background: '#ffd23f', color: '#1d1626',
      }));
    }
    for (const part of barrierParts) part.userData.dynamic = true; // (hidden when repaired: never merged into a static batch)
    const hangX = xAt(-0.1);
    if (hangingSign) {
      // Double-sided solid framed sign housing suspended from ceiling rods
      const housingMat = mat(0x1d1626);
      const railMat = mat(COLORS.metal);
      box(hangX - 0.035, 3.06, zMid - 1.24, hangX + 0.035, 3.54, zMid + 1.24, housingMat, { collide: false });
      box(hangX - 0.045, 3.54, zMid - 1.26, hangX + 0.045, 3.58, zMid + 1.26, railMat, { collide: false }); // top frame
      box(hangX - 0.045, 3.02, zMid - 1.26, hangX + 0.045, 3.06, zMid + 1.26, railMat, { collide: false }); // bottom frame
      box(hangX - 0.045, 3.06, zMid - 1.26, hangX + 0.045, 3.54, zMid - 1.24, railMat, { collide: false }); // left end-cap
      box(hangX - 0.045, 3.06, zMid + 1.24, hangX + 0.045, 3.54, zMid + 1.26, railMat, { collide: false }); // right end-cap
      const frontSign = sign('ESCALATOR · LEVEL 2', {
        x: hangX + out * 0.042, y: 3.3, z: zMid, width: 2.4, height: 0.45, facing,
        background: '#1d1626', color: '#ffd23f',
      });
      const backSign = frontSign.clone();
      backSign.position.x = hangX - out * 0.042;
      backSign.rotation.y = frontSign.rotation.y + Math.PI;
      group.add(backSign);
      for (const z of [zMid - 1.0, zMid + 1.0]) {
        box(hangX - 0.014, 3.58, z - 0.014, hangX + 0.014, ceilingY - 0.025, z + 0.014, railMat, { collide: false });
        box(hangX - 0.045, ceilingY - 0.025, z - 0.045, hangX + 0.045, ceilingY, z + 0.045, railMat, { collide: false }); // ceiling flange
      }
    }

    // Colliders. The slope is WALKABLE (once the barrier is gone): a ramp surface the feet follow (world/collision.ts) with
    // boxes round it: two side walls (1.5 m above the surface: no climbing out), and blocks under the lane so nobody walks
    // under the low part (the high part is overhead: walk under it). Blocks under the lane stay below the surface, so they
    // never get in the way of a rider.
    const sideWidth = 0.3;
    const laneMin = minZ + sideWidth;
    const laneMax = maxZ - sideWidth;
    const wallAbove = 1.5;
    const underLane = 0.4; // blocks under the lane stay this far below the ramp surface at their start
    // The barrier across the foot (too tall to jump). Returned: whoever repairs the escalator removes it.
    [x0, x1] = span(-0.7, 0);
    const barrier = sealed ? addCollider(x0, 0, minZ, x1, 1.25, maxZ) : null; // (an unsealed escalator works from the start)
    [x0, x1] = span(length - .45, length);
    const upperBarrier = sealed ? addCollider(x0, upperY, minZ, x1, upperY + 1.5, maxZ) : null;
    // The foot barrier's topper (unseen, shot-through): a planter beside the escalator is a step up onto a 1.25 m barrier. It goes with the barrier.
    const barrierCap = barrier ? addCollider(barrier.min.x, 1.25, minZ, barrier.max.x, 1.25 + perchCap, maxZ) : null;
    if (barrierCap) barrierCap.ignoreShots = true;
    const barriers = [barrier, barrierCap, upperBarrier].filter((b): b is VaultCollider => b !== null);
    // Where the ceiling must be open: from where a rider's head would hit it to the top of the slope.
    const uHole = Math.max(landing, landing + (ceilingY - headroom - plate) / tan);
    // Side walls: the bottom landing, the slope in segments, the top landing.
    // Below `uHole` the solid ceiling slab sits overhead (`ceilingY .. upperY`), so clamp both the side wall and its
    // invisible `perchCap` topper to `ceilingY` there — otherwise they poke through the upper floor as an invisible barrier.
    const sides = (ua: number, ub: number, bottom: number, top: number) => {
      if (ua < uHole && ub > uHole) {
        sides(ua, uHole, bottom, top);
        sides(uHole, ub, bottom, top);
        return;
      }
      const underCeiling = ub <= uHole;
      const wallTop = underCeiling ? Math.min(top, ceilingY) : top;
      const capTop = underCeiling ? Math.min(top + perchCap, ceilingY) : top + perchCap;
      [x0, x1] = span(ua, ub);
      if (wallTop - bottom > 0.01) {
        addCollider(x0, bottom, minZ, x1, wallTop, minZ + sideWidth);
        addCollider(x0, bottom, maxZ - sideWidth, x1, wallTop, maxZ);
      }
      // Their toppers (unseen, shot-through): from outside the walls step up like stairs (1.62 m, then 0.58 m each), a way up a
      // sealed escalator and a perch no zombie reaches.
      if (capTop - wallTop > 0.01) {
        addCollider(x0, wallTop, minZ, x1, capTop, minZ + sideWidth).ignoreShots = true;
        addCollider(x0, wallTop, maxZ - sideWidth, x1, capTop, maxZ).ignoreShots = true;
      }
    };
    sides(0, landing, 0, plate + wallAbove);
    const segments = (u0: number, u1: number, n: number, raised: boolean) => {
      for (let i = 0; i < n; i++) {
        const ua = u0 + ((u1 - u0) * i) / n;
        const ub = u0 + ((u1 - u0) * (i + 1)) / n;
        sides(ua, ub, raised ? surface(ua) - truss : 0, surface(ub) + wallAbove);
        [x0, x1] = span(ua, ub);
        const top = surface(ua) - underLane; // (a rider's body reaches this far ahead: the block must stay under their feet)
        if (top > 0.02) addCollider(x0, raised ? surface(ua) - truss : 0, laneMin, x1, top, laneMax);
      }
    };
    segments(landing, uOpen, 5, false); // low part: solid to the floor under the lane
    segments(uOpen, slopeEnd, 5, true); // high part: overhead, walk under it
    sides(slopeEnd, length, upperY - truss, upperY + wallAbove);
    [x0, x1] = span(slopeEnd, length);
    addCollider(x0, upperY - truss, laneMin, x1, upperY - underLane, laneMax);

    // The walkable surface: the bottom plate, the slope, the top plate.
    [x0, x1] = span(0, length);
    const ramp = kit.ramp({
      id: 'escalator', axis: 'x', origin: bottomX, dir,
      minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: laneMin, maxZ: laneMax,
      points: [[0, plate], [landing, plate], [slopeEnd, upperY], [length, upperY]],
    });

    // For zombie navigation (zombies/navigation.ts): the ground floor and this one, joined by this ramp.
    const link = {
      id: 'escalator',
      lower: { x: xAt(0), z: zMid, floor: 0 }, upper: { x: xAt(length), z: zMid, floor: 1 },
      halfWidth: (laneMax - laneMin) / 2,
      profile: [[0, plate], [landing, plate], [slopeEnd, upperY], [length, upperY]] as [number, number][], // the surface height along it
    };

    // (It runs 0.4 m past the top of the slope: a rider's body reaches ahead of their feet, and must not meet the slab's edge
    // while still a little below the upper floor.)
    [x0, x1] = span(uHole, Math.min(length, slopeEnd + 0.4));
    const hole = { minX: x0, maxX: x1, minZ: minZ - 0.3, maxZ: maxZ + 0.3 };
    [x0, x1] = span(slopeEnd, length);
    return { hole, topLanding: { minX: x0, maxX: x1 }, barrier, barriers, barrierParts, ramp, link, upperY, foot: { x: xAt(-0.8), z: zMid } };
  }

  /**
   * A glass balustrade standing on a floor at `floorY`, filling x0..x1 / z0..z1 (thin along one axis): solid to walking
   * (1.5m: taller than a jump peaks), see-through, and bullets pass (ignoreShots). Used round escalator wells and balconies.
   * `ledge`: a jump at it climbs over and drops to the floor below (player/vault.ts), if there is open floor to land on.
   */
  function railing(x0: number, z0: number, x1: number, z1: number, floorY: number): void {
    const collider = addCollider(x0, floorY, z0, x1, floorY + 1.5, z1);
    collider.ignoreShots = true;
    collider.ledge = true;
    const thinX = x1 - x0 < z1 - z0; // the glass is inset on the thin side
    const railMat = mat(COLORS.balustradeRail);
    const glass = mat(COLORS.balustradeGlass, { transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false });
    // Continuous floor base-shoe channel + glass panel (inset past end posts) + top handrail
    box(x0 - 0.01, floorY, z0 - 0.01, x1 + 0.01, floorY + 0.08, z1 + 0.01, railMat, { collide: false });
    box(x0 + (thinX ? 0.04 : 0.026), floorY + 0.08, z0 + (thinX ? 0.026 : 0.04), x1 - (thinX ? 0.04 : 0.026), floorY + 1.0, z1 - (thinX ? 0.026 : 0.04), glass, { collide: false });
    box(x0 - 0.02, floorY + 1.0, z0 - 0.02, x1 + 0.02, floorY + 1.08, z1 + 0.02, railMat, { collide: false, name: 'handrail' });
    // Vertical stanchion posts every ~1.8 m + corner/end posts
    const run = thinX ? z1 - z0 : x1 - x0;
    const segs = Math.max(1, Math.round(run / 1.8));
    const pw = 0.026;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      if (thinX) {
        const pz = z0 + pw + t * Math.max(0, run - pw * 2);
        box(x0 - 0.01, floorY + 0.08, pz - pw, x1 + 0.01, floorY + 1.0, pz + pw, railMat, { collide: false });
      } else {
        const px = x0 + pw + t * Math.max(0, run - pw * 2);
        box(px - pw, floorY + 0.08, z0 - 0.01, px + pw, floorY + 1.0, z1 + 0.01, railMat, { collide: false });
      }
    }
  }

  /**
   * Elevator doors on a wall (decorative and sealed for now: taped off, OUT OF ORDER). A 0.23 m stepped
   * steel portal surround, recessed stainless door leaves, center astragal, floor sill track, 3D up/down
   * call buttons, extruded hall-lantern housing, and angled caution-tape strips.
   *   along/wallAt/facing as for shopFront; `center` = middle of the doors along the wall.
   */
  function elevatorDoors({ along, center, wallAt, facing, width = 2.2, height = 2.5, floor = '1' }: { along: Along; center: number; wallAt: number; facing: Facing; width?: number; height?: number; floor?: string }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const half = width / 2;
    const signAt = (u: number, y: number, offset: number) => (along === 'x'
      ? { x: u, y, z: d(offset), facing }
      : { x: d(offset), y, z: u, facing: facing > 0 ? 'x+' as const : 'x-' as const });
    const frameMat = mat(COLORS.elevatorFrame);
    const steelMat = mat(COLORS.elevatorSteel);
    const darkMat = mat(0x1b1b20);
    const tapeMat = mat(COLORS.safetyYellow);

    // 0.23 m stepped steel portal surround (outer pier surround + inner stepped reveal jambs)
    place(center - half - 0.20, 0, center - half - 0.06, height + 0.20, d(0), d(0.14), frameMat, { collide: false }); // outer left pier
    place(center + half + 0.06, 0, center + half + 0.20, height + 0.20, d(0), d(0.14), frameMat, { collide: false }); // outer right pier
    place(center - half - 0.06, height + 0.06, center + half + 0.06, height + 0.20, d(0), d(0.14), frameMat, { collide: false }); // outer header
    place(center - half - 0.06, 0.025, center - half, height + 0.06, d(0), d(0.23), steelMat, { collide: false }); // inner left reveal
    place(center + half, 0.025, center + half + 0.06, height + 0.06, d(0), d(0.23), steelMat, { collide: false }); // inner right reveal
    place(center - half, height, center + half, height + 0.06, d(0), d(0.23), steelMat, { collide: false }); // inner top soffit

    // Floor sill track with recessed guide groove
    place(center - half - 0.06, 0, center + half + 0.06, 0.025, d(0), d(0.235), steelMat, { collide: false });
    place(center - half, 0.025, center + half, 0.032, d(0.078), d(0.098), darkMat, { collide: false });

    // Recessed stainless door leaves + center rubber astragal
    place(center - half, 0.025, center - 0.018, height, d(0.02), d(0.068), steelMat, { collide: false });
    place(center + 0.018, 0.025, center + half, height, d(0.02), d(0.068), steelMat, { collide: false });
    place(center - 0.018, 0.025, center + 0.018, height, d(0.035), d(0.078), darkMat, { collide: false }); // center astragal

    // Angled caution-tape strips stretched across the portal opening + OUT OF ORDER sign
    const tapeLen = width + 0.16;
    for (const [ty, tilt] of [[1.12, 0.11], [1.88, -0.10]]) {
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(along === 'x' ? tapeLen : 0.016, 0.08, along === 'x' ? 0.016 : tapeLen),
        tapeMat,
      );
      if (along === 'x') {
        tape.position.set(center, ty, d(0.205));
        tape.rotation.z = tilt;
      } else {
        tape.position.set(d(0.205), ty, center);
        tape.rotation.x = tilt;
      }
      group.add(tape);
    }
    sign('OUT OF ORDER', { ...signAt(center, 1.5, 0.245), width: 1.3, height: 0.42, background: '#f1faee', color: '#1d1626' });

    // Extruded hall-lantern & floor-indicator housing above the doors
    place(center - 0.48, height + 0.24, center + 0.48, height + 0.68, d(0), d(0.14), mat(COLORS.indicator), { collide: false });
    place(center - 0.50, height + 0.66, center + 0.50, height + 0.70, d(0), d(0.165), steelMat, { collide: false }); // top flange
    place(center - 0.50, height + 0.22, center + 0.50, height + 0.25, d(0), d(0.165), steelMat, { collide: false }); // bottom flange
    place(center - 0.36, height + 0.40, center - 0.24, height + 0.52, d(0.14), d(0.158), mat(0x47d17a, { emissive: 0x47d17a, emissiveIntensity: 0.4 }), { collide: false }); // UP lantern
    place(center + 0.24, height + 0.40, center + 0.36, height + 0.52, d(0.14), d(0.158), mat(0xff8c2b, { emissive: 0xff8c2b, emissiveIntensity: 0.4 }), { collide: false }); // DOWN lantern
    sign(floor, { ...signAt(center, height + 0.46, 0.155), width: 0.3, height: 0.3, background: '#111114', color: '#ffb000' });

    // 3D up/down call button plate beside the doors
    const btnC = center + half + 0.43;
    place(btnC - 0.12, 1.0, btnC + 0.12, 1.48, d(0), d(0.045), steelMat, { collide: false });
    for (const [by, col] of [[1.31, 0x47d17a], [1.13, COLORS.rope]]) {
      place(btnC - 0.055, by - 0.055, btnC + 0.055, by + 0.055, d(0.045), d(0.062), frameMat, { collide: false });
      place(btnC - 0.036, by - 0.036, btnC + 0.036, by + 0.036, d(0.062), d(0.078), mat(col, { emissive: col, emissiveIntensity: 0.55 }), { collide: false });
    }
    place(center - 0.84, height + 0.78, center + 0.84, height + 1.14, d(0), d(0.045), frameMat, { collide: false });
    sign('ELEVATOR', { ...signAt(center, height + 0.96, 0.056), width: 1.6, height: 0.32, background: '#1d1626', color: '#ffffff' });
  }

  // --- Food Court: stalls, tables, bins ------------------------------------------

  /**
   * A food stall against a wall: colored facade with the stall's name and a menu board, a striped
   * awning, side partitions, a front counter (sneeze guard, register, food) and cooking gear
   * behind it. The whole stall, wall to counter front, is ONE solid block 1.2m tall: taller than a
   * jump plus the step-up tolerance, so nobody can stand on the counter or hide behind it (no
   * pockets zombies can't reach).
   *   along/from/to/wallAt/facing as for shopFront; depth = how far the counter sticks out.
   *   colors: { main, accent, awning: [a, b], signBackground, signText }; name; menu (text)
   *   gear: what's behind the counter, left to right: 'grill' | 'fryer' | 'wok' | 'soda' | 'shake'
   *   theme: a key of mall/stallThemes.js, extra decoration that makes the stall look like what it is named
   */
  function foodStall({ along = 'x', from, to, wallAt, facing, depth = 1.3, name, menu, colors, gear = [], theme }: { along?: Along; from: number; to: number; wallAt: number; facing: Facing; depth?: number; name: string; menu: string; colors: { main: number; accent: number; awning: [number, number]; signBackground: string; signText: string; [key: string]: unknown }; gear?: string[]; theme?: string }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const flat = { collide: false };
    const counterHeight = 1.2;
    const [c0, c1] = [d(0), d(depth)].sort((a, b) => a - b);
    if (along === 'x') addCollider(from, 0, c0, to, counterHeight, c1);
    else addCollider(c0, 0, from, c1, counterHeight, to);

    const mid = (from + to) / 2;
    const width = to - from;
    const facingY = along === 'x' ? (facing > 0 ? 0 : Math.PI) : (facing > 0 ? Math.PI / 2 : -Math.PI / 2);
    const addMesh = (geo: THREE.BufferGeometry, material: THREE.Material, u: number, y: number, depthOff: number, rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) => {
      const m = new THREE.Mesh(geo, material);
      if (along === 'x') m.position.set(u, y, d(depthOff));
      else m.position.set(d(depthOff), y, u);
      m.rotation.set(rot[0], rot[1], rot[2]);
      m.scale.set(scale[0], scale[1], scale[2]);
      group.add(m);
      return m;
    };
    const steelMat = mat(COLORS.stainless);
    const metalMat = mat(COLORS.metal);
    const darkMetalMat = mat(COLORS.grill);
    const darkMat = mat(COLORS.shopFrame);
    const sneezeGlass = mat(COLORS.balustradeGlass, { transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false });

    place(from, 0, to, 4.7, d(0), d(0.1), mat(colors.main), { ...flat, name: `stall_${name}` }); // facade
    for (const [u0, u1] of [[from, from + 0.12], [to - 0.12, to]]) {
      place(u0, 0, u1, 2.9, d(0.1), d(depth), mat(colors.accent), flat); // side partitions
    }
    // Counter carcass with recessed toe-kick & stainless bullnose top
    place(from + 0.12, 0, to - 0.12, 0.10, d(depth - 0.6), d(depth - 0.05), darkMat, flat); // recessed toe-kick
    place(from + 0.12, 0.10, to - 0.12, counterHeight - 0.06, d(depth - 0.6), d(depth), mat(colors.accent), flat); // counter body
    place(from + 0.08, counterHeight - 0.06, to - 0.08, counterHeight, d(depth - 0.65), d(depth + 0.05), steelMat, flat); // stainless counter top
    // Sneeze guard with slim chrome stanchion posts
    place(from + 0.3, counterHeight, to - 0.3, counterHeight + 0.35, d(depth - 0.32), d(depth - 0.29), sneezeGlass, flat);
    for (const pu of [from + 0.32, mid, to - 0.32]) {
      addMesh(new THREE.CylinderGeometry(0.014, 0.016, 0.36, 8), steelMat, pu, counterHeight + 0.18, depth - 0.305);
    }
    // Sculpted register (base + tilted keypad + display turret), stainless napkin dispenser, tapered stacked cups
    const regU = to - 0.55;
    place(regU - 0.20, counterHeight, regU + 0.20, counterHeight + 0.14, d(depth - 0.56), d(depth - 0.34), mat(COLORS.register), flat);
    addMesh(new THREE.BoxGeometry(0.32, 0.06, 0.16), mat(COLORS.register), regU, counterHeight + 0.17, depth - 0.41, [facing * 0.28, 0, 0]);
    place(regU + 0.04, counterHeight + 0.14, regU + 0.18, counterHeight + 0.27, d(depth - 0.54), d(depth - 0.44), mat(COLORS.register), flat);
    place(regU + 0.06, counterHeight + 0.17, regU + 0.16, counterHeight + 0.24, d(depth - 0.44), d(depth - 0.43), mat(0x63e6be), flat);
    place(to - 1.02, counterHeight, to - 0.84, counterHeight + 0.22, d(depth - 0.48), d(depth - 0.32), steelMat, flat); // napkin dispenser
    place(to - 0.99, counterHeight + 0.03, to - 0.87, counterHeight + 0.19, d(depth - 0.32), d(depth - 0.31), mat(0xf7f1e0), flat);
    for (let k = 0; k < 4; k++) {
      addMesh(new THREE.CylinderGeometry(0.048, 0.036, 0.09, 8), mat(k % 2 ? 0xf6f1e6 : colors.main), from + 0.27, counterHeight + 0.045 + k * 0.065, depth - 0.43);
    }

    // Sloped stainless kitchen exhaust hood with recessed dark cavity & angled grease-baffle slats
    const hoodU0 = from + 0.20, hoodU1 = to - 0.20;
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(0.10, 2.12);
    hoodShape.lineTo(0.76, 2.12);
    hoodShape.lineTo(0.76, 2.25);
    hoodShape.lineTo(0.10, 2.54);
    hoodShape.closePath();
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: hoodU1 - hoodU0, bevelEnabled: false });
    const hoodMesh = new THREE.Mesh(hoodGeo, steelMat);
    if (along === 'x') {
      hoodMesh.rotation.y = facing > 0 ? -Math.PI / 2 : Math.PI / 2;
      hoodMesh.position.set(facing > 0 ? hoodU1 : hoodU0, 0, wallAt);
    } else {
      hoodMesh.rotation.y = facing > 0 ? 0 : Math.PI;
      hoodMesh.position.set(wallAt, 0, facing > 0 ? hoodU0 : hoodU1);
    }
    group.add(hoodMesh);
    // Recessed dark underside pocket + angled stainless baffle filter slats
    place(hoodU0 + 0.06, 2.10, hoodU1 - 0.06, 2.12, d(0.14), d(0.68), darkMat, flat);
    const baffleCount = Math.max(4, Math.floor((hoodU1 - hoodU0) / 0.65));
    const baffleStep = (hoodU1 - hoodU0 - 0.24) / baffleCount;
    for (let i = 0; i < baffleCount; i++) {
      const bu = hoodU0 + 0.12 + (i + 0.5) * baffleStep;
      const bGeo = along === 'x' ? new THREE.BoxGeometry(baffleStep - 0.06, 0.025, 0.34) : new THREE.BoxGeometry(0.34, 0.025, baffleStep - 0.06);
      addMesh(bGeo, metalMat, bu, 2.15, 0.36, along === 'x' ? [facing * 0.45, 0, 0] : [0, 0, -facing * 0.45]);
    }

    // Counter food trays with actual 3D miniature burgers, fry cartons, noodle bowls, and corn dogs
    const bunMat = mat(0xd89b44), pattyMat = mat(0x5b3421), cheeseMat = mat(0xffd23f);
    const lettuceMat = mat(0x58c46b), fryRedMat = mat(0xd62839), noodleMat = mat(0xf4e3b2), bowlMat = mat(0xf1faee);
    const stickMat = mat(0x9a6b3a), trayMat = mat(colors.accent);
    for (let u = from + 0.52, idx = 0; u < to - 1.05; u += 0.62, idx++) {
      // Keep Burger Barn's Paper Hat podium & Corn Dog Corral's center fryer valve completely clear
      if ((theme === 'barn' || theme === 'cornDog') && u + 0.36 > mid - 0.48 && u < mid + 0.48) continue;
      const tu = u + 0.18;
      const td = depth - 0.14;
      place(u, counterHeight, u + 0.36, counterHeight + 0.02, d(depth - 0.25), d(depth - 0.03), trayMat, flat);
      if (theme === 'wok') {
        // Ceramic noodle bowl + noodle mound + green garnish + crossed chopsticks
        addMesh(new THREE.CylinderGeometry(0.085, 0.055, 0.065, 10), bowlMat, tu - 0.05, counterHeight + 0.052, td);
        addMesh(new THREE.SphereGeometry(0.072, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), noodleMat, tu - 0.05, counterHeight + 0.075, td, [0, 0, 0], [1, 0.55, 1]);
        addMesh(new THREE.BoxGeometry(0.035, 0.015, 0.035), lettuceMat, tu - 0.05, counterHeight + 0.115, td);
        addMesh(new THREE.CylinderGeometry(0.004, 0.004, 0.20, 5), stickMat, tu - 0.04, counterHeight + 0.095, td, [0, 0.25, Math.PI / 2]);
        addMesh(new THREE.CylinderGeometry(0.004, 0.004, 0.20, 5), stickMat, tu - 0.04, counterHeight + 0.098, td + 0.015, [0, -0.15, Math.PI / 2]);
        // Takeout box beside bowl
        place(tu + 0.06, counterHeight + 0.02, tu + 0.15, counterHeight + 0.11, d(td - 0.04), d(td + 0.05), bowlMat, flat);
      } else if (theme === 'cornDog') {
        // Two miniature golden corn dogs on sticks with mustard zigzags + drink cup
        for (const [du, dd] of [[-0.07, -0.02], [-0.01, 0.04]]) {
          addMesh(new THREE.CylinderGeometry(0.022, 0.025, 0.14, 8), bunMat, tu + du, counterHeight + 0.048, td + dd, [0, 0.2, Math.PI / 2]);
          addMesh(new THREE.CylinderGeometry(0.005, 0.005, 0.08, 6), stickMat, tu + du + 0.09, counterHeight + 0.048, td + dd - 0.018, [0, 0.2, Math.PI / 2]);
          addMesh(new THREE.BoxGeometry(0.11, 0.008, 0.012), cheeseMat, tu + du, counterHeight + 0.072, td + dd, [0, 0.2, 0]);
        }
        addMesh(new THREE.CylinderGeometry(0.034, 0.026, 0.11, 8), cheeseMat, tu + 0.11, counterHeight + 0.075, td - 0.02);
      } else {
        // Mini burger (bun + patty + cheese + lettuce + domed top bun) + red fry carton with golden fries
        addMesh(new THREE.CylinderGeometry(0.062, 0.06, 0.022, 10), bunMat, tu - 0.07, counterHeight + 0.031, td);
        addMesh(new THREE.CylinderGeometry(0.066, 0.066, 0.022, 10), pattyMat, tu - 0.07, counterHeight + 0.053, td);
        addMesh(new THREE.BoxGeometry(0.11, 0.01, 0.11), cheeseMat, tu - 0.07, counterHeight + 0.068, td, [0, 0.4, 0]);
        addMesh(new THREE.CylinderGeometry(0.068, 0.064, 0.012, 8), lettuceMat, tu - 0.07, counterHeight + 0.078, td);
        addMesh(new THREE.SphereGeometry(0.062, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), bunMat, tu - 0.07, counterHeight + 0.082, td, [0, 0, 0], [1, 0.65, 1]);
        // Fry carton + golden fries
        place(tu + 0.04, counterHeight + 0.02, tu + 0.13, counterHeight + 0.115, d(td - 0.035), d(td + 0.035), fryRedMat, flat);
        for (let f = -1; f <= 1; f++) {
          addMesh(new THREE.BoxGeometry(0.013, 0.055, 0.013), cheeseMat, tu + 0.085 + f * 0.022, counterHeight + 0.13, td, [0.12, 0, f * 0.18]);
        }
      }
    }

    // Cooking gear against the back wall, spread across the stall
    const slot = (width - 0.4) / Math.max(1, gear.length);
    gear.forEach((kind, i) => {
      const u0 = from + 0.2 + i * slot + 0.1;
      const u1 = u0 + slot - 0.2;
      const uc = (u0 + u1) / 2;
      const uw = u1 - u0;
      const back: [number, number] = [d(0.1), d(0.65)];
      if (kind === 'shake') {
        // Milkshake machine: stainless body, glowing pink flavour panel, cylindrical spindles, cups & drip tray
        place(u0, 0, u1, 1.45, ...back, steelMat, flat);
        place(u0 + 0.06, 0.90, u1 - 0.06, 0.96, d(0.65), d(0.75), metalMat, flat); // drip shelf
        place(u0 + 0.08, 1.02, u1 - 0.08, 1.38, d(0.65), d(0.67), mat(0xff7eb6, { emissive: 0xff7eb6, emissiveIntensity: 0.45 }), flat);
        for (let k = 0; k < 3; k++) {
          const su = u0 + uw * (0.2 + 0.3 * k);
          addMesh(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 8), steelMat, su, 1.58, 0.36);
          addMesh(new THREE.CylinderGeometry(0.052, 0.040, 0.12, 8), mat(0xfff3e0), su, 1.66, 0.36);
          addMesh(new THREE.CylinderGeometry(0.042, 0.032, 0.13, 8), steelMat, su, 1.03, 0.70);
        }
      } else if (kind === 'soda') {
        // 3D Soda fountain (matching cinemaLobbyDetails.js): base, drip grate, nozzles, levers, ice chute & flavor heads
        place(u0, 0, u1, 0.92, ...back, darkMetalMat, flat); // lower cabinet
        place(u0 + 0.02, 0.92, u1 - 0.02, 1.00, d(0.12), d(0.74), steelMat, flat); // stainless drip tray base
        place(u0 + 0.06, 1.00, u1 - 0.06, 1.015, d(0.56), d(0.72), darkMat, flat); // dark drip well
        for (let g = 0; g < 5; g++) {
          const gu = u0 + 0.10 + (g / 4) * (uw - 0.20);
          place(gu - 0.012, 1.015, gu + 0.012, 1.024, d(0.57), d(0.71), steelMat, flat); // drip grate bars
        }
        place(u0 + 0.03, 1.00, u1 - 0.03, 1.68, d(0.12), d(0.54), steelMat, flat); // upper tower body
        place(u0 + 0.06, 1.44, u1 - 0.06, 1.65, d(0.54), d(0.58), mat(colors.main, { emissive: colors.main, emissiveIntensity: 0.35 }), flat); // header banner
        // Ice chute in center + 4 soda dispensing valves with nozzles & push levers
        place(uc - 0.07, 1.24, uc + 0.07, 1.42, d(0.54), d(0.64), metalMat, flat); // ice chute hood
        place(uc - 0.045, 1.10, uc + 0.045, 1.25, d(0.56), d(0.61), darkMat, flat); // ice push lever
        const flavors = [0xd62839, 0xffc83d, 0x3a86ff, 0x58c46b];
        for (let k = 0; k < 4; k++) {
          const nu = u0 + 0.14 + (k / 3) * (uw - 0.28);
          if (Math.abs(nu - uc) < 0.10) continue;
          place(nu - 0.045, 1.32, nu + 0.045, 1.42, d(0.54), d(0.59), mat(flavors[k]), flat); // flavor badge
          addMesh(new THREE.CylinderGeometry(0.022, 0.016, 0.08, 8), darkMetalMat, nu, 1.27, 0.59); // dispensing nozzle
          place(nu - 0.014, 1.12, nu + 0.014, 1.24, d(0.56), d(0.585), darkMat, flat); // push lever
        }
      } else if (kind === 'fryer') {
        // Commercial fryer with stainless cabinet, glowing oil wells & 3D wire fryer baskets + angled handles
        place(u0, 0, u1, 0.90, ...back, steelMat, flat);
        place(u0, 0.90, u1, 1.14, d(0.10), d(0.16), steelMat, flat); // rear basket hanger rail
        const top = COLORS.fryerOil;
        place(u0 + 0.07, 0.90, u1 - 0.07, 0.92, d(0.18), d(0.57), mat(top, { emissive: top, emissiveIntensity: 0.15 }), flat);
        // Two side-by-side wire fryer baskets resting in the wells with forward handles
        for (const side of [-0.24, 0.24]) {
          const bu = uc + side * uw;
          const bw = Math.min(0.28, uw * 0.36);
          place(bu - bw / 2, 0.92, bu + bw / 2, 1.01, d(0.24), d(0.26), metalMat, flat); // basket back rim
          place(bu - bw / 2, 0.92, bu + bw / 2, 1.01, d(0.50), d(0.52), metalMat, flat); // basket front rim
          place(bu - bw / 2, 0.92, bu - bw / 2 + 0.02, 1.01, d(0.26), d(0.50), metalMat, flat); // left rim
          place(bu + bw / 2 - 0.02, 0.92, bu + bw / 2, 1.01, d(0.26), d(0.50), metalMat, flat); // right rim
          addMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 6), mat(colors.main), bu, 1.05, 0.62, [facing * 1.15, 0, 0]); // coated handle
        }
        for (const kn of [-0.22, 0.22]) {
          addMesh(new THREE.CylinderGeometry(0.028, 0.028, 0.025, 8), darkMetalMat, uc + kn * uw, 0.72, 0.665, [Math.PI / 2, 0, 0]);
        }
      } else if (kind === 'wok') {
        // Wok range + burner ring + hemispherical 3D wok bowl with angled handle
        place(u0, 0, u1, 0.90, ...back, darkMetalMat, flat);
        place(u0 + 0.08, 0.90, u1 - 0.08, 0.92, d(0.18), d(0.57), mat(COLORS.hotPlate, { emissive: COLORS.hotPlate, emissiveIntensity: 0.6 }), flat);
        const wokR = Math.min(0.26, uw * 0.36);
        addMesh(new THREE.CylinderGeometry(wokR * 0.75, wokR * 0.85, 0.07, 10), metalMat, uc, 0.955, 0.38); // wok burner ring
        addMesh(new THREE.SphereGeometry(wokR, 12, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), darkMetalMat, uc, 1.12, 0.38, [0, 0, 0], [1, 0.62, 1]);
        addMesh(new THREE.CylinderGeometry(wokR, wokR * 0.94, 0.024, 12), metalMat, uc, 1.12, 0.38); // wok rolled lip
        addMesh(new THREE.CylinderGeometry(0.016, 0.020, 0.26, 6), mat(0x6e4a26), uc + wokR * 0.85, 1.18, 0.50, [0.35, -0.45, -1.1]); // wooden wok handle
      } else {
        // Flat-top burger grill: dark body, stainless side splash guards, glowing sear plate & front control dials
        place(u0, 0, u1, 0.90, ...back, darkMetalMat, flat);
        place(u0 + 0.04, 0.90, u0 + 0.08, 1.04, d(0.14), d(0.58), steelMat, flat); // left splash guard
        place(u1 - 0.08, 0.90, u1 - 0.04, 1.04, d(0.14), d(0.58), steelMat, flat); // right splash guard
        place(u0 + 0.08, 0.90, u1 - 0.08, 1.06, d(0.12), d(0.16), steelMat, flat); // back splash guard
        place(u0 + 0.08, 0.90, u1 - 0.08, 0.925, d(0.18), d(0.57), mat(COLORS.hotPlate, { emissive: COLORS.hotPlate, emissiveIntensity: 0.6 }), flat);
        for (let k = 0; k < 4; k++) {
          const ku = u0 + 0.16 + (k / 3) * (uw - 0.32);
          addMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.026, 8), steelMat, ku, 0.78, 0.665, [Math.PI / 2, 0, 0]);
        }
      }
    });

    // Sloped striped awning over the counter + scalloped/trimmed front valance + diagonal wall braces
    const awningRun = depth + 0.28; // from d(0.10) to d(depth + 0.38)
    const awningDrop = 0.28; // y = 3.04 at wall -> y = 2.76 at front edge
    const awningLen = Math.hypot(awningRun, awningDrop);
    const awningSlope = Math.atan2(awningDrop, awningRun);
    const awningMidY = 3.04 - awningDrop / 2;
    const awningMidD = 0.10 + awningRun / 2;
    const stripeCount = Math.max(4, Math.round(width / 0.5));
    const stripeW = width / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const u0 = from + i * stripeW;
      const uMid = u0 + stripeW / 2;
      const sMat = mat(colors.awning[i % 2]);
      const slabGeo = along === 'x' ? new THREE.BoxGeometry(stripeW, 0.06, awningLen) : new THREE.BoxGeometry(awningLen, 0.06, stripeW);
      addMesh(slabGeo, sMat, uMid, awningMidY, awningMidD, along === 'x' ? [facing * awningSlope, 0, 0] : [0, 0, -facing * awningSlope]);
      // Front valance drop tab + rounded scallop half-disc
      place(u0, 2.66, u0 + stripeW, 2.77, d(depth + 0.34), d(depth + 0.40), sMat, flat);
      addMesh(
        new THREE.CylinderGeometry(stripeW * 0.46, stripeW * 0.46, 0.052, 8, 1, false, 0, Math.PI),
        sMat, uMid, 2.66, depth + 0.37,
        along === 'x' ? [Math.PI / 2, 0, Math.PI] : [Math.PI / 2, Math.PI / 2, Math.PI],
      );
    }
    // Crisp valance top trim bar + awning side gussets + diagonal tubular wall braces
    place(from - 0.02, 2.75, to + 0.02, 2.80, d(depth + 0.35), d(depth + 0.42), mat(colors.accent), flat);
    const braceLen = Math.hypot(depth + 0.12, 0.50);
    const braceAngle = Math.atan2(depth + 0.12, 0.50);
    for (const bu of [from + 0.18, to - 0.18]) {
      addMesh(
        new THREE.CylinderGeometry(0.018, 0.018, braceLen, 8),
        metalMat, bu, 2.48, 0.10 + (depth + 0.12) / 2,
        along === 'x' ? [facing * braceAngle, 0, 0] : [0, 0, -facing * braceAngle],
      );
      place(bu - 0.04, 2.18, bu + 0.04, 2.30, d(0.10), d(0.13), metalMat, flat); // wall flange
    }

    // The stall's own theme (barn, wok, cornDog) decorates it further, round the name sign
    if (theme) stallThemes[theme]?.({
      place, d, mat, addMesh, along, facing, sneezeGlass, steelMat, metalMat,
      from, to, mid, depth, counterHeight,
      sign: { width: width - 0.5, y: 3.9, height: 0.8 }, colors: colors as { main: number; accent: number; [key: string]: number },
    });

    // Name sign up top
    const at = (offset: number) => (along === 'x' ? { x: mid, z: d(offset), facing } : { x: d(offset), z: mid, facing: facing > 0 ? 'x+' as const : 'x-' as const });
    sign(name, { ...at(0.12), y: 3.9, width: width - 0.5, height: 0.8, background: colors.signBackground, color: colors.signText });

    // Angled backlit menu lightbox housing mounted cleanly in front of/above the exhaust hood under the awning
    const menuW = width - 1.1;
    const menuH = 0.32;
    const menuD = 0.09;
    const menuY = 2.22; // below the scalloped valance when viewed from the dining lane
    const menuOff = depth - 0.24; // cleanly forward of the exhaust hood (d 0.10..0.76)
    const menuTilt = 0.22; // tilted down toward the customer
    const menuGroup = new THREE.Group();
    if (along === 'x') menuGroup.position.set(mid, menuY, d(menuOff));
    else menuGroup.position.set(d(menuOff), menuY, mid);
    menuGroup.rotation.set(0, facingY, 0);
    const tiltPivot = new THREE.Group();
    tiltPivot.rotation.x = menuTilt;
    menuGroup.add(tiltPivot);
    const addMenuPart = (w: number, h: number, dep: number, px: number, py: number, pz: number, material: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dep), material);
      m.position.set(px, py, pz);
      tiltPivot.add(m);
    };
    addMenuPart(menuW + 0.10, menuH + 0.08, menuD, 0, 0, -menuD / 2, darkMat); // lightbox body
    addMenuPart(menuW + 0.12, 0.032, 0.03, 0, menuH / 2 + 0.024, 0.015, steelMat); // top frame
    addMenuPart(menuW + 0.12, 0.032, 0.03, 0, -menuH / 2 - 0.024, 0.015, steelMat); // bottom frame
    addMenuPart(0.032, menuH + 0.08, 0.03, -menuW / 2 - 0.034, 0, 0.015, steelMat); // left frame
    addMenuPart(0.032, menuH + 0.08, 0.03, menuW / 2 + 0.034, 0, 0.015, steelMat); // right frame
    // Suspension rods from the lightbox top up into the awning soffit
    for (const rx of [-menuW * 0.36, menuW * 0.36]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), metalMat);
      rod.position.set(rx, menuH / 2 + 0.23, -0.02);
      menuGroup.add(rod);
    }
    group.add(menuGroup);
    // Attach the printed menu sign right on the tilted front face of the lightbox (8 mm proud of body)
    // Menu items can match a tenant keyword. Keep the carnival scallops on the fascia.
    const menuSign = sign(menu, { x: 0, y: 0, z: 0.008, width: menuW, height: menuH, facing: 1, style: 'standard', background: '#1d1626', color: '#f1faee' });
    group.remove(menuSign);
    tiltPivot.add(menuSign);
  }

  /**
   * A round food-court table (0.75m) with four stools (0.45m) around it. Three colliders: the
   * table and a "plus" of two low strips under the stools (the corners stay open), so you can hop
   * onto a stool then the table; zombies walk round it (and still reach you up there).
   */
  function tableSet(cx: number, cz: number, { stoolColor = COLORS.stool } = {}): void {
    addCollider(cx - 0.4, 0, cz - 0.4, cx + 0.4, 0.75, cz + 0.4);
    addCollider(cx - 0.25, 0, cz - 0.85, cx + 0.25, 0.45, cz + 0.85);
    addCollider(cx - 0.85, 0, cz - 0.25, cx + 0.85, 0.45, cz + 0.25);
    const chrome = mat(COLORS.stainless);
    const cyl = (rt: number, rb: number, h: number, y: number, x: number, z: number, material: THREE.Material, seg = 10) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
      m.position.set(x, y, z);
      group.add(m);
    };
    // Laminate table top + chrome T-molding rim band (6 mm inset from top/bottom faces)
    cyl(0.495, 0.495, 0.05, 0.725, cx, cz, mat(COLORS.tableTop), 12);
    cyl(0.512, 0.512, 0.036, 0.725, cx, cz, chrome, 12);
    // Chrome cylindrical pedestal + mounting collar + flared conical base
    cyl(0.11, 0.06, 0.04, 0.68, cx, cz, chrome, 10);
    cyl(0.044, 0.044, 0.60, 0.37, cx, cz, chrome, 10);
    cyl(0.075, 0.245, 0.065, 0.052, cx, cz, chrome, 12);
    cyl(0.255, 0.26, 0.02, 0.01, cx, cz, chrome, 12);
    for (const [dx, dz] of [[0.62, 0], [-0.62, 0], [0, 0.62], [0, -0.62]]) {
      const sx = cx + dx, sz = cz + dz;
      // Cushioned stool seat + chrome seat bezel + cylindrical pedestal + flared conical base
      cyl(0.195, 0.195, 0.055, 0.422, sx, sz, mat(stoolColor), 10);
      cyl(0.205, 0.205, 0.022, 0.398, sx, sz, chrome, 10);
      cyl(0.028, 0.028, 0.34, 0.22, sx, sz, chrome, 8);
      cyl(0.05, 0.145, 0.045, 0.038, sx, sz, chrome, 10);
      cyl(0.15, 0.155, 0.016, 0.008, sx, sz, chrome, 10);
    }
  }

  /** A hooded/domed trash can with recessed dark trash slots (solid, 0.9m). */
  function trashCan(x: number, z: number): void {
    addCollider(x - 0.25, 0, z - 0.25, x + 0.25, 0.9, z + 0.25);
    const bodyMat = mat(COLORS.trashCan);
    const chromeMat = mat(COLORS.stainless);
    const darkMat = mat(COLORS.shopFrame);
    const add = (geo: THREE.BufferGeometry, material: THREE.Material, px: number, py: number, pz: number, scale: [number, number, number] = [1, 1, 1]) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(px, py, pz);
      m.scale.set(scale[0], scale[1], scale[2]);
      group.add(m);
    };
    // Recessed dark base plinth + tapered bin body + chrome waist ring
    add(new THREE.CylinderGeometry(0.215, 0.215, 0.05, 10), darkMat, x, 0.025, z);
    add(new THREE.CylinderGeometry(0.245, 0.21, 0.62, 10), bodyMat, x, 0.35, z);
    add(new THREE.CylinderGeometry(0.258, 0.258, 0.035, 10), chromeMat, x, 0.665, z);
    // Domed hood + top finial
    add(new THREE.SphereGeometry(0.248, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), bodyMat, x, 0.675, z, [1, 0.92, 1]);
    add(new THREE.CylinderGeometry(0.032, 0.042, 0.022, 8), chromeMat, x, 0.905, z);
    // Two opposite recessed dark trash chute openings with protruding chrome hood bezels
    for (const dz of [-1, 1]) {
      add(new THREE.BoxGeometry(0.24, 0.11, 0.04), darkMat, x, 0.755, z + dz * 0.215);
      add(new THREE.BoxGeometry(0.27, 0.024, 0.065), chromeMat, x, 0.818, z + dz * 0.228); // upper hood lip
      add(new THREE.BoxGeometry(0.27, 0.020, 0.055), chromeMat, x, 0.695, z + dz * 0.224); // lower sill
      for (const sx of [-0.125, 0.125]) {
        add(new THREE.BoxGeometry(0.020, 0.11, 0.055), chromeMat, x + sx, 0.755, z + dz * 0.224); // side cheeks
      }
    }
  }

  // --- Service Corridor (back of house) ------------------------------------------

  /** A bank of staff lockers against a wall, from..to along it (solid, 1.9m: not climbable). */
  function lockerBank({ along, from, to, wallAt, facing, depth = 0.45, height = 1.9 }: { along: Along; from: number; to: number; wallAt: number; facing: Facing; depth?: number; height?: number }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const [a, b] = [d(0), d(depth)].sort((x, y) => x - y);
    if (along === 'x') addCollider(from, 0, a, to, height, b);
    else addCollider(a, 0, from, b, height, to);
    const lockerMat = mat(COLORS.locker);
    const ventMat = mat(COLORS.lockerVent);
    const metalMat = mat(COLORS.metal);
    const plinthMat = mat(COLORS.shopFrame);
    const haspMat = mat(COLORS.stainless);
    // Recessed dark base plinth + sloped dust hood on top
    place(from + 0.01, 0, to - 0.01, 0.10, d(0), d(depth - 0.035), plinthMat, { collide: false });
    const hood = new THREE.Shape();
    hood.moveTo(0, 0);
    hood.lineTo(depth, 0);
    hood.lineTo(0, 0.14);
    hood.closePath();
    const hoodGeo = new THREE.ExtrudeGeometry(hood, { depth: to - from, bevelEnabled: false });
    const hoodMesh = new THREE.Mesh(hoodGeo, lockerMat);
    if (along === 'x') {
      hoodMesh.rotation.y = facing > 0 ? -Math.PI / 2 : Math.PI / 2;
      hoodMesh.position.set(facing > 0 ? to : from, height, wallAt);
    } else {
      hoodMesh.rotation.y = facing > 0 ? 0 : Math.PI;
      hoodMesh.position.set(wallAt, height, facing > 0 ? from : to);
    }
    group.add(hoodMesh);

    const count = Math.max(1, Math.round((to - from) / 0.5));
    const each = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const u0 = from + i * each;
      const u1 = u0 + each;
      // Locker carcass recessed 2.5 cm behind perimeter door frame stiles
      place(u0 + 0.01, 0.10, u1 - 0.01, height, d(0), d(depth - 0.025), lockerMat, { collide: false });
      place(u0 + 0.01, height - 0.04, u1 - 0.01, height, d(depth - 0.025), d(depth), lockerMat, { collide: false }); // top rail
      place(u0 + 0.01, 0.10, u1 - 0.01, 0.14, d(depth - 0.025), d(depth), lockerMat, { collide: false }); // bottom rail
      place(u0 + 0.01, 0.14, u0 + 0.045, height - 0.04, d(depth - 0.025), d(depth), lockerMat, { collide: false }); // left stile
      place(u1 - 0.045, 0.14, u1 - 0.01, height - 0.04, d(depth - 0.025), d(depth), lockerMat, { collide: false }); // right stile
      // Slightly recessed inner door leaf
      place(u0 + 0.048, 0.142, u1 - 0.048, height - 0.042, d(depth - 0.025), d(depth - 0.01), lockerMat, { collide: false });
      // Upper and lower louvered vent slats
      for (const y of [height - 0.36, height - 0.29, height - 0.22, height - 0.15, 0.22, 0.29, 0.36]) {
        place(u0 + 0.10, y, u1 - 0.10, y + 0.026, d(depth - 0.01), d(depth + 0.005), ventMat, { collide: false });
      }
      // Number plate near top + recessed handle cup & padlock hasp
      place((u0 + u1) / 2 - 0.045, height - 0.11, (u0 + u1) / 2 + 0.045, height - 0.065, d(depth - 0.01), d(depth + 0.004), haspMat, { collide: false });
      place(u1 - 0.13, height * 0.49, u1 - 0.07, height * 0.49 + 0.15, d(depth - 0.01), d(depth + 0.008), plinthMat, { collide: false }); // handle pocket
      place(u1 - 0.112, height * 0.49 + 0.04, u1 - 0.088, height * 0.49 + 0.11, d(depth + 0.008), d(depth + 0.028), haspMat, { collide: false }); // padlock hasp
      place(u1 - 0.106, height * 0.49 + 0.02, u1 - 0.094, height * 0.49 + 0.05, d(depth + 0.016), d(depth + 0.036), metalMat, { collide: false }); // latch loop
    }
  }

  /** An electrical panel on a wall with top/bottom conduit pipes, hinged door bezel, latch handle & warning placard. */
  function electricalPanel({ along, center, wallAt, facing, y = 1.5 }: { along: Along; center: number; wallAt: number; facing: Facing; y?: number }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const bodyMat = mat(COLORS.electricalPanel);
    const metalMat = mat(COLORS.metal);
    const pipeMat = mat(COLORS.pipeGrey);
    const latchMat = mat(COLORS.stainless);
    // Main cabinet + 4-sided hinged door bezel + slightly inset door panel
    place(center - 0.4, y - 0.6, center + 0.4, y + 0.6, d(0), d(0.14), bodyMat, { collide: false });
    place(center - 0.36, y + 0.44, center + 0.36, y + 0.54, d(0.14), d(0.165), bodyMat, { collide: false }); // top bezel
    place(center - 0.36, y - 0.54, center + 0.36, y - 0.46, d(0.14), d(0.165), bodyMat, { collide: false }); // bottom bezel
    place(center - 0.36, y - 0.46, center - 0.30, y + 0.44, d(0.14), d(0.165), bodyMat, { collide: false }); // left bezel
    place(center + 0.30, y - 0.46, center + 0.36, y + 0.44, d(0.14), d(0.165), bodyMat, { collide: false }); // right bezel
    place(center - 0.30, y - 0.46, center + 0.30, y + 0.44, d(0.14), d(0.152), metalMat, { collide: false }); // inner door leaf
    // Left door hinge barrels + right chrome latch handle + throw lever
    for (const hy of [y - 0.32, y + 0.28]) {
      place(center - 0.37, hy - 0.04, center - 0.345, hy + 0.04, d(0.15), d(0.175), latchMat, { collide: false });
    }
    place(center + 0.24, y - 0.06, center + 0.28, y + 0.06, d(0.152), d(0.19), latchMat, { collide: false }); // latch base
    place(center + 0.21, y - 0.02, center + 0.31, y + 0.02, d(0.19), d(0.21), latchMat, { collide: false }); // T-handle
    place(center + 0.08, y - 0.12, center + 0.15, y + 0.14, d(0.152), d(0.225), mat(COLORS.rope), { collide: false }); // throw lever
    // Top & bottom vertical cylindrical conduit pipes with wall clamps
    const addConduit = (cu: number, cy0: number, cy1: number) => {
      const len = cy1 - cy0;
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 8), pipeMat);
      if (along === 'x') pipe.position.set(cu, (cy0 + cy1) / 2, d(0.055));
      else pipe.position.set(d(0.055), (cy0 + cy1) / 2, cu);
      group.add(pipe);
      place(cu - 0.035, (cy0 + cy1) / 2 - 0.02, cu + 0.035, (cy0 + cy1) / 2 + 0.02, d(0), d(0.08), metalMat, { collide: false });
    };
    addConduit(center - 0.26, y + 0.6, y + 1.55);
    addConduit(center + 0.26, y + 0.6, y + 1.55);
    addConduit(center, Math.max(0.08, y - 1.38), y - 0.6);
    // Framed warning placard mounted cleanly above panel
    place(center - 0.47, y + 0.70, center + 0.47, y + 0.94, d(0.08), d(0.11), mat(0x1d1626), { collide: false });
    const at = along === 'x' ? { x: center, z: d(0.12), facing } : { x: d(0.12), z: center, facing: facing > 0 ? 'x+' as const : 'x-' as const };
    sign('DANGER · HIGH VOLTAGE', { ...at, y: y + 0.82, width: 0.9, height: 0.22, background: '#ffd23f', color: '#1d1626' });
  }

  /** Exposed cylindrical pipes along a wall near the ceiling with wall clamps, flange collars & red handwheel valves. */
  function pipeRun({ along, from, to, wallAt, facing, y }: { along: Along; from: number; to: number; wallAt: number; facing: Facing; y: number }): void {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const len = to - from;
    const mid = (from + to) / 2;
    const greyMat = mat(COLORS.pipeGrey);
    const redMat = mat(COLORS.pipeRed);
    const clampMat = mat(COLORS.metal);
    const specs = [
      { py: y + 0.05, off: 0.10, r: 0.05, m: greyMat },
      { py: y + 0.20, off: 0.115, r: 0.038, m: redMat },
    ];
    for (const s of specs) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, len, 10), s.m);
      if (along === 'x') {
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(mid, s.py, d(s.off));
      } else {
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(d(s.off), s.py, mid);
      }
      group.add(pipe);
      // Flange collars every ~3.2 m
      const flanges = Math.max(1, Math.floor(len / 3.2));
      for (let i = 1; i <= flanges; i++) {
        const fu = from + (len * i) / (flanges + 1);
        const fl = new THREE.Mesh(new THREE.CylinderGeometry(s.r + 0.02, s.r + 0.02, 0.035, 10), clampMat);
        if (along === 'x') {
          fl.rotation.z = Math.PI / 2;
          fl.position.set(fu, s.py, d(s.off));
        } else {
          fl.rotation.x = Math.PI / 2;
          fl.position.set(d(s.off), s.py, fu);
        }
        group.add(fl);
      }
    }
    // Wall-clamp brackets & rings every ~2.4 m
    const clamps = Math.max(2, Math.round(len / 2.4));
    for (let i = 0; i <= clamps; i++) {
      const cu = from + 0.25 + ((len - 0.5) * i) / Math.max(1, clamps);
      place(cu - 0.02, y - 0.01, cu + 0.02, y + 0.26, d(0), d(0.065), clampMat, { collide: false });
      for (const s of specs) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(s.r + 0.012, s.r + 0.012, 0.03, 10), clampMat);
        if (along === 'x') {
          ring.rotation.z = Math.PI / 2;
          ring.position.set(cu, s.py, d(s.off));
        } else {
          ring.rotation.x = Math.PI / 2;
          ring.position.set(d(s.off), s.py, cu);
        }
        group.add(ring);
      }
    }
    // Red handwheel valve(s) mounted on the lower pipe
    const valveCount = len >= 8 ? 2 : 1;
    for (let v = 0; v < valveCount; v++) {
      const vu = from + (len * (v + 1)) / (valveCount + 1);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), clampMat);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.022, 12), redMat);
      if (along === 'x') {
        stem.rotation.x = Math.PI / 2;
        stem.position.set(vu, y + 0.05, d(0.16));
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(vu, y + 0.05, d(0.22));
      } else {
        stem.rotation.z = Math.PI / 2;
        stem.position.set(d(0.16), y + 0.05, vu);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(d(0.22), y + 0.05, vu);
      }
      group.add(stem, wheel);
    }
  }

  /**
   * A vending machine against a wall (solid, 1.95m: not climbable) with a recessed product bay behind
   * transparent glass and a recessed bottom delivery chute.
   * Returns { position, normal }: the buy spot on its front (the interaction point) and the outward direction.
   */
  function vendingMachine({ along, center, wallAt, facing, width = 1.1, depth = 0.6, height = 1.95, name = 'STAPLE-O-MAT' }: { along: Along; center: number; wallAt: number; facing: Facing; width?: number; depth?: number; height?: number; name?: string }): { position: THREE.Vector3; normal: THREE.Vector3 } {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const u0 = center - width / 2;
    const u1 = center + width / 2;
    const bodyMat = mat(COLORS.vendBody);
    const trimMat = mat(COLORS.vendTrim);
    const frameMat = mat(COLORS.shopFrame);
    const slotMat = mat(COLORS.vendSlot);
    const metalMat = mat(COLORS.metal);
    const glowMat = mat(COLORS.vendGlow, { emissive: COLORS.vendGlow, emissiveIntensity: 0.85, roughness: 0.3 });
    const glassMat = mat(COLORS.vendGlass, { transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false });

    // ONE solid collider matching the cabinet footprint
    const [cd0, cd1] = [d(0), d(depth)].sort((a, b) => a - b);
    if (along === 'x') addCollider(u0, 0, cd0, u1, height, cd1);
    else addCollider(cd0, 0, u0, cd1, height, u1);

    // Split cabinet shell around a real 0.18 m recessed product bay and recessed delivery chute
    const bayBack = depth - 0.18;
    const winU0 = u0 + 0.08, winU1 = u0 + width * 0.64;
    const winY0 = 0.48, winY1 = 1.62;
    const chuteU0 = u0 + 0.12, chuteU1 = u1 - 0.12;
    const chuteY0 = 0.14, chuteY1 = 0.40;

    place(u0, 0, u1, height, d(0), d(bayBack), bodyMat, { collide: false, name: 'vending_body' }); // back core
    place(u0, 0, winU0, height, d(bayBack), d(depth), bodyMat, { collide: false }); // left cheek
    place(winU1, chuteY1, u1, height, d(bayBack), d(depth), bodyMat, { collide: false }); // right control column
    place(chuteU1, 0, u1, chuteY1, d(bayBack), d(depth), bodyMat, { collide: false }); // right of chute
    place(winU0, 0, chuteU1, chuteY0, d(bayBack), d(depth), bodyMat, { collide: false }); // below chute
    place(winU0, chuteY0, chuteU0, chuteY1, d(bayBack), d(depth), bodyMat, { collide: false }); // left of chute
    place(winU0, chuteY1, winU1, winY0, d(bayBack), d(depth), bodyMat, { collide: false }); // mid rail
    place(winU0, winY1, winU1, height, d(bayBack), d(depth), bodyMat, { collide: false }); // header band

    // Yellow trim top and bottom
    place(u0, 0, u1, 0.12, d(depth), d(depth + 0.014), trimMat, { collide: false });
    place(u0, height - 0.28, u1, height, d(depth), d(depth + 0.014), trimMat, { collide: false });

    // Recessed product bay: dark interior liners, lit back wall, 4 shelves + products inside behind transparent glass
    place(winU0 + 0.012, winY0 + 0.012, winU1 - 0.012, winY1 - 0.012, d(bayBack + 0.002), d(bayBack + 0.016), glowMat, { collide: false });
    place(winU0, winY0, winU0 + 0.012, winY1, d(bayBack), d(depth - 0.02), frameMat, { collide: false });
    place(winU1 - 0.012, winY0, winU1, winY1, d(bayBack), d(depth - 0.02), frameMat, { collide: false });
    place(winU0 + 0.012, winY0, winU1 - 0.012, winY0 + 0.012, d(bayBack), d(depth - 0.02), frameMat, { collide: false });
    place(winU0 + 0.012, winY1 - 0.012, winU1 - 0.012, winY1, d(bayBack), d(depth - 0.02), frameMat, { collide: false });
    const rand = seededRandom(31);
    for (let row = 0; row < 4; row++) {
      const sy = winY0 + 0.05 + row * 0.265;
      place(winU0 + 0.014, sy, winU1 - 0.014, sy + 0.018, d(bayBack + 0.018), d(depth - 0.042), metalMat, { collide: false });
      const count = 4;
      const each = (winU1 - winU0 - 0.08) / count;
      for (let i = 0; i < count; i++) {
        const color = COLORS.products[Math.floor(rand() * COLORS.products.length)];
        place(winU0 + 0.045 + i * each, sy + 0.018, winU0 + 0.045 + (i + 0.78) * each, sy + 0.17, d(bayBack + 0.03), d(depth - 0.068), mat(color), { collide: false });
      }
    }
    // Transparent glass pane + perimeter window frame
    place(winU0 + 0.004, winY0 + 0.004, winU1 - 0.004, winY1 - 0.004, d(depth - 0.02), d(depth - 0.01), glassMat, { collide: false });
    place(winU0 - 0.025, winY1, winU1 + 0.025, winY1 + 0.025, d(depth - 0.01), d(depth + 0.014), frameMat, { collide: false });
    place(winU0 - 0.025, winY0 - 0.025, winU1 + 0.025, winY0, d(depth - 0.01), d(depth + 0.014), frameMat, { collide: false });
    place(winU0 - 0.025, winY0, winU0, winY1, d(depth - 0.01), d(depth + 0.014), frameMat, { collide: false });
    place(winU1, winY0, winU1 + 0.025, winY1, d(depth - 0.01), d(depth + 0.014), frameMat, { collide: false });

    // Control column: keypad + coin slot
    const colU0 = u0 + width * 0.7;
    const colU1 = u1 - 0.07;
    place(colU0, 1.0, colU1, 1.55, d(depth), d(depth + 0.022), frameMat, { collide: false }); // panel
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        const ku = colU0 + 0.04 + c * ((colU1 - colU0 - 0.08) / 2);
        place(ku, 1.1 + r * 0.13, ku + 0.07, 1.18 + r * 0.13, d(depth + 0.022), d(depth + 0.038), metalMat, { collide: false });
      }
    }
    place(colU0 + 0.03, 0.82, colU1 - 0.03, 0.9, d(depth), d(depth + 0.022), slotMat, { collide: false }); // coin slot

    // Recessed bottom delivery chute with inner push-flap
    place(chuteU0, chuteY0, chuteU1, chuteY1, d(bayBack), d(bayBack + 0.016), slotMat, { collide: false }); // back
    place(chuteU0, chuteY0, chuteU1, chuteY0 + 0.014, d(bayBack + 0.016), d(depth), slotMat, { collide: false }); // floor
    place(chuteU0, chuteY1 - 0.014, chuteU1, chuteY1, d(bayBack + 0.016), d(depth), slotMat, { collide: false }); // ceiling
    place(chuteU0, chuteY0 + 0.014, chuteU0 + 0.014, chuteY1 - 0.014, d(bayBack + 0.016), d(depth), slotMat, { collide: false }); // left
    place(chuteU1 - 0.014, chuteY0 + 0.014, chuteU1, chuteY1 - 0.014, d(bayBack + 0.016), d(depth), slotMat, { collide: false }); // right
    place(chuteU0 - 0.018, chuteY1, chuteU1 + 0.018, chuteY1 + 0.018, d(depth), d(depth + 0.018), frameMat, { collide: false }); // top bezel
    place(chuteU0 - 0.018, chuteY0 - 0.014, chuteU1 + 0.018, chuteY0, d(depth), d(depth + 0.018), frameMat, { collide: false }); // bottom bezel
    const flapW = (chuteU1 - chuteU0) - 0.04;
    const flapH = (chuteY1 - chuteY0) - 0.05;
    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(along === 'x' ? flapW : 0.014, flapH, along === 'x' ? 0.014 : flapW),
      metalMat,
    );
    if (along === 'x') {
      flap.position.set((chuteU0 + chuteU1) / 2, chuteY0 + 0.025 + flapH / 2, d(depth - 0.055));
      flap.rotation.x = facing * 0.2;
    } else {
      flap.position.set(d(depth - 0.055), chuteY0 + 0.025 + flapH / 2, (chuteU0 + chuteU1) / 2);
      flap.rotation.z = -facing * 0.2;
    }
    group.add(flap);

    // Header sign.
    const at = along === 'x' ? { x: center, z: d(depth + 0.022), facing } : { x: d(depth + 0.022), z: center, facing: facing > 0 ? 'x+' as const : 'x-' as const };
    sign(name, { ...at, y: height - 0.14, width: width - 0.1, height: 0.2, background: '#1d1626', color: '#ffd23f' });
    // Where the player buys: on the keypad column, just in front of the machine.
    const front = d(depth + 0.04);
    const mid = colU0 + (colU1 - colU0) / 2;
    const position = along === 'x' ? new THREE.Vector3(mid, 1.3, front) : new THREE.Vector3(front, 1.3, mid);
    const normal = along === 'x' ? new THREE.Vector3(0, 0, facing) : new THREE.Vector3(facing, 0, 0);
    return { position, normal };
  }

  /**
   * A shop clerk: a zombie in an apron standing behind a counter, facing into the room (a harmless prop).
   * Taller than the counter, so you see torso and head over it. `depth` = how far out from the wall it stands.
   * Decoration only (no collider; nobody can reach the space behind a counter).
   */
  function clerk({ along, center, wallAt, facing, depth = 0.5, apron = 0xd62839, hair = 0x6b6b6b }: { along: Along; center: number; wallAt: number; facing: Facing; depth?: number; apron?: number; hair?: number }) {
    const d = (offset: number) => wallAt + facing * offset;
    const x = along === 'x' ? center : d(depth);
    const z = along === 'x' ? d(depth) : center;
    // buildClerkFigure faces -Z at rotationY = 0
    const rotationY = along === 'x'
      ? (facing > 0 ? Math.PI : 0)
      : (facing > 0 ? -Math.PI / 2 : Math.PI / 2);
    return buildClerkFigure({ group, mat, x, z, rotationY, apron, hair });
  }

  /**
   * The Customer Service booth (Extended Warranty tiers): a small walled office against a wall with a service
   * window and counter, a zombie clerk, a computer and filing cabinets visible through the glass, a big
   * CUSTOMER SERVICE sign on top, "NOW SERVING" above the window and a card per tier on the counter.
   * You buy at the window; nobody goes inside: ONE solid full-height collider wall-to-counter (so it can't be
   * climbed, and moving it along its wall never needs room behind it). Returns { position, normal }: the buy spot.
   */
  function serviceDesk({ along, center, wallAt, facing, width = 3.6, depth = 1.6, secondChanceOffset = 1.25, tierColors = [] }: { along: Along; center: number; wallAt: number; facing: Facing; width?: number; depth?: number; secondChanceOffset?: number; tierColors?: number[] }): { position: THREE.Vector3; normal: THREE.Vector3; secondChancePosition: THREE.Vector3 } {
    const d = (offset: number) => wallAt + facing * offset;
    const u0 = center - width / 2;
    const u1 = center + width / 2;
    const H = 3.0;
    const ledge = 0.3;
    // The one collider: the whole footprint, floor to the roof.
    if (along === 'x') addCollider(u0, 0, Math.min(d(0), d(depth + ledge)), u1, H, Math.max(d(0), d(depth + ledge)));
    else addCollider(Math.min(d(0), d(depth + ledge)), 0, u0, Math.max(d(0), d(depth + ledge)), H, u1);
    const rightward = along === 'x' ? facing : -facing;
    buildServiceBooth({ group, mat, along, center, wallAt, facing, width, depth, tierColors,
      chanceX: -rightward * secondChanceOffset });
    clerk({ along, center, wallAt, facing, depth: 0.85, apron: 0x185352 });
    // Where the player buys: the middle of the counter front, at counter height.
    const front = d(depth + ledge + 0.1);
    const buySpot = (u: number) => along === 'x' ? new THREE.Vector3(u, 1.1, front) : new THREE.Vector3(front, 1.1, u);
    const normal = along === 'x' ? new THREE.Vector3(0, 0, facing) : new THREE.Vector3(facing, 0, 0);
    return {
      position: buySpot(center), normal,
      secondChancePosition: buySpot(center - secondChanceOffset),
    };
  }

  /**
   * A store's attachment counter (gun upgrades). Shows each attachment as a big copy of the part that goes
   * on the gun (weapons/models/upgradeParts.js), with a name card.
   *   style 'case':     a glass display case standing in front of a shopfront (gap = how far out from the
   *                     wall, past the facade). ONE solid 1.25m collider (too tall to climb, like the desk).
   *   style 'pegboard': a pegboard on a wall with the parts hung on it (no depth to speak of: an aisle stays clear).
   * items: [{ id, name }] (config/upgrades.ts attachments). Returns [{ id, position, normal }], one buy spot each,
   * spread along the wall in item order, left to right as a customer sees them.
   */
  function attachmentDisplay({ along, center, wallAt, facing, floorY = 0, style = 'case', items, title, titleColor = '#ffd23f', gap = 0.25, width = 2.4, height = 1.25, capTo = null, bottom = 0.9, top = 2.3 }: AttachmentDisplayOptions): AttachmentDisplaySpot[] {
    const place = wallPlacer(along);
    const d = (offset: number) => wallAt + facing * offset;
    const rightward = along === 'x' ? facing : -facing;
    const spacing = width / items.length;
    const uOf = (i: number) => center + rightward * (i - (items.length - 1) / 2) * spacing;
    const signAt = (u: number, y: number, offset: number) => (along === 'x'
      ? { x: u, y: floorY + y, z: d(offset), facing }
      : { x: d(offset), y: floorY + y, z: u, facing: facing > 0 ? 'x+' as const : 'x-' as const });
    const u0 = center - width / 2;
    const u1 = center + width / 2;
    let front: number; // how far the buy spots stand out from the wall
    let partY: number; // height of the displayed parts
    if (style === 'case') {
      const depth = 0.6;
      // Match the visible counter to its solid height, rather than blocking bullets above the glass.
      place(u0, floorY, u1, floorY + height - 0.03, d(gap), d(gap + depth), mat(COLORS.caseBody), { collide: false, name: 'attachment_case' });
      place(u0, floorY + height - 0.03, u1, floorY + height, d(gap), d(gap + depth), mat(COLORS.caseGlass, { transparent: true, opacity: 0.45, roughness: 0.1 }), { collide: false, name: 'attachment_case_glass' });
      if (along === 'x') addCollider(u0, floorY, Math.min(d(gap), d(gap + depth)), u1, floorY + height, Math.max(d(gap), d(gap + depth)));
      else addCollider(Math.min(d(gap), d(gap + depth)), floorY, u0, Math.max(d(gap), d(gap + depth)), floorY + height, u1);
      // capTo (a height): an unseen, shot-through block from the glass up to there, where nobody may get over the case.
      if (capTo !== null) {
        const cap = along === 'x'
          ? addCollider(u0, floorY + height, Math.min(d(gap), d(gap + depth)), u1, floorY + capTo, Math.max(d(gap), d(gap + depth)))
          : addCollider(Math.min(d(gap), d(gap + depth)), floorY + height, u0, Math.max(d(gap), d(gap + depth)), floorY + capTo, u1);
        cap.ignoreShots = true;
      }
      if (title) sign(title, { ...signAt(center, 0.35, gap + depth + 0.01), width: width - 0.3, height: 0.28, background: '#1d1626', color: titleColor });
      front = gap + depth + 0.1;
      partY = height - 0.03;
    } else {
      place(u0, floorY + bottom, u1, floorY + top, d(0), d(0.04), mat(COLORS.pegboard), { collide: false, name: 'attachment_pegboard' });
      const rows = Math.max(2, Math.floor((top - bottom - 0.1) / 0.24) + 1);
      const cols = Math.round(width / 0.2);
      const holeGeo = new THREE.BoxGeometry(along === 'x' ? 0.024 : 0.002, 0.024, along === 'x' ? 0.002 : 0.024);
      const holeMesh = new THREE.InstancedMesh(holeGeo, mat(COLORS.pegboardHoles), rows * cols);
      holeMesh.name = 'attachment_pegboard_holes';
      const holeMatrix = new THREE.Matrix4();
      const holeDepth = (d(0.04) + d(0.042)) / 2;
      let holeIdx = 0;
      for (let row = 0; row < rows; row++) {
        const hy = floorY + bottom + 0.092 + row * 0.24;
        for (let col = 0; col < cols; col++) {
          const u = u0 + 0.1 + col * 0.2;
          holeMatrix.makeTranslation(along === 'x' ? u : holeDepth, hy, along === 'x' ? holeDepth : u);
          holeMesh.setMatrixAt(holeIdx++, holeMatrix);
        }
      }
      holeMesh.instanceMatrix.needsUpdate = true;
      group.add(holeMesh);
      if (title) sign(title, { ...signAt(center, top - 0.15, 0.05), width: width - 0.2, height: 0.25, background: '#1d1626', color: titleColor });
      front = 0.5;
      partY = top - 0.75;
    }
    return items.map((item, i) => {
      const u = uOf(i);
      // The part, big, turned side-on so it reads as "this goes on a gun".
      // Clone shared upgradeParts materials so each map/arena kit owns and disposes its own display copies cleanly.
      const part = buildAttachmentPart(item.id, {}, { display: true });
      const clonedMats = new Map<THREE.Material, THREE.Material>();
      part.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const cloneMat = (m: THREE.Material) => {
          let copy = clonedMats.get(m);
          if (!copy) { copy = m.clone(); clonedMats.set(m, copy); }
          return copy;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneMat) : cloneMat(mesh.material);
      });
      part.scale.setScalar(7);
      part.rotation.y = along === 'x' ? Math.PI / 2 : 0;
      part.position.copy(along === 'x' ? new THREE.Vector3(u, floorY, d(front - 0.35)) : new THREE.Vector3(d(front - 0.35), floorY, u));
      // Seat it: resting on the glass (case) or hung at eye level proud of the pegboard (never clipping through the wall behind).
      part.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(part);
      part.position.y += style === 'case' ? floorY + height + 0.02 - bounds.min.y : floorY + (top - 0.55) - (bounds.min.y + bounds.max.y) / 2;
      if (style !== 'case') {
        const minFront = d(0.055);
        if (along === 'x') {
          const back = facing > 0 ? bounds.min.z : bounds.max.z;
          const push = facing > 0 ? Math.max(0, minFront - back) : Math.max(0, back - minFront);
          part.position.z += facing * push;
        } else {
          const back = facing > 0 ? bounds.min.x : bounds.max.x;
          const push = facing > 0 ? Math.max(0, minFront - back) : Math.max(0, back - minFront);
          part.position.x += facing * push;
        }
      }
      group.add(part);
      sign(item.name.toUpperCase(), { ...signAt(u, partY - 0.12 + (style === 'case' ? 0 : -0.18), style === 'case' ? front - 0.1 + 0.005 : 0.05), width: Math.min(spacing - 0.2, 1.7), height: 0.16, background: '#f1faee', color: '#1d1626' });
      const position = along === 'x' ? new THREE.Vector3(u, floorY + 1.1, d(front)) : new THREE.Vector3(d(front), floorY + 1.1, u);
      const normal = along === 'x' ? new THREE.Vector3(0, 0, facing) : new THREE.Vector3(facing, 0, 0);
      return { id: item.id, position, normal };
    });
  }

  return {
    shopFront, pillar, bench, planter, lightPanel, gondola, checkout, wallDoor, boardedVent, wallStripe,
    panels, escalator, railing, elevatorDoors, foodStall, tableSet, trashCan, lockerBank, electricalPanel, pipeRun, vendingMachine,
    serviceDesk, clerk, attachmentDisplay,
  };
}
