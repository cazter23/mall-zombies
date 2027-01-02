import { printTexture } from './hazardArt.ts';
import { drawType } from '../../world/typeKit.ts';
// =============================================================================
// HAZARD SWITCHES (docs/archive/hazards-plan.md): the thing you walk up to and throw, one model per hazard
// (config/hazards.ts `switchStyle`):
//   'breaker'   the Electrified Fountain's industrial breaker box (knife switch, voltage needle, beacon)
//   'valve'     the Fryer Blast's gas-line valve on a riser pipe (red handwheel that spins while it vents, oil gauge)
//   'firePull'  the Fire Sprinklers' red wall pull station with a horn/strobe above it (the handle stays pulled)
//   'paging'    the PA System Lure's paging panel (ALL CALL button, speaker grille, gooseneck mic, ON AIR lamp)
//   'rheostat'  the Projector Overdrive's vintage Art Deco booth rheostat (brass frame, amp meter, overdrive lever)
// Every one carries the same status read-out (config/hazards.ts `switchStatus`): a lamp (green ready, a slow blink
// while it runs, amber while it recharges) and a strip that is full when ready, runs down while active and refills
// over the cooldown.
//
// buildHazardSwitch(style, { position, normal, postBottomY, offset }) -> { rig, show(phase, progress, dt) }
//   rig        a THREE.Group to add to the scene, `userData.dynamic` (never a flagged child mesh: tests/staticBatch.test.js)
//   show(...)  every tick: phase 'ready' | 'active' | 'cooldown', progress 0..1 (what the strip shows), dt for spins
// Still parts of one material are merged into one mesh (a switch is 6 to 9 draw calls); no lights are made.
// Local frame: +Z faces out of the wall (along `normal`), the front face of the body sits at z = 0.
// =============================================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hazards } from '../../config/hazards.ts';
import type { HazardStripConfig } from '../../config/hazards.ts';

export type HazardSwitchPhase = 'ready' | 'active' | 'cooldown';
export type HazardSwitchShow = (phase: HazardSwitchPhase, progress: number, dt: number) => void;

export interface HazardSwitchPlacement {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  postBottomY?: number;
  offset?: number;
}

export interface HazardSwitch {
  rig: THREE.Group;
  show: HazardSwitchShow;
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

// A cylinder along `axis` ('y' upright, 'z' pointing out of the wall).
function cylinder(rTop: number, rBottom: number, h: number, segments: number, x = 0, y = 0, z = 0, axis: 'y' | 'z' = 'y'): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** One mesh from several geometries that share a material (the sources are freed). */
function merged(geometries: THREE.BufferGeometry[], material: THREE.Material, name: string): THREE.Mesh {
  const geometry = mergeGeometries(geometries, false);
  if (!geometry) throw new Error(`hazard switch: could not merge geometry for "${name}"`);
  for (const g of geometries) g.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  return mesh;
}

const pbr = (color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.12, flatShading: true, ...opts });
const pbrMetal = (color: number): THREE.MeshStandardMaterial => pbr(color, { roughness: 0.34, metalness: 0.62 });
const basic = (color: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color });

/**
 * The lamp + recharge strip every switch shares. `lampGeometries` are merged into one lit-looking (unlit) mesh;
 * the strip is a dark back with a fill that scales from its left end.
 */
