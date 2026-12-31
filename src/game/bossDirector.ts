// =============================================================================
// BOSS DIRECTOR
// Schedules and owns boss encounters: picks debut rounds (never a zombie type's
// or Mascot costume's debut; config/bosses.ts bossTiming) or a Boss Rush gauntlet
// order (game/runRules.ts), spawns one or more bosses (with optional entrance
// leads, ambush hijacks and concurrent Overtime pairs), creates each encounter's
// behaviour, reports per-encounter surface slows and emits the boss events.
// =============================================================================

import * as THREE from 'three';
import { bossTiming, bossTypes } from '../config/bosses.ts';
import type { BossId, BossTypesConfig } from '../config/bosses.ts';
import { bossRush } from '../config/bossRush.ts';
import type { BossRushStageSpawn } from '../config/bossRush.ts';
import { economy, maxAliveForRound, zombieCountForRound } from '../config/economy.ts';
import { createJanitorBehavior } from '../zombies/bosses/janitor.js';
import { createManagerBehavior } from '../zombies/bosses/manager.js';
import { createGuardBehavior } from '../zombies/bosses/guard.js';
import { createInfluencerBehavior } from '../zombies/bosses/influencer.js';
import { createLastCustomerBehavior } from '../zombies/bosses/lastCustomer.js';
import { createAnchorTenantBehavior } from '../zombies/bosses/anchorTenant.js';
import { createEncounterCoordinator } from '../zombies/bosses/encounterCoord.js';
import * as zombieConfig from '../config/zombies.ts';
import { DEFAULT_GAUNTLET_ORDER, DEFAULT_RUN_RULES } from './runRules.ts';
import type { RunRules } from './runRules.ts';
import type { EventBus, HitEvent, PlayerHitEvent } from './events.ts';
import type { SurfaceSlows } from './surfaceSlows.ts';
import type { RoundsController } from './rounds.ts';
import type { PowerUpsController } from './powerUps.ts';
import type { PlayerHealth } from '../player/health.ts';
import type { ColliderList } from '../player/vault.ts';
import type { Zombie } from '../zombies/zombie.ts';
import type { ZombieManager, ZombieManagerPlayer, ZombieSpawnPoint } from '../zombies/zombieManager.ts';

/** A scheduled boss round: one boss id or a pair/multi-boss wave. */
export type BossScheduleEntry = BossId | BossId[];

/** A round in a Mascot variant lookup whose debut is excluded from boss rounds. */
export interface BossIntroVariant {
  unlockRound: number;
}

/** One active boss encounter owned by the director. */
export interface ActiveBossEntry {
  key: number;
  id: BossId;
  zombie: Zombie;
  behavior: BossBehavior;
  surfaceKey: string;
  wasInIntro: boolean;
}

/** A wet-floor slick/patch reported by the Janitor's behaviour. */
export interface BossPatch {
  id: number;
  position: THREE.Vector3;
  radius: number;
  remaining: number;
  pinnedBy: number | null;
  baited?: boolean;
  mesh?: THREE.Object3D;
  cone?: THREE.Object3D | null;
  halo?: THREE.Object3D | null;
}

/** A boss encounter behaviour created with its zombie (zombies/bosses/*.js). */
export interface BossBehavior {
  readonly patches?: readonly BossPatch[];
  readonly surfaceSpeed?: number;
  dispose(reason?: string): void;
  update(dt: number): void;
  updateActiveEffects?(dt: number): void;
  onHit?(hit: HitEvent): void;
  onPlayerHit?(hit: PlayerHitEvent): void;
}

/** A transient spawn-exclusion zone coordinated across concurrent bosses. */
export interface BossSpawnZone {
  kind: string;
  floorTolerance?: number;
  floorY?: number;
  radius?: number;
  ax?: number;
  az?: number;
  bx?: number;
  bz?: number;
  x?: number;
  z?: number;
  minX?: number;
  maxX?: number;
  minZ?: number;
  maxZ?: number;
  [key: string]: unknown;
}

/** An active spawn-exclusion zone (with its owner and expiry). */
export interface ActiveBossSpawnZone extends BossSpawnZone {
  owner: unknown;
  expiresAt: number;
}

