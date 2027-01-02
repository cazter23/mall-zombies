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
import type { JanitorBehavior } from '../src/zombies/bosses/janitor.ts';
import type { LastCustomerBehavior } from '../src/zombies/bosses/lastCustomer.ts';
import type { AnchorTenantBehavior } from '../src/zombies/bosses/anchorTenant.ts';
import { createGame } from '../src/game/createGame.ts';
import type { CreateGameOptions, GameHud, GameInstance, GameSound, GameState, GameViewmodel } from '../src/game/createGame.ts';
import type { HudController } from '../src/ui/hud.ts';
import { ARENA_IDS, arenaById, arenas } from '../src/config/arenas.ts';
import { CAREER_STATS_VERSION } from '../src/config/careerStats.ts';
import { challengeBoard } from '../src/config/challengeBoard.ts';
import { clawMachine } from '../src/config/clawMachine.ts';
import { getDeathReport } from '../src/config/deathReports.ts';
import { debug, keyLabel } from '../src/config/debug.ts';
import { describeEffects, fillSize, hasStatNumber, sizeWord } from '../src/config/effectWords.ts';
import { guideEntries, guideEntry, guideEntryId, guideStage } from '../src/config/guide.ts';
import { hazards } from '../src/config/hazards.ts';
import { idle } from '../src/config/idle.ts';
import { impacts } from '../src/config/impacts.ts';
import { kiosk, pickFor, productOf, stockFor } from '../src/config/kiosk.ts';
import { lostFound, lostItem } from '../src/config/lostFound.ts';
import { minimap } from '../src/config/minimap.ts';
import { perf } from '../src/config/performance.ts';
import { returnLabel, returnQuest } from '../src/config/returnQuest.ts';
import type { AutoGraphicsConfig, SettingPresetsConfig } from '../src/config/settings.ts';
import { shutterFinish, shutters } from '../src/config/shutters.ts';
import { challengeText, gunSkin, skins } from '../src/config/skins.ts';
import { spatialAudio } from '../src/config/spatialAudio.ts';
import { ui } from '../src/config/ui.ts';
import { wardrobeItems, wardrobeSlots } from '../src/config/wardrobe.ts';
import {
  buildOf,
  certificateSubtitle,
  comboName,
  gunLabel,
  heartBlockReason,
  paLine,
  qualityFor,
  stuffingBlurb,
  stuffingById,
  workshopRitual,
} from '../src/config/workshop.ts';
import { debugModeOn } from '../src/game/debugMode.ts';
import { pickPaLine } from '../src/game/announcer.ts';
import { createAutoGraphics } from '../src/game/autoGraphics.ts';
import { createChallengePins } from '../src/game/challengePins.ts';
import { LOST_FOUND_PIN, catalogEntry, challengeCatalog } from '../src/game/challengeCatalog.ts';
import { createGuideSave } from '../src/game/guideSave.ts';
import { createSkinSave } from '../src/game/skinSave.ts';
import { createSkins } from '../src/game/skins.ts';
import { createWardrobe } from '../src/game/wardrobe.ts';
import { createSecondChance } from '../src/game/secondChance.ts';
import { createRungUp } from '../src/game/rungUp.ts';
import { createFloorPickups, pickupDirection } from '../src/game/floorPickups.ts';
import { equipmentPower } from '../src/game/equipment/equipmentDamage.ts';
import { buildMinimapPlan } from '../src/game/minimapPlan.ts';
import { createFlashSales } from '../src/game/flashSales.ts';
import { createChallenges } from '../src/game/challenges.ts';
import { createDebugCommands } from '../src/game/debugCommands.ts';
import { FEATURE_KINDS, buildFeatures, featuresOf } from '../src/game/features/index.ts';
import type { FeatureSet } from '../src/game/features/index.ts';
import { ammoScreenText } from '../src/game/features/ammoCache.ts';
import { ownedAttachments, ownsAttachment, unlockAttachment } from '../src/game/features/attachmentCounter.ts';
import {
  PLUSH,
  describeCarried,
  laneAt,
  plushChanceFor,
  rollCapsules,
  sweepPosition,
  sweepSeconds,
  takeOutcome,
} from '../src/game/features/clawMachine.ts';
import { vanNeeds, vanNeedsClassic } from '../src/game/features/escapeVan.ts';
import { dealHazardDamage } from '../src/game/features/hazards.ts';
import { isStuffingId } from '../src/config/workshop.ts';
import { announcementSeconds, createAnnouncements } from '../src/ui/announcements.ts';
import { boutCardEmblemSvg } from '../src/ui/boutCardArt.ts';
import { computeDamageAngle } from '../src/ui/damageDirection.ts';
import { buttonLabel, glyphHtml, hintHtml, hintParts, promptDevice } from '../src/ui/glyphs.ts';
import { incentiveIconSvg } from '../src/ui/incentiveHud.ts';
import { createNoticeHistory } from '../src/ui/noticeHistory.ts';
import { orderSummary } from '../src/ui/orderForm.ts';
import { iconSvg } from '../src/ui/outfitIcons.ts';
import { receiptArtHtml } from '../src/ui/receiptArt.ts';
import { evaluatePerformance, receiptLinesFor } from '../src/ui/screens.ts';
import { sunny } from '../src/ui/sunny.ts';
import { createTitleCamera } from '../src/ui/titleCamera.ts';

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

  const gov = createIdleGovernor({ config: { unfocusSeconds: 30, blurGraceSeconds: 5 } });
  assert.equal(gov.update(15), 'focused');
  assert.equal(gov.update(30), 'unfocused');
  assert.equal(gov.reason, 'idle');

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

  // 6A-1 & 6A-2: all six boss behaviors & filming spots
  const filmingSpot = chooseFilmingSpot({
    nav,
    player: { position: new THREE.Vector3(0, 0, 0), eyeHeight: 1.6 },
    zombie: { position: new THREE.Vector3(2, 0, 0) },
    colliders,
    config: bossTypes.influencer.filming,
  });
  assert.ok(filmingSpot && filmingSpot.path.length > 0);
  const checkBehaviorTypes = (
    b:
      | InfluencerBehavior
      | GuardBehavior
      | ManagerBehavior
      | JanitorBehavior
      | LastCustomerBehavior
      | AnchorTenantBehavior
      | null,
  ) => b !== null;
  assert.equal(checkBehaviorTypes(null), false);

  // 6B: createGame orchestrator exports strict seams and instance types
  assert.equal(typeof createGame, 'function');
  const checkCreateGameSignature: (opts: CreateGameOptions) => GameInstance = createGame;
  const checkSeamTypes = (hud: GameHud, sound: GameSound, viewmodel: GameViewmodel, state: GameState) => ({
    hud, sound, viewmodel, state,
  });
  const checkHudSatisfiesSeam = (hud: HudController): GameHud => hud;
  assert.equal(typeof checkCreateGameSignature, 'function');
  assert.equal(typeof checkSeamTypes, 'function');
  assert.equal(typeof checkHudSatisfiesSeam, 'function');
});

