// =============================================================================
// SUNSET GALLERIA: entry point (the browser side)
// The renderer, camera, pointer lock, menus, controller menus, look input, debug keys and drawing.
// All gameplay systems are built and ticked by game/createGame.js (which also runs headless in tests).
// =============================================================================

import './ui/retail.css';
import './ui/readability.css';
import './ui/launch.css';
import './ui/minimap.css';
import './ui/radio.css';
import './ui/receiptArt.css';
import './ui/menus.css';
import './ui/settings.css';
import './ui/employeeFile.css';
import './ui/locker.css';
import { createNoticesMenu } from './ui/noticesMenu.ts';
import * as THREE from 'three';
import { feel } from './config/feel.ts';
import { debug } from './config/debug.ts';
import { ui } from './config/ui.ts';
import { startLoop } from './core/loop.ts';
import { createIdleSaver } from './core/idleSaver.ts';
import { Input } from './core/input.ts';
import { createGamepad } from './core/gamepad.ts';
import { createHaptics } from './core/haptics.ts';
import { promptDevice as devicePrompted, buttonLabel as labelOf, setPromptDevice } from './ui/glyphs.ts';
import { buildTestRange } from './maps/testRange/testRange.ts';
import { createHud } from './ui/hud.ts';
import type { HudController } from './ui/hud.ts';
import { createMinimap } from './ui/minimap.ts';
import type { MinimapController } from './ui/minimap.ts';
import type { ScreenPadEvent, ScreensController } from './ui/screens.ts';
import type { IncentiveHudStatus } from './ui/incentiveHud.ts';
import { createRadioTicker } from './ui/radioTicker.ts';
import { tapeWear } from './audio/mallMusic.ts';
import { buildMinimapPlan, minimapState } from './game/minimapPlan.ts';
import { createDamageIndicatorQueue } from './ui/damageDirection.ts';
import { weapons, melee as meleeWeapons } from './config/weapons.ts';
import { createViewmodel } from './weapons/viewmodel.js';
import { scopeOverlay } from './weapons/scope.js';
import { createPlayerBody } from './player/body.ts';
import { connectWardrobeAppearance } from './player/wardrobeAppearance.ts';
import { createSound } from './audio/sound.ts';
import { audio } from './config/audio.ts';
import { studioTracks, isCombatScore, selectScoreTrack } from './audio/studioTracks.ts';
import type { FinaleStage } from './audio/scoreSelect.ts';
import { paClips } from './audio/paClips.ts';
import { sfxClips } from './audio/sfxClips.ts';
import { createSettings, hasSavedSettings, readSavedSetting } from './game/settings.ts';
import { debugModeOn } from './game/debugMode.ts';
import { createRangeReadout } from './ui/rangeReadout.ts';
import { createBenchFormView } from './ui/benchForm.ts';
import { createMovementReadout } from './ui/movementReadout.ts';
import { settingPresets } from './config/settings.ts';
import { createSettingsMenu } from './ui/settingsMenu.ts';
import { createControlsMenu } from './ui/controlsMenu.ts';
import { createGame } from './game/createGame.ts';
import type { GameMap, GameRunSummary } from './game/createGame.ts';
import type { ZombieLike } from './game/events.ts';
import { tierById, tierOf, renewalsOf, attachmentsOf } from './weapons/upgrades.ts';
import { upgrades } from './config/upgrades.ts';
import { gunStyle } from './config/gunStyle.ts';
import { buildOf, qualityById, stuffingById } from './config/workshop.ts';
import { PRICE_CATEGORIES } from './game/pricing.ts';
import type { PriceCategory } from './game/pricing.ts';
import { createSaleTagView } from './fx/saleTagView.ts';
import { createDoorOpenView } from './fx/doorOpenView.ts';
import { createDebugPanel } from './ui/debugPanel.ts';
import { createTitleCamera } from './ui/titleCamera.ts';
import type { TitleShot } from './ui/titleCamera.ts';
import { menuKey } from './ui/menuFocus.ts';
import { createRunStart } from './ui/runStart.ts';
import { createBenchmark } from './fx/benchmark.ts';
import { createBallView } from './fx/ballView.ts';
import { createRungUpView } from './fx/rungUpView.ts';
import { createScanLine } from './fx/scanLine.ts';
import { createLootView } from './fx/lootView.ts';
import { createRocketView } from './fx/rocketView.ts';
import { createThrowableView } from './fx/throwableView.ts';
import { createKioskSpectacle } from './fx/kioskSpectacle.ts';
import { createVanLights } from './fx/vanLights.ts';
import { createBossRushShow } from './fx/bossRushShow.ts';
import { createEffects } from './fx/effects.ts';
import { createContactShadows } from './fx/contactShadows.ts';
import { createPowerUpView } from './fx/powerUpView.ts';
import { createClosingKeyView } from './fx/closingKeyView.ts';
import { closingTime } from './config/closingTime.ts';
import { arenas as arenaConfig, arenaById } from './config/arenas.ts';
import { bossRush } from './config/bossRush.ts';
import { createLightPool, collectPointLights } from './fx/lightPool.ts';
import { batchStatic, freezeStatic, movedWhileFrozen } from './world/staticBatch.ts';
import { sheenEnvironment, applyMetalSheen, applyMetalSheenTracked, scaleMetalSheen } from './fx/metalSheen.ts';
import { createAutoGraphics } from './game/autoGraphics.ts';
import { wireRunIntro } from './game/runIntro.ts';
import { atmosphere } from './config/environment.ts';
import { createPostProcessing } from './fx/postProcessing.ts';
import { createZoneGrading, gradeZoneAt } from './fx/zoneGrading.ts';
import { setRimDaylight, setRimBoost, setStragglerPulse, syncStragglerHighlights } from './zombies/zombieRim.ts';
import { createDetailCulling } from './fx/detailCulling.ts';
import { createRoomCulling } from './fx/roomCulling.ts';
import { createShaderWarmup, createFirstFrameGate } from './fx/shaderWarmup.ts';
import { createIncrementalWarmupZombies } from './zombies/warmupModels.ts';
import { look } from './config/look.ts';
import { powerUps } from './config/powerUps.ts';
import { createCareerStats } from './game/careerStats.ts';
import { createSkinSave } from './game/skinSave.ts';
import { createLocker } from './ui/locker.ts';
import { createChallengePins } from './game/challengePins.ts';
import { createChallengeBoard } from './ui/challengeBoard.ts';
import { connectChallengeTracker } from './ui/challengeTracker.ts';
import { createGuideSave } from './game/guideSave.ts';
import { createGuideScreen } from './ui/guide.ts';
import { guide as guideCfg } from './config/guide.ts';
import { fonts } from './config/fonts.ts';
import { waitForFonts } from './core/fontsReady.ts';

// The preceding boot module has already installed the shutter and font styles.
// Wait here so map construction always sees the bundled typefaces.
const yieldBoot = () => new Promise((resolve) => setTimeout(resolve, 0));
await waitForFonts(document, fonts);
await yieldBoot(); // let the loading splash paint before map construction starts

// --- Renderer, scene, camera ---------------------------------------------------

// No canvas anti-aliasing: every frame is drawn through fx/postProcessing.js, whose last pass is one
// full-screen quad, so canvas MSAA would cost memory and bandwidth without smoothing anything.
// The game's anti-aliasing lives on the composer's buffers (atmosphere.postProcessing.msaaSamples).
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.autoClear = false; // we draw two passes per frame: the world, then the held gun on top
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d1626);