/** A critical-action reservation requested by a boss. */
export interface BossCriticalPlan {
  kind?: string;
  duration?: number;
  meta?: unknown;
  checkCompatible?: (other: BossCriticalEntry) => boolean;
}

/** An active critical-action reservation. */
export interface BossCriticalEntry {
  owner: unknown;
  kind: string;
  expiresAt: number;
  checkCompatible: ((other: BossCriticalEntry) => boolean) | null;
  meta: unknown;
}

/** Shared encounter coordination across concurrent bosses (zombies/bosses/encounterCoord.js). */
export interface BossEncounterCoordinator {
  readonly clock: number;
  readonly activeCriticals: readonly BossCriticalEntry[];
  readonly activeZones: readonly ActiveBossSpawnZone[];
  update(dt: number): void;
  setSpawnZones(owner: unknown, zones: readonly BossSpawnZone[] | null | undefined, ttlSeconds?: number): void;
  clearSpawnZones(owner: unknown): void;
  isSpawnBlocked(x: number, y: number, z: number, radius?: number): boolean;
  requestCritical(owner: unknown, plan: BossCriticalPlan): boolean;
  renewCritical(owner: unknown, ttlSeconds: number): boolean;
  hasOtherCritical(owner: unknown): boolean;
  releaseCritical(owner: unknown): void;
  releaseOwner(owner: unknown): void;
  reset(): void;
}

/** The run-state fields the boss director and behaviours read. */
export interface BossDirectorState {
  over: boolean;
  machineLockdown?: boolean;
}

/** The map fields the director and boss behaviours read. */
export interface BossDirectorMap {
  arena?: string | null;
  spawnPoints: readonly ZombieSpawnPoint[];
  zones: Record<string, { open?: boolean } | undefined>;
}

/** The visual-effect calls boss encounters make. */
export interface BossDirectorEffects {
  splat(point: THREE.Vector3, normal: THREE.Vector3, colors: readonly number[] | undefined, count?: number): void;
}

/** The sound calls the director and boss behaviours make. */
export interface BossDirectorSound {
  play?(name: string, options?: Record<string, unknown>): unknown;
  stopPA?(): void;
}

/** The spatial sound stage calls boss behaviours make. */
export interface BossDirectorSoundStage {
  play(name: string, options?: Record<string, unknown>): unknown;
}

/** An interaction item added by a boss encounter (e.g. Return to Sender). */
export interface BossInteraction {
  id?: string;
  label?: string;
  verb?: string;
  priceLabel?: string;
  cost?: number;
  quiet?: boolean;
  priority?: number;
  holdSeconds?: number;
  position?: THREE.Vector3;
  available?(): boolean;
  use?(): unknown;
}

/** The interactions registry the director passes to boss behaviours. */
export interface BossInteractions {
  add<T extends BossInteraction>(item: T): T;
  remove(item: BossInteraction): void;
}

/** Options supplied to createBossDirector. */
export interface BossDirectorOptions {
  events: EventBus;
  rounds: RoundsController;
  zombies: ZombieManager;
  scene: THREE.Scene;
  colliders: ColliderList;
  player: ZombieManagerPlayer;
  health?: PlayerHealth | null;
  surfaces: SurfaceSlows;
  powerUps: PowerUpsController;
  state: BossDirectorState;
  map: BossDirectorMap;
  interactions: BossInteractions;
  effects: BossDirectorEffects;
  sound: BossDirectorSound;
  soundStage?: BossDirectorSoundStage | null;
  getRules?: () => Readonly<RunRules>;
}

/** Options passed to one boss behaviour factory. */
export interface BossBehaviorOptions {
  zombie: Zombie;
  scene: THREE.Scene;
  colliders: ColliderList;
  player: ZombieManagerPlayer;
  health?: PlayerHealth | null;
  powerUps: PowerUpsController;
  zombies: ZombieManager;
  rounds: RoundsController;
  map: BossDirectorMap;
  events: EventBus;
  interactions: BossInteractions;
  effects: BossDirectorEffects;
  sound: BossDirectorSound;
  soundStage?: BossDirectorSoundStage | null;
  state: BossDirectorState;
  getRules?: () => Readonly<RunRules>;
  coord: BossEncounterCoordinator;
  onPhase: (phase: string) => void;
}

