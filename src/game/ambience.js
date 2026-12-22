import * as THREE from 'three';
import { atmosphere } from '../config/environment.js';
import { perf } from '../config/performance.js';
import { seededRandom } from '../world/textures.js';
import { look } from '../config/look.js';
import { raycastColliders } from '../world/colliderGrid.js';

/** Spatial mix only: the browser sound service owns Web Audio nodes. */
export function createAmbience({ map, player, sound, colliders, random = seededRandom(809) }) {
  const cfg = atmosphere.ambience, origin = new THREE.Vector3(), target = new THREE.Vector3();
  const ray = new THREE.Ray();
  let rattle = cfg.rattleMinSeconds + random() * (cfg.rattleMaxSeconds - cfg.rattleMinSeconds);
  let elapsed = 0;
  let mixTimer = 0;
  let lastColliderCount = -1;
  let lastColliderVersion = -1;
  let lastEmitterCount = -1;
  let lastOpenZoneMask = -1;
  let lastYaw = NaN;
  const lastOrigin = new THREE.Vector3(NaN, NaN, NaN);
  const zoneList = Object.values(map.zones ?? {});
  const nextEvent = event => event.minSeconds + random() * (event.maxSeconds - event.minSeconds);
  const events = (map.ambientEvents ?? []).map(event => ({ event, remaining: nextEvent(event) }));
  function silence() { mixTimer = 0; sound.setAmbience?.([]); }
  function openZoneMask() {
    let mask = 0;
    for (let i = 0; i < zoneList.length; i++) if (zoneList[i]?.open) mask |= 1 << (i & 30);
    return mask;
  }
  function spatialMix(position, range) {
    target.copy(position);
    const distance = origin.distanceTo(target);
    if (distance >= range) return null;
    const maxDist = distance - cfg.occlusionMargin;
    let blocked = false;
    if (maxDist > 0) {
      ray.origin.copy(origin);
      ray.direction.subVectors(target, origin).divideScalar(distance);
      blocked = !!raycastColliders(colliders, ray, maxDist, null, { ignoreShots: true, skipContainingOrigin: true, anyHit: true });
    }
    const gain = (1 - distance / range) ** 2 * (blocked ? cfg.occludedGain : 1);
    const dx = target.x - origin.x, dz = target.z - origin.z;
    const pan = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(1, Math.hypot(dx, dz));
    return { gain, pan };
  }
  const voices = [];
  const selected = [];
  return {
    update(dt, active) {
      if (!active) { silence(); return; }
      elapsed += dt;
      origin.copy(player.position); origin.y += player.height * cfg.listenerHeightFraction;
      const emitters = map.ambience ?? [];
      const colVersion = colliders.version ?? 0;
      const zoneMask = openZoneMask();
      const yawJump = !Number.isFinite(lastYaw) || Math.abs(player.yaw - lastYaw) >= perf.ambience.instantTurnRadians;
      const posJump = !Number.isFinite(lastOrigin.x) || origin.distanceToSquared(lastOrigin) >= 0.25;
      mixTimer -= dt;
      if (mixTimer <= 0 || colliders.length !== lastColliderCount || colVersion !== lastColliderVersion
        || emitters.length !== lastEmitterCount || zoneMask !== lastOpenZoneMask || yawJump || posJump) {
        mixTimer = perf.ambience.mixIntervalSeconds;
        lastColliderCount = colliders.length;
        lastColliderVersion = colVersion;
        lastEmitterCount = emitters.length;
        lastOpenZoneMask = zoneMask;
        lastYaw = player.yaw;
        lastOrigin.copy(origin);
        voices.length = 0;
        for (let i = 0; i < emitters.length; i++) {
          const emitter = emitters[i];
          if (!map.zones[emitter.zone]?.open) continue;
          target.fromArray(emitter.position);
          const mix = spatialMix(target, emitter.range);
          if (mix) {
            const pulse = emitter.pulse;
            const motion = pulse ? 1 - pulse.depth * (.5 + .5 * Math.sin(elapsed * Math.PI * 2 / pulse.period)) : 1;
            voices.push({ id: emitter.id, kind: emitter.kind, gain: mix.gain * (emitter.gain ?? 1) * motion, pan: mix.pan });
          }
        }
        voices.sort((a, b) => b.gain - a.gain);
        // Hear only the nearest/loudest speaker for the shared soundtrack, leaving room for HVAC.
        selected.length = 0;
        let hasMusic = false;
        for (let i = 0; i < voices.length && selected.length < cfg.maxVoices; i++) {
          const v = voices[i];
          if (v.kind === 'music') {
            if (hasMusic) continue;
            hasMusic = true;
          }
          selected.push(v);
        }
        sound.setAmbience?.(selected.slice());
      }
      // Local one-shots wait for an audible, unlocked area. Pause/death freeze them,
      // and a single update never releases a backlog of sounds after a long frame.
      // Check range first; only run the occlusion raycast when the timer actually fires!
      for (let i = 0; i < events.length; i++) {
        const state = events[i];
        const e = state.event;
        if (e.unsettling && (look.runtime.horror === false || !atmosphere.ambient.enabled)) continue;
        if (!map.zones[e.zone]?.open) continue;
        const dx = e.position[0] - origin.x;
        const dy = e.position[1] - origin.y;
        const dz = e.position[2] - origin.z;
        if (dx * dx + dy * dy + dz * dz >= e.range * e.range) continue;
        state.remaining -= dt;
        if (state.remaining <= 0) {
          target.fromArray(e.position);
          const mix = spatialMix(target, e.range);
          if (mix) sound.playAmbient?.(e.sound, { volume: mix.gain * (e.gain ?? 1), pan: mix.pan });
          state.remaining = nextEvent(e);
        }
      }
      rattle -= dt;
      if (rattle <= 0) {
        // Rattles come from a real closed shutter, rather than the nearest HVAC/music emitter.
        let loudest = null;
        for (const door of map.doors ?? []) {
          if (door.isOpen) continue;
          const mix = spatialMix(door.position, cfg.rattleRange);
          if (mix && (!loudest || mix.gain > loudest.gain)) loudest = mix;
        }
        if (loudest) sound.playAmbient?.('shutterRattle', { volume: loudest.gain, pan: loudest.pan });
        rattle = cfg.rattleMinSeconds + random() * (cfg.rattleMaxSeconds - cfg.rattleMinSeconds);
      }
    },
    silence,
    reset() {
      silence(); sound.resetMusic?.(); elapsed = 0;
      lastColliderCount = -1; lastColliderVersion = -1; lastEmitterCount = -1; lastOpenZoneMask = -1; lastYaw = NaN;
      lastOrigin.set(NaN, NaN, NaN);
      rattle = cfg.rattleMinSeconds + random() * (cfg.rattleMaxSeconds - cfg.rattleMinSeconds);
      for (const state of events) state.remaining = nextEvent(state.event);
    },
  };
}
