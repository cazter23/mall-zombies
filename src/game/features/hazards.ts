// =============================================================================
// HAZARDS FRAMEWORK (game/features/hazards.ts): the switch (game/features/hazardSwitches.ts), interaction prompt,
// ready -> active -> cooldown state machine, `source: 'hazard'` zombie damage helper,
// player-inside slow/hurt, and Play-again reset for environmental hazards (docs/archive/hazards-plan.md).
// =============================================================================

import * as THREE from 'three';
import { hazards } from '../../config/hazards.ts';
import type { HazardEntryConfig } from '../../config/hazards.ts';
import { buildHazardSwitch } from './hazardSwitches.ts';
import type { HazardSwitchPhase } from './hazardSwitches.ts';
import type { EventBus, GameEventMap } from '../events.ts';
import type { InteractionsController } from '../interactions.ts';
import type { Pricing } from '../pricing.ts';
import type { PlayerController } from '../../player/controller.ts';
import type { PlayerHealth } from '../../player/health.ts';
import type { SurfaceSlows } from '../surfaceSlows.ts';
import type { SoundStage } from '../soundStage.ts';
import type { Zombie, ZombieHitResult } from '../../zombies/zombie.ts';
import type { ZombieManager } from '../../zombies/zombieManager.ts';
import type { ClosingTimeController } from '../closingTime.ts';

const DEG_TO_RAD = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

/** A map feature entry for an environmental hazard. */
export interface HazardFeature {
  kind?: string;
  name?: string;
  zone: string;
  position: THREE.Vector3;
  normal: THREE.Vector3;
  arena?: string;
}

/** The map fields hazards read. */
export interface HazardMap {
  zones: Record<string, { open: boolean }>;
  cinema?: { presentation?: { setOverdrive?(active: boolean, elapsed?: number): void } | null } | null;
}

/** The visual effects hazards call. */
export interface HazardEffects {
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number): void;
  flash(point: THREE.Vector3, color: number, options: { size?: number; seconds?: number; opacity?: number }): void;
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[], count: number, options?: { flesh?: boolean; speedScale?: number; direction?: { x: number; y: number; z: number } | null }): void;
}

/** The sound system hazards call. */
export interface HazardSound {
  play(name: string, options?: { volume?: number }): unknown;
}

/** The feature-build context hazards read. */
export interface HazardContext {
  scene: THREE.Object3D;
  map: HazardMap;
  events: EventBus<GameEventMap>;
  pricing: Pricing;
  interactions: InteractionsController;
  player: Pick<PlayerController, 'position' | 'addViewKick'>;
  health: Pick<PlayerHealth, 'takeDamage' | 'isDead' | 'isReviveProtected'>;
  zombies: Pick<ZombieManager, 'zombies'>;
  state: { over: boolean };
  effects?: HazardEffects | null;
  sound?: HazardSound | null;
  soundStage?: Pick<SoundStage, 'play'> | null;
  surfaces: SurfaceSlows;
  closing?: Pick<ClosingTimeController, 'dutyProgress'> | null;
}

/** The per-pulse damage config fields dealHazardDamage reads. */
export interface HazardDamageConfig {
  normalHealthFraction?: number;
  maxHealthCap?: number;
}

/**
 * Deals hazard damage to a zombie through `zombie.takeHit({ ..., source: 'hazard' })`.
 * Normal zombies take at least `baseDamage` or `zombie.maxHealth * cfg.normalHealthFraction`
 * so hazards stay lethal at any round. Bosses and Mascots cap per-pulse damage to
 * `zombie.maxHealth * cfg.maxHealthCap` so a single switch softens a Boss or Mascot without melting a boss fight.
 */