const camera = new THREE.PerspectiveCamera(
  feel.camera.fov,
  window.innerWidth / window.innerHeight,
  feel.camera.near,
  feel.camera.far,
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Browser parts + the game ------------------------------------------------------

const input = new Input(renderer.domElement);
const gamepad = createGamepad(input); // feeds controller buttons/sticks into `input`
const skinSave = createSkinSave();
const locker = createLocker({ save: skinSave, onEquip: () => sound.play('lockerLatch'), onBack: () => hud.screens.show('title') });
const guideSave = createGuideSave();
const guideScreen = createGuideScreen({
  save: guideSave, onBack: () => hud.screens.show('employeeFile'), onTurn: () => sound.play(guideCfg.turnSound), // (sound is made just below)
});
// The Challenges tab: every challenge, and the ones pinned for the tracker (settings and g are made below; read when the board opens).
const challengePins = createChallengePins();
const challengeBoard = createChallengeBoard({
  save: skinSave, pins: challengePins, onBack: () => hud.screens.show('employeeFile'),
  trackerEnabled: () => Boolean(settings.get('challengeTracker')), getChallenges: () => g.challenges, guideSave,
});
const hud: HudController = createHud({
  locker,
  guide: guideScreen,
  challenges: challengeBoard,
  onIncentiveReady: () => sound.play(powerUps.meter.sound),
});
hud.setDimmed(true); // keep combat HUD hidden from the first paint until a run actually starts
// The mall directory (ui/minimap.js): a tap of the minimap button shows or hides the corner map (remembered), a hold shows it all.
const minimap: MinimapController = createMinimap({ onCornerChange: (on: boolean) => settings.set('minimap', on) });
hud.minimap = minimap;
hud.element.append(minimap.element);
let minimapPlan: ReturnType<typeof buildMinimapPlan> | undefined;
let minimapMap: GameMap | null = null;
let minimapArena: string | null | undefined = undefined;
const noticesMenu = createNoticesMenu(hud.history);
// Galleria FM's "Now playing" card, shown when a song starts where you can hear it (ui/radioTicker.ts).
const radioTicker = createRadioTicker();
hud.element.append(radioTicker.element);
const sound = createSound({ studioTracks, paClips, sfxClips, onTrackChange: (track) => {
  if (track && typeof track === 'object' && 'title' in track && typeof track.title === 'string') radioTicker.show({ title: track.title });
} }); // synthesized sound effects + CC0 SFX + Studio OST + PA voice (starts on the first click/key press)
const viewmodel = createViewmodel(Object.values(weapons), meleeWeapons.boxCutter, {
  skinFor: (gunId) => g.debug.skinFor(gunId) ?? g.skins.skinFor(gunId),
});
const postProcessing = createPostProcessing({ renderer, scene, camera, viewmodel });

// DEBUG MODE (config/debug.ts): off for players; on for the dev server, an address ending in ?debug, or the saved Settings switch.
// Decided once, here: the test range is built with the map.
const savedDebugMode = readSavedSetting('debugMode');
const debugOn = debugModeOn({ dev: import.meta.env.DEV, search: location.search, saved: typeof savedDebugMode === 'boolean' ? savedDebugMode : undefined });
const debugKeys = debugOn && debug.keys; // (the debug keys and window)
if (debugOn) console.log('Debug mode is on: the ` key lists the debug keys.');

const g = createGame({
  skinSave,
  guideSave,
  scene,
  camera,
  input,
  hud,
  sound,
  viewmodel,
  buildTestRange: debugOn && debug.testArena ? buildTestRange : null,
  debugTick: handleDebugKeys,
  // Free the mouse as soon as you die, so it's usable by the time the results screen appears
  // (browsers refuse to re-lock the pointer for about a second after it's released).
  onPlayerDeath: () => {
    sound.stopPA?.();
    if (document.pointerLockElement) document.exitPointerLock();
  },
  views: { createEffects, createContactShadows, createPowerUpView, createClosingKeyView },
});
scene.add(viewmodel.worldLight); // the muzzle flash lights up the room
const { state: game, death, map, player, gun, melee, zombies, rounds, health, wallet, effects, aimAssist, interactions, pricing, flashSales } = g;
const body = createPlayerBody(scene, effects); // legs + torso you see when looking down
connectWardrobeAppearance(g.events, { body, viewmodel });
const workshop = g.features.instanceOf('workshop'); // Build-A-Blaster (the HUD reads its status)
const { ritual } = workshop ?? {};
const fittingRooms = [...g.features.instancesOf('wardrobeMachine')]; // (the HUD draws the open WEAR-O-MATIC shop picker in arenas)
const clawMachine = g.features.instanceOf('clawMachine'); // GRAB-A-GUN (the HUD reads its status)
const resetRun = g.resetRun;
hud.connectEvents(g.events);
const damageIndicators = createDamageIndicatorQueue({
  events: g.events,
  hud,
  getCameraYaw: () => camera.rotation.y,
  getPlayerPosition: () => player.position,
});
// (charge: a charge gun winding up hums on the pad, the Barcode Scanner's scan: weapons/weapon.ts chargeProgress)
const haptics = createHaptics({ gamepad, input, state: game, health, events: g.events, charge: () => (game.over ? 0 : gun.weapon.chargeProgress) });
const saleTags = createSaleTagView(scene, g);

// Last-zombie ("straggler") browser view: listens on the event bus so headless logic stays DOM/Three-free.
// (Its PA announcement is routed through game/announcer.js so the bundled pa_af3723a9.mp3 clip plays.)
let activeStragglerZombies: ZombieLike[] = [];
let stragglerPulseTime = 0;
g.events.on('stragglers', ({ zombies: targets }) => {
  activeStragglerZombies = targets;
  syncStragglerHighlights(targets.map((z) => z.model?.root).filter((root): root is THREE.Object3D => Boolean(root)));
});
g.events.on('stragglersCleared', () => {
  activeStragglerZombies = [];
  stragglerPulseTime = 0;
  syncStragglerHighlights([]);
});
g.events.on('runReset', () => {
  activeStragglerZombies = [];
  stragglerPulseTime = 0;
  syncStragglerHighlights([]);
});

// Which button set prompts show: the device used last ('keyboard', or the controller's type: 'xbox', 'playstation'...),
// and a button's name on it ("R" vs "X" vs "□"): ui/glyphs.ts.
function promptDevice() {
  return devicePrompted(input, gamepad);
}
function buttonLabel(action: string): string | undefined {
  return labelOf(action, promptDevice());
}

const DEG_TO_RAD = Math.PI / 180;

// Debug keys (raw key codes are only used here, never in gameplay). Run by the game each live tick, just before the
// player moves. config/debug.ts lists the keys; each press becomes g.debug.run(id) (game/debugCommands.js).
// (The window's own key is handled below, so it also works on the title and pause screens, not just while playing.)
const browserOnly = new Set(['panel', 'benchmark']); // (handled by the keydown listener below, on any screen)
const debugCodes = [...new Set(debug.commands.filter((c) => !browserOnly.has(c.id)).map((c) => c.key))];
function handleDebugKeys() {
  if (!debugKeys) return;
  const shift = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
  for (const code of debugCodes) {
    if (!input.consumePress(code)) continue;
    const command = g.debug.resolve(code, shift);
    if (command) g.debug.run(command.id);
  }
}

// Settings (config/settings.ts is the list; changes apply to the game and are saved in the browser).
// Created after the HUD and sound so each setting's apply() can reach them.
// The light pool (fx/lightPool.js): on lower Graphics settings a few real lights follow the camera round the map's lamps.
const lightPool = createLightPool({ scene, sources: collectPointLights(map.group, g.arena?.group) });
// Zone lighting: the view eases to the colour grade of the area the camera is in (fx/zoneGrading.js, config/look.js grading).
const zoneGrading = createZoneGrading({ zones: map.gradeZones, ...look.grading });
// (map.horror.state: the horror layer's round darkness and power cuts, game/features/horror.js)
// The haze (config/look.js grading fog): built once (so no shader recompiles later), its colour and density follow the grade.
const fog = new THREE.FogExp2(0xffffff, 0);
scene.fog = fog;
let bossRushShow: ReturnType<typeof createBossRushShow> | null = null;
const gradeAt = (frameTime: number) => {
  const stage = bossRushShow?.getStageMood?.() ?? null;
  const mood = stage ? { ...(map.horror?.state ?? {}), stage } : map.horror?.state;
  const grade = zoneGrading.update(frameTime, camera.position, look.runtime.zoneGrading, mood, map.cinema?.presentation?.screen.userData.overdrive);
  fog.density = grade.fog;
  fog.color.setRGB(grade.fogColor[0], grade.fogColor[1], grade.fogColor[2], THREE.SRGBColorSpace);
  setRimDaylight(grade.exposure); // (zombie edges: dark in bright areas, a light rim in dim ones: zombies/zombieRim.js)
  setRimBoost(bossRushShow?.getRimBoost?.() ?? 1);
  viewmodel.setLighting(grade);
  scaleMetalSheen(worldMetals, look.metalSheen.intensity, THREE.MathUtils.clamp(grade.exposure, 0.22, 1.05));
  // The room reverb follows the same areas (config/audio.js roomOf): the Atrium rings, the corridors are tight, the lot is dry.
  sound.setRoom(gradeZoneAt(map.gradeZones, camera.position));
  return grade;
};
const firstLaunch = !hasSavedSettings(); // (read before anything is saved)
const settings = createSettings({ renderer, sound, hud, postProcessing, lightPool, haptics });
// First launch: pick a Graphics preset that suits this computer from the title flyover's frame rate (game/autoGraphics.js).
const autoGraphics = createAutoGraphics({
  firstLaunch,
  visible: () => document.visibilityState === 'visible' && document.hasFocus(),
  choose: (label: string) => {
    const preset = settingPresets.Graphics.find((p) => p.label === label);
    if (!preset) return;
    if (settings.setMany) settings.setMany(preset.values);
    else for (const [id, value] of Object.entries(preset.values)) settings.set(id, value);
    console.log(`Graphics: picked ${label} for this computer (Settings > Graphics to change)`);
  },
});
const settingsMenu = createSettingsMenu(settings, { onOpenControls: device => controlsMenu.open(device), onTurn: () => menuCue('pageTurn') });
const controlsMenu = createControlsMenu({ debugKeys });
// The debug window (the ` key): lists the debug keys with live numbers; hidden unless the game's debug state says so.
// The shooting gallery's readout (debug mode: the test range, maps/testRange/gallery.js).
const rangeReadout = g.arena?.gallery ? createRangeReadout() : null;
if (rangeReadout) document.body.appendChild(rangeReadout.element);
const benchForm = g.arena?.armory ? createBenchFormView() : null; // (the test range's armory bench and zombie pen console: maps/testRange/benchForm.js)
if (benchForm) document.body.appendChild(benchForm.element);
const movementReadout = g.arena?.movement ? createMovementReadout() : null; // (the test range's movement course: maps/testRange/moveTracker.js)
if (movementReadout) document.body.appendChild(movementReadout.element);
const debugPanel = debugKeys ? createDebugPanel({ status: () => g.debug.status() }) : null;
if (debugPanel) {
  document.body.appendChild(debugPanel.element);
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const id = g.debug.resolve(e.code, e.shiftKey)?.id;
    if (id === 'panel') g.debug.run('panel');
    if (id === 'benchmark') runBenchmark();
  });
}

