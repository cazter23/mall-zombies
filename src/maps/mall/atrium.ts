// =============================================================================
// THE GRAND ATRIUM
// The mall's big open heart, north of the hallway: one 24 x 24 m room, two storeys tall (roof at 10 m). The ground floor is
// an open court round a square fountain (cover, nothing you can stand on), with two kiosks, tree planters and benches; a
// 3.5 m arcade runs round the edge under an UPPER RING (level 2, y 6.3) that looks down into the court over glass railings.
// A second escalator rises inside the court to the ring's east side, and the ring joins the Sunset Promenade (level 2 over
// the hallway) through a shutter in the shared wall. A big sunset skylight sits over the court.
//
// buildAtrium({ kit, props, layout, upperY }) -> { spawns, lamps, link, ramp, emitters, update, reset }
//   layout  LAYOUT.atrium (mall.js): rect, ring depth, gate / link openings, fountain, kiosks, planters, vents
//   upperY  the level 2 floor height (the ring's floor)
//   link    the escalator, for zombie navigation (zombies/navigation.ts links)
// Doors (the hallway gate, the Promenade link shutter) are built by mall.js, which owns the zones. Decoration adds no collision
// except what is named: the walls, sealed shop glazing, roof, ring slab, railings, fountain, kiosk counters, planters, benches and the escalator.
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { slabPiecesWithHoles } from '../../world/mapKit.ts';
import { COLORS } from './palette.ts';
import { buildAtriumDetails, type AtriumDetailsLayout } from './atriumDetails.ts';
import { buildAtriumMurals } from './atriumMurals.ts';
import type { createMapKit, MapRect } from '../../world/mapKit.ts';
import { atriumDetails as ATRIUM_DRESSING } from '../../config/atrium.ts';
import { atriumShopOpenings } from './atriumStorefronts.ts';
import { atriumDetails } from '../../config/atrium.ts';
import { wayfinding } from '../../config/concourse.ts';
import { retailUnease } from '../../config/retailUnease.ts';
import type { NavigationLink } from '../../zombies/navigation.ts';

const WALL = 0xf6e7d2; // warm cream
const STRIPE = 0xff8a5c; // sunset coral (as on the Promenade)
const TRIM = 0x6b3f5e; // dusk purple
const STONE = 0xd8cbb6;
const WATER = 0x58b7d9;

interface AtriumOpening {
  from: number;
  to: number;
  height: number;
}

interface AtriumProps {
  escalator(options: Record<string, unknown>): {
    hole: MapRect;
    link: NavigationLink;
    ramp: unknown;
  };
  railing(x0: number, z0: number, x1: number, z1: number, floorY: number): unknown;
  lightPanel(x0: number, z0: number, x1: number, z1: number, y: number): unknown;
  planter(x0: number, z0: number, x1: number, z1: number, options?: Record<string, unknown>): unknown;
  bench(x0: number, z0: number, x1: number, z1: number): unknown;
  boardedVent(options: { along: 'x' | 'z'; center: number; wallAt: number; facing: 1 | -1 }): unknown;
}

export interface AtriumFullLayout extends AtriumDetailsLayout {
  gate: AtriumOpening;
  link: AtriumOpening;
  martLink?: AtriumOpening;
  upperHeight: number;
  ringDepth: number;
  escalator: { bottomX: number; minZ: number; maxZ: number };
  kiosks: { x: number; z: number; color: number; name: string; signColor: string }[];
  vents: { id: string; wall: 'north' | 'south' | 'west' | 'east'; at: number; upper?: boolean }[];
}

export interface BuildAtriumOptions {
  kit: ReturnType<typeof createMapKit>;
  props: AtriumProps;
  layout: AtriumFullLayout;
  upperY: number;
}