function statusReadout(rig: THREE.Group, lampGeometries: THREE.BufferGeometry[], strip: HazardStripConfig): HazardSwitchShow {
  const s = hazards.switchStatus;
  const lampMat = basic(s.readyColor);
  rig.add(merged(lampGeometries, lampMat, 'hazard_switch_lamp'));

  rig.add(merged([box(strip.width + 0.012, strip.height + 0.012, 0.01, strip.x, strip.y, 0.005)], basic(s.stripBackColor), 'hazard_switch_strip_back'));
  const fillGeometry = box(strip.width, strip.height, 0.01, strip.width / 2, 0, 0);
  const fillMat = basic(s.readyColor);
  const fill = new THREE.Mesh(fillGeometry, fillMat);
  fill.name = 'hazard_switch_strip';
  fill.position.set(strip.x - strip.width / 2, strip.y, 0.012);
  rig.add(fill);

  const ready = new THREE.Color(s.readyColor);
  const active = new THREE.Color(s.activeColor);
  const blink = new THREE.Color(s.activeBlinkColor);
  const cooldown = new THREE.Color(s.cooldownColor);
  let time = 0;
  return function show(phase, progress, dt) {
    time += dt;
    if (phase === 'active') {
      const k = 0.5 + 0.5 * Math.sin(time * Math.PI * 2 * s.activeBlinkHz);
      lampMat.color.copy(active).lerp(blink, k * 0.6);
      fillMat.color.copy(active);
    } else {
      const c = phase === 'cooldown' ? cooldown : ready;
      lampMat.color.copy(c);
      fillMat.color.copy(c);
    }
    fill.scale.x = Math.max(0.001, Math.min(1, progress));
  };
}

// --- 'breaker': the fountain's breaker box (the look phase 1 built, merged) ---
function move(current: number, target: number, phase: HazardSwitchPhase, dt: number): number {
  return phase === 'ready' ? target : THREE.MathUtils.damp(current, target, 21, dt);
}

function buildBreaker(rig: THREE.Group, { position, postBottomY }: { position: THREE.Vector3; postBottomY?: number }): HazardSwitchShow {
  const c = hazards.switchBox;
  const { width: w, height: h, depth: d } = c;
  const cabinet = [box(w, h, d, 0, 0, -d / 2)];
  if (typeof postBottomY === 'number' && position.y - h / 2 > postBottomY + 0.02) {
    const postH = position.y - h / 2 - postBottomY;
    cabinet.push(box(c.postWidth, postH, c.postWidth, 0, -h / 2 - postH / 2, -d / 2)); // down to the rim it stands on
  }
  rig.add(merged(cabinet, pbr(c.cabinetColor), 'hazard_breaker_cabinet'));

  const bars = [];
  const ticks = [];
  for (const ySign of [1, -1]) {
    const barY = ySign * (h / 2 - 0.045);
    bars.push(box(w - 0.04, 0.05, 0.02, 0, barY, 0.025));
    for (let i = -2; i <= 2; i += 2) ticks.push(box(0.04, 0.052, 0.015, i * 0.055, barY, 0.045));
  }
  rig.add(merged(bars, pbr(c.trimColor), 'hazard_breaker_trim'));
  rig.add(merged(ticks, pbr(c.stripeDarkColor), 'hazard_breaker_stripes'));
  const metalMat = pbrMetal(c.metalColor);
  rig.add(merged([box(0.11, 0.03, 0.11, 0, h / 2 + 0.015, -d / 2)], metalMat, 'hazard_breaker_beacon_base'));
  rig.add(merged([box(0.12, 0.09, 0.02, -0.085, 0.075, 0.025)], basic(c.meterBgColor), 'hazard_breaker_meter'));

  const needlePivot = new THREE.Group();
  needlePivot.position.set(-0.085, 0.045, 0.045);
  needlePivot.add(merged([box(0.012, 0.055, 0.01, 0, 0.024, 0)], basic(c.needleColor), 'hazard_breaker_needle'));
  rig.add(needlePivot);

  const handlePivot = new THREE.Group();
  handlePivot.position.set(0.075, 0.01, 0.03);
  handlePivot.add(merged([box(0.018, 0.16, 0.025, -0.035, 0.06, 0.02), box(0.018, 0.16, 0.025, 0.035, 0.06, 0.02)], metalMat, 'hazard_breaker_blades'));
  handlePivot.add(merged([box(0.11, 0.042, 0.045, 0, 0.13, 0.035)], pbr(c.handleColor), 'hazard_breaker_handle'));
  rig.add(handlePivot);

  // Lamp: the beacon dome on top + the indicator on the front.
  const status = statusReadout(rig, [box(0.08, 0.07, 0.08, 0, h / 2 + 0.065, -d / 2), box(0.075, 0.075, 0.03, -0.085, -0.055, 0.03)], c.strip);
  return (phase, progress, dt) => {
    handlePivot.rotation.x = move(handlePivot.rotation.x, c.handleAngles[phase], phase, dt);
    needlePivot.rotation.z = move(needlePivot.rotation.z, c.needleAngles[phase], phase, dt);
    status(phase, progress, dt);
  };
}

