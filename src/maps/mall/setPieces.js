// =============================================================================
// SET PIECES (visual overhaul step 6): one signature scene per area, built from 3D sculpted silhouettes and canvas textures.
//   hallway     a bank of stepped 1986 arcade cabinets at the west end of the south wall, one still running its attract mode
//   startRoom   a wall of recessed-bezel CRT TVs on the back wall: static, rabbit ears, and two looping the store's last SALE ad
//   megaMart    a collapsed PYRAMID OF SAVINGS on a 3D cardboard plinth: metallic-rimmed cans spilled across the east corner
//   level2      a mannequin display in the Promenade's south-east corner: rounded heads, shoes, stepped circular plinths
// Each solid set piece is ONE collider, too tall to climb, placed off the routes, spawns and buy spots (tests/setPieces.test.js).
// Animated parts (screens, the attract mode) are in groups flagged userData.dynamic so static batching leaves them alone;
// they follow Graphics > Dust and flickering lights (atmosphere.ambient.enabled): off = the screens hold still.
//
// buildSetPieces({ kit, layout, floorY }) -> { update(dt), reset(), parts }   (floorY = level 2's floor height)
// =============================================================================

import * as THREE from 'three';
import { atmosphere, perchCap } from '../../config/environment.js';
import { seededRandom } from '../../world/textures.js';
import { drawType } from '../../world/typeKit.js';

// Where they go (data, so moving one is one line). Footprints are x0, z0, x1, z1.
export const SET_PIECES = {
  arcade: { x0: -19.7, x1: -16.6, wallZ: -2, facing: 1, depth: 0.85, height: 1.9 }, // the hallway's south wall, west end (under a banner)
  tvWall: { x0: -1.9, x1: 1.9, wallZ: 16, depth: 0.7 }, // the start room's back wall, under EVERYTHING MUST GO
  pyramid: { x0: 33.05, x1: 33.95, z0: -22.6, z1: -19.9 }, // the Mega Mart's back walkway, east corner
  mannequins: { x0: 17.5, x1: 19.6, z0: -1.95, z1: -0.85 }, // level 2's south-east corner
};

