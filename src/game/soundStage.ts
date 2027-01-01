// =============================================================================
// SOUND STAGE: where every zombie sound comes from (config/spatialAudio.js; docs/spatial-audio.md). DOM-free, so the
// headless tests run it; audio/sound.js does the Web Audio side.
//   stage.play(name, { emitter, def, volume })   a zombie's sound (emitter = the zombie, or anything with a .position;
//                                                def = its config/zombies.js entry: profile, maxDistance). Placed at the
//                                                emitter and re-placed every frame while it plays (it follows the zombie).
//                                                No emitter: a plain, non-positional play.
//   stage.update(dt, active)                     once a tick: which areas you can hear into (the open portals), and the
//                                                crowd bed (sound.setCrowd) for the whole horde
//   stage.place(point, profile, out)             { x, y, z (listener space), gain, cutoffHz, level, room, surface, sendScale }
//   stage.levelAt(point)                         'clear' | 'neighbour' | 'far' | 'closed' (walls and floors)
// Walls and floors are the room-culling areas and portals (map.cullAreas / cullPortals, fx/roomCulling.js): the same area
// is clear; the next area through an OPEN portal is a little muffled (or clear when the line to it runs through the
// opening); further away is muffled; reachable only through a closed shutter (or not at all) is muffled the most; and a
// zombie on the other floor in another area is at least muffled. No raycasts against the colliders.
// The listener is the player's eye (position + eyeHeight, yaw), exactly what the camera shows.
// =============================================================================

import { audio } from '../config/audio.js';
import { spatialAudio } from '../config/spatialAudio.js';
import { gradeZoneAt } from '../fx/zoneGrading.js';
import { toListener, distanceGain, occlusionOf, worseLevel, segmentHitsBox } from '../audio/spatial.js';

/** A point in world or listener space. */
export interface SoundStagePoint {
  x: number;
  y: number;
  z: number;
}

/** The listener (the player's eye) in world space. */
export interface SoundStageListener extends SoundStagePoint {
  yaw: number;
  pitch: number;
}

/** A distance falloff profile from config/spatialAudio.js. */
export interface SpatialProfileConfig {
  ref: number;
  rolloff: number;
  max: number;
  fade?: number;
  priority: number;
  minGain?: number;
  [key: string]: unknown;
}

/** One occlusion level's gain and low-pass cutoff. */
export interface SpatialOcclusionEntry {
  gain: number;
  cutoffHz: number;
}

/** The walls-and-floors occlusion settings from config/spatialAudio.js. */
export interface SpatialOcclusionConfig {
  clear: SpatialOcclusionEntry;
  neighbour: SpatialOcclusionEntry;
  far: SpatialOcclusionEntry;
  closed: SpatialOcclusionEntry;
  floorGapMeters: number;
  doorwayPadding: number;
}

/** One floor surface's pitch and muffle from config/spatialAudio.js. */
export interface SpatialSurfaceConfig {
  pitch: number;
  cutoffHz: number;
  gain: number;
}

/** The horde crowd bed settings from config/spatialAudio.js. */
export interface SpatialCrowdConfig {
  minZombies: number;
  range: number;
  maxGain: number;
  knee: number;
  distance: number;
  updateSeconds: number;
  [key: string]: unknown;
}

/** The spatial audio config used by createSoundStage. */
export type SoundStageSpatialConfig = typeof spatialAudio;

/** The audio config pieces the sound stage reads. */
export interface SoundStageAudioConfig {
  sounds: Record<string, unknown>;
  roomOf: Record<string, string | undefined>;
  reverb: { defaultRoom: string };
}

/** An axis-aligned room/portal box from the map's cull data. */
export interface SoundStageBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** A room-culling area. */
export interface SoundStageArea extends SoundStageBox {
  id: string;
}

/** An opening between two room-culling areas. */
export interface SoundStagePortal extends SoundStageBox {
  a: string;
  b: string;
  door?: string | null;
}

