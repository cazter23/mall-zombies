// =============================================================================
// THE ZOMBIE PEN (debug mode: part of the test range, maps/testRange/testRange.js). A walled room through the range's west wall with a
// console just inside (a bench form, benchForm.js): spawn any zombie, Mascot costume (or the gold Employee of the Month) or mall boss at
// the far end, make them stand still or come at you, and clear the pen. For checking hit reactions, splatter and each one's own move
// (the Mannequin freezing, the Cart Pusher's charge, the Shoplifter's grab, a costume's beat, a boss's phases).
//   - Spawned zombies pay nothing (noRewards) and the run is a debug run anyway (benchForm marks it).
//   - Stand still: a zombie is held where it stands, facing you (zombie.applyHold, refreshed each tick); a boss, which ignores holds, is pinned.
//     The zombie failsafe never "rescues" a pen zombie back to the mall (its stuck timer is reset each tick).
//   - Bosses come through the boss director, so their health bar and phases are real: one boss at a time, once per round (N moves on).
//   - Leaving the range (T, or walking off) clears the pen: nothing from it follows you into the mall.
//
//   const pen = createPen({ position, spawnSpots, contains })   the console's buy spot; where zombies appear; is a point in the range?
//   pen.connect({ input, state, events, sound, player, interactions, zombies, bosses, rounds }); pen.update(dt); pen.zombies (tests)
//   the console form: benchForm.js (pen.form)
// =============================================================================

import * as THREE from 'three';
import { zombieTypes, mascotVariants } from '../../config/zombies.ts';
import type { MascotVariantId } from '../../config/zombies.ts';
import { bossTypes } from '../../config/bosses.ts';
import type { BossId } from '../../config/bosses.ts';
import { economy } from '../../config/economy.ts';
import { createBenchForm } from './benchForm.ts';
import type { BenchForm, BenchFormContext, BenchFormPoint } from './benchForm.ts';

interface PenZombieType {
  id: string;
  name?: string;
  mascot?: unknown;
  gold?: boolean;
  boss?: boolean;
}

export interface PenZombie {
  readonly isAlive: boolean;
  readonly type: PenZombieType;
  readonly health: number;
  readonly maxHealth: number;
  readonly state?: string;
  noRewards?: boolean;
  position: THREE.Vector3;
  velocity?: { set?(x: number, y: number, z: number): unknown } | null;
  stuckTimer: number;
  stuckFrom: { x: number; z: number };
  updateHitboxes?(): void;
  takeHit(hit: { damage: number; part: 'body'; source: string }): unknown;
  applyHold(source: { isAlive: boolean; position: THREE.Vector3 }, seconds: number, facePosition?: THREE.Vector3): unknown;
}

export interface PenZombies {
  spawn(typeId: string, at: THREE.Vector3, options?: { variant?: MascotVariantId | null; gold?: boolean }): PenZombie | null;
}

export interface PenBosses {
  summon(id: BossId, at: THREE.Vector3): PenZombie | null;
}

export interface PenRounds {
  readonly started: boolean;
  start(): unknown;
}

export interface PenContext extends BenchFormContext {
  player: BenchFormContext['player'] & { position: THREE.Vector3 };
  zombies: PenZombies;
  bosses: PenBosses;
  rounds: PenRounds;
}

export interface PenOptions {
  position: THREE.Vector3;
  spawnSpots: THREE.Vector3[];
  contains: (pos: BenchFormPoint) => boolean;
}

export interface Pen {
  readonly form: BenchForm<PenContext>;
  readonly zombies: PenZombie[];
  readonly still: boolean;
  connect(gameContext: PenContext): void;
  update(dt: number): void;
}

