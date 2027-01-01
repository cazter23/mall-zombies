// =============================================================================
// DEBUG COMMANDS: the developer shortcuts (spawn a zombie, skip a round, god mode, give a gun...), as plain
// functions on the real game's systems so they run in Node tests like everything else. The KEYS for them are
// a table in config/debug.js (`debug.commands`); main.js turns a key press into run(id) and ui/debugPanel.js lists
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

import { debug } from '../config/debug.js';
import { kiosk } from '../config/kiosk.js';
import { gunSkin, skins, skinDebug, challengeDebug } from '../config/skins.js';
import { weapons } from '../config/weapons.ts';
import { mascotTypes, zombieTypes } from '../config/zombies.ts';
import { bossTypes } from '../config/bosses.ts';
import { MASCOT_VARIANT_IDS } from '../zombies/mascotVariants.ts';
import { armourDefaults } from '../player/stats.ts';
import { toggleDoors } from '../world/door.js';
import { nextTier, withTier, tierById } from '../weapons/upgrades.ts';

const ZOMBIE_IDS = Object.keys(zombieTypes);
const BOSS_IDS = Object.keys(bossTypes).sort((a,b)=>(bossTypes[a].firstRounds?.[0] ?? Infinity)-(bossTypes[b].firstRounds?.[0] ?? Infinity));
const WALL_GUN_IDS = Object.keys(weapons).filter((id) => id !== 'stapleGun');
const BOSS_RUSH_CHECKPOINTS = [1, 5, 6, 7];
const nameOf = (id) => id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function formatBossStatus(list) {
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
    return `${z.type.name} (${tag})`;
  }).join(' + ');
}