/** A door's open state as the sound stage reads it. */
export interface SoundStageDoor {
  id: string;
  isOpen?: boolean;
}

/** A grade zone as read by fx/zoneGrading.js. */
export interface SoundStageGradeZone {
  grade: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  [key: string]: unknown;
}

/** The map pieces the sound stage reads. */
export interface SoundStageMap {
  cullAreas?: readonly SoundStageArea[];
  cullPortals?: readonly SoundStagePortal[];
  doors?: readonly SoundStageDoor[];
  gradeZones?: readonly SoundStageGradeZone[];
}

/** The player fields the sound stage reads. */
export interface SoundStagePlayer {
  position: SoundStagePoint;
  eyeHeight?: number;
  yaw?: number;
  pitch?: number;
}

/** Anything a zombie sound can come from. */
export interface SoundStageEmitter {
  position: SoundStagePoint;
  type?: { height?: number } | null;
}

/** A zombie as the crowd bed reads it. */
export interface SoundStageZombie extends SoundStageEmitter {
  isAlive?: boolean;
  removed?: boolean;
}

/** The sound definition fields the stage reads (config/zombies.js). */
export interface SoundStageSoundDef {
  profile?: string | null;
  maxDistance?: number | null;
}

/** The crowd bed state sent to sound.setCrowd. */
export interface SoundStageCrowd {
  gain: number;
  x: number;
  y: number;
  z: number;
  cutoffHz: number;
  count: number;
}

/** The placed-sound result (listener-space position, gain/muffle, room). */
export interface SoundStagePlaceResult {
  x: number;
  y: number;
  z: number;
  distance: number;
  level: SoundStageLevel;
  gain: number;
  cutoffHz: number;
  sendScale: number;
  room: string;
  surface: string | null;
}

/** Options for place(). */
export interface SoundStagePlaceOptions {
  volume?: number;
  surface?: string | null;
}

/** The positional recipe sound.play receives. */
export interface SoundStageSpatialPlay {
  priority: number;
  place(out: SoundStagePlaceResult): SoundStagePlaceResult;
}

/** Options for sound.play from the stage. */
export interface SoundStageSoundPlayOptions {
  volume?: number;
  pitch?: number;
  step?: number;
  spatial?: SoundStageSpatialPlay;
}

/** A playing sound handle. */
export interface SoundStageSoundHandle {
  stop?(): void;
}

/** The audio engine methods the sound stage calls. */
export interface SoundStageSound {
  play(name: string, options?: SoundStageSoundPlayOptions): SoundStageSoundHandle | null | undefined;
  setCrowd?(crowd: SoundStageCrowd): void;
}

/** Options for stage.play(). */
export interface SoundStagePlayOptions {
  emitter?: SoundStageEmitter | null;
  position?: SoundStagePoint | null;
  def?: SoundStageSoundDef | null;
  volume?: number;
  pitch?: number;
  step?: number;
  exact?: boolean;
}

/** The occlusion level of a point relative to the listener. */
export type SoundStageLevel = 'clear' | 'neighbour' | 'far' | 'closed';

/** The sound stage returned by createSoundStage. */
export interface SoundStage {
  play(name: string, options?: SoundStagePlayOptions): SoundStageSoundHandle | null | undefined;
  place(
    pointIn: SoundStagePoint,
    profile?: SpatialProfileConfig,
    out?: SoundStagePlaceResult,
    opts?: SoundStagePlaceOptions,
  ): SoundStagePlaceResult;
  levelAt(point: SoundStagePoint): SoundStageLevel;
  readonly listener: SoundStageListener;
  readonly crowd: SoundStageCrowd;
  readonly areas: string[];
  update(dt: number, active?: boolean): void;
  reset(): void;
}

