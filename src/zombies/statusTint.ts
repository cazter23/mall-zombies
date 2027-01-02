// What a Build-A-Blaster effect on a zombie LOOKS like: a glow over its whole model (emissive), read each frame by zombieModel.js.
// Burning flickers orange, Antifreeze's chill is icy blue, Smoothie is pink, Popcorn Butter a buttery yellow, and Glitter cycles through the rainbow.
// Pure looks (numbers: config/workshop.ts stuffingLook); nothing here touches gameplay.
import type * as THREE from 'three';
import { stuffingLook } from '../config/workshop.ts';
import type { WorkshopStuffingLookTintConfig } from '../config/workshop.ts';

export interface StatusGlowTarget {
  isAlive: boolean;
  burn?: unknown;
  confusion?: unknown;
  slowKind?: string | null;
  slowTimer?: number;
}

const stuffingLookByKind = stuffingLook as unknown as Record<string, WorkshopStuffingLookTintConfig | undefined>;

/**
 * Sets `out` (a THREE.Color) to the glow colour and returns how strong it is (0 = none; the caller leaves the model alone).
 * `time` is a running clock in seconds, so flames flicker and glitter cycles.
 */
export function statusGlow(zombie: StatusGlowTarget, time: number, out: THREE.Color): number {
  if (!zombie.isAlive) return 0;
  if (zombie.burn && stuffingLook.burn.color !== undefined) {
    const { color, strength, flicker = 0 } = stuffingLook.burn;
    out.setHex(color);
    return strength * (0.7 + 0.3 * Math.sin(time * flicker) * Math.sin(time * flicker * 0.37 + 1.3));
  }
  if (zombie.confusion) {
    const { strength, hueSpeed = 0 } = stuffingLook.glitter;
    out.setHSL((time * hueSpeed) % 1, 1, 0.6);
    return strength;
  }
  const kind = zombie.slowKind ? stuffingLookByKind[zombie.slowKind] : undefined;
  if ((zombie.slowTimer ?? 0) > 0 && kind && kind.color !== undefined) {
    out.setHex(kind.color);
    return kind.flicker
      ? kind.strength * (0.7 + 0.3 * Math.sin(time * kind.flicker) * Math.sin(time * kind.flicker * 0.37 + 1.3))
      : kind.strength;
  }
  return 0;
}
