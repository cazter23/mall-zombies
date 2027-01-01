// =============================================================================
// DEBUG COMMANDS: the developer shortcuts (spawn a zombie, skip a round, god mode, give a gun...), as plain
// functions on the real game's systems so they run in Node tests like everything else. The KEYS for them are
// a table in config/debug.ts (`debug.commands`); main.ts turns a key press into run(id) and ui/debugPanel.js lists
// them in a small window. A new command = one table entry there + one function with the same id here.
//
//   const dbg = createDebugCommands({ map, zombies, rounds, wallet, gun, health, player, arena, flashSales })
//   dbg.run(id)       do it; returns a short message ("Spawned Cart Pusher") that the window shows as the last result
//                     (a few commands have no key: dbg.keylessIds, e.g. 'pockets' fills Kiosk Kevin's equipment pockets)
//   dbg.resolve(code, shift)   the command bound to this key (and Shift state), or null
//   dbg.status()      live numbers for the window: { round, points, alive, zombieType, god, panelOpen, last }
//   dbg.state         { panelOpen, zombieIndex, gunIndex, last }; god mode lives on health.invulnerable
//
// God mode and the window persist through Play again. Skin overrides are scoped to the run.
// Kills made here count as 'hazard' kills, so they pay and count like any non-player kill.
// =============================================================================

import * as THREE from 'three';
import { debug } from '../config/debug.ts';
import type { DebugCommandConfig } from '../config/debug.ts';
import { kiosk } from '../config/kiosk.ts';
import { gunSkin, skins, skinDebug, challengeDebug } from '../config/skins.ts';
import { weapons } from '../config/weapons.ts';
import type { WeaponId } from '../config/weapons.ts';
import { mascotTypes, zombieTypes } from '../config/zombies.ts';
import type { MascotVariantId } from '../config/zombies.ts';
import { bossTypes } from '../config/bosses.ts';
import type { BossId } from '../config/bosses.ts';
import type { WeaponDefinition } from '../weapons/gunStats.ts';
import { MASCOT_VARIANT_IDS } from '../zombies/mascotVariants.ts';
import { armourDefaults } from '../player/stats.ts';
import { toggleDoors } from '../world/door.js';
import { nextTier, withTier, tierById } from '../weapons/upgrades.ts';
import type { GameInstance, GameMap, GameMode, GameSetModeOptions } from './createGame.ts';
import type { PlayerGunSnapshot } from '../weapons/playerGun.ts';
import type { Zombie } from '../zombies/zombie.ts';
import type { FlashSaleMode } from './flashSales.ts';

/** The map fields debug commands read (the mall's Level 2 spots are extra to GameMap). */
interface DebugLevelTwo {
  minY: number;
  arrival: { position: THREE.Vector3; yaw: number };
  below: { position: THREE.Vector3; yaw: number };
  repair: { open(): unknown };
  workshop?: { position: THREE.Vector3; yaw: number } | null;
}

type DebugMap = GameMap & { levelTwo?: DebugLevelTwo | null };

/** The boss type fields debug commands read. */
interface DebugBossType {
  id?: string;
  name?: string;
  boss?: boolean;
  eldritch?: boolean;
  returnRequired?: boolean;
  enrage?: { threshold?: number } | null;
  thresholds?: { phase2: number; phase3: number };
}

type DebugBossZombie = Omit<Zombie, 'type'> & { type: DebugBossType };

/** The mutable debug window / selection state. */
export interface DebugCommandsState {
  panelOpen: boolean;
  zombieIndex: number;
  bossIndex: number;
  gunIndex: number;
  mascotIndex: number;
  goldIndex: number;
  last: string;
}

/** The live numbers the debug window shows. */
export interface DebugStatus {
  round: number;
  points: number;
  alive: number;
  zombieType: string;
  nextGun: string;
  boss: string | null;
  nextBoss: string;
  god: boolean;
  panelOpen: boolean;
  last: string;
  sale: string;
}

