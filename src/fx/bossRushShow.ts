// =============================================================================
// BOSS RUSH SHOW ("Main Event at the Galleria"): browser-side spectacle for
// Boss Rush mode, modeled directly on fx/vanLights.ts (no real Three.js lights
// added, zero shader rebuilds, purely visual/audio).
//
//   1. Entrance Spotlight Rig: up to 2 vertical skylight-to-floor additive cones
//      + glowing floor rings locking onto the entrance lead and newly spawned bosses.
//   2. Four Corner Skylight Searchlights: angled concert/pageant beams sweeping
//      across the Grand Atrium court, converging onto entrances & Phase 2 shifts,
//      and strobing in signature dual-tone boss palettes (Kettle red/blue,
//      Skylar vaporwave magenta/cyan, Lorraine sunset storm, etc.).
//   3. Real 3D Atrium Stage Lighting: smoothly animates the unbatched Atrium
//      skylight, volumetric sun shafts, Atrium point lights, and mall dusk via
//      map.setAtriumStageLight() — midnight velvet intermission house lights on breaks, deep blackout
//      on entrances, dramatic per-boss 3D lighting during fights.
//   4. North-Balcony 5-Lamp Bout Marquee: suspended beneath the north Upper Ring
//      lip facing -Z toward the player spawn, showing live bout progress.
//   5. Defeat Burst & Round 5 Victory Celebration: extra confetti burst on defeat,
//      and a 2.6 s golden fountain celebration + fade before the receipt.
// =============================================================================

import * as THREE from 'three';
import { bossComfort } from '../config/bosses.ts';
import { bossRush } from '../config/bossRush.ts';
import { look } from '../config/look.ts';
import { fontFor } from '../world/typeKit.ts';
import type { EventBus, BossSpawnEvent, BossPhaseEvent, BossEntranceLeadEvent, BossAmbushHijackEvent, RoundEvent } from '../game/events.ts';
import type { ZoneGradingMoodStage } from './zoneGrading.ts';

interface Disposable {
  dispose(): void;
}

interface BossZombieLike {
  isAlive: boolean;
  position: THREE.Vector3;
  type: { id: string; speechlessSeconds?: number };
  introDuration?: number;
  introTimer?: number;
  phaseShiftTimer?: number;
  enraged?: boolean;
  eldritchPhase?: number;
  state?: string;
}

interface StageLightPreset {
  dusk: number;
  skylightColor: number;
  skylightEmissive: number;
  skylightIntensity: number;
  shaftColor: number;
  shaftOpacity: number;
  lampColor: number;
  lampIntensity: number;
  beamOpacity: number;
  beams: readonly number[];
}

interface StageLightState {
  dusk: number;
  skylightColor: THREE.Color;
  skylightEmissive: THREE.Color;
  skylightIntensity: number;
  shaftColor: THREE.Color;
  shaftOpacity: number;
  lampColor: THREE.Color;
  lampIntensity: number;
  beamOpacity: number;
}

interface BoutCard {
  hex: number;
}

interface SpotlightSlot {
  group: THREE.Group;
  cone: THREE.Mesh;
  ring: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  target: BossZombieLike | null;
  remaining: number;
  total: number;
  fallbackPos: THREE.Vector3;
}

interface TrackerSlot {
  group: THREE.Group;
  cone: THREE.Mesh;
  ring: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

export interface SearchlightSlot {
  pivot: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  index: number;
}

interface PulseSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
  maxRadius: number;
}

interface LeadState {
  id: string;
  position: THREE.Vector3;
  remaining: number;
  sparkTimer: number;
  ambush: boolean;
  fakeout: boolean;
}

interface DeathHoldState {
  presetKey: string;
  stageMood: ZoneGradingMoodStage | null;
  rimBoost: number;
}

interface BossRushRulesLike {
  bossOrder?: readonly unknown[] | null;
  victoryRound?: number | null;
}

export interface BossRushShowOptions {
  scene: THREE.Scene;
  map?: { group?: THREE.Object3D; setAtriumStageLight?: ((light: StageLightState | null) => void) | null } | null;
  effects?: { splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[], count: number): void } | null;
  events?: Pick<EventBus, 'on'> | null;
  state?: {
    mode?: string;
    over?: boolean;
    running?: boolean;
    winPending?: boolean;
    machineLockdown?: boolean;
  } | null;
  sound?: { play?(name: string): void } | null;
  rounds?: { round?: number } | null;
  getRules?: (() => BossRushRulesLike | null | undefined) | null;
  hud?: unknown;
  doc?: Document | null;
}