// The benchmark (fx/benchmark.js): a fixed camera route through every area (map.benchmarkShots), timed. Only while the
// game isn't ticking (title or pause screen), so nothing in the run moves. Every door is opened for the route (a closed
// shutter would hide whole rooms) and put back exactly as it was afterwards. Press Shift+B again to stop early.
const benchmark = createBenchmark({
  camera, renderer, draw: () => {
    lightPool.update(camera.position, 1 / 60);
    roomCulling.update(cullingOn);
    detailCulling.update(camera); // (Graphics > Small detail: fx/detailCulling.js)
    postProcessing.render({ showViewmodel: false, speedAmount: 0, grade: gradeAt(1 / 60) });
  },
});
async function runBenchmark() {
  if (benchmark.active) return benchmark.cancel();
  if (game.running) {
    hud.showAnnouncement({ kicker: 'Benchmark', text: 'Pause first (Esc), then press Shift+B' });
    return null;
  }
  const settle = () => { for (let i = 0; i < 240; i++) map.update(1 / 60); }; // (shutters finish rolling)
  const wasOpen = map.doors.map((d) => d.isOpen);
  for (const d of map.doors) if (!d.isOpen) d.open();
  settle();
  camera.fov = feel.camera.fov;
  camera.updateProjectionMatrix();
  const report = await benchmark.start(map.benchmarkShots ?? map.titleShots, debug.benchmark);
  map.doors.forEach((d, i) => { if (!wasOpen[i]) d.reset(); });
  settle();
  report.settings = Object.fromEntries(settings.defs.filter((d) => d.tab === 'Graphics').map((d) => [d.id, settings.get(d.id)]));
  const line = `${report.drawMs.avg} ms draw (p95 ${report.drawMs.p95}), ${report.fps} fps, ${report.calls} draw calls; slowest: ${report.slowestShot}`;
  g.debug.state.last = `Benchmark: ${line}`;
  hud.showAnnouncement({ kicker: report.cancelled ? 'Benchmark (stopped early)' : 'Benchmark', text: line });
  console.log('Benchmark', report);
  console.table(report.perShot);
  if (window.__mall) window.__mall.lastBenchmark = report;
  return report;
}
// Static batching (world/staticBatch.js): the map's still, opaque meshes merged by material and chunk, before the first frame
// (about 1,500 meshes -> about 450). Browser only: the map's own tests see every mesh as built.
// Room culling (fx/roomCulling.js): rooms the camera can't see aren't drawn. Tagged before batching, so batches keep rooms
// apart; updated before every draw. ?noculling: off, to compare.
const doorById = new Map(map.doors.map((d) => [d.id, d]));
// A room seen through a doorway only draws what the doorway shows (?nowindowcull: the whole room, to compare).
const farLimit = { metres: Infinity, maxRadius: 0, hysteresis: 0 }; // (one object, refilled each frame: nothing new per frame)
const roomCulling = createRoomCulling({
  areas: map.cullAreas, portals: map.cullPortals, camera, isOpen: (id) => doorById.get(id)?.isOpen ?? true,
  windowCulling: !new URLSearchParams(location.search).has('nowindowcull'),
  // Graphics > Far objects (Potato, Low): small things in a room are not drawn beyond a distance (config/look.js propDistance).
  farProps: () => {
    farLimit.metres = (look.propDistance.metres as Record<string, number>)[look.runtime.propDistance] ?? Infinity;
    farLimit.maxRadius = look.propDistance.maxRadius;
    farLimit.hysteresis = look.propDistance.hysteresis;
    return farLimit;
  },
});
const cullingOn = !new URLSearchParams(location.search).has('noculling');
if (cullingOn) {
  roomCulling.tag(map.group);
  roomCulling.tagProps(scene); // (features' still props: wall-buy guns, Lost and Found, hazard switches, NO REFUNDS signs)
  roomCulling.tagOutside(g.arena?.group); // (the debug test range is only drawn when you are in it, not from inside the mall)
}
await yieldBoot(); // yield between map build and static batching/atlasing
if (!new URLSearchParams(location.search).has('nobatch')) batchStatic(map.group, { shade: look.bakedShade, cellSize: look.batchCellSize }); // (?nobatch: off, to compare)
effects.refreshSurfaces(); // (impact marks list the map's meshes: the merged ones now, fx/impactMarks.js)
// What never moves stops rebuilding its matrix every frame (world/staticBatch.js freezeStatic): everything under the map
// that is not under a userData.dynamic parent or a shutter. ?nofreeze: off, to compare.
if (!new URLSearchParams(location.search).has('nofreeze')) freezeStatic(map.group);
if (cullingOn) roomCulling.collect(scene); // (after batching: each room's meshes, for the doorway test)
await yieldBoot(); // yield before sheen & impact shader prep
// Small detail distance (Graphics > Small detail, fx/detailCulling.js): collected after batching, from what is still its own mesh.
const detailCulling = createDetailCulling(map.group);
// Metal sheen (fx/metalSheen.js): a tiny baked gradient for metal materials only, after batching so the merged ones get it.
const metalSheen = sheenEnvironment(renderer, look.metalSheen);
const worldMetals: ReturnType<typeof applyMetalSheenTracked> = [];
const sheenRoots = [
  map.group,
  g.arena?.group,
  ...scene.children.filter((c) => c.name === 'wallBuyDisplay' || c.name.startsWith('hazard_switch_')),
].filter((c): c is THREE.Object3D => Boolean(c));
for (const root of sheenRoots) worldMetals.push(...applyMetalSheenTracked(root, metalSheen, look.metalSheen));
// Transient runtime displays (Build-A-Blaster conveyor gun, GRAB-A-GUN chute prize) receive sheen without pinning disposed materials.
scene.userData.applyMetalSheen = (root: THREE.Object3D) => applyMetalSheen(root, metalSheen, look.metalSheen);
viewmodel.setEnvironment(metalSheen, look.metalSheen);
effects.prepare(renderer, camera, { lazyGrids: true }); // compile impact materials now; build triangle grids incrementally behind the title
const ballView = createBallView(scene, g.balls); // the Tennis Ball Launcher's balls in the air
const rungUpView = createRungUpView(scene, g.zombies); // the Barcode Scanner's price tags over RUNG UP zombies (game/rungUp.js)
const scanLine = createScanLine(scene, weapons.barcodeScanner); // its red scan line while the trigger is held
const lootView = createLootView(scene, g.zombies); // the gold coin over a Shoplifter running off with your points (game/shoplifting.js)
const rocketView = createRocketView(scene, g.rockets, g.effects); // the Bottle Rocket Bazooka's rockets in the air, with their spark trails
const throwableView = createThrowableView(scene, g.equipment); // Kiosk Kevin's thrown equipment (a Soda Bomb on its fuse)
throwableView.setEnvironment(metalSheen, look.metalSheen);
// Hide active world-space FX immediately on reset so nothing stays frozen in the Title flyover (render() returns early there).
g.events.on('runReset', () => {
  ballView.clear();
  rungUpView.clear();
  scanLine.clear();
  lootView.clear();
  rocketView.clear();
  throwableView.clear();
  saleTags.clear();
  bossRushShow?.reset();
});
// A bought door going up: dust at its floor line and housing, light from the new area spilling through (game/doorOpenings.js).
const doorOpenView = createDoorOpenView({ scene, events: g.events, effects, player });
// Kiosk Kevin's show: Kevin's animation and shouts, the cola geyser, the glitter, the air-horn rings, bubble-wrap pops, the Sentry's flash and break-up.
const kioskSpectacle = createKioskSpectacle({ scene, events: g.events, camera, kiosk: g.features.instanceOf('kiosk'), equipment: g.equipment, effects, sound, soundStage: g.soundStage });
const vanLights = createVanLights({ scene, sound }); // Skylar's van: hazards once the run can be won, the drive-off to the receipt
bossRushShow = createBossRushShow({ scene, map, effects, events: g.events, state: game, sound, rounds: g.rounds, getRules: () => g.rules }); // Boss Rush: 3D stage lighting, searchlights, spotlights, tracking halos, 5-lamp marquee & Victory finale
// Shader warm-up (fx/shaderWarmup.js): every shader is compiled in the background behind the title and kept for the session, and
// every object is drawn once into one pixel (a few per frame) so nothing compiles or uploads a texture mid-fight. It starts
// again when a Graphics setting changes the shaders (the Visual effects path, the number of lamps). ?nowarmup: off, to compare.
const shaderWarmup = new URLSearchParams(location.search).has('nowarmup') ? null : createShaderWarmup({
  renderer,
  views: [{ scene, camera }, { scene: viewmodel.scene, camera: viewmodel.camera }],
  target: () => postProcessing.worldTarget,
  signature: () => `${postProcessing.usesComposer}|${lightPool.size}`,
  extras: createIncrementalWarmupZombies, // (built 1-2 models/frame so title frames never stall for ~1.3 s)
  viewExtras: [null, () => viewmodel.warmupExtras()], // (warm every unequipped gun model so first switch never hitches)
  // Not while the first launch is measuring the title's frame rate to pick a preset (the warm-up's work would count against
  // this computer). Only on the title: a player who presses Play before the measurement is over still gets the warm-up.
  holdOff: () => !autoGraphics.done && screens.showsFlyover,
});
// The title's first frame waits for its shaders (fx/shaderWarmup.js createFirstFrameGate): they compile in the background
// while the menu is already up, instead of the page freezing ~2 s on the first draw. ?nowarmup turns this off too.
const firstFrameGate = shaderWarmup ? createFirstFrameGate({
  renderer, scene, camera, target: () => postProcessing.worldTarget,
}) : null;