/** Options supplied to createDebugCommands. */
export interface DebugCommandsOptions {
  map: DebugMap;
  zombies: GameInstance['zombies'];
  rounds: GameInstance['rounds'];
  wallet: GameInstance['wallet'];
  gun: GameInstance['gun'];
  health: GameInstance['health'];
  player: GameInstance['player'];
  arena?: GameInstance['arena'];
  flashSales: GameInstance['flashSales'];
  bosses: GameInstance['bosses'];
  wardrobe: GameInstance['wardrobe'];
  features?: GameInstance['features'] | null;
  equipment?: GameInstance['equipment'] | null;
  challenges?: GameInstance['challenges'] | null;
  closing?: GameInstance['closing'] | null;
  state?: GameInstance['state'] | null;
  setMode?: ((mode?: GameMode, options?: GameSetModeOptions) => unknown) | null;
  commands?: readonly DebugCommandConfig[];
  onUse?: ((id: string) => void) | null;
}

/** The debug commands controller returned by createDebugCommands (g.debug). */
export interface DebugCommandsController {
  readonly state: DebugCommandsState;
  readonly commands: readonly DebugCommandConfig[];
  skinFor(gunId: string): string | undefined;
  clearSkinOverrides(): void;
  /** Run a command by id; the returned message is also kept as the "last result" for the window. */
  run(id: string, ...args: unknown[]): string;
  /** The command bound to this key code and Shift state (an exact match), or null. */
  resolve(code: string, shift?: boolean): DebugCommandConfig | null;
  status(): DebugStatus;
  readonly ids: string[];
  readonly keylessIds: string[];
}

interface DebugClawMachine {
  forcePlush(): void;
  moveNow(siteId?: string | null): DebugClawSite | null;
}

interface DebugClawSite {
  zone: string;
}

interface DebugKiosk {
  moveNow(siteId?: string | null): { where: string } | null;
}

type DebugCommand = (...args: unknown[]) => string;

const ZOMBIE_IDS: string[] = Object.keys(zombieTypes);
const BOSS_IDS: BossId[] = (Object.keys(bossTypes) as BossId[]).sort((a, b) => (bossTypes[a].firstRounds?.[0] ?? Infinity) - (bossTypes[b].firstRounds?.[0] ?? Infinity));
const WALL_GUN_IDS: WeaponId[] = (Object.keys(weapons) as WeaponId[]).filter((id) => id !== 'stapleGun');
const BOSS_RUSH_CHECKPOINTS = [1, 5, 6, 7];
const nameOf = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const weaponsById: Record<string, WeaponDefinition | undefined> = weapons;
const weaponById = (id: string): WeaponDefinition | undefined => weaponsById[id];
const toVector3 = (value: unknown): THREE.Vector3 | undefined => {
  if (value instanceof THREE.Vector3) return value;
  if (value && typeof value === 'object') {
    const v = value as { x?: unknown; y?: unknown; z?: unknown };
    if (typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number') {
      return new THREE.Vector3(v.x, v.y, v.z);
    }
  }
  return undefined;
};

function formatBossStatus(list: readonly DebugBossZombie[] | null | undefined): string | null {
  if (!list?.length) return null;
  return list.map((z) => {
    const pct = Math.max(0, Math.round((z.health / Math.max(1, z.maxHealth)) * 100));
    const tag = z.introTimer > 0
      ? 'INTRO'
      : z.state === 'speechless'
        ? 'SPEECHLESS'
        : z.phaseShiftTimer > 0
          ? (z.type.eldritch ? `P${z.eldritchPhase ?? 1} · SHIFT` : 'SHIFT')
          : z.type.eldritch
            ? `P${z.eldritchPhase ?? 1} · ${pct}%`
            : z.enraged
              ? `${pct}% · ENRAGED`
              : `${pct}%`;
    return `${z.type.name ?? 'Boss'} (${tag})`;
  }).join(' + ');
}