/** A behaviour factory keyed by boss id. */
export type BossBehaviorFactory = (options: BossBehaviorOptions) => BossBehavior;

/** Plain-data save state for the director (Save & Quit). */
export interface BossDirectorSnapshot {
  schedule: [number, BossScheduleEntry][] | null;
  met: BossId[];
  lastBoss: BossId | null;
}

/** The boss director returned by createBossDirector. */
export interface BossDirector {
  readonly active: Zombie | null;
  readonly actives: Zombie[];
  readonly pending: boolean;
  readonly inEntranceLead: boolean;
  readonly patches: readonly BossPatch[];
  readonly coord: BossEncounterCoordinator;
  readonly scheduledRound: number | null;
  book(round: number, idOrIds: BossId | BossId[]): boolean;
  summon(id?: BossId, at?: THREE.Vector3 | null): Zombie | null;
  skipLead(): boolean;
  update(dt: number, allowSpawn?: boolean): void;
  serialize(): BossDirectorSnapshot;
  restore(data: BossDirectorSnapshot): void;
  reset(): void;
}

// The behaviour modules are still plain JS; their inferred signatures narrow null-defaulted options
// (health, soundStage, coord) to null | undefined, so view them through the typed factory contract.
const behaviors: Record<BossId, BossBehaviorFactory> = {
  janitor: createJanitorBehavior as object as BossBehaviorFactory,
  manager: createManagerBehavior as object as BossBehaviorFactory,
  guard: createGuardBehavior as object as BossBehaviorFactory,
  influencer: createInfluencerBehavior as object as BossBehaviorFactory,
  lastCustomer: createLastCustomerBehavior as object as BossBehaviorFactory,
  anchorTenant: createAnchorTenantBehavior as object as BossBehaviorFactory,
};

export function bossIntroRounds(
  variants: Readonly<Record<string, BossIntroVariant>> = zombieConfig.mascotVariants ?? {},
): Set<number | undefined> {
  return new Set([...Object.values(economy.zombieMix).map(({ fromRound }) => fromRound),
    ...Object.values(variants).map(({ unlockRound }) => unlockRound)]);
}

export function isEncoreRound(round: number, intros: ReadonlySet<number | undefined> = bossIntroRounds()): boolean {
  const cfg = bossTiming.encores;
  return round >= cfg.fromRound && (round-cfg.fromRound)%cfg.everyRounds === 0 && !intros.has(round);
}

export function chooseBossSchedule(random: () => number = Math.random): Map<number, BossId> {
  const intros = bossIntroRounds(); // (never a zombie type's or a Mascot costume's debut)
  const schedule = new Map<number, BossId>();
  for (const [id, type] of Object.entries(bossTypes) as [BossId, BossTypesConfig[BossId]][]) {
    const rounds = (type.firstRounds ?? []).filter(round => !intros.has(round) && !schedule.has(round));
    if (rounds.length) schedule.set(rounds[Math.floor(random() * rounds.length)], id);
  }
  return new Map([...schedule].sort(([a], [b]) => a - b));
}

