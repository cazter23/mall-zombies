// Map-owned dressing and a single reusable slide texture. No gameplay state,
// colliders or extra real lights; static pieces participate in room batching.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawType, type DrawTypeOptions } from '../../world/typeKit.ts';
import { atmosphere } from '../../config/environment.ts';
import type { cinema as cinemaConfig } from '../../config/cinema.ts';
import type { createMapKit } from '../../world/mapKit.ts';
import type { CinemaFacing } from './cinemaDecorKit.ts';
import { buildCinemaArchitecture } from './cinemaArchitecture.ts';
import { makeTileTexture } from '../../world/textures.ts';
import { buildCinemaLobbyDetails } from './cinemaLobbyDetails.ts';
import { buildCinemaAuditoriumDetails } from './cinemaAuditoriumDetails.ts';
import { buildCinemaStoryDetails } from './cinemaStoryDetails.ts';
import { cinemaDetails as detailConfig } from '../../config/cinemaDetails.ts';
import { makeDustMoteTexture } from '../../world/atmosphereTextures.ts';
import { buildCinemaPublicFinish } from './cinemaPublicFinish.ts';

type CinemaDetailsMapKit = Pick<ReturnType<typeof createMapKit>, 'box' | 'mat' | 'sign' | 'group'>;

interface CinemaNeonHandle {
  text(label: string, options: Record<string, unknown>): unknown;
}

interface CinemaDetailsLooks {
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
  neon(id: string): CinemaNeonHandle;
}

export interface BuildCinemaDetailsOptions {
  kit: CinemaDetailsMapKit;
  looks: CinemaDetailsLooks;
  layout: typeof cinemaConfig;
  floorY: number;
}