test('Phase 7 config TypeScript modules interoperate with strict types and stay runtime-mutable', () => {
  // 7A: gameplay & system configs
  assert.equal(arenaById(ARENA_IDS[0])?.id, arenas.list[0].id);
  assert.equal(getDeathReport({ type: 'hazard', id: 'fountain' }).cause.includes('fountain'), true);
  assert.equal(getDeathReport({ type: 'hazard' }).cause, getDeathReport({ type: 'hazard', id: 'unknown' }).cause);
  assert.equal(keyLabel('Backquote'), '`');
  assert.equal(sizeWord(1.25), 'noticeably');
  assert.equal(sizeWord(Number.NaN), 'much');
  assert.equal(fillSize('Reloads {size} faster', 1.25), 'Reloads noticeably faster');
  assert.deepEqual(
    describeEffects([{ effect: 'reload', text: 'Reloads {size} faster' }, { text: 'No number', good: false }], { reload: 1.5 }),
    [{ text: 'Reloads much faster', good: true }, { text: 'No number', good: false }],
  );
  assert.equal(hasStatNumber('25% faster'), true);
  assert.equal(hazards.fountain.id, 'fountain');
  assert.equal(hazards.projector.id, 'projector');
  assert.ok(impacts.maxMarks > 0);
  assert.ok(perf.collisionGrid.cellSize > 0);
  assert.equal(shutterFinish('startShutter').profile, 'rattly');
  assert.ok(shutters.opening.profiles.rattly.rollInterval > 0);
  assert.ok(ui.weaponRoles.stapleGun.length > 0);

  // Runtime-mutable configs stay writable (settings / debug write to them live)
  const prevSpatialMode = spatialAudio.mode;
  spatialAudio.mode = 'speakers';
  spatialAudio.mode = prevSpatialMode;
  const prevIdleUnfocus = idle.unfocusSeconds;
  idle.unfocusSeconds = 30;
  idle.unfocusSeconds = prevIdleUnfocus;
  const prevShowMarkers = debug.showMarkers;
  debug.showMarkers = !prevShowMarkers;
  debug.showMarkers = prevShowMarkers;
  const checkSettingsConfigTypes = (a: AutoGraphicsConfig | null, p: SettingPresetsConfig | null) => ({ a, p });
  assert.equal(checkSettingsConfigTypes(null, null).a, null);

  // 7B: feature, progression & UI configs
  assert.equal(CAREER_STATS_VERSION, 2);
  assert.ok(challengeBoard.maxPins >= 1);
  assert.ok(clawMachine.lanes >= 3);
  assert.ok(guideEntries.length > 0);
  const shoplifterGuide = guideEntry('shoplifter');
  assert.ok(shoplifterGuide);
  assert.equal(guideEntryId(zombieTypes.shoplifter), 'shoplifter');
  assert.equal(guideStage(shoplifterGuide, { seen: true, kills: shoplifterGuide.tipAt }), 3);
  assert.ok(productOf(stockFor(kiosk.openingRound)[0]));
  assert.equal(typeof pickFor(kiosk.openingRound), 'string');
  assert.equal(lostItem(lostFound.items[0].id)?.id, lostFound.items[0].id);
  assert.ok(minimap.corner.size > 0);
  assert.ok(returnLabel(Object.keys(returnQuest.labels)[0]));
  const starterSkin = gunSkin('stapleGun', skins.stapleGun[0].id);
  assert.ok(starterSkin);
  assert.ok(challengeText(starterSkin.challenge, 'Staple Gun').includes('Staple Gun'));
  assert.equal(wardrobeSlots.head, 'Head');
  assert.equal(wardrobeItems.paperHat.slot, 'head');
  assert.ok(stuffingById('smoothie')?.color);
  assert.equal(stuffingById('unknown'), undefined);
  assert.ok(stuffingBlurb('smoothie').includes('noticeably'));
  assert.equal(heartBlockReason('reload', { fuel: true }), 'No reload');
  assert.equal(comboName({ stuffing: 'smoothie', heart: 'headshot' }), 'Brain Freeze');
  assert.equal(qualityFor(0).id, workshopRitual.qualities[0].id);
  const sampleBuild = { name: 'Gerald', stuffing: 'smoothie', heart: 'headshot', quality: 'regular' };
  assert.equal(buildOf([{ id: 'build', build: sampleBuild }])?.name, 'Gerald');
  assert.equal(gunLabel({ name: 'Nail Gun', modList: [{ id: 'build', build: sampleBuild }] }), 'Gerald · Nail Gun');
  assert.equal(certificateSubtitle('Extra Stuffed', 'Nail Gun'), 'an Extra Stuffed Nail Gun');
  assert.equal(paLine(workshopRitual.pa.collect, { name: 'Gerald' }).text.includes('Gerald'), true);
});