// `surfaces`: game/surfaceSlows.ts. Each active boss encounter reports its own slow (`boss:<key>`: the Janitor's wet floor,
// the Guard's taser) so multiple concurrent bosses never overwrite each other and Scoops' melt still takes the lowest factor.
export function createBossDirector({
  events,
  rounds,
  zombies,
  scene,
  colliders,
  player,
  health = null,
  surfaces,
  powerUps,
  state,
  map,
  interactions,
  effects,
  sound,
  soundStage = null,
  getRules = () => DEFAULT_RUN_RULES,
}: BossDirectorOptions): BossDirector {
  let schedule: Map<number, BossScheduleEntry> | null = null;
  const encounters: ActiveBossEntry[] = []; // [{ key, id, zombie, behavior, surfaceKey }]
  let nextEncounterKey = 0;
  let spawnedCount = 0;
  let retry = 0;
  let leadTimer = 0;
  let leadActive = false;
  let leadId: BossId | null = null;
  let leadPosition: THREE.Vector3 | null = null;
  let leadAmbush = false;
  let leadHijackRemaining = 0;
  let leadHijacked = false;
  const met = new Set<BossId>();
  let lastBoss: BossId | null = null;
  const coord = createEncounterCoordinator() as BossEncounterCoordinator;
  zombies.setSpawnBlocker?.((x, y, z, r) => coord.isSpawnBlocked(x, y, z, r));

  function clearLead(): void {
    leadTimer = 0;
    leadActive = false;
    leadId = null;
    leadPosition = null;
    leadAmbush = false;
    leadHijackRemaining = 0;
    leadHijacked = false;
  }

  function scheduledIdsFor(round: number): BossId[] {
    const entry = schedule?.get(round);
    if (!entry) return [];
    return Array.isArray(entry) ? entry : [entry];
  }

  const maxConcurrent = (): number => Math.max(1, getRules().bossMaxConcurrent ?? 1);
  const pending = (): boolean => spawnedCount < scheduledIdsFor(rounds.round).length;

  function disposeEncounter(index: number, reason = 'clear'): ActiveBossEntry | null {
    const [encounter] = encounters.splice(index, 1);
    if (!encounter) return null;
    encounter.behavior?.dispose?.(reason);
    coord.releaseOwner(encounter.zombie);
    surfaces.clear(encounter.surfaceKey);
    return encounter;
  }

  function clearAll(reason = 'clear'): void {
    while (encounters.length > 0) disposeEncounter(encounters.length - 1, reason);
    coord.reset();
  }

  function pickStageSpawn(id: BossId | null | undefined): THREE.Vector3 | null {
    if (map?.arena !== bossRush.stage.id) return null;
    const spots = bossRush.show?.stageSpawns;
    if (!spots?.length) return null;
    if (id === 'anchorTenant') {
      const fountain = spots.find((s) => s.fountain);
      if (fountain) return new THREE.Vector3(...fountain.at);
    }
    const minDist = bossRush.show.minSpawnDistanceFromPlayer ?? 8;
    const wantBalcony = id === 'influencer';
    const preferred = spots.filter((s) => !s.fountain && Boolean(s.balcony) === wantBalcony);
    const pool = preferred.length ? preferred : spots.filter((s) => !s.fountain);
    let best: BossRushStageSpawn | null = null;
    let bestDist = -1;
    for (const s of pool) {
      const d = Math.hypot(s.at[0] - player.position.x, s.at[2] - player.position.z);
      if (d > bestDist) { bestDist = d; best = s; }
    }
    if (!best || (bestDist < minDist && !wantBalcony)) {
      for (const s of spots) {
        if (s.balcony || s.fountain) continue;
        const d = Math.hypot(s.at[0] - player.position.x, s.at[2] - player.position.z);
        if (d > bestDist) { bestDist = d; best = s; }
      }
    }
    return best ? new THREE.Vector3(...best.at) : null;
  }

  function spawn(id: BossId, at: THREE.Vector3 | null = null, { scheduled = false }: { scheduled?: boolean } = {}): Zombie | null {
    const rules = getRules();
    const cap = maxConcurrent();
    if (state.over || encounters.length >= cap) return null;
    // In single-boss runs with at most one scheduled boss, preserve the one-boss-per-round ceiling for manual summons.
    if (!scheduled && cap === 1 && spawnedCount > 0) return null;
    const marker = bossTypes[id].spawnMarker;
    const stageAt = !at && rules.bossArenaTwists ? pickStageSpawn(id) : null;
    // (at: an exact spot, for the test range's zombie pen; otherwise stage entrance in Boss Rush, or the boss's own marker with optional fallback)
    let zombie: Zombie | null;
    if (at) {
      zombie = zombies.spawn(id, at);
    } else if (stageAt) {
      zombie = zombies.spawn(id, stageAt);
    } else if (marker) {
      const markerPoints = map.spawnPoints.filter(({ name }) => name === marker);
      const hasOpenMarker = markerPoints.some(({ zone }) => map.zones[zone]?.open);
      zombie = !rules.bossSpawnFallback || hasOpenMarker
        ? zombies.spawn(id, null, { spawnPoints: markerPoints })
        : zombies.spawn(id);
    } else {
      zombie = zombies.spawn(id);
    }
    if (!zombie) return null;
    const encore = bossTypes[id].encore !== false && met.has(id);
    if (bossTypes[id].encore !== false) {
      met.add(id);
      lastBoss = id;
    }
    const waveIds = scheduledIdsFor(rounds.round);
    const spawnedIndex = spawnedCount;
    spawnedCount += 1;
    const introSeconds = scheduled && rules.bossIntroSeconds > 0 ? rules.bossIntroSeconds : 0;
    if (introSeconds > 0) {
      zombie.introDuration = introSeconds;
      zombie.introTimer = introSeconds;
    }
    const key = ++nextEncounterKey;
    const surfaceKey = `boss:${key}`;
    const behavior = behaviors[id]({
      zombie, scene, colliders, player, health, powerUps, zombies, rounds, map, events, interactions, effects, sound, soundStage, state, getRules, coord,
      onPhase: (phase) => events.emit('bossPhase', { zombie, phase, round: rounds.round }),
    });
    encounters.push({ key, id, zombie, behavior, surfaceKey, wasInIntro: introSeconds > 0 });
    const boutTotal = rules.victoryRound ?? (rules.bossOrder?.length ?? DEFAULT_GAUNTLET_ORDER.length);
    const displayBoutTotal = rules.displayVictoryRound ?? boutTotal;
    const overtime = rules.bossSchedule === 'gauntlet' && rounds.round > boutTotal;
    const secretAmbush = Boolean(rules.bossAmbushRounds?.includes(rounds.round));
    events.emit('bossSpawn', {
      zombie,
      round: rounds.round,
      encore,
      boutIndex: rounds.round,
      boutTotal,
      displayBoutTotal,
      secretAmbush,
      overtime,
      duoIds: waveIds.length > 1 ? waveIds : null,
      spawnedIndex,
    });
    return zombie;
  }

  events.on('roundStart', () => {
    const rules = getRules();
    if (rules.bossSchedule === 'gauntlet') {
      schedule ??= new Map<number, BossScheduleEntry>();
      if (!schedule.has(rounds.round)) {
        const order = (rules.bossOrder ?? DEFAULT_GAUNTLET_ORDER) as readonly BossScheduleEntry[];
        if (rounds.round <= order.length) {
          const entry = order[rounds.round - 1];
          schedule.set(rounds.round, Array.isArray(entry) ? [...entry] : entry);
        } else if (rules.bossEncoreAfterOrder) {
          const overtimeOrder = rules.bossOvertimeOrder as readonly BossScheduleEntry[] | null;
          if (overtimeOrder?.length) {
            const entry = overtimeOrder[(rounds.round - order.length - 1) % overtimeOrder.length];
            schedule.set(rounds.round, Array.isArray(entry) ? [...entry] : entry);
          } else {
            const flat = [...new Set(order.flat())];
            const alternatives = flat.filter((id) => id !== lastBoss);
            const pool = alternatives.length ? alternatives : flat;
            schedule.set(rounds.round, pool[Math.floor(Math.random() * pool.length)]);
          }
        }
      }
    } else {
      schedule ??= chooseBossSchedule();
      if (isEncoreRound(rounds.round) && !schedule.has(rounds.round) && met.size) {
        const alternatives = [...met].filter(id => id !== lastBoss);
        const pool = alternatives.length ? alternatives : [...met];
        schedule.set(rounds.round, pool[Math.floor(Math.random() * pool.length)]);
      }
    }
    spawnedCount = 0;
    retry = 0;
    clearLead();
  });
  events.on('roundDiscard', () => { clearLead(); clearAll('discard'); });
  events.on('hit', hit => {
    const encounter = encounters.find((e) => e.zombie === hit.target);
    encounter?.behavior?.onHit?.(hit);
  });
  events.on('playerHit', hit => {
    const encounter = encounters.find((e) => e.zombie === hit.zombie);
    encounter?.behavior?.onPlayerHit?.(hit);
  });
  events.on('playerDeath', () => {
    clearLead();
    clearAll('death');
    zombies.clearBosses();
  });
  events.on('kill', ({ zombie }) => {
    if (state.over) return;
    const index = encounters.findIndex((e) => e.zombie === zombie);
    if (index === -1) return;
    disposeEncounter(index, 'defeated');
    events.emit('bossDefeated', { zombie, round: rounds.round });
  });

  return {
    get active() { return encounters[0]?.zombie ?? null; },
    get actives() { return encounters.map((e) => e.zombie); },
    get pending() { return pending(); },
    get inEntranceLead() { return leadActive; },
    get patches() { return encounters.flatMap((e) => e.behavior?.patches ?? []); },
    get coord() { return coord; },
    get scheduledRound() { return [...(schedule?.keys() ?? [])][0] ?? null; },
    // A booking owns the boss slot(s) for that round, replacing an encore or a debut. Accepts one boss id or an array of ids.
    book(round, idOrIds) {
      if (state.over || !Number.isInteger(round) || round <= 0 || round < rounds.round || (round === rounds.round && spawnedCount > 0)) return false;
      const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
      if (ids.length === 0 || ids.some((id) => !Object.hasOwn(bossTypes, id))) return false;
      schedule ??= getRules().bossSchedule === 'gauntlet' ? new Map<number, BossScheduleEntry>() : chooseBossSchedule();
      schedule.set(round, ids.length === 1 ? ids[0] : [...ids]);
      schedule = new Map([...schedule].sort(([a], [b]) => a - b));
      return true;
    },
    summon(id = scheduledIdsFor(rounds.round)[spawnedCount] ?? 'janitor', at = null) {
      return bossTypes[id] ? spawn(id, at) : null;
    },
    // Debug helper: finish an active entrance/ambush blackout lead immediately so the boss spawns on the next tick (or right away).
    skipLead() {
      if (!leadActive) return false;
      if (leadAmbush && !leadHijacked) {
        leadHijacked = true;
        sound?.stopPA?.();
        sound?.play?.('broadcastHijack');
        events.emit('bossAmbushHijack', { id: leadId, round: rounds.round, position: leadPosition });
      }
      const pos = leadPosition;
      const id = leadId;
      clearLead();
      if (!id) return false;
      const spawned = spawn(id, pos, { scheduled: true });
      if (spawned) retry = pending() ? getRules().bossSpawnStaggerSeconds : 0;
      else retry = bossTiming.retrySeconds;
      return Boolean(spawned);
    },
    update(dt, allowSpawn = true) {
      coord.update(dt);
      for (let i = encounters.length - 1; i >= 0; i--) {
        if (!zombies.zombies.includes(encounters[i].zombie)) {
          const disposed = disposeEncounter(i, 'vanished');
          if (disposed) events.emit('bossVanished', { zombie: disposed.zombie, round: rounds.round });
        }
      }
      for (const encounter of [...encounters]) {
        if (!encounters.includes(encounter)) continue;
        if (encounter.wasInIntro && encounter.zombie.introTimer <= 0) {
          encounter.wasInIntro = false;
          effects?.splat(encounter.zombie.position.clone().setY(encounter.zombie.position.y + 1.1), new THREE.Vector3(0, 1, 0), [0xffd23f, 0xffffff, 0x56e0e8], 45);
          events.emit('bossEntranceDone', { zombie: encounter.zombie, round: rounds.round });
        }
        if (encounter.zombie.introTimer > 0) continue;
        if (encounter.zombie.phaseShiftTimer > 0) {
          encounter.behavior.updateActiveEffects?.(dt);
          if (encounters.includes(encounter)) surfaces.set(encounter.surfaceKey, encounter.behavior.surfaceSpeed ?? 1);
          continue;
        }
        encounter.behavior.update(dt);
        if (encounters.includes(encounter)) surfaces.set(encounter.surfaceKey, encounter.behavior.surfaceSpeed ?? 1);
      }
      if (!allowSpawn || !pending() || rounds.state !== 'active') return;
      if (encounters.length >= maxConcurrent()) return;
      const rules = getRules();
      const fraction = rules.bossWaveFraction ?? bossTiming.waveFraction;
      const quota = rounds.quota ?? zombieCountForRound(rounds.round);
      if (fraction > 0 && quota > 0 && quota - rounds.remainingToSpawn < Math.ceil(quota * fraction)) return;
      if (zombies.aliveCount >= maxAliveForRound(rounds.round) && !rules.bossEndsWave) return;
      // Grand Entrance pre-spawn blackout & spotlight build-up (or fakeout-to-hijack ambush on secret rounds).
      const isAmbush = Boolean(rules.bossAmbushRounds?.includes(rounds.round));
      const wantedLead = isAmbush
        ? (rules.bossAmbushLeadSeconds > 0 ? rules.bossAmbushLeadSeconds : rules.bossIntroLeadSeconds)
        : rules.bossIntroLeadSeconds;
      if (spawnedCount === 0 && wantedLead > 0) {
        if (!leadActive) {
          const nextId = scheduledIdsFor(rounds.round)[0];
          leadId = nextId;
          leadPosition = rules.bossArenaTwists ? pickStageSpawn(nextId) : null;
          leadTimer = wantedLead;
          leadActive = true;
          leadAmbush = isAmbush;
          leadHijackRemaining = isAmbush ? Math.min(wantedLead, rules.bossAmbushFakeoutSeconds ?? 0) : 0;
          leadHijacked = !isAmbush || leadHijackRemaining <= 0;
          const boutTotal = rules.victoryRound ?? (rules.bossOrder?.length ?? DEFAULT_GAUNTLET_ORDER.length);
          const displayBoutTotal = rules.displayVictoryRound ?? boutTotal;
          const overtime = rules.bossSchedule === 'gauntlet' && rounds.round > boutTotal;
          events.emit('bossEntranceLead', {
            id: nextId,
            ids: scheduledIdsFor(rounds.round),
            round: rounds.round,
            boutIndex: rounds.round,
            boutTotal,
            displayBoutTotal,
            overtime,
            ambush: isAmbush,
            fakeoutSeconds: leadHijackRemaining,
            leadSeconds: wantedLead,
            position: leadPosition,
          });
          if (!isAmbush) sound?.play?.('paChime');
          return;
        }
        if (leadAmbush && !leadHijacked) {
          leadHijackRemaining -= dt;
          if (leadHijackRemaining <= 0) {
            leadHijacked = true;
            sound?.stopPA?.();
            sound?.play?.('broadcastHijack');
            events.emit('bossAmbushHijack', {
              id: leadId,
              round: rounds.round,
              position: leadPosition,
            });
          }
        }
        leadTimer -= dt;
        if (leadTimer > 0) return;
        const pos = leadPosition;
        const id = leadId;
        clearLead();
        if (id && spawn(id, pos, { scheduled: true })) {
          retry = pending() ? rules.bossSpawnStaggerSeconds : 0;
        } else {
          retry = bossTiming.retrySeconds;
        }
        return;
      }
      retry -= dt;
      if (retry <= 0) {
        const nextId = scheduledIdsFor(rounds.round)[spawnedCount];
        if (spawn(nextId, null, { scheduled: true })) {
          retry = pending() ? rules.bossSpawnStaggerSeconds : 0;
        } else {
          retry = bossTiming.retrySeconds;
        }
      }
    },
    // Save & Quit (game/saveGame.js): the run's boss schedule (encores included), who you have met, and the last one. The boss(es)
    // of the saved round are still to come, so a replay meets the same boss(es).
    serialize() {
      return { schedule: schedule ? [...schedule] : null, met: [...met], lastBoss };
    },
    restore(data) {
      schedule = data.schedule
        ? new Map<number, BossScheduleEntry>(data.schedule.map(([r, v]): [number, BossScheduleEntry] => [r, Array.isArray(v) ? [...v] : v]))
        : null;
      met.clear();
      for (const id of data.met) if (bossTypes[id]?.encore !== false) met.add(id);
      lastBoss = data.lastBoss;
      spawnedCount = 0;
      retry = 0;
      clearLead();
      coord.reset();
    },

    reset() {
      clearLead();
      clearAll('reset');
      schedule = null;
      spawnedCount = 0;
      retry = 0;
      met.clear();
      lastBoss = null;
    },
  };
}