// --- Menus and the run's flow ------------------------------------------------------
// title (live flyover) -> playing <-> paused -> dead -> results receipt -> playing again / title.
// With the mouse, PLAYING means the pointer is locked (a click on Play/Resume asks for the lock; the game starts
// when the browser grants it). With a controller, the game runs without the lock (game.padPlaying).
const screens: ScreensController = hud.screens;
let lastMenuCue = -Infinity;
function menuCue(name: string) {
  const now = performance.now();
  if (name === 'menuTick' && now - lastMenuCue < 85) return;
  lastMenuCue = now;
  sound.play(name);
}
screens.on('cue', menuCue);
function tickMenu(event: MouseEvent | FocusEvent) {
  if (!screens.current) return;
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest('.screen button, .settings button, .settings-row');
  const related = event.relatedTarget instanceof Node ? event.relatedTarget : null;
  if (button && !(button instanceof HTMLButtonElement && button.disabled) && !button.contains(related)) menuCue('menuTick');
}
document.addEventListener('pointerover', tickMenu);
document.addEventListener('focusin', tickMenu);
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest('.settings button, .screen button:not([data-action])');
  if (button?.matches('.settings-card:not(.controls-card) .settings-tab, .guide-entry, .equipment-case [data-skin], .locker-equip')) return;
  if (button?.matches('.settings-tab, [data-group]')) menuCue('pageTurn');
  else if (button) menuCue(button.matches('.play, .locker-back, .guide-back') ? 'menuBack' : 'menuScan');
}, true);
document.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' && !event.repeat && screens.current && screens.current !== 'title') menuCue('menuBack');
}, true);
const arenaPreviews: Record<string, TitleShot | undefined> = {
  startRoom: map.benchmarkShots.find((shot) => shot.name === 'start room'),
  cinema: map.benchmarkShots.find((shot) => shot.name === 'cinema screen'),
  parkingLot: map.benchmarkShots.find((shot) => shot.name === 'parking lot'),
  bossRush: map.benchmarkShots.find((shot) => shot.name === 'atrium court'),
};
const titleCamera = createTitleCamera(map.titleShots, feel.titleScreen);
const careerStats = createCareerStats();
g.events.on('runEnd', ({ summary, previousSummary = null }) => screens.setCareerResult(careerStats.recordRun(summary, { previousSummary })));
function showWin(summary: Readonly<GameRunSummary>, clockedOut = false) {
  hud.setDimmed(true);
  screens.show('results', { ...g.receiptFor(summary), shiftComplete: true, clockedOut }); // (Classic: no checklist line)
}
g.events.on('runWon', ({ summary, reason }) => {
  const runSummary = summary as Readonly<GameRunSummary>;
  sound.stopPA?.();
  if (reason === 'bossRush') {
    // Record the Boss Rush clear immediately so the victory receipt shows NEW RECORD / career stats and
    // closing the tab during the finale or receipt never drops the win (Overtime updates deltas on runEnd).
    screens.setCareerResult(careerStats.recordRun(runSummary));
    // Keep the player free to move, look around, and watch Anchor Tenant's 3D ring-shatter & breaking dawn!
    bossRushShow?.startVictory(() => {
      game.winCelebrating = false;
      haptics.stop();
      game.padPlaying = false;
      if (document.pointerLockElement) document.exitPointerLock();
      showWin(runSummary);
    });
    return;
  }
  haptics.stop();
  game.padPlaying = false;
  hud.setDimmed(true);
  if (document.pointerLockElement) document.exitPointerLock();
  vanLights.start(() => showWin(runSummary)); // the van starts, its lights come on, the screen fades to the receipt (the run is frozen)
});

