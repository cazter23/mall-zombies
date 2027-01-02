// =============================================================================
// LEVEL 2 (the Sunset Promenade)
// The quiet upper floor, reached by the repaired escalator. It sits on the hallway's ceiling slab (top at y 6.3), the same
// independently authored footprint (config/promenade.js): walls and a roof all round, the escalator well fenced off with glass railings,
// a two-entrance shoe-store loop plus two closed shop fronts along the north wall, a seating area and boarded vents where
// zombies get in. Everything is placed from the LAYOUT.level2 entry in mall.js. Decoration adds NO collision except what
// is named below: the perimeter, the railings round the well, the benches and the planter.
//
// buildLevelTwo({ kit, props, floorY, supportRects, hole, layout }) -> { spawns, lamps }
//   layout.atriumLink  { from, to, top }: an opening in the north wall into the Grand Atrium's upper ring (its shutter is built by mall.js)
//   layout.voids  open BALCONY holes in the floor, over the hallway (railed on all four sides): you look down into the hallway
//   layout.rect / sections   independent promenade bounds and supported floor sections
//   supportRects   existing downstairs ceilings at floorY; do not build duplicate support there
//   hole   the escalator's ceiling hole (left open in the floor)
//   spawns [{ name, zone: 'upstairs', position }] for the zombie manager (y = the floor)
//   lamps  [{ x, y, z }] where mall.js hangs the level's point lights
// =============================================================================

import * as THREE from 'three';
import { concourse } from '../../config/concourse.ts';
import { slabPiecesWithHoles, type createMapKit, type MapRect } from '../../world/mapKit.ts';
import { COLORS } from './palette.ts';
import { buildPromenadeShop, type PromenadeShopLayout } from './promenadeShop.ts';
import { buildWorkshopRoom, type WorkshopRoomLayout, type WorkshopRoomResult } from './workshopRoom.ts';
import { promenadeShopOpenings } from './promenadeStorefronts.ts';

const WALL = 0xf4dcc8; // warm peach
const STRIPE = 0xff8a5c; // sunset coral
const TRIM = 0x6b3f5e; // dusk purple

interface LevelTwoProps {
  railing(x0: number, z0: number, x1: number, z1: number, floorY: number): unknown;
  lightPanel(x0: number, z0: number, x1: number, z1: number, y: number, options?: Record<string, unknown>): unknown;
}

export interface LevelTwoExpansionConnection {
  id: string;
  wall: 'north' | 'west' | 'east';
  from: number;
  to: number;
  top: number;
  door?: string | boolean;
  label: string;
}

export interface LevelTwoLayout extends PromenadeShopLayout, WorkshopRoomLayout {
  slabThickness: number;
  floor: Parameters<ReturnType<typeof createMapKit>['tiledFloor']>[4];
  sections: (MapRect & { id: string })[];
  voids?: MapRect[];
  atriumLink?: { from: number; to: number; top: number };
  expansionConnections: LevelTwoExpansionConnection[];
  seating: {
    planterX: number;
    planterZ: number;
    landmark: { halfWidth: number; halfDepth: number; height: number };
    loungeBenches: [number, number, number, number][];
    wallBenches: [number, number][];
  };
  details: { colors: { brass: number } };
  vents: { id: string; wall: 'south' | 'north' | 'east'; at: number }[];
  lamps: { x: number; z: number }[];
}

export interface BuildLevelTwoOptions {
  kit: ReturnType<typeof createMapKit>;
  props: LevelTwoProps;
  floorY: number;
  supportRect?: MapRect;
  supportRects?: MapRect[];
  hole: MapRect;
  layout: LevelTwoLayout;
}

export interface LevelTwoResult {
  spawns: { name: string; zone: 'upstairs'; position: THREE.Vector3 }[];
  workshop: WorkshopRoomResult;
  lamps: { x: number; y: number; z: number }[];
}