export function buildAtrium({ kit, props, layout, upperY }: BuildAtriumOptions) {
  const { box, mat, sign } = kit;
  const A = layout.rect;
  const T = 0.3;
  const roofY = upperY + layout.upperHeight; // underside of the roof
  const d = layout.ringDepth;
  const V = { minX: A.minX + d, maxX: A.maxX - d, minZ: A.minZ + d, maxZ: A.maxZ - d }; // the open court under the skylight
  const cx = (V.minX + V.maxX) / 2;
  const cz = (V.minZ + V.maxZ) / 2;
  const { gate, link, martLink } = layout;
  const groundOpenings = [gate, ...(martLink ? [martLink] : [])]; // the hallway gate, the Mega Mart shortcut

  // --- Floors -----------------------------------------------------------------------------------------------------------------------
  const tile = { base: '#efe3cf', grout: '#c8b89c', variation: 10, seed: 61 };
  kit.tiledFloor(A.minX, A.minZ - T, A.maxX, A.maxZ, tile);
  kit.tiledFloor(gate.from, A.minZ - 2 * T, gate.to, A.minZ - T, tile); // under the gate (through the hallway's wall too)

  // --- The escalator: up from the court to the ring's east side (works from the start: no barrier) ------------------------------
  const E = layout.escalator;
  const escalator = props.escalator({
    bottomX: E.bottomX, dir: 1, minZ: E.minZ, maxZ: E.maxZ, upperY, ceilingY: upperY - 0.3, sealed: false, hangingSign: false,
    skirtSign: { text: 'LEVEL 2 · UPPER RING ↑', width: 2.4, height: 0.5, ...wayfinding },
  });

  // --- The upper ring: a slab with the court and the escalator's notch cut out, a tiled skin, glass railings --------------------
  const ringRect = { minX: A.minX, maxX: A.maxX, minZ: A.minZ - T, maxZ: A.maxZ };
  const holes = [V, escalator.hole];
  kit.slab(ringRect, upperY - 0.3, upperY, mat(COLORS.ceiling), { holes, name: 'atrium_ring' });
  for (const piece of slabPiecesWithHoles({ ...ringRect, minZ: A.minZ }, holes)) { // (the skin stops at the wall: no shared face)
    kit.tiledFloor(piece.minX, piece.minZ, piece.maxX, piece.maxZ,
      { base: '#f0d2b0', grout: '#c9a47c', variation: 10, seed: 63 }, { top: upperY + 0.012, thickness: 0.012, collide: false });
  }
  const e = 0.12; // the rails stand on the ring, just outside the court
  const H = escalator.hole;
  const rail = (x0: number, z0: number, x1: number, z1: number) => props.railing(x0, z0, x1, z1, upperY);
  rail(V.minX - e, V.minZ - e, V.maxX + e, V.minZ); // south
  rail(V.minX - e, V.maxZ, V.maxX + e, V.maxZ + e); // north
  rail(V.minX - e, V.minZ, V.minX, V.maxZ); // west
  rail(V.maxX, V.minZ, V.maxX + e, H.minZ); // east, south of where the escalator arrives...
  rail(V.maxX, H.maxZ, V.maxX + e, V.maxZ); // ...and north of it
  rail(V.maxX, H.minZ - e, H.maxX + e, H.minZ); // round the escalator's notch in the ring
  rail(V.maxX, H.maxZ, H.maxX + e, H.maxZ + e);

  // --- Walls and roof -------------------------------------------------------------------------------------------------------------
  const wallMat = mat(WALL);
  const along = { along: 'x' as const, from: A.minX - T, to: A.maxX + T, at0: A.minZ - T, at1: A.minZ };
  kit.wall({ ...along, height: upperY, openings: groundOpenings.map((o) => ({ from: o.from, to: o.to, top: o.height })) }, wallMat, { name: 'atrium_wall_south' });
  kit.wall({ ...along, bottom: upperY, height: roofY - upperY, openings: [{ from: link.from, to: link.to, top: link.height }] }, wallMat, { name: 'atrium_wall_south_upper' });
  // Cut actual shop openings on both floors (plus recessed upper-north display niches).
  // A continuous barrier seals every opening: scenery has real depth without adding navigation space.
  const upperNorthNiches = ATRIUM_DRESSING.upperNorth.niches;
  for (const side of ['north', 'west', 'east'] as const) {
    const alongX = side === 'north', wallAt = { north: A.maxZ, west: A.minX, east: A.maxX }[side];
    const at0 = side === 'west' ? wallAt - T : wallAt;
    const at1 = side === 'west' ? wallAt : wallAt + T;
    for (const upper of [false, true]) {
      const bottom = upper ? upperY : 0, height = upper ? roofY - upperY : upperY;
      const shopOpenings = atriumShopOpenings(layout, side, upper);
      const nicheOpenings = upper && side === 'north'
        ? upperNorthNiches.map((n) => ({ from: n.from, to: n.to, top: n.top }))
        : [];
      const openings = [...shopOpenings, ...nicheOpenings];
      kit.wall({ along: alongX ? 'x' : 'z', from: alongX ? A.minX - T : A.minZ,
        to: alongX ? A.maxX + T : A.maxZ, at0, at1, bottom, height, openings }, wallMat, { name: `atrium_wall_${side}` });
      for (const o of shopOpenings) {
        const [a, b] = [wallAt, wallAt + (side === 'west' ? .18 : -.18)].sort((a, b) => a - b);
        const barrier: { name?: string; vaultable?: boolean } = alongX
          ? kit.addCollider(o.from, bottom, a, o.to, bottom + o.top, b)
          : kit.addCollider(a, bottom, o.from, b, bottom + o.top, o.to);
        barrier.name = 'atrium_sealed_shop';
      }
      for (const o of nicheOpenings) {
        const barrier: { name?: string; vaultable?: boolean } = kit.addCollider(o.from, bottom, wallAt - .18, o.to, bottom + o.top, wallAt);
        barrier.name = 'atrium_north_niche_barrier';
      }
    }
  }
  const brass = mat(0xc9a04a, { metalness: .65, roughness: .3 });
  const chrome = mat(0xa4b4b7, { metalness: .65, roughness: .3 });
  const warmCove = mat(0xffebd0, { emissive: 0xffd59e, emissiveIntensity: .85, roughness: .3 });
  const creamMat = mat(0xf3e3bf);
  const plumMat = mat(TRIM);
  const darkMat = mat(0x28303c);
  const skylightHole = { minX: V.minX + 0.34, maxX: V.maxX - 0.34, minZ: V.minZ + 0.34, maxZ: V.maxZ - 0.34 };
  kit.slab({ minX: A.minX - T, maxX: A.maxX + T, minZ: A.minZ - T, maxZ: A.maxZ + T },
    roofY, roofY + 0.3, mat(COLORS.ceiling), { holes: [skylightHole], name: 'atrium_roof' });
  // Seal the skylight roof cap at the top of the recessed coffer (stays <= roofY + 0.3 inside cullAreas).
  box(skylightHole.minX, roofY + 0.24, skylightHole.minZ, skylightHole.maxX, roofY + 0.3, skylightHole.maxZ,
    mat(COLORS.ceiling), { name: 'atrium_roof_cap' });

  // Upper north wall articulation: fluted pilasters, stepped cornice moulding (above cyan neon at upperY + 3.2),
  // and 4 recessed illuminated architectural display gallery niches.
  const northPilasters = ATRIUM_DRESSING.upperNorth.pilasters;
  for (const px of northPilasters) {
    box(px - 0.15, upperY + 0.012, A.maxZ - 0.18, px + 0.15, upperY + 0.24, A.maxZ, plumMat, { collide: false, name: 'atrium_north_pilaster_base' });
    box(px - 0.12, upperY + 0.24, A.maxZ - 0.14, px + 0.12, upperY + 2.94, A.maxZ, creamMat, { collide: false, name: 'atrium_north_pilaster' });
    for (const dx of [-0.045, 0.045]) {
      box(px + dx - 0.014, upperY + 0.36, A.maxZ - 0.156, px + dx + 0.014, upperY + 2.82, A.maxZ - 0.14, brass, { collide: false, name: 'atrium_north_pilaster_flute' });
    }
    box(px - 0.17, upperY + 2.94, A.maxZ - 0.19, px + 0.17, upperY + 3.08, A.maxZ, brass, { collide: false, name: 'atrium_north_pilaster_cap' });
  }
  // Stepped cornice moulding above the cyan ring neon tube (y = upperY + 3.2 = 9.5; roofY = 9.9).
  box(A.minX + 0.05, roofY - 0.26, A.maxZ - 0.14, A.maxX - 0.05, roofY - 0.17, A.maxZ, brass, { collide: false, name: 'atrium_north_cornice' });
  box(A.minX + 0.05, roofY - 0.17, A.maxZ - 0.22, A.maxX - 0.05, roofY - 0.02, A.maxZ, creamMat, { collide: false, name: 'atrium_north_cornice_crown' });
  const nicheGlassGeos: THREE.BufferGeometry[] = [];
  // Return the gallery cornice down the side walls. Break at the transverse roof beam.
  for (const side of [-1, 1]) {
    const wall = side < 0 ? A.minX : A.maxX;
    const edge = (depth: number, lo: number, hi: number, z0: number, z1: number, finish: THREE.Material, name: string) => {
      const inner = wall - side * depth;
      box(Math.min(inner, wall), roofY - lo, z0, Math.max(inner, wall), roofY - hi, z1,
        finish, { collide: false, name });
    };
    for (const [a, b] of [[A.minZ, cz - .15], [cz + .15, A.maxZ - .22]]) {
      edge(.29, .23, .15, a, b, brass, 'gallery_cornice');
      edge(.47, .15, 0, a, b, creamMat, 'gallery_crown');
    }
    // Stepped Deco sconces over the blank bays between shopfronts.
    const openings = atriumShopOpenings(layout, side < 0 ? 'west' : 'east', true);
    for (let i = 1; i < openings.length; i++) {
      const z = (openings[i - 1].to + openings[i].from) / 2;
      edge(.065, 1.05, .62, z - .14, z + .14, plumMat, 'gallery_sconce_back');
      edge(.15, .96, .68, z - .1, z + .1, warmCove, 'gallery_sconce');
      edge(.17, 1, .96, z - .16, z + .16, brass, 'gallery_sconce_base');
      edge(.19, .68, .64, z - .21, z + .21, brass, 'gallery_sconce_cap');
    }
    // Brass band below the transparent rail, interrupted at the escalator cutout.
    const lip = side < 0 ? V.minX : V.maxX;
    for (const [a, b] of side < 0 ? [[V.minZ, V.maxZ]] : [[V.minZ, H.minZ], [H.maxZ, V.maxZ]]) {
      box(lip - .025, upperY - .26, a + .012, lip + .025, upperY - .18, b - .012, brass,
        { collide: false, name: 'gallery_edge' });
    }
  }
  for (const [idx, n] of upperNorthNiches.entries()) {
    const nw = n.to - n.from, ncx = (n.from + n.to) / 2;
    const sillY = upperY + n.sill, topY = upperY + n.top;
    const backZ = A.maxZ + n.depth;
    const accent = mat(n.accent);
    // Solid sill wall below the niche opening (recessed behind the opening's inner face)
    box(n.from, upperY + 0.012, A.maxZ, n.to, sillY, A.maxZ + T, wallMat, { collide: false, name: 'atrium_niche_sill_wall' });
    // Recessed display box shell
    box(n.from, sillY, A.maxZ, n.to, sillY + 0.08, backZ, creamMat, { collide: false, name: 'atrium_niche_deck' });
    box(n.from, topY - 0.08, A.maxZ, n.to, topY, backZ, creamMat, { collide: false, name: 'atrium_niche_soffit' });
    box(n.from, sillY + 0.08, backZ - 0.08, n.to, topY - 0.08, backZ, plumMat, { collide: false, name: 'atrium_niche_back' });
    box(n.from, sillY + 0.08, A.maxZ, n.from + 0.08, topY - 0.08, backZ - 0.08, creamMat, { collide: false, name: 'atrium_niche_side' });
    box(n.to - 0.08, sillY + 0.08, A.maxZ, n.to, topY - 0.08, backZ - 0.08, creamMat, { collide: false, name: 'atrium_niche_side' });
    // Stepped perimeter brass surround frame proud of the north wall
    box(n.from - 0.08, sillY - 0.08, A.maxZ - 0.09, n.to + 0.08, sillY + 0.02, A.maxZ, brass, { collide: false, name: 'atrium_niche_frame' });
    box(n.from - 0.08, topY - 0.02, A.maxZ - 0.09, n.to + 0.08, topY + 0.08, A.maxZ, brass, { collide: false, name: 'atrium_niche_frame' });
    box(n.from - 0.08, sillY + 0.02, A.maxZ - 0.09, n.from + 0.02, topY - 0.02, A.maxZ, brass, { collide: false, name: 'atrium_niche_frame' });
    box(n.to - 0.02, sillY + 0.02, A.maxZ - 0.09, n.to + 0.08, topY - 0.02, A.maxZ, brass, { collide: false, name: 'atrium_niche_frame' });
    // Overhead recessed cove light bar inside the niche
    box(n.from + 0.16, topY - 0.12, A.maxZ + 0.14, n.to - 0.16, topY - 0.085, A.maxZ + 0.26, warmCove, { collide: false, name: 'atrium_niche_light' });
    // Sculptural 1986 gallery display pieces inside each niche
    const deckTop = sillY + 0.08;
    const midZ = A.maxZ + n.depth * 0.52;
    if (n.kind === 'gallery') {
      // Stepped display plinth + geometric sunburst sculpture & flanking ceramic urns
      box(ncx - 0.42, deckTop, midZ - 0.24, ncx + 0.42, deckTop + 0.52, midZ + 0.24, creamMat, { collide: false, name: 'atrium_niche_plinth' });
      box(ncx - 0.46, deckTop + 0.52, midZ - 0.27, ncx + 0.46, deckTop + 0.58, midZ + 0.27, brass, { collide: false, name: 'atrium_niche_plinth_cap' });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 12), accent);
      disc.rotation.x = Math.PI / 2; disc.position.set(ncx, deckTop + 1.08, midZ); disc.name = 'atrium_niche_sculpture'; kit.group.add(disc);
      box(ncx - 0.05, deckTop + 0.58, midZ - 0.05, ncx + 0.05, deckTop + 0.82, midZ + 0.05, brass, { collide: false, name: 'atrium_niche_stem' });
      for (const sx of [-0.82, 0.82]) {
        const urn = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.46, 8), idx === 0 ? mat(0x84b9a7) : mat(0xdd7e85));
        urn.position.set(ncx + sx, deckTop + 0.23, midZ + 0.05); urn.name = 'atrium_niche_urn'; kit.group.add(urn);
      }
    } else {
      // Lower showcase vitrines under SUNSET GALLERIA: stepped risers + 1986 art-deco vessels
      for (const [dx, rh, col] of [[-0.68, 0.18, 0xf3e3bf], [0, 0.30, n.accent], [0.68, 0.22, 0xdd7e85]]) {
        box(ncx + dx - 0.24, deckTop, midZ - 0.16, ncx + dx + 0.24, deckTop + rh, midZ + 0.16, creamMat, { collide: false, name: 'atrium_niche_riser' });
        const obj = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.28, 8), mat(col));
        obj.position.set(ncx + dx, deckTop + rh + 0.14, midZ); obj.name = 'atrium_niche_vessel'; kit.group.add(obj);
      }
    }
    const pane = new THREE.PlaneGeometry(nw - 0.06, topY - sillY - 0.06);
    pane.rotateY(Math.PI);
    pane.translate(ncx, (sillY + topY) / 2, A.maxZ - 0.015);
    nicheGlassGeos.push(pane);
  }
  const nicheGlass = new THREE.Mesh(
    mergeGeometries(nicheGlassGeos, false),
    mat(0xb6d8dd, { transparent: true, opacity: ATRIUM_DRESSING.shopInterior.glassOpacity,
      roughness: .12, metalness: .12, depthWrite: false, side: THREE.DoubleSide }),
  );
  nicheGlassGeos.forEach((g) => g.dispose());
  nicheGlass.name = 'atrium_north_niche_glass';
  kit.group.add(nicheGlass);

  // Coral stripe + purple skirting on both floors (2 cm proud of the walls), split round openings & pilasters
  const stripe = mat(STRIPE);
  const skirting = mat(TRIM);
  const trims = (floorY: number, gaps: { from: number; to: number }[]) => {
    const pieces = (start: number, end: number, openings: { from: number; to: number }[]): [number, number][] => {
      const runs: [number, number][] = []; let from = start;
      for (const g of [...openings].sort((a, b) => a.from - b.from)) {
        if (g.from > from) runs.push([from, g.from]); from = Math.max(from, g.to);
      }
      if (from < end) runs.push([from, end]); return runs;
    };
    const upper = floorY > 0;
    const northGaps = upper
      ? [...upperNorthNiches.map((n) => ({ from: n.from - 0.09, to: n.to + 0.09 })),
        ...northPilasters.map((px) => ({ from: px - 0.18, to: px + 0.18 }))]
      : atriumShopOpenings(layout, 'north', false);
    const runs = [
      ...pieces(A.minX, A.maxX, northGaps).map(([a, b]) => [a, A.maxZ - .02, b, A.maxZ]),
      ...pieces(A.minZ, A.maxZ, atriumShopOpenings(layout, 'west', upper)).map(([a, b]) => [A.minX, a, A.minX + .02, b]),
      ...pieces(A.minZ, A.maxZ, atriumShopOpenings(layout, 'east', upper)).map(([a, b]) => [A.maxX - .02, a, A.maxX, b]),
      ...pieces(A.minX, A.maxX, gaps).map(([a, b]) => [a, A.minZ, b, A.minZ + .02]),
    ];
    for (const [x0, z0, x1, z1] of runs) {
      box(x0, floorY + 1.05, z0, x1, floorY + 1.2, z1, stripe, { collide: false });
      box(x0, floorY + (floorY > 0 ? 0.012 : 0), z0, x1, floorY + 0.12, z1, skirting, { collide: false });
    }
  };
  trims(0, groundOpenings);
  trims(upperY, [{ from: link.from - 0.48, to: link.to + 0.48 }]);

  // Upper-south Promenade shutter: deeper architectural portal surround (fluted pilasters, soffit reveal, moulded header).
  const portalMidX = (link.from + link.to) / 2;
  const portalTopY = upperY + link.height;
  for (const [side, px0, px1] of [[-1, link.from - 0.44, link.from - 0.10], [1, link.to + 0.10, link.to + 0.44]]) {
    const pcx = (px0 + px1) / 2;
    box(px0 - 0.03, upperY + 0.012, A.minZ, px1 + 0.03, upperY + 0.26, A.minZ + 0.28, plumMat, { collide: false, name: 'promenade_portal_plinth' });
    box(px0, upperY + 0.26, A.minZ, px1, roofY - 0.34, A.minZ + 0.24, creamMat, { collide: false, name: 'promenade_portal_pilaster' });
    for (const dx of [-0.07, 0.07]) {
      box(pcx + dx - 0.018, upperY + 0.36, A.minZ + 0.24, pcx + dx + 0.018, roofY - 0.44, A.minZ + 0.262, brass, { collide: false, name: 'promenade_portal_flute' });
    }
    box(px0 - 0.04, roofY - 0.34, A.minZ, px1 + 0.04, roofY - 0.18, A.minZ + 0.30, brass, { collide: false, name: 'promenade_portal_capital' });
    // Deep jamb reveal stepping in toward the shutter opening (clear of shutter tracks at z <= A.minZ + 0.085)
    const j0 = side < 0 ? px1 : link.to, j1 = side < 0 ? link.from : px0;
    box(j0, upperY + 0.012, A.minZ + 0.10, j1, portalTopY, A.minZ + 0.22, plumMat, { collide: false, name: 'promenade_portal_reveal' });
  }
  // Deep soffit reveal & moulded header cornice framing the Promenade sign
  box(link.from - 0.10, portalTopY, A.minZ + 0.10, link.to + 0.10, portalTopY + 0.13, A.minZ + 0.23, plumMat, { collide: false, name: 'promenade_portal_soffit' });
  box(link.from - 0.10, roofY - 0.34, A.minZ, link.to + 0.10, roofY - 0.26, A.minZ + 0.29, brass, { collide: false, name: 'promenade_portal_trim' });
  box(link.from - 0.50, roofY - 0.18, A.minZ, link.to + 0.50, roofY - 0.02, A.minZ + 0.33, creamMat, { collide: false, name: 'promenade_portal_crown' });

  // The skylight: glowing sky plane recessed upward into a stepped architectural coffer/lightwell
  // with perimeter cornice, stepped soffits, primary roof beams, and a finer secondary aluminum mullion grid + cross-bracing.
  const glow = mat(0xffc58a, { emissive: 0xffa24d, emissiveIntensity: 1.25, roughness: 0.3 });
  glow.userData.animated = true; // (the dusk recolours it: maps/mall/mall.js setDusk; batching must keep this material)
  const skyY0 = roofY + 0.16, skyY1 = roofY + 0.22; // 0.61 m above the coffer cornice lip at roofY - 0.39
  box(skylightHole.minX, skyY0, skylightHole.minZ, skylightHole.maxX, skyY1, skylightHole.maxZ, glow, { collide: false, name: 'atrium_skylight' });
  const cofferRing = (in0: number, in1: number, y0: number, y1: number, material: THREE.Material, name: string) => {
    const x0 = V.minX + in0, x1 = V.maxX - in0, z0 = V.minZ + in0, z1 = V.maxZ - in0;
    const ix0 = V.minX + in1, ix1 = V.maxX - in1, iz0 = V.minZ + in1, iz1 = V.maxZ - in1;
    box(x0, y0, z0, x1, y1, iz0, material, { collide: false, name });
    box(x0, y0, iz1, x1, y1, z1, material, { collide: false, name });
    box(x0, y0, iz0, ix0, y1, iz1, material, { collide: false, name });
    box(ix1, y0, iz0, x1, y1, iz1, material, { collide: false, name });
  };
  // Stepped perimeter cornice + rising lightwell soffits (keeping y >= 9.55 so stranded_balloon at y <= 9.54 stays clear)
  cofferRing(-0.22, 0.04, roofY - 0.35, roofY - 0.27, creamMat, 'atrium_skylight_cornice');
  cofferRing(0.04, 0.14, roofY - 0.27, roofY - 0.17, brass, 'atrium_skylight_trim');
  cofferRing(0.14, 0.26, roofY - 0.21, roofY + 0.02, creamMat, 'atrium_skylight_soffit');
  cofferRing(0.26, 0.355, roofY - 0.06, skyY0, mat(0xf6e7d2), 'atrium_skylight_well');
  const beam = mat(COLORS.pillar);
  for (let i = 0; i <= 3; i++) {
    const x = V.minX + ((V.maxX - V.minX) * i) / 3;
    box(x - 0.15, roofY - 0.25, A.minZ, x + 0.15, roofY, A.maxZ, beam, { collide: false });
  }
  box(A.minX, roofY - 0.25, cz - 0.15, A.maxX, roofY, cz + 0.15, beam, { collide: false });
  // Secondary grid of aluminum mullions & diagonal cross-bracing nestled inside the lightwell
  const mMinX = skylightHole.minX, mMaxX = skylightHole.maxX, mMinZ = skylightHole.minZ, mMaxZ = skylightHole.maxZ;
  const mY0 = roofY + 0.04, mY1 = roofY + 0.13;
  for (let i = 1; i < 6; i++) {
    const mx = mMinX + ((mMaxX - mMinX) * i) / 6;
    box(mx - 0.03, mY0, mMinZ, mx + 0.03, mY1, mMaxZ, chrome, { collide: false, name: 'atrium_skylight_mullion' });
  }
  for (let i = 1; i < 6; i++) {
    const mz = mMinZ + ((mMaxZ - mMinZ) * i) / 6;
    box(mMinX, mY0 + 0.02, mz - 0.03, mMaxX, mY1, mz + 0.03, chrome, { collide: false, name: 'atrium_skylight_mullion' });
  }
  // Diagonal cross-bracing tension rods spanning the 6 main bays
  const bayW = (mMaxX - mMinX) / 3, bayD = (mMaxZ - mMinZ) / 2;
  const braceLen = Math.hypot(bayW, bayD), braceAng = Math.atan2(bayW, bayD);
  for (let bx = 0; bx < 3; bx++) for (let bz = 0; bz < 2; bz++) {
    const bcx = mMinX + (bx + 0.5) * bayW, bcz = mMinZ + (bz + 0.5) * bayD;
    for (const dir of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.026, braceLen - 0.2), chrome);
      rod.position.set(bcx, roofY + 0.02, bcz);
      rod.rotation.y = dir * braceAng;
      rod.name = 'atrium_skylight_brace';
      kit.group.add(rod);
    }
  }
  const shafts = buildSunShafts();

  // Light panels under the ring, lighting the arcade
  for (const [x, z] of [[cx - 6, A.minZ + d / 2], [cx + 6, A.minZ + d / 2], [cx - 6, A.maxZ - d / 2], [cx + 6, A.maxZ - d / 2],
    [A.minX + d / 2, cz], [A.maxX - d / 2, cz - 6]]) {
    const alongX = Math.abs(z - cz) > 1;
    const [hx, hz] = alongX ? [1.2, 0.5] : [0.5, 1.2];
    props.lightPanel(x - hx, z - hz, x + hx, z + hz, upperY - 0.3);
  }

  // --- The fountain: hollowed stone basin with recessed tiled floor (y 0.60), water at y 0.98, submerged drain grate &
  //     underwater rim lights, recessed exterior coffers + pilasters + bullnose coping, hollowed bowls & curved water curtains.
  const F = layout.fountain;
  const fx = F.x ?? cx;
  const fz = F.z ?? cz;
  const r = F.half;
  kit.addCollider(fx - r, 0, fz - r, fx + r, 2.2, fz + r); // (outer collider unchanged: out of reach even jumping off a bench)
  const stone = mat(STONE);
  const cofferStone = mat(0xc3b8a5);
  const copingStone = mat(0xe9dfcc);
  const basinTile = mat(0x3b7f93);
  const basinWallTile = mat(0x4a8fa2);
  const underwaterGlow = mat(0xbfe9ff, { emissive: 0x7ce4ff, emissiveIntensity: 1.0, roughness: 0.3 });
  const wt = 0.36; // perimeter wall thickness
  const ir = r - wt; // inner basin half-width (2.24 m)
  // Solid lower pedestal plinth under the recessed basin floor + stepped outer base skirt
  box(fx - r - 0.04, 0, fz - r - 0.04, fx + r + 0.04, 0.14, fz + r + 0.04, stone, { collide: false, name: 'atrium_fountain_base' });
  box(fx - ir, 0.14, fz - ir, fx + ir, 0.58, fz + ir, stone, { collide: false, name: 'atrium_fountain' });
  // Recessed tiled basin floor at y = 0.60 + subtle dark grout strips
  box(fx - ir, 0.58, fz - ir, fx + ir, 0.60, fz + ir, basinTile, { collide: false, name: 'atrium_fountain_basin_floor' });
  for (const offset of [-1.45, -0.72, 0.72, 1.45]) {
    box(fx - ir + 0.02, 0.60, fz + offset - 0.012, fx + ir - 0.02, 0.607, fz + offset + 0.012, darkMat, { collide: false, name: 'atrium_basin_grout' });
    box(fx + offset - 0.012, 0.60, fz - ir + 0.02, fx + offset + 0.012, 0.607, fz + ir - 0.02, darkMat, { collide: false, name: 'atrium_basin_grout' });
  }
  // 4 hollow perimeter basin walls (recessed 6 cm from outer pilasters to form real 3D coffers!)
  const outerWall = r - 0.06; // 2.54 m
  box(fx - outerWall, 0.14, fz - outerWall, fx + outerWall, 0.94, fz - ir, cofferStone, { collide: false, name: 'atrium_fountain_wall' });
  box(fx - outerWall, 0.14, fz + ir, fx + outerWall, 0.94, fz + outerWall, cofferStone, { collide: false, name: 'atrium_fountain_wall' });
  box(fx - outerWall, 0.14, fz - ir, fx - ir, 0.94, fz + ir, cofferStone, { collide: false, name: 'atrium_fountain_wall' });
  box(fx + ir, 0.14, fz - ir, fx + outerWall, 0.94, fz + ir, cofferStone, { collide: false, name: 'atrium_fountain_wall' });
  // Inner ceramic tile lining inside the hollow basin walls (y = 0.60..0.94)
  box(fx - ir, 0.60, fz - ir, fx + ir, 0.94, fz - ir + 0.025, basinWallTile, { collide: false, name: 'atrium_fountain_inner_tile' });
  box(fx - ir, 0.60, fz + ir - 0.025, fx + ir, 0.94, fz + ir, basinWallTile, { collide: false, name: 'atrium_fountain_inner_tile' });
  box(fx - ir, 0.60, fz - ir + 0.025, fx - ir + 0.025, 0.94, fz + ir - 0.025, basinWallTile, { collide: false, name: 'atrium_fountain_inner_tile' });
  box(fx + ir - 0.025, 0.60, fz - ir + 0.025, fx + ir, 0.94, fz + ir - 0.025, basinWallTile, { collide: false, name: 'atrium_fountain_inner_tile' });
  // Exterior architectural pilasters + top/bottom coffer rails proud to ±r (creating 5 recessed coffers per side)
  for (const [y0, y1] of [[0.14, 0.24], [0.84, 0.94]]) {
    box(fx - r, y0, fz - r, fx + r, y1, fz - outerWall, stone, { collide: false, name: 'atrium_fountain_rail' });
    box(fx - r, y0, fz + outerWall, fx + r, y1, fz + r, stone, { collide: false, name: 'atrium_fountain_rail' });
    box(fx - r, y0, fz - outerWall, fx - outerWall, y1, fz + outerWall, stone, { collide: false, name: 'atrium_fountain_rail' });
    box(fx + outerWall, y0, fz - outerWall, fx + r, y1, fz + outerWall, stone, { collide: false, name: 'atrium_fountain_rail' });
  }
  for (const side of [-1, 1]) {
    const z0 = side < 0 ? fz - r : fz + outerWall, z1 = side < 0 ? fz - outerWall : fz + r;
    const x0 = side < 0 ? fx - r : fx + outerWall, x1 = side < 0 ? fx - outerWall : fx + r;
    for (const off of [-2.48, -1.49, -0.50, 0.50, 1.49, 2.48]) {
      box(fx + off - 0.09, 0.24, z0, fx + off + 0.09, 0.84, z1, stone, { collide: false, name: 'atrium_fountain_pilaster' });
      box(x0, 0.24, fz + off - 0.09, x1, 0.84, fz + off + 0.09, stone, { collide: false, name: 'atrium_fountain_pilaster' });
    }
  }
  // Stepped bullnose coping rim (4 hollow perimeter bars — center stays open!)
  const copingBars = (outR: number, inR: number, y0: number, y1: number, material: THREE.Material, name: string) => {
    box(fx - outR, y0, fz - outR, fx + outR, y1, fz - inR, material, { collide: false, name });
    box(fx - outR, y0, fz + inR, fx + outR, y1, fz + outR, material, { collide: false, name });
    box(fx - outR, y0, fz - inR, fx - inR, y1, fz + inR, material, { collide: false, name });
    box(fx + inR, y0, fz - inR, fx + outR, y1, fz + inR, material, { collide: false, name });
  };
  copingBars(r + 0.04, ir - 0.03, 0.94, 0.99, stone, 'atrium_fountain_coping_lower');
  copingBars(r + 0.075, ir - 0.05, 0.99, 1.05, copingStone, 'atrium_fountain_coping');
  // Submerged brass drain grate on the recessed basin floor (y = 0.60)
  const drainX = fx + 1.25, drainZ = fz - 1.25;
  box(drainX - 0.22, 0.60, drainZ - 0.22, drainX + 0.22, 0.625, drainZ + 0.22, darkMat, { collide: false, name: 'atrium_fountain_drain' });
  for (let i = -2; i <= 2; i++) {
    box(drainX - 0.19, 0.625, drainZ + i * 0.07 - 0.015, drainX + 0.19, 0.635, drainZ + i * 0.07 + 0.015, brass, { collide: false, name: 'atrium_fountain_grate' });
  }
  // 8 underwater rim lights recessed along the 4 inner basin walls (below water surface y = 0.98)
  for (const side of [-1, 1]) for (const off of [-1.05, 1.05]) {
    const lz = fz + side * (ir - 0.055), lx = fx + side * (ir - 0.055);
    box(fx + off - 0.12, 0.72, lz - 0.03, fx + off + 0.12, 0.84, lz + 0.03, darkMat, { collide: false, name: 'atrium_fountain_light_housing' });
    box(fx + off - 0.09, 0.745, lz - side * 0.035 - 0.01, fx + off + 0.09, 0.815, lz - side * 0.035 + 0.01, underwaterGlow, { collide: false, name: 'atrium_fountain_underwater_light' });
    box(lx - 0.03, 0.72, fz + off - 0.12, lx + 0.03, 0.84, fz + off + 0.12, darkMat, { collide: false, name: 'atrium_fountain_light_housing' });
    box(lx - side * 0.035 - 0.01, 0.745, fz + off - 0.09, lx - side * 0.035 + 0.01, 0.815, fz + off + 0.09, underwaterGlow, { collide: false, name: 'atrium_fountain_underwater_light' });
  }
  // Translucent water surface at y = 0.98 (recessed 7 cm below coping top 1.05, 38 cm above tiled floor 0.60)
  const water = mat(WATER, { emissive: 0x1d5f7a, emissiveIntensity: 0.4, roughness: 0.1, metalness: 0.2,
    transparent: true, opacity: atriumDetails.fountain.waterOpacity, depthWrite: false });
  box(fx - ir + 0.025, 0.96, fz - ir + 0.025, fx + ir - 0.025, 0.98, fz + ir - 0.025, water, { collide: false, name: 'atrium_water' });
  const tier = (radius: number, y0: number, y1: number, material: THREE.Material, topRadius = radius) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(topRadius, radius, y1 - y0, 12), material);
    m.position.set(fx, (y0 + y1) / 2, fz);
    kit.group.add(m);
    return m;
  };
  const hollowBowl = (points: [number, number][], yBase: number, material: THREE.Material, name: string) => {
    const lathe = new THREE.LatheGeometry(points.map(([px, py]) => new THREE.Vector2(px, py)), 14);
    const m = new THREE.Mesh(lathe, material);
    m.position.set(fx, yBase, fz);
    m.name = name;
    kit.group.add(m);
    return m;
  };
  // Stepped pedestal rising from the recessed basin floor (y = 0.60)
  tier(0.76, 0.60, 0.94, stone, 0.68);
  tier(0.56, 0.94, 2.12, stone, 0.46);
  // Hollowed lower bowl with curved outer profile, thick coping rim, and concave inner basin
  hollowBowl([
    [0.01, 0.00], [0.56, 0.00], [1.18, 0.10], [1.44, 0.26], [1.46, 0.36],
    [1.36, 0.39], [1.28, 0.35], [1.22, 0.20], [0.50, 0.14], [0.01, 0.14],
  ], 2.10, stone, 'atrium_fountain_lower_bowl');
  tier(1.24, 2.38, 2.41, water, 1.24);
  // Upper stem + hollowed upper bowl + brass finial nozzle
  tier(0.34, 2.30, 2.98, stone, 0.26);
  hollowBowl([
    [0.01, 0.00], [0.28, 0.00], [0.60, 0.08], [0.74, 0.22], [0.74, 0.29],
    [0.66, 0.31], [0.60, 0.27], [0.54, 0.14], [0.20, 0.11], [0.01, 0.11],
  ], 2.95, stone, 'atrium_fountain_upper_bowl');
  tier(0.60, 3.16, 3.19, water, 0.60);
  tier(0.11, 3.18, 3.32, brass, 0.07);
  // Curved/layered falling water curtains + central jet (merged into one shared spray mesh!)
  const spray = mat(0xbfe9ff, { transparent: true, opacity: 0.45, depthWrite: false, emissive: 0x4aa8d0, emissiveIntensity: 0.3, side: THREE.DoubleSide });
  const sprayGeos: THREE.BufferGeometry[] = [];
  const jetGeo = new THREE.CylinderGeometry(0.06, 0.13, 0.52, 8);
  jetGeo.translate(fx, 3.52, fz);
  sprayGeos.push(jetGeo);
  // Upper-to-lower bowl parabolic water veil
  const upperVeil = new THREE.LatheGeometry([
    new THREE.Vector2(0.71, 3.21), new THREE.Vector2(0.80, 3.04),
    new THREE.Vector2(0.87, 2.75), new THREE.Vector2(0.92, 2.40),
  ], 14);
  upperVeil.translate(fx, 0, fz);
  sprayGeos.push(upperVeil);
  // Lower-to-basin curved parabolic inner curtain + 4 fuller cardinal overflow cascades
  const lowerVeil = new THREE.LatheGeometry([
    new THREE.Vector2(1.42, 2.44), new THREE.Vector2(1.52, 2.16),
    new THREE.Vector2(1.60, 1.62), new THREE.Vector2(1.66, 0.98),
  ], 16);
  lowerVeil.translate(fx, 0, fz);
  sprayGeos.push(lowerVeil);
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const cascade = new THREE.LatheGeometry([
      new THREE.Vector2(1.44, 2.45), new THREE.Vector2(1.58, 2.14),
      new THREE.Vector2(1.68, 1.58), new THREE.Vector2(1.74, 0.98),
    ], 4, ang - 0.24, 0.48);
    cascade.translate(fx, 0, fz);
    sprayGeos.push(cascade);
  }
  const sprayMesh = new THREE.Mesh(mergeGeometries(sprayGeos.map((g) => (g.index ? g.toNonIndexed() : g)), false), spray);
  sprayGeos.forEach((g) => g.dispose());
  sprayMesh.name = 'atrium_fountain_curtains';
  kit.group.add(sprayMesh);
  // Splash foam rings at the base of both water curtains (merged into one mesh)
  const foamMat = mat(0xeaf8ff, { transparent: true, opacity: 0.62, depthWrite: false, emissive: 0x8ad8f0, emissiveIntensity: 0.35 });
  const foamGeos: THREE.BufferGeometry[] = [];
  for (const [rad, yPos, tube] of [[1.68, 0.988, 0.055], [0.92, 2.415, 0.038]]) {
    const ring = new THREE.TorusGeometry(rad, tube, 5, 18);
    ring.rotateX(Math.PI / 2);
    ring.scale(1, 0.35, 1);
    ring.translate(fx, yPos, fz);
    foamGeos.push(ring.toNonIndexed());
    ring.dispose();
  }
  const foamMesh = new THREE.Mesh(mergeGeometries(foamGeos, false), foamMat);
  foamGeos.forEach((g) => g.dispose());
  foamMesh.name = 'atrium_fountain_foam';
  kit.group.add(foamMesh);

  const guard = mat(COLORS.balustradeGlass, { transparent: true, opacity: 0.25, roughness: 0.1, depthWrite: false });
  for (const [x0, z0, x1, z1] of [[fx - r, fz - r, fx + r, fz - r + 0.04], [fx - r, fz + r - 0.04, fx + r, fz + r],
    [fx - r, fz - r, fx - r + 0.04, fz + r], [fx + r - 0.04, fz - r, fx + r, fz + r]]) {
    box(x0, 1.05, z0, x1, 2.15, z1, guard, { collide: false });
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // brass posts at the corners, a rail along the top
    box(fx + sx * r - 0.05, 1.05, fz + sz * r - 0.05, fx + sx * r + 0.05, 2.2, fz + sz * r + 0.05, brass, { collide: false });
  }
  for (const [x0, z0, x1, z1] of [[fx - r, fz - r - 0.03, fx + r, fz - r + 0.03], [fx - r, fz + r - 0.03, fx + r, fz + r + 0.03],
    [fx - r - 0.03, fz - r, fx - r + 0.03, fz + r], [fx + r - 0.03, fz - r, fx + r + 0.03, fz + r]]) {
    box(x0, 2.15, z0, x1, 2.2, z1, brass, { collide: false });
  }
  sign('Please do not feed the fountain', {
    x: fx, y: 0.55, z: fz - r - 0.06, width: 2.6, height: 0.3, facing: -1, background: '#3b2f44', color: '#ffd9a8', style: 'service', font: 'official',
  });

  // --- Kiosks (solid up to their canopy: nobody stands on the counter), planters, benches round the fountain -----------------------
  for (const k of layout.kiosks) {
    const hw = 0.9;
    const hd = 0.6;
    const kMat = mat(k.color);
    kit.addCollider(k.x - hw, 0, k.z - hd, k.x + hw, 2.55, k.z + hd);
    // Recessed dark toe-kick plinth
    box(k.x - hw + 0.07, 0, k.z - hd + 0.07, k.x + hw - 0.07, 0.11, k.z + hd - 0.07, darkMat, { collide: false, name: 'atrium_kiosk_toekick' });
    // Recessed main cabinet core (2 cm inset from corner posts & rails, 1 cm clear vertically of toe-kick/countertop)
    box(k.x - hw + 0.02, 0.12, k.z - hd + 0.02, k.x + hw - 0.02, 1.04, k.z + hd - 0.02, kMat, { collide: false, name: 'atrium_kiosk' });
    // Corner moulding posts + horizontal top/bottom base rails
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = k.x + sx * (hw - 0.045), pz = k.z + sz * (hd - 0.045);
      box(px - 0.045, 0.11, pz - 0.045, px + 0.045, 1.05, pz + 0.045, creamMat, { collide: false, name: 'atrium_kiosk_post' });
    }
    for (const [ry0, ry1] of [[0.11, 0.18], [0.97, 1.05]]) {
      box(k.x - hw + 0.09, ry0, k.z - hd, k.x + hw - 0.09, ry1, k.z - hd + 0.02, creamMat, { collide: false, name: 'atrium_kiosk_rail' });
      box(k.x - hw + 0.09, ry0, k.z + hd - 0.02, k.x + hw - 0.09, ry1, k.z + hd, creamMat, { collide: false, name: 'atrium_kiosk_rail' });
      box(k.x - hw, ry0, k.z - hd + 0.09, k.x - hw + 0.02, ry1, k.z + hd - 0.09, creamMat, { collide: false, name: 'atrium_kiosk_rail' });
      box(k.x + hw - 0.02, ry0, k.z - hd + 0.09, k.x + hw, ry1, k.z + hd - 0.09, creamMat, { collide: false, name: 'atrium_kiosk_rail' });
    }
    // Framed slatwall ribs on front/back (leaving -z sign zone y = 0.50..0.78 clean) + side vitrine panel trims
    for (const sy of [0.27, 0.38, 0.87]) {
      box(k.x - hw + 0.11, sy, k.z - hd, k.x + hw - 0.11, sy + 0.024, k.z - hd + 0.02, brass, { collide: false, name: 'atrium_kiosk_slat' });
      box(k.x - hw + 0.11, sy, k.z + hd - 0.02, k.x + hw - 0.11, sy + 0.024, k.z + hd, brass, { collide: false, name: 'atrium_kiosk_slat' });
    }
    for (const sy of [0.51, 0.63, 0.75]) {
      box(k.x - hw + 0.11, sy, k.z + hd - 0.02, k.x + hw - 0.11, sy + 0.024, k.z + hd, brass, { collide: false, name: 'atrium_kiosk_slat' });
    }
    for (const sx of [-1, 1]) {
      const ex0 = sx < 0 ? k.x - hw : k.x + hw - 0.02, ex1 = sx < 0 ? k.x - hw + 0.02 : k.x + hw;
      for (const sz of [-0.36, 0.36]) box(ex0, 0.24, k.z + sz - 0.02, ex1, 0.91, k.z + sz + 0.02, brass, { collide: false, name: 'atrium_kiosk_panel_trim' });
      for (const sy of [0.24, 0.89]) box(ex0, sy, k.z - 0.34, ex1, sy + 0.024, k.z + 0.34, brass, { collide: false, name: 'atrium_kiosk_panel_trim' });
    }
    // Countertop with overhanging brass lip
    box(k.x - hw - 0.05, 1.05, k.z - hd - 0.05, k.x + hw + 0.05, 1.12, k.z + hd + 0.05, mat(COLORS.deskTop), { collide: false });
    box(k.x - hw - 0.06, 1.08, k.z - hd - 0.06, k.x + hw + 0.06, 1.105, k.z + hd + 0.06, brass, { collide: false, name: 'atrium_kiosk_counter_trim' });
    // Canopy corner columns with base collars & upper brackets
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cxp = k.x + sx * hw, czp = k.z + sz * hd;
      box(cxp - 0.055, 1.12, czp - 0.055, cxp + 0.055, 1.18, czp + 0.055, brass, { collide: false, name: 'atrium_kiosk_collar' });
      box(cxp - 0.04, 1.18, czp - 0.04, cxp + 0.04, 2.34, czp + 0.04, chrome, { collide: false });
      box(cxp - 0.06, 2.34, czp - 0.06, cxp + 0.06, 2.40, czp + 0.06, brass, { collide: false, name: 'atrium_kiosk_capital' });
    }
    // Coffered canopy fascia + recessed illuminated soffit underside
    box(k.x - hw - 0.25, 2.40, k.z - hd - 0.25, k.x + hw + 0.25, 2.50, k.z - hd - 0.11, kMat, { collide: false, name: 'atrium_kiosk_fascia' });
    box(k.x - hw - 0.25, 2.40, k.z + hd + 0.11, k.x + hw + 0.25, 2.50, k.z + hd + 0.25, kMat, { collide: false, name: 'atrium_kiosk_fascia' });
    box(k.x - hw - 0.25, 2.40, k.z - hd - 0.11, k.x - hw - 0.11, 2.50, k.z + hd + 0.11, kMat, { collide: false, name: 'atrium_kiosk_fascia' });
    box(k.x + hw + 0.11, 2.40, k.z - hd - 0.11, k.x + hw + 0.25, 2.50, k.z + hd + 0.11, kMat, { collide: false, name: 'atrium_kiosk_fascia' });
    box(k.x - hw - 0.27, 2.50, k.z - hd - 0.27, k.x + hw + 0.27, 2.56, k.z + hd + 0.27, creamMat, { collide: false, name: 'atrium_kiosk_canopy_crown' });
    box(k.x - hw - 0.11, 2.45, k.z - hd - 0.11, k.x + hw + 0.11, 2.50, k.z + hd + 0.11, warmCove, { collide: false, name: 'atrium_kiosk_soffit_light' });
    // Real 0.14 m-deep 3D lightbox header cabinet with metallic bezel surround (no 1 cm backing box!)
    box(k.x - 0.97, 2.56, k.z - 0.07, k.x + 0.97, 2.98, k.z + 0.07, darkMat, { collide: false, name: 'atrium_kiosk_lightbox' });
    box(k.x - 1.00, 2.56, k.z - 0.088, k.x + 1.00, 2.60, k.z + 0.088, brass, { collide: false, name: 'atrium_kiosk_lightbox_trim' });
    box(k.x - 1.00, 2.94, k.z - 0.088, k.x + 1.00, 2.99, k.z + 0.088, brass, { collide: false, name: 'atrium_kiosk_lightbox_trim' });
    for (const sx of [-1, 1]) {
      const lx0 = sx < 0 ? k.x - 1.00 : k.x + 0.95, lx1 = sx < 0 ? k.x - 0.95 : k.x + 1.00;
      box(lx0, 2.60, k.z - 0.088, lx1, 2.94, k.z + 0.088, brass, { collide: false, name: 'atrium_kiosk_lightbox_trim' });
    }
    for (const facing of [1, -1] as const) {
      sign(k.name, {
        x: k.x, y: 2.77, z: k.z + facing * 0.078, width: 1.88, height: 0.34, facing, background: '#1f1a24', color: k.signColor,
      });
    }
  }
  // Tall trees: the court is open to the skylight, so the canopy sits above the kiosk signs instead of in front of them.
  for (const [x, z] of layout.planters) props.planter(x - 0.7, z - 0.7, x + 0.7, z + 0.7, { tree: 'tall' });
  for (const [x0, z0, x1, z1] of layout.benches) props.bench(x0, z0, x1, z1);
  // The south wall (shared with the hallway): murals above the doors, seats and a planter under them (config/atrium.js).
  buildAtriumMurals({ kit, layout });
  for (const [x0, z0, x1, z1] of ATRIUM_DRESSING.southWall.benches) props.bench(x0, z0, x1, z1);
  for (const [x0, z0, x1, z1] of ATRIUM_DRESSING.southWall.planters) props.planter(x0, z0, x1, z1, { tree: true });

  // --- Signs ---------------------------------------------------------------------------------------------------------------------
  // (The room's own name, SUNSET GALLERIA between the two suns on the north upper wall, is neon: zoneLooks.js buildAtriumLook.)
  sign('THE GRAND ATRIUM', {
    x: cx, y: 4.3, z: A.maxZ - 0.02, width: 6, height: 0.8, facing: -1, background: '#3b2f44', color: '#ffd23f', style: 'ovalPlaque', font: 'hoffmanBrand',
  });
  sign('Promenade · Level 2', {
    x: portalMidX, y: portalTopY + 0.35, z: A.minZ + 0.24, width: 2.8, height: 0.4, facing: 1,
    background: '#1d1626', color: '#ffd23f', style: 'wayfinding', font: 'wayfinding',
  }).name = 'sign_atrium_promenade';
  box(portalMidX - 1.46, portalTopY + 0.13, A.minZ + 0.10,
    portalMidX + 1.46, portalTopY + 0.57, A.minZ + 0.225,
    mat(0x1d1626), { collide: false, name: 'promenade_sign_mount' });

  // --- Boarded vents (zombie spawns): on the ground floor, and one on the ring --------------------------------------------------
  const spawns = [];
  const plank = mat(COLORS.plank);
  for (const v of layout.vents) {
    const alongX = v.wall === 'north' || v.wall === 'south';
    const wallAt = { north: A.maxZ, south: A.minZ, west: A.minX, east: A.maxX }[v.wall];
    const facing = v.wall === 'north' || v.wall === 'east' ? -1 : 1;
    const y = v.upper ? upperY : 0;
    if (!v.upper) props.boardedVent({ along: alongX ? 'x' : 'z', center: v.at, wallAt, facing });
    else {
      for (const h of [0.45, 0.8, 1.15]) {
        const [a, b] = [wallAt, wallAt + facing * 0.06].sort((p, q) => p - q);
        if (alongX) box(v.at - 0.7, y + h, a, v.at + 0.7, y + h + 0.2, b, plank, { collide: false });
        else box(a, y + h, v.at - 0.7, b, y + h + 0.2, v.at + 0.7, plank, { collide: false });
      }
    }
    const inset = 0.8;
    spawns.push({
      name: `spawn_atrium_${v.id}`, zone: 'atrium',
      position: alongX ? new THREE.Vector3(v.at, y, wallAt + facing * inset) : new THREE.Vector3(wallAt + facing * inset, y, v.at),
    });
  }

  const details = buildAtriumDetails(kit, layout, upperY);
  // Sun shafts: tall additive planes from the skylight to the court, leaning west, one merged mesh (one draw call).
  function buildSunShafts() {
    const S = atriumDetails.sunShafts;
    const canvas = document.createElement('canvas');
    canvas.width = 4; canvas.height = 128;
    const c = canvas.getContext('2d')!;
    const fade = c.createLinearGradient(0, 0, 0, 128); // bright under the skylight, gone by the floor
    fade.addColorStop(0, 'rgba(255,255,255,0.9)'); fade.addColorStop(0.6, 'rgba(255,255,255,0.35)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = fade; c.fillRect(0, 0, 4, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const height = roofY - 0.3;
    const planes: THREE.BufferGeometry[] = [];
    for (const [x, z] of S.at) for (const turn of [0, Math.PI / 2]) { // two crossed planes per shaft: a volume from any side
      const p = new THREE.PlaneGeometry(S.width, height);
      p.rotateY(turn);
      const pos = p.attributes.position;
      for (let i = 0; i < pos.count; i++) { // lean the top towards the east: the light falls from the east, westwards
        const yy = pos.getY(i) + height / 2;
        pos.setX(i, pos.getX(i) + yy * S.lean);
        pos.setY(i, yy);
      }
      p.translate(x, 0, z);
      planes.push(p);
    }
    const geometry = mergeGeometries(planes, false);
    const material = new THREE.MeshBasicMaterial({ map: texture, color: S.color, transparent: true, opacity: S.opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'atrium_sun_shafts';
    mesh.renderOrder = 2; // (see-through, so static batching leaves it alone; no dynamic flag needed)
    kit.group.add(mesh);
    return { material, opacity: S.opacity };
  }

  return {
    skylight: glow, shafts, // (for the dusk: maps/mall/mall.js setDusk)
    update: details.update,
    reset: details.reset,
    spawns,
    lamps: [
      { x: cx, y: upperY * 0.6, z: A.minZ + d + 1 }, // over the court's south half
      { x: cx, y: upperY + 2.2, z: cz + 2 }, // up in the void, lighting both floors
    ],
    link: escalator.link,
    ramp: escalator.ramp,
    emitters: [
      { id: 'atrium_music', kind: 'music', zone: 'atrium', position: [cx, 4, cz], range: 26 },
      { id: 'atrium_hvac', kind: 'ventilation', zone: 'atrium', position: [cx, roofY - 0.5, cz], range: 14 },
      { id: 'atrium_fountain', kind: 'fountain', zone: 'atrium', position: [fx, 1.1, fz - r - .2], range: atriumDetails.fountain.soundRange },
    ],
    ambientEvents: retailUnease.sounds.map(s => ({ ...s, unsettling: true, zone: 'atrium',
      position: [s.wall === 'west' ? A.minX - .6 : A.maxX + .6, (s.upper ? upperY : 0) + s.height, A.minZ + s.at] })),
  };
}