// --- 'firePull': a wall pull station with a horn/strobe above ---
function buildFirePull(rig: THREE.Group): HazardSwitchShow {
  const c = hazards.firePull;
  const { width: w, height: h, depth: d } = c;
  rig.add(merged([box(w, h, d, 0, 0, -d / 2)], pbr(c.bodyColor, { roughness: 0.42 }), 'hazard_firepull_body'));
  // The darker bezel round the front, the white band where "FIRE" would be printed, and the horn's grille slots.
  const bezel = [box(w + 0.016, 0.012, 0.012, 0, h / 2 - 0.004, 0.002), box(w + 0.016, 0.012, 0.012, 0, -h / 2 + 0.004, 0.002),
    box(0.012, h, 0.012, w / 2 + 0.002, 0, 0.002), box(0.012, h, 0.012, -w / 2 - 0.002, 0, 0.002)];
  for (let i = -1; i <= 1; i++) bezel.push(box(c.strobe.width - 0.03, 0.008, 0.006, 0, c.strobe.y - 0.024 + i * 0.012 - 0.004, 0.004));
  rig.add(merged(bezel, pbrMetal(c.bezelColor), 'hazard_firepull_bezel'));
  rig.add(merged([box(w - 0.03, 0.035, 0.008, 0, h / 2 - 0.05, 0.004)], basic(c.bandColor), 'hazard_firepull_band'));
  rig.add(merged([box(c.strobe.width, c.strobe.height, c.strobe.depth, 0, c.strobe.y, -c.strobe.depth / 2)], pbr(c.strobe.housingColor, { roughness: 0.42 }), 'hazard_firepull_horn'));

  // The handle: a T-bar on a stem, hinged at its top; thrown, it swings down and out and stays there.
  const handlePivot = new THREE.Group();
  handlePivot.position.set(0, 0.035, 0.0);
  handlePivot.add(merged([box(0.03, 0.05, 0.02, 0, -0.025, 0.012), box(0.11, 0.032, 0.03, 0, -0.055, 0.02)], pbr(c.handleColor, { roughness: 0.38 }), 'hazard_firepull_handle'));
  rig.add(handlePivot);

  // Lamp: the strobe lens on the horn's front.
  const status = statusReadout(rig, [box(c.strobe.width - 0.04, 0.03, 0.02, 0, c.strobe.y + 0.017, 0.008)], c.strip);
  return (phase, progress, dt) => {
    handlePivot.rotation.x = move(handlePivot.rotation.x, phase === 'ready' ? 0 : c.handlePulledAngle, phase, dt);
    status(phase, progress, dt);
  };
}

