// Smoke test for TypeScript compatibility: verifies Node executes .test.ts directly with erasable types,
// imports existing .js modules cleanly, and tsconfig.json keeps JS+TS coexistence enabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { bossRush } from '../src/config/bossRush.ts';
import { bossTypes } from '../src/config/bosses.ts';
import { closingTime as closingTimeConfig } from '../src/config/closingTime.ts';
import { aimAssist, bindings, gamepad } from '../src/config/controls.ts';
import { economy, zombieHealthFor } from '../src/config/economy.ts';
import { feel } from '../src/config/feel.ts';
import { haptics as hapticsConfig } from '../src/config/haptics.ts';
import { powerUps as powerUpsConfig } from '../src/config/powerUps.ts';
import { save as saveConfig } from '../src/config/save.ts';
import { upgrades as upgradesConfig } from '../src/config/upgrades.ts';
import { weapons } from '../src/config/weapons.ts';
import type { WeaponId } from '../src/config/weapons.ts';
import { mascotTypes, zombieTypes } from '../src/config/zombies.ts';
import { createSurfaceSlows } from '../src/game/surfaceSlows.ts';
import { createRunStats } from '../src/game/runStats.ts';
import { createWallet } from '../src/game/wallet.ts';
import { createPricing } from '../src/game/pricing.ts';
import { createPlayerStats } from '../src/player/stats.ts';
import { createPlayerHealth } from '../src/player/health.ts';
import { createEvents } from '../src/game/events.ts';
import type { EventBus } from '../src/game/events.ts';
import type { HapticsEvents } from '../src/core/haptics.ts';
import { resolveRunRules } from '../src/game/runRules.ts';
import { hitDamage, resolveGun } from '../src/weapons/gunStats.ts';
import type { WeaponDefinition } from '../src/weapons/gunStats.ts';
import { selectScoreTrack } from '../src/audio/scoreSelect.ts';
import { createSpring } from '../src/core/spring.ts';
import { createIdleGovernor } from '../src/core/idleGovernor.ts';
import { createMenuNav } from '../src/core/menuNav.ts';
import { createFuel, tickFuel } from '../src/weapons/fuel.ts';
import { blastFalloff } from '../src/weapons/blast.ts';
import { createBlastPay } from '../src/weapons/coneBlast.ts';
import { tierOf, withTier } from '../src/weapons/upgrades.ts';
import { Weapon } from '../src/weapons/weapon.ts';
import { chooseBossSchedule, isEncoreRound } from '../src/game/bossDirector.ts';
import { raycastColliders } from '../src/world/colliderGrid.ts';
import type { ColliderRaycastAnyHit, ColliderRaycastHit } from '../src/world/colliderGrid.ts';
import { colliderSignature, markCollidersChanged, moveAndCollide } from '../src/world/collision.ts';
import type { ColliderList } from '../src/world/collision.ts';
import { isZombieTarget } from '../src/zombies/targets.ts';
import { mascotDebutIn, pickMascotVariant } from '../src/zombies/mascotVariants.ts';
import { createNavigation } from '../src/zombies/navigation.ts';
import { cartLean } from '../src/zombies/cartPose.ts';
import { createEncounterCoordinator } from '../src/zombies/bosses/encounterCoord.ts';
import type { BossSpawnZone } from '../src/zombies/bosses/encounterCoord.ts';
import { createCareerStats } from '../src/game/careerStats.ts';
import { gunBusyReason } from '../src/game/interactions.ts';
import { createSaveGame } from '../src/game/saveGame.ts';
import { createSoundStage } from '../src/game/soundStage.ts';
import { chooseFilmingSpot } from '../src/zombies/bosses/filmingSpots.ts';
import type { InfluencerBehavior } from '../src/zombies/bosses/influencer.ts';
import type { GuardBehavior } from '../src/zombies/bosses/guard.ts';
import type { ManagerBehavior } from '../src/zombies/bosses/manager.ts';
import { createGame } from '../src/game/createGame.ts';
import type { CreateGameOptions, GameHud, GameInstance, GameSound, GameState, GameViewmodel } from '../src/game/createGame.ts';

interface TsConfigShape {
  compilerOptions: {
    allowJs: boolean;
    noEmit: boolean;
    strict: boolean;
    erasableSyntaxOnly: boolean;
    allowImportingTsExtensions: boolean;
  };
}

test('TypeScript test files run natively in Node and import src/ JS modules', () => {
  const order: readonly string[] = bossRush.rules.bossOrder;
  assert.ok(order.length >= 5, 'bossOrder should list the Boss Rush roster');
});

test('tsconfig.json preserves gradual JS+TS coexistence and native Node type stripping', () => {
  const cfg = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as TsConfigShape;
  assert.equal(cfg.compilerOptions.allowJs, true);
  assert.equal(cfg.compilerOptions.noEmit, true);
  assert.equal(cfg.compilerOptions.strict, true);
  assert.equal(cfg.compilerOptions.erasableSyntaxOnly, true);
  assert.equal(cfg.compilerOptions.allowImportingTsExtensions, true);
});