function enterPlaying() {
  // A delayed pointer-lock grant can arrive after another menu was opened.
  // Playing must remove every overlay, including its backdrop-filter layer.
  settingsMenu.close();
  controlsMenu.close();
  noticesMenu.close();
  screens.show(null);
  hud.setDimmed(false);
}
function play({ pad }: ScreenPadEvent) {
  sound.unlock(); // browsers only allow audio after a click / button press
  if (pad) {
    game.padPlaying = true;
    enterPlaying();
  } else {
    input.requestLock(); // playing starts when the lock is granted (onLockChange below)
  }
}
function modeKicker() {
  if (game.mode === 'bossRush') return bossRush.hud.pauseKicker;
  return arenaById(game.arena)?.name ?? null;
}
function runSoFar() {
  return {
    round: rounds.round, points: wallet.points, time: g.runStats.timeAlive, kills: g.runStats.kills,
    outfit: g.outfitRail.snapshot(), closing: game.showClosingGuidance ? g.closing.checklist : null,
    canSave: g.saveGame.canSave(), // Save & quit: greyed with the reason when it can't save now
    arena: modeKicker(), // (Boss Rush / Arena Survival: the pause card names it)
  };
}
function pauseRun() {
  haptics.stop();
  sound.stopPA?.();
  game.padPlaying = false;
  if (document.pointerLockElement) document.exitPointerLock();
  screens.show('pause', runSoFar());
  hud.setDimmed(true);
}
// A fresh run: everything reset, then straight into play (if the mouse lock is refused, "Back to work" waits).
function freshRun(how: ScreenPadEvent) {
  runStart.clearPending();
  g.leaveRun(); // (a won run left by Restart run is recorded first)
  screens.setCareerResult(null);
  sound.stopPA?.();
  resetRun();
  screens.show('pause', { fresh: true, closing: game.showClosingGuidance ? [] : null, arena: modeKicker() });
  hud.setDimmed(true);
  play(how);
}
function goToTitle({ saved = false } = {}) {
  runStart.clearPending();
  game.padPlaying = false;
  if (document.pointerLockElement) document.exitPointerLock();
  // A won run left by Quit to title is recorded first. Not after Save & quit: that run goes on after Continue and is
  // recorded once, when it really ends (a save that is never continued is never recorded, like any run left unwon).
  if (!saved) g.leaveRun();
  sound.stopPA?.();
  // (the title shows the whole mall: Boss Rush / an arena is applied again when chosen, or by Continue)
  if (!g.setMode('standard')) resetRun();
  benchForm?.update(null);
  rangeReadout?.update(null);
  movementReadout?.update(null);
  screens.setBossRushBest(careerStats.snapshot().bossRush);
  screens.setCareerResult(null);
  screens.setContinue(g.saveGame.peek()); // "Continue · Round N" while a save exists
  // The save slot's notice (an older save discarded, a newer one left alone) goes on the title itself: a HUD announcement
  // here was wiped by setDimmed below before anyone could read it. It stays until the next visit to the title.
  screens.setTitleNote(g.saveGame.takeNotice());
  titleCamera.restart();
  screens.show('title');
  hud.setDimmed(true);
}
// SAVE & QUIT (game/saveGame.ts): the run ends at the title with its round-start snapshot in the one slot.
function saveAndQuit() {
  if (g.saveGame.saveAndQuit()) goToTitle({ saved: true });
  else screens.show('pause', runSoFar()); // (the write was refused: the button now says why)
}
// Continue: the save is used up, and the run resumes at the start of its round's break.
function continueRun(how: ScreenPadEvent) {
  runStart.clearPending();
  screens.setCareerResult(null);
  if (!g.saveGame.load()) return goToTitle(); // (an unreadable save is dropped: back to a title without Continue)
  screens.setContinue(null);
  screens.show('pause', runSoFar());
  hud.setDimmed(true);
  play(how);
}
// Commits a new shift once play actually enters (after pointer lock on mouse, or at once on pad):
// refreshes skins from the locker and discards any save left in the slot (the button asked twice).
function commitNewShift() {
  g.skins.reset(); // the locker may have changed after the title reset the previous run
  g.saveGame.discard();
  screens.setContinue(null);
}

// The title's mode chooser (ui/runStart.js): stores the mode and asks to play. On a controller it commits at once;
// with the mouse it waits until the browser grants pointer lock before applying an arena or discarding a save.
const runStart = createRunStart({ game, screens, settings, play, setArena: g.setArena, setMode: g.setMode, onStart: commitNewShift });
screens.on('continue', continueRun);
screens.on('saveQuit', saveAndQuit);
screens.on('resume', play);
screens.on('restart', freshRun);
screens.on('playAgain', freshRun);
screens.on('clockOut', () => {
  if (g.clockOut() && g.winSummary) showWin(g.winSummary, true);
});
screens.on('overtime', (how: ScreenPadEvent) => {
  if (!g.stayForOvertime()) return;
  // A browser can refuse a quick re-lock. Leave Resume available until it grants the lock.
  screens.show('pause', runSoFar());
  play(how);
});
screens.on('quit', () => goToTitle());
screens.on('mainMenu', () => goToTitle());
screens.on('settings', () => settingsMenu.open());
screens.on('stats', () => screens.show('stats', careerStats.snapshot()));
screens.on('clearStats', () => screens.show('stats', careerStats.reset()));
screens.on('statsBack', () => screens.show('employeeFile'));
screens.on('locker', () => screens.show('locker'));
screens.on('guide', () => screens.show('guide'));
screens.on('challenges', () => screens.show('challenges'));
connectChallengeTracker({ events: g.events, tracker: hud.challengeTracker, pins: challengePins, save: skinSave, challenges: g.challenges, sound, guideSave });
window.addEventListener('pagehide', () => { g.challenges.flush(); g.guide.flush(); }); // closing the tab mid-run keeps the skin progress it earned
wireRunIntro({
  events: g.events,
  hud,
  sound,
  modeLine: () => (game.mode === 'bossRush' ? bossRush.pa.intro : arenaById(game.arena)?.pa ?? null),
}); // the PA's opening line as round 1 begins
screens.on('controls', () => controlsMenu.open());
screens.on('notices', () => noticesMenu.open());

input.onLockChange((locked) => {
  if (locked) {
    if ((game.winPending && !game.winCelebrating) || game.over || !runStart.acceptsLock()) {
      document.exitPointerLock();
      return;
    }
    runStart.commitPendingStart();
    game.padPlaying = false; // the mouse took over
    if (!game.over) enterPlaying();
  } else if (!game.over && !game.winPending && !game.padPlaying && !screens.current) {
    pauseRun(); // Esc (or the browser) released the mouse mid-run (not the win: 'runWon' lets go of it for the van's drive-off)
  }
});
// A controller run holds no pointer lock to lose: when the window loses focus (alt-tab, a click on another window) it
// pauses, as a mouse run does by losing its lock. Otherwise the zombies carry on with nobody at the controls.
window.addEventListener('blur', () => {
  if (game.padPlaying && !game.over && !game.winPending && !screens.current) pauseRun();
});
goToTitle(); // the game opens on the main menu

// Controller: the open menu gets the buttons; in play, Start pauses. Unplugging the controller mid-run pauses
// (otherwise the zombies keep going with nobody playing).
let padWasConnected = false;
function activeMenu() {
  if (noticesMenu.isOpen) return noticesMenu;
  if (controlsMenu.isOpen) return controlsMenu;
  if (settingsMenu.isOpen) return settingsMenu;
  return screens.current ? screens : null;
}

document.addEventListener('keydown', event => {
  if (!menuKey(event, activeMenu())) return;
  input.device = 'keyboard';
  document.body.classList.add('menu-keys');
});
document.addEventListener('pointermove', () => document.body.classList.remove('menu-keys'));