// --- 'valve': a gas-line valve on a riser pipe from the floor ---
function buildValve(rig: THREE.Group, { position, postBottomY = 0 }: { position: THREE.Vector3; postBottomY?: number }): HazardSwitchShow {
  const c = hazards.valve;
  const b = c.body;
  const bodyZ = -b.depth / 2;
  const pipeTop = -b.height / 2;
  const pipeBottom = postBottomY - position.y;
  const pipeH = pipeTop - pipeBottom;
  rig.add(merged([
    cylinder(c.pipeRadius, c.pipeRadius, pipeH, 12, 0, pipeBottom + pipeH / 2, bodyZ),
    cylinder(c.flangeRadius, c.flangeRadius, 0.03, 12, 0, pipeBottom + 0.015, bodyZ),
    cylinder(0.015, 0.015, 0.08, 8, 0, b.height / 2 + 0.04, bodyZ), // the gauge's stalk
    box(c.strip.width + 0.03, c.strip.height + 0.03, -bodyZ, 0, c.strip.y, bodyZ / 2), // the clamp plate the strip sits on
  ], pbrMetal(c.pipeColor), 'hazard_valve_pipe'));
  // A yellow/black safety collar half-way up the riser.
  const collarY = pipeBottom + pipeH * 0.45;
  rig.add(merged([0, 2].map((i) => cylinder(c.pipeRadius + 0.006, c.pipeRadius + 0.006, 0.04, 12, 0, collarY + i * 0.04, bodyZ)), pbr(c.collarColor), 'hazard_valve_collar'));
  rig.add(merged([cylinder(c.pipeRadius + 0.006, c.pipeRadius + 0.006, 0.04, 12, 0, collarY + 0.04, bodyZ)], pbr(c.collarDarkColor), 'hazard_valve_collar_dark'));
  rig.add(merged([
    box(b.width, b.height, b.depth, 0, 0, bodyZ),
    cylinder(0.03, 0.03, c.wheel.z, 10, 0, 0, c.wheel.z / 2, 'z'), // the bonnet out to the wheel
  ], pbrMetal(b.color), 'hazard_valve_body'));

  // The handwheel: rim, three spokes, hub.
  const wheel = new THREE.Group();
  wheel.position.set(0, 0, c.wheel.z);
  const rim = new THREE.TorusGeometry(c.wheel.radius, c.wheel.tube, 8, 22);
  const parts = [rim, cylinder(0.03, 0.03, 0.03, 10, 0, 0, 0, 'z')];
  for (let i = 0; i < 3; i++) {
    const spoke = box(0.018, c.wheel.radius, 0.018, 0, c.wheel.radius / 2, 0);
    spoke.rotateZ((i * Math.PI * 2) / 3);
    parts.push(spoke);
  }
  wheel.add(merged(parts, pbr(c.wheel.color, { roughness: 0.4 }), 'hazard_valve_wheel'));
  rig.add(wheel);

  // The oil-temperature gauge on its stalk, facing out; its needle swings into the red while it vents.
  const g = c.gauge;
  rig.add(merged([cylinder(g.radius, g.radius, g.depth, 18, 0, g.y, bodyZ, 'z')], pbrMetal(g.rimColor), 'hazard_valve_gauge'));
  rig.add(merged([cylinder(g.radius - 0.01, g.radius - 0.01, 0.006, 18, 0, g.y, bodyZ + g.depth / 2 + 0.003, 'z')], basic(g.faceColor), 'hazard_valve_gauge_face'));
  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, g.y, bodyZ + g.depth / 2 + 0.009);
  needlePivot.add(merged([box(0.008, g.radius * 0.8, 0.004, 0, g.radius * 0.4, 0)], basic(g.needleColor), 'hazard_valve_needle'));
  rig.add(needlePivot);

  const status = statusReadout(rig, [box(c.lamp.size, c.lamp.size, c.lamp.size, 0, c.lamp.y, bodyZ)], c.strip);
  return (phase, progress, dt) => {
    if (phase === 'active') wheel.rotation.z -= c.wheel.spinPerSecond * dt;
    needlePivot.rotation.z = move(needlePivot.rotation.z, c.needleAngles[phase], phase, dt);
    status(phase, progress, dt);
  };
}

// --- 'paging': a wall paging panel ---
function buildPaging(rig: THREE.Group): HazardSwitchShow {
  const c = hazards.paging;
  const { width: w, height: h, depth: d } = c;
  // Housing + the mic's base on top.
  rig.add(merged([box(w, h, d, 0, 0, -d / 2), box(0.05, 0.03, 0.05, w / 2 - 0.06, h / 2 + 0.015, -0.03)], pbr(c.housingColor), 'hazard_paging_housing'));
  // Speaker grille slots (top right) and the gooseneck mic.
  const dark = [];
  for (let i = 0; i < 5; i++) dark.push(box(0.11, 0.012, 0.006, 0.07, 0.165 - i * 0.026, 0.003));
  rig.add(merged(dark, pbr(c.grilleColor), 'hazard_paging_grille'));
  const neck = cylinder(0.008, 0.008, 0.15, 6, 0, 0.075, 0);
  const head = cylinder(0.022, 0.022, 0.06, 10, 0, 0.17, 0);
  const mic = merged([neck, head], pbrMetal(c.micColor), 'hazard_paging_mic');
  mic.position.set(w / 2 - 0.06, h / 2 + 0.03, -0.03);
  mic.rotation.x = c.micLean;
  rig.add(mic);
  // ALL CALL label plate and the big red button (pressed in while it broadcasts).
  rig.add(merged([box(0.16, 0.03, 0.006, 0, 0.03, 0.003)], pbr(c.plateColor), 'hazard_paging_plate'));
  const button = merged([cylinder(0.045, 0.045, 0.03, 18, 0, 0, 0, 'z')], pbr(c.buttonColor, { roughness: 0.35 }), 'hazard_paging_button');
  button.position.set(0, -0.05, 0.015);
  rig.add(button);

  const status = statusReadout(rig, [box(c.lamp.width, c.lamp.height, 0.012, c.lamp.x, c.lamp.y, 0.006)], c.strip);
  return (phase, progress, dt) => {
    button.position.z = move(button.position.z, phase === 'active' ? 0.015 - c.buttonPress : 0.015, phase, dt);
    status(phase, progress, dt);
  };
}