test('Phase 1 TypeScript modules interoperate with strict types at compile and runtime', () => {
  const bus: EventBus = createEvents();
  const asHapticsEvents: HapticsEvents = bus;
  let deaths = 0;
  bus.on('playerDeath', () => { deaths++; });
  bus.emit('playerDeath');
  bus.emit('playerDeath', {});
  assert.equal(deaths, 2);
  assert.equal(typeof asHapticsEvents.on, 'function');

  const customBus = createEvents<{ ping: number }>();
  let pingVal = 0;
  customBus.on('ping', (v) => { pingVal = v; });
  customBus.emit('ping', 42);
  assert.equal(pingVal, 42);

  const rules = resolveRunRules({ startingPoints: 2500, bossSchedule: 'gauntlet' });
  assert.equal(rules.startingPoints, 2500);
  assert.equal(rules.bossSchedule, 'gauntlet');

  const baseGun: WeaponDefinition = {
    id: 'testGun',
    damage: 100,
    headshotMultiplier: 2,
    magazineSize: 10,
    fireInterval: 0.2,
  };
  const modded = resolveGun(baseGun, [
    { id: 'plus', modifiers: [{ stat: 'damage', op: 'add', value: 25 }, { stat: 'magazineSize', op: 'mul', value: 1.5 }] },
  ]);
  assert.equal(modded.damage, 125);
  assert.equal(modded.magazineSize, 15);
  assert.equal(hitDamage(modded, { part: 'visor', distance: 5 }, 0, { damageMultiplier: 1 }), 125);

  const track = selectScoreTrack({ mode: 'bossRush', running: true, activeBossId: 'janitor', round: 1 });
  assert.deepEqual(track, { trackId: 'bossJanitor', synthFallback: true });

  const spring = createSpring({ frequency: 10, damping: 1 });
  spring.kick(1);
  spring.update(0.016);
  assert.ok(spring.value > 0);

  const gov = createIdleGovernor({ config: { enabled: true, delay: 'normal', delays: { normal: { dim: 10, sleep: 30 } } } });
  assert.equal(gov.update(15), 'dim');

  const nav = createMenuNav();
  assert.equal(nav.read({}, 1 / 60).x, 0);

  // Phase 2 config schemas
  const starterId: WeaponId = 'stapleGun';
  assert.equal(weapons[starterId].id, 'stapleGun');
  assert.ok(zombieHealthFor('janitor', 1) > zombieHealthFor('shopper', 1));
  assert.equal(bossTypes.anchorTenant.id, 'anchorTenant');
  assert.equal(mascotTypes.scoops.variant, 'scoops');
  assert.equal(zombieTypes.shopper.id, 'shopper');
  assert.ok(economy.startingPoints > 0);

  // Phase 3 core simulation
  const stats = createPlayerStats();
  const slows = createSurfaceSlows(stats);
  slows.set('boss', 0.7);
  slows.set('melt', 0.5);
  assert.equal(stats.surfaceSpeed, 0.5);
  const wallet = createWallet();
  assert.equal(wallet.points, economy.startingPoints);
  const pricing = createPricing();
  assert.ok(pricing.priceOf('door', 'hallway') > 0);
  const runStats = createRunStats();
  assert.equal(runStats.accuracy, 0);
  let died = false;
  const health = createPlayerHealth({ stats, onDeath: () => { died = true; } });
  health.takeDamage(stats.maxHealth);
  assert.equal(died, true);

  // Phase 4 combat engine: weapons & boss director
  const fuel = createFuel();
  assert.equal(tickFuel(fuel, { regenDelay: 0.5, regenPerSecond: 10, restartAt: 5 }, 0.1, { fired: true, level: 0, capacity: 40 }), 0);
  assert.equal(fuel.locked, true);
  assert.equal(blastFalloff(0, { radius: 4, edgeFraction: 0.25 }), 1);
  assert.equal(blastFalloff(5, { radius: 4, edgeFraction: 0.25 }), 0);
  const pay = createBlastPay(3);
  const dummyTarget = {};
  pay.pulse();
  assert.equal(pay.take(dummyTarget), true);
  pay.pulse();
  assert.equal(pay.take(dummyTarget), false);
  const deluxeMods = withTier(weapons.stapleGun, [], 'deluxe');
  assert.equal(tierOf(deluxeMods), 'deluxe');
  const weapon = new Weapon(weapons.stapleGun, stats);
  assert.equal(weapon.magazine, weapons.stapleGun.magazineSize);
  const bossSchedule = chooseBossSchedule(() => 0);
  assert.ok(bossSchedule.size >= 4);
  assert.equal(typeof isEncoreRound(12), 'boolean');
});