test('Phase 8 src/game TypeScript modules interoperate with strict types at compile and runtime', () => {
  assert.equal(debugModeOn({ dev: false, search: '?debug', saved: false }), true);
  assert.equal(debugModeOn({ dev: false, search: '', saved: false }), false);
  assert.equal(pickPaLine(['One', 'Two'], () => 0), 'One');
  assert.equal(pickPaLine([]), '');

  const autoGfx = createAutoGraphics({ firstLaunch: true, choose: () => {} });
  assert.equal(autoGfx.done, false);

  const pins = createChallengePins({ storage: null });
  assert.equal(pins.ids.length, 0);
  const categories = challengeCatalog();
  assert.ok(categories.length >= 2);
  assert.ok(catalogEntry(LOST_FOUND_PIN));

  const guideSave = createGuideSave({ storage: null });
  assert.equal(guideSave.found('badge'), false);

  const skinSave = createSkinSave({ storage: null });
  const skinStore = createSkins({ save: skinSave });
  assert.equal(skinStore.skinFor('stapleGun'), 'default');

  const bus = createEvents();
  const stats = createPlayerStats();
  const wallet = createWallet();
  const wardrobe = createWardrobe({ stats, player: { sprintMeter: 1 }, events: bus });
  wardrobe.buy('paperHat');
  assert.equal(wardrobe.wearing('head'), 'paperHat');

  const secondChance = createSecondChance({
    health: { revive: () => {} },
    zombies: { staggerNearby: () => {} },
    player: { position: new THREE.Vector3(), height: 1.8 },
    events: bus,
  });
  assert.equal(secondChance.status, 'available');

  const rungUp = createRungUp({ events: bus, wallet });
  rungUp.dispose();

  const floor = createFloorPickups([new THREE.Box3(new THREE.Vector3(-5, -1, -5), new THREE.Vector3(5, 0, 5))]);
  assert.ok(floor.findPosition(new THREE.Vector3(0, 0.5, 0)));
  const dir = pickupDirection(
    { position: new THREE.Vector3(0, 0, 0), yaw: 0 },
    new THREE.Vector3(0, 0, -5),
    { floorGap: 2, up: 'Up', down: 'Down' },
  );
  assert.equal(dir.meters, 5);

  assert.ok(equipmentPower(1) > 0);
  assert.equal(buildMinimapPlan({ zones: {}, doors: [] }), null);

  const pricing = createPricing();
  const sales = createFlashSales({ pricing, events: bus, random: () => 0 });
  assert.equal(sales.active, null);
  sales.restore({ untilNext: 2, pending: null, active: null });
  assert.equal(sales.serialize().untilNext, 2);

  const challenges = createChallenges({ save: skinSave, events: bus, state: { assisted: false, over: false } });
  assert.equal(challenges.serialize().earned.length, 0);

  assert.equal(typeof createDebugCommands, 'function');
});