export function dealHazardDamage(zombie: Zombie | null | undefined, baseDamage: number, cfg?: HazardDamageConfig | null): ZombieHitResult | false {
  if (!zombie || !zombie.isAlive || baseDamage <= 0) return false;
  const isBig = Boolean(zombie.type?.boss || zombie.type?.mascot);
  let damage = isBig && cfg?.maxHealthCap
    ? Math.min(baseDamage, zombie.maxHealth * cfg.maxHealthCap)
    : Math.max(baseDamage, zombie.maxHealth * (cfg?.normalHealthFraction ?? 0));
  if (isBig && cfg?.maxHealthCap && zombie.vulnerableTimer > 0 && zombie.vulnerableMultiplier > 1) {
    damage /= zombie.vulnerableMultiplier;
  }
  if (damage <= 0) return false;
  return zombie.takeHit({
    damage,
    part: 'body',
    point: zombie.position,
    source: 'hazard',
  });
}

export interface HazardCallbacks {
  isPlayerInside?: (position: THREE.Vector3) => boolean;
  onActivate?: () => void;
  onPulse?: (isOpening: boolean) => void;
  onTick?: (dt: number, remaining: number) => void;
  onStop?: (info: { finished: boolean }) => void;
  onCooldown?: (age: number, dt: number) => void;
  note?: (() => string | null) | null;
}

export interface CreateHazardOptions extends HazardCallbacks {
  feature: HazardFeature;
  ctx: HazardContext;
  cfg: HazardEntryConfig;
}

export interface HazardController {
  readonly id: string;
  readonly rig: THREE.Group;
  readonly phase: HazardSwitchPhase;
  readonly remaining: number;
  readonly active: boolean;
  readonly coolingDown: boolean;
  readonly ready: boolean;
  readonly sparingPlayer: boolean;
  trigger(): boolean;
  update(dt: number): void;
  reset(): void;
}

/**
 * Shared lifecycle for a pay-to-trigger environmental hazard feature.
 */