// ---- canvas textures -------------------------------------------------------------------------------------------------------

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// TV static: grey noise with faint horizontal banding. One image; each screen shows a different window of it.
function makeStaticTexture() {
  const c = canvas(128, 96);
  const g = c.getContext('2d');
  const rand = seededRandom(77);
  for (let y = 0; y < 96; y++) {
    const band = 0.85 + 0.15 * Math.sin(y * 0.7);
    for (let x = 0; x < 128; x++) {
      const v = Math.floor(255 * band * (0.25 + 0.75 * rand()));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  t.magFilter = THREE.NearestFilter;
  return t;
}

// The store's last ad, two frames: SALE! / EVERYTHING MUST GO.
function makeAdTexture(frame) {
  const c = canvas(128, 96);
  const g = c.getContext('2d');
  g.fillStyle = frame ? '#1d3a8a' : '#c8102e';
  g.fillRect(0, 0, 128, 96);
  if (frame) {
    drawType(g, 'EVERYTHING', 64, 36, { role: 'clearance', size: 28, fill: '#ffd23f', maxWidth: 116 });
    drawType(g, 'MUST GO', 64, 64, { role: 'clearance', size: 28, fill: '#ffd23f', maxWidth: 116 });
  } else {
    drawType(g, 'SALE!', 64, 42, { role: 'clearance', size: 56, fill: '#ffffff', maxWidth: 116 });
    drawType(g, '70% OFF FOREVER', 64, 78, { role: 'wayfinding', size: 16, fill: '#ffffff', maxWidth: 116 });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Pixel-art attract-mode canvas screens (shared across arcade cabinets, nearest-filtered for crisp 1986 pixels).
function makeArcadeAttractTexture(kind) {
  const c = canvas(128, 96);
  const g = c.getContext('2d');
  g.fillStyle = '#070916';
  g.fillRect(0, 0, 128, 96);
  if (kind === 'space') {
    // Starfield
    const rand = seededRandom(404);
    for (let s = 0; s < 32; s++) {
      g.fillStyle = s % 3 ? '#ffffff' : '#63e6ff';
      g.fillRect(Math.floor(rand() * 126), Math.floor(14 + rand() * 72), 2, 2);
    }
    // HUD score line
    drawType(g, '1UP 042800', 64, 9, { role: 'led', size: 14, fill: '#22e8ff', maxWidth: 120 });
    // Alien invader formation rows
    const rowColors = ['#ff4fa3', '#ffd23f', '#63ff9b'];
    for (let r = 0; r < 3; r++) {
      g.fillStyle = rowColors[r];
      for (let col = 0; col < 5; col++) {
        const ax = 18 + col * 22;
        const ay = 22 + r * 14;
        g.fillRect(ax + 2, ay, 8, 4);
        g.fillRect(ax, ay + 4, 12, 4);
        g.fillRect(ax + 2, ay + 8, 2, 2);
        g.fillRect(ax + 8, ay + 8, 2, 2);
      }
    }
    // Laser bolts + player starfighter
    g.fillStyle = '#ff6b1a';
    g.fillRect(63, 56, 2, 8);
    g.fillRect(63, 40, 2, 6);
    g.fillStyle = '#ffffff';
    g.fillRect(62, 68, 4, 4);
    g.fillRect(58, 72, 12, 4);
    g.fillRect(55, 76, 18, 3);
    drawType(g, 'INSERT COIN', 64, 89, { role: 'led', size: 14, fill: '#ffd23f', maxWidth: 116 });
  } else {
    // Classic pixel maze attract screen
    drawType(g, 'HIGH 99500', 64, 9, { role: 'led', size: 14, fill: '#ffd23f', maxWidth: 120 });
    g.strokeStyle = '#2b55ff';
    g.lineWidth = 3;
    g.strokeRect(8, 16, 112, 62);
    g.strokeRect(22, 26, 28, 16);
    g.strokeRect(78, 26, 28, 16);
    g.strokeRect(48, 46, 32, 18);
    // Pellets
    g.fillStyle = '#ffe699';
    for (let px = 15; px <= 112; px += 10) {
      g.fillRect(px, 20, 2, 2);
      g.fillRect(px, 70, 2, 2);
    }
    // Chaser + ghosts
    g.fillStyle = '#ffd23f';
    g.fillRect(30, 52, 9, 9);
    g.fillStyle = '#ff4fa3';
    g.fillRect(88, 52, 8, 9);
    g.fillStyle = '#22e8ff';
    g.fillRect(102, 52, 8, 9);
    drawType(g, 'READY!', 64, 88, { role: 'led', size: 14, fill: '#ff7a1f', maxWidth: 116 });
  }
  // Subtle CRT scanlines
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 128, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function buildSetPieces({ kit, layout, floorY }) {
  const { box, mat, sign, addCollider } = kit;
  const animated = new THREE.Group();
  animated.name = 'setpiece_animated';
  animated.userData.dynamic = true;
  kit.group.add(animated);
  const ticking = []; // (dt) => void
  const resets = [];
  const parts = {};

  // A box in the animated group (kit.box puts everything in the map group; these must stay out of static batching).
  const liveBox = (x0, y0, z0, x1, y1, z1, material, name) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.name = name;
    animated.add(m);
    return m;
  };
  const liveMat = (options) => {
    const m = new THREE.MeshBasicMaterial(options);
    m.userData.animated = true;
    return m;
  };

  // --- Hallway: stepped 1986 arcade cabinets -------------------------------------------------------------------------------
  {
    const A = SET_PIECES.arcade;
    const f = A.facing; // +1: the wall is at wallZ and the cabinets face +z (into the hallway)
    const at = (a) => A.wallZ + f * a; // a point `a` metres out from the wall
    const span = (a0, a1) => [Math.min(at(a0), at(a1)), Math.max(at(a0), at(a1))];
    const zBox = (x0, y0, a0, x1, y1, a1, material, opts = {}) => {
      const [z0, z1] = span(a0, a1);
      return box(x0, y0, z0, x1, y1, z1, material, { collide: false, ...opts });
    };
    const [c0, c1] = span(0, A.depth);
    addCollider(A.x0, 0, c0, A.x1, A.height, c1).name = 'setpiece_arcade';
    addCollider(A.x0, A.height, c0, A.x1, A.height + perchCap, c1).ignoreShots = true; // the topper: nothing to stand on (a hop from the prop beside it)
    const games = [
      { name: 'PAC-SHOPPER', body: 0x2b2f8f, trim: 0xffd23f, art: '#ffd23f', ball: 0xffd23f, screen: 'maze' },
      { name: 'GALAXY RAIDERS', body: 0x1f1f24, trim: 0x22e8ff, art: '#22e8ff', ball: 0x22e8ff, screen: 'space', live: true },
      { name: 'STREET MALL II', body: 0x8f1f3a, trim: 0xff7a1f, art: '#ff7a1f', ball: 0xff4fa3, screen: 'maze' },
      { name: 'OUT OF ORDER', body: 0x3a3a40, trim: 0xff2fa8, art: '#ff2fa8', ball: 0xe0352b, screen: 'dead' },
    ];
    const w = (A.x1 - A.x0) / games.length;
    const d = A.depth; // 0.85
    const dark = mat(0x0c0d10, { roughness: 0.2 });
    const panel = mat(0x23242b);
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const coinDoorMat = mat(0x1b1c22, atmosphere.surfaces.metal);
    const rejectGlow = mat(0xff6b1a, { emissive: 0xff6b1a, emissiveIntensity: 0.9 });
    const btnColors = [mat(0xe0352b), mat(0xffd23f), mat(0x3a86ff)];
    const btnWhite = mat(0xf4f1e8);
    // Two shared pixel-art attract-mode textures reused across cabinets (NOT one unique canvas per cabinet)
    const attractSpaceTex = makeArcadeAttractTexture('space');
    const attractMazeTex = makeArcadeAttractTexture('maze');
    const dimMazeMat = new THREE.MeshBasicMaterial({ map: attractMazeTex, color: 0x7b8899 });

    // Classic stepped 1986 side-cheek profile (extruded in X, spanning local a = 0.02..0.85, y = 0..1.90)
    const sideProfile = new THREE.Shape();
    sideProfile.moveTo(0.02, 0);
    sideProfile.lineTo(0.68, 0);
    sideProfile.lineTo(0.68, 0.86);
    sideProfile.lineTo(d, 0.89); // protruding control deck front
    sideProfile.lineTo(d, 1.00);
    sideProfile.lineTo(0.60, 1.05); // deeply recessed CRT bay (~0.18 m back from marquee)
    sideProfile.lineTo(0.56, 1.56);
    sideProfile.lineTo(0.80, 1.62); // overhanging backlit marquee box
    sideProfile.lineTo(0.80, A.height);
    sideProfile.lineTo(0.02, A.height);
    sideProfile.closePath();

    games.forEach((game, i) => {
      const x0 = A.x0 + i * w + 0.025;
      const x1 = x0 + w - 0.05;
      const cx = (x0 + x1) / 2;
      const cw = x1 - x0;
      const cheekT = 0.036;
      const bodyMat = mat(game.body);
      const trimMat = mat(game.trim);

      // Left & right stepped side cheeks + contrasting T-molding edge strips
      for (const sx of [x0, x1 - cheekT]) {
        const cheek = new THREE.Mesh(new THREE.ExtrudeGeometry(sideProfile, { depth: cheekT, bevelEnabled: false }), bodyMat);
        cheek.rotation.y = f > 0 ? -Math.PI / 2 : Math.PI / 2;
        cheek.position.set(f > 0 ? sx + cheekT : sx, 0, A.wallZ);
        cheek.name = 'arcade_cabinet';
        kit.group.add(cheek);
        // Bright T-molding edge segments along pedestal front, control deck edge & marquee cheek
        zBox(sx + 0.006, 0.06, 0.675, sx + cheekT - 0.006, 0.86, 0.692, trimMat);
        zBox(sx + 0.006, 0.88, d - 0.01, sx + cheekT - 0.006, 1.005, d + 0.006, trimMat);
        zBox(sx + 0.006, 1.615, 0.795, sx + cheekT - 0.006, A.height, 0.812, trimMat);
      }
      // Lower pedestal core (with recessed dark toe-kick) & upper rear cabinet carcass
      zBox(x0 + cheekT, 0, 0.02, x1 - cheekT, 0.08, 0.60, dark); // recessed toe-kick
      zBox(x0 + cheekT, 0.08, 0.02, x1 - cheekT, 0.88, 0.66, bodyMat); // lower pedestal
      zBox(x0 + cheekT, 0.88, 0.02, x1 - cheekT, 1.62, 0.48, bodyMat); // rear cabinet behind CRT recess
      // Recessed coin door with twin glowing orange 25¢ coin-reject buttons & lower coin return cup
      const cdW = 0.28;
      zBox(cx - cdW / 2, 0.34, 0.655, cx + cdW / 2, 0.72, 0.682, coinDoorMat, { name: 'arcade_coin_door' }); // outer frame
      zBox(cx - cdW / 2 + 0.025, 0.365, 0.665, cx + cdW / 2 - 0.025, 0.695, 0.674, dark); // recessed inner door
      for (const dx of [-0.055, 0.055]) {
        zBox(cx + dx - 0.022, 0.56, 0.674, cx + dx + 0.022, 0.62, 0.692, rejectGlow); // glowing orange 25c reject button
        zBox(cx + dx - 0.020, 0.42, 0.674, cx + dx + 0.020, 0.48, 0.684, coinDoorMat); // coin return pocket
      }
      zBox(cx - 0.01, 0.51, 0.674, cx + 0.01, 0.535, 0.692, chrome); // keyhole lock

      // Protruding angled control deck + cylindrical ball-top joystick + round buttons
      const deckW = cw - cheekT * 2;
      zBox(x0 + cheekT, 0.86, 0.58, x1 - cheekT, 0.94, d - 0.01, panel, { name: 'arcade_controls' });
      const deckTop = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.036, 0.28), panel);
      deckTop.position.set(cx, 0.96, at(0.71));
      deckTop.rotation.x = f * 0.16;
      kit.group.add(deckTop);
      // Ball-top joystick (left side of control deck)
      const jx = cx - 0.13, jz = at(0.73), jy = 0.975;
      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 8), dark);
      washer.position.set(jx, jy, jz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.068, 6), chrome);
      shaft.position.set(jx, jy + 0.036, jz);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), mat(game.ball));
      ball.position.set(jx, jy + 0.075, jz);
      kit.group.add(washer, shaft, ball);
      // Round arcade action buttons (3) + 1P/2P start buttons
      for (let b = 0; b < 3; b++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.016, 8), btnColors[b]);
        btn.position.set(cx + 0.03 + b * 0.055, jy + 0.004 + (b % 2) * 0.004, at(0.74 - (b % 2) * 0.03));
        kit.group.add(btn);
      }
      for (let s = 0; s < 2; s++) {
        const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.014, 8), btnWhite);
        sb.position.set(cx - 0.03 + s * 0.045, jy + 0.015, at(0.65));
        kit.group.add(sb);
      }

      // Deeply recessed tilted CRT bezel (~0.18 m recessed behind marquee overhang) + pixel-art screen
      const scrW = deckW - 0.09;
      const scrH = 0.40;
      const scrY = 1.30;
      const scrA = 0.54;
      const scrTilt = -f * 0.22; // tilted slightly upward toward standing player
      // 4-sided dark beveled CRT surround framing the recessed screen
      zBox(x0 + cheekT, 1.03, 0.48, x1 - cheekT, 1.11, 0.60, dark); // lower bezel
      zBox(x0 + cheekT, 1.50, 0.48, x1 - cheekT, 1.62, 0.58, dark); // upper bezel
      zBox(x0 + cheekT, 1.11, 0.48, x0 + cheekT + 0.045, 1.50, 0.58, dark); // left bezel
      zBox(x1 - cheekT - 0.045, 1.11, 0.48, x1 - cheekT, 1.50, 0.58, dark); // right bezel
      if (game.live) {
        // GALAXY RAIDERS still runs its pixel-art attract mode (animated in `animated` group so static batcher leaves it alone).
        const screenMat = liveMat({ map: attractSpaceTex, color: 0xffffff, toneMapped: false });
        const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), screenMat);
        scrMesh.position.set(cx, scrY, at(scrA));
        scrMesh.rotation.set(scrTilt, f < 0 ? Math.PI : 0, 0);
        scrMesh.name = 'arcade_attract_screen';
        animated.add(scrMesh);
        let t = 0;
        ticking.push((dt) => {
          t += dt;
          const pulse = Math.sin(t * 7) > 0.6 ? 0.10 : 0;
          screenMat.color.setHSL((0.52 + t * 0.09) % 1, 0.42, 0.76 + pulse);
        });
        resets.push(() => { t = 0; screenMat.color.setHex(0xffffff); });
      } else if (game.screen === 'maze') {
        const scrMesh = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), dimMazeMat);
        scrMesh.position.set(cx, scrY, at(scrA));
        scrMesh.rotation.set(scrTilt, f < 0 ? Math.PI : 0, 0);
        scrMesh.name = 'arcade_dead_screen';
        kit.group.add(scrMesh);
      } else {
        const scrMesh = new THREE.Mesh(new THREE.BoxGeometry(scrW, scrH, 0.02), dark);
        scrMesh.position.set(cx, scrY, at(scrA - 0.01));
        scrMesh.rotation.x = scrTilt;
        scrMesh.name = 'arcade_dead_screen';
        kit.group.add(scrMesh);
      }

      // Overhanging backlit marquee box with retainer rails + marquee art
      zBox(x0 + cheekT, 1.62, 0.02, x1 - cheekT, A.height, 0.79, bodyMat);
      zBox(x0 + cheekT, 1.615, 0.79, x1 - cheekT, 1.64, 0.815, dark); // bottom marquee retainer
      zBox(x0 + cheekT, A.height - 0.025, 0.79, x1 - cheekT, A.height, 0.815, dark); // top marquee retainer
      sign(game.name, { x: cx, y: 1.76, z: at(0.802), width: deckW - 0.02, height: 0.21, facing: f, background: '#0c0d10', color: game.art, font: 'arcade' });

      if (game.name === 'OUT OF ORDER') { // yellow caution tape crossed across the recessed bay
        const tape = mat(0xf2c230);
        zBox(x0 + 0.02, 1.28, 0.70, x1 - 0.02, 1.34, 0.715, tape).rotation.z = 0.26;
        zBox(x0 + 0.02, 1.28, 0.72, x1 - 0.02, 1.34, 0.735, tape).rotation.z = -0.26;
      }
    });
    parts.arcade = { collider: [A.x0, c0, A.x1, c1] };
  }

  // --- Start room: the recessed-bezel CRT TV wall with speaker louvers, knobs & rabbit ears --------------------------------
  {
    const T = SET_PIECES.tvWall;
    const front = T.wallZ - T.depth;
    const standTop = 0.45;
    addCollider(T.x0, 0, front, T.x1, 1.95, T.wallZ).name = 'setpiece_tv_wall';
    addCollider(T.x0, 1.95, front, T.x1, 1.95 + perchCap, T.wallZ).ignoreShots = true; // the topper: nothing to stand on (a hop from the crates)
    // Wood TV credenza stand with recessed toe-kick & overhanging top lip
    box(T.x0 + 0.06, 0, front + 0.06, T.x1 - 0.06, 0.06, T.wallZ - 0.01, mat(0x1f1713), { collide: false });
    box(T.x0 + 0.02, 0.06, front + 0.02, T.x1 - 0.02, standTop - 0.04, T.wallZ - 0.01, mat(0x3b2a20), { collide: false, name: 'tv_stand' });
    box(T.x0, standTop - 0.04, front, T.x1, standTop, T.wallZ - 0.01, mat(0x4f3829), { collide: false });

    const staticTexture = makeStaticTexture();
    const ads = [makeAdTexture(0), makeAdTexture(1)];
    const cols = 4;
    const rows = 3;
    const cw = (T.x1 - T.x0) / cols;
    const rh = 0.5;
    const shell = [mat(0x2a2a2e), mat(0x6b5a48), mat(0x3a3530)];
    const bezelMat = mat(0x1a1a1f);
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const louverMat = mat(0x0f1014);
    const powerRed = mat(0xd62839);
    const screens = [];
    const rand = seededRandom(31);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = T.x0 + c * cw + 0.03;
        const x1 = x0 + cw - 0.06;
        const y0 = standTop + r * rh + 0.02;
        const y1 = y0 + rh - 0.04;
        const z0 = front + 0.07 + rand() * 0.06; // slightly uneven stack
        const shMat = shell[(r + c) % shell.length];
        // Main rear CRT cabinet housing (behind the beveled front bezel)
        box(x0, y0, z0 + 0.035, x1, y1, T.wallZ - 0.02, shMat, { collide: false, name: 'tv_shell' });
        // Front beveled bezel surround (45 mm deep recess around the CRT screen on the left, control strip on the right)
        const scrX0 = x0 + 0.048, scrX1 = x1 - 0.145;
        const scrY0 = y0 + 0.052, scrY1 = y1 - 0.052;
        box(x0, y0, z0 - 0.01, x1, scrY0, z0 + 0.035, shMat, { collide: false }); // bottom bezel
        box(x0, scrY1, z0 - 0.01, x1, y1, z0 + 0.035, shMat, { collide: false }); // top bezel
        box(x0, scrY0, z0 - 0.01, scrX0, scrY1, z0 + 0.035, shMat, { collide: false }); // left bezel
        box(scrX1, scrY0, z0 - 0.01, x1, scrY1, z0 + 0.035, shMat, { collide: false }); // right control panel cheek
        // Inner dark CRT bevel collar
        box(scrX0, scrY0, z0 + 0.002, scrX1, scrY0 + 0.016, z0 + 0.035, bezelMat, { collide: false });
        box(scrX0, scrY1 - 0.016, z0 + 0.002, scrX1, scrY1, z0 + 0.035, bezelMat, { collide: false });
        box(scrX0, scrY0 + 0.016, z0 + 0.002, scrX0 + 0.016, scrY1 - 0.016, z0 + 0.035, bezelMat, { collide: false });
        box(scrX1 - 0.016, scrY0 + 0.016, z0 + 0.002, scrX1, scrY1 - 0.016, z0 + 0.035, bezelMat, { collide: false });

        // Right-hand control strip: twin VHF/UHF tuning knobs, power button & 4 speaker louver slits
        const ctrlX = (scrX1 + x1) / 2;
        for (const ky of [y1 - 0.11, y1 - 0.19]) {
          const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.026, 8), chrome);
          knob.position.set(ctrlX, ky, z0 - 0.02);
          knob.rotation.x = Math.PI / 2;
          kit.group.add(knob);
        }
        box(ctrlX - 0.014, y1 - 0.255, z0 - 0.022, ctrlX + 0.014, y1 - 0.235, z0 - 0.01, powerRed, { collide: false }); // power switch
        for (let lv = 0; lv < 4; lv++) {
          const ly = y0 + 0.065 + lv * 0.032;
          box(scrX1 + 0.022, ly, z0 - 0.016, x1 - 0.022, ly + 0.014, z0 - 0.01, louverMat, { collide: false });
        }

        // Recessed CRT screen inside the bezel
        const texture = staticTexture.clone();
        texture.offset.set(rand(), rand());
        const material = liveMat({ map: texture, color: 0xdfe8ee });
        liveBox(scrX0 + 0.016, scrY0 + 0.016, z0 + 0.022, scrX1 - 0.016, scrY1 - 0.016, z0 + 0.034, material, 'tv_screen');
        const dead = r === 2 && c === 0; // one set has died for good
        if (dead) { material.map = null; material.color.set(0x0b0c0e); }
        screens.push({ material, texture, dead, ad: (r === 1 && (c === 1 || c === 2)) });

        // Top row: V-shaped telescoping chrome rabbit-ear antennas
        if (r === rows - 1) {
          const ax = (x0 + x1) / 2;
          const az = z0 + 0.16;
          const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.028, 8), bezelMat);
          puck.position.set(ax, y1 + 0.014, az);
          kit.group.add(puck);
          for (const side of [-1, 1]) {
            const len = 0.36 + ((c + (side > 0 ? 1 : 0)) % 2) * 0.08;
            const tilt = side * (0.44 + (c % 2) * 0.08);
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, len, 6), chrome);
            rod.position.set(ax + Math.sin(tilt) * (len / 2), y1 + 0.02 + Math.cos(tilt) * (len / 2), az);
            rod.rotation.z = -tilt;
            const tip = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 5), chrome);
            tip.position.set(ax + Math.sin(tilt) * len, y1 + 0.02 + Math.cos(tilt) * len, az);
            kit.group.add(rod, tip);
          }
        }
      }
    }
    let t = 0;
    let frameTimer = 0;
    ticking.push((dt) => {
      t += dt;
      frameTimer -= dt;
      if (frameTimer > 0) return;
      frameTimer = 1 / 15; // static at 15 fps
      const adOn = (t % 7) < 4; // the ad plays 4 s out of every 7, then dissolves into static
      const adFrame = Math.floor(t / 1.2) % 2;
      for (const s of screens) {
        if (s.dead) continue;
        if (s.ad && adOn) {
          s.material.map = ads[adFrame];
        } else {
          s.material.map = s.texture;
          s.texture.offset.set(Math.random(), Math.random());
        }
      }
    });
    resets.push(() => { t = 0; frameTimer = 0; });
    parts.tvWall = { screens, collider: [T.x0, front, T.x1, T.wallZ] };
  }

  // --- Mega Mart: the collapsed PYRAMID OF SAVINGS on a 3D cardboard plinth, metallic-rimmed cans (zero collision) ----------
  {
    const P = SET_PIECES.pyramid;
    const canGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.118, 10);
    const rimGeo = new THREE.CylinderGeometry(0.057, 0.057, 0.010, 10);
    const labels = [mat(0xc8102e), mat(0xffd23f), mat(0x2f6fb5), mat(0x3aa35b)];
    const rimMat = mat(0xc8cfd6, atmosphere.surfaces.metal);
    const cardboard = mat(0xc79a5b, atmosphere.surfaces.cardboard);
    const cardboardDark = mat(0x9a7340, atmosphere.surfaces.cardboard);
    const rand = seededRandom(19);
    const cans = new THREE.Group();
    cans.name = 'setpiece_pyramid';
    kit.group.add(cans);

    // 3D corrugated cardboard display plinth base under the standing pyramid
    const plinthH = 0.12;
    box(P.x0 + 0.18, 0, P.z0 + 0.12, P.x0 + 0.60, 0.02, P.z0 + 1.04, cardboardDark, { collide: false }); // recessed base skirt
    box(P.x0 + 0.15, 0.02, P.z0 + 0.09, P.x0 + 0.63, plinthH - 0.015, P.z0 + 1.07, cardboard, { collide: false, name: 'pyramid_plinth' });
    box(P.x0 + 0.13, plinthH - 0.015, P.z0 + 0.07, P.x0 + 0.65, plinthH, P.z0 + 1.09, cardboardDark, { collide: false }); // top tray lip

    const tmpQ = new THREE.Quaternion();
    const tmpE = new THREE.Euler();
    const up = new THREE.Vector3();
    const put = (x, y, z, rx, rz, i) => {
      const ry = rand() * Math.PI;
      const body = new THREE.Mesh(canGeo, labels[i % labels.length]);
      body.position.set(x, y, z);
      body.rotation.set(rx, ry, rz);
      body.name = 'pyramid_can';
      cans.add(body);
      // Metallic aluminum top & bottom rims aligned with the can's axis
      tmpE.set(rx, ry, rz);
      tmpQ.setFromEuler(tmpE);
      for (const s of [-1, 1]) {
        up.set(0, s * 0.062, 0).applyQuaternion(tmpQ);
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(x + up.x, y + up.y, z + up.z);
        rim.quaternion.copy(tmpQ);
        cans.add(rim);
      }
    };
    // What's left standing: the bottom two rows of a pyramid perched squarely on the cardboard plinth.
    let i = 0;
    for (let row = 0; row < 2; row++) {
      for (let k = 0; k < 6 - row * 2; k++) {
        put(P.x0 + 0.39 + (row % 2) * 0.06, plinthH + 0.067 + row * 0.134, P.z0 + 0.25 + row * 0.12 + k * 0.12, 0, 0, i++);
      }
    }
    // The rest: rolled across the corner on the floor, on their sides.
    for (let k = 0; k < 26; k++) {
      put(P.x0 + 0.06 + rand() * (P.x1 - P.x0 - 0.12), 0.057, P.z0 + 1.12 + rand() * (P.z1 - P.z0 - 1.12), Math.PI / 2, rand() * Math.PI, i++);
    }
    // Its sign, knocked flat.
    const card = sign('PYRAMID OF SAVINGS!', { x: P.x0 + 0.45, y: 0.02, z: P.z1 - 0.5, width: 0.8, height: 0.3, facing: 1, background: '#ffd23f', color: '#c8102e', style: 'ribbon', font: 'clearance' });
    card.rotation.set(-Math.PI / 2, 0, 0.3);
    parts.pyramid = { cans };
  }

  // --- Level 2: the mannequin display (rounded heads, sculpted shoes, stepped circular plinths) ----------------------------
  {
    const M = SET_PIECES.mannequins;
    const y = (h) => floorY + h;
    addCollider(M.x0, floorY, M.z0, M.x1, y(2.0), M.z1).name = 'setpiece_mannequins';
    box(M.x0 + 0.03, floorY, M.z0 + 0.03, M.x1 - 0.03, y(0.04), M.z1 - 0.03, mat(0x2a1838), { collide: false }); // dark recessed skirt
    box(M.x0, y(0.04), M.z0, M.x1, y(0.15), M.z1, mat(0xe9dcc8), { collide: false, name: 'mannequin_platform' });
    const skin = mat(0xe8dccb, { roughness: 0.35 });
    const chrome = mat(0xc4c9ce, atmosphere.surfaces.metal);
    const shoeMat = mat(0x26202c);
    const clothes = [mat(0xff8ab3), mat(0x7fd3c8), mat(0xc9b6e4)];
    const figure = (x, z, turn, { headless = false, tilt = 0, point = false, outfit }) => {
      const g = new THREE.Group();
      g.position.set(x, y(0.15), z);
      g.rotation.y = turn;
      const part = (w, h, d, px, py, material, rz = 0, pz = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        m.position.set(px, py, pz);
        m.rotation.z = rz;
        g.add(m);
        return m;
      };
      const addCyl = (rt, rb, h, px, py, material, seg = 12) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
        m.position.set(px, py, 0);
        g.add(m);
        return m;
      };
      // Stepped circular chrome/cream plinth + cylindrical chrome stand pole (matching atriumStorefronts.js)
      addCyl(0.24, 0.26, 0.034, 0, 0.017, chrome, 14);
      addCyl(0.18, 0.19, 0.024, 0, 0.046, mat(0xf6efe4), 14);
      addCyl(0.022, 0.022, 0.14, 0, 0.12, chrome, 8);
      // Shoes + legs
      for (const sx of [-0.095, 0.095]) {
        part(0.115, 0.068, 0.21, sx, 0.092, shoeMat, 0, 0.04);
        part(0.105, 0.72, 0.115, sx, 0.48, skin);
      }
      part(0.36, 0.2, 0.22, 0, 0.92, outfit); // hips
      part(0.38, 0.04, 0.23, 0, 1.02, shoeMat); // waist belt
      part(0.42, 0.54, 0.24, 0, 1.30, outfit); // torso
      addCyl(0.052, 0.058, 0.11, 0, 1.62, skin, 8); // cylindrical neck
      part(0.095, 0.58, 0.10, -0.28, 1.28, skin, 0.1); // left arm, hanging
      if (point) { // the right arm raised, pointing out at the walkway
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.095, 0.10), skin); // (reaches ~10 cm past the collider)
        arm.position.set(0.41, 1.48, 0);
        arm.rotation.z = 0.25;
        g.add(arm);
      } else part(0.095, 0.58, 0.10, 0.28, 1.28, skin, -0.1);
      if (!headless) {
        const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), skin);
        head.position.set(0, 1.81, 0);
        head.scale.set(0.92, 1.12, 0.98);
        head.rotation.z = tilt;
        g.add(head);
      }
      g.name = 'mannequin';
      kit.group.add(g);
      return g;
    };
    figure(M.x0 + 0.4, (M.z0 + M.z1) / 2, -Math.PI / 2, { outfit: clothes[0], tilt: 0.35, point: true }); // head cocked, pointing out at you
    figure((M.x0 + M.x1) / 2, (M.z0 + M.z1) / 2, Math.PI, { outfit: clothes[1] }); // facing the wall
    figure(M.x1 - 0.4, (M.z0 + M.z1) / 2, -0.4, { outfit: clothes[2], headless: true });
    // Rounded severed head resting on the floor in front
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), skin);
    head.scale.set(0.92, 1.12, 0.98);
    head.position.set(M.x1 - 0.55, y(0.27), M.z1 + 0.35);
    head.rotation.set(0.4, 0.8, Math.PI / 2);
    head.name = 'mannequin_head';
    kit.group.add(head);
    sign('NEW SEASON · SAME SHOPPERS', { x: (M.x0 + M.x1) / 2, y: y(2.25), z: layout.hallway.minZ + 0.02, width: 2.0, height: 0.32, facing: 1, background: '#2a1838', color: '#ff9ec7', style: 'boutique', font: 'hoffmanSub' });
    parts.mannequins = { collider: [M.x0, M.z0, M.x1, M.z1] };
  }

  return {
    parts,
    update(dt) {
      if (!atmosphere.ambient.enabled) return; // (Graphics > Dust and flickering lights off: the screens hold still)
      for (const tick of ticking) tick(dt);
    },
    reset() {
      for (const r of resets) r();
    },
  };
}