export function buildLevelTwo({
  kit,
  props,
  floorY,
  supportRect,
  supportRects = supportRect ? [supportRect] : [],
  hole,
  layout,
}: BuildLevelTwoOptions): LevelTwoResult {
  const { box, mat, sign, addCollider } = kit;
  const rect = layout.rect;
  const T = layout.wallThickness;
  const top = floorY + layout.height; // underside of the roof
  const zMid = (rect.minZ + rect.maxZ) / 2;
  const y = (h: number) => floorY + h; // a height above the floor

  // --- Floor: a thin tiled skin over the slab (the slab itself is the collider), with the well left open -------------------
  const voids = layout.voids ?? [];
  // Only build structural floor where the downstairs ceiling does not already
  // support it. This avoids doubled floor faces/colliders along shared seams.
  for (const section of layout.sections) {
    for (const piece of slabPiecesWithHoles(section, supportRects)) {
      kit.slab(piece, floorY - layout.slabThickness, floorY, mat(COLORS.ceiling), { name: `level2_floor_${section.id}` });
    }
  }
  for (const section of layout.sections) for (const piece of slabPiecesWithHoles(section, [hole, ...voids])) {
    if (section.id.startsWith('workshop')) continue; // checkerboard skin belongs to the workshop
    kit.tiledFloor(piece.minX, piece.minZ, piece.maxX, piece.maxZ,
      section.id === 'shoePer' ? layout.shoeStore.floor : layout.floor, // (config/promenade.js floor)
      { top: floorY + 0.012, thickness: 0.012, collide: false });
  }

  // --- Walls and roof ----------------------------------------------------------------------------------------------------
  const wallMat = mat(WALL);
  const link = layout.atriumLink;
  const reserved = layout.expansionConnections;
  const openings = (side: 'north' | 'west' | 'east') =>
    reserved.filter(c => c.wall === side).map(c => ({ from: c.from, to: c.to, top: c.top }));
  const southShopOpenings = promenadeShopOpenings('south');
  const northShopOpenings = promenadeShopOpenings('north');
  const pretzelOpening = { from: 4.22, to: 9.78, top: 2.48 };
  const vacantOpening = { from: -17.08, to: -13.12, top: 2.48 };
  const northOpenings = [...(link ? [{ from: link.from, to: link.to, top: link.top }] : []),
    ...openings('north'), ...layout.shoeStore.entrances, ...layout.workshop.entrances, layout.workshop.window,
    ...northShopOpenings, pretzelOpening, vacantOpening];
  kit.wall({
    along: 'x', from: rect.minX - T, to: rect.maxX + T, at0: rect.maxZ, at1: rect.maxZ + T, bottom: floorY, height: layout.height,
    openings: northOpenings,
  }, wallMat, { name: 'level2_wall_north' });
  kit.wall({
    along: 'x', from: rect.minX - T, to: rect.maxX + T, at0: rect.minZ - T, at1: rect.minZ, bottom: floorY, height: layout.height,
    openings: southShopOpenings,
  }, wallMat, { name: 'level2_wall_south' });
  // Continuous sealed-glass barriers for the recessed Concourse shops (solid, non-vaultable, shots blocked).
  for (const o of southShopOpenings) {
    const b: { name?: string; vaultable?: boolean } = addCollider(o.from, floorY, rect.minZ - T, o.to, y(o.top), rect.minZ);
    b.name = 'level2_sealed_shop'; b.vaultable = false;
  }
  for (const o of northShopOpenings) {
    const b: { name?: string; vaultable?: boolean } = addCollider(o.from, floorY, rect.maxZ, o.to, y(o.top), rect.maxZ + T);
    b.name = 'level2_sealed_shop'; b.vaultable = false;
  }
  // Solid non-vaultable barriers sealing the recessed Pretzel Palace and vacant storefront bays.
  for (const [o, name] of [[pretzelOpening, 'level2_sealed_pretzel'], [vacantOpening, 'level2_sealed_vacant']] as const) {
    const b: { name?: string; vaultable?: boolean } = addCollider(o.from, floorY, rect.maxZ, o.to, y(o.top), rect.maxZ + T);
    b.name = name; b.vaultable = false;
  }
  for (const side of ['west', 'east'] as const) kit.wall({
    along: 'z', from: rect.minZ, to: rect.maxZ, at0: side === 'west' ? rect.minX - T : rect.maxX,
    at1: side === 'west' ? rect.minX : rect.maxX + T, bottom: floorY, height: layout.height, openings: openings(side),
  }, wallMat, { name: `level2_wall_${side}` });
  // Explicit removable closures, not live purchases: replacing one with a door later
  // does not require cutting a monolithic wall or moving furniture out of its approach.
  for (const c of reserved) {
    if (c.door) continue; // a connected wing owns this opening's live buyable shutter
    const north = c.wall === 'north';
    const at = north ? rect.maxZ : c.wall === 'west' ? rect.minX : rect.maxX;
    const a = c.wall === 'west' ? at - T : at;
    if (north) {
      box(c.from, floorY, at, c.to, y(c.top), at + T, mat(TRIM), { name: `level2_reserved_${c.id}` });
    } else {
      // Solid non-vaultable closure collider preserved; dressed visually as a 1986 mall construction hoarding.
      const col: { name?: string; vaultable?: boolean } = addCollider(a, floorY, c.from, a + T, y(c.top), c.to);
      col.name = `level2_reserved_${c.id}`;
      const dir = c.wall === 'west' ? 1 : -1; // direction into the Promenade
      const dx = (d0: number, d1: number): [number, number] => [Math.min(at + dir * d0, at + dir * d1), Math.max(at + dir * d0, at + dir * d1)];
      const hbox = (d0: number, h0: number, z0: number, d1: number, h1: number, z1: number, m: THREE.Material, name?: string) => {
        const [x0, x1] = dx(d0, d1);
        return box(x0, y(h0), z0, x1, y(h1), z1, m, { collide: false, ...(name ? { name } : {}) });
      };
      const trimMat = mat(TRIM);
      const plywood = mat(0xc7a372, { roughness: 0.9 });
      const batten = mat(0x9a7547, { roughness: 0.85 });
      const studDark = mat(0x232028);
      const hazardY = mat(0xf2bd2e);
      const hazardB = mat(0x232028);
      const plastic = mat(0xd8e4e8, { transparent: true, opacity: 0.28, roughness: 0.2, depthWrite: false });
      const zMidC = (c.from + c.to) / 2;
      const span = c.to - c.from;
      // Recessed architectural portal frame (jambs + head soffit, protruding 0.14 m into walkway)
      hbox(-0.04, 0, c.from - 0.12, 0.14, c.top + 0.14, c.from + 0.02, trimMat);
      hbox(-0.04, 0, c.to - 0.02, 0.14, c.top + 0.14, c.to + 0.12, trimMat);
      hbox(-0.04, c.top - 0.02, c.from, 0.14, c.top + 0.14, c.to, trimMat);
      // Dark interior cavity behind peep-window (stud wall + hanging painter's plastic sheeting)
      hbox(-T, 0, c.from, -T + 0.04, c.top, c.to, studDark, `level2_reserved_${c.id}`);
      hbox(-T + 0.04, 0, c.from, -0.06, 0.04, c.to, studDark);
      hbox(-T + 0.04, c.top - 0.04, c.from, -0.06, c.top, c.to, studDark);
      for (const sz of [zMidC - 0.48, zMidC - 0.12, zMidC + 0.24, zMidC + 0.56]) {
        hbox(-T + 0.05, 0.04, sz - 0.03, -T + 0.14, c.top - 0.04, sz + 0.03, batten);
      }
      hbox(-T + 0.16, 0.4, zMidC - 0.55, -T + 0.175, c.top - 0.15, zMidC + 0.55, plastic); // translucent drop sheet
      // Plywood hoarding panels split around the plexiglass peep-window (y: 1.28..1.72, z: zMidC +- 0.36)
      const pw0 = zMidC - 0.36, pw1 = zMidC + 0.36, py0 = 1.28, py1 = 1.72;
      hbox(-0.08, 0.34, c.from + 0.02, -0.02, py0, c.to - 0.02, plywood); // lower plywood
      hbox(-0.08, py1, c.from + 0.02, -0.02, c.top - 0.02, c.to - 0.02, plywood); // upper plywood
      hbox(-0.08, py0, c.from + 0.02, -0.02, py1, pw0, plywood); // left of peep window
      hbox(-0.08, py0, pw1, -0.02, py1, c.to - 0.02, plywood); // right of peep window
      // Vertical timber batten seams dividing the plywood sheets
      for (let i = 0; i <= 3; i++) {
        const bz = c.from + 0.06 + (i * (span - 0.12)) / 3;
        if (bz > pw0 - 0.04 && bz < pw1 + 0.04) {
          hbox(-0.02, 0.34, bz - 0.025, 0.015, py0, bz + 0.025, batten);
          hbox(-0.02, py1, bz - 0.025, 0.015, c.top - 0.02, bz + 0.025, batten);
        } else {
          hbox(-0.02, 0.34, bz - 0.025, 0.015, c.top - 0.02, bz + 0.025, batten);
        }
      }
      // Framed plexiglass peep-window
      hbox(-0.05, py0, pw0, -0.04, py1, pw1, plastic);
      hbox(-0.03, py1, pw0 - 0.04, 0.025, py1 + 0.04, pw1 + 0.04, batten);
      hbox(-0.03, py0 - 0.04, pw0 - 0.04, 0.025, py0, pw1 + 0.04, batten);
      hbox(-0.03, py0, pw0 - 0.04, 0.025, py1, pw0, batten);
      hbox(-0.03, py0, pw1, 0.025, py1, pw1 + 0.04, batten);
      // Yellow/black hazard kickboard along bottom (y: 0..0.34)
      const stripes = 8, sw = (span - 0.04) / stripes;
      for (let i = 0; i < stripes; i++) {
        const sz0 = c.from + 0.02 + i * sw;
        hbox(-0.08, 0, sz0, 0.02, 0.34, sz0 + sw, i % 2 ? hazardB : hazardY);
      }
      hbox(-0.02, 0.34, c.from + 0.02, 0.03, 0.37, c.to - 0.02, batten); // kickboard cap rail
      // Framed COMING SOON / EAST WING header board mounted cleanly proud of the hoarding
      const signW = span - 0.28, signH = 0.44, signY = 2.18;
      hbox(-0.02, signY - signH / 2 - 0.04, zMidC - signW / 2 - 0.04, 0.045, signY + signH / 2 + 0.04, zMidC + signW / 2 + 0.04, trimMat);
      sign(c.label, { x: at + dir * 0.055, y: y(signY), z: zMidC,
        width: signW, height: signH, facing: c.wall === 'west' ? 'x+' : 'x-', background: '#3b2f44', color: '#ffd9a8',
        subtext: 'COMING SOON · PARDON OUR DUST' });
    }
  }
  box(rect.minX - T, top, rect.minZ - T, rect.maxX + T, top + 0.3, rect.maxZ + T, mat(COLORS.ceiling), { name: 'level2_roof' });
  // Coral stripe + purple skirting round the inside (decoration, 2 cm proud of the wall)
  const stripe = mat(STRIPE);
  const skirting = mat(TRIM);
  const northBands = [];
  let cursor = rect.minX;
  for (const opening of [...northOpenings].sort((a, b) => a.from - b.from)) {
    if (opening.from > cursor) northBands.push([cursor, rect.maxZ - .02, opening.from, rect.maxZ]);
    cursor = opening.to;
  }
  if (cursor < rect.maxX) northBands.push([cursor, rect.maxZ - .02, rect.maxX, rect.maxZ]);
  const southBands = [];
  cursor = rect.minX;
  for (const opening of [...southShopOpenings].sort((a, b) => a.from - b.from)) {
    if (opening.from > cursor) southBands.push([cursor, rect.minZ, opening.from, rect.minZ + 0.02]);
    cursor = opening.to;
  }
  if (cursor < rect.maxX) southBands.push([cursor, rect.minZ, rect.maxX, rect.minZ + 0.02]);
  const sideBands = [];
  for (const side of ['west', 'east']) {
    let start = rect.minZ;
    const x0 = side === 'west' ? rect.minX : rect.maxX - .02;
    for (const opening of reserved.filter(c => c.wall === side).sort((a, b) => a.from - b.from)) {
      if (opening.from > start) sideBands.push([x0, start, x0 + .02, opening.from]);
      start = opening.to;
    }
    if (start < rect.maxZ) sideBands.push([x0, start, x0 + .02, rect.maxZ]);
  }
  for (const [x0, z0, x1, z1] of [
    ...northBands,
    ...southBands,
    ...sideBands, // live wing doorways must also cut the decorative stripe/skirting
  ]) {
    box(x0, y(1.05), z0, x1, y(1.2), z1, stripe, { collide: false });
    box(x0, floorY, z0, x1, y(0.12), z1, skirting, { collide: false });
  }
  // Roof beams across the walkway, warm skylight strips with coffer trim & mullion grids between them
  const beam = mat(COLORS.pillar);
  const cofferMat = mat(TRIM);
  const mullionMat = mat(COLORS.metal);
  for (let x = rect.minX + 4; x < rect.maxX; x += 8) box(x - 0.15, top - 0.2, rect.minZ, x + 0.15, top, rect.maxZ, beam, { collide: false });
  const glow = mat(0xffc58a, { emissive: 0xffa24d, emissiveIntensity: 1.2, roughness: 0.3 });
  for (let x = rect.minX + 8; x < rect.maxX; x += 8) {
    const sx0 = x - 2.2, sx1 = x + 2.2, sz0 = zMid - 1.6, sz1 = zMid + 1.6;
    box(sx0, top - 0.04, sz0, sx1, top, sz1, glow, { collide: false });
    // HVAC returns paired with the skylights. Put the speaker on the lounge side.
    for (const side of [-1, 1]) {
      const z = zMid + side * 2.06;
      box(x - .87, top - .065, z - .22, x + .87, top, z + .22, cofferMat, { collide: false, name: 'promenade_return' });
      for (const dz of [-.14, 0, .14])
        box(x - .81, top - .095, z + dz - .024, x + .81, top - .065, z + dz + .024,
          mullionMat, { collide: false, name: 'return_louver' });
    }
    if (x > 0) {
      const z = zMid - 2.06;
      box(x + 1.05, top - .11, z - .21, x + 1.47, top, z + .21, beam, { collide: false, name: 'pa_housing' });
      for (let i = 0; i < 5; i++) {
        const u = x + 1.11 + i * .07;
        box(u, top - .125, z - .15, u + .036, top - .11, z + .15, cofferMat, { collide: false, name: 'pa_grille' });
      }
    }
    // Recessed coffer perimeter trim
    box(sx0 - 0.1, top - 0.14, sz0 - 0.1, sx1 + 0.1, top, sz0, cofferMat, { collide: false });
    box(sx0 - 0.1, top - 0.14, sz1, sx1 + 0.1, top, sz1 + 0.1, cofferMat, { collide: false });
    box(sx0 - 0.1, top - 0.14, sz0, sx0, top, sz1, cofferMat, { collide: false });
    box(sx1, top - 0.14, sz0, sx1 + 0.1, top, sz1, cofferMat, { collide: false });
    // Aluminum cross-mullion grid across the glowing skylight strip
    for (const mx of [x - 0.75, x + 0.75]) box(mx - 0.025, top - 0.08, sz0, mx + 0.025, top - 0.035, sz1, mullionMat, { collide: false });
    box(sx0, top - 0.08, zMid - 0.025, sx1, top - 0.035, zMid + 0.025, mullionMat, { collide: false });
  }

  // --- Railings round the escalator well (solid to walking, not to bullets) ----------------------------------------------------
  // The well's west end is the way on and off the escalator, so it stays open; the other three sides are fenced.
  const rail = (x0: number, z0: number, x1: number, z1: number) => props.railing(x0, z0, x1, z1, floorY); // (1.5m glass: taller than a jump peaks)
  const edge = 0.12; // the rails stand on the slab, just outside the hole
  rail(hole.minX, hole.minZ - edge, hole.maxX + edge, hole.minZ); // south side
  rail(hole.minX, hole.maxZ, hole.maxX + edge, hole.maxZ + edge); // north side
  rail(hole.maxX, hole.minZ, hole.maxX + edge, hole.maxZ); // east end
  // The balcony voids over the hallway: railed all round
  for (const v of voids) {
    rail(v.minX - edge, v.minZ - edge, v.maxX + edge, v.minZ); // south
    rail(v.minX - edge, v.maxZ, v.maxX + edge, v.maxZ + edge); // north
    rail(v.minX - edge, v.minZ, v.minX, v.maxZ); // west
    rail(v.maxX, v.minZ, v.maxX + edge, v.maxZ); // east
  }

  buildPromenadeShop({ kit, floorY, rect, layout });
  const workshop = buildWorkshopRoom({ kit, props, floorY, layout });

  // --- Seating: a bench ring round a landmark (east), benches along the south wall (west) --------------------------------
  const wood = mat(COLORS.wood);
  const legs = mat(COLORS.metal);
  const bench = (x0: number, z0: number, x1: number, z1: number): void => {
    const alongX = x1 - x0 > z1 - z0;
    if (alongX) {
      for (const lx of [x0 + 0.12, x1 - 0.24]) {
        box(lx, y(0.03), z0 + 0.06, lx + 0.12, y(0.36), z1 - 0.06, legs, { collide: false });
        box(lx - 0.03, floorY, z0 + 0.03, lx + 0.15, y(0.03), z1 - 0.03, legs, { collide: false });
      }
      box(x0 + 0.08, y(0.36), z0 + 0.08, x1 - 0.08, y(0.395), z0 + 0.14, legs, { collide: false });
      box(x0 + 0.08, y(0.36), z1 - 0.14, x1 - 0.08, y(0.395), z1 - 0.08, legs, { collide: false });
      const slats = 4, gap = 0.022, slatW = ((z1 - z0) - gap * (slats - 1)) / slats;
      for (let i = 0; i < slats; i++) {
        const sz0 = z0 + i * (slatW + gap);
        box(x0, y(0.395), sz0, x1, y(0.45), sz0 + slatW, wood, { collide: false, ...(i === 0 ? { name: 'level2_bench' } : {}) });
      }
    } else {
      for (const lz of [z0 + 0.12, z1 - 0.24]) {
        box(x0 + 0.06, y(0.03), lz, x1 - 0.06, y(0.36), lz + 0.12, legs, { collide: false });
        box(x0 + 0.03, floorY, lz - 0.03, x1 - 0.03, y(0.03), lz + 0.15, legs, { collide: false });
      }
      box(x0 + 0.08, y(0.36), z0 + 0.08, x0 + 0.14, y(0.395), z1 - 0.08, legs, { collide: false });
      box(x1 - 0.14, y(0.36), z0 + 0.08, x1 - 0.08, y(0.395), z1 - 0.08, legs, { collide: false });
      const slats = 4, gap = 0.022, slatW = ((x1 - x0) - gap * (slats - 1)) / slats;
      for (let i = 0; i < slats; i++) {
        const sx0 = x0 + i * (slatW + gap);
        box(sx0, y(0.395), z0, sx0 + slatW, y(0.45), z1, wood, { collide: false, ...(i === 0 ? { name: 'level2_bench' } : {}) });
      }
    }
    addCollider(x0, floorY, z0, x1, y(0.45), z1).vaultable = true;
  };
  const { seating } = layout;
  const px = seating.planterX;
  const pz = seating.planterZ;
  const landmark = seating.landmark;
  const lhw = landmark.halfWidth, lhd = landmark.halfDepth, lh = landmark.height;
  // Low central landmark plinth: stepped base, recessed side coffers, brass corner pilasters, moulded coping cap.
  (addCollider(px - lhw, floorY, pz - lhd, px + lhw, y(lh), pz + lhd) as { name?: string }).name = 'level2_landmark';
  const brassMat = mat(layout.details.colors.brass, { roughness: 0.4, metalness: 0.45 });
  const cofferDark = mat(0x472a43);
  const trimPlum = mat(TRIM);
  box(px - lhw - 0.04, floorY, pz - lhd - 0.04, px + lhw + 0.04, y(0.09), pz + lhd + 0.04, cofferDark, { collide: false });
  box(px - lhw, y(0.09), pz - lhd, px + lhw, y(lh - 0.07), pz + lhd, trimPlum, { collide: false, name: 'level2_landmark' });
  // Recessed dark coffers on all 4 faces + brass corner pilasters
  box(px - lhw + 0.11, y(0.16), pz - lhd - 0.012, px + lhw - 0.11, y(lh - 0.14), pz + lhd + 0.012, cofferDark, { collide: false });
  box(px - lhw - 0.012, y(0.16), pz - lhd + 0.10, px + lhw + 0.012, y(lh - 0.14), pz + lhd - 0.10, cofferDark, { collide: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(px + sx * lhw - 0.045, y(0.09), pz + sz * lhd - 0.045, px + sx * lhw + 0.045, y(lh - 0.07), pz + sz * lhd + 0.045, brassMat, { collide: false });
  }
  box(px - lhw - 0.045, y(lh - 0.07), pz - lhd - 0.045, px + lhw + 0.045, y(lh), pz + lhd + 0.045, brassMat, { collide: false });
  for (const bounds of seating.loungeBenches) bench(...bounds);
  for (const [x0, x1] of seating.wallBenches) bench(x0, rect.minZ + 0.1, x1, rect.minZ + 0.6);

  // --- Signs and leftovers (decoration) ----------------------------------------------------------------------------------------------
  sign('Level 2 · Sunset Promenade', {
    x: rect.minX + 0.02, y: y(2.5), z: zMid + 3.5, width: 3.2, height: 0.6, facing: 'x+',
    background: '#3b2f44', color: '#ffd23f', style: 'wayfinding', font: 'mallBrand',
  });
  sign('Escalator · Level 1 ↓', {
    x: rect.minX + 0.02, y: y(2.5), z: zMid, width: 2.8, height: 0.5, facing: 'x+',
    background: '#1d1626', color: '#ffffff', font: 'wayfinding',
  });
  sign('Mind the Gap', {
    x: hole.maxX + edge - 0.03, y: y(0.55), z: (hole.minZ + hole.maxZ) / 2, width: 1.2, height: 0.35, facing: 'x+',
    background: '#ffd23f', color: '#1d1626', style: 'hazard', font: 'hazard',
  });
  // (on the south soffit's face: the shopfront run sits under it, maps/mall/concourse.js)
  sign('Sunset Galleria · Level 2', {
    x: 2, y: y((concourse.soffits.level2.bottom + layout.height) / 2), z: rect.minZ + concourse.soffits.level2.depth + 0.012, width: 7, height: 0.5, facing: 1,
    background: '#6b3f5e', color: '#ffd9a8', font: 'mallBrand',
  });
  sign('Restrooms → Not anymore', {
    x: 15.5, y: y(2.2), z: rect.minZ + 0.02, width: 2.6, height: 0.45, facing: 1,
    background: '#3a3f47', color: '#ffd23f', style: 'wayfinding', font: 'official',
  });
  // Tapered orange safety cone with weighted rubber base & proud reflective collar, plus a tipped shopping bag by the well.
  const coneX = hole.maxX + 1.15, coneZ = hole.maxZ + 0.85;
  const rubberMat = mat(0x232228);
  const coneMat = mat(0xff6b1a, { roughness: 0.45 });
  const collarMat = mat(0xf6f6f2, { emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.3 });
  box(coneX - 0.18, floorY, coneZ - 0.18, coneX + 0.18, y(0.04), coneZ + 0.18, rubberMat, { collide: false, name: 'level2_cone_base' });
  const coneBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.135, 0.50, 10), coneMat);
  coneBody.position.set(coneX, y(0.04 + 0.25), coneZ);
  coneBody.name = 'level2_safety_cone';
  const coneCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.094, 0.105, 10), collarMat);
  coneCollar.position.set(coneX, y(0.04 + 0.30), coneZ);
  const coneLip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.025, 10), coneMat);
  coneLip.position.set(coneX, y(0.04 + 0.50), coneZ);
  kit.group.add(coneBody, coneCollar, coneLip);
  // Tipped shopping bag beside the cone with folded handles and spilled tissue paper
  const bagGroup = new THREE.Group();
  bagGroup.position.set(coneX + 0.38, y(0.09), coneZ + 0.10);
  bagGroup.rotation.set(0.05, 0.42, -Math.PI / 2 + 0.08);
  const bagMat = mat(0xd87a90);
  const tissueMat = mat(0xf5eedc);
  const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.30, 0.24), bagMat);
  bagBody.name = 'level2_tipped_bag';
  const bagRim = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.03, 0.25), mat(0x56415d));
  bagRim.position.y = 0.14;
  bagGroup.add(bagBody, bagRim);
  for (const sz of [-0.055, 0.055]) {
    const hdl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.02), tissueMat);
    hdl.position.set(0, 0.19, sz);
    bagGroup.add(hdl);
  }
  const hdlTop = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.13), tissueMat);
  hdlTop.position.set(0, 0.23, 0);
  bagGroup.add(hdlTop);
  kit.group.add(bagGroup);
  const spillTissue = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.15), tissueMat);
  spillTissue.position.set(coneX + 0.58, y(0.015), coneZ + 0.02);
  spillTissue.rotation.y = 0.65;
  kit.group.add(spillTissue);

  // --- Boarded vents (zombie spawns): recessed dark duct, flanged metal vent frame, bent louvers & crooked planks ----------
  const plank = mat(COLORS.plank);
  const dark = mat(0x16161c);
  const ventFrame = mat(COLORS.metal);
  const louverMat = mat(COLORS.lockerVent);
  const nailMat = mat(COLORS.shopFrame);
  const spawns: { name: string; zone: 'upstairs'; position: THREE.Vector3 }[] = [];
  for (const v of layout.vents) {
    const alongX = v.wall === 'south' || v.wall === 'north';
    const out = v.wall === 'south' ? rect.minZ : v.wall === 'north' ? rect.maxZ : rect.maxX;
    const facing = v.wall === 'north' || v.wall === 'east' ? -1 : 1; // direction into the room
    const place = (u0: number, h0: number, u1: number, h1: number, d0: number, d1: number, m: THREE.Material) => (alongX
      ? box(u0, y(h0), Math.min(out + facing * d0, out + facing * d1), u1, y(h1), Math.max(out + facing * d0, out + facing * d1), m, { collide: false })
      : box(Math.min(out + facing * d0, out + facing * d1), y(h0), u0, Math.max(out + facing * d0, out + facing * d1), y(h1), u1, m, { collide: false }));
    const half = 0.78, vy0 = 0.30, vy1 = 1.48;
    // Recessed dark duct cavity + 4-sided flanged metal vent frame
    place(v.at - half + 0.06, vy0 + 0.06, v.at + half - 0.06, vy1 - 0.06, 0.022, 0.032, dark);
    place(v.at - half, vy1 - 0.06, v.at + half, vy1, 0, 0.06, ventFrame);
    place(v.at - half, vy0, v.at + half, vy0 + 0.06, 0, 0.06, ventFrame);
    place(v.at - half, vy0 + 0.06, v.at - half + 0.06, vy1 - 0.06, 0, 0.06, ventFrame);
    place(v.at + half - 0.06, vy0 + 0.06, v.at + half, vy1 - 0.06, 0, 0.06, ventFrame);
    // Bent interior louver slats
    const innerW = half * 2 - 0.14;
    [0.48, 0.68, 0.88, 1.08, 1.28].forEach((lh, idx) => {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? innerW : 0.016, 0.055, alongX ? 0.016 : innerW),
        louverMat,
      );
      if (alongX) {
        slat.position.set(v.at, y(lh), out + facing * 0.048);
        slat.rotation.x = facing * (idx === 2 ? -0.45 : 0.35);
        if (idx === 2) slat.rotation.z = 0.07;
      } else {
        slat.position.set(out + facing * 0.048, y(lh), v.at);
        slat.rotation.z = -facing * (idx === 2 ? -0.45 : 0.35);
        if (idx === 2) slat.rotation.x = 0.07;
      }
      kit.group.add(slat);
    });
    // Three slightly crooked planks with nail heads
    const plankW = half * 2 + 0.10;
    const tilts = [-0.04, 0.035, -0.025];
    [0.52, 0.88, 1.22].forEach((ph, idx) => {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? plankW : 0.028, 0.17, alongX ? 0.028 : plankW),
        plank,
      );
      if (alongX) {
        p.position.set(v.at, y(ph), out + facing * 0.074);
        p.rotation.z = tilts[idx];
      } else {
        p.position.set(out + facing * 0.074, y(ph), v.at);
        p.rotation.x = tilts[idx];
      }
      kit.group.add(p);
      for (const side of [-1, 1]) {
        const nu = v.at + side * (half - 0.08);
        place(nu - 0.014, ph - 0.014, nu + 0.014, ph + 0.014, 0.086, 0.095, nailMat);
      }
    });
    const inset = 0.8;
    spawns.push({
      name: `spawn_upstairs_${v.id}`, zone: 'upstairs',
      position: alongX
        ? new THREE.Vector3(v.at, floorY, out + facing * inset)
        : new THREE.Vector3(out + facing * inset, floorY, v.at),
    });
  }

  return { spawns, workshop, lamps: layout.lamps.map((l) => ({ x: l.x, y: floorY + layout.height * 0.58, z: l.z })) };
}