export function createHazard({
  feature,
  ctx,
  cfg,
  isPlayerInside,
  onActivate,
  onPulse,
  onTick,
  onStop,
  onCooldown, // cosmetic wind-down only, cleared immediately on reset
  note = null, // optional () => text | null: one more term on the switch's own prompt (the fountain's closing-duty count)
}: CreateHazardOptions): HazardController {
  const { scene, map, events, pricing, interactions, player, health, state, sound, soundStage, effects, surfaces } = ctx;
  const { rig, show } = buildHazardSwitch(cfg.switchStyle ?? 'breaker', {
    position: feature.position,
    normal: feature.normal,
    postBottomY: cfg.postBottomY,
    offset: cfg.switchOffset ?? 0,
  });
  rig.userData.roomProp = true; // (it never leaves its room: room culling may skip it with the room, fx/roomCulling.js tagProps)
  scene.add(rig);

  let phase: HazardSwitchPhase = 'ready';
  let timer = 0;
  let pulseTimer = 0;
  // Seconds after the switch is thrown in which the hazard spares the player (cfg.playerGraceSeconds): every switch
  // stands inside its own zone, so this is the time to step clear. Zombies are hit from the first pulse.
  let graceLeft = 0;
  // The player's slow goes through game/surfaceSlows.ts like every other floor slow (a boss's wet floor, Scoops' melt):
  // this hazard reports its own factor under its own source name and clears it, so it never overwrites or wipes another's.
  const slowSource = `hazard:${cfg.id}`;

  function applyPlayerSlow(inside: boolean): void {
    const shouldSlow = inside && !state.over && phase === 'active' && graceLeft <= 1e-9 && cfg.playerSlowFactor < 1;
    if (shouldSlow) surfaces.set(slowSource, cfg.playerSlowFactor);
    else if (surfaces.factorOf(slowSource) < 1) surfaces.clear(slowSource);
  }

  function runPulse(isOpening = false): void {
    if (state.over) return;
    onPulse?.(isOpening);
    // (not during the stand-clear grace, nor Second Chance's grace period: a pulse that can't hurt doesn't jolt the view either)
    if (cfg.playerDamage > 0 && graceLeft <= 1e-9 && isPlayerInside?.(player.position) && !health.isDead && !health.isReviveProtected) {
      health.takeDamage(cfg.playerDamage, { type: 'hazard', id: cfg.id }); // (the death receipt's incident report names it)
      if (cfg.playerViewJoltDegrees) {
        player.addViewKick(-cfg.playerViewJoltDegrees * DEG_TO_RAD);
      }
    }
  }

  /** What the switch's strip shows: full when ready, the time left while active, the recharge while cooling down. */
  function progress(): number {
    if (phase === 'active') return timer / cfg.durationSeconds;
    if (phase === 'cooldown') return 1 - timer / cfg.cooldownSeconds;
    return 1;
  }

  function trigger(): boolean {
    if (state.over || phase !== 'ready') return false;
    phase = 'active';
    timer = cfg.durationSeconds;
    pulseTimer = cfg.pulseInterval;
    graceLeft = cfg.playerGraceSeconds ?? 0;
    show(phase, progress(), 0);
    const s = hazards.switchStatus;
    if (cfg.triggerSound) {
      if (soundStage) soundStage.play(cfg.triggerSound, { position: rig.position, def: { profile: 'cue', maxDistance: 32 } });
      else sound?.play(cfg.triggerSound);
    }
    effects?.splat?.(rig.position, UP, s.sparkColors, s.sparkCount);
    effects?.flash?.(rig.position, s.activeColor, { size: s.flashSize, seconds: s.flashSeconds });
    onActivate?.();
    applyPlayerSlow(Boolean(isPlayerInside?.(player.position)));
    runPulse(true);
    return true;
  }

  interactions.add({
    label: cfg.label,
    title: cfg.title,
    verb: cfg.verb ?? 'trigger',
    get detail() {
      const extra = note?.();
      return extra ? [cfg.detail, extra].filter(Boolean).join(' · ') : cfg.detail;
    },
    kind: 'hazard',
    id: cfg.id,
    get cost() {
      return pricing.priceOf('hazard', cfg.id);
    },
    position: feature.position,
    available: () => Boolean(map.zones[feature.zone]?.open),
    get blocked() {
      if (phase === 'active') return hazards.status.active;
      if (phase === 'cooldown') return hazards.status.cooldown;
      return null;
    },
    use: () => trigger(),
  });

  events?.on('playerDeath', () => {
    applyPlayerSlow(false);
    if (phase === 'active') {
      onStop?.({ finished: false });
      phase = 'ready';
      timer = 0;
      pulseTimer = 0;
      graceLeft = 0;
    }
    onCooldown?.(Infinity, 0);
    show(phase, progress(), 0);
  });

  function update(dt: number): void {
    if (state.over) {
      applyPlayerSlow(false);
      return;
    }
    if (phase === 'active') {
      graceLeft = Math.max(0, graceLeft - dt);
      applyPlayerSlow(Boolean(isPlayerInside?.(player.position)));
      onTick?.(dt, timer);
      timer -= dt;
      pulseTimer -= dt;
      if (pulseTimer <= 1e-9 && timer > -1e-9) {
        pulseTimer += cfg.pulseInterval;
        runPulse(false);
        if (state.over || phase !== 'active') return;
      }
      if (timer <= 1e-9) {
        applyPlayerSlow(false);
        onStop?.({ finished: true });
        phase = 'cooldown';
        timer = cfg.cooldownSeconds;
        pulseTimer = 0;
      }
    } else if (phase === 'cooldown') {
      timer = Math.max(0, timer - dt);
      onCooldown?.(cfg.cooldownSeconds - timer, dt);
      if (timer <= 1e-9) {
        phase = 'ready';
        timer = 0;
      }
    }
    show(phase, progress(), dt);
  }

  function reset(): void {
    applyPlayerSlow(false);
    if (phase === 'active') onStop?.({ finished: false });
    onCooldown?.(Infinity, 0);
    phase = 'ready';
    timer = 0;
    pulseTimer = 0;
    graceLeft = 0;
    show(phase, progress(), 0);
  }

  return {
    id: cfg.id,
    rig,
    get phase() { return phase; },
    get remaining() { return timer; },
    get active() { return phase === 'active'; },
    get coolingDown() { return phase === 'cooldown'; },
    get ready() { return phase === 'ready'; },
    get sparingPlayer() { return phase === 'active' && graceLeft > 1e-9; },
    trigger,
    update,
    reset,
  };
}
