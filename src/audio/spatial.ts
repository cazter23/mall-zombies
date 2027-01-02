// =============================================================================
// SPATIAL MATHS (pure: no Web Audio, no DOM; game/soundStage.ts, audio/sound.js and the audition page share it).
//   toListener(listener, point, out)   a world point in the listener's space: +x right, +y up (x elevationScale), -z ahead
//   distanceGain(d, profile)           how loud a profile is at d metres (config/spatialAudio.ts profiles)
//   occlusionOf(level)                 { gain, cutoffHz } of 'clear' | 'neighbour' | 'far' | 'closed'
//   voiceScore(priority, gain)         who keeps a voice when they run out (higher wins)
//   lowestVoice(voices)                the voice with the lowest score (the one a better play steals)
// The listener is { x, y, z, yaw, pitch } (the camera: yaw 0 faces -Z, as everywhere in the game).
// =============================================================================

import { spatialAudio } from '../config/spatialAudio.ts';
import type { SpatialAudioOcclusionEntryConfig, SpatialAudioProfileConfig } from '../config/spatialAudio.ts';

export const OCCLUSION_LEVELS = ['clear', 'neighbour', 'far', 'closed'] as const;

export type OcclusionLevel = (typeof OCCLUSION_LEVELS)[number];

export interface SpatialPoint {
  x: number;
  y: number;
  z: number;
}

export interface SpatialListener extends SpatialPoint {
  yaw: number;
  pitch?: number;
}

export interface SpatialDistanceProfile {
  ref: number;
  rolloff: number;
  max: number;
  fade?: number;
  minGain?: number;
}

export interface SpatialOcclusionConfigLike {
  followPitch?: boolean;
  elevationScale: number;
  occlusion: Record<OcclusionLevel, SpatialAudioOcclusionEntryConfig>;
}

export interface SpatialBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface ScoredVoice {
  score: number;
}

/** The worse of two occlusion levels. */
export const worseLevel = (a: OcclusionLevel, b: OcclusionLevel): OcclusionLevel =>
  (OCCLUSION_LEVELS.indexOf(a) >= OCCLUSION_LEVELS.indexOf(b) ? a : b);

export function toListener<T extends SpatialPoint = SpatialPoint>(
  listener: SpatialListener,
  point: SpatialPoint,
  out: T = { x: 0, y: 0, z: 0 } as T,
  cfg: Pick<SpatialOcclusionConfigLike, 'followPitch' | 'elevationScale'> = spatialAudio,
): T {
  const dx = point.x - listener.x, dy = point.y - listener.y, dz = point.z - listener.z;
  const s = Math.sin(listener.yaw), c = Math.cos(listener.yaw);
  // right = (cos yaw, 0, -sin yaw), forward = (-sin yaw, 0, -cos yaw)
  const right = dx * c - dz * s;
  const ahead = -dx * s - dz * c;
  let up = dy;
  let forward = ahead;
  if (cfg.followPitch && listener.pitch) {
    const ps = Math.sin(listener.pitch), pc = Math.cos(listener.pitch);
    forward = ahead * pc + dy * ps;
    up = dy * pc - ahead * ps;
  }
  out.x = right;
  out.y = up * cfg.elevationScale;
  out.z = -forward;
  return out;
}

export function distanceGain(d: number, profile: SpatialDistanceProfile | SpatialAudioProfileConfig): number {
  if (!(d < profile.max)) return 0;
  let g = (profile.ref / Math.max(profile.ref, d)) ** profile.rolloff;
  const fadeFrom = profile.max * (1 - (profile.fade ?? 0));
  if (d > fadeFrom) g *= (profile.max - d) / (profile.max - fadeFrom);
  return Math.max(g, profile.minGain ?? 0);
}

export function occlusionOf(
  level: OcclusionLevel | string,
  cfg: Pick<SpatialOcclusionConfigLike, 'occlusion'> = spatialAudio,
): SpatialAudioOcclusionEntryConfig {
  return (cfg.occlusion as Record<string, SpatialAudioOcclusionEntryConfig | undefined>)[level] ?? cfg.occlusion.clear;
}

/** Priority tiers dominate (they are whole numbers); within a tier the louder one wins. */
export const voiceScore = (priority: number, gain: number): number => priority + Math.min(1, Math.max(0, gain)) * 0.99;

export function lowestVoice<T extends ScoredVoice>(voices: readonly T[]): T | null {
  let low: T | null = null;
  for (const v of voices) if (!low || v.score < low.score) low = v;
  return low;
}

const SLAB_AXES: readonly (readonly ['x' | 'y' | 'z', 'minX' | 'minY' | 'minZ', 'maxX' | 'maxY' | 'maxZ'])[] = [
  ['x', 'minX', 'maxX'],
  ['y', 'minY', 'maxY'],
  ['z', 'minZ', 'maxZ'],
];

/** Does the segment a -> b pass through the box (padded by `pad`)? (the slab test) */
export function segmentHitsBox(a: SpatialPoint, b: SpatialPoint, box: SpatialBox, pad = 0): boolean {
  let t0 = 0, t1 = 1;
  for (const [axis, minKey, maxKey] of SLAB_AXES) {
    const d = b[axis] - a[axis], lo = box[minKey] - pad, hi = box[maxKey] + pad;
    if (Math.abs(d) < 1e-9) { if (a[axis] < lo || a[axis] > hi) return false; continue; }
    let u0 = (lo - a[axis]) / d, u1 = (hi - a[axis]) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
    if (t0 > t1) return false;
  }
  return true;
}
