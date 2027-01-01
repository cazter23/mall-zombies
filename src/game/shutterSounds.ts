import { shutters } from '../config/shutters.ts';
import type { ShutterOpeningProfileConfig } from '../config/shutters.ts';
import type { DoorLike, EventBus } from './events.ts';
import type { SoundStage } from './soundStage.ts';

/** The sound method shutter sounds call (audio/sound.js, or a test stand-in). */
export interface ShutterSound {
  play(name: string, options?: { volume?: number }): unknown;
}

/** Options supplied to createShutterSounds. */
export interface ShutterSoundsOptions {
  events: EventBus;
  sound: ShutterSound;
  soundStage?: SoundStage | null;
}

/** The shutter-sound controller returned by createShutterSounds. */
export interface ShutterSoundsController {
  update(dt: number): void;
}

interface PendingRoll {
  door: DoorLike;
  barrier: NonNullable<DoorLike['barrier']>;
  elapsed: number;
  profile: ShutterOpeningProfileConfig;
}

// The sound of a door being bought, per kind of barrier (config/shutters.ts opening.profiles; recipes in config/audio.js).
// It listens to game/doorOpenings.ts, so it follows the real barrier, not wall-clock time: pausing stops the sequence,
// death/reset cancels it, debug open-all is not a purchase and never starts nine motors, and a load replays nothing.
//   bought barrier:    unlock + motor at once, a roll tick while it rises, the heavy end clunk when it is fully up
//   free connection:   only its end clunk, quieter (opening.lightVolume)
export function createShutterSounds({ events, sound, soundStage = null }: ShutterSoundsOptions): ShutterSoundsController {
  const { profiles, lightVolume } = shutters.opening;
  const SHUTTER_DEF = { profile: 'cue', maxDistance: 40 };
  const playAt = (name: string, door: DoorLike, volume = 1): void => {
    if (soundStage && door?.position) soundStage.play(name, { position: door.position, def: SHUTTER_DEF, volume });
    else sound.play(name, { volume });
  };
  const pending = new Map<string, PendingRoll>(); // doorId -> { door, barrier, elapsed, profile }
  events.on('barrierOpening', ({ door, doorId, bought, profile: name }) => {
    if (!bought) return;
    const profile = profiles[name];
    if (profile.unlock) playAt(profile.unlock, door);
    if (profile.motor) playAt(profile.motor, door);
    const barrier = door.barrier;
    if (profile.roll && barrier?.state === 'opening') pending.set(doorId, { door, barrier, elapsed: 0, profile });
  });
  events.on('barrierOpened', ({ door, doorId, bought, profile: name }) => {
    pending.delete(doorId);
    const stop = profiles[name].stop;
    if (!stop) return;
    if (bought) playAt(stop, door);
    else playAt(stop, door, lightVolume);
  });
  const clear = (): void => pending.clear();
  events.on('runReset', clear);
  events.on('playerDeath', clear);
  return {
    update(dt) {
      for (const [id, p] of pending) {
        if (p.barrier.state !== 'opening') { pending.delete(id); continue; }
        p.elapsed += dt;
        const roll = p.profile.roll;
        if (roll && p.elapsed >= p.profile.rollInterval) {
          p.elapsed %= p.profile.rollInterval;
          playAt(roll, p.door);
        }
      }
    },
  };
}