export function createDebugCommands({ map, zombies, rounds, wallet, gun, health, player, arena, flashSales, bosses, wardrobe, features = null, equipment = null, challenges = null, closing = null, state: gameState = null, setMode = null, commands = debug.commands, onUse = null }: DebugCommandsOptions): DebugCommandsController {
  const clawMachine = (): DebugClawMachine | null => (features?.instanceOf('clawMachine') as DebugClawMachine | null | undefined) ?? null; // GRAB-A-GUN
  const state: DebugCommandsState = { panelOpen: debug.panel.startOpen, zombieIndex: 0, bossIndex: 0, gunIndex: 0, mascotIndex: 0, goldIndex: 0, last: '' };
  const skinOverrides = new Map<string, string>();
  const selectedZombie = (): string => ZOMBIE_IDS[state.zombieIndex];
  const activeBosses = (): DebugBossZombie[] => (bosses?.actives?.length ? bosses.actives : (bosses?.active ? [bosses.active] : []));
  const activeSale = () => flashSales.active;
  const pendingTeaser = () => flashSales.pending;

  function ensureBossRushMode(): boolean {
    if (gameState?.mode === 'bossRush') return false;
    if (!setMode) return false;
    setMode('bossRush');
    return true;
  }

  function defeatBoss(z: DebugBossZombie | null | undefined): boolean {
    if (!z?.isAlive) return false;
    z.introTimer = 0;
    z.phaseShiftTimer = 0;
    if (z.type.returnRequired) {
      if (z.state !== 'speechless') {
        z.takeHit({ damage: z.health, part: 'body', source: 'hazard' });
        z.setState('speechless');
      }
      z.takeHit({ damage: z.health + 10, part: 'body', source: 'hazard', returnHit: true });
      return true;
    }
    z.takeHit({ damage: z.health + 10, part: 'body', source: 'hazard' });
    return true;
  }

  function advanceBossPhase(z: DebugBossZombie | null | undefined): string | null {
    if (!z?.isAlive) return null;
    z.introTimer = 0;
    z.phaseShiftTimer = 0;
    if (z.state === 'spawning') z.setState('chasing');
    const frac = z.health / Math.max(1, z.maxHealth);
    const thresholds = z.type.thresholds;
    if (z.type.eldritch && thresholds) {
      const p2 = thresholds.phase2;
      const p3 = thresholds.phase3;
      if (frac > p2 + 0.01) {
        z.health = Math.max(1, Math.floor(z.maxHealth * p2));
        return `${z.type.name ?? 'Boss'} -> Phase 2 (66%)`;
      }
      if (frac > p3 + 0.01) {
        z.health = Math.max(1, Math.floor(z.maxHealth * p3));
        return `${z.type.name ?? 'Boss'} -> Phase 3 (33%)`;
      }
      z.health = 1;
      return `${z.type.name ?? 'Boss'} -> 1 HP`;
    }
    const enrageAt = z.type.enrage?.threshold ?? 0.5;
    if (frac > enrageAt + 0.01) {
      z.health = Math.max(1, Math.floor(z.maxHealth * enrageAt));
      return `${z.type.name ?? 'Boss'} -> Phase 2 (${Math.round(enrageAt * 100)}%)`;
    }
    if (z.type.returnRequired) {
      z.takeHit({ damage: z.health, part: 'body', source: 'hazard' });
      return `${z.type.name ?? 'Boss'} -> Speechless (1 HP)`;
    }
    z.health = 1;
    return `${z.type.name ?? 'Boss'} -> 1 HP`;
  }

  // Spawn a Mascot in a chosen costume at the open spawn point nearest you (the Mascot cap, and one Employee of the
  // Month at a time, still apply). `gold`: true / false, never rolled.
  function spawnMascot(variant: MascotVariantId, gold: boolean): string {
    const zombie = zombies.spawn('mascot', null, { variant, gold, nearest: true });
    if (!zombie) return 'No safe spawn point right now';
    if (!zombie.type.mascot) return 'Two Mascots are already out: spawned a Shopper';
    if (gold && !zombie.type.gold) return `An Employee of the Month is already out: spawned a plain ${zombie.type.name}`;
    return `Spawned ${mascotTypes[variant].name}${zombie.type.gold ? ', Employee of the Month' : ''}`;
  }
  // Each press: the next costume in turn (Sir Waffles, Captain Coupon, ...), whatever the round.
  function nextMascot(counter: 'mascotIndex' | 'goldIndex', gold: boolean): string {
    const variant = MASCOT_VARIANT_IDS[state[counter] % MASCOT_VARIANT_IDS.length];
    const message = spawnMascot(variant, gold);
    if (message.startsWith('Spawned ')) state[counter] += 1;
    return message;
  }

  const run: Record<string, DebugCommand> = {
    spawn() {
      const id = selectedZombie();
      return zombies.spawn(id) ? `Spawned ${nameOf(id)}` : 'No safe spawn point right now';
    },
    spawnMascot: () => nextMascot('mascotIndex', false),
    spawnGoldMascot: () => nextMascot('goldIndex', true),
    summonBoss(id?: unknown) {
      const bossId: BossId | null = id === undefined
        ? BOSS_IDS[state.bossIndex]
        : typeof id === 'string' && Object.hasOwn(bossTypes, id) ? id as BossId : null;
      if (!rounds.started) rounds.start();
      const zombie = bossId ? bosses.summon(bossId) : null;
      return zombie ? `Summoned ${zombie.type.name ?? 'boss'}` : 'Boss unavailable this round or no safe spawn point';
    },
    cycleBoss() {
      state.bossIndex = (state.bossIndex + 1) % BOSS_IDS.length;
      return `Boss selected: ${bossTypes[BOSS_IDS[state.bossIndex]].name}`;
    },
    cycleZombie() {
      state.zombieIndex = (state.zombieIndex + 1) % ZOMBIE_IDS.length;
      return `Spawn type: ${nameOf(selectedZombie())}`;
    },
    clearZombies() {
      const n = zombies.aliveCount;
      zombies.clear();
      return `Removed ${n} zombie${n === 1 ? '' : 's'}`;
    },
    killZombies() {
      let n = 0;
      for (const z of [...zombies.zombies]) {
        if (!z.isAlive) continue;
        z.takeHit({ damage: z.health + 1, part: 'body', source: 'hazard' });
        n += 1;
      }
      return `Killed ${n} zombie${n === 1 ? '' : 's'}`;
    },

    nextRound() {
      rounds.skipRound();
      return `Round ${rounds.round}`;
    },
    jumpRounds() {
      rounds.jumpTo(Math.max(1, rounds.round) + debug.jumpRounds);
      return `Jumped to round ${rounds.round}`;
    },
    flashSale() {
      if (activeSale()) return 'A Flash Sale is already running';
      const started = flashSales.startNow();
      const sale = activeSale();
      return started && sale ? `Flash Sale: ${sale.label}` : 'Nothing worth putting on sale right now';
    },

    addPoints() {
      wallet.earn(debug.addPointsAmount);
      return `+${debug.addPointsAmount} points`;
    },
    zeroPoints() {
      wallet.spend(wallet.points);
      return 'Points set to 0';
    },

    god() {
      health.invulnerable = !health.invulnerable;
      return `God mode ${health.invulnerable ? 'on' : 'off'}`;
    },
    giveGun() {
      const id = WALL_GUN_IDS[state.gunIndex % WALL_GUN_IDS.length];
      state.gunIndex += 1;
      const owned = gun.owns(id);
      gun.give(weapons[id]);
      return owned ? `Refilled the ${weapons[id].name}` : `Gave the ${weapons[id].name}`;
    },
    upgradeGun() {
      const id = gun.def.id;
      const mods = gun.modsFor(id) ?? [];
      const next = nextTier(mods);
      if (!next) return `The ${gun.def.name} is already ${tierById('platinum').name}`;
      gun.setMods(id, withTier(weapons[id as WeaponId], mods, next));
      return `${gun.def.name}: ${tierById(next).name}`;
    },
    // Every Wardrobe item, free. What you already wear stays on; change at a fitting room.
    wardrobe() {
      const before = wardrobe.status.owned.length;
      wardrobe.grantAll();
      const added = wardrobe.status.owned.length - before;
      return added ? `Gave ${added} Wardrobe item${added === 1 ? '' : 's'}` : 'You already own every Wardrobe item';
    },

    doors() {
      toggleDoors(map.doors);
      return map.doors.every((d) => d.isOpen) ? 'Every door open' : 'Doors closed';
    },
    arena() {
      if (!arena) return 'The test range is switched off (debug.testArena)';
      const inside = arena.contains(player.position);
      player.teleport(inside ? map.playerSpawn : arena.playerSpawn);
      return inside ? 'Back in the mall' : 'In the test range';
    },

    upstairs() {
      const spots = map.levelTwo;
      if (!spots) return 'This map has no second floor';
      if (player.position.y > spots.minY) {
        player.teleport(spots.below);
        return 'Back downstairs';
      }
      spots.repair.open(); // (free, like the doors key: the way up has to be open)
      player.teleport(spots.arrival);
      return 'On Level 2';
    },

    workshop() {
      const spots = map.levelTwo;
      if (!spots?.workshop) return 'This map has no workshop';
      spots.repair.open();
      player.teleport(spots.workshop);
      return 'At the Build-A-Blaster bench';
    },

    // GRAB-A-GUN (game/features/clawMachine.js): Sunny in the next grab, or the machine moved now.
    clawPlush() {
      const claw = clawMachine();
      if (!claw) return 'This map has no claw machine';
      claw.forcePlush();
      return 'The next grab has Sunny in it';
    },
    clawMove() {
      const claw = clawMachine();
      if (!claw) return 'This map has no claw machine';
      const site = claw.moveNow();
      return site ? `GRAB-A-GUN moved to ${map.zones[site.zone]?.label ?? site.zone}` : 'Not moved: mid-grab, or no other open area';
    },

    // The benchmark itself is browser-side (fx/benchmark.js, run by main.ts on Shift+B); headless it only says so.
    benchmark() {
      return 'The benchmark runs in the browser: on the title or pause screen, press Shift+B';
    },

    // --- Boss Rush quick-test shortcuts ---
    skipBossWait() {
      if (rounds.inBreak) {
        rounds.endBreak(0);
        return `Skipped Round ${rounds.round} break`;
      }
      if (bosses?.inEntranceLead && bosses.skipLead?.()) {
        return `Skipped entrance lead -> ${bosses.active?.type.name ?? 'boss'}`;
      }
      const actives = bosses?.actives ?? (bosses?.active ? [bosses.active] : []);
      let cleared = 0;
      for (const z of actives) {
        if (z.introTimer > 0 || z.phaseShiftTimer > 0 || z.state === 'spawning') {
          z.introTimer = 0;
          z.phaseShiftTimer = 0;
          if (z.state === 'spawning') z.setState('chasing');
          cleared += 1;
        }
      }
      if (cleared > 0) return `Cleared intro/phase-shift wait on ${cleared} boss${cleared === 1 ? '' : 'es'}`;
      return 'No break, entrance lead, or intro timer active';
    },

    bossRushStage() {
      const switched = ensureBossRushMode();
      const cur = rounds.round;
      const next = switched
        ? 5
        : (BOSS_RUSH_CHECKPOINTS.find((r) => r > cur) ?? BOSS_RUSH_CHECKPOINTS[0]);
      rounds.jumpTo(next);
      const label = next === 1 ? 'Murray' : next === 5 ? 'Lorraine (pre-ambush)' : next === 6 ? 'Anchor Tenant Ambush' : 'Overtime';
      return `Boss Rush -> Round ${next} (${label})`;
    },

    bossPhase() {
      const actives = activeBosses();
      if (!actives.length) return 'No active boss to phase-shift';
      const notes = actives.map(advanceBossPhase).filter((note): note is string => Boolean(note));
      return notes.join(' | ') || 'No live boss to phase-shift';
    },

    killBoss() {
      const actives = [...activeBosses()];
      if (!actives.length) return 'No active boss to defeat';
      const names: string[] = [];
      for (const z of actives) {
        if (defeatBoss(z)) names.push(z.type.name ?? 'Boss');
      }
      return names.length ? `Defeated ${names.join(' & ')}` : 'No live boss to defeat';
    },

    bossRushKit() {
      const kitIds = (['rivetRifle', 'confettiCannon'] as const).filter((id) => weapons[id]);
      if (kitIds.length && gun.restore) {
        const saved = gun.serialize?.() ?? { slots: [], away: null };
        const heldId = gun.def?.id ?? null;
        const heldIndex = kitIds.indexOf(heldId as 'rivetRifle' | 'confettiCannon');
        gun.restore({
          current: heldIndex >= 0 ? heldIndex : 0,
          away: saved.away ?? null,
          slots: kitIds.map((id) => {
            const existing = saved.slots.find((s) => s.id === id);
            return {
              id,
              mods: withTier(weapons[id], existing?.mods ?? [], 'platinum'),
            };
          }),
        } as PlayerGunSnapshot, weapons);
      }
      const layerStrength = player?.stats?.armourLayerStrength ?? armourDefaults.armourLayerStrength;
      if (health.restoreArmour) health.restoreArmour(Array(health.maxArmourLayers).fill(layerStrength));
      else health.addArmour(health.maxArmourLayers);
      if (player?.stats && !health.isDead) player.stats.health = player.stats.maxHealth;
      if (equipment) {
        for (const pocketId of kiosk.pockets) {
          const heldId = pocketId === 'lethal' ? equipment.status.lethal.id
            : pocketId === 'tactical' ? equipment.status.tactical.id : null;
          const product = (heldId && kiosk.products[heldId]) || Object.values(kiosk.products).find((p) => p.pocket === pocketId);
          if (!product) continue;
          if (equipment.refill) equipment.refill(product.id, product.charges);
          else equipment.give?.(product.id, product.charges);
        }
      }
      wallet.earn(25000);
      return 'Boss Rush kit: Platinum Rivet + Confetti, full armour/pockets, +25,000 pts';
    },

    panel() {
      state.panelOpen = !state.panelOpen;
      return state.panelOpen ? 'Debug window shown' : 'Debug window hidden';
    },
  };

  // Commands with NO key (the keyboard has none left to spare): run them from the browser console,
  // window.__mall.g.debug.run('pockets'), or from a test. Not in the key table or the debug window.
  const keyless: Record<string, DebugCommand> = {
    skin(gunId?: unknown, skinId?: unknown) {
      if (!gunId || !skinId) return skinDebug.usage;
      if (typeof gunId !== 'string' || !Object.hasOwn(skins, gunId)) return skinDebug.unknownGun;
      if (skinId === 'default') {
        skinOverrides.delete(gunId);
        return skinDebug.cleared(weaponById(gunId)?.name ?? gunId);
      }
      const skin = typeof skinId === 'string' ? gunSkin(gunId, skinId) : undefined;
      if (!skin) return skinDebug.unknownSkin;
      skinOverrides.set(gunId, skin.id);
      return skinDebug.equipped(weaponById(gunId)?.name ?? gunId, skin.name);
    },
    challenge(gunId?: unknown, skinId?: unknown, action?: unknown, amount?: unknown) {
      if (!challenges) return challengeDebug.unavailable;
      if (typeof gunId !== 'string' || typeof skinId !== 'string') return challengeDebug.unknownChallenge;
      return challenges.debug(gunId, skinId, typeof action === 'string' ? action : undefined, amount);
    },
    armour() {
      health.addArmour(health.maxArmourLayers);
      return `Bubble Wrap: ${health.armour.length} layers`;
    },
    closing(mode?: unknown, bossId?: unknown, at?: unknown) {
      if (!closing) return 'This game has no closing checklist';
      if (mode !== undefined && typeof mode !== 'string') return 'Use closing, drop or grant, and an optional boss id';
      if (bossId !== undefined && typeof bossId !== 'string') return `Unknown closing boss: ${String(bossId)}`;
      const position = toVector3(at);
      return closing.debug(mode, bossId, position);
    },
    // Kiosk Kevin's equipment (game/equipment.ts): every pocket that has a product, full.
    pockets() {
      if (!equipment) return 'This game has no equipment';
      const filled = equipment.fill();
      return filled.length ? `Pockets full: ${filled.map((p) => `${p.charges} ${p.name}s`).join(', ')}` : 'Nothing to put in the pockets';
    },
    // Kiosk Kevin's cart (game/features/kiosk.js): move him now, to `siteId` or a random other open site.
    kioskMove(siteId?: unknown) {
      const kevin = features?.instanceOf('kiosk') as DebugKiosk | null | undefined;
      if (!kevin) return 'This map has no Kiosk Kevin';
      let requested: string | null;
      if (typeof siteId === 'string') requested = siteId;
      else if (siteId) return 'Not moved: mid-purchase, or no other open area';
      else requested = null;
      const site = kevin.moveNow(requested);
      return site ? `Kevin moved to ${site.where}` : 'Not moved: mid-purchase, or no other open area';
    },
    doorbuster() {
      if (activeSale()) return 'A Flash Sale is already running';
      const started = flashSales.startNow('doorbuster');
      const sale = activeSale();
      return started && sale ? `Doorbuster: ${sale.label}` : 'Nothing eligible for a Doorbuster right now';
    },
    flashSaleSoon(mode?: unknown) {
      if (activeSale() || pendingTeaser()) return 'A Flash Sale or teaser is already active';
      const saleMode: FlashSaleMode = mode === undefined ? 'category' : mode === 'category' ? 'category' : mode === 'doorbuster' ? 'doorbuster' : 'any';
      const teased = flashSales.teaseNow(saleMode);
      const teaser = pendingTeaser();
      return teased && teaser ? `Teaser: ${teaser.label}` : 'Nothing worth teasing right now';
    },
    // Boss Rush console helper: bossRush(1..7 | 'ambush' | 'finale' | 'overtime' | 'victory')
    bossRush(target: unknown = 6) {
      ensureBossRushMode();
      if (typeof target === 'number' && Number.isInteger(target) && target >= 1) {
        rounds.jumpTo(target);
        return `Boss Rush -> Round ${target}`;
      }
      if (target === 'ambush') {
        rounds.jumpTo(6);
        return 'Boss Rush -> Round 6 Fakeout Ambush (let it play!)';
      }
      if (target === 'finale') {
        rounds.jumpTo(6);
        const z = bosses?.summon?.('anchorTenant');
        if (z) {
          z.introTimer = 0;
          z.health = 1;
          return 'Boss Rush -> Anchor Tenant at 1 HP (1 shot triggers finale!)';
        }
        return 'Boss Rush -> Round 6 (Anchor Tenant pending)';
      }
      if (target === 'victory') {
        rounds.jumpTo(6);
        const z = bosses?.active ?? bosses?.summon?.('anchorTenant');
        if (z) {
          defeatBoss(z);
          return 'Boss Rush -> Triggered Anchor Tenant Victory finale';
        }
        return 'Could not summon Anchor Tenant for victory';
      }
      if (target === 'overtime') {
        rounds.jumpTo(7);
        return 'Boss Rush -> Round 7 Double-Boss Overtime';
      }
      return 'Usage: bossRush(1..7 | "ambush" | "finale" | "overtime" | "victory")';
    },
  };

  return {
    state,
    commands,
    skinFor: (gunId) => skinOverrides.get(gunId),
    clearSkinOverrides: () => skinOverrides.clear(),
    /** Run a command by id; the returned message is also kept as the "last result" for the window. */
    run(id, ...args) {
      const table: Record<string, DebugCommand> | null = Object.hasOwn(run, id) ? run : Object.hasOwn(keyless, id) ? keyless : null;
      if (!table) throw new Error(`debug: unknown command "${id}"`);
      if (onUse) onUse(id);
      state.last = table[id](...args);
      return state.last;
    },
    /** The command bound to this key code and Shift state (an exact match), or null. */
    resolve(code, shift = false) {
      return commands.find((c) => c.key === code && !!c.shift === !!shift) ?? null;
    },
    status() {
      const active = activeSale();
      const pending = pendingTeaser();
      return {
        round: rounds.round,
        points: wallet.points,
        alive: zombies.aliveCount,
        zombieType: nameOf(selectedZombie()),
        nextGun: weapons[WALL_GUN_IDS[state.gunIndex % WALL_GUN_IDS.length]].name,
        boss: formatBossStatus(activeBosses()),
        nextBoss: bossTypes[BOSS_IDS[state.bossIndex]].name,
        god: health.invulnerable,
        panelOpen: state.panelOpen,
        last: state.last,
        sale: active
          ? `${active.label} -${Math.round(active.discount * 100)}%`
          : pending ? `Soon: ${pending.label} (${Math.ceil(pending.remaining)}s)` : '',
      };
    },
    ids: Object.keys(run), // (the keyed commands: one per entry in config/debug.ts)
    keylessIds: Object.keys(keyless), // (run by id only: 'skin', 'pockets')
  };
}
