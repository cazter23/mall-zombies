// =============================================================================
// CREATE GAME: builds and wires every gameplay system, and runs one fixed tick.
// No DOM, no WebGL: main.js owns the browser side (renderer, pointer lock, menus,
// the controller menus, drawing) and passes in the parts that need a browser:
//   hud        ui/hud.js            (tests pass a do-nothing stand-in)
//   sound      audio/sound.js       (same)
//   viewmodel  weapons/viewmodel.js (the gun drawn in your hands; same)
//   input      core/input.js        (the real Input works in Node with stub window/document)
// Everything else (map, player, guns, zombies, rounds, points, buyables) is real, so a
// whole run can be played in a Node test (tests/fullRun.test.js).
//
//   const g = createGame({ scene, camera, input, hud, sound, viewmodel, ... })
//   g.update(dt)   one fixed tick (60 Hz) of gameplay
//   g.resetRun()   Play again: everything back to the start of a run
//   g.state        { forceRun, over, padPlaying, running }  (window.__mall.game)
//   g.events       the event bus (game/events.js lists every event): systems announce, features listen
//   g.pricing      every price the player pays (game/pricing.js): config base price + any discount
//   g.wardrobe     the current outfit and bag (game/wardrobe.js)
//   g.flashSales   the mall PA's timed discounts (game/flashSales.js); .active = the sale running now (or null)
//   g.debug        the developer shortcuts (game/debugCommands.js): run(id), resolve(key, shift), status()
//   g.equipment    Kiosk Kevin's equipment: the Lethal and Tactical pockets and the throw (game/equipment.js);
//                  g.throwables = the thrown things in the air (weapons/ballistics.js, bouncing off zombies)
//   g.rockets      the Bottle Rocket Bazooka's rockets in the air (weapons/ballistics.js, zombies 'bounce'; each bursts on its first contact)
//   g.<system>     map, colliders, arena, shootables, stats, player, wallet, runStats, effects, aimAssist,
//                  gun, interactions, melee, health, zombies, mascotCostumes, rounds, death
// =============================================================================

import { feel } from '../config/feel.js';
import { audio } from '../config/audio.js';
import { checkColliderGrid } from '../world/colliderGrid.js';
import { Vector3 } from 'three';
import { powerUps as incentiveConfig } from '../config/powerUps.js';
import { economy, maxAliveForRound } from '../config/economy.js';
import { upgrades } from '../config/upgrades.js';
import { bossTiming, bossTypes } from '../config/bosses.js';
import { bossRush } from '../config/bossRush.js';
import { createBossDirector } from './bossDirector.js';
import { configureBossVouchers } from './bossVouchers.js';
import { createShutterSounds } from './shutterSounds.js';
import { createDoorOpenings } from './doorOpenings.js';
import { mascotGold, zombieSoundCues } from '../config/zombies.js';
import { weapons, melee as meleeWeapons } from '../config/weapons.js';
import { loadMap } from '../maps/index.js';
import { createPlayerStats, resetPlayerStats } from '../player/stats.js';
import { PlayerController } from '../player/controller.js';
import { createPlayerHealth } from '../player/health.js';
import { createEffects } from '../fx/effects.js';
import { createContactShadows } from '../fx/contactShadows.js';
import { createAmbience } from './ambience.js';
import { createSoundStage } from './soundStage.js';
import { createPowerUps } from './powerUps.js';
import { closingTime } from '../config/closingTime.js';
import { createClosingTime } from './closingTime.js';
import { createClosingKeyView } from '../fx/closingKeyView.js';
import { createPowerUpView } from '../fx/powerUpView.js';
import { createPlayerGun } from '../weapons/playerGun.js';
import { createMelee } from '../weapons/melee.js';
import { createAimAssist } from '../weapons/aimAssist.js';
import { createBalls } from '../weapons/ballistics.js';
import { createEquipment } from './equipment.js';
import { createBagDrops } from './bagDrops.js';
import { createZombieManager } from '../zombies/zombieManager.js';
import { createMascotCostumes } from './mascotCostumes.js';
import { createSurfaceSlows } from './surfaceSlows.js';
import { createEvents } from './events.js';
import { createPricing } from './pricing.js';
import { createFlashSales, saleEligibility, doorbusterCandidates, nearOpenSpawnPoints, reachableInTime } from './flashSales.js';
import { createAnnouncer } from './announcer.js';
import { createDebugCommands } from './debugCommands.js';
import { createWarranty } from './warranty.js';
import { createSecondChance } from './secondChance.js';
import { createWardrobe } from './wardrobe.js';
import { createOutfitRail } from './outfitRail.js';
import { createRunStats } from './runStats.js';
import { createSkinSave } from './skinSave.js';
import { createSkins } from './skins.js';
import { createChallenges } from './challenges.js';
import { createGuideSave } from './guideSave.js';
import { createGuide } from './guide.js';
import { createLostFound } from './lostFound.js';
import { createReturnQuest } from './returnQuest.js';
import { createWallet, pointsForHit } from './wallet.js';
import { createRounds } from './rounds.js';
import { createClockIn } from './clockIn.js';
import { createStragglers } from './stragglers.js';
import { createRungUp } from './rungUp.js';
import { createShoplifting } from './shoplifting.js';
import { createInteractions } from './interactions.js';
import { buildFeatures, featuresOf } from './features/index.js';
import { ownedAttachments, unlockAttachment } from './features/attachmentCounter.js';
import { createSaveGame } from './saveGame.js';
import { DEFAULT_RUN_RULES, bossHealthRoundFor, resolveRunRules, runRulesEqual } from './runRules.js';
import { comboName } from '../config/workshop.js';

const DEG_TO_RAD = Math.PI / 180;

/**
 * @param scene, camera   three.js scene (the map, zombies and effects go in it) and the world camera
 * @param input           core/input.js Input (or a test double with the same calls)
 * @param hud, sound, viewmodel  browser parts (see the header)
 * @param skinSave        optional permanent skin record (memory by default; main.js supplies browser storage)
 * @param guideSave       optional permanent Survival Guide record (memory by default; main.js supplies browser storage)
 * @param mapId           which map (maps/index.js)
 * @param buildTestRange  optional (scene, colliders) => arena: the debug movement/shooting range
 * @param debugTick       optional () => void, run each live tick just before the player moves
 *                        (main.js handles its debug keys there)
 * @param onPlayerDeath   optional () => void, after the game has registered the death (main.js
 *                        frees the mouse there)
 */