function handleControllerMenus() {
  const menu = activeMenu();
  if (menu && menu !== screens) return menu.padNav(input);
  if (padWasConnected && !gamepad.connected && game.padPlaying && !game.over) pauseRun();
  padWasConnected = gamepad.connected;

  if (screens.current) {
    screens.padNav(input);
  } else if (game.running && !game.over && input.consumeAction('pause')) {
    pauseRun();
  }
}

let padWasPressed = false;
function update(dt: number) {
  gamepad.poll();
  const padPressed = Boolean(gamepad.pad?.buttons.some((b) => b.pressed));
  if (padPressed && !padWasPressed && !sound.ready) sound.unlock();
  padWasPressed = padPressed;
  setPromptDevice(promptDevice()); // (on a change: every menu's hint line and <body data-input> follow the device used last)
  haptics.update();
  handleControllerMenus();
  g.update(dt);
}

const stickRate = { yaw: 0, pitch: 0 };

// Start of every frame, before the ticks: turn the view by this frame's mouse and stick input,
// so shots and movement in this frame's ticks use where you're looking NOW (a flick-and-click
// fires where the crosshair ended up, not one frame behind).
function applyLookInput(frameTime: number) {
  const { dx, dy } = input.consumeMouse();
  if (!game.running) return;
  player.applyLook(dx, dy);
  // Controller look, slowed by aim assist when the crosshair is on a zombie.
  gamepad.poll(); // fresh stick values for this frame (button presses are tracked on edges, so polling twice is safe)
  gamepad.lookRate(frameTime, stickRate);
  const slow = aimAssist.slowdown;
  player.applyStickLook(stickRate.yaw * frameTime * slow, stickRate.pitch * frameTime * slow);
}

// FPS counter: average over a quarter of a second so the number is readable.
const fpsMeter = { frames: 0, time: 0 };
let activeScoreId: string | null = null; // current boss / Last Call track id while the run is on
let titleMusicOn = false; // Title theme playing during the main menu flyover

// Scratch containers reused every render frame to avoid per-frame object/array churn in HUD updates.
const attachmentSlotEntries = Object.entries(upgrades.attachmentSlots);
const upgradeSlotsScratch = attachmentSlotEntries.map(([, def]) => ({ name: def.name, fitted: false }));
const upgradeBuildScratch: { color: number; accent: number | null; label: string } = { color: 0xffffff, accent: null, label: '' };
const upgradeRowScratch: { renewals: number; build: typeof upgradeBuildScratch | null; slots: typeof upgradeSlotsScratch } = {
  renewals: 0, build: null, slots: upgradeSlotsScratch,
};
const powerUpsScratch: IncentiveHudStatus = { pickup: null, effects: undefined };
const menuLabelsScratch: { confirm: string | undefined; back: string | undefined; move: string | undefined; switch: string | undefined } = { confirm: '', back: '', move: '', switch: '' };
const pocketsKeysScratch: { lethal: string | undefined; tactical: string | undefined } = { lethal: '', tactical: '' };
const emptyClosingMarkers = {};
const stragglersScratch: Array<{ x: number; z: number; floor: number }> = [];
const heartColorsById = gunStyle.heart.colors as Record<string, number | undefined>;
const isPriceCategory = (kind: string): kind is PriceCategory => (PRICE_CATEGORIES as readonly string[]).includes(kind);