/** @param {{ map: unknown; zombies: unknown; rounds: unknown; wallet: unknown; gun: unknown; health: unknown; player: unknown; arena: unknown; flashSales: unknown; bosses: unknown; wardrobe: unknown; features?: unknown; equipment?: unknown; challenges?: unknown; closing?: unknown; state?: unknown; setMode?: ((...args: never[]) => unknown) | null; commands?: typeof debug.commands; onUse?: ((id: string) => void) | null }} options */
export function createDebugCommands({ map, zombies, rounds, wallet, gun, health, player, arena, flashSales, bosses, wardrobe, features = null, equipment = null, challenges = null, closing = null, state: gameState = null, setMode = null, commands = debug.commands, onUse = null }) {
  const clawMachine = () => features?.instanceOf('clawMachine') ?? null; // GRAB-A-GUN
  const state = { panelOpen: debug.panel.startOpen, zombieIndex: 0, bossIndex: 0, gunIndex: 0, mascotIndex: 0, goldIndex: 0, last: '' };
  const skinOverrides = new Map();
  const selectedZombie = () => ZOMBIE_IDS[state.zombieIndex];

  function ensureBossRushMode() {
    if (gameState?.mode === 'bossRush') return false;
    if (!setMode) return false;
    setMode('bossRush');
    return true;
  }

  function defeatBoss(z) {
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

  function advanceBossPhase(z) {
    if (!z?.isAlive) return null;
    z.introTimer = 0;
    z.phaseShiftTimer = 0;
    if (z.state === 'spawning') z.setState('chasing');
    const frac = z.health / Math.max(1, z.maxHealth);
    if (z.type.eldritch) {
      const p2 = z.type.thresholds.phase2;
      const p3 = z.type.thresholds.phase3;
      if (frac > p2 + 0.01) {
        z.health = Math.max(1, Math.floor(z.maxHealth * p2));
        return `${z.type.name} -> Phase 2 (66%)`;
      }
      if (frac > p3 + 0.01) {
        z.health = Math.max(1, Math.floor(z.maxHealth * p3));
        return `${z.type.name} -> Phase 3 (33%)`;
      }
      z.health = 1;
      return `${z.type.name} -> 1 HP`;
    }
    const enrageAt = z.type.enrage?.threshold ?? 0.5;
    if (frac > enrageAt + 0.01) {
      z.health = Math.max(1, Math.floor(z.maxHealth * enrageAt));
      return `${z.type.name} -> Phase 2 (${Math.round(enrageAt * 100)}%)`;
    }
    if (z.type.returnRequired) {
      z.takeHit({ damage: z.health, part: 'body', source: 'hazard' });
      return `${z.type.name} -> Speechless (1 HP)`;
    }
    z.health = 1;
    return `${z.type.name} -> 1 HP`;
  }

  // Spawn a Mascot in a chosen costume at the open spawn point nearest you (the Mascot cap, and one Employee of the
  // Month at a time, still apply). `gold`: true / false, never rolled.
  function spawnMascot(variant, gold) {
    const zombie = zombies.spawn('mascot', null, { variant, gold, nearest: true });
    if (!zombie) return 'No safe spawn point right now';
    if (!zombie.type.mascot) return 'Two Mascots are already out: spawned a Shopper';
    if (gold && !zombie.type.gold) return `An Employee of the Month is already out: spawned a plain ${zombie.type.name}`;
    return `Spawned ${mascotTypes[variant].name}${zombie.type.gold ? ', Employee of the Month' : ''}`;
  }
  // Each press: the next costume in turn (Sir Waffles, Captain Coupon, ...), whatever the round.
  function nextMascot(counter, gold) {
    const variant = MASCOT_VARIANT_IDS[state[counter] % MASCOT_VARIANT_IDS.length];
    const message = spawnMascot(variant, gold);
    if (message.startsWith('Spawned ')) state[counter] += 1;
    return message;
  }

  const run = {
    spawn() {
      const id = selectedZombie();
      return zombies.spawn(id) ? `Spawned ${nameOf(id)}` : 'No safe spawn point right now';
    },
    spawnMascot: () => nextMascot('mascotIndex', false),
    spawnGoldMascot: () => nextMascot('goldIndex', true),
    summonBoss(id = BOSS_IDS[state.bossIndex]) {
      if (!rounds.started) rounds.start();
      const zombie = bosses.summon(id);
      return zombie ? `Summoned ${zombie.type.name}` : 'Boss unavailable this round or no safe spawn point';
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
      if (flashSales.active) return 'A Flash Sale is already running';
      return flashSales.startNow() ? `Flash Sale: ${flashSales.active.label}` : 'Nothing worth putting on sale right now';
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
      const next = nextTier(gun.modsFor(id));
      if (!next) return `The ${gun.def.name} is already ${tierById('platinum').name}`;
      gun.setMods(id, withTier(weapons[id], gun.modsFor(id), next));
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
      return site ? `GRAB-A-GUN moved to ${map.zones[site.zone].label}` : 'Not moved: mid-grab, or no other open area';
    },

    // The benchmark itself is browser-side (fx/benchmark.js, run by main.js on Shift+B); headless it only says so.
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
      const actives = bosses?.actives ?? (bosses?.active ? [bosses.active] : []);
      if (!actives.length) return 'No active boss to phase-shift';
      const notes = actives.map(advanceBossPhase).filter(Boolean);
      return notes.join(' | ') || 'No live boss to phase-shift';
    },

    killBoss() {
      const actives = [...(bosses?.actives ?? (bosses?.active ? [bosses.active] : []))];
      if (!actives.length) return 'No active boss to defeat';
      const names = [];
      for (const z of actives) {
        if (defeatBoss(z)) names.push(z.type.name);
      }
      return names.length ? `Defeated ${names.join(' & ')}` : 'No live boss to defeat';
    },

    bossRushKit() {
      const kitIds = ['rivetRifle', 'confettiCannon'].filter((id) => weapons[id]);
      if (kitIds.length && gun.restore) {
        const saved = gun.serialize?.() ?? { slots: [], away: null };
        const heldId = gun.def?.id ?? null;
        const heldIndex = kitIds.indexOf(heldId);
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
        }, weapons);
      }
      const layerStrength = player?.stats?.armourLayerStrength ?? armourDefaults.armourLayerStrength;
      if (health.restoreArmour) health.restoreArmour(Array(health.maxArmourLayers).fill(layerStrength));
      else health.addArmour(health.maxArmourLayers);
      if (player?.stats && !health.isDead) player.stats.health = player.stats.maxHealth;
      if (equipment) {
        for (const pocketId of kiosk.pockets) {
          const heldId = equipment.status?.[pocketId]?.id;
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
  const keyless = {
    skin(gunId, skinId) {
      if (!gunId || !skinId) return skinDebug.usage;
      if (!Object.hasOwn(skins, gunId)) return skinDebug.unknownGun;
      if (skinId === 'default') {
        skinOverrides.delete(gunId);
        return skinDebug.cleared(weapons[gunId].name);
      }
      const skin = gunSkin(gunId, skinId);
      if (!skin) return skinDebug.unknownSkin;
      skinOverrides.set(gunId, skin.id);
      return skinDebug.equipped(weapons[gunId].name, skin.name);
    },
    challenge(...args) {
      return challenges ? challenges.debug(...args) : challengeDebug.unavailable;
    },
    armour() {
      health.addArmour(health.maxArmourLayers);
      return `Bubble Wrap: ${health.armour.length} layers`;
    },
    closing(...args) {
      return closing?.debug(...args) ?? 'This game has no closing checklist';
    },
    // Kiosk Kevin's equipment (game/equipment.js): every pocket that has a product, full.
    pockets() {
      if (!equipment) return 'This game has no equipment';
      const filled = equipment.fill();
      return filled.length ? `Pockets full: ${filled.map((p) => `${p.charges} ${p.name}s`).join(', ')}` : 'Nothing to put in the pockets';
    },
    // Kiosk Kevin's cart (game/features/kiosk.js): move him now, to `siteId` or a random other open site.
    kioskMove(siteId = null) {
      const kevin = features?.instanceOf('kiosk');
      if (!kevin) return 'This map has no Kiosk Kevin';
      const site = kevin.moveNow(siteId);
      return site ? `Kevin moved to ${site.where}` : 'Not moved: mid-purchase, or no other open area';
    },
    doorbuster() {
      if (flashSales.active) return 'A Flash Sale is already running';
      return flashSales.startNow('doorbuster') ? `Doorbuster: ${flashSales.active.label}` : 'Nothing eligible for a Doorbuster right now';
    },
    flashSaleSoon(mode = 'category') {
      if (flashSales.active || flashSales.pending) return 'A Flash Sale or teaser is already active';
      return flashSales.teaseNow(mode) ? `Teaser: ${flashSales.pending.label}` : 'Nothing worth teasing right now';
    },
    // Boss Rush console helper: bossRush(1..7 | 'ambush' | 'finale' | 'overtime' | 'victory')
    bossRush(target = 6) {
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
      const table = Object.hasOwn(run, id) ? run : Object.hasOwn(keyless, id) ? keyless : null;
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
      return {
        round: rounds.round,
        points: wallet.points,
        alive: zombies.aliveCount,
        zombieType: nameOf(selectedZombie()),
        nextGun: weapons[WALL_GUN_IDS[state.gunIndex % WALL_GUN_IDS.length]].name,
        boss: formatBossStatus(bosses?.actives?.length ? bosses.actives : (bosses?.active ? [bosses.active] : [])),
        nextBoss: bossTypes[BOSS_IDS[state.bossIndex]].name,
        god: health.invulnerable,
        panelOpen: state.panelOpen,
        last: state.last,
        sale: flashSales.active
          ? `${flashSales.active.label} -${Math.round(flashSales.active.discount * 100)}%`
          : flashSales.pending ? `Soon: ${flashSales.pending.label} (${Math.ceil(flashSales.pending.remaining)}s)` : '',
      };
    },
    ids: Object.keys(run), // (the keyed commands: one per entry in config/debug.js)
    keylessIds: Object.keys(keyless), // (run by id only: 'skin', 'pockets')
  };
}