test('Phase 9 src/game/features TypeScript modules interoperate with strict types at compile and runtime', () => {
  assert.ok(FEATURE_KINDS.includes('clawMachine'));
  assert.ok(FEATURE_KINDS.includes('kiosk'));
  assert.ok(FEATURE_KINDS.includes('workshop'));
  assert.ok(FEATURE_KINDS.includes('fountainHazard'));
  assert.equal(typeof buildFeatures, 'function');
  assert.equal(featuresOf({ features: [{ kind: 'kiosk', name: 'k' }, { kind: 'wallBuy', name: 'w' }] }, 'kiosk').length, 1);

  // Typed FeatureSet.instanceOf narrows known feature kinds without caller casts
  const checkTypedFeatureSet = (set: FeatureSet | null) => ({
    kioskOpen: set?.instanceOf('kiosk')?.status.open ?? false,
    clawPhase: set?.instanceOf('clawMachine')?.phase ?? 'idle',
  });
  assert.deepEqual(checkTypedFeatureSet(null), { kioskOpen: false, clawPhase: 'idle' });

  // Per-hazard typed configs in src/config/hazards.ts (no casts needed)
  assert.ok(hazards.fountain.radius > 0);
  assert.ok(hazards.fryer.bounds.maxX > hazards.fryer.bounds.minX);
  assert.ok(hazards.sprinklers.nozzlePositions.length > 0);
  assert.ok(hazards.paLure.holdDuration > 0);
  assert.ok(hazards.projector.finaleDamage > 0);
  assert.equal(isStuffingId('smoothie'), true);
  assert.equal(isStuffingId('notAStuffing'), false);

  // Pure feature helpers
  const screen = ammoScreenText({
    gun: { def: { id: 'stapleGun', name: 'Staple Gun' }, weapon: { isFull: false, magazine: 5, reserve: 10, refill: () => {} } },
    price: 250,
    sale: true,
  });
  assert.equal(screen.line, '250 PTS');
  assert.equal(screen.note.includes('SALE'), true);

  const mockGun = {};
  assert.equal(ownsAttachment(mockGun, 'gripTape'), false);
  unlockAttachment(mockGun, 'gripTape');
  assert.equal(ownsAttachment(mockGun, 'gripTape'), true);
  assert.deepEqual(ownedAttachments(mockGun), ['gripTape']);

  const capsules = rollCapsules(
    [{ id: 'nailGun', weight: 1, capsule: 'green', spares: ['gripTape'] }],
    1,
    () => 0,
    3,
  );
  assert.equal(capsules[0], PLUSH);
  assert.equal(sweepPosition(0.5, 2), 0.5);
  assert.equal(laneAt(0.5, 3), 1);
  assert.ok(sweepSeconds(1) >= sweepSeconds(5));
  assert.equal(typeof plushChanceFor(3), 'number');
  assert.equal(
    takeOutcome({ owns: () => false, modsFor: () => null }, { id: 'nailGun', weight: 1, capsule: 'green', refurbished: null, spare: 'gripTape' }).kind,
    'new',
  );
  assert.equal(describeCarried(weapons.stapleGun, []), weapons.stapleGun.name);

  assert.equal(dealHazardDamage(null, 100, hazards.fountain), false);

  const fakeClosing = {
    missingKeys: ['Janitor Key'],
    missingDuties: [{ bossId: 'janitor', duty: 'Power the fountain', place: 'Atrium' }],
    hasKey: () => false,
    validated: false,
    lastCustomerDefeated: false,
  };
  assert.ok(vanNeeds(fakeClosing).includes('Janitor Key'));
  assert.ok(vanNeedsClassic(fakeClosing)?.includes('Janitor Key'));
});

