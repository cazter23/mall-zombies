// =============================================================================
// BOSS AUDIO: shared spatial cue helper used across boss behaviors.
// Routes cues through `soundStage` (positioned at `position` or attached to
// `zombie` with `profile: 'boss'`) and falls back to non-positional `sound.play`.
// =============================================================================

import type * as THREE from 'three';

/** The minimal sound fallback accepted by createBossCuePlayer. */
export interface BossCueSound {
  play?(name: string, options?: Record<string, unknown>): unknown;
}

/** The minimal spatial sound stage accepted by createBossCuePlayer. */
export interface BossCueSoundStage {
  play(name: string, options?: Record<string, unknown>): unknown;
}

/** Options for createBossCuePlayer. */
export interface BossCuePlayerOptions {
  zombie: object;
  sound?: BossCueSound | null;
  soundStage?: BossCueSoundStage | null;
  maxDistance?: number;
}

/** Plays a boss sound cue spatially (at `position` or from `zombie`), or falls back to `sound.play`. */
export type BossCuePlayer = (name: string, position?: THREE.Vector3 | null) => void;

export function createBossCuePlayer({
  zombie,
  sound = null,
  soundStage = null,
  maxDistance = 42,
}: BossCuePlayerOptions): BossCuePlayer {
  return function playCue(name: string, position: THREE.Vector3 | null = null): void {
    if (!name) return;
    if (soundStage) {
      soundStage.play(name, position
        ? { position, def: { profile: 'boss', maxDistance } }
        : { emitter: zombie, def: { profile: 'boss', maxDistance } });
    } else {
      sound?.play?.(name);
    }
  };
}