test('Phase 5 TypeScript modules interoperate with strict types at compile and runtime', () => {
  // 5A: core configs (and runtime-mutable settings fields stay mutable)
  assert.ok(hapticsConfig.shots.stapleGun.duration > 0);
  assert.ok(saveConfig.version >= 11);
  assert.ok(upgradesConfig.tiers.length >= 4);
  assert.equal(powerUpsConfig.types.stockroomDelivery.tier, 'common');
  assert.equal(closingTimeConfig.finale.bossId, 'lastCustomer');
  assert.ok(bindings.interact.includes('KeyF'));
  assert.ok(gamepad.yawDegreesPerSecond > 0);
  assert.ok(aimAssist.maxRange > 0);
  const prevAdsToggle = feel.ads.toggle;
  feel.ads.toggle = !prevAdsToggle;
  feel.ads.toggle = prevAdsToggle;

  // 5B: world collision & colliderGrid raycast overloads
  const colliders: ColliderList = [
    new THREE.Box3(new THREE.Vector3(-10, -1, -10), new THREE.Vector3(10, 0, 10)),
    new THREE.Box3(new THREE.Vector3(3, 0, -2), new THREE.Vector3(4, 3, 2)),
  ];
  const sigBefore = colliderSignature(colliders);
  markCollidersChanged(colliders);
  assert.notEqual(colliderSignature(colliders), sigBefore);

  const pos = new THREE.Vector3(0, 0.01, 0);
  const vel = new THREE.Vector3(0, -2, 0);
  assert.equal(moveAndCollide(pos, vel, 1 / 60, 0.35, 1.8, colliders, 0.05).grounded, true);

  const ray = new THREE.Ray(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  const hitPoint = new THREE.Vector3();
  const fullHit: ColliderRaycastHit | null = raycastColliders(colliders, ray, 10, hitPoint);
  assert.ok(fullHit && fullHit.point === hitPoint);
  const anyHit: ColliderRaycastAnyHit | null = raycastColliders(colliders, ray, 10, null, { anyHit: true });
  assert.ok(anyHit && anyHit.distance > 2.5);

  // 5C: zombie AI, navigation, and boss encounter coordinator
  assert.equal(isZombieTarget({ type: zombieTypes.shopper }), true);
  assert.equal(isZombieTarget({ type: zombieTypes.shopper, isSunny: true }), false);
  assert.equal(typeof pickMascotVariant(12, null, () => 0), 'string');
  assert.equal(mascotDebutIn(1), null);
  assert.ok(cartLean({ state: 'chasing', stateTime: 0 }, zombieTypes.cartPusher) > 0);

  const nav = createNavigation(colliders, { radius: 0.4, height: 1.8 });
  nav.computeNow({ x: 0, y: 0, z: 0 });
  assert.equal(nav.pathTo({ x: 0, y: 0, z: 0 }, { x: 999, y: 0, z: 999 }), null);

  const coord = createEncounterCoordinator();
  const circleZone: BossSpawnZone = { kind: 'circle', x: 5, z: 5, radius: 2, floorY: 0 };
  coord.setSpawnZones('bossA', [circleZone], 1);
  assert.equal(coord.isSpawnBlocked(5.5, 0, 5.5, 0.4), true);
  assert.equal(coord.requestCritical('bossA', { kind: 'charge', duration: 0.5 }), true);
  coord.update(0.6);
  assert.equal(coord.renewCritical('bossA', 1.0), false);

  // 5D: core run infrastructure
  const career = createCareerStats({ storage: null });
  assert.equal(career.snapshot().totals.runs, 0);
  assert.equal(gunBusyReason({ isSwitching: true }), 'Busy · Finish switching weapons first');

  const bus = createEvents();
  const saves = createSaveGame({
    steps: [['round', () => 1, () => {}]],
    events: bus,
    stats: { health: 100, maxHealth: 100 },
    state: { over: false },
    rounds: { round: 1 },
    resetRun: () => {},
    storage: null,
  });
  saves.markRoundStart();
  saves.update();
  assert.equal(saves.canSave().ok, true);

  const stage = createSoundStage({
    map: {},
    player: { position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 },
    sound: { play: () => null },
  });
  assert.equal(stage.levelAt({ x: 2, y: 1, z: 0 }), 'clear');

  // 6A-1: boss behaviors & filming spots
  const filmingSpot = chooseFilmingSpot({
    nav,
    player: { position: new THREE.Vector3(0, 0, 0), eyeHeight: 1.6 },
    zombie: { position: new THREE.Vector3(2, 0, 0) },
    colliders,
    config: bossTypes.influencer.filming,
  });
  assert.ok(filmingSpot && filmingSpot.path.length > 0);
  const checkBehaviorTypes = (b: InfluencerBehavior | GuardBehavior | ManagerBehavior | null) => b !== null;
  assert.equal(checkBehaviorTypes(null), false);

  // 6B: createGame orchestrator exports strict seams and instance types
  assert.equal(typeof createGame, 'function');
  const checkCreateGameSignature: (opts: CreateGameOptions) => GameInstance = createGame;
  const checkSeamTypes = (hud: GameHud, sound: GameSound, viewmodel: GameViewmodel, state: GameState) => ({
    hud, sound, viewmodel, state,
  });
  assert.equal(typeof checkCreateGameSignature, 'function');
  assert.equal(typeof checkSeamTypes, 'function');
});