test('Phase 10 src/ui TypeScript modules interoperate with strict types at compile and runtime', () => {
  assert.ok(announcementSeconds({ text: 'Clean up on aisle four.' }) > 0);
  const shown: string[] = [];
  const pa = createAnnouncements({
    show: (msg) => { shown.push(msg.text ?? ''); },
    hide: () => {},
  });
  assert.equal(pa.push({ text: 'Attention shoppers' }), true);
  assert.deepEqual(shown, ['Attention shoppers']);
  pa.clear();

  assert.equal(computeDamageAngle(0, { x: 0, z: 0 }, { attackerPosition: { x: 0, z: -5 } }), 0);
  assert.equal(computeDamageAngle(0, { x: 0, z: 0 }, { attackerPosition: { x: 5, z: 0 } }), 90);

  assert.equal(promptDevice({ device: 'gamepad' }, { type: 'playstation' }), 'playstation');
  assert.equal(buttonLabel('interact', 'keyboard'), 'F');
  assert.ok(hintParts('title', 'xbox').parts?.length);
  assert.ok(hintHtml('title', 'xbox').includes('<kbd>'));
  assert.ok(glyphHtml('interact', 'keyboard').includes('data-glyph="interact"'));

  const history = createNoticeHistory();
  history.addMessage({ text: 'Store closes in five minutes.' });
  history.addCertificate({ name: 'Gerald', gunName: 'Nail Gun' });
  assert.equal(history.snapshot().messages.length, 1);
  assert.equal(history.snapshot().certificates.length, 1);
  history.clear();

  assert.ok(iconSvg('hat').includes('<svg'));
  assert.ok(incentiveIconSvg('stockroomDelivery').includes('<svg'));
  assert.ok(boutCardEmblemSvg('overtime').includes('<svg'));
  assert.ok(receiptArtHtml().includes('<svg'));
  assert.ok(sunny('wave').includes('sunny'));

  assert.equal(
    orderSummary({ blurb: 'Slows everything round the hit.' }, { blurb: 'Fires on a headshot.' }),
    'Fires on a headshot: slows everything round the hit.',
  );
  assert.ok(evaluatePerformance({ round: 1, timeAlive: 30 }).title.length > 0);
  const receipt = receiptLinesFor({
    round: 3,
    kills: 20,
    survivedBy: [{ name: 'Gerald', combo: 'Brain Freeze', confirmed: 7 }],
    skinsUnlocked: [{ gunId: 'stapleGun', skinId: skins.stapleGun[0].id }],
  });
  assert.ok(receipt.some(([label, val]) => label === 'Survived by' && String(val).includes('Gerald')));

  const cam = createTitleCamera([
    { from: [0, 2, 0], to: [0, 2, -5], lookFrom: [0, 2, -10], lookTo: [0, 2, -15] },
  ]);
  const threeCam = new THREE.PerspectiveCamera();
  cam.update(1);
  assert.equal(typeof cam.apply(threeCam), 'number');
});