/** Options supplied to createSoundStage. */
export interface SoundStageOptions {
  map: SoundStageMap;
  player: SoundStagePlayer;
  sound: SoundStageSound;
  zombies?: () => readonly SoundStageZombie[];
  cfg?: SoundStageSpatialConfig;
}

const STEP_PROFILES = new Set(['step', 'heavy']); // (from the feet, and coloured by the floor underfoot)

function createPlaceResult(): SoundStagePlaceResult {
  return { x: 0, y: 0, z: 0, distance: 0, level: 'clear', gain: 1, cutoffHz: 20000, sendScale: 0, room: 'hall', surface: null };
}

function toListenerTyped(listener: SoundStageListener, point: SoundStagePoint, out: SoundStagePoint, config: SoundStageSpatialConfig): void {
  toListener(listener, point, out, config);
}

function distanceGainTyped(d: number, profile: SpatialProfileConfig): number {
  return distanceGain(d, profile);
}

function occlusionOfTyped(level: SoundStageLevel, config: SoundStageSpatialConfig): SpatialOcclusionEntry {
  return occlusionOf(level, config);
}

function worseLevelTyped(a: SoundStageLevel, b: SoundStageLevel): SoundStageLevel {
  return worseLevel(a, b);
}

function segmentHitsBoxTyped(a: SoundStagePoint, b: SoundStagePoint, box: SoundStageBox, pad: number): boolean {
  return segmentHitsBox(a, b, box, pad);
}

function gradeZoneAtTyped(zones: readonly SoundStageGradeZone[], point: SoundStagePoint): string | null {
  return gradeZoneAt(zones, point);
}