export interface BossRushShow {
  root: THREE.Group;
  marqueeGroup: THREE.Group;
  searchlights: SearchlightSlot[];
  trackers: TrackerSlot[];
  readonly celebrating: boolean;
  readonly ambushPhase: string;
  readonly finaleStage: string;
  readonly openingPhase: string;
  readonly inOpening: boolean;
  readonly openingLitBulbs: number;
  readonly clearedIds: Set<string>;
  readonly overtime: boolean;
  getStageMood(options?: { ignoreOver?: boolean }): ZoneGradingMoodStage | null;
  getRimBoost(options?: { ignoreOver?: boolean }): number;
  startVictory(onReceipt: (() => void) | null): void;
  triggerSpotlight(zombie: BossZombieLike | null | undefined, duration?: number): void;
  update(dt: number): void;
  reset(): void;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function verticalRamp(n = 16): THREE.DataTexture {
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const value = Math.round(255 * Math.sin(Math.PI * Math.pow(t, 0.72)));
    data.set([value, value, value, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, 1, n);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function beamRamp(n = 16): THREE.DataTexture {
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    // v = 1 at apex (brightest), fading smoothly toward v = 0 at far end
    const t = i / (n - 1);
    const value = Math.round(255 * Math.pow(t, 1.35) * (1 - 0.25 * Math.pow(t, 4)));
    data.set([value, value, value, 255], i * 4);
  }
  const texture = new THREE.DataTexture(data, 1, n);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function makeMarqueeCanvas(doc: Document | null): HTMLCanvasElement | null {
  if (!doc) return null;
  const canvas = doc.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  return canvas;
}

export function createBossRushShow({
  scene,
  map = null,
  effects = null,
  events = null,
  state = null,
  sound = null,
  rounds = null,
  getRules = null,
  doc = globalThis.document ?? null,
}: BossRushShowOptions): BossRushShow {
  const cfg = bossRush.show;
  const mq = cfg.marquee;
  const boutCards = cfg.boutCards as Record<string, BoutCard | undefined>;
  const worldLights = cfg.worldLights as Record<string, StageLightPreset | undefined>;
  const stageGrades = cfg.stageGrades as Record<string, ZoneGradingMoodStage | undefined>;
  const owned: Disposable[] = [];
  const keep = <T extends Disposable>(thing: T): T => (owned.push(thing), thing);

  const root = new THREE.Group();
  root.name = 'bossRushShow';
  root.userData.dynamic = true;
  root.visible = false;
  scene.add(root);

  // --- 1. Entrance Spotlights (2 reusable slots for single & double-boss Overtime) ---
  const spotCfg = cfg.spotlight;
  const coneAlpha = keep(verticalRamp(16));
  const coneGeo = keep(new THREE.ConeGeometry(spotCfg.baseRadius, 1, 18, 1, true));
  const ringGeo = keep(new THREE.RingGeometry(spotCfg.ringInner, spotCfg.ringOuter, 28));
  ringGeo.rotateX(-Math.PI / 2);

  const spotlights: SpotlightSlot[] = [0, 1].map(() => {
    const group = new THREE.Group();
    group.visible = false;
    const coneMat = keep(new THREE.MeshBasicMaterial({
      color: 0xffffff, alphaMap: coneAlpha, transparent: true, opacity: spotCfg.opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const ringMat = keep(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: spotCfg.ringOpacity,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const cone = new THREE.Mesh(coneGeo, coneMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    group.add(cone, ring);
    root.add(group);
    return { group, cone, ring, coneMat, ringMat, target: null, remaining: 0, total: spotCfg.durationSeconds, fallbackPos: new THREE.Vector3() };
  });
  let nextSpot = 0;

  // --- 1b. Persistent Boss Visibility Tracking Halos (2 reusable slots following living bosses in dark lighting) ---
  const trkCfg = cfg.bossTracker;
  const trkConeGeo = keep(new THREE.ConeGeometry(trkCfg.baseRadius, 1, 16, 1, true));
  const trkRingGeo = keep(new THREE.RingGeometry(trkCfg.ringInner, trkCfg.ringOuter, 26));
  trkRingGeo.rotateX(-Math.PI / 2);
  const trackers: TrackerSlot[] = [0, 1].map(() => {
    const group = new THREE.Group();
    group.visible = false;
    const coneMat = keep(new THREE.MeshBasicMaterial({
      color: 0xffffff, alphaMap: coneAlpha, transparent: true, opacity: trkCfg.opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const ringMat = keep(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: trkCfg.ringOpacity,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const cone = new THREE.Mesh(trkConeGeo, coneMat);
    const ring = new THREE.Mesh(trkRingGeo, ringMat);
    group.add(cone, ring);
    root.add(group);
    return { group, cone, ring, coneMat, ringMat };
  });

  // --- 2. Four Corner Skylight Concert Searchlights ---
  const slCfg = cfg.searchlights;
  const slAlpha = keep(beamRamp(16));
  // Cone points along +Z with apex at pivot origin (0,0,0) so `pivot.lookAt(target)` aims the beam directly at `target`.
  const slGeo = keep(new THREE.ConeGeometry(slCfg.radius, slCfg.length, 14, 1, true));
  slGeo.translate(0, -slCfg.length / 2, 0);
  slGeo.rotateX(-Math.PI / 2);
  const searchlights: SearchlightSlot[] = slCfg.corners.map((corner, index) => {
    const pivot = new THREE.Group();
    pivot.position.set(corner[0], corner[1], corner[2]);
    pivot.visible = false;
    const mat = keep(new THREE.MeshBasicMaterial({
      color: 0xffd23f, alphaMap: slAlpha, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const mesh = new THREE.Mesh(slGeo, mat);
    pivot.add(mesh);
    root.add(pivot);
    return { pivot, mat, index };
  });
  const aimPoint = new THREE.Vector3();

  // --- 3. Defeat & Phase-Shift expanding floor pulse rings (3 reusable slots) ---
  const pulseGeo = keep(new THREE.RingGeometry(0.78, 1.0, 28));
  pulseGeo.rotateX(-Math.PI / 2);
  const pulses: PulseSlot[] = [0, 1, 2].map(() => {
    const mat = keep(new THREE.MeshBasicMaterial({
      color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    }));
    const mesh = new THREE.Mesh(pulseGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, mat, age: 0, duration: cfg.defeatBurst.ringSeconds, maxRadius: cfg.defeatBurst.ringRadius };
  });
  let nextPulse = 0;

  // --- 4. North-Balcony 5-Lamp Bout Marquee ---
  const marqueeGroup = new THREE.Group();
  marqueeGroup.name = 'bossRushMarquee';
  root.add(marqueeGroup);

  const mw = mq.width;
  const mh = mq.yTop - mq.yBottom;
  const md = mq.zBack - mq.zFront;
  const my = (mq.yBottom + mq.yTop) / 2;
  const mz = (mq.zFront + mq.zBack) / 2;

  const caseMat = keep(new THREE.MeshStandardMaterial({ color: 0x261d30, roughness: 0.45, metalness: 0.2 }));
  const brassMat = keep(new THREE.MeshStandardMaterial({ color: 0xd4ad52, roughness: 0.3, metalness: 0.7 }));
  const chromeMat = keep(new THREE.MeshStandardMaterial({ color: 0xa4b4b7, roughness: 0.25, metalness: 0.75 }));

  const caseMesh = new THREE.Mesh(keep(new THREE.BoxGeometry(mw, mh, md)), caseMat);
  caseMesh.position.set(mq.x, my, mz);
  marqueeGroup.add(caseMesh);

  const trimGeo = keep(new THREE.BoxGeometry(mw + 0.08, 0.045, md + 0.03));
  for (const ty of [mq.yTop - 0.022, mq.yBottom + 0.022]) {
    const trim = new THREE.Mesh(trimGeo, brassMat);
    trim.position.set(mq.x, ty, mz);
    marqueeGroup.add(trim);
  }
  const hangerH = mq.hangerTopY - mq.yTop;
  if (hangerH > 0.01) {
    const rodGeo = keep(new THREE.CylinderGeometry(0.018, 0.018, hangerH, 8));
    for (const dx of [-mw * 0.38, mw * 0.38]) {
      const rod = new THREE.Mesh(rodGeo, chromeMat);
      rod.position.set(mq.x + dx, mq.yTop + hangerH / 2, mz);
      marqueeGroup.add(rod);
    }
  }

  const canvas = makeMarqueeCanvas(doc);
  const ctx2d = canvas?.getContext?.('2d') ?? null;
  const faceTex = canvas ? keep(new THREE.CanvasTexture(canvas)) : null;
  if (faceTex) faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = keep(new THREE.MeshBasicMaterial({
    color: faceTex ? 0xffffff : 0x1e1628,
    map: faceTex,
    toneMapped: false,
  }));
  const faceMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(mw - 0.14, mh - 0.12)), faceMat);
  faceMesh.position.set(mq.x, my, mq.zFront - 0.008);
  faceMesh.rotation.y = Math.PI;
  marqueeGroup.add(faceMesh);

  const bulbGeo = keep(new THREE.SphereGeometry(0.068, 12, 8));
  const bulbs = mq.slots.map((slot, index) => {
    const mat = keep(new THREE.MeshBasicMaterial({ color: 0x3b3146, toneMapped: false }));
    const mesh = new THREE.Mesh(bulbGeo, mat);
    const span = mw - 1.1;
    const bx = mq.x + span / 2 - (span * index) / (mq.slots.length - 1);
    mesh.position.set(bx, mq.yBottom + 0.12, mq.zFront - 0.025);
    marqueeGroup.add(mesh);
    return { slot, mat, mesh };
  });

  // --- Live 3D Atrium stage light interpolation state ---
  const initLight = cfg.worldLights.intermission;
  const curLight: StageLightState = {
    dusk: initLight.dusk,
    skylightColor: new THREE.Color(initLight.skylightColor),
    skylightEmissive: new THREE.Color(initLight.skylightEmissive),
    skylightIntensity: initLight.skylightIntensity,
    shaftColor: new THREE.Color(initLight.shaftColor),
    shaftOpacity: initLight.shaftOpacity,
    lampColor: new THREE.Color(initLight.lampColor),
    lampIntensity: initLight.lampIntensity,
    beamOpacity: initLight.beamOpacity,
  };
  const tgtColorA = new THREE.Color();
  const tgtColorB = new THREE.Color();
  const tgtColorC = new THREE.Color();
  const tgtColorD = new THREE.Color();
  const tmpColor = new THREE.Color();
  let stageLightApplied = false;

  // --- Runtime state ---
  const clearedIds = new Set<string>();
  const activeIds = new Set<string>();
  const activeZombies = new Map<string, BossZombieLike>();
  let leadState: LeadState | null = null;
  let ambushPhase = 'none'; // 'none' | 'fakeout' | 'hijack' | 'live' | 'cleared'
  let overtime = false;
  let clock = 0;
  let lastDrawKey = '';
  let victoryTimer = -1;
  let victoryCallback: (() => void) | null = null;
  let finaleStage = 'none'; // 'none' | 'collapse' | 'flash' | 'dawn'
  let nextCollapseIdx = 0;
  let nextBurstIdx = 0;
  let flashFired = false;
  const lastFinalePos = new THREE.Vector3(cfg.fountainCenter[0], 2.35, cfg.fountainCenter[2]);
  let deathHold: DeathHoldState | null = null; // { presetKey, stageMood, rimBoost } held after playerDeath until reset()
  let openingActive = false;
  let openingLightUpStarted = false;
  let openingTimer = -1;
  let openingLightUpTimer = 0;
  let openingLitBulbs = 0;
  let fadeEl: HTMLDivElement | null = null;
  let flashEl: HTMLDivElement | null = null;

  function openingPhase(): string {
    if (!openingActive) return 'none';
    return openingLightUpStarted ? 'lightUp' : 'arrival';
  }

  function snapLight(preset: StageLightPreset | undefined): void {
    if (!preset) return;
    curLight.dusk = preset.dusk;
    curLight.skylightColor.setHex(preset.skylightColor);
    curLight.skylightEmissive.setHex(preset.skylightEmissive);
    curLight.skylightIntensity = preset.skylightIntensity;
    curLight.shaftColor.setHex(preset.shaftColor);
    curLight.shaftOpacity = preset.shaftOpacity;
    curLight.lampColor.setHex(preset.lampColor);
    curLight.lampIntensity = preset.lampIntensity;
    curLight.beamOpacity = preset.beamOpacity;
  }

  function clearOpening(): void {
    openingActive = false;
    openingLightUpStarted = false;
    openingTimer = -1;
    openingLightUpTimer = 0;
    openingLitBulbs = 0;
  }

  function fadeTo(opacity: number, seconds: number, bg = '#09060d'): void {
    if (!doc?.body) return;
    if (!fadeEl) {
      fadeEl = doc.createElement('div');
      fadeEl.className = 'boss-rush-fade';
      Object.assign(fadeEl.style, {
        position: 'fixed', inset: '0', background: bg, opacity: '0',
        pointerEvents: 'none', zIndex: String(cfg.victoryShow.fadeZIndex),
      });
      doc.body.append(fadeEl);
    }
    fadeEl.style.background = bg;
    fadeEl.style.transition = `opacity ${seconds}s ease-in-out`;
    fadeEl.style.opacity = String(opacity);
  }

  function flashTo(opacity: number, seconds: number, bg = '#fff8e6'): void {
    if (!doc?.body) return;
    if (!flashEl) {
      flashEl = doc.createElement('div');
      flashEl.className = 'boss-rush-flash';
      Object.assign(flashEl.style, {
        position: 'fixed', inset: '0', background: bg, opacity: '0',
        pointerEvents: 'none', zIndex: String(cfg.victoryShow.fadeZIndex + 1),
      });
      doc.body.append(flashEl);
    }
    flashEl.style.background = bg;
    flashEl.style.transition = `opacity ${seconds}s ease-out`;
    flashEl.style.opacity = String(opacity);
  }

  function redrawMarquee(): void {
    if (!ctx2d || !faceTex || !canvas) return;
    const leadId = leadState?.id ?? '';
    const openState = openingActive ? `${openingPhase()}:${openingLitBulbs}` : '';
    const key = `${overtime ? 'OT' : 'G'}|${ambushPhase}|${openState}|${leadId}|${[...activeIds].sort().join(',')}|${[...clearedIds].sort().join(',')}`;
    if (key === lastDrawKey) return;
    lastDrawKey = key;

    const W = canvas.width, H = canvas.height;
    const corrupted = ambushPhase === 'hijack' || ambushPhase === 'live';
    const openStage = openingPhase();
    ctx2d.fillStyle = corrupted ? '#12041c' : openStage === 'arrival' ? '#140f1c' : '#1b1324';
    ctx2d.fillRect(0, 0, W, H);

    if (corrupted) {
      ctx2d.fillStyle = 'rgba(255,46,166,0.09)';
      for (let sy = 6; sy < H; sy += 12) ctx2d.fillRect(0, sy, W, 3);
    }

    ctx2d.fillStyle = corrupted ? '#ff2ea6' : overtime ? '#ff4f5e' : openStage === 'arrival' ? '#7a6c8c' : '#ffd23f';
    ctx2d.font = fontFor(corrupted ? 'led' : 'readout', corrupted ? 40 : 30);
    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';
    const header = corrupted
      ? 'CHANNEL 86 · SIGNAL OVERRIDE'
      : ambushPhase === 'cleared'
        ? 'SIGNAL TERMINATED · SUNRISE 1986'
        : overtime
          ? 'OVERTIME · DOUBLE SHIFT IN PROGRESS'
          : openStage === 'arrival'
            ? 'SUNSET GALLERIA · AFTER HOURS'
            : openStage === 'lightUp'
              ? 'SUNSET GALLERIA · MANAGEMENT REVIEW'
              : (clearedIds.size >= mq.slots.length || ambushPhase === 'fakeout')
                ? 'SUNSET GALLERIA · GAUNTLET CLEARED'
                : leadState
                  ? 'NOW ENTERING THE GRAND ATRIUM'
                  : 'SUNSET GALLERIA · MAIN EVENT';
    ctx2d.fillText(header, W / 2, 34);

    ctx2d.fillStyle = corrupted ? 'rgba(62,242,255,0.65)' : overtime ? 'rgba(255,93,108,0.5)' : 'rgba(212,173,82,0.5)';
    ctx2d.fillRect(36, 58, W - 72, 3);

    const slotW = (W - 72) / mq.slots.length;
    if (corrupted) {
      const glitchWords = ['NO EXIT', 'HOURS:', 'ETERNAL', 'CH. 86', '6 / ∞'];
      const glitchSubs = ['LOCKED', 'OPEN', 'FOREVER', 'ON AIR', 'OVERRIDE'];
      glitchWords.forEach((word, i) => {
        const cx = 36 + slotW * (i + 0.5);
        ctx2d.fillStyle = i % 2 === 0 ? '#ff2ea6' : '#3ef2ff';
        ctx2d.font = fontFor('led', 32);
        ctx2d.fillText(word, cx, 88);
        ctx2d.font = fontFor('led', 20);
        ctx2d.fillStyle = '#fff0f8';
        ctx2d.fillText(glitchSubs[i], cx, 114);
      });
      faceTex.needsUpdate = true;
      return;
    }

    mq.slots.forEach((slot, i) => {
      const cx = 36 + slotW * (i + 0.5);
      if (openStage === 'arrival' || (openStage === 'lightUp' && i >= openingLitBulbs)) {
        ctx2d.fillStyle = '#3b3146';
        ctx2d.font = fontFor('readout', 24);
        ctx2d.fillText(slot.short, cx, 88);
        ctx2d.font = fontFor('official', 16);
        ctx2d.fillStyle = '#2d2438';
        ctx2d.fillText('STANDBY', cx, 114);
        return;
      }
      if (openStage === 'lightUp' && i < openingLitBulbs) {
        ctx2d.fillStyle = slot.accent;
        ctx2d.font = fontFor('readout', 24);
        ctx2d.fillText(slot.short, cx, 88);
        ctx2d.font = fontFor('official', 16);
        ctx2d.fillStyle = '#ffffff';
        ctx2d.fillText(`BOUT ${i + 1}`, cx, 114);
        return;
      }
      const isActive = activeIds.has(slot.id) || leadId === slot.id;
      const isCleared = clearedIds.has(slot.id) || ambushPhase === 'fakeout' || ambushPhase === 'cleared';

      ctx2d.fillStyle = isActive ? slot.accent : isCleared ? '#7dffb0' : '#7a6c8c';
      ctx2d.font = fontFor('readout', 24);
      ctx2d.fillText(slot.short, cx, 88);

      ctx2d.font = fontFor('official', 16);
      ctx2d.fillStyle = isActive ? '#ffffff' : isCleared ? '#ffd23f' : '#534763';
      ctx2d.fillText(leadId === slot.id ? 'ENTERING' : activeIds.has(slot.id) ? 'ON FLOOR' : isCleared ? 'CLEARED' : `BOUT ${i + 1}`, cx, 114);
    });
    faceTex.needsUpdate = true;
  }

  function triggerPulse(position: THREE.Vector3, hex: number, maxRadius = cfg.defeatBurst.ringRadius, duration = cfg.defeatBurst.ringSeconds): void {
    const pulse = pulses[nextPulse++ % pulses.length];
    pulse.age = 0;
    pulse.duration = duration;
    pulse.maxRadius = maxRadius;
    pulse.mat.color.setHex(hex);
    pulse.mesh.position.set(position.x, position.y + 0.05, position.z);
    pulse.mesh.scale.set(0.3, 0.3, 1);
    pulse.mesh.visible = true;
  }

  function triggerSpotlight(zombie: BossZombieLike | null | undefined, duration = spotCfg.durationSeconds): void {
    if (!zombie) return;
    const slot = spotlights[nextSpot++ % spotlights.length];
    const card = boutCards[zombie.type.id];
    const hex = card?.hex ?? 0xffd23f;
    slot.target = zombie;
    slot.fallbackPos.copy(zombie.position);
    slot.total = duration;
    slot.remaining = duration;
    slot.coneMat.color.setHex(hex);
    slot.ringMat.color.setHex(hex);
    slot.group.visible = true;
  }

  function triggerSpotAtPosition(position: THREE.Vector3 | null | undefined, bossId: string, duration: number): void {
    if (!position) return;
    const slot = spotlights[nextSpot++ % spotlights.length];
    const card = boutCards[bossId];
    const hex = card?.hex ?? 0xffd23f;
    slot.target = null;
    slot.fallbackPos.copy(position);
    slot.total = duration;
    slot.remaining = duration;
    slot.coneMat.color.setHex(hex);
    slot.ringMat.color.setHex(hex);
    slot.group.visible = true;
  }

  function triggerDefeatBurst(zombie: BossZombieLike | null | undefined): void {
    if (!zombie) return;
    const card = boutCards[zombie.type.id];
    const hex = card?.hex ?? 0xffd23f;
    effects?.splat(
      zombie.position.clone().setY(zombie.position.y + 1.2),
      UP,
      [hex, 0xffd23f, 0xffffff, 0xf778d6],
      cfg.defeatBurst.count,
    );
    triggerPulse(zombie.position, hex, cfg.defeatBurst.ringRadius * 1.25, cfg.defeatBurst.ringSeconds);
  }

  function reset(): void {
    clearedIds.clear();
    activeIds.clear();
    activeZombies.clear();
    leadState = null;
    ambushPhase = 'none';
    overtime = false;
    lastDrawKey = '';
    victoryTimer = -1;
    victoryCallback = null;
    finaleStage = 'none';
    nextCollapseIdx = 0;
    nextBurstIdx = 0;
    flashFired = false;
    deathHold = null;
    clearOpening();
    lastFinalePos.set(cfg.fountainCenter[0], 2.35, cfg.fountainCenter[2]);
    for (const s of spotlights) { s.remaining = 0; s.target = null; s.group.visible = false; }
    for (const t of trackers) { t.group.visible = false; }
    for (const sl of searchlights) { sl.pivot.visible = false; sl.mat.opacity = 0; }
    for (const p of pulses) { p.age = p.duration; p.mesh.visible = false; }
    if (fadeEl) { fadeEl.style.transition = 'none'; fadeEl.style.opacity = '0'; }
    if (flashEl) { flashEl.style.transition = 'none'; flashEl.style.opacity = '0'; }
    if (stageLightApplied) {
      map?.setAtriumStageLight?.(null);
      stageLightApplied = false;
    }
    redrawMarquee();
  }

  const offs: (() => void)[] = [];
  if (events) {
    offs.push(events.on('roundStart', ({ round }: RoundEvent) => {
      if (state?.mode !== 'bossRush') return;
      if (round === 1 && !overtime && clearedIds.size === 0) {
        openingActive = true;
        openingLightUpStarted = false;
        openingTimer = 0;
        openingLightUpTimer = 0;
        openingLitBulbs = 0;
        snapLight(cfg.worldLights.arrival);
        redrawMarquee();
      } else if (openingActive) {
        clearOpening();
        redrawMarquee();
      }
    }));
    offs.push(events.on('bossRushOpeningLightUp', () => {
      if (state?.mode !== 'bossRush') return;
      if (!openingActive || openingLightUpStarted) return;
      const os = cfg.openingShow;
      openingLightUpStarted = true;
      openingLightUpTimer = 0;
      openingTimer = Math.max(openingTimer, os?.arrivalSeconds ?? 1.8);
      openingLitBulbs = 1;
      redrawMarquee();
    }));
    offs.push(events.on('bossEntranceLead', ({ id, overtime: isOt, ambush, leadSeconds, position }: BossEntranceLeadEvent) => {
      if (state?.mode !== 'bossRush') return;
      if (openingActive) clearOpening();
      if (isOt) overtime = true;
      const pos = position ? position.clone() : new THREE.Vector3(cfg.fountainCenter[0], cfg.fountainCenter[1], cfg.fountainCenter[2]);
      const totalLead = leadSeconds ?? bossRush.rules.bossIntroLeadSeconds ?? 1.4;
      if (ambush) {
        // Fakeout Victory: light up golden dawn & fire celebratory fountain confetti before the hijack!
        ambushPhase = 'fakeout';
        leadState = { id: id ?? '', position: pos, remaining: totalLead + 0.4, sparkTimer: 0.45, ambush: true, fakeout: true };
        const [fx, , fz] = cfg.fountainCenter;
        effects?.splat(new THREE.Vector3(fx, 1.8, fz), UP, cfg.victoryShow.burstColors, 85);
        redrawMarquee();
        return;
      }
      leadState = { id: id ?? '', position: pos, remaining: totalLead + 0.3, sparkTimer: 0, ambush: false, fakeout: false };
      triggerSpotAtPosition(pos, id ?? '', totalLead + 0.6);
      const card = boutCards[id ?? ''];
      effects?.splat(pos.clone().setY(pos.y + 2.4), UP, [card?.hex ?? 0xffd23f, 0xffffff], 36);
      redrawMarquee();
    }));
    offs.push(events.on('bossAmbushHijack', ({ id, position }: BossAmbushHijackEvent) => {
      if (state?.mode !== 'bossRush') return;
      ambushPhase = 'hijack';
      const pos = position ? position.clone() : new THREE.Vector3(cfg.fountainCenter[0], cfg.fountainCenter[1], cfg.fountainCenter[2]);
      if (leadState) {
        leadState.fakeout = false;
        leadState.position.copy(pos);
      } else {
        leadState = { id: id ?? '', position: pos, remaining: 2.6, sparkTimer: 0, ambush: true, fakeout: false };
      }
      triggerSpotAtPosition(pos, id ?? '', 3.2);
      triggerPulse(new THREE.Vector3(pos.x, 0, pos.z), 0xff2ea6, 5.2, 0.95);
      effects?.splat(pos.clone().setY(pos.y + 1.8), UP, [0xff2ea6, 0x3ef2ff, 0xb05cff, 0xffffff], 95);
      redrawMarquee();
    }));
    offs.push(events.on('bossSpawn', ({ zombie, overtime: isOt }: BossSpawnEvent) => {
      if (state?.mode !== 'bossRush') return;
      const boss = zombie as unknown as BossZombieLike;
      if (openingActive) clearOpening();
      if (isOt) overtime = true;
      leadState = null;
      if (boss.type.id === 'anchorTenant') ambushPhase = 'live';
      else if (ambushPhase === 'fakeout' || ambushPhase === 'hijack') ambushPhase = 'none';
      activeIds.add(boss.type.id);
      activeZombies.set(boss.type.id, boss);
      const spotDuration = Math.max(spotCfg.durationSeconds, (boss.introDuration ?? 0) + 1.2);
      triggerSpotlight(boss, spotDuration);
      const card = boutCards[boss.type.id];
      triggerPulse(new THREE.Vector3(boss.position.x, Math.min(boss.position.y, 0.1), boss.position.z), card?.hex ?? 0xffd23f, 3.6, 0.85);
      redrawMarquee();
    }));
    offs.push(events.on('bossEntranceDone', ({ zombie }: { zombie?: unknown }) => {
      const boss = zombie as unknown as BossZombieLike | null | undefined;
      if (state?.mode !== 'bossRush' || !boss) return;
      const card = boutCards[boss.type.id];
      triggerPulse(new THREE.Vector3(boss.position.x, Math.min(boss.position.y, 0.1), boss.position.z), card?.hex ?? 0xffd23f, 4.0, 0.8);
    }));
    offs.push(events.on('bossPhase', ({ zombie, phase }: BossPhaseEvent) => {
      const boss = zombie as unknown as BossZombieLike | null | undefined;
      if (state?.mode !== 'bossRush' || !boss) return;
      if (phase === 'enrage' || phase === 'phase2') {
        const card = boutCards[boss.type.id];
        triggerSpotlight(boss, 2.4);
        triggerPulse(new THREE.Vector3(boss.position.x, Math.min(boss.position.y, 0.1), boss.position.z), card?.hex ?? 0xffd23f, 4.6, 0.9);
      } else if (phase === 'speechless') {
        triggerSpotlight(boss, boss.type.speechlessSeconds ?? 6);
      }
    }));
    offs.push(events.on('bossDefeated', ({ zombie }: { zombie: unknown }) => {
      if (state?.mode !== 'bossRush') return;
      const boss = zombie as unknown as BossZombieLike;
      activeIds.delete(boss.type.id);
      activeZombies.delete(boss.type.id);
      clearedIds.add(boss.type.id);
      if (boss.type.id === 'anchorTenant') {
        lastFinalePos.copy(boss.position);
        // Keep marquee corrupted until the white-gold breaking-dawn flash shatters the curse (or immediately outside startVictory).
        if (victoryTimer < 0) ambushPhase = 'cleared';
      }
      triggerDefeatBurst(boss);
      redrawMarquee();
    }));
    offs.push(events.on('runLoaded', (payload: { round?: number } = {}) => {
      if (state?.mode !== 'bossRush') return;
      const rules = getRules?.() ?? bossRush.rules;
      const curRound = payload.round ?? rounds?.round ?? 1;
      const order = rules.bossOrder ?? bossRush.rules.bossOrder;
      const victoryRound = rules.victoryRound ?? bossRush.rules.victoryRound;
      clearedIds.clear();
      activeIds.clear();
      activeZombies.clear();
      leadState = null;
      deathHold = null;
      clearOpening();
      for (let i = 0; i < Math.min(Math.max(0, curRound - 1), order.length); i++) {
        const entry = order[i];
        const ids = Array.isArray(entry) ? entry : [entry];
        for (const id of ids) if (typeof id === 'string') clearedIds.add(id);
      }
      overtime = curRound > victoryRound;
      ambushPhase = 'none';
      redrawMarquee();
    }));
    offs.push(events.on('overtimeStart', () => {
      if (state?.mode !== 'bossRush') return;
      clearOpening();
      overtime = true;
      ambushPhase = 'none';
      victoryTimer = -1;
      victoryCallback = null;
      redrawMarquee();
    }));
    offs.push(events.on('roundDiscard', () => {
      activeIds.clear();
      activeZombies.clear();
      leadState = null;
      if (ambushPhase !== 'cleared') ambushPhase = 'none';
      for (const s of spotlights) { s.remaining = 0; s.target = null; s.group.visible = false; }
      redrawMarquee();
    }));
    offs.push(events.on('playerDeath', () => {
      if (state?.mode === 'bossRush') {
        deathHold = {
          presetKey: currentWorldPresetKey(),
          stageMood: getStageMood({ ignoreOver: true }),
          rimBoost: getRimBoost({ ignoreOver: true }),
        };
      }
      activeIds.clear();
      activeZombies.clear();
      leadState = null;
      victoryTimer = -1;
      victoryCallback = null;
      finaleStage = 'none';
      clearOpening();
      redrawMarquee();
    }));
  }

  function activeBossObject(): BossZombieLike | null {
    for (const z of activeZombies.values()) {
      if (z?.isAlive) return z;
    }
    return null;
  }

  function currentWorldPresetKey(): string {
    if (deathHold) return deathHold.presetKey;
    if (victoryTimer >= 0) {
      if (finaleStage === 'collapse') return 'anchorTenantPhase3';
      return 'victory';
    }
    if (state?.winPending) return 'victory';
    if (ambushPhase === 'fakeout') return 'victory';
    if (ambushPhase === 'hijack') return 'hijack';
    if (leadState) return 'blackout';
    const live = activeBossObject();
    if ((live?.introTimer ?? 0) > 0) return live?.type.id === 'anchorTenant' ? 'hijack' : 'blackout';
    if (state?.machineLockdown) return 'lockdown';
    if (activeIds.size === 0) return openingPhase() === 'arrival' ? 'arrival' : 'intermission';
    if (overtime && activeIds.size > 1) return 'overtime';
    if (activeIds.has('anchorTenant')) {
      return (live?.eldritchPhase ?? 1) >= 3 ? 'anchorTenantPhase3' : 'anchorTenant';
    }
    const primary = [...activeIds][0];
    return worldLights[primary] ? primary : 'overtime';
  }

  function getStageMood({ ignoreOver = false } = {}): ZoneGradingMoodStage | null {
    if (state?.mode !== 'bossRush') return null;
    if (deathHold) return deathHold.stageMood;
    if (!ignoreOver && state?.over) return null;
    if (victoryTimer >= 0) {
      return (finaleStage === 'collapse' ? stageGrades.anchorTenantPhase3 : stageGrades.victory) ?? null;
    }
    if (state?.winPending || ambushPhase === 'fakeout') return stageGrades.victory ?? null;
    if (ambushPhase === 'hijack') return stageGrades.hijack ?? null;
    const live = activeBossObject();
    if (leadState || (live?.introTimer ?? 0) > 0) {
      return (live?.type.id === 'anchorTenant' ? stageGrades.hijack : stageGrades.intro) ?? null;
    }
    if (state?.machineLockdown) {
      const pulse = bossComfort.dimPhoneFlash ? 0.85 : (0.65 + 0.35 * Math.sin(clock * 8.5));
      const lock = cfg.stageGrades.lockdown;
      return { ...lock, level: lock.level * pulse };
    }
    if (activeIds.size === 0) return (openingPhase() === 'arrival' ? stageGrades.arrival : stageGrades.intermission) ?? null;
    if (overtime && activeIds.size > 1) return stageGrades.overtime ?? null;
    if (activeIds.has('anchorTenant')) {
      return ((live?.eldritchPhase ?? 1) >= 3 ? stageGrades.anchorTenantPhase3 : stageGrades.anchorTenant) ?? null;
    }
    const primary = [...activeIds][0];
    const base = stageGrades[primary] ?? cfg.stageGrades.overtime;
    if (live?.enraged) {
      return {
        ...base,
        exposure: (base.exposure ?? 1) * 0.92,
        vignette: Math.min(0.42, (base.vignette ?? 0) + 0.08),
        level: Math.min(1, base.level + 0.12),
      };
    }
    return base;
  }

  function getRimBoost({ ignoreOver = false } = {}): number {
    if (state?.mode !== 'bossRush') return 1;
    if (deathHold) return deathHold.rimBoost;
    if (!ignoreOver && state?.over) return 1;
    if (victoryTimer >= 0 || state?.winPending || ambushPhase === 'fakeout') return 1;
    if (activeIds.size > 0 || leadState || ambushPhase === 'hijack') {
      return look.zombieRim.darkStageBoost ?? 2.35;
    }
    return 1;
  }

  function startVictory(onReceipt: (() => void) | null): void {
    victoryTimer = 0;
    victoryCallback = onReceipt;
    finaleStage = 'collapse';
    nextCollapseIdx = 0;
    nextBurstIdx = 0;
    flashFired = false;
    // Hold corrupted marquee during the 2.6 s Signal Collapse until the Breaking Dawn flash clears it.
    ambushPhase = 'live';
    redrawMarquee();
  }

  function updateWorldLightingAndSearchlights(dt: number): void {
    const presetKey = currentWorldPresetKey();
    const target = worldLights[presetKey] ?? cfg.worldLights.intermission;
    const live = activeBossObject();
    const enraged = Boolean(live?.enraged);
    const inIntro = Boolean(leadState || (live?.introTimer ?? 0) > 0);
    const inShift = Boolean((live?.phaseShiftTimer ?? 0) > 0);

    // Faster snap into blackout/hijack/lockdown/victory; smooth theatrical sweep between fights and breaks.
    const rate = (presetKey === 'blackout' || presetKey === 'hijack' || presetKey === 'lockdown' || inShift) ? 8.5 : 2.8;
    const k = 1 - Math.exp(-Math.max(0, dt) * rate);

    const targetDusk = Math.min(0.96, target.dusk + (enraged && !inIntro && presetKey !== 'victory' ? 0.08 : 0));
    curLight.dusk += (targetDusk - curLight.dusk) * k;

    // Dual-tone strobing for Kettle lockdown/guard, Skylar club mode, Anchor Tenant cosmic static, and Overtime!
    // Comfort setting (`bossComfort.dimPhoneFlash` / Calm preset): replace all flashing strobes with steady blended tints.
    const calm = Boolean(bossComfort.dimPhoneFlash);
    const strobe = calm
      ? 0.5
      : (presetKey === 'lockdown' || presetKey === 'guard')
        ? (Math.sin(clock * (presetKey === 'lockdown' ? 10 : 4.5)) > 0 ? 0 : 1)
        : (presetKey === 'influencer' || presetKey === 'overtime' || presetKey === 'anchorTenant' || presetKey === 'anchorTenantPhase3' || presetKey === 'hijack')
          ? (0.5 + 0.5 * Math.sin(clock * (presetKey === 'anchorTenantPhase3' ? 9.5 : enraged ? 6 : 3.4)))
          : 0;

    tgtColorA.setHex(target.skylightColor);
    tgtColorB.setHex(target.skylightEmissive);
    tgtColorC.setHex(target.shaftColor);
    tgtColorD.setHex(target.lampColor);

    if (presetKey === 'lockdown' || (presetKey === 'guard' && enraged)) {
      const policeHex = calm ? 0x8e2444 : (strobe > 0.5 ? 0x2c7cff : 0xff223c);
      tgtColorB.setHex(policeHex);
      tgtColorC.setHex(policeHex);
      tgtColorD.setHex(policeHex);
    } else if (presetKey === 'influencer') {
      tgtColorB.lerp(tmpColor.setHex(0x3ef2ff), strobe * 0.65);
      tgtColorC.lerp(tmpColor.setHex(0x3ef2ff), strobe * 0.75);
      tgtColorD.lerp(tmpColor.setHex(0x52f2ff), strobe * 0.5);
    } else if (presetKey === 'anchorTenant' || presetKey === 'anchorTenantPhase3' || presetKey === 'hijack') {
      const cyanBlend = presetKey === 'anchorTenantPhase3' ? 0.85 : 0.55;
      tgtColorB.lerp(tmpColor.setHex(0x3ef2ff), strobe * cyanBlend);
      tgtColorC.lerp(tmpColor.setHex(0x3ef2ff), strobe * cyanBlend);
      tgtColorD.lerp(tmpColor.setHex(0xff2ea6), (1 - strobe) * 0.55);
    }

    curLight.skylightColor.lerp(tgtColorA, k);
    curLight.skylightEmissive.lerp(tgtColorB, k);
    curLight.skylightIntensity += ((target.skylightIntensity + (inShift ? 0.4 : 0)) - curLight.skylightIntensity) * k;
    curLight.shaftColor.lerp(tgtColorC, k);
    curLight.shaftOpacity += (target.shaftOpacity - curLight.shaftOpacity) * k;
    curLight.lampColor.lerp(tgtColorD, k);
    curLight.lampIntensity += (target.lampIntensity - curLight.lampIntensity) * k;
    curLight.beamOpacity += ((target.beamOpacity + (enraged ? 0.05 : 0)) - curLight.beamOpacity) * k;

    map?.setAtriumStageLight?.(curLight);
    stageLightApplied = true;

    // Update 4 Skylight Corner Concert Searchlights
    const beamsVisible = curLight.beamOpacity > 0.01;
    const focusPos = finaleStage === 'collapse'
      ? lastFinalePos
      : (leadState && !leadState.fakeout)
        ? leadState.position
        : (inIntro && !leadState?.fakeout) || inShift || live?.state === 'speechless'
          ? live?.position ?? null
          : null;
    const [fx, , fz] = cfg.fountainCenter;
    const focusId = leadState?.id ?? live?.type?.id;
    const beamColors = (inIntro && !leadState?.fakeout) && focusId
      ? [boutCards[focusId]?.hex ?? 0xffd23f, focusId === 'anchorTenant' ? 0x3ef2ff : 0xffffff]
      : target.beams;

    for (let i = 0; i < searchlights.length; i++) {
      const sl = searchlights[i];
      sl.pivot.visible = beamsVisible;
      if (!beamsVisible) continue;
      const colorHex = beamColors[i % beamColors.length];
      sl.mat.color.setHex(colorHex);
      const pulse = !calm && (presetKey === 'lockdown' || enraged) ? (0.75 + 0.25 * Math.sin(clock * 8 + i * 1.5)) : 1;
      sl.mat.opacity = curLight.beamOpacity * pulse;

      if (focusPos) {
        aimPoint.set(focusPos.x, focusPos.y + 1.0, focusPos.z);
      } else {
        const speed = enraged ? 1.55 : 0.85;
        const phase = clock * speed + i * (Math.PI / 2);
        const rx = 6.2 * Math.cos(phase);
        const rz = 6.2 * Math.sin(phase * 1.3);
        aimPoint.set(fx + rx, 0.2, fz + rz);
      }
      sl.pivot.lookAt(aimPoint);
    }
  }

  function update(dt: number): void {
    const activeMode = state ? state.mode === 'bossRush' : true;
    root.visible = activeMode;
    if (!activeMode) {
      if (stageLightApplied) {
        map?.setAtriumStageLight?.(null);
        stageLightApplied = false;
      }
      return;
    }
    clock += dt;

    // Round 1 Boss Rush theatrical opening: gameplay (game/runIntro.ts) owns the arrivalSeconds countdown and emits
    // 'bossRushOpeningLightUp'. This view stays in 'arrival' until that event arrives, then advances bulb-by-bulb light-up.
    if (openingActive && (!state || state.running)) {
      const os = cfg.openingShow;
      if (!openingLightUpStarted) {
        openingTimer = Math.min(os.arrivalSeconds, openingTimer + dt);
      } else {
        openingTimer += dt;
        openingLightUpTimer += dt;
        const lit = Math.min(mq.slots.length, Math.floor(openingLightUpTimer / os.bulbStepSeconds) + 1);
        if (lit !== openingLitBulbs) {
          openingLitBulbs = lit;
          redrawMarquee();
        }
        if (openingLightUpTimer >= os.lightUpSeconds) {
          openingActive = false;
          openingLitBulbs = mq.slots.length;
          redrawMarquee();
        }
      }
    }

    // Lead sparks shower while the entrance spotlight builds up before the boss materializes
    if (leadState) {
      leadState.remaining -= dt;
      leadState.sparkTimer -= dt;
      if (leadState.sparkTimer <= 0) {
        if (leadState.fakeout) {
          leadState.sparkTimer = 0.65;
          const [fx, , fz] = cfg.fountainCenter;
          effects?.splat(new THREE.Vector3(fx, 1.8, fz), UP, cfg.victoryShow.burstColors, 60);
        } else {
          leadState.sparkTimer = 0.22;
          const card = boutCards[leadState.id];
          effects?.splat(
            leadState.position.clone().setY(leadState.position.y + 1.4),
            UP,
            leadState.id === 'anchorTenant' ? [0xff2ea6, 0x3ef2ff, 0xb05cff] : [card?.hex ?? 0xffd23f, 0xffffff],
            16,
          );
        }
      }
      if (leadState.remaining <= 0) leadState = null;
    }

    updateWorldLightingAndSearchlights(dt);

    // Update vertical entrance spotlights
    for (const s of spotlights) {
      if (s.remaining <= 0) continue;
      s.remaining = Math.max(0, s.remaining - dt);
      if (s.remaining === 0) {
        s.group.visible = false;
        s.target = null;
        continue;
      }
      const pos = s.target?.isAlive ? s.target.position : s.fallbackPos;
      if (s.target?.isAlive) s.fallbackPos.copy(pos);
      const fade = s.remaining < spotCfg.fadeSeconds ? s.remaining / spotCfg.fadeSeconds : 1;
      const height = Math.max(2.0, spotCfg.apexY - pos.y);
      s.cone.scale.set(1, height, 1);
      s.cone.position.set(pos.x, pos.y + height / 2, pos.z);
      s.ring.position.set(pos.x, pos.y + 0.04, pos.z);
      const ringPulse = 1 + 0.09 * Math.sin(clock * 8);
      s.ring.scale.set(ringPulse, ringPulse, 1);
      s.coneMat.opacity = spotCfg.opacity * fade;
      s.ringMat.opacity = spotCfg.ringOpacity * fade;
    }

    // Update persistent soft visibility tracking halos under every living boss (dims while bright entrance spot is on that boss)
    const liveBosses = [...activeZombies.values()].filter((z) => z?.isAlive);
    for (let i = 0; i < trackers.length; i++) {
      const trk = trackers[i];
      const boss = liveBosses[i] ?? null;
      if (!boss || victoryTimer >= 0) {
        trk.group.visible = false;
        continue;
      }
      const hasBrightSpot = spotlights.some((s) => s.remaining > 0 && s.target === boss);
      const card = boutCards[boss.type.id];
      const hex = card?.hex ?? 0xffd23f;
      const pos = boss.position;
      const floorY = pos.y > 4 ? 6.3 : 0;
      const height = Math.max(2.2, trkCfg.apexY - floorY);
      trk.group.visible = true;
      trk.coneMat.color.setHex(hex);
      trk.ringMat.color.setHex(hex);
      trk.cone.scale.set(1, height, 1);
      trk.cone.position.set(pos.x, floorY + height / 2, pos.z);
      trk.ring.position.set(pos.x, floorY + 0.045, pos.z);
      const pulse = 1 + 0.06 * Math.sin(clock * 5.2 + i * 2.1);
      trk.ring.scale.set(pulse, pulse, 1);
      const dim = hasBrightSpot ? 0.35 : 1;
      trk.coneMat.opacity = trkCfg.opacity * dim;
      trk.ringMat.opacity = trkCfg.ringOpacity * dim;
    }

    // Update defeat & phase-shift expanding floor rings
    for (const p of pulses) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) { p.mesh.visible = false; continue; }
      const scale = 0.4 + t * p.maxRadius;
      p.mesh.scale.set(scale, scale, 1);
      p.mat.opacity = 0.78 * (1 - t);
    }

    // Animate 5 marquee indicator bulbs (steady alternating colours when Comfort dimPhoneFlash is enabled)
    const calmBulbs = Boolean(bossComfort.dimPhoneFlash);
    const corrupted = ambushPhase === 'hijack' || ambushPhase === 'live';
    const openStage = openingPhase();
    for (const { slot, mat } of bulbs) {
      const idx = mq.slots.indexOf(slot);
      if (openStage === 'arrival') {
        mat.color.setHex(0x262030);
      } else if (openStage === 'lightUp') {
        mat.color.setHex(idx < openingLitBulbs ? slot.hex : 0x262030);
      } else if (corrupted) {
        const strobe = calmBulbs ? (idx % 2 === 0) : (Math.sin(clock * 14 + idx * 1.4) > 0);
        mat.color.setHex(strobe ? 0xff2ea6 : 0x3ef2ff);
      } else if (ambushPhase === 'fakeout' || ambushPhase === 'cleared') {
        const glow = calmBulbs ? 0.92 : (0.8 + 0.2 * Math.sin(clock * 5 + idx));
        mat.color.copy(tmpColor.setHex(0xffd23f).multiplyScalar(glow));
      } else if (overtime) {
        const strobe = calmBulbs ? (idx % 2 === 0) : (Math.sin(clock * 7 + idx) > 0);
        mat.color.setHex(strobe ? 0xff4f5e : 0xffd23f);
      } else if (activeIds.has(slot.id) || leadState?.id === slot.id) {
        const pulse = calmBulbs ? 0.92 : (0.65 + 0.35 * Math.sin(clock * 7));
        mat.color.copy(tmpColor.setHex(slot.hex).multiplyScalar(pulse));
      } else if (clearedIds.has(slot.id)) {
        mat.color.setHex(0x7dffb0);
      } else {
        mat.color.setHex(0x3a3048);
      }
    }

    // Round 6 True Victory Finale: 3-beat Anchor Tenant ring-shatter collapse -> white-gold flash -> breaking 1986 dawn!
    if (victoryTimer >= 0) {
      const vs = cfg.victoryShow;
      const before = victoryTimer;
      victoryTimer += dt;

      // Beat 1 (0.0 -> flashAt): 3 cascading ring-shatter shockwaves + CRT static bursts + signalCollapse audio
      while (nextCollapseIdx < vs.collapseBursts.length && victoryTimer >= vs.collapseBursts[nextCollapseIdx]) {
        const ringIdx = nextCollapseIdx;
        nextCollapseIdx += 1;
        const burstPos = lastFinalePos.clone().setY(lastFinalePos.y + 1.8);
        effects?.splat(burstPos, UP, vs.collapseColors, 75 + ringIdx * 25);
        triggerPulse(
          new THREE.Vector3(lastFinalePos.x, Math.min(lastFinalePos.y, 0.1), lastFinalePos.z),
          vs.collapseColors[ringIdx % vs.collapseColors.length],
          4.8 + ringIdx * 1.4,
          0.95,
        );
        sound?.play?.('signalCollapse');
      }

      // Beat 2 (flashAt): blinding white-gold breaking-dawn flash, marquee restored, sunrise lighting snaps in!
      if (!flashFired && victoryTimer >= vs.flashAt) {
        flashFired = true;
        finaleStage = 'flash';
        ambushPhase = 'cleared';
        redrawMarquee();
        sound?.play?.('dawnBreak');
        if (bossComfort.dimPhoneFlash) flashTo(0.38, vs.flashPeakSeconds, '#1a121f');
        else flashTo(0.92, vs.flashPeakSeconds, '#fff8e6');
        const burstPos = lastFinalePos.clone().setY(lastFinalePos.y + 2.0);
        effects?.splat(burstPos, UP, [0xffffff, 0xffd23f, 0xff2ea6, 0x3ef2ff], 160);
        triggerPulse(new THREE.Vector3(lastFinalePos.x, 0.05, lastFinalePos.z), 0xffd23f, 8.5, 1.2);
      }

      // Release the white-gold flash into warm 1986 morning dawn
      const flashReleaseAt = vs.flashAt + vs.flashPeakSeconds;
      if (before < flashReleaseAt && victoryTimer >= flashReleaseAt) {
        finaleStage = 'dawn';
        flashTo(0, vs.flashFadeSeconds);
      }

      // Beat 3 (dawn): celebratory golden fountain confetti bursts under breaking morning skylight
      while (nextBurstIdx < vs.fountainBursts.length && victoryTimer >= vs.fountainBursts[nextBurstIdx]) {
        nextBurstIdx += 1;
        const [fx, , fz] = cfg.fountainCenter;
        effects?.splat(new THREE.Vector3(fx, 1.8, fz), UP, vs.burstColors, vs.burstCount);
      }

      if (before < vs.fadeFrom && victoryTimer >= vs.fadeFrom) {
        fadeTo(1, vs.receiptSeconds - vs.fadeFrom, '#1a121f');
      }
      if (victoryTimer >= vs.receiptSeconds) {
        const done = victoryCallback;
        victoryTimer = -1;
        victoryCallback = null;
        finaleStage = 'none';
        done?.();
        fadeTo(0, vs.fadeOutSeconds, '#1a121f');
        flashTo(0, 0.25);
      }
    }
  }

  redrawMarquee();

  return {
    root,
    marqueeGroup,
    searchlights,
    trackers,
    get celebrating() { return victoryTimer >= 0; },
    get ambushPhase() { return ambushPhase; },
    get finaleStage() { return finaleStage; },
    get openingPhase() { return openingPhase(); },
    get inOpening() { return openingActive && openingTimer < (cfg.openingShow?.musicAt ?? 3.0); },
    get openingLitBulbs() { return openingLitBulbs; },
    get clearedIds() { return new Set(clearedIds); },
    get overtime() { return overtime; },
    getStageMood,
    getRimBoost,
    startVictory,
    triggerSpotlight,
    update,
    reset,
    dispose() {
      for (const off of offs) off?.();
      if (stageLightApplied) {
        map?.setAtriumStageLight?.(null);
        stageLightApplied = false;
      }
      root.removeFromParent();
      for (const thing of owned) thing.dispose();
      fadeEl?.remove();
      flashEl?.remove();
    },
  };
}