function render(alpha: number, frameTime: number) {
  if (debugPanel) debugPanel.update(frameTime);
  fpsMeter.frames++;
  fpsMeter.time += frameTime;
  if (fpsMeter.time >= 0.25) {
    hud.setFps(Math.round(fpsMeter.frames / fpsMeter.time));
    fpsMeter.frames = 0;
    fpsMeter.time = 0;
  }

  // Zombie sounds follow their zombies, and turn as you turn (audio/sound.js, placed by game/soundStage.ts).
  sound.updateSpatial();
  // (Before the title's early return, so both go quiet and dark when a run is left for the title.)
  vanLights.update(frameTime, { ready: g.closing.readyToLeave && !game.won && !game.over, won: game.won && !game.over, listener: camera.position });
  bossRushShow?.update(frameTime);
  // Boss, Last Call & Boss Rush scores: per-boss themes (R1-R6), Overtime anthem (R7+), Breaking-Dawn Victory,
  // and Intermission prep groove. Fade out under a pause menu, and stay alive on the Boss Rush Victory receipt.
  const wantedScore = selectScoreTrack({
    mode: game.mode,
    running: game.running,
    over: game.over,
    won: game.won,
    winPending: game.winPending,
    victoryScreen: screens.current === 'results',
    round: g.rounds.round,
    victoryRound: g.rules.victoryRound ?? bossRush.rules.victoryRound,
    activeBossId: g.bosses.active?.type.id ?? null,
    inBreak: g.rounds.inBreak,
    inOpening: bossRushShow?.inOpening,
    inEntranceLead: g.bosses.inEntranceLead,
    finaleStage: bossRushShow?.finaleStage as FinaleStage | undefined,
  });
  const wantedScoreId = wantedScore?.trackId ?? null;
  if (wantedScoreId !== activeScoreId) {
    const prevScoreId = activeScoreId;
    activeScoreId = wantedScoreId;
    if (wantedScore) sound.playScore(wantedScore.trackId, { synthFallback: wantedScore.synthFallback });
    else {
      const wasFinale = prevScoreId === 'lastCall';
      const bossRushResolve = game.mode === 'bossRush'
        && isCombatScore(prevScoreId)
        && !game.winPending
        && game.running
        && !game.over
        && g.bosses.actives.length === 0;
      sound.stopScore({ resolve: (wasFinale && g.closing.lastCustomerDefeated) || bossRushResolve });
    }
  }

  const titleOn = screens.showsFlyover && !benchmark.active;
  if (titleOn !== titleMusicOn) {
    titleMusicOn = titleOn;
    if (titleOn) sound.playTitleMusic();
    else sound.stopTitleMusic();
  }
  const showAudioUnlock = titleOn && !sound.ready && audio.masterVolume > 0 && audio.musicVolume > 0;
  audioUnlockPill.classList.toggle('hidden', !showAudioUnlock);

  if (benchmark.active) {
    benchmark.frame(frameTime); // (it owns the camera and the draw until its route is done)
    return;
  }

  if (screens.showsFlyover) {
    renderTitle(frameTime);
    locker.render(frameTime);
    guideScreen.render(frameTime);
    return;
  }

  // While paused nothing ticks, so interpolating between the last two ticks would make things
  // twitch: show the latest tick instead. Visual time keeps flowing after death (the world goes
  // on around the death camera) but stops while paused.
  const paused = !game.running && !death.summary;
  if (paused) alpha = 1;
  const visualTime = paused ? 0 : frameTime;

  // ADS zoom + sprint FOV kick: narrow the world camera's FOV on ADS, widen slightly when sprinting.
  const aimAmount = gun.aim.renderAmount(alpha);
  const baseFov = feel.camera.fov * (1 + ((gun.weapon.def.ads?.fovMultiplier ?? 1) - 1) * aimAmount);
  // A scoped gun's eyepiece (weapons/scope.js): fills the view as it aims in; once it covers everything the gun model is not drawn.
  const scoped = (game.over || game.menu) ? 0 : scopeOverlay(gun.weapon.def.scope, aimAmount);
  hud.setScope(scoped, gun.weapon.def.scope?.look);
  const speedAmount = game.over ? 0 : player.sprintAmount * (1 - aimAmount);
  const fov = baseFov + (atmosphere.postProcessing?.sprintFovDegrees ?? 5.5) * speedAmount;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  player.lookScale = feel.ads.sensitivityFollowsZoom ? baseFov / feel.camera.fov : 1; // used by next frame's look

  player.syncCamera(alpha);
  lightPool.update(camera.position, frameTime);
  if (death.summary) applyDeathCamera(alpha);
  body.root.visible = !death.summary;
  body.update(visualTime, player, alpha);
  if (activeStragglerZombies.length) {
    stragglerPulseTime += visualTime;
    setStragglerPulse(stragglerPulseTime);
  }
  zombies.render(visualTime, alpha);
  g.contactShadows.update(zombies.zombies, alpha);
  effects.update(visualTime);
  ballView.update(alpha); // the Tennis Ball Launcher's balls in the air
  rungUpView.update(visualTime);
  const scanning = !game.over && gun.def?.scanLine ? gun.weapon.chargeProgress : 0; // (the Barcode Scanner's scan, 0..1)
  scanLine.update({ progress: scanning, player, colliders: g.colliders, shootables: g.shootables, viewmodel, time: performance.now() / 1000 });
  lootView.update(visualTime);
  rocketView.update(alpha, visualTime); // the Bottle Rocket Bazooka
  throwableView.update(alpha, visualTime);
  kioskSpectacle.update(visualTime, performance.now() / 1000);
  viewmodel.update(visualTime, camera, {
    weapon: gun.weapon,
    shownDef: gun.shownDef, // mid-switch: the old gun while it drops away
    switchLower: gun.switchLower,
    aimAmount,
    meleeProgress: melee.progress,
    meleeReverse: melee.reverseSwing,
    meleeContact: !!melee.lastStrike,
    throwBusy: g.equipment.isBusy,
    player,
    inspectProgress: gun.inspectProgress,
  });

  // Crosshair gap in pixels = where the spread cone's edge lands on screen at the current FOV.
  const halfSpread = gun.spreadDegreesForDisplay(aimAmount) * DEG_TO_RAD;
  const gapPx = (Math.tan(halfSpread) / Math.tan((fov * DEG_TO_RAD) / 2)) * (window.innerHeight / 2);
  hud.setCrosshair(gapPx, aimAmount);
  hud.setCharge(scanning); // the ring round the crosshair fills with the scan

  hud.setHealth(health.fraction, health.regenWaitFraction);
  hud.setArmour(game.over ? 0 : health.armour.length);
  hud.setHurt(health.overlay);
  damageIndicators.flush();
  hud.setSpeedLines(game.over ? 0 : player.sprintAmount * feel.sprintFx.speedLinesOpacity);
  hud.setSprint(player.sprintFraction, player.sprintExhausted, player.isSprinting);
  {
    // The carried gun not in hand: its button is slot 1 / slot 2 on a keyboard, the swap button on a controller.
    const secondary = gun.inactiveSlot;
    const switchAction = promptDevice() !== 'keyboard' ? 'switchWeapon' : secondary?.index === 0 ? 'weapon1' : 'weapon2';
    hud.setAmmo(gun.weapon, buttonLabel('reload'), secondary, buttonLabel(switchAction));
  }
  hud.setAmmoTier(tierById(tierOf(gun.modsFor(gun.def.id) ?? [])));
  {
    const mods = gun.modsFor(gun.def.id) ?? [];
    const build = buildOf(mods), fitted = attachmentsOf(mods);
    upgradeRowScratch.renewals = renewalsOf(mods);
    if (build) {
      const stuffing = stuffingById(build.stuffing);
      upgradeBuildScratch.color = stuffing?.color ?? 0xffffff;
      upgradeBuildScratch.accent = heartColorsById[build.heart] ?? null;
      upgradeBuildScratch.label = `${qualityById(build.quality)?.name ?? ''} ${stuffing?.name ?? ''}`.trim();
      upgradeRowScratch.build = upgradeBuildScratch;
    } else {
      upgradeRowScratch.build = null;
    }
    for (let i = 0; i < attachmentSlotEntries.length; i++) {
      upgradeSlotsScratch[i].fitted = !!fitted[attachmentSlotEntries[i][0]];
    }
    hud.setUpgradeRow(upgradeRowScratch);
  }
  const prompt = game.over || game.menu ? null : interactions.prompt; // (no shelf ticket behind an open menu)
  // A Flash Sale (or Doorbuster) shows as a SALE mark on the price of whatever it discounted.
  if (prompt) {
    const pid = prompt.pricingId ?? prompt.id;
    if (isPriceCategory(prompt.kind)) {
      prompt.sale = !prompt.owned && pricing.discountOf(prompt.kind, pid) > 0;
      prompt.originalCost = pricing.basePriceOf(prompt.kind, pid);
    } else {
      prompt.sale = false;
      prompt.originalCost = prompt.cost;
    }
  }
  hud.setInteract(prompt, buttonLabel('interact'));
  hud.setFlashSale(game.over ? null : flashSales.active, game.over ? null : flashSales.pending);
  saleTags.update(game.running ? frameTime : 0);
  doorOpenView.update(game.running ? frameTime : 0); // (paused: the light holds)
  if (game.over) {
    hud.setPowerUps(null);
  } else {
    powerUpsScratch.pickup = g.powerUps.pickup;
    powerUpsScratch.effects = g.powerUps.effects;
    hud.setPowerUps(powerUpsScratch);
  }
  hud.setRitual(game.over ? null : ritual?.status ?? null);
  menuLabelsScratch.confirm = buttonLabel('menuConfirm');
  menuLabelsScratch.back = buttonLabel('menuBack');
  menuLabelsScratch.move = buttonLabel('menuMove');
  menuLabelsScratch.switch = buttonLabel('menuSwitch');
  hud.setOrderForm(game.over ? null : ritual?.form ?? null, menuLabelsScratch);
  hud.setFittingRoom(game.over ? null : fittingRooms.find((room) => room.view)?.view ?? null, menuLabelsScratch);
  rangeReadout?.update(game.running && !game.over && g.arena?.inGallery?.(player.position) ? g.arena.gallery?.view ?? null : null); // (debug mode: the test range's gallery)
  benchForm?.update(game.over ? null : g.arena?.armory?.view ?? g.arena?.pen?.form.view ?? null, menuLabelsScratch);
  movementReadout?.update(game.running && !game.over && !game.menu && g.arena?.inHall?.(player.position) ? g.arena.movement?.view ?? null : null);
  hud.setBagDrop(game.over ? null : g.bagDrops.status);
  const objectiveArea = ui.startObjective.until;
  // The line under the round box: the shutter until the Hallway is owned, then (Directed only) Closing Time's next step.
  const shutterShut = g.map.zones[objectiveArea]?.open === false;
  const activeArena = game.arena ? arenaById(game.arena) : null;
  hud.setObjective(game.over ? null
    : game.mode === 'bossRush' ? bossRush.hud.subtitle(rounds.round, g.rules.victoryRound ?? bossRush.rules.victoryRound, g.rules.displayVictoryRound ?? bossRush.rules.displayVictoryRound)
    : activeArena ? `${activeArena.name} · ${arenaConfig.sealed}` // (arena survival: the exits stay shut all run)
    : shutterShut ? ui.startObjective.text.replace('{price}', g.pricing.priceOf('door', objectiveArea).toLocaleString('en-US'))
      : game.showClosingGuidance ? g.closing.nextStep : null);
  hud.setClosing(
    game.showClosingGuidance ? g.closing.checklist : null,
    game.showClosingGuidance && !game.over ? g.closing.markers : emptyClosingMarkers,
  );
  hud.setOvertime(game.won && !game.winPending && !game.over);
  hud.setClawMachine?.(game.over ? null : clawMachine?.status ?? null, game.running ? frameTime : 0); // (its banner's clock stops while paused)
  pocketsKeysScratch.lethal = buttonLabel('lethal');
  pocketsKeysScratch.tactical = buttonLabel('tactical');
  hud.setPockets(game.over ? null : g.equipment.status, pocketsKeysScratch);
  hud.setVaultPrompt(game.running && !game.over && g.vaultPromptVisible, buttonLabel('jump'));
  hud.setPoints(wallet.points);
  hud.setRoundFlashing(rounds.inBreak && rounds.round > 1); // counter blinks in the break between rounds
  hud.setOccupancy?.(rounds.remainingInWave, rounds.inBreak);
  const clockInPrompt = game.over || game.menu ? null : g.clockIn.prompt; // the shopping window: hold to call the next round
  hud.setClockIn?.(clockInPrompt, clockInPrompt && buttonLabel(clockInPrompt.action));
  sound.setTapeWear(tapeWear(rounds.round, look.runtime.horror !== false)); // (the radio wears out with the later rounds)
  {
    const active = game.running && !game.over && !game.menu;
    if (!minimapPlan || minimapMap !== g.map || minimapArena !== g.map.arena) {
      minimapPlan = buildMinimapPlan(g.map, g.colliders);
      minimapMap = g.map;
      minimapArena = g.map.arena;
    }
    stragglersScratch.length = 0;
    if (active && minimapPlan && activeStragglerZombies.length) {
      for (let i = 0; i < activeStragglerZombies.length; i++) {
        const z = activeStragglerZombies[i];
        if (z.isAlive) stragglersScratch.push({ x: z.position.x, z: z.position.z, floor: minimapPlan.floorAt(z.position.y + 0.1) });
      }
    }
    minimap.update({
      plan: minimapPlan, active, held: input.actionDown('minimap'), dt: frameTime, guidance: game.showClosingGuidance,
      state: active && minimapPlan ? minimapState(minimapPlan, g, { guidance: game.showClosingGuidance }) : null,
      stragglers: stragglersScratch,
    });
  }

  // Render world + viewmodel through HDR post-processing (UnrealBloom + lens vignette/aberration + ACES tone mapping).
  roomCulling.update(cullingOn);
  detailCulling.update(camera); // (Graphics > Small detail: fx/detailCulling.js)
  shaderWarmup?.update(); // (before the draw: it draws into one pixel of the same target)
  if (shaderWarmup?.gating) return; // (settings switch compiling off-thread: keep the last clean frame instead of stalling)
  postProcessing.render({ showViewmodel: !death.summary && scoped < 1, speedAmount, grade: gradeAt(frameTime) });
}