export function createSoundStage(options: SoundStageOptions): SoundStage {
  const { map, player, sound, zombies = () => [] } = options;
  const cfg: SoundStageSpatialConfig = options.cfg ?? spatialAudio;
  const audioConfig: SoundStageAudioConfig = audio;
  const profileOf = (id: string | null | undefined): SpatialProfileConfig | undefined => {
    if (!id || !Object.hasOwn(cfg.profiles, id)) return undefined;
    return cfg.profiles[id as keyof typeof cfg.profiles] as SpatialProfileConfig;
  };
  const surfaceOfId = (id: string): SpatialSurfaceConfig | undefined => {
    if (!Object.hasOwn(cfg.surfaces, id)) return undefined;
    return cfg.surfaces[id as keyof typeof cfg.surfaces] as SpatialSurfaceConfig;
  };
  const areas = map.cullAreas ?? [];
  const portals = map.cullPortals ?? [];
  const doorById = new Map<string, SoundStageDoor>((map.doors ?? []).map((d): [string, SoundStageDoor] => [d.id, d]));
  const isOpen = (portal: SoundStagePortal): boolean => !portal.door || (doorById.get(portal.door)?.isOpen ?? true);
  const portalsOf = new Map<string, SoundStagePortal[]>(areas.map((a): [string, SoundStagePortal[]] => [a.id, []]));
  for (const p of portals) { portalsOf.get(p.a)?.push(p); portalsOf.get(p.b)?.push(p); }

  const doors = map.doors ?? [];
  const inside = (box: SoundStageBox, p: SoundStagePoint, pad: number): boolean => p.x >= box.minX - pad && p.x <= box.maxX + pad && p.y >= box.minY - pad && p.y <= box.maxY + pad
    && p.z >= box.minZ - pad && p.z <= box.maxZ + pad;
  /** The areas a point is in: its own, or both sides of an opening it stands in. [] = outside the map (the test range). */
  function areasNear(p: SoundStagePoint, out: string[] = []): string[] {
    out.length = 0;
    for (let i = 0; i < areas.length; i++) {
      const a = areas[i];
      if (inside(a, p, 0.05)) out.push(a.id);
    }
    if (out.length) return out;
    for (let i = 0; i < portals.length; i++) {
      const portal = portals[i];
      if (inside(portal, p, cfg.occlusion.doorwayPadding)) out.push(portal.a, portal.b);
    }
    return out;
  }

  // The listener, and what it can hear into: hops through open portals, and what is reachable at all (through closed ones).
  const listener: SoundStageListener = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  function readListener(): SoundStageListener {
    listener.x = player.position.x;
    listener.y = player.position.y + (player.eyeHeight ?? 1.6);
    listener.z = player.position.z;
    listener.yaw = player.yaw ?? 0;
    listener.pitch = player.pitch ?? 0;
    return listener;
  }
  let here: string[] = [];
  const hereScratch: string[] = [];
  const thereScratch: string[] = [];
  let frontierA: string[] = [];
  let frontierB: string[] = [];
  let lastDoorMask = -1;
  let graphBuilt = false;
  const hops = new Map<string, number>();
  const reach = new Set<string>();
  function sameIds(a: string[], b: string[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function walkGraph(): void {
    readListener();
    areasNear(listener, hereScratch);
    let doorMask = 0;
    for (let i = 0; i < doors.length; i++) if (doors[i].isOpen) doorMask |= 1 << (i & 30);
    if (graphBuilt && doorMask === lastDoorMask && sameIds(hereScratch, here)) return;
    graphBuilt = true;
    lastDoorMask = doorMask;
    here.length = 0;
    for (let i = 0; i < hereScratch.length; i++) here.push(hereScratch[i]);
    hops.clear(); reach.clear();
    frontierA.length = 0;
    for (let i = 0; i < here.length; i++) {
      const id = here[i];
      hops.set(id, 0); reach.add(id); frontierA.push(id);
    }
    for (let depth = 1; frontierA.length; depth++) {
      frontierB.length = 0;
      for (let i = 0; i < frontierA.length; i++) {
        const id = frontierA[i];
        const list = portalsOf.get(id);
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const p = list[j];
          if (!isOpen(p)) continue;
          const other = p.a === id ? p.b : p.a;
          if (!hops.has(other)) { hops.set(other, depth); reach.add(other); frontierB.push(other); }
        }
      }
      const tmp = frontierA; frontierA = frontierB; frontierB = tmp;
    }
    // (through closed shutters too: somewhere you could open your way to)
    frontierA.length = 0;
    for (const id of reach) frontierA.push(id);
    while (frontierA.length) {
      frontierB.length = 0;
      for (let i = 0; i < frontierA.length; i++) {
        const id = frontierA[i];
        const list = portalsOf.get(id);
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const p = list[j];
          const other = p.a === id ? p.b : p.a;
          if (!reach.has(other)) { reach.add(other); frontierB.push(other); }
        }
      }
      const tmp = frontierA; frontierA = frontierB; frontierB = tmp;
    }
  }

  function levelAt(point: SoundStagePoint): SoundStageLevel {
    if (!here.length) return 'clear'; // (you are outside the map: nothing to muffle by)
    const there = areasNear(point, thereScratch);
    if (!there.length) return 'clear';
    for (let i = 0; i < there.length; i++) if (here.includes(there[i])) return 'clear';
    let best = Infinity;
    for (let i = 0; i < there.length; i++) {
      const h = hops.get(there[i]);
      if (h !== undefined && h < best) best = h;
    }
    let level: SoundStageLevel;
    if (best === 1) {
      // Straight through an open opening between the two (a doorway, the escalator well): you hear it as it is.
      let seen = false;
      for (let i = 0; i < portals.length; i++) {
        const p = portals[i];
        if (isOpen(p) && ((here.includes(p.a) && there.includes(p.b)) || (here.includes(p.b) && there.includes(p.a)))
          && segmentHitsBoxTyped(listener, point, p, 0.1)) {
          seen = true; break;
        }
      }
      level = seen ? 'clear' : 'neighbour';
    } else if (best < Infinity) level = 'far';
    else level = 'closed';
    if (level !== 'clear' && Math.abs(point.y - listener.y) > cfg.occlusion.floorGapMeters) level = worseLevelTyped(level, 'far');
    return level;
  }

  const zoneAt = (point: SoundStagePoint): string | null => gradeZoneAtTyped(map.gradeZones ?? [], point);
  const roomAt = (zone: string | null): string => (zone !== null ? audioConfig.roomOf[zone] : undefined) ?? audioConfig.reverb.defaultRoom;
  const surfaceAt = (zone: string | null): string => (zone !== null && Object.hasOwn(cfg.surfaceOf, zone) ? cfg.surfaceOf[zone as keyof typeof cfg.surfaceOf] : undefined) ?? 'tile';

  /** Where a point sounds from, for a profile: listener-space position, level after distance and walls, muffle, room. */
  function placeInto(
    point: SoundStagePoint,
    profile: SpatialProfileConfig,
    out: SoundStagePlaceResult,
    { volume = 1, surface = null }: SoundStagePlaceOptions = {},
  ): SoundStagePlaceResult {
    toListenerTyped(listener, point, out, cfg);
    const d = Math.hypot(point.x - listener.x, point.y - listener.y, point.z - listener.z);
    const dg = distanceGainTyped(d, profile);
    const level = levelAt(point);
    const occ = occlusionOfTyped(level, cfg);
    const zone = zoneAt(point);
    const surf = surface ? surfaceOfId(surface) ?? cfg.surfaces.tile : null;
    out.distance = d;
    out.level = level;
    out.gain = dg * occ.gain * volume * (surf?.gain ?? 1);
    out.cutoffHz = Math.min(occ.cutoffHz, surf?.cutoffHz ?? 20000);
    out.sendScale = occ.gain * dg ** cfg.sendDistanceExponent;
    out.room = roomAt(zone);
    out.surface = surface;
    return out;
  }

  // A sound's distances: its profile, with the config entry's own maxDistance (tuned per sound) as the far edge.
  const merged = new WeakMap<SoundStageSoundDef, SpatialProfileConfig>();
  function profileFor(def: SoundStageSoundDef | null): SpatialProfileConfig {
    const base = profileOf(def?.profile) ?? cfg.profiles.body;
    if (!def || !def.maxDistance) return base;
    let p = merged.get(def);
    if (!p) merged.set(def, (p = { ...base, max: def.maxDistance }));
    return p;
  }
  /** The point a zombie's sound comes from: its feet for steps, about its mouth for the rest. */
  function sourcePoint(emitter: SoundStageEmitter, profileId: string, out: SoundStagePoint): SoundStagePoint {
    const p = emitter.position;
    const height = emitter.type?.height ?? 1.6;
    out.x = p.x; out.z = p.z;
    out.y = p.y + (STEP_PROFILES.has(profileId) ? 0.1 : height * 0.82);
    return out;
  }

  function play(name: string, { emitter = null, position = null, def = null, volume = 1, pitch = 1, step = 0, exact = false }: SoundStagePlayOptions = {}): SoundStageSoundHandle | null | undefined {
    const activeEmitter = emitter?.position ? emitter : null;
    if (!position && !activeEmitter) return sound.play(name, { volume, pitch, step });
    readListener();
    const profileId = def?.profile && profileOf(def.profile) ? def.profile : 'body';
    const profile = profileFor(def);
    const fixedPoint: SoundStagePoint | null = position ? { x: position.x, y: position.y, z: position.z } : null;
    const resolvePoint = (out: SoundStagePoint): SoundStagePoint => {
      if (fixedPoint) { out.x = fixedPoint.x; out.y = fixedPoint.y; out.z = fixedPoint.z; return out; }
      if (!activeEmitter) return out;
      if (exact) {
        const at = activeEmitter.position;
        out.x = at.x; out.y = at.y; out.z = at.z;
        return out;
      }
      return sourcePoint(activeEmitter, profileId, out);
    };
    const point = resolvePoint({ x: 0, y: 0, z: 0 });
    if (Math.hypot(point.x - listener.x, point.y - listener.y, point.z - listener.z) >= profile.max) return null;
    let recipe = name, resolvedPitch = pitch, surface: string | null = null;
    if (!fixedPoint && !exact && STEP_PROFILES.has(profileId)) {
      const surfaceId = surfaceAt(zoneAt(point));
      surface = surfaceId;
      if (audioConfig.sounds[`${name}@${surfaceId}`]) recipe = `${name}@${surfaceId}`;
      resolvedPitch = pitch * (surfaceOfId(surfaceId)?.pitch ?? 1);
    }
    const opts: SoundStagePlaceOptions = { volume, surface };
    const spatial: SoundStageSpatialPlay = {
      priority: profile.priority,
      place: (out) => { readListener(); return placeInto(resolvePoint(point), profile, out, opts); },
    };
    return sound.play(recipe, { pitch: resolvedPitch, step, spatial });
  }

  // ---- The crowd bed: the whole horde as one murmur, where the horde is ----------------------------------------
  const crowd: SoundStageCrowd = { gain: 0, x: 0, y: 0, z: -1, cutoffHz: 20000, count: 0 };
  const scratch: SoundStagePoint = { x: 0, y: 0, z: 0 };
  const point: SoundStagePoint = { x: 0, y: 0, z: 0 };
  let crowdClock = 0;
  function updateCrowd(active: boolean): void {
    const c = cfg.crowd;
    const voice: SpatialProfileConfig = { ...cfg.profiles.voice, max: c.range, minGain: 0 };
    let weight = 0, count = 0, vx = 0, vy = 0, vz = 0, cut = 0;
    if (active) for (const z of zombies()) {
      if (!z.isAlive || z.removed) continue;
      sourcePoint(z, 'voice', point);
      const d = Math.hypot(point.x - listener.x, point.y - listener.y, point.z - listener.z);
      if (d > c.range) continue;
      const occ = occlusionOfTyped(levelAt(point), cfg);
      const w = distanceGainTyped(d, voice) * occ.gain;
      if (!(w > 0)) continue;
      toListenerTyped(listener, point, scratch, cfg);
      const len = Math.hypot(scratch.x, scratch.y, scratch.z) || 1;
      vx += (scratch.x / len) * w; vy += (scratch.y / len) * w; vz += (scratch.z / len) * w;
      cut += occ.cutoffHz * w; weight += w; count++;
    }
    crowd.count = count;
    crowd.gain = count >= c.minZombies ? c.maxGain * (1 - Math.exp(-weight / c.knee)) : 0;
    const len = weight > 0 ? Math.hypot(vx, vy, vz) / weight : 0;
    if (len > 0.15) { const k = c.distance / (len * weight); crowd.x = vx * k; crowd.y = vy * k; crowd.z = vz * k; }
    else { crowd.x = 0; crowd.y = 0; crowd.z = -c.distance; } // (all round you: in front, everywhere at once)
    crowd.cutoffHz = weight > 0 ? cut / weight : 20000;
    sound.setCrowd?.(crowd);
  }

  return {
    play,
    place: (pointIn, profile = cfg.profiles.body, out, opts) => { readListener(); return placeInto(pointIn, profile, out ?? createPlaceResult(), opts); },
    levelAt,
    get listener() { return listener; },
    get crowd() { return crowd; },
    /** The areas you are in now (after the last update). */
    get areas() { return here; },
    update(dt, active = true) {
      walkGraph();
      crowdClock -= dt;
      if (crowdClock <= 0) { crowdClock = cfg.crowd.updateSeconds; updateCrowd(active); }
    },
    reset() {
      crowdClock = 0;
      crowd.gain = 0; crowd.count = 0;
      sound.setCrowd?.(crowd);
    },
  };
}