const HOLD_SECONDS = 0.3; // a held zombie's hold, refreshed every tick while Stand still is on
const MALL_BOSSES = (Object.keys(bossTypes) as BossId[]).filter((id) => id !== 'lastCustomer' && id !== 'anchorTenant'); // (Last Customer & Anchor Tenant are mode finales, not summons)
const MASCOT_COSTUMES = Object.keys(mascotVariants) as MascotVariantId[];
const MASCOT_VARIANTS: Record<string, { name?: string }> = mascotVariants;
const BOSS_NAMES = new Map<string, string>(Object.entries(bossTypes).map(([id, def]) => [id, def.name]));
const nameOfCostume = (id: string): string => MASCOT_VARIANTS[id].name ?? id;
// A zombie type's words (the plain types carry no name: 'cartPusher' -> 'Cart Pusher', as the debug window says it).
const nameOfType = (type: PenZombieType): string => type.name ?? type.id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export function createPen({ position, spawnSpots, contains }: PenOptions): Pen {
  let ctx: PenContext | null = null;
  let still = true;
  let next = 0;
  const penned = new Map<PenZombie, THREE.Vector3>(); // zombie -> its pinned spot
  const holdSource = { isAlive: true, position: new THREE.Vector3() }; // (applyHold's source: a hold lasts while its source is alive)

  function nextSpot(): THREE.Vector3 {
    const spot = spawnSpots[next % spawnSpots.length];
    next++;
    return spot.clone();
  }

  function adopt(zombie: PenZombie, at: THREE.Vector3): PenZombie {
    zombie.noRewards = true;
    zombie.position.copy(at);
    zombie.updateHitboxes?.();
    penned.set(zombie, at.clone());
    return zombie;
  }

  function spawn(choice: string): string {
    if (!ctx) throw new Error('Could not spawn that here');
    const at = nextSpot();
    const [kind, id] = choice.split(':');
    let zombie: PenZombie | null = null;
    if (kind === 'type') zombie = ctx.zombies.spawn(id, at);
    if (kind === 'mascot' || kind === 'gold') {
      const variant = MASCOT_COSTUMES.find((v) => v === id) ?? null;
      zombie = ctx.zombies.spawn('mascot', at, { variant, gold: kind === 'gold' });
      // The game allows only so many Mascots alive at once and makes any more a Shopper: say so instead.
      if (zombie && !zombie.type.mascot) {
        zombie.noRewards = true;
        zombie.takeHit({ damage: zombie.health + zombie.maxHealth, part: 'body', source: 'debug' });
        throw new Error(`Only ${economy.zombieMix.mascot.maxAlive} Mascots at once (the game's own cap): clear the pen first`);
      }
      if (zombie && kind === 'gold' && !zombie.type.gold) {
        zombie.noRewards = true;
        zombie.takeHit({ damage: zombie.health + zombie.maxHealth, part: 'body', source: 'debug' });
        throw new Error('Only one gold Mascot at once: clear the pen first');
      }
    }
    if (kind === 'boss') {
      const bossId = MALL_BOSSES.find((b) => b === id);
      if (!bossId) throw new Error('Could not spawn that here');
      if (!ctx.rounds.started) ctx.rounds.start();
      zombie = ctx.bosses.summon(bossId, at);
      if (!zombie) throw new Error('One boss at a time, once per round: N moves to the next round');
    }
    if (!zombie) throw new Error('Could not spawn that here');
    adopt(zombie, at);
    return `Spawned ${nameOfType(zombie.type)}`;
  }

  function clear(): number {
    let cleared = 0;
    for (const zombie of penned.keys()) {
      if (!zombie.isAlive) continue;
      zombie.takeHit({ damage: zombie.health + zombie.maxHealth, part: 'body', source: 'debug' });
      cleared++;
    }
    penned.clear();
    return cleared;
  }

  const form = createBenchForm<PenContext>({
    position,
    normal: new THREE.Vector3(0, 0, -1),
    menu: 'zombiePen',
    kicker: 'Test range · Zombie pen · Free',
    prompt: {
      kind: 'zombiePen', id: 'console', label: 'Zombie pen console',
      detail: 'Spawn any zombie, costume or boss at the far end; make them stand still or come at you. Marks the run as a debug run.',
      title: () => `In the pen: ${[...penned.keys()].filter((z) => z.isAlive).length}`,
    },
    columns: () => [
      { page: 'Zombie pen', id: 'zombie', name: 'Zombie',
        options: () => Object.entries(zombieTypes).filter(([id]) => id !== 'mascot').map(([id, type]) => ({ id: `type:${id}`, name: nameOfType({ ...type, id }) })),
        current: () => null, apply: spawn },
      { page: 'Zombie pen', id: 'mascot', name: 'Mascot',
        options: () => [
          ...MASCOT_COSTUMES.map((id) => ({ id: `mascot:${id}`, name: nameOfCostume(id) })),
          ...MASCOT_COSTUMES.map((id) => ({ id: `gold:${id}`, name: `${nameOfCostume(id)} (gold)`, color: 0xffc61a })),
        ],
        current: () => null, apply: spawn },
      { page: 'Zombie pen', id: 'boss', name: 'Boss',
        options: () => MALL_BOSSES.map((id) => ({ id: `boss:${id}`, name: BOSS_NAMES.get(id) ?? id })),
        current: () => null, apply: spawn },
      { page: 'Zombie pen', id: 'behaviour', name: 'They...',
        options: () => [{ id: 'still', name: 'Stand still' }, { id: 'walk', name: 'Come at me' }],
        current: () => (still ? 'still' : 'walk'),
        apply: (id) => { still = id === 'still'; return still ? 'They stand still' : 'They come at you'; } },
      { page: 'Zombie pen', id: 'pen', name: 'Pen',
        options: () => [{ id: 'clear', name: 'Clear the pen' }],
        current: () => null,
        apply: () => `Cleared ${clear()}` },
    ],
  });

  return {
    form,
    /** The pen's zombies that are still alive (tests). */
    get zombies(): PenZombie[] { return [...penned.keys()].filter((z) => z.isAlive); },
    get still(): boolean { return still; },

    connect(gameContext: PenContext): void {
      ctx = gameContext;
      form.connect(gameContext);
    },

    update(dt: number): void {
      form.update(dt);
      if (!ctx || !penned.size) return;
      // Leaving the range clears the pen (nothing from it follows you into the mall).
      if (!contains(ctx.player.position)) { clear(); return; }
      for (const [zombie, pin] of penned) {
        if (!zombie.isAlive) { penned.delete(zombie); continue; }
        zombie.stuckTimer = 0; // (the failsafe would otherwise "rescue" it to a spawn point in the mall)
        zombie.stuckFrom.x = zombie.position.x;
        zombie.stuckFrom.z = zombie.position.z;
        if (!still || zombie.state === 'spawning') continue;
        if (zombie.type.boss) { // (bosses ignore holds: pin it)
          zombie.position.x = pin.x;
          zombie.position.z = pin.z;
          zombie.velocity?.set?.(0, 0, 0);
          continue;
        }
        holdSource.position.copy(zombie.position);
        zombie.applyHold(holdSource, HOLD_SECONDS, ctx.player.position); // (held, it turns to face you)
      }
    },
  };
}