// --- 'rheostat': a vintage Art Deco cinema arc-lamp rheostat ---
function buildRheostat(rig: THREE.Group): HazardSwitchShow {
  const c = hazards.rheostat;
  const { width: w, height: h, depth: d } = c;
  rig.add(merged([box(w, h, d, 0, 0, -d / 2)], pbr(c.housingColor, { roughness: 0.48 }), 'hazard_rheostat_housing'));

  // Art Deco brass bezel rails, top pedestal for the indicator dome, and meter bezel.
  const trim = [
    box(w + 0.02, 0.026, 0.024, 0, h / 2 - 0.006, 0.002),
    box(w + 0.02, 0.026, 0.024, 0, -h / 2 + 0.006, 0.002),
    box(0.022, h, 0.02, -w / 2 - 0.004, 0, 0.002),
    box(0.022, h, 0.02, w / 2 + 0.004, 0, 0.002),
    box(c.lamp.width + 0.036, 0.028, c.lamp.depth + 0.024, c.lamp.x, h / 2 + 0.014, -d / 2),
  ];
  rig.add(merged(trim, pbrMetal(c.trimColor), 'hazard_rheostat_trim'));

  // Dark vertical lever track on the right and cooling louvres below the amp meter.
  const slots = [box(0.032, 0.21, 0.014, 0.082, 0.02, 0.004)];
  for (let i = 0; i < 3; i++) {
    slots.push(box(0.11, 0.012, 0.008, -0.068, -0.035 - i * 0.026, 0.004));
  }
  rig.add(merged(slots, pbr(c.slotColor), 'hazard_rheostat_slots'));

  // Amp-meter face + rotating needle on the upper left.
  rig.add(merged([box(0.125, 0.095, 0.016, -0.068, 0.085, 0.008)], basic(c.meterBgColor), 'hazard_rheostat_meter'));
  const needlePivot = new THREE.Group();
  needlePivot.position.set(-0.068, 0.052, 0.022);
  needlePivot.add(merged([box(0.011, 0.058, 0.008, 0, 0.026, 0)], basic(c.needleColor), 'hazard_rheostat_needle'));
  rig.add(needlePivot);

  // Overdrive dimmer lever: pivots upward out of its slot when thrown.
  const handlePivot = new THREE.Group();
  handlePivot.position.set(0.082, 0.02, 0.008);
  handlePivot.add(merged([box(0.016, 0.016, 0.11, 0, 0, 0.052)], pbrMetal(c.metalColor), 'hazard_rheostat_arm'));
  handlePivot.add(merged([cylinder(0.024, 0.024, 0.068, 12, 0, 0, 0.105, 'y')], pbr(c.handleColor, { roughness: 0.35 }), 'hazard_rheostat_knob'));
  rig.add(handlePivot);

  const l = c.lamp;
  const status = statusReadout(rig, [box(l.width, l.height, l.depth, l.x, l.y, -d / 2)], c.strip);
  return (phase, progress, dt) => {
    handlePivot.rotation.x = move(handlePivot.rotation.x, c.handleAngles[phase], phase, dt);
    needlePivot.rotation.z = move(needlePivot.rotation.z, c.needleAngles[phase], phase, dt);
    status(phase, progress, dt);
  };
}

