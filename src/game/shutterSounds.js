import { shutters } from '../config/shutters.js';

// The sound of a door being bought, per kind of barrier (config/shutters.js opening.profiles; recipes in config/audio.js).
// It listens to game/doorOpenings.js, so it follows the real barrier, not wall-clock time: pausing stops the sequence,
// death/reset cancels it, debug open-all is not a purchase and never starts nine motors, and a load replays nothing.
//   bought barrier:    unlock + motor at once, a roll tick while it rises, the heavy end clunk when it is fully up
//   free connection:   only its end clunk, quieter (opening.lightVolume)
/** @param {{ events: unknown; sound: unknown; soundStage?: unknown }} options */
export function createShutterSounds({ events, sound, soundStage = null }) {
  const { profiles, lightVolume } = shutters.opening;
  const SHUTTER_DEF = { profile: 'cue', maxDistance: 40 };
  const playAt = (name, door, volume = 1) => {
    if (soundStage && door?.position) soundStage.play(name, { position: door.position, def: SHUTTER_DEF, volume });
    else sound.play(name, { volume });
  };
  const pending = new Map(); // doorId -> { door, barrier, elapsed, profile }
  events.on('barrierOpening', ({ door, doorId, bought, profile: name }) => {
    if (!bought) return;
    const profile = profiles[name];
    if (profile.unlock) playAt(profile.unlock, door);
    if (profile.motor) playAt(profile.motor, door);
    if (profile.roll && door.barrier.state === 'opening') pending.set(doorId, { door, barrier: door.barrier, elapsed: 0, profile });
  });
  events.on('barrierOpened', ({ door, doorId, bought, profile: name }) => {
    pending.delete(doorId);
    const stop = profiles[name].stop;
    if (!stop) return;
    if (bought) playAt(stop, door);
    else playAt(stop, door, lightVolume);
  });
  const clear = () => pending.clear();
  events.on('runReset', clear);
  events.on('playerDeath', clear);
  return {
    update(dt) {
      for (const [id, p] of pending) {
        if (p.barrier.state !== 'opening') { pending.delete(id); continue; }
        p.elapsed += dt;
        if (p.elapsed >= p.profile.rollInterval) {
          p.elapsed %= p.profile.rollInterval;
          playAt(p.profile.roll, p.door);
        }
      }
    },
  };
}