// The main menu's backdrop: the camera glides through the mall (map.titleShots), fading through black at each cut.
// The game itself is frozen (nothing ticks without the mouse lock or a controller), and no gun or body is drawn.
function renderTitle(frameTime: number) {
  effects.stepPrepare(4); // build still-mesh impact triangle grids incrementally behind the title screen
  if (firstFrameGate && !firstFrameGate.ready) { // (shaders still compiling: the black fade, the menu, no 3D yet)
    screens.setFade(1);
    return;
  }
  autoGraphics.frame(frameTime);
  const arenaPreview = screens.arenaPreview;
  titleCamera.update(frameTime, arenaPreview ? arenaPreviews[arenaPreview] : null);
  if (camera.fov !== feel.titleScreen.fov) {
    camera.fov = feel.titleScreen.fov;
    camera.updateProjectionMatrix();
  }
  screens.setFade(titleCamera.apply(camera));
  lightPool.update(camera.position, frameTime);
  body.root.visible = false;
  effects.update(frameTime);
  roomCulling.update(cullingOn);
  detailCulling.update(camera); // (Graphics > Small detail: fx/detailCulling.js)
  shaderWarmup?.update();
  if (shaderWarmup?.gating) return; // (settings switch compiling off-thread: keep the last clean frame so Settings stays responsive)
  postProcessing.render({ showViewmodel: false, speedAmount: 0, grade: gradeAt(frameTime) });
}

// Dying: the view drops to the floor and rolls onto its side.
function applyDeathCamera(alpha: number) {
  const d = feel.death;
  const raw = Math.min(1, (death.timer + alpha / feel.simulation.tickRate) / d.cameraSeconds);
  const t = raw * raw * (3 - 2 * raw);
  const floorY = player.position.y + d.cameraHeight;
  camera.position.y += (floorY - camera.position.y) * t;
  camera.rotation.set(
    camera.rotation.x + (d.endPitch - camera.rotation.x) * t,
    camera.rotation.y,
    d.rollRadians * t,
  );
}

// Let the browser paint the sign before flipping it, even on a cached launch.
const bootSplash = document.getElementById('boot-splash');
if (bootSplash) {
  requestAnimationFrame(() => {
    bootSplash.classList.add('opening');
    bootSplash.addEventListener('animationend', (event) => {
      if (event.target === bootSplash) bootSplash.remove();
    });
    setTimeout(() => bootSplash.remove(), 1400);
  });
}

// Autoplay cue: shown on the title screen only while the browser holds Web Audio suspended before the first gesture.
const audioUnlockPill = document.createElement('button');
audioUnlockPill.type = 'button';
audioUnlockPill.className = 'audio-unlock-pill hidden';
audioUnlockPill.setAttribute('aria-label', 'Enable sound');
audioUnlockPill.innerHTML = '<strong>SOUND PAUSED</strong><span>Click or press any key</span>';
audioUnlockPill.addEventListener('click', () => sound.unlock());
document.body.appendChild(audioUnlockPill);

const loop = startLoop({
  tickRate: feel.simulation.tickRate,
  maxFrameTime: feel.simulation.maxFrameTime,
  beforeUpdate: applyLookInput,
  update,
  render,
});

// Idle saver (core/idleSaver.ts, config/idle.ts): while nobody is playing (title, pause and results screens) the game pauses
// rendering, dims the canvas and suspends its audio. Never during a live run, a benchmark, or the first launch's graphics
// measurement (unless that window is hidden, when the measurement is skipping frames anyway).
// The standby overlay is pure CSS (ui/menus.css): no animation frames are drawn while the loop is paused.
const idleOverlay = document.createElement('div');
idleOverlay.className = 'idle-standby';
idleOverlay.setAttribute('aria-hidden', 'true');
idleOverlay.innerHTML = '<div class="idle-vignette"></div><div class="idle-pill"><strong>STANDBY</strong><span>Any input to resume</span></div>';
document.body.appendChild(idleOverlay);
const idleSaver = createIdleSaver({
  loop, sound,
  eligible: () => !game.running && !benchmark.active
    && (autoGraphics.done || !(document.visibilityState === 'visible' && document.hasFocus())),
  onStageChange: (stage, reason) => {
    document.body.classList.toggle('idle-unfocused', stage === 'unfocused');
    document.body.dataset.unfocusReason = reason ?? '';
  },
});

if (debugOn && debug.exposeToWindow) {
  window.__mall = {
    THREE, scene, camera, renderer, postProcessing, map, world: map, colliders: g.colliders, arena: g.arena, player, stats: g.stats, input, game,
    hud, gun, effects, viewmodel, shootables: g.shootables, body, zombies, health, melee, runStats: g.runStats, death, resetRun,
    gamepad, aimAssist, wallet, rounds, sound, interactions, g, screens, locker, skinSave, titleCamera, roomCulling,
    weapons, // the gun configs (gun.give(__mall.weapons.stargazer) hands over a claw-only gun in a browser check)
    menus: { play, pauseRun, freshRun, goToTitle }, // the menu flow, for testing
    benchmark: runBenchmark, // await __mall.benchmark() -> the report (title or pause screen)
    settings, lightPool, loop, idleSaver, // (settings.set(id, value) as the menu would; the light pool)
    vanLights, // (Skylar's van: update / start, fx/vanLights.js)
    shaderWarmup, // (.state 'compiling' | 'drawing' | 'done', .left, .kept: fx/shaderWarmup.js)
    firstFrameGate, // (.ready: the title's shaders are compiled and it draws; null with ?nowarmup)
    doorOpenView, // (a bought door's dust and light spill: .active = glow slots lit, fx/doorOpenView.js)
    // Map objects that were moved although their matrix is frozen (they need a userData.dynamic parent): expect [].
    movedWhileFrozen: () => movedWhileFrozen(map.group),
  };
  // Advance the real game loop by `ticks` fixed steps and draw one frame. For automated
  // testing when the browser isn't animating (e.g. a hidden tab). Pair with game.forceRun.
  window.__mall.step = (ticks = 1) => {
    const dt = 1 / feel.simulation.tickRate;
    applyLookInput(dt);
    for (let i = 0; i < ticks; i++) update(dt);
    render(1, dt);
  };
}