export function buildCinemaDetails({ kit, looks, layout: c, floorY: Y }: BuildCinemaDetailsOptions) {
  const C = c.colors, L = c.lobby, A = c.auditorium, P = c.passage, p = c.presentation;
  const y = (h: number) => Y + h;
  const box = (name: string, x: number, h: number, z: number, w: number, height: number, d: number, color: THREE.ColorRepresentation, options: THREE.MeshStandardMaterialParameters = {}) =>
    kit.box(x - w / 2, y(h), z - d / 2, x + w / 2, y(h + height), z + d / 2, kit.mat(color, options), { collide: false, name: `cinema_detail_${name}` });
  function sign(name: string, text: string, x: number, h: number, z: number, w: number, height: number, facing: 1 | -1 | 'x+' | 'x-' = 1, background = '#423044', color = '#f0dfbc', font = 'wayfinding') {
    const m = kit.sign(text, { x, y: y(h), z, width: w, height, facing, background, color, font });
    m.name = `cinema_detail_${name}`; return m;
  }
  const glow = (color: number) => color === C.cream
    // Share the authored cream emissive so sconces batch with coffer lamps and aisle strips.
    ? { emissive: detailConfig.palette.cream, emissiveIntensity: .65, roughness: .8 }
    : { emissive: color, emissiveIntensity: .6, roughness: .7 };
  const brass = { metalness: .45, roughness: .45 };
  const cyl = (name: string, x: number, h: number, z: number, rTop: number, rBot: number, height: number, color: THREE.ColorRepresentation, rot: [number, number, number] = [0, 0, 0], options: THREE.MeshStandardMaterialParameters = {}, sides = 8) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, height, sides), kit.mat(color, options));
    m.name = `cinema_detail_${name}`; m.position.set(x, y(h), z); m.rotation.set(...rot); kit.group.add(m); return m;
  };

  // Carpet motif is printed on the actual floor material, not a second floor.
  for (const id of ['lobby', 'screen', 'passage'] as const) {
    const r = id === 'lobby' ? L : id === 'screen' ? A : P;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#48334f'; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#715061'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(64, 8); ctx.lineTo(120, 64); ctx.lineTo(64, 120); ctx.lineTo(8, 64); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#ac8a69'; ctx.fillRect(62, 60, 4, 8); ctx.fillRect(60, 62, 8, 4);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set((r.maxX - r.minX) / 1.5, (r.maxZ - r.minZ) / 1.5);
    texture.anisotropy = 8;
    const floor = kit.group.getObjectByName(`cinema_floor_${id}`) as THREE.Mesh;
    // kit.mat is cached: give each floor its own material so repeat/UVs stay local.
    if (id === 'passage') {
      texture.dispose();
      const tile = makeTileTexture({ base: '#85918e', grout: '#566461', variation: 8, seed: 81 });
      tile.repeat.set((r.maxX - r.minX) / 2, (r.maxZ - r.minZ) / 2);
      floor.material = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tile, roughness: .9 });
    } else floor.material = new THREE.MeshStandardMaterial({ color: 0xffffff, map: texture, roughness: .98 });
  }
  buildCinemaArchitecture({ kit, looks, layout: c, floorY: Y });
  for (const x of [A.minX + .055, A.maxX - .055]) {
    const dir = x < -33 ? 1 : -1;
    const wall = x < -33 ? A.minX : A.maxX;
    for (const z of [8.5, 14.8, 20.9, 27.1]) {
      // The partition exit occupies z 22..25.4; none of these panels enter it.
      box('acoustic_panel', x, 1.45, z, .09, 2.0, 1.0, C.trim);
      // Art Deco sconce proud of acoustic panel & fabric weave (0.120): brass backplate, top/bottom caps, ribbed diffuser
      box('sconce_plate', wall + dir * .136, 2.52, z, .020, .56, .24, C.brass, brass);
      box('sconce_cap_bot', wall + dir * .16, 2.51, z, .058, .065, .20, C.brass, brass);
      box('sconce_cap_top', wall + dir * .16, 3.01, z, .058, .065, .22, C.brass, brass);
      for (const dz of [-.048, .048]) box('sconce', wall + dir * .162, 2.575, z + dz, .038, .435, .072, C.cream, glow(C.cream));
      box('sconce_rib', wall + dir * .172, 2.575, z, .026, .435, .022, C.brass, brass);
    }
  }
  for (const z of [8, 15.3, 22]) box('ceiling_baffle', -33, c.height - .20, z, 16.9, .12, .28, C.trim);
  for (const x of [-40.5, -25.5]) for (const z of [9, 14.5, 20.9, 26])
    box('aisle_light', x, .025, z, .16, .025, .5, C.brass, glow(C.brass));
  // Floor-level passage lighting supplies a readable second escape route.
  for (const z of [8, 13, 18, 26.5]) {
    box('service_strip', P.maxX - .07, .22, z, .06, .08, 1.1, C.teal, glow(C.teal));
    box('service_pipe', P.maxX - .08, 3.45, z, .11, .11, 2.4, C.brass);
  }
  sign('screen_entry', 'Screen 1', -39.1, 3.05, 5.43, 2.9, .4, -1);
  sign('passage_entry', 'Projection / Exit', -22, 3.05, 5.43, 2.9, .35, -1);
  sign('auditorium_exit', 'Exit →', -24.07, 3.05, 23.7, 2.0, .35, 'x-');
  sign('passage_exit', '← Lobby', -22, 3.1, 5.88, 2.4, .35, 1);
  for (const side of [-1, 1]) sign('entrance', side === -1 ? 'Sunset Cinema' : 'Sunset Promenade',
    side === -1 ? -19.9 : -20.43, 3.15, -2.9, 3.15, .45, side === -1 ? 'x+' : 'x-', '#423044', '#f0dfbc', side === -1 ? 'marquee' : 'wayfinding');
  // Collect all new transparent showcase/porthole/hatch glass panes into ONE merged mesh for zero extra draw calls.
  const caseGlassGeos: THREE.BufferGeometry[] = [];
  const pushGlassDisc = (r: number, gx: number, gy: number, gz: number) => {
    const g = new THREE.CircleGeometry(r, 10);
    g.translate(gx, y(gy), gz);
    caseGlassGeos.push(g.toNonIndexed());
    g.dispose();
  };
  for (const s of c.futureScreens) {
    const mid = (s.from + s.to) / 2, doorZ = L.minZ - .07;
    // Center meeting astragal between the two recessed door leaves
    box('future_door_astragal', mid, .02, doorZ + .018, .085, 2.72, .032, C.trim);
    box('future_door_astragal_bead', mid, .06, doorZ + .038, .024, 2.64, .014, C.brass, brass);
    for (const side of [-1, 1]) {
      const lx = mid + side * .74;
      // Stainless kickplate & horizontal crash/push bar on each leaf
      box('future_door_kickplate', lx, .02, doorZ + .012, 1.32, .32, .016, 0x8f9c9c, brass);
      box('future_door_pushbar', lx, 1.03, doorZ + .068, 1.08, .055, .03, 0x8f9c9c, brass);
      for (const dx of [-.48, .48]) box('future_door_pushbar_arm', lx + dx, 1.02, doorZ + .035, .04, .075, .06, 0x8f9c9c, brass);
      // Porthole vision-lite: dark recessed backing + brass torus bezel + glass disc
      cyl('future_porthole_back', lx, 1.82, doorZ + .012, .195, .195, .016, C.dark, [Math.PI / 2, 0, 0], {}, 8);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(.205, .028, 4, 10), kit.mat(C.brass, brass));
      bezel.name = 'cinema_detail_future_porthole_bezel'; bezel.position.set(lx, y(1.82), doorZ + .026); kit.group.add(bezel);
      pushGlassDisc(.19, lx, 1.82, doorZ + .034);
    }
    box('future_screen_plaque_back', mid, 1.24, doorZ + .022, 1.76, .30, .02, C.trim);
    sign('future_screen_closed', s.label, mid, 1.39, doorZ + .040, 1.7, .25);
  }
  sign('service_stairs', 'Exit · Service Stairs ↓', L.minX + .06, 3.05, -7.2, 3.15, .35, 'x+');
  sign('service_gate_notice', 'Security Shutter Below', L.minX + .06, 3.43, -7.2, 2.9, .20, 'x+');

  // Enclosed counter cases match the existing tall collision: brass corner mullions, transom rails, and glazing channels.
  const glass = kit.mat(0xaababb, { transparent: true, opacity: .22, roughness: .25 });
  for (const [id, r] of [['concessions', c.concessions], ['tickets', c.ticketBooth]] as const) {
    const topH = r.height - .16, glassH = topH - 1.05;
    kit.box(r.minX, y(1.05), r.minZ, r.maxX, y(topH), r.maxZ, glass,
      { collide: false, name: `cinema_detail_${id}_glass` });
    box('counter_header', (r.minX + r.maxX) / 2, topH, (r.minZ + r.maxZ) / 2,
      r.maxX - r.minX + .08, .16, r.maxZ - r.minZ + .08, C.brass, brass);
    // 4 brass corner mullions
    for (const mx of [r.minX, r.maxX]) for (const mz of [r.minZ, r.maxZ]) {
      box('enclosure_mullion', mx, 1.05, mz, .055, glassH, .055, C.brass, brass);
    }
    // Transom rail (y = 2.18) and lower glazing channel (y = 1.072, clear of deal_tray) overhanging glass corners by 15 mm
    for (const rh of [1.072, 2.18]) {
      if (id === 'concessions') {
        box('enclosure_transom', r.maxX, rh, (r.minZ + r.maxZ) / 2, .05, .036, r.maxZ - r.minZ + .04, C.brass, brass);
        for (const mz of [r.minZ, r.maxZ]) box('enclosure_transom', (r.minX + r.maxX) / 2, rh, mz, r.maxX - r.minX + .04, .036, .05, C.brass, brass);
      } else {
        box('enclosure_transom', (r.minX + r.maxX) / 2, rh, r.maxZ, r.maxX - r.minX + .04, .036, .05, C.brass, brass);
        for (const mx of [r.minX, r.maxX]) box('enclosure_transom', mx, rh, (r.minZ + r.maxZ) / 2, .05, .036, r.maxZ - r.minZ + .04, C.brass, brass);
      }
    }
    // Intermediate front mullions dividing the glazing bays cleanly (ticket mullions shifted out to clear arena_boxoffice_label)
    if (id === 'concessions') {
      for (const mz of [-.8, .9, 2.1]) box('enclosure_mullion', r.maxX, 1.05, mz, .045, glassH, .045, C.brass, brass);
    } else {
      const midX = (r.minX + r.maxX) / 2;
      for (const mx of [midX - 1.48, midX + 1.48]) box('enclosure_mullion', mx, 1.05, r.maxZ + .018, .045, glassH, .045, C.brass, brass);
    }
  }
  const con = c.concessions, tx = (c.ticketBooth.minX + c.ticketBooth.maxX) / 2;
  sign('concession_menu', 'Popcorn / Soda / Forever', con.maxX + .03, 3.05, .45, 4.8, .5, 'x+', '#423044', '#f0dfbc', 'cinemaBody');
  sign('ticket_header', 'Box Office · Admit One', tx, 3.05, -9.35, 4.1, .45, 1, '#423044', '#f0dfbc', 'marquee');
  sign('ticket_price', 'Tonight: Your Entire Shift', tx, .67, -9.355, 3.3, .3, 1, '#423044', '#f0dfbc', 'priceTag');
  buildCinemaLobbyDetails({ kit, layout: c, floorY: Y });
  buildCinemaAuditoriumDetails({ kit, looks, layout: c, floorY: Y });
  const story = buildCinemaStoryDetails({ kit, layout: c, floorY: Y });
  sign('island_ad', 'Now Showing · Forever', -33.5, .38, c.island.minZ - .025, 3.6, .25, -1, '#423044', '#f0dfbc', 'marquee');
  // Portrait one-sheets, with original graphic art rather than more menu tiles.
  const posterGlassGeos: THREE.BufferGeometry[] = [];
  for (const [i, poster] of c.posters.entries()) {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 768;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = poster.base; ctx.fillRect(0, 0, 512, 768);
    ctx.strokeStyle = poster.accent; ctx.lineWidth = 4; ctx.strokeRect(16, 16, 480, 736);
    ctx.fillStyle = poster.accent; ctx.textAlign = 'center';
    // each one-sheet gets its own title treatment
    const titleStyle: Omit<DrawTypeOptions, 'size'> = [
      { role: 'marquee', fill: [poster.accent, '#c08a5c'], outline: { color: '#1d1420', width: 0.06 } },
      { role: 'readout', fill: poster.accent, glow: { color: poster.accent, blur: 0.25 }, tracking: 0.08 },
      { role: 'clearance', fill: poster.accent, shadow: { color: '#1d1420', dx: 0.05, dy: 0.06 }, tracking: 0.06 },
    ][i % 3];
    drawType(ctx, poster.title, 256, 105, { size: 44, maxWidth: 420, ...titleStyle });
    drawType(ctx, poster.tagline, 256, 660, { role: 'hoffmanSub', size: 21, fill: poster.accent, maxWidth: 440 });
    drawType(ctx, 'A SUNSET PICTURES PRESENTATION', 256, 713, { role: 'cinemaBody', size: 19, fill: poster.accent, maxWidth: 440, tracking: 0.12 });
    ctx.beginPath(); ctx.arc(256, 340, 143, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#282333'; ctx.strokeStyle = '#282333'; ctx.lineWidth = 14;
    if (i === 0) {
      ctx.beginPath(); ctx.moveTo(130, 292); ctx.lineTo(166, 292); ctx.lineTo(194, 422); ctx.lineTo(356, 422); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(174, 316); ctx.lineTo(372, 316); ctx.lineTo(346, 392); ctx.lineTo(190, 392); ctx.closePath(); ctx.fill();
      for (const x of [210, 330]) { ctx.beginPath(); ctx.arc(x, 450, 18, 0, Math.PI * 2); ctx.fill(); }
      ctx.save(); ctx.translate(256, 548); ctx.rotate(-.10); ctx.fillStyle = poster.accent; ctx.fillRect(-130, -28, 260, 56);
      drawType(ctx, 'FINAL MARKDOWN', 0, 0, { role: 'clearance', size: 34, fill: '#282333', maxWidth: 240 }); ctx.restore();
    } else if (i === 1) {
      ctx.beginPath(); ctx.arc(256, 340, 110, 0, Math.PI * 2); ctx.stroke();
      for (let n = 0; n < 12; n++) { const a = n * Math.PI / 6; ctx.beginPath(); ctx.moveTo(256 + Math.sin(a) * 84, 340 + Math.cos(a) * 84); ctx.lineTo(256 + Math.sin(a) * 96, 340 + Math.cos(a) * 96); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(256, 270); ctx.lineTo(256, 340); ctx.lineTo(308, 375); ctx.stroke();
      ctx.fillRect(126, 520, 260, 38); ctx.fillRect(176, 558, 160, 20);
    } else {
      ctx.fillRect(192, 235, 140, 255); ctx.fillStyle = poster.accent; ctx.fillRect(208, 251, 108, 223);
      ctx.fillStyle = '#282333'; ctx.beginPath(); ctx.moveTo(208, 251); ctx.lineTo(278, 280); ctx.lineTo(278, 488); ctx.lineTo(208, 474); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(208, 474); ctx.lineTo(110, 590); ctx.lineTo(385, 590); ctx.lineTo(316, 474); ctx.closePath(); ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    // Recessed art inside 18 cm deep lightbox + inner brass mat + translucent front glass pane
    box('poster_back', poster.x, .75, L.maxZ - .02, 1.54, 2.38, .025, C.dark);
    for (const side of [-1, 1]) box('poster_mat', poster.x + side * .75, .75, L.maxZ - .052, .05, 2.38, .026, C.brass, brass);
    for (const h of [.75, 3.08]) box('poster_mat', poster.x, h, L.maxZ - .052, 1.46, .05, .026, C.brass, brass);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 2.28), new THREE.MeshBasicMaterial({ map: texture }));
    mesh.name = 'cinema_detail_movie_poster'; mesh.position.set(poster.x, y(1.95), L.maxZ - .046); mesh.rotation.y = Math.PI; kit.group.add(mesh);
    const paneGeo = new THREE.PlaneGeometry(1.50, 2.34);
    paneGeo.rotateY(Math.PI);
    paneGeo.translate(poster.x, y(1.95), L.maxZ - .15);
    posterGlassGeos.push(paneGeo);
  }
  const posterGlass = new THREE.Mesh(mergeGeometries(posterGlassGeos, false)!, glass);
  for (const g of posterGlassGeos) g.dispose();
  posterGlass.name = 'cinema_detail_poster_glass';
  kit.group.add(posterGlass);
  // Keep showtime board glass and auditorium hatch glass separate so their bounding boxes stay tight to each wall.
  for (const [name, w, h, gx, gy, gz] of [
    ['cinema_detail_showtime_glass', 1.88, 1.32, -28.3, 2.63, L.minZ + .155],
    ['cinema_detail_hatch_glass', 2.94, .94, -33, 3.81, A.minZ + .195],
  ] as const) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
    pane.name = name; pane.position.set(gx, y(gy), gz); kit.group.add(pane);
  }
  for (const s of c.spawns) {
    const room = s.id.startsWith('lobby') ? L : s.id === 'projection' ? P : A;
    const alongX = s.wall === 'north' || s.wall === 'south';
    const x = alongX ? s.x : s.wall === 'west' ? room.minX + .035 : room.maxX - .035;
    // Fit the west grille between the pilaster and stair jamb without moving the spawn.
    const width = s.id === 'lobby_west' ? .92 : 1.2;
    const z = s.id === 'lobby_west' ? c.stairsEntry.from - .12 - width / 2
      : alongX ? s.wall === 'south' ? room.minZ + .035 : room.maxZ - .035 : s.z;
    box('spawn_grille', x, .15, z, alongX ? 1.2 : .045, 1.75, alongX ? .045 : width, C.dark);
    for (let i = 0; i < 7; i++) box('spawn_louvre', x + (alongX ? 0 : s.wall === 'west' ? .035 : -.035), .3 + i * .21,
      z + (alongX ? s.wall === 'south' ? .035 : -.035 : 0), alongX ? 1.1 : .04, .06, alongX ? .04 : width - .1, C.brass);
  }
  buildCinemaPublicFinish({ kit, layout: c, floorY: Y });
  const neon = looks.neon('cinema');
  neon.text('CINEMA', { style: 'wide', x: -30, y: y(3.9), z: L.maxZ - .07, width: 5, height: .65, facing: -1, color: '#e7a7ce' });

  // One changing texture, no video, flashing light or per-frame canvas redraw.
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 320;
  const ctx = canvas.getContext('2d')!, texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const root = new THREE.Group(); root.name = 'cinema_presentation'; root.userData.dynamic = true; kit.group.add(root);
  const cx = (A.minX + A.maxX) / 2, sz = A.maxZ - .10;
  box('screen_border', cx, p.screenY - p.screenHeight / 2 - .12, sz + .045,
    p.screenWidth + .25, p.screenHeight + .24, .08, C.dark);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(p.screenWidth, p.screenHeight),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  screen.name = 'cinema_screen'; screen.position.set(cx, y(p.screenY), sz - .015); screen.rotation.y = Math.PI; root.add(screen);
  // Low carpeted stage apron beneath the screen (clear of front crossover & screen_front spawn) + angled pleated curtain folds
  box('stage_apron_kick', cx, .01, 27.34, 14.3, .08, .88, C.dark);
  box('stage_apron', cx, .09, 27.32, 14.4, .25, .94, C.seat);
  box('stage_apron_nosing', cx, .31, 26.84, 14.48, .038, .045, C.brass, brass);
  box('stage_footlight_cove', cx, .345, 27.04, 11.8, .022, .05, C.cream, glow(C.cream));
  for (const side of [-1, 1]) {
    box('stage_step', cx + side * 7.52, .01, 27.34, .64, .16, .84, C.seatEdge);
    box('stage_step_nosing', cx + side * 7.52, .155, 26.91, .66, .025, .03, C.brass, brass);
    for (let i = 0; i < 8; i++) {
      const fx = cx + side * (p.screenWidth / 2 + .26 + i * .165);
      const fold = box('curtain_fold', fx, .34, sz - .14 + (i % 2) * .11, .18, 3.84, .13, i % 2 ? C.curtain : C.seatEdge);
      fold.rotation.y = (i % 2 ? 1 : -1) * .34 * side;
    }
    // Gold tie-back band & valance drape accent
    box('curtain_tieback', cx + side * (p.screenWidth / 2 + .85), 1.68, sz - .22, 1.38, .065, .045, C.brass, brass);
  }
  // Sculpted ceiling projector: ceiling flange, drop stem, yoke, louvered lamp house, twin 35mm reel housings, cylindrical lens barrel + hood
  const q = p.projector;
  cyl('projector_flange', q.x, c.height - .03, q.z, .25, .28, .06, C.brass, [0, 0, 0], brass, 8);
  cyl('projector_mount', q.x, q.h + .36 + (c.height - q.h - .42) / 2, q.z, .052, .052, c.height - q.h - .42, C.brass, [0, 0, 0], brass, 6);
  box('projector_yoke', q.x, q.h + .33, q.z, .74, .05, .14, C.brass, brass);
  for (const sx of [-.35, .35]) box('projector_yoke_arm', q.x + sx, q.h + .14, q.z, .045, .20, .12, C.brass, brass);
  box('projector_body', q.x, q.h, q.z, .60, .34, .70, C.dark);
  box('projector_rear_cap', q.x, q.h + .04, q.z - .37, .48, .26, .05, C.seatEdge);
  // Side cooling louvers along both sides of the lamp house
  for (const sx of [-.31, .31]) for (let i = 0; i < 4; i++) {
    box('projector_louver', q.x + sx, q.h + .05 + i * .068, q.z - .02, .022, .024, .48, 0x8f9c9c, brass);
  }
  // Twin 35mm film-reel magazines (upper feed drum & lower-aft take-up drum) with brass hubs
  for (const [ry, rz] of [[q.h + .52, q.z - .22], [q.h - .18, q.z - .32]]) {
    cyl('projector_reel', q.x, ry, rz, .22, .22, .11, C.seatEdge, [0, 0, Math.PI / 2], {}, 10);
    cyl('projector_reel_hub', q.x, ry, rz, .065, .065, .135, C.brass, [0, 0, Math.PI / 2], brass, 8);
  }
  // Cylindrical stepped lens barrel + flared hood + glowing lens
  cyl('projector_lens_barrel', q.x, q.h + .16, q.z + .44, .09, .11, .22, C.dark, [Math.PI / 2, 0, 0], {}, 10);
  cyl('projector_lens_ring', q.x, q.h + .16, q.z + .49, .105, .105, .03, C.brass, [Math.PI / 2, 0, 0], brass, 10);
  cyl('projector_lens_hood', q.x, q.h + .16, q.z + .58, .13, .095, .11, C.dark, [Math.PI / 2, 0, 0], {}, 10);
  cyl('projector_lens', q.x, q.h + .16, q.z + .56, .082, .082, .02, C.cream, [Math.PI / 2, 0, 0], glow(C.cream), 10);
  const apex = new THREE.Vector3(q.x, y(q.h + .16), q.z + .62);
  const corners = [new THREE.Vector3(cx - p.screenWidth / 2, y(p.screenY - p.screenHeight / 2), sz - .04),
    new THREE.Vector3(cx + p.screenWidth / 2, y(p.screenY - p.screenHeight / 2), sz - .04),
    new THREE.Vector3(cx + p.screenWidth / 2, y(p.screenY + p.screenHeight / 2), sz - .04),
    new THREE.Vector3(cx - p.screenWidth / 2, y(p.screenY + p.screenHeight / 2), sz - .04)];
  const vertices: number[] = [], uvs: number[] = [];
  for (let i = 0; i < 4; i++) {
    for (const v of [apex, corners[i], corners[(i + 1) % 4]]) vertices.push(...v.toArray());
    uvs.push(.5, 0, 0, 1, 1, 1);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Feather every face so the beam never reads as a hard translucent wall.
  const beamCanvas = document.createElement('canvas'); beamCanvas.width = 64; beamCanvas.height = 128;
  const bctx = beamCanvas.getContext('2d')!, across = bctx.createLinearGradient(0, 0, 64, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)'); across.addColorStop(.5, 'rgba(255,255,255,.7)'); across.addColorStop(1, 'rgba(255,255,255,0)');
  bctx.fillStyle = across; bctx.fillRect(0, 0, 64, 128); bctx.globalCompositeOperation = 'destination-in';
  const along = bctx.createLinearGradient(0, 0, 0, 128);
  along.addColorStop(0, 'rgba(255,255,255,0)'); along.addColorStop(.25, 'rgba(255,255,255,1)'); along.addColorStop(1, 'rgba(255,255,255,0)');
  bctx.fillStyle = along; bctx.fillRect(0, 0, 64, 128); bctx.globalCompositeOperation = 'source-over';
  const beamTexture = new THREE.CanvasTexture(beamCanvas); beamTexture.colorSpace = THREE.SRGBColorSpace;
  const beam = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: C.screen, map: beamTexture, transparent: true,
    opacity: q.beamOpacity, depthWrite: false, side: THREE.DoubleSide }));
  beam.name = 'cinema_projector_beam'; root.add(beam);
  const dustPositions = new Float32Array(12 * 3), dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ map: makeDustMoteTexture(),
    color: C.screen, size: .038, opacity: .16, transparent: true, depthWrite: false }));
  dust.name = 'cinema_projector_dust'; root.add(dust);
  let time = 0, slide = -1, drawnFrame = -1;
  let overdrive = false, overdriveProgress = 0, drawnOverdriveStep = -1;
  function draw(index: number) {
    const s = p.slides[index]; ctx.fillStyle = s.base; ctx.fillRect(0, 0, 1024, 320);
    ctx.strokeStyle = s.accent; ctx.lineWidth = 3; ctx.strokeRect(22, 20, 980, 280);
    ctx.fillStyle = s.accent; ctx.textAlign = 'center';
    drawType(ctx, s.title, 512, 84, { role: 'marquee', size: 54, fill: [s.accent, '#b99265'], maxWidth: 900, outline: { color: '#120e1c', width: 0.05 } });
    drawType(ctx, s.subtitle, 512, 140, { role: 'cinemaBody', size: 30, fill: s.accent, maxWidth: 900, caps: 'upper', tracking: 0.1 });
    drawType(ctx, s.footer, 512, 272, { role: 'cinemaBody', size: 22, fill: s.accent, maxWidth: 900, caps: 'upper', tracking: 0.14 });
    // Quiet moving line art on a fixed-brightness field, never a strobe.
    const phase = time * .35;
    if (index === 0) {
      for (const x of [460, 564]) {
        ctx.beginPath(); ctx.arc(x, 205, 28, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 4; i++) { const a = phase + i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(x, 205); ctx.lineTo(x + Math.cos(a) * 23, 205 + Math.sin(a) * 23); ctx.stroke(); }
      }
    } else if (index === 1) {
      ctx.beginPath(); ctx.arc(512, 205, 30, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(512, 205); ctx.lineTo(512 + Math.sin(phase) * 24, 205 - Math.cos(phase) * 24); ctx.stroke();
    } else if (index === 2) {
      ctx.strokeRect(480, 192, 64, 43);
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(487 + i * 12, 184 + Math.sin(phase + i) * 2, 6, 0, Math.PI * 2); ctx.stroke(); }
    } else {
      ctx.beginPath(); ctx.arc(512, 219, 30, Math.PI, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 4; i++) ctx.fillRect(450 + Math.sin(phase + i) * 5, 223 + i * 5, 124, 1);
    }
    texture.needsUpdate = true; slide = index; drawnFrame = Math.floor(time / detailConfig.motion.screenFrameSeconds);
    screen.userData.slideIndex = index;
    screen.userData.overdrive = false;
  }
  const jam = document.createElement('canvas');
  jam.width = canvas.width;
  jam.height = canvas.height;
  function drawOverdrive(progress: number) {
    // Freeze the current slide, slip the film through the gate, then burn through the apology card.
    const slip = Math.round(320 * Math.min(1, progress * 9));
    ctx.drawImage(jam, 0, slip);
    ctx.drawImage(jam, 0, slip - 320);
    ctx.fillStyle = '#140917';
    ctx.fillRect(0, slip - 6, 1024, 12);
    const heat = ctx.createRadialGradient(512, 154, 8, 512, 154, 540);
    heat.addColorStop(0, '#341524');
    heat.addColorStop(.72, '#73232a');
    heat.addColorStop(1, '#ff923c');
    ctx.globalAlpha = Math.min(1, progress * 7);
    ctx.fillStyle = heat;
    ctx.fillRect(0, 0, 1024, 320);
    for (const x of [0, 976]) {
      ctx.fillStyle = '#190e17';
      ctx.fillRect(x, 0, 48, 320);
      ctx.fillStyle = '#f4bc78';
      for (let i = -1; i < 9; i++) ctx.fillRect(x + 12, i * 40 + 10 + Math.sin(progress * 40) * 5, 24, 17);
    }
    ctx.strokeStyle = '#f1b96c';
    ctx.lineWidth = 3;
    ctx.strokeRect(69, 19, 886, 282);
    ctx.strokeRect(76, 26, 872, 268);
    drawType(ctx, 'TECHNICAL DIFFICULTIES', 512, 125, { role: 'marquee', size: 62, fill: ['#fff8dc', '#ffc368'], maxWidth: 810, outline: { color: '#220918', width: .06 } });
    drawType(ctx, 'Please remain seated.', 512, 206, { role: 'cinemaBody', size: 38, fill: '#fff1cd', tracking: .08 });
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,230,173,.21)';
    for (let i = 1; i <= 8; i++) ctx.fillRect(109 * i + Math.sin(i * 37 + progress * 18) * 4, 0, i % 3 + 1, 320);
    for (const [x, y0, start, size] of [[155, 251, .14, 181], [859, 48, .25, 175], [673, 296, .44, 160], [395, 22, .58, 175], [513, 174, .73, 290]]) {
      const radius = (progress - start) / (1 - start) * size;
      if (radius < 1) continue;
      for (const [rim, color] of [[12, '#ffae42'], [6, '#fff2bc'], [0, '#c03413'], [-6, '#1c0e19']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i <= 96; i++) {
          const a = i * Math.PI / 48;
          const r = radius * (1 + .12 * Math.sin(a * 5 + x) + .06 * Math.cos(a * 11 + radius * .04) + .04 * Math.sin(a * 23)) + rim;
          ctx.lineTo(x + r * Math.cos(a), y0 + r * Math.sin(a));
        }
        ctx.fill();
      }
    }
    if (progress > .92) {
      ctx.globalAlpha = Math.min(1, (progress - .92) * 16);
      ctx.fillStyle = '#fff2cc';
      ctx.fillRect(0, 0, 1024, 320);
      ctx.globalAlpha = 1;
    }
    texture.needsUpdate = true;
    screen.userData.overdrive = true;
  }
  function setOverdrive(active: boolean, progress = 0) {
    if (active) {
      const clamped = Math.max(0, Math.min(1, progress));
      if (!overdrive) jam.getContext('2d')!.drawImage(canvas, 0, 0);
      const step = Math.floor(clamped * 64);
      const changed = !overdrive || step !== drawnOverdriveStep;
      overdrive = true;
      overdriveProgress = clamped;
      if (changed) {
        drawnOverdriveStep = step;
        drawOverdrive(overdriveProgress);
      }
      return;
    }
    if (!overdrive) return;
    overdrive = false;
    overdriveProgress = 0;
    drawnOverdriveStep = -1;
    draw(Math.max(0, slide));
  }
  function pose() {
    beam.visible = dust.visible = atmosphere.ambient.enabled;
    dust.material.opacity = overdrive ? .74 : .16;
    dust.material.size = overdrive ? .075 : .038;
    beam.material.opacity = overdrive ? .22 : q.beamOpacity;
    if (!overdrive) {
      const index = Math.floor(time / p.slideSeconds) % p.slides.length; if (index !== slide) draw(index);
    }
    for (let i = 0; i < 12; i++) {
      dustPositions[i * 3] = cx + Math.sin(i * 3.7 + time * .08) * (1.2 + i * .08);
      dustPositions[i * 3 + 1] = y(2.5 + Math.sin(i * 2.3 + time * .13) * .5);
      dustPositions[i * 3 + 2] = 12 + i * .9 + Math.sin(time * .06 + i) * .08;
    }
    dustGeometry.attributes.position.needsUpdate = true; dustGeometry.computeBoundingSphere();
  }
  screen.onBeforeRender = () => {
    // Redraw animation only while the screen is actually rendered. Hidden rooms
    // keep their clock but incur no 5-Hz canvas upload in the rest of the mall.
    if (overdrive) return;
    if (atmosphere.ambient.enabled && Math.floor(time / detailConfig.motion.screenFrameSeconds) !== drawnFrame) draw(slide);
  };
  draw(0); pose();
  return { root, screen, beam, dust, story, setOverdrive,
    update(dt: number) { if (atmosphere.ambient.enabled) time += dt; pose(); story.update(dt); },
    reset() { time = 0; overdrive = false; overdriveProgress = 0; drawnOverdriveStep = -1; pose(); draw(0); story.reset(); } };
}