export function createGame({
  scene,
  camera,
  input,
  hud,
  sound,
  viewmodel,
  skinSave = createSkinSave({ storage: null }),
  guideSave = createGuideSave({ storage: null }),
  mapId = 'mall',
  buildTestRange = null,
  debugTick = null,
  onPlayerDeath: afterDeath = null,
  saveStorage = undefined, // Save & Quit's slot (game/saveGame.js): localStorage in the browser; tests pass their own
}) {
  // One shared list of solid boxes: the map, debug add-ons and doors all write into it;
  // the player, zombies and bullets all read it.
  const colliders = [];
  const map = loadMap(mapId, scene, colliders);
  // Debug-only open area for testing movement and shooting (press T).
  const arena = buildTestRange ? buildTestRange(scene, colliders) : null;
  // Live combat bodies also block a vault's path and landing, even without a world collider.
  const shootables = [...(arena ? arena.shootables : [])];
  const stats = createPlayerStats();
  // Where a run starts: the map's spawn, or the active stage's (Boss Rush / Arena Survival; read at reset time).
  const activeStageId = () => (state.mode === 'bossRush' ? bossRush.stage.id : state.arena);
  const playerSpawn = () => map.arenas?.[activeStageId()]?.playerSpawn ?? map.playerSpawn;
  // Player slows (a boss's: the Janitor's wet floor, the Guard's taser; Scoops' melt): each reports its factor here, the
  // lowest becomes stats.surfaceSpeed.
  const surfaces = createSurfaceSlows(stats);
  const player = new PlayerController({
    camera,
    input,
    stats,
    colliders,
    spawn: map.playerSpawn,
    getBodies: () => shootables, // live hitboxes also block vault paths/landings
  });
  // Systems announce what happened here; payouts, stats, HUD and sound listen (see the wiring below).
  const events = createEvents();
  // Where every world-space and zombie sound comes from: placed in 3D, muffled by walls and floors, the horde as a crowd bed (game/soundStage.js).
  let zombies;
  const soundStage = createSoundStage({ map, player, sound, zombies: () => zombies?.zombies ?? [] });
  // Per-run rule overrides (Boss Rush, Custom Mutations): plain JSON-serializable data, vanilla by default (game/runRules.js).
  let runRules = DEFAULT_RUN_RULES;
  const getRules = () => runRules;
  // Every price the player pays goes through here (base price from config/economy.js + any discount).
  const pricing = createPricing({ getPriceMultiplier: () => runRules.priceMultiplier });
  // Points. Every gain/spend shows a "+60" / "-500" pop-up by the counter.
  const wallet = createWallet({
    onChange: (amount, points, style) => style ? hud.pointsPopup(amount, style) : hud.pointsPopup(amount),
    getMultiplier: () => stats.pointsMultiplier,
    getStartingPoints: () => runRules.startingPoints ?? economy.startingPoints,
  });
  const runStats = createRunStats();
  events.on('purchase', ({ kind, id, cost }) => pricing.spendVoucher(kind, id, cost));
  events.on('playerDeath', () => {
    pricing.clearVoucher();
    for (const zombie of zombies.zombies) zombie.clearBossEffects();
  });
  // A player attack (gun or box cutter) hit something: announce it.
  const announceHit = (hit) => events.emit('hit', hit);
  const effects = createEffects(scene, { surfaces: [map.group, ...(arena ? [arena.group] : [])], colliders });
  // Impact marks keep a list of the map's surfaces (fx/impactMarks.js): a barrier rolling up or open is when the map changes.
  for (const name of ['barrierOpening', 'barrierOpened']) events.on(name, () => effects.refreshSurfaces());
  const aimAssist = createAimAssist({ player, input, shootables, colliders });
  const balls = createBalls({ colliders, shootables }); // the Tennis Ball Launcher's balls in the air (weapons/ballistics.js); the gun throws them, main.js draws them
  const rockets = createBalls({ colliders, shootables, zombies: 'bounce' }); // the Bottle Rocket Bazooka's rockets: the burst does the damage (weapons/blast.js)
  const gun = createPlayerGun({
    def: weapons.stapleGun,
    stats,
    player,
    input,
    colliders,
    shootables,
    effects,
    viewmodel,
    hud,
    sound,
    soundStage,
    balls,
    onProjectileHit: () => { if (!runFrozen()) runStats.shotsHit += 1; }, // a thrown ball's first hit makes its shot a hit
    onProjectileImpact: (impact) => events.emit('projectileImpact', impact),
    onShot: (shot) => events.emit('shot', shot),
    onHit: announceHit,
    onReload: (reload) => events.emit('reload', reload),
    aimAssist,
    rockets,
    onBlast: (blast) => events.emit('gunBlast', blast),
  });
  events.on('playerDeath', () => gun.stopCharge());
  // Buyables (hold F / X): the map's doors and wall buys.
  const interactions = createInteractions({
    input,
    player,
    wallet,
    sound,
    colliders, // buy spots must be in plain sight (no buying through walls)
    onReloadTap: () => gun.requestReload(), // controller X tapped next to a buyable: it was a reload
    onPurchase: (purchase) => events.emit('purchase', purchase),
  });
  // Buying a door is a moment (game/doorOpenings.js announces it: the area, each barrier going up and clunking home;
  // the PA welcome, sounds, dust, glow and rumble listen). Its sounds follow the real barrier (game/shutterSounds.js).
  const doorOpenings = createDoorOpenings({ events, doors: map.doors, zones: map.zones, player });
  const shutterSounds = createShutterSounds({ events, sound, soundStage });
  for (const door of map.doors) {
    interactions.add({
      get label() {
        const area = map.areaUnlocks?.destination(door);
        return area ? map.zones[area].label : door.label;
      },
      get title() { return map.areaUnlocks ? `Unlock ${this.label}` : this.label; },
      kind: 'door', // (for the 'purchase' event)
      id: door.id,
      get pricingId() { return map.areaUnlocks ? map.areaUnlocks.destination(door) : door.id; },
      verb: map.areaUnlocks ? 'unlock' : (door.verb ?? 'open'),
      detail: map.areaUnlocks ? 'Includes connections to unlocked areas' : '',
      get cost() {
        return pricing.priceOf('door', map.areaUnlocks ? map.areaUnlocks.destination(door) : door.id);
      },
      position: door.position,
      seeThrough: [door.barrier.collider], // the shutter itself doesn't block the view of its own buy spot
      available: () => map.areaUnlocks ? map.areaUnlocks.destination(door) !== null : !door.isOpen,
      use: () => {
        if (!map.areaUnlocks) return door.open();
        const areaId = map.areaUnlocks.destination(door);
        return { areaId, openedDoorIds: map.areaUnlocks.unlock(areaId, { bought: door.id }) };
      },
    });
  }
  const melee = createMelee({
    def: meleeWeapons.boxCutter,
    stats,
    player,
    input,
    getWeapon: () => gun.weapon, // the gun in hand (knifing cancels its reload)
    shootables,
    colliders,
    effects,
    hud,
    sound,
    onHit: announceHit,
  });

  // The game runs while the mouse is locked (Esc pauses) or while playing on a controller
  // (Start pauses). A controller doesn't need the mouse locked.
  const state = {
    mode: 'standard', // 'standard' | 'arena' | 'bossRush' (g.setMode / g.setArena). Fresh-run resets keep it.
    closingMode: 'directed', // Title confirmation selects the mode; fresh-run resets keep it.
    // ARENA SURVIVAL (config/arenas.js): null = the whole mall, or the arena id the run is locked in (g.setArena). Fresh-run resets keep it.
    arena: null,
    get closingQuest() { return runRules.closingQuest === 'auto' ? (!this.arena && this.mode === 'standard') : Boolean(runRules.closingQuest); }, // Closing Time exists (an arena or custom mode can disable it)
    get showClosingGuidance() { return this.closingMode === 'directed' && this.closingQuest; },
    forceRun: false, // debug: run without pointer lock (used by automated tests)
    over: false, // death or Clock out
    won: false,
    winPending: false, // waiting for Clock out or Stay for overtime
    winCelebrating: false, // true during Boss Rush's live victory finale so the player stays free to move and watch
    machineLockdown: false, // Boss Rush: Officer Kettle temporarily locks RESTOCK-O-MATIC & GRAB-A-GUN
    padPlaying: false, // started/resumed with a controller
    menu: null, // an in-game menu a feature has open (Build-A-Blaster's 'orderForm'): the player stands still, the world doesn't
    assisted: false, // gameplay-changing debug command used; career records ignore this run
    get running() {
      return !this.over && (!this.winPending || this.winCelebrating) && (input.locked || this.padPlaying || this.forceRun);
    },
  };
  const challenges = createChallenges({ events, state, save: skinSave });
  const skins = createSkins({ save: skinSave });
  const guide = createGuide({ events, state, save: guideSave }); // the Staff Survival Guide's sightings and kill counts
  const lostFound = createLostFound({ events, state, save: guideSave }); // lost property logged for good (the same record)
  const runFrozen = () => state.over || state.winPending;
  const ambience = createAmbience({ map, player, sound, colliders });
  const contactShadows = createContactShadows(scene, colliders);
  events.on('playerDeath', () => ambience.silence());
  events.on('playerDeath', () => sound.playDeathMusic?.({ receiptAt: feel.death.resultsDelay }));
  events.on('runReset', () => sound.stopDeathMusic?.());
  let rounds = null; // created below, once the zombie manager exists
  const getRound = () => Math.max(1, rounds ? rounds.round : 1);
  const death = { timer: 0, resultsShown: false, summary: null };
  let secondChance = null; // the one self-revive per run (game/secondChance.js): created below, once the zombie manager exists
  let winSummary = null;
  let overtimeFrom = null; // the first overtime round (set by Stay for overtime), or null

  function buildRunSummary() {
    return Object.freeze({
      timeAlive: runStats.timeAlive,
      round: rounds.round,
      pointsEarned: wallet.totalEarned,
      pointsSpent: wallet.totalSpent,
      pointsRemaining: wallet.points,
      shotsFired: runStats.shotsFired,
      shotsHit: runStats.shotsHit,
      kills: runStats.kills,
      headshotKills: runStats.headshotKills,
      meleeKills: runStats.meleeKills,
      bossesDefeated: runStats.bossesDefeated,
      accuracy: runStats.accuracy,
      assisted: state.assisted || health.invulnerable,
      killedBy: health.killedBy,
      secondChanceUsed: secondChance.status === 'used', // the receipt's "Second Chance · Used" line
      // What you were wearing (slot -> item id or null): the receipt's DIED WEARING line.
      wearing: Object.freeze(Object.fromEntries(outfitRail.snapshot().map(({ slot, id }) => [slot, id]))),
      // The guns you named at Build-A-Blaster (the receipt reads them out).
      survivedBy: gun.namedBuilds.map((build) => ({ name: build.name, combo: comboName(build), confirmed: build.confirmed ?? 0 })),
      skinsUnlocked: challenges.earned,
      closingDone: closing.done,
      closingMode: state.closingMode, // 'directed' | 'classic': the Closing Time rewards read it (game/challenges.js closingWin)
      mode: state.mode, // 'standard' | 'arena' | 'bossRush'
      arena: state.arena, // the arena the run was locked in, or null (the receipt and career record read it)
      won: state.won,
      winTime: state.won ? winSummary?.timeAlive ?? runStats.timeAlive : null,
      winRound: state.won ? winSummary?.round ?? rounds.round : null,
      // Whole overtime rounds survived, or null before overtime. (Not round - winRound: after a win in the break,
      // overtime starts with the round the win happened in.)
      overtimeRounds: overtimeFrom === null ? null : Math.max(0, rounds.round - overtimeFrom),
    });
  }

  // THE single place the player dies (player/health.js calls it once per lethal hit). A held Second Chance covers the
  // hit instead (game/secondChance.js: full health where you stand, a shove, a grace period) and the run goes on.
  function onPlayerDeath() {
    if (state.over) return;
    if (secondChance.redeem()) return;
    state.over = true;
    state.winPending = false;
    death.timer = 0;
    death.resultsShown = false;
    const summary = buildRunSummary();
    death.summary = summary;
    hud.setDead(true);
    state.padPlaying = false;
    if (afterDeath) afterDeath(); // main.js frees the mouse now, so it's usable by the results screen
    events.emit('playerDeath');
    events.emit('runEnd', { summary, previousSummary: state.mode === 'bossRush' && state.won ? winSummary : null });
  }

  function onRunWon() {
    if (state.over || state.won || !closing.readyToLeave) return; // (all four keys, lines 1 to 3 and paid validation and the Last Customer defeated)
    state.won = true;
    state.winPending = true;
    closing.completeLeaving(); // line 4 is the win itself: ticked here, before the summary, so the receipt reads 4 of 4
    winSummary = buildRunSummary();
    ambience.silence();
    events.emit('runWon', { summary: winSummary, reason: 'closingTime' });
  }
  events.on('escapeVanStart', onRunWon);

  function onGauntletWon() {
    if (state.over || state.won) return;
    state.won = true;
    state.winPending = true;
    state.winCelebrating = state.mode === 'bossRush';
    if (state.winCelebrating) zombies.clearNonBosses?.({ puff: true });
    winSummary = buildRunSummary();
    ambience.silence();
    events.emit('runWon', { summary: winSummary, reason: state.mode });
  }

  function clockOut() {
    if (!state.winPending) return false;
    state.over = true;
    state.winPending = false;
    state.winCelebrating = false;
    state.padPlaying = false;
    events.emit('runEnd', { summary: winSummary });
    return true;
  }

  // Leaving a run from a menu (Quit to title, Restart run): main.js calls this BEFORE it resets. A won run that is
  // still on the clock (the receipt's choice is pending, or overtime is being played) is recorded here, exactly once:
  // the win plus whatever overtime added. A run that was never won is not recorded, and a run that already ended
  // (death, Clock out) was recorded when it ended.
  function leaveRun() {
    if (state.over || !state.won) return false;
    // Boss Rush clears are recorded as soon as the victory receipt opens; leaving from that receipt needs no duplicate runEnd.
    if (state.mode === 'bossRush' && state.winPending) {
      state.over = true;
      state.winPending = false;
      state.winCelebrating = false;
      state.padPlaying = false;
      return true;
    }
    const summary = state.winPending ? winSummary : buildRunSummary();
    const previousSummary = state.mode === 'bossRush' ? winSummary : null;
    state.over = true;
    state.winPending = false;
    state.winCelebrating = false;
    state.padPlaying = false;
    events.emit('runEnd', { summary, previousSummary });
    return true;
  }

  function stayForOvertime() {
    if (!state.winPending) return false;
    state.winPending = false;
    state.winCelebrating = false;
    interactions.reset();
    rounds.startOvertime();
    clockIn.reset(); // the fresh break can be cut short like any other
    overtimeFrom = rounds.round;
    events.emit('overtimeStart', { round: rounds.round });
    return true;
  }

  // A summary as its receipt shows it. Classic has no checklist line on a receipt, and closingDone: null is the ONE
  // value that says so (ui/screens.js receiptLinesFor). The death receipt below and main.js's win receipt both use this.
  // (A win's summary is taken the moment the van leaves, before the Closing Time rewards are paid: its receipt lists what the shift has earned now.)
  const receiptFor = (summary) => {
    const earned = challenges.earned; // (the same summary object comes back when it is already current: a death's was taken after)
    const shown = summary.won && earned.length !== summary.skinsUnlocked?.length ? { ...summary, skinsUnlocked: earned } : summary;
    return state.showClosingGuidance ? shown : { ...shown, closingDone: null };
  };

  function showResults() {
    death.resultsShown = true;
    hud.showResults(receiptFor(death.summary));
  }

  const health = createPlayerHealth({ stats, onDeath: onPlayerDeath, onRegenStart: () => events.emit('regenStart') });

  // Kiosk Kevin's equipment (game/equipment.js): the two pockets and the throw. Thrown things fly on their own ballistics
  // instance that bounces off zombies without hurting them (they only hurt where they burst); main.js draws them.
  const throwables = createBalls({ colliders, shootables, zombies: 'bounce' });
  const equipment = createEquipment({
    input, player, gun, melee, health, state, shootables, colliders, effects, sound, soundStage, events, throwables, getRound,
  });
  // Shopping bags: a bag-carrying zombie sometimes drops one with something from Kevin's cart in it (game/bagDrops.js).
  const bagDrops = createBagDrops({ events, equipment, health, player, colliders, scene, getRound, state, sound });

  zombies = createZombieManager({
    scene,
    colliders,
    player,
    shootables,
    effects,
    spawnPoints: map.spawnPoints,
    isZoneOpen: (zone) => map.zones[zone].open,
    getRound,
    getRounds: () => rounds,
    getHealthRound: (typeId, round) => (Object.hasOwn(bossTypes, typeId) ? bossHealthRoundFor(runRules, round) : round),
    getHealthMultiplier: (typeId) => {
      const base = closing.healthMultiplier * runRules.zombieHealthMultiplier;
      if (!Object.hasOwn(bossTypes, typeId)) return base;
      const modeScale = runRules.bossHealthMultiplier > 1 ? (bossTypes[typeId].bossRushHealthScale ?? 1) : 1;
      return base * runRules.bossHealthMultiplier * modeScale;
    }, // (overtime + runRules health scaling; read at spawn time)
    canAttack: () => !health.isDead,
    onPlayerHit: (damage, zombie, knockback = null, attackerPosition = null) => {
      // Second Chance's grace period: the swing lands on nothing, so nothing reacts to it (no damage arrow, rumble, outfit
      // tag or boss effect for a hit that did no damage).
      if (health.isReviveProtected) return;
      const pos = attackerPosition || (zombie?.position ? { x: zombie.position.x, z: zombie.position.z } : null);
      let hitDirection = null;
      if (pos && player?.position) {
        const dx = pos.x - player.position.x;
        const dz = pos.z - player.position.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          hitDirection = { x: dx / len, z: dz / len };
        }
      }
      events.emit('playerHit', {
        damage,
        zombie,
        knockback,
        attackerPosition: pos,
        hitDirection,
      });
    },
    onKill: (zombie) => events.emit('kill', {
      zombie,
      headshot: zombie.killedByHeadshot,
      melee: zombie.killedByMelee,
      source: zombie.killedBy,
      weaponId: zombie.killedByWeaponId,
      distance: zombie.killedAtDistance,
      bounces: zombie.killedAfterBounces,
      projectile: zombie.killedByProjectile,
      firstWound: zombie.firstWound ? { ...zombie.firstWound } : null,
      woundedBy: [...zombie.woundedBy],
    }),
    // (`again`: the helmet came off a second time, after Captain Coupon put it back on)
    onHeadPop: (zombie, { headshot, source }) => events.emit('mascotHeadPop', { zombie, headshot, source, again: zombie.mascotReclaims > 0 }),
    onReclaim: (zombie) => events.emit('mascotReclaim', { zombie }),
    onGold: (zombie) => events.emit('mascotGold', { zombie }),
    onSound: (name, volume, emitter, def) => soundStage.play(name, { emitter, def, volume: emitter ? 1 : volume }), // (from the zombie)
    navigation: map.navigation, // floors + the ramps between them (undefined = one ground floor)
  });

  // SECOND CHANCE (game/secondChance.js): bought at Customer Service, spent by onPlayerDeath. The HUD tag shows while it is
  // held; the PA confirmation runs through game/announcer.js.
  secondChance = createSecondChance({ health, zombies, player, events });
  events.on('secondChance', ({ status }) => {
    hud.setSecondChance?.(status === 'held');
  });

  rounds = createRounds({
    zombies,
    getRules,
    onRoundStart: (round) => events.emit('roundStart', { round }),
    onTypeIntro: (typeId, zombie) => events.emit('typeIntro', { typeId, zombie }),
    onVariantIntro: (variant, zombie) => events.emit('mascotVariantIntro', { variant, zombie }),
    onRoundDiscard: (reason) => events.emit('roundDiscard', { reason }),
    onWaveEnding: (data) => events.emit('waveEnding', data),
  });
  // The shopping window: hold Clock in during the break to call the next round early (announces 'clockIn').
  const clockIn = createClockIn({ input, rounds, events });
  // End-of-round straggler helper (announces 'stragglers' / 'stragglersCleared' after delay with <= threshold left).
  const stragglers = createStragglers({ rounds, zombies, events, state });
  // The Barcode Scanner's mark: a beam RINGS UP what it hits (more damage from everything, a kill bonus): game/rungUp.js, on the bus.
  const rungUp = createRungUp({ events, wallet, runFrozen });
  // The Shoplifter: a hit steals points and it runs; kill it before it gets away to get them back (game/shoplifting.js, on the bus).
  const shoplifting = createShoplifting({ events, wallet, effects, runFrozen });
  let powerUps = null;

  // --- Who reacts to what (the event bus; game/events.js lists the events) ---
  // Points, COD style: +10 for each non-lethal hit by the player; a kill pays the zombie's kill
  // value (+ headshot / box cutter bonus) from the 'kill' event, whatever made the kill.
  // Once you're dead nothing more is paid or counted (a burning zombie dying later doesn't change
  // the results screen).
  events.on('hit', (hit) => {
    if (!runFrozen() && !hit.killed) wallet.award(pointsForHit(hit));
  });
  events.on('kill', ({ zombie, headshot, melee, source }) => {
    if (source === 'clearance') return;
    if (!runFrozen()) wallet.award(pointsForHit({
      target: zombie, killed: true, headshot, melee,
      killPayMultiplier: stats.killPayMultiplier,
    }), wardrobe.wearing('accessory') === 'goldCard' ? 'goldCard' : undefined);
  });
  events.on('shot', (shot) => {
    if (!runFrozen()) runStats.recordShot(shot);
  });
  events.on('kill', ({ zombie }) => {
    if (!runFrozen()) runStats.recordKill(zombie);
  });
  // Knocking a Mascot's helmet off with a gun headshot or the box cutter pays a bonus: stuffings and hazards don't aim. (Melee
  // never reports a head hit, COD-style, so the knife counts however it lands: getting that close is the risk.) Every costume
  // has its own PA line (game/announcer.js). A helmet Captain Coupon put back on pays nothing the second time (no farming him).
  events.on('mascotHeadPop', ({ zombie, headshot, source, again }) => {
    const earned = source === 'melee' || (source === 'gun' && headshot);
    if (runFrozen() || again || zombie.noRewards || !earned) return;
    wallet.award(economy.payouts.helmetPopBonus);
  });
  // A hard landing (feel.fall): the same hurt as a zombie's swing, without a zombie.
  player.onFall = ({ drop, damage }) => {
    if (runFrozen() || health.isReviveProtected) return; // (Second Chance's grace period / victory finale: can't hurt)
    events.emit('playerFall', { drop, damage });
    health.takeDamage(damage, { type: 'fall', fall: true });
    if (!health.isReviveProtected) player.addViewKick(-feel.fall.viewJoltDegrees * DEG_TO_RAD); // (not when this fall just spent it)
  };
  // Your own rocket's burst (the Bottle Rocket Bazooka; weapons/blast.js worked out selfDamage: capped below a one-shot, 0 behind a wall or in the
  // Hi-Vis Vest). Like a fall it goes straight to health, past armour; the death receipt names it (config/deathReports.js ownBlast).
  events.on('gunBlast', ({ selfDamage, weaponId }) => {
    if (runFrozen() || !(selfDamage > 0) || health.isReviveProtected) return;
    health.takeDamage(selfDamage, { type: 'ownBlast', weaponId });
    const jolt = weapons[weaponId]?.blast?.self?.joltDegrees ?? 0;
    if (jolt && !health.isReviveProtected) player.addViewKick(-jolt * DEG_TO_RAD);
  });
  // The costume twists that reach past the zombie (Poppy Corn's blast...): game/mascotCostumes.js.
  const mascotCostumes = createMascotCostumes({ events, scene, zombies, player, colliders, effects, surfaces, state, sound, soundStage });
  events.on('playerHit', ({ damage, zombie, knockback }) => {
    if (runFrozen() || health.isReviveProtected) return;
    const isBoss = Boolean(zombie?.type?.boss);
    const source = zombie ? {
      type: 'zombie',
      id: zombie.type?.id ?? 'shopper',
      ...(zombie.type?.variant ? { variant: zombie.type.variant } : {}),
      ...(isBoss ? { boss: zombie.type.id } : {}),
    } : { type: 'zombie', id: 'shopper' };
    // Clothes scale zombie hits only (a fall goes straight to health); Bubble Wrap (Kiosk Kevin) soaks what is left first.
    const scaled = damage * stats.damageTakenMultiplier;
    const { damage: remaining, popped } = health.absorb(scaled);
    if (remaining < scaled) events.emit('armourHit', { absorbed: scaled - remaining, layers: health.armour.length, popped });
    if (popped) sound.play('bubbleWrapPop');
    health.takeDamage(remaining, source);
    if (health.isReviveProtected) return; // this hit just spent Second Chance: revived where you stand, no shove or jolt
    if (knockback) { // a Cart Pusher's charge shoves you along it (m/s, horizontal)
      player.velocity.x += knockback.x * stats.knockbackMultiplier;
      player.velocity.z += knockback.z * stats.knockbackMultiplier;
    }
    player.addViewKick(-feel.health.hitJoltDegrees * DEG_TO_RAD); // jolt the view down
  });
  events.on('roundStart', ({ round }) => {
    hud.setRound(round);
    if (runRules.bossAmbushRounds?.includes(round)) return; // keep secret ambush rounds hidden until the hijack!
    hud.showRoundBanner(round, closing.isClosingRound(round) ? closingTime.finale.banner : null);
  });
  // Closing Time's own sounds, in both run modes (Classic has no PA text): a key picked up, a checklist line ticked.
  // (Before the PA tables: the sound plays before the chime.)
  events.on('closingKey', () => sound.play('closingKey'));
  events.on('closingLine', () => sound.play('closingDuty'));
  // THE MALL PA (game/announcer.js): which event says what. Its five tables are registered at five points in this
  // function, each where its listeners always were, because the order listeners are added is the order lines queue.
  // (A pooled line is picked with the PA's own cosmetic random, announcer.js paRandom: never Math.random.)
  const announcer = createAnnouncer({ events, hud, sound, state, runFrozen });
  announcer.runAndFeatures();
  events.on('ritualCollect', ({ certificate }) => hud.showCertificate(certificate)); // (after its PA line)

  powerUps = createPowerUps({
    events, player, gun, zombies, colliders, state, stats, pricing, wallet, interactions,
    areaAt: (point) => map.areaAt?.(point) ?? null, // (Store-Wide Clearance clears the area it lies in)
    view: createPowerUpView(scene, colliders),
    getRules,
  });
  configureBossVouchers({ pricing, wallet, map, gun, state });
  const bosses = createBossDirector({ events, rounds, zombies, scene, colliders, player, health, surfaces, powerUps, state, map, interactions, effects, sound, soundStage, getRules });
  let displayedBosses = [];
  function updateBossBars(list) {
    const same = list.length === displayedBosses.length && list.every((z, i) => {
      const prev = displayedBosses[i];
      const followers = z.followers === undefined ? undefined : Math.floor(z.followers);
      const introBucket = z.introTimer > 0 ? Math.round((z.introTimer / (z.introDuration || 1)) * 40) : 0;
      const shiftActive = z.phaseShiftTimer > 0;
      return prev.zombie === z && prev.health === z.health && prev.followers === followers && prev.state === z.state
        && prev.introBucket === introBucket && prev.shiftActive === shiftActive && prev.enraged === Boolean(z.enraged)
        && prev.eldritchPhase === (z.eldritchPhase ?? 0);
    });
    if (same) return;
    displayedBosses = list.map((z) => ({
      zombie: z,
      health: z.health,
      followers: z.followers === undefined ? undefined : Math.floor(z.followers),
      state: z.state,
      introBucket: z.introTimer > 0 ? Math.round((z.introTimer / (z.introDuration || 1)) * 40) : 0,
      shiftActive: z.phaseShiftTimer > 0,
      enraged: Boolean(z.enraged),
      eldritchPhase: z.eldritchPhase ?? 0,
    }));
    if (list.length > 1 && hud.setBosses) hud.setBosses(list);
    else hud.setBoss(list[0] ?? null);
  }
  events.on('bossSpawn', ({ zombie, boutIndex, boutTotal, displayBoutTotal, secretAmbush, overtime, duoIds, spawnedIndex }) => {
    updateBossBars(bosses.actives);
    if (state.mode !== 'bossRush' || !hud.showBoutCard) return;
    const showCfg = bossRush.show;
    if (overtime && duoIds?.length > 1) {
      if (spawnedIndex !== 0) return; // show one combined duo Bout Card as the Overtime pair begins
      const duoNames = duoIds.map((id) => bossTypes[id]?.name?.split(' ').at(-1) ?? id).join(' & ');
      const ot = showCfg.boutCards.overtime;
      hud.showBoutCard({
        kicker: ot.kicker,
        title: duoNames,
        subtitle: `Round ${boutIndex} · Double Boss`,
        tagline: ot.tagline,
        accent: ot.accent,
        code: ot.code,
        theme: ot.theme,
        badge: ot.badge,
        stamp: ot.stamp,
        overtime: true,
        seconds: showCfg.boutCardSeconds,
      });
      return;
    }
    const card = showCfg.boutCards[zombie.type.id];
    const shownTotal = displayBoutTotal ?? boutTotal;
    const kicker = secretAmbush
      ? `SIGNAL OVERRIDE · BOUT ${boutIndex} OF ???`
      : overtime
        ? `OVERTIME · ROUND ${boutIndex}`
        : `BOUT ${Math.min(boutIndex, shownTotal)} OF ${shownTotal}`;
    hud.showBoutCard({
      kicker,
      title: zombie.type.name,
      subtitle: zombie.type.title,
      tagline: card?.tagline ?? '',
      accent: card?.accent,
      code: card?.code ?? String(boutIndex).padStart(2, '0'),
      theme: card?.theme ?? zombie.type.id,
      badge: card?.badge ?? '',
      stamp: card?.stamp ?? '',
      overtime: Boolean(overtime),
      glitch: Boolean(secretAmbush || zombie.type.eldritch),
      seconds: secretAmbush ? showCfg.boutCardSeconds + 0.8 : showCfg.boutCardSeconds,
    });
  });
  // A boss walking in: the shop door's chime, from where it is (config/zombies.js zombieSoundCues; the PA's sting is the announcer's).
  events.on('bossSpawn', ({ zombie }) => soundStage.play(zombieSoundCues.bossEntrance.name, { emitter: zombie, def: zombieSoundCues.bossEntrance }));
  events.on('bossDefeated', () => {
    runStats.bossesDefeated += 1;
    updateBossBars(bosses.actives);
    if (!runFrozen() && runRules.bossClearBonus > 0) wallet.award(runRules.bossClearBonus);
    if (!state.over && !state.won && runRules.victoryRound !== null
        && rounds.round === runRules.victoryRound && !bosses.pending && bosses.actives.length === 0) {
      onGauntletWon();
    }
  });
  announcer.bossDefeated(); // registered before Closing Time so the defeat banner queues before the key-drop PA
  // Register after the defeat banner so the key-drop PA queues behind it.
  const closing = createClosingTime({
    events, player, colliders, state, view: createClosingKeyView(scene), rounds, bosses, stats,
    // Overtime rounds begun so far (the first overtime round is 1), from the saved `overtimeFrom`: a loaded run needs no counter.
    getOvertimeRound: () => (overtimeFrom === null ? 0 : Math.max(0, rounds.round - overtimeFrom + 1)),
  });
  events.on('runLoaded', () => {
    if (runRules.bossAmbushRounds?.includes(rounds.round)) return;
    hud.showRoundBanner(rounds.round, closing.isClosingRound(rounds.round) ? closingTime.finale.banner : null);
  });
  events.on('roundDiscard', () => { state.machineLockdown = false; updateBossBars([]); });
  events.on('playerDeath', () => { state.machineLockdown = false; updateBossBars([]); });
  announcer.bossesAndIncentives(); // a boss's spawn and phase lines, power-ups, employee incentives
  events.on('incentiveBurst', ({ position }) => {
    const visual = incentiveConfig.types.inventoryLiquidation;
    effects.splat(position, new Vector3(0, 1, 0), visual.splatColors, visual.splatCount);
    soundStage.play('incentiveSecurity', { position, def: { profile: 'body', maxDistance: 28 } });
  });
  events.on('clearanceDetonated', ({ positions }) => {
    const visual = incentiveConfig.types.storeWideClearance;
    for (const pos of positions) {
      effects.splat(pos, new Vector3(0, 1, 0), visual.splatColors, visual.splatCount);
    }
  });

  // Everything else in the map you interact with (wall buys, the ammo cache, later the claw machine,
  // hazards...): map.features, built by kind (game/features/). Built AFTER the core wiring above, so
  // payouts and stats always run before any feature's own event listeners, and with every system a
  // feature might need (game/features/index.js lists the context).
  // EXTENDED WARRANTY rules (game/warranty.js): the desk's offers, a warranty left on file by a replaced gun, and a Platinum claim.
  const warranty = createWarranty({ gun, events, rounds });
  const wardrobe = createWardrobe({ stats, player, events });
  // The test range (debug mode): its shooting gallery (shots for the hit rate, the gun for the falloff, the round counter), its
  // armory bench (the gun, the wardrobe, the pockets, the armour) and its zombie pen (spawning, the boss director) get the game's
  // parts once they all exist.
  arena?.connect?.({ events, player, gun, interactions, input, state, sound, wardrobe, equipment, health, zombies, bosses, rounds });
  // THE RETURN: the hidden quest that issues Return to Sender, and its return labels (game/returnQuest.js). After
  // closing, so a ticked duty's own PA line is queued before the label's.
  const returnQuest = createReturnQuest({
    events, state, player, zombies, gun, wallet, effects, sound,
    desk: featuresOf(map, 'returnsDesk')[0]?.position ?? null,
  });
  const features = buildFeatures(map, {
    scene, map, events, pricing, interactions, gun, player, stats, wallet, health, zombies, rounds, state, warranty, wardrobe,
    colliders, effects, sound, soundStage, input, shootables, aimAssist, secondChance, equipment, closing, skins, lostFound, returnQuest, surfaces,
  });

  // The outfit rail's brain: which worn item's tag pulses when (game/outfitRail.js; the HUD draws it).
  const outfitRail = createOutfitRail({ events, wardrobe, stats, player, gun, state });

  // FLASH SALES & DOORBUSTERS: the mall PA discounts one group (or one specific item on Doorbuster with a shopper rush).
  const flashSales = createFlashSales({
    events,
    pricing,
    eligible: saleEligibility({ map, gun, warranty, wardrobe, kiosk: features.instanceOf('kiosk'), features }),
    doorbusters: () => doorbusterCandidates({
      map, gun, wardrobe, kiosk: features.instanceOf('kiosk'), equipment, health,
    }),
    // Only an item you can get to in time: its route cost to you (the zombies' nav field, which leads to the player)
    // within reachShareOfWindow of the Doorbuster's window at your sprint speed.
    reachable: (target) => reachableInTime(target, (p) => zombies.nav.distanceToTarget(p.x, p.z, p.y),
      stats.sprintSpeed * economy.flashSales.doorbuster.durationSeconds * economy.flashSales.doorbuster.reachShareOfWindow),
    getRound: () => rounds.round,
    canSpawnRush: () => zombies.aliveCount < maxAliveForRound(Math.max(1, rounds.round)),
    nearSpawnPoints: (target) => nearOpenSpawnPoints(map, target.position, economy.flashSales.doorbuster.rush.nearestMarkers),
    onRushSpawn: (points) => zombies.spawn('shopper', null, { spawnPoints: points }),
  });
  events.on('roundDiscard', () => flashSales.clearRush());
  // Developer shortcuts (config/debug.js lists the keys; main.js turns key presses into debug.run(id)).
  const debugCommands = createDebugCommands({
    map, zombies, rounds, wallet, gun, health, player, arena, flashSales, bosses, wardrobe, features, equipment, challenges, closing, state,
    setMode: (...args) => setMode(...args),
    onUse: (id) => {
      // Merely showing the panel or choosing the next spawn type changes no run outcome.
      if (id !== 'panel' && id !== 'cycleZombie' && id !== 'cycleBoss' && id !== 'benchmark') state.assisted = true;
    },
  });

  events.on('runReset', debugCommands.clearSkinOverrides);

  announcer.sales(); // Clock in and Flash Sales

  // PLAY AGAIN: every system that holds per-run state, put back in this order. A new system with
  // run state = one line here. (tests/fullRun.test.js plays a messy run, resets, and checks the game
  // equals a freshly built one, so anything forgotten here shows up as a failing test.)
  const resetSteps = [
    ['bosses', () => bosses.reset()],
    ['powerUps', () => powerUps.reset()],
    ['closing', () => closing.reset()],
    ['returnQuest', () => returnQuest.reset()],
    ['zombies', () => zombies.clear()],
    ['mascotCostumes', () => mascotCostumes.reset()],
    ['wardrobe', () => wardrobe.reset()],
    ['stats', () => resetPlayerStats(stats)], // wardrobe and other stat changes don't carry over
    ['surfaces', () => surfaces.reset()], // no slow floor left over
    ['health', () => health.reset()], // (after stats: back to the base max health)
    ['secondChance', () => secondChance.reset()], // not held, and buyable again (its 'secondChance' event hides the HUD tag)
    ['runStats', () => runStats.reset()],
    ['challenges', () => challenges.reset()],
    ['skins', () => skins.reset()],
    ['guide', () => guide.reset()], // (only what the round being replayed was counted: the record itself is permanent)
    ['balls', () => balls.clear()], // (before the gun: a ball in the air reports to it)
    ['equipment', () => equipment.reset()], // empty pockets, nothing thrown left in the air or on the floor
    ['bagDrops', () => bagDrops.reset()], // no bag left on the floor
    ['rockets', () => rockets.clear()], // (before the gun, like the balls: a rocket in the air is gone, silently, no burst)
    ['gun', () => gun.reset()], // just the staple gun again, no upgrades
    ['interactions', () => interactions.reset()],
    ['viewmodel', () => viewmodel.reset()],
    ['effects', () => effects.clear()], // no leftover splatter or tracers from the last run
    ['contactShadows', () => contactShadows.clear()],
    ['ambience', () => ambience.reset()],
    ['soundStage', () => soundStage.reset()], // (the crowd bed goes quiet)
    ['melee', () => melee.reset()],
    ['aimAssist', () => aimAssist.reset()],
    ['wallet', () => wallet.reset()],
    ['flashSales', () => flashSales.reset()], // (before pricing: it puts back the discounts it set)
    ['pricing', () => pricing.reset()], // no discounts carried into a new run
    ['rounds', () => rounds.reset()],
    ['clockIn', () => clockIn.reset()],
    ['stragglers', () => stragglers.reset()],
    ['player', () => player.teleport(playerSpawn())],
    ['map', () => map.reset()], // doors closed, zones locked
    ['arena', () => map.setArena?.(activeStageId())], // (after the map) an arena or Boss Rush stage's zones, fixtures and spawns, every exit sealed; or none
    ['runRules', () => {
      if (runRules.allDoorsOpen && !map.areaUnlocks?.sealed) map.areaUnlocks?.openAll({ instant: true });
    }],
    ['doorOpenings', () => doorOpenings.reset()], // no barrier mid-show, no area welcomed yet
    ['features', () => features.reset()],
    ['outfitRail', () => outfitRail.reset()],
    ['warranty', () => warranty.reset()], // no warranty on file in a new run
    ['runOutcome', () => {
      state.over = false;
      state.won = false;
      state.winPending = false;
      state.winCelebrating = false;
      winSummary = null;
      overtimeFrom = null;
      state.assisted = false;
      death.timer = 0;
      death.resultsShown = false;
      death.summary = null;
    }],
    ['hud', () => {
      hud.setVoucher?.(null);
      updateBossBars([]);
      hud.setRound(0);
      hud.setRoundFlashing(false);
      hud.setOccupancy?.(0, true);
      hud.setDead(false);
      hud.hideResults();
    }],
    ['saveGame', () => saveGame.reset()], // (no round-start snapshot yet; the slot itself is untouched)
  ];

  // Fresh run: everything back to the start without reloading the page.
  function resetRun() {
    state.machineLockdown = false;
    for (const [, reset] of resetSteps) reset();
    events.emit('runReset');
  }

  const isArenaStage = (id) => id !== bossRush.stage.id && Boolean(map.arenas?.[id]);

  // MODE SELECTION: switch between 'standard' (whole mall), 'arena' (Arena Survival), and 'bossRush' (Grand Atrium gauntlet).
  // A change resets the run. Returns true if the mode, arena, or rules changed.
  function setMode(mode = 'standard', { arena: arenaId = null, rules = null } = {}) {
    if (mode !== 'standard' && mode !== 'arena' && mode !== 'bossRush') throw new Error(`Unknown mode "${mode}"`);
    if (mode === 'arena' && !isArenaStage(arenaId)) throw new Error(`Unknown arena "${arenaId}"`);
    const nextArena = mode === 'arena' ? arenaId : null;
    const nextRules = resolveRunRules(rules ?? (mode === 'bossRush' ? bossRush.rules : null));
    if (state.mode === mode && state.arena === nextArena && runRulesEqual(runRules, nextRules)) return false;
    state.mode = mode;
    state.arena = nextArena;
    runRules = nextRules;
    resetRun();
    return true;
  }

  // ARENA SURVIVAL: lock the next run in one arena (an id from map.arenas, excluding Boss Rush's own stage), or null for the whole mall.
  // Leaving Boss Rush resets rules back to vanilla instead of leaking Boss Rush's rules preset into Arena Survival or Standard.
  function setArena(id = null) {
    if (id !== null && !isArenaStage(id)) throw new Error(`Unknown arena "${id}"`);
    const carryRules = state.mode === 'bossRush' ? null : runRules;
    return setMode(id ? 'arena' : 'standard', { arena: id, rules: carryRules });
  }

  // RUN RULES (game/runRules.js): apply per-run rule overrides (null = vanilla). A change resets the run. Returns true if it changed.
  function setRunRules(overrides = null) {
    const next = resolveRunRules(overrides);
    if (runRulesEqual(runRules, next)) return false;
    runRules = next;
    resetRun();
    return true;
  }

  // SAVE & QUIT (game/saveGame.js): what a save keeps, as [name, serialize, restore], in RESTORE order (a load runs
  // resetRun first). Every reset step above is either here or in transientSteps; tests/saveGame.test.js fails otherwise,
  // so a new system with run state decides whether a save keeps it.
  const saveSteps = [
    // The top-level mode ('standard' | 'arena' | 'bossRush'). Restored first so Boss Rush activates its Grand Atrium stage.
    ['mode', () => state.mode, (mode) => {
      if (mode !== 'standard' && mode !== 'arena' && mode !== 'bossRush') throw new Error(`Saved mode "${mode}" is unknown`);
      if (mode === 'bossRush') {
        state.mode = 'bossRush';
        state.arena = null;
        runRules = resolveRunRules(bossRush.rules);
        resetRun();
      } else {
        state.mode = mode;
      }
    }],
    // The arena the run is locked in (null: the whole mall or Boss Rush). A different arena resets the run into it before anything else
    // is restored. (A load starts from a whole-mall reset, so a save written before arenas existed is a whole-mall run.)
    ['arena', () => state.arena, (id) => {
      if (id !== null && !isArenaStage(id)) throw new Error(`Saved arena "${id}" is not on this map`);
      if (id !== null) {
        if (state.mode === 'bossRush') throw new Error('Saved Boss Rush run cannot also set an arena');
        setArena(id);
      } else if (state.mode === 'arena') {
        throw new Error('Saved arena run is missing its arena id');
      }
    }],
    // Per-run rule overrides (vanilla defaults when absent from an older save). Restored before wallet, rounds, bosses and map.
    ['runRules', () => ({ ...runRules }), (data) => {
      runRules = resolveRunRules(data);
    }],
    // The stats as they are (clothes, box cutter tiers and health included), stripped of any active
    // temporary incentive modifiers or transient surface slows so a round-start snapshot never leaks them into a loaded run.
    ['stats', () => ({ ...powerUps.stripEffectModifiers({ ...stats }), surfaceSpeed: 1 }), (data) => {
      Object.assign(stats, data);
      stats.instantKill = false;
      stats.surfaceSpeed = 1;
    }],
    ['wardrobe', () => wardrobe.serialize(), (data) => wardrobe.restore(data)],
    ['secondChance', () => secondChance.serialize(), (data) => secondChance.restore(data)],
    ['armour', () => health.armour, (layers) => health.restoreArmour(layers)], // Bubble Wrap (health itself is transient: stats.health is saved)
    ['runStats', () => runStats.serialize(), (data) => runStats.restore(data)],
    ['challenges', () => challenges.serialize(), (data) => challenges.restore(data)],
    ['skins', () => skins.serialize(), (data) => skins.restore(data)],
    ['equipment', () => equipment.serialize(), (data) => equipment.restore(data)],
    ['gun', () => ({ ...gun.serialize(), attachments: ownedAttachments(gun) }), (data) => {
      gun.restore(data, weapons);
      for (const id of data.attachments) unlockAttachment(gun, id);
    }],
    ['wallet', () => wallet.serialize(), (data) => wallet.restore(data)],
    ['pricing', () => pricing.serialize(), (data) => pricing.restore(data)],
    ['flashSales', () => flashSales.serialize(), (data) => flashSales.restore(data)],
    ['rounds', () => rounds.serialize(), (data) => {
      rounds.restore(data);
      hud.setRound(data.round);
      // The banner is shown on runLoaded, after the closing step has restored its round.
    }],
    ['bosses', () => bosses.serialize(), (data) => bosses.restore(data)],
    ['powerUps', () => powerUps.serialize(), (data) => powerUps.restore(data)],
    ['player', () => ({ position: player.position.toArray(), yaw: player.yaw }), (data) => {
      player.teleport({ position: new Vector3().fromArray(data.position), yaw: data.yaw });
    }],
    // Owned areas (an area unlock reopens the free connections) and any door opened outside the area system.
    ['map', () => ({
      zones: Object.keys(map.zones).filter((id) => map.zones[id].open),
      doors: map.doors.filter((d) => d.isOpen).map((d) => d.id),
    }), (data) => {
      // (instant: a loaded shift finds its doorways already open: no roll, no dust, no sound, no PA)
      for (const id of data.zones) {
        if (!Object.hasOwn(map.zones, id) || map.zones[id].open) continue;
        if (map.areaUnlocks) map.areaUnlocks.unlock(id, { instant: true });
        else map.zones[id].open = true;
      }
      for (const door of map.doors) if (data.doors.includes(door.id) && !door.isOpen) door.open({ instant: true });
    }],
    ['features', () => features.serialize(), (data) => features.restore(data)], // (after the gun and map: an order needs its gun away)
    ['outfitRail', () => outfitRail.serialize(), (data) => outfitRail.restore(data)],
    ['warranty', () => warranty.serialize(), (data) => warranty.restore(data)], // (after the gun)
    ['closing', () => closing.serialize(), (data) => closing.restore(data)], // the checklist and any key still on the floor
    ['returnQuest', () => returnQuest.serialize(), (data) => returnQuest.restore(data)], // signs down, the ticket, labels held and fitted
    // The run's mode (Classic / Directed) and its outcome so far: a debug run stays one, and a run saved in overtime is still
    // a won run (its win and overtime start are kept, so the receipt after Continue is right).
    ['runOutcome', () => ({ assisted: state.assisted, closingMode: state.closingMode, won: state.won, winSummary, overtimeFrom }), (data) => {
      state.assisted = data.assisted;
      state.closingMode = data.closingMode ?? state.closingMode;
      state.won = data.won ?? false;
      winSummary = data.winSummary ?? null;
      overtimeFrom = data.overtimeFrom ?? null;
    }],
  ];
  // Reset steps a save does not keep: nothing in them outlasts a round's start that matters (zombies, effects, timers).
  const transientSteps = [
    'zombies', 'mascotCostumes', 'surfaces', 'health', 'balls', 'rockets', 'bagDrops', 'interactions', 'viewmodel', 'effects', 'contactShadows',
    'ambience', 'soundStage', 'melee', 'aimAssist', 'clockIn', 'stragglers', 'hud', 'saveGame',
    'doorOpenings', // (a load counts every owned area as already welcomed: game/doorOpenings.js, on 'runLoaded')
    'guide', // (its replay count travels in the guide's own record, not the run save)
  ];
  // (A load resets to the whole mall and vanilla rules first; the 'mode', 'arena' and 'runRules' steps then restore the saved ones.)
  const saveGame = createSaveGame({ steps: saveSteps, events, stats, state, rounds, storage: saveStorage,
    resetRun: () => { state.mode = 'standard'; state.arena = null; runRules = DEFAULT_RUN_RULES; resetRun(); } });
  events.on('roundStart', () => saveGame.markRoundStart()); // (the snapshot waits for the end of the tick: see update)
  // Stay for overtime in a break restarts the break without a 'roundStart': snapshot again, so a save there keeps the win.
  events.on('overtimeStart', () => saveGame.markRoundStart());
  announcer.welcomeBack(); // the PA welcomes you back after a load

  let vaultPromptVisible = false;
  let shownVoucher; // the boss voucher the HUD was last told about (undefined: not told yet)

  // One fixed tick. (main.js polls the controller and runs its menus just before this.)
  function update(dt) {
    checkColliderGrid(colliders); // (a box moved in place without a mark: the collision grid is built again, world/colliderGrid.js)
    ambience.update(dt, state.running && !state.over);
    soundStage.update(dt, state.running && !state.over);
    // Dead: the world keeps going (zombies wander to the body), the player doesn't.
    // Checked before the pause check, because the mouse is released on death.
    if (death.summary) {
      death.timer += dt;
      balls.clear(); // (a ball in the air when you died is gone: nothing more is paid or counted)
      rockets.clear(); // (so is a rocket: it never bursts)
      equipment.clearThrown(); // (so is a Soda Bomb on its fuse)
      zombies.update(dt);
      health.update(dt);
      if (!death.resultsShown && death.timer >= feel.death.resultsDelay) showResults();
      input.endTick();
      return;
    }

    if (!state.running) {
      player.freeze();
      input.endTick();
      return;
    }

    if (!runFrozen()) runStats.timeAlive += dt;
    if (!rounds.started) rounds.start(); // round 1 begins the first time the game actually runs

    if (debugTick) debugTick();

    pricing.update();
    if (pricing.voucher !== shownVoucher) { // (told when it changes, not every tick: the HUD writes the tag each time)
      shownVoucher = pricing.voucher;
      hud.setVoucher?.(shownVoucher);
    }
    // An in-game menu (state.menu, set by a feature): the player stands still and can't shoot or buy, but zombies, rounds and
    // everything else carry on. The feature reads the menu's input in features.update. (The gun is skipped, not just blocked,
    // so it doesn't eat the mouse wheel the menu scrolls with.)
    const inMenu = !!state.menu;
    if (inMenu && player.grounded) { // (in the air the fall still finishes: a menu opened mid-jump must not leave you hanging there)
      player.velocity.x = player.velocity.z = 0;
      player.freeze();
    } else {
      player.update(dt);
    }
    powerUps.update(dt); // collect escape rewards before this tick's zombie attacks; paused/dead timers freeze
    closing.update(dt);
    returnQuest.update(dt);
    // "[Space] Vault" prompt: would a jump press now end in a vault? (checked per tick, shown in render)
    vaultPromptVisible = !inMenu && player.grounded && !player.vault.active && player.vault.preview();
    const alreadyWon = state.won;
    if (!inMenu) interactions.update(dt); // before the gun: on controller X, a hold near a buyable buys instead of reloading
    // Stop this tick at the van (Closing Time), unless Boss Rush is playing its live victory finale where the player stays mobile.
    if (!alreadyWon && state.won && !state.winCelebrating) {
      player.freeze();
      input.endTick();
      return;
    }
    if (!inMenu) melee.update(dt, !gun.isSwitching && !equipment.isBusy);
    // Equipment (G / middle mouse): after melee, so a swing that started this tick refuses the throw. In a menu only its timer runs.
    equipment.update(dt, { inMenu });
    // Hands busy with a slash, a throw or a vault: no shooting. A vault only pauses a reload (it carries on after).
    if (!inMenu) gun.update(dt, melee.isBusy || equipment.isBusy || player.vault.active, player.vault.active);
    else gun.aim.update(dt, false); // ease ADS down while an in-game menu is open without consuming scroll/fire
    warranty.update(dt); // (a replaced gun's warranty goes on file; a dry Platinum gun makes its claim)
    zombies.update(dt);
    balls.update(dt); // after the zombies moved: a ball hits them where they are now
    rockets.update(dt); // (and a rocket bursts against them where they are now)
    throwables.update(dt); // (same for a thrown Soda Bomb)
    equipment.updateThrown(dt); // fuses run out and burst where the bottle is now
    mascotCostumes.update(dt);
    // Rounds pause while you're off in the debug test range (zombies can't reach you there), or once a gauntlet victory is pending.
    const inMall = !arena?.contains(player.position);
    if (!state.over && !state.winPending) {
      bosses.update(dt, inMall);
      if (inMall) clockIn.update(dt, !inMenu); // before the rounds: a finished hold shortens this tick's break
      if (inMall) {
        const bossCanFinish = runRules.bossEndsWave
          ? (!bosses.pending && bosses.actives.length === 0)
          : !bosses.pending;
        rounds.update(dt, bossCanFinish, { allowAmbient: !bosses.inEntranceLead });
      }
      if (inMall) stragglers.update(dt);
      updateBossBars(bosses.actives);
    }
    health.update(dt);
    map.update(dt);
    doorOpenings.update(dt); // (after the map: a barrier that rolled fully up this tick clunks home now)
    shutterSounds.update(dt);
    features.update(dt);
    bagDrops.update(dt); // (a bag on the floor: walked over, it goes in your pocket)
    outfitRail.update(dt);
    challenges.update(dt);
    flashSales.update(dt);
    if (arena) arena.update(dt);
    player.updateView(dt); // recoil/jolt springs last, so this tick's kicks show on the next frame
    saveGame.update(); // a round began this tick: snapshot it now, after every 'roundStart' listener rolled its draws
    input.endTick();
  }

  return {
    state,
    events,
    pricing,
    death,
    get winSummary() { return winSummary; },
    receiptFor,
    get overtimeFrom() { return overtimeFrom; }, // the first overtime round, or null (tests compare it after Play again)
    clockOut,
    stayForOvertime,
    leaveRun,
    map,
    features,
    wardrobe,
    secondChance,
    outfitRail,
    flashSales,
    warranty, // (read by the Flash Sale markers: game/flashSales.js collectSaleSpots needs it for Extended Warranty sales)
    powerUps,
    closing,
    bosses,
    debug: debugCommands,
    challenges,
    skins,
    guide,
    lostFound,
    returnQuest,
    colliders,
    arena,
    shootables,
    stats,
    player,
    wallet,
    runStats,
    effects,
    ambience,
    soundStage,
    contactShadows,
    aimAssist,
    gun,
    balls,
    rockets,
    throwables,
    equipment,
    bagDrops, // (shopping bags with Kevin's stock: game/bagDrops.js)
    interactions,
    doorOpenings, // (a bought door's moment: game/doorOpenings.js)
    melee,
    health,
    zombies,
    mascotCostumes,
    surfaces,
    rounds,
    clockIn,
    stragglers,
    rungUp,
    shoplifting,
    get vaultPromptVisible() {
      return vaultPromptVisible;
    },
    update,
    resetRun,
    setMode, // MODE SELECTION: setMode('standard' | 'arena' | 'bossRush', { arena?, rules? })
    setArena, // ARENA SURVIVAL: setArena(id | null) locks the next run in one arena (state.arena); a change resets the run
    get stage() { return activeStageId(); },
    get rules() { return runRules; },
    setRunRules, // RUN RULES: setRunRules(overrides | null) sets per-run simulation overrides (game/runRules.js)
    resetSteps: resetSteps.map(([name]) => name), // (read-only list, for tests / debugging)
    saveGame, // Save & Quit's one slot (game/saveGame.js)
    saveSteps: saveSteps.map(([name]) => name), // (read-only lists, for tests: every reset step is saved or transient)
    transientSteps: [...transientSteps],
  };
}