const PLATES: Record<HazardSwitchStyle, readonly [string, number, number, number, string, string]> = {
  breaker: ['KEEP DRY', .31, .195, .054, '#25191b', '#ffcb45'],
  firePull: ['FIRE', .16, .09, .009, '#a91621', '#fff6e3'],
  paging: ['ALL CALL', .16, .03, .007, '#302123', '#ffcc58'],
  rheostat: ['ARC LAMP', .26, .168, .003, '#edca82', '#281a29'],
  valve: ['PRESSURE RELEASE', .265, -.285, .004, '#302123', '#ffcb45'],
};

const DIALS: Partial<Record<HazardSwitchStyle, readonly [number, number, number, number]>> = {
  breaker: [-.085, .045, .036, .061],
  valve: [0, .2, -.038, .048],
  rheostat: [-.068, .052, .017, .063],
};

// Printed enamel plates sit clear of the moving hardware. Coordinates are local to the panel.
function finishPanel(rig: THREE.Group, style: HazardSwitchStyle): void {
  const [label, width, y, z, ink, enamel] = PLATES[style];
  const map = printTexture(512, 96, c => {
    c.fillStyle = enamel;
    c.fillRect(0, 0, 512, 96);
    c.strokeStyle = ink;
    c.lineWidth = 4;
    c.strokeRect(6, 6, 500, 84);
    drawType(c, label, 256, 48, { role: 'hazard', size: 66, maxWidth: 414, fill: ink });
    for (const x of [28, 484]) {
      c.fillStyle = '#999790';
      c.beginPath();
      c.arc(x, 48, 11, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = ink;
      c.fillRect(x - 7, 46, 14, 4);
    }
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(width, width * .1875), new THREE.MeshBasicMaterial({ map }));
  plate.name = 'hazard_enamel_plate';
  plate.position.set(0, y, z);
  rig.add(plate);
  if (style === 'valve') rig.add(merged([box(width + .01, .059, .062, 0, y, -.03)], pbrMetal(0x69686b), 'hazard_plate_clamp'));

  const dial = DIALS[style];
  if (!dial) return;
  const [cx, cy, cz, radius] = dial;
  const ticks = [];
  for (let i = -5; i <= 5; i++) {
    const tick = box(.003, i % 2 ? .007 : .012, .001, 0, radius, 0);
    tick.rotateZ(i * .181);
    tick.translate(cx, cy, cz);
    ticks.push(tick);
  }
  rig.add(merged(ticks, basic(0x352638), 'hazard_gauge_ticks'));
}

type HazardSwitchStyle = 'breaker' | 'firePull' | 'valve' | 'paging' | 'rheostat';
type SwitchBuild = (rig: THREE.Group, opts: { position: THREE.Vector3; postBottomY?: number }) => HazardSwitchShow;

const builders: Record<HazardSwitchStyle, SwitchBuild> = { breaker: buildBreaker, firePull: buildFirePull, valve: buildValve, paging: buildPaging, rheostat: buildRheostat };
const HAZARD_SWITCH_STYLES = Object.keys(builders);

const isHazardSwitchStyle = (style: string): style is HazardSwitchStyle => Object.hasOwn(builders, style);

/** Builds a hazard's switch at `position` facing `normal`, `offset` metres out along it. */
export function buildHazardSwitch(style: string, { position, normal, postBottomY, offset = 0 }: HazardSwitchPlacement): HazardSwitch {
  if (!isHazardSwitchStyle(style)) throw new Error(`unknown hazard switch style "${style}" (${HAZARD_SWITCH_STYLES.join(', ')})`);
  const build = builders[style];
  const rig = new THREE.Group();
  rig.name = `hazard_switch_${style}`;
  rig.userData.dynamic = true;
  rig.position.set(position.x, position.y, position.z).addScaledVector(normal, offset);
  rig.rotation.y = Math.atan2(normal.x, normal.z);
  const show = build(rig, { position, postBottomY });
  finishPanel(rig, style);
  show('ready', 1, 0);
  return { rig, show };
}
