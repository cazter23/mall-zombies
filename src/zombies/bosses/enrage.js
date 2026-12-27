// =============================================================================
// BOSS ENRAGE ("Overtime Shift"): shared 50% HP phase escalation used by every
// boss behavior. Composes cleanly with Zombie.buffs (never mutates base speed),
// tightens melee windup, accelerates ability cooldowns, and emits `enrage`.
// =============================================================================

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

export function createBossEnrage({ zombie, effects = null, sound = null, onPhase = null, onEnrage = null, getRules = null }) {
  const cfg = zombie.type.enrage;
  const buffSource = {};
  let enraged = false;
  zombie.enraged = false;

  return {
    get enraged() { return enraged; },
    cooldownRate() { return enraged && cfg ? (cfg.cooldownRate ?? 1) : 1; },
    update() {
      if (enraged || !cfg || cfg.localPhaseShift || !zombie.isAlive || zombie.state === 'spawning') return false;
      if (zombie.health > zombie.maxHealth * cfg.threshold) return false;
      enraged = true;
      zombie.enraged = true;
      if (cfg.speedMultiplier && cfg.speedMultiplier !== 1) {
        zombie.applyBuff(buffSource, { seconds: 9999, speed: cfg.speedMultiplier, allowBoss: true });
      }
      if (cfg.windupMultiplier) {
        zombie.windupSeconds = Math.max(cfg.minWindupSeconds ?? 0.35, zombie.windupSeconds * cfg.windupMultiplier);
      }
      const shiftSeconds = getRules?.()?.bossPhaseShiftSeconds ?? 0;
      if (shiftSeconds > 0) {
        zombie.phaseShiftTimer = Math.max(zombie.phaseShiftTimer ?? 0, shiftSeconds);
      }
      if (effects && cfg.colors?.length) {
        const at = zombie.position.clone();
        at.y += (zombie.type.height ?? 1.8) * 0.65;
        effects.splat(at, UP, cfg.colors, shiftSeconds > 0 ? 64 : 32);
      }
      onPhase?.('enrage');
      onEnrage?.();
      return true;
    },
    dispose() {
      zombie.buffs?.delete?.(buffSource);
      zombie.enraged = false;
      zombie.phaseShiftTimer = 0;
    },
  };
}
