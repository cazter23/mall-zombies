import { cinemaDetails as d } from '../../config/cinemaDetails.ts';
import type { cinema as cinemaConfig } from '../../config/cinema.ts';
import { cinemaDecorKit, type CinemaDecorMapKit, type CinemaFacing } from './cinemaDecorKit.ts';

interface CinemaArchitectureLooks {
  pool(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    facing: CinemaFacing,
    color: string,
    opacity: number,
    options?: { animated?: boolean },
  ): unknown;
}

export interface BuildCinemaArchitectureOptions {
  kit: CinemaDecorMapKit;
  looks: CinemaArchitectureLooks;
  layout: typeof cinemaConfig;
  floorY: number;
}

export function buildCinemaArchitecture({ kit, looks, layout: c, floorY: Y }: BuildCinemaArchitectureOptions) {
  const { box, cyl, placard, y } = cinemaDecorKit(kit, d.palette, Y), C = d.palette, L = c.lobby;
  const glow = { emissive: C.cream, emissiveIntensity: .65, roughness: .8 };
  function pieces(from: number, to: number, gaps: [number, number][]): [number, number][] {
    const out: [number, number][] = []; let cursor = from;
    for (const [a, b] of [...gaps].sort((a, b) => a[0] - b[0])) { if (a > cursor) out.push([cursor, Math.min(a, to)]); cursor = Math.max(cursor, b); }
    if (cursor < to) out.push([cursor, to]); return out.filter(([a, b]) => b > a);
  }
  const brass = { metalness: .45, roughness: .45 };
  function band(along: 'x' | 'z', from: number, to: number, at: number, facing: number, gaps: [number, number][]) {
    for (const [a, b] of pieces(from, to, gaps)) {
      const x = along === 'x' ? (a + b) / 2 : at + facing * .035;
      const z = along === 'z' ? (a + b) / 2 : at + facing * .035;
      const bx = along === 'x' ? (a + b) / 2 : at + facing * .028;
      const bz = along === 'z' ? (a + b) / 2 : at + facing * .028;
      box('lobby_baseboard', bx, .008, bz, along === 'x' ? b - a : .055, .106, along === 'z' ? b - a : .055, C.ink);
      box('upholstered_band', x, .12, z, along === 'x' ? b - a : .07, .48, along === 'z' ? b - a : .07, C.plum);
      box('band_rail', x, .63, z, along === 'x' ? b - a : .085, .035, along === 'z' ? b - a : .085, C.gold);
    }
  }
  band('x', L.minX, L.maxX, L.maxZ, -1, [[c.auditoriumEntry.from, c.auditoriumEntry.to], [c.passageEntry.from, c.passageEntry.to]]);
  band('x', L.minX, L.maxX, L.minZ, 1, [...c.futureScreens.map((s): [number, number] => [s.from, s.to]), [-29.3, -27.7], [c.ticketBooth.minX, c.ticketBooth.maxX]]);
  band('z', L.minZ, L.maxZ, L.minX, 1, [[c.stairsEntry.from, c.stairsEntry.to], [-9.87, c.stairsEntry.from], [c.concessions.minZ, c.concessions.maxZ]]);
  band('z', L.minZ, L.maxZ, L.maxX, -1, [[-4.1, -1.7], [3.0, 4.6]]);
  for (const z of [L.minZ + .05, L.maxZ - .05]) {
    box('cornice_lower', -31.15, 3.42, z, 21.45, .07, .10, C.gold);
    box('cornice_step', -31.15, 3.52, z, 21.45, .12, .12, C.cream);
  }
  // Matching cornice along the east and west lobby walls (inset 12 cm from north/south cornices at corners).
  for (const x of [L.minX + .05, L.maxX - .05]) {
    box('cornice_lower', x, 3.42, -2.5, .10, .07, 15.72, C.gold);
    box('cornice_step', x, 3.52, -2.5, .12, .12, 15.72, C.cream);
  }
  function pilaster(along: 'x' | 'z', u: number, wallAt: number, facing: number) {
    const px = along === 'x' ? u : wallAt + facing * .065;
    const pz = along === 'z' ? u : wallAt + facing * .065;
    const fx = along === 'x' ? u : wallAt + facing * .14;
    const fz = along === 'z' ? u : wallAt + facing * .14;
    const cx = along === 'x' ? u : wallAt + facing * .095;
    const cz = along === 'z' ? u : wallAt + facing * .095;
    box('pilaster', px, .08, pz, along === 'x' ? .22 : .13, 3.31, along === 'z' ? .22 : .13, C.cream);
    box('pilaster_flute', fx, .25, fz, along === 'x' ? .065 : .018, 2.94, along === 'z' ? .065 : .018, C.gold);
    box('pilaster_capital', cx, 3.24, cz, along === 'x' ? .36 : .19, .11, along === 'z' ? .36 : .19, C.gold);
  }
  for (const x of d.lobby.pilasters) pilaster('x', x, L.maxZ, -1);
  // Matching pilasters on south, west, and east lobby walls (clear of doorways, spawns, concessions, ticket booth, marquee).
  for (const x of [-41.45, -39.4, -34.5, -29.6, -26.8, -21.15]) pilaster('x', x, L.minZ, 1);
  for (const z of [-10.05, -5.25, -2.65, 3.55, 5.1]) pilaster('z', z, L.minX, 1);
  for (const z of [-10.05, -4.75, -1.05, 2.65, 5.1]) pilaster('z', z, L.maxX, -1);
  // Moulded Art Deco wall panel frames on the open east, west, and south lobby bays.
  function wallPanelFrame(along: 'x' | 'z', u0: number, u1: number, y0: number, y1: number, wallAt: number, facing: number) {
    const mid = (u0 + u1) / 2, span = u1 - u0, h = y1 - y0, t = .05, dOff = wallAt + facing * .018;
    const x = along === 'x' ? mid : dOff, z = along === 'z' ? mid : dOff;
    for (const hy of [y0, y1 - t]) box('wall_panel_moulding', x, hy, z, along === 'x' ? span : .03, t, along === 'z' ? span : .03, C.gold, brass);
    for (const end of [u0 + t / 2, u1 - t / 2]) {
      box('wall_panel_moulding', along === 'x' ? end : dOff, y0 + t, along === 'z' ? end : dOff,
        along === 'x' ? t : .03, h - 2 * t, along === 'z' ? t : .03, C.gold, brass);
    }
  }
  wallPanelFrame('z', -7.0, -5.1, 1.25, 3.05, L.maxX, -1); // east wall south of marquee (above waiting bench, clear of programme at -8.3)
  wallPanelFrame('z', -0.65, 2.25, 1.25, 3.05, L.maxX, -1); // east wall north of marquee (above waiting bench)
  wallPanelFrame('z', -4.9, -3.0, 1.25, 3.05, L.minX, 1); // west wall between stairs and concessions
  wallPanelFrame('x', -41.1, -39.75, 1.25, 3.05, L.minZ, 1); // south wall west corner
  wallPanelFrame('x', -35.4, -33.6, 1.25, 3.05, L.minZ, 1); // south wall pier between Screen 2 and Screen 3

  for (const x of d.lobby.cofferX) for (const z of d.lobby.cofferZ) {
    for (const dx of [-1.5, 1.5]) box('coffer_side', x + dx, c.height - .23, z, .10, .12, 2.15, C.cream);
    for (const dz of [-1.025, 1.025]) box('coffer_end', x, c.height - .23, z + dz, 2.9, .12, .10, C.cream);
    box('coffer_inset', x, c.height - .10, z, 2.86, .03, 1.94, C.plum);
    box('coffer_lamp', x, c.height - .16, z, 1.7, .025, .22, C.cream, glow);
    box('coffer_lamp_edge', x, c.height - .13, z, 1.85, .025, .36, C.gold);
  }
  for (const s of c.futureScreens) {
    const mid = (s.from + s.to) / 2;
    for (const x of [s.from - .10, s.to + .10]) {
      box('screen_door_jamb', x, 0, L.minZ + .035, .18, 2.84, .21, C.cream);
      box('screen_door_flute', x, .22, L.minZ + .15, .045, 2.48, .025, C.gold, brass);
    }
    // Deep backlit header lightbox above each Screen 2 / Screen 3 double door (trim overhangs 15 mm beyond header)
    box('screen_door_header', mid, 2.84, L.minZ + .11, 3.56, .42, .22, C.plum);
    for (const hy of [2.825, 3.235]) box('screen_lightbox_trim', mid, hy, L.minZ + .235, 3.62, .04, .035, C.gold, brass);
    for (const sx of [mid - 1.79, mid + 1.79]) box('screen_lightbox_trim', sx, 2.865, L.minZ + .235, .04, .37, .035, C.gold, brass);
    box('screen_lightbox_glow', mid, 3.20, L.minZ + .22, 3.24, .02, .02, C.cream, glow);
    placard('future_screen', s.label, mid, 3.05, L.minZ + .228, 3.15, .28);
    box('screen_door_crown', mid, 3.29, L.minZ + .10, 3.84, .08, .20, C.gold, brass);
  }
  // Marquee surrounds the existing sign. All bulbs are steady, local geometry.
  for (const side of [-1, 1]) {
    const x = side < 0 ? -19.85 : -20.48, facing = side < 0 ? 'x+' : 'x-';
    for (const z of [-4.56, -1.24]) box('marquee_end', x, 2.89, z, .09, .55, .07, C.gold);
    for (const h of [2.89, 3.44]) box('marquee_border', x, h, -2.9, .09, .055, 3.39, C.gold);
    for (let i = 0; i < 13; i++) for (const h of [2.94, 3.40]) cyl('marquee_bulb', x + (side < 0 ? .035 : -.035), h, -4.4 + i * .25,
      .024, .025, C.cream, [0, 0, Math.PI / 2], glow, 6);
    looks.pool(x + (side < 0 ? -.01 : .01), y(3.15), -2.9, 3.7, .9, facing, '#efc58e', .09);
  }
  looks.pool(L.minX + .02, y(2.9), .45, 5.5, 1.8, 'x+', '#ffd3a5', .12);
  looks.pool(-24.1, y(2.9), L.minZ + .02, 4.6, 1.6, 1, '#ffdba9', .10);
  looks.pool(-31, Y + .018, -.5, 13, 10, 'floor', '#c995ae', .045);
}
