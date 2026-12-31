// =============================================================================
// KEYFRAMES
// Tiny pose-animation helper for code-driven animation (no animation files).
// An animation is a list of poses at times 0..1, e.g. a reload:
//   [{ t: 0, pos: [0, 0, 0], rot: [0, 0, 0] }, { t: 0.2, pos: [0, -0.1, 0], rot: [-30, 0, 15] }, ...]
// pos is in meters, rot in degrees (x = pitch, y = yaw, z = roll). Between two
// poses each axis carries velocity through intermediate keys and stops at turns.
// =============================================================================

export type Vec3Tuple = readonly [number, number, number];

export interface PoseKey {
  t: number;
  pos?: Vec3Tuple;
  rot?: Vec3Tuple;
}

export type PoseField = 'pos' | 'rot';
export type PoseAxis = 0 | 1 | 2;

/** Structural target for either THREE.Vector3 / THREE.Euler or a plain { x, y, z } object. */
export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

const DEG_TO_RAD = Math.PI / 180;
// Harmonic mean of adjacent slopes. A hold or reversal gets a flat tangent,
// so a passing pose can keep moving without overshooting a mechanical stop.
function tangent(before: PoseKey | undefined, key: PoseKey, after: PoseKey | undefined, field: PoseField, axis: PoseAxis): number {
  if (!before || !after || before.t >= key.t || key.t >= after.t) return 0;
  const value = key[field]?.[axis] ?? 0;
  const incoming = (value - (before[field]?.[axis] ?? 0)) / (key.t - before.t);
  const outgoing = ((after[field]?.[axis] ?? 0) - value) / (after.t - key.t);
  return incoming * outgoing > 0 ? 2 * incoming * outgoing / (incoming + outgoing) : 0;
}

/**
 * Pose at time t (0..1). Writes position into outPos and rotation (radians) into
 * outRot ({ x, y, z } objects, e.g. THREE.Vector3 / THREE.Euler or plain objects).
 * A pose may leave out pos or rot (treated as zero).
 */
export function samplePose(keys: readonly PoseKey[], t: number, outPos: Vec3Like, outRot: Vec3Like): void {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b.t - a.t;
  const u = span > 0 ? Math.max(0, Math.min(1, (t - a.t) / span)) : 1;
  const e = u * u * (3 - 2 * u);
  const mix = (field: PoseField, axis: PoseAxis): number => {
    const start = a[field]?.[axis] ?? 0;
    const end = b[field]?.[axis] ?? 0;
    if (start === end || u === 0) return start;
    if (u === 1) return end;
    const m0 = tangent(keys[i - 1], a, b, field, axis);
    const m1 = tangent(a, b, keys[i + 2], field, axis);
    return start + (end - start) * e + span * u * (1 - u) * ((1 - u) * m0 - u * m1);
  };
  outPos.x = mix('pos', 0);
  outPos.y = mix('pos', 1);
  outPos.z = mix('pos', 2);
  outRot.x = mix('rot', 0) * DEG_TO_RAD;
  outRot.y = mix('rot', 1) * DEG_TO_RAD;
  outRot.z = mix('rot', 2) * DEG_TO_RAD;
}
