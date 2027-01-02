// =============================================================================
// PLAYER SETTINGS (the options menu)
// One entry per setting. The menu (ui/settingsMenu.js) and the saving/loading
// (game/settings.ts) are built from this list, so adding a setting = adding one
// entry here. Nothing else needs touching.
//
// Entry fields:
//   id        unique key, also the name it's saved under
//   tab       which tab it appears on (must be in `settingsTabs`); null = not in the menu: a remembered choice
//             (the run mode), which no preset sets and "Reset everything" leaves alone
//   label     shown in the menu
//   type      'toggle' | 'slider' | 'select'
//   default   the starting value (usually read from the other config files)
//   min/max/step  (slider)    options: [{ value, label }] (select)
//   format(v) (optional) how the value is shown, e.g. '75°'
//   apply(v, ctx)  changes the game. `ctx` = { renderer, sound, hud }. Runs on load and on every change.
//   cost      (Graphics settings) how much it costs to run: 'low' | 'medium' | 'high' (shown as a tag in the menu)
//
// PRESETS (settingPresets, below): one-click buttons at the top of a tab that set several settings at once
// (e.g. Graphics: Potato / Low / Medium / High). They are not settings themselves (nothing extra is saved).
//
// GRAPHICS: every visual feature that costs performance is one entry on the Graphics tab, with its `cost`, and each
// Graphics preset sets all of them. A new effect (neon glow, reflections, fog, clutter...) = one entry here + its value
// in every Graphics preset (tests/settingsPresets.test.js checks no Graphics setting is left out of a preset).
//
// Most settings simply write into the same config objects the game already reads
// every frame (feel, controls, audio), so changes show up immediately.
// =============================================================================

import { feel } from './feel.ts';
import { audio } from './audio.js';
import { haptics } from './haptics.ts';
import { gamepad, aimAssist } from './controls.ts';
import { atmosphere } from './environment.js';
import { look } from './look.js';
import { bossComfort } from './bosses.ts';
import { idle } from './idle.ts';
import { closingTime } from './closingTime.ts';
import { spatialAudio } from './spatialAudio.ts';
import type { SpatialAudioMode, SpatialAudioQuality } from './spatialAudio.ts';
import { arenas } from './arenas.ts';
import type { FeelBloodMode } from './feel.ts';
import type { SettingDefinition, SettingsContext, SettingValue } from '../game/settings.ts';

export type { SettingDefinition, SettingsContext };

export const settingsTabs: string[] = ['Graphics', 'Audio', 'Mouse & keyboard', 'Controller', 'Gameplay', 'Interface', 'Comfort'];

export interface MenuFeelConfig {
  confirmSeconds: number;
  receiptGuardSeconds: number;
}

// receiptGuardSeconds: the receipt comes up by itself with its first button focused; for this long a key or controller press
// does nothing (a jump still being tapped must not Play again, or Clock out for good). A mouse click always counts.
export const menuFeel: MenuFeelConfig = { confirmSeconds: 3, receiptGuardSeconds: 0.8 };

// The config values as shipped. "Multiplier" settings scale these, so reset always returns to them.
const base = {
  mouseSensitivity: feel.look.mouseSensitivity,
  yawSpeed: gamepad.yawDegreesPerSecond,
  pitchSpeed: gamepad.pitchDegreesPerSecond,
  walkBob: feel.sprintFx.walkBobHeight,
  sprintBob: feel.sprintFx.sprintBobHeight,
  sprintRoll: feel.sprintFx.sprintBobRollDegrees,
  speedLines: feel.sprintFx.speedLinesOpacity,
};

const percent = (v: number): string => `${Math.round(v * 100)}%`;
const times = (v: number): string => `${v.toFixed(2)}x`;
// Render scale is a pixel ratio (kept compatible with saved settings). Show its actual
// relationship to the display, rather than calling one CSS pixel "100%" on every monitor.
export const displayPixelRatio = (): number => (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
export const nativeRenderRatio = (): number => Math.min(displayPixelRatio(), 2);
const nativeRatio = nativeRenderRatio();

export const settingDefs: SettingDefinition[] = [
  // ---- Graphics (was Video) ----
  {
    id: 'renderScale', section: 'Display', tab: 'Graphics', label: 'Render resolution', type: 'slider',
    hint: 'Lower the 3D resolution to improve performance. Menus stay sharp.',
    min: 0.5, max: 2, step: 0.05, default: nativeRatio, cost: 'high', deferApply: true,
    format: (v: number) => `${percent(v / displayPixelRatio())} native`,
    apply: (v: number, ctx: SettingsContext) => ctx.renderer.setPixelRatio(v),
  },
  {
    id: 'fov', tab: 'Graphics', label: 'Field of view', type: 'slider',
    hint: 'A wider field of view shows more of the mall at the edges of the screen.',
    min: 60, max: 110, step: 1, default: feel.camera.fov,
    format: (v: number) => `${v}°`,
    apply: (v: number) => { feel.camera.fov = v; }, // render() reads this every frame (ADS zoom scales from it)
  },
  {
    // The VHS tape look (fx/postProcessing.js VhsShader): a style choice, so no cost tag and no preset changes it.
    // One cheap full-screen pass; with Visual effects Off it still shows (that frame is drawn like Low).
    id: 'vhsFilter', section: 'Screen effects & stats', tab: 'Graphics', label: 'VHS filter', type: 'select', default: 'off',
    hint: 'Choose how strongly the picture resembles an old videotape.',
    options: [
      { value: 'off', label: 'Off' },
      { value: 'subtle', label: 'Subtle' },
      { value: 'full', label: 'Full' },
    ],
    apply: (v: string) => { look.runtime.vhs = v; },
  },
  {
    id: 'showFps', tab: 'Graphics', label: 'FPS counter', type: 'toggle', default: false,
    hint: 'Show frames per second during play.',
    apply: (v: boolean, ctx: SettingsContext) => ctx.hud.setFpsVisible(v),
  },

  {
    id: 'visualEffects', section: 'Lighting & effects', tab: 'Graphics', advanced: true, label: 'Visual effects', type: 'select', default: 'high', cost: 'high',
    options: [
      { value: 'high', label: 'High' }, // bloom glow, lens vignette / colour fringing, smooth edges
      { value: 'low', label: 'Low' }, // no bloom or lens, no anti-aliasing
      { value: 'off', label: 'Off' }, // drawn straight to the screen: the fastest
    ],
    apply: (v: string, ctx: SettingsContext) => ctx.postProcessing?.setQuality?.(v),
  },
  {
    id: 'ambientEffects', tab: 'Graphics', advanced: true, label: 'Dust and flickering lights', type: 'toggle', default: true, cost: 'medium',
    apply: (v: boolean) => { atmosphere.ambient.enabled = v; },
  },
  {
    // Real lamps cost on every lit surface. Below 'All', a few real lights follow you round the map's lamps (fx/lightPool.js).
    id: 'lampCount', tab: 'Graphics', advanced: true, label: 'Lamps', type: 'select', default: 'all', cost: 'high',
    options: [
      { value: 'all', label: 'All' },
      { value: 8, label: '8 nearest' },
      { value: 6, label: '6 nearest' },
      { value: 4, label: '4 nearest' },
    ],
    apply: (v: string | number, ctx: SettingsContext) => ctx.lightPool?.setSize?.(v),
  },
  {
    // Neon halos and the soft painted light under signs and trim (maps/mall/hallwayLook.js reads it every tick).
    id: 'neonGlow', tab: 'Graphics', advanced: true, label: 'Neon glow', type: 'toggle', default: true, cost: 'medium',
    apply: (v: boolean) => { look.runtime.neonGlow = v; },
  },
  {
    // Zone lighting: each area's colour grade (dark, sickly back of house; fx/zoneGrading.js). One cheap full-screen pass.
    id: 'zoneGrading', tab: 'Graphics', advanced: true, label: 'Zone lighting', type: 'toggle', default: true, cost: 'low',
    apply: (v: boolean) => { look.runtime.zoneGrading = v; },
  },
  {
    // Scattered trash, receipts, puddles... (world/scatter.js; read every tick).
    id: 'clutter', section: 'World detail', tab: 'Graphics', advanced: true, label: 'Clutter', type: 'select', default: 'full', cost: 'medium',
    options: [
      { value: 'full', label: 'Full' },
      { value: 'some', label: 'Some' },
      { value: 'none', label: 'None' },
    ],
    apply: (v: string) => { look.runtime.clutter = v; },
  },
  {
    // Small signs, posters and labels hidden beyond a distance (fx/detailCulling.js): each is its own draw call, which is
    // what weak computers choke on. Read every frame.
    id: 'detailDistance', tab: 'Graphics', advanced: true, label: 'Small detail', type: 'select', default: 'all', cost: 'medium',
    options: [
      { value: 'all', label: 'Everywhere' },
      { value: 'near', label: 'Near (22 m)' },
      { value: 'close', label: 'Close (14 m)' },
    ],
    apply: (v: string) => { look.runtime.detailDistance = v; },
  },
  {
    // Small objects (signs, neon letters, racks, carts, props) not drawn beyond a distance (fx/roomCulling.js, config/look.js
    // propDistance): the mall's long views are mostly these, one draw call each. Read every frame.
    id: 'propDistance', tab: 'Graphics', advanced: true, label: 'Far objects', type: 'select', default: 'all', cost: 'medium',
    options: [
      { value: 'all', label: 'Everywhere' },
      { value: 'near', label: 'Near (30 m)' },
      { value: 'close', label: 'Close (20 m)' },
    ],
    apply: (v: string) => { look.runtime.propDistance = v; },
  },

  // ---- Controls (Mouse, Controller, and input toggles) ----
  {
    id: 'mouseSensitivity', section: 'Mouse look', tab: 'Mouse & keyboard', label: 'Mouse sensitivity', type: 'slider',
    hint: 'Adjust how quickly the camera turns with the mouse.',
    min: 0.2, max: 3, step: 0.05, default: 1, format: times,
    apply: (v: number) => { feel.look.mouseSensitivity = base.mouseSensitivity * v; },
  },
  {
    id: 'mouseInvertY', tab: 'Mouse & keyboard', label: 'Invert Y axis (mouse)', type: 'toggle', default: feel.look.invertY,
    apply: (v: boolean) => { feel.look.invertY = v; },
  },
  {
    id: 'adsSensitivityScales', tab: 'Mouse & keyboard', label: 'Slower mouse when zoomed in', type: 'toggle',
    default: feel.ads.sensitivityFollowsZoom,
    apply: (v: boolean) => { feel.ads.sensitivityFollowsZoom = v; },
  },
  {
    id: 'padLookSpeed', section: 'Look & aim', tab: 'Controller', label: 'Controller look speed', type: 'slider',
    min: 0.5, max: 2, step: 0.05, default: 1, format: times,
    apply: (v: number) => {
      gamepad.yawDegreesPerSecond = base.yawSpeed * v;
      gamepad.pitchDegreesPerSecond = base.pitchSpeed * v;
    },
  },
  {
    id: 'padInvertY', tab: 'Controller', label: 'Invert Y axis (controller)', type: 'toggle', default: gamepad.invertY,
    apply: (v: boolean) => { gamepad.invertY = v; },
  },
  {
    id: 'padDeadzone', tab: 'Controller', label: 'Look stick deadzone', type: 'slider',
    hint: 'Increase this if the camera moves while the look stick is centred.',
    min: 0.02, max: 0.4, step: 0.01, default: gamepad.lookDeadzone, format: percent,
    apply: (v: number) => { gamepad.lookDeadzone = v; },
  },
  {
    id: 'aimAssist', tab: 'Controller', label: 'Aim assist strength', type: 'slider',
    min: 0, max: 1.5, step: 0.05, default: aimAssist.strength, format: percent,
    apply: (v: number) => { aimAssist.strength = v; },
  },
  {
    id: 'padVibration', section: 'Feedback', tab: 'Controller', label: 'Controller vibration', type: 'slider',
    min: 0, max: 1, step: 0.05, default: haptics.strength, format: percent,
    apply: (v: number, ctx: SettingsContext) => { haptics.strength = v; ctx.haptics?.setStrength?.(v); },
  },
  {
    id: 'toggleSprint', section: 'Hold or toggle', tab: 'Gameplay', label: 'Toggle sprint', type: 'toggle', default: false,
    hint: 'Press sprint once to run until you stop moving or fire.',
    apply: (v: boolean) => { feel.sprint.toggle = v; },
  },
  {
    id: 'toggleCrouch', tab: 'Gameplay', label: 'Toggle crouch', type: 'toggle', default: false,
    hint: 'Press crouch once to crouch; press again or jump to stand.',
    apply: (v: boolean) => { feel.crouch.toggle = v; },
  },
  {
    id: 'toggleAds', tab: 'Gameplay', label: 'Toggle aim down sights', type: 'toggle', default: false,
    hint: 'Press aim once to zoom; press again or sprint to lower weapon.',
    apply: (v: boolean) => { feel.ads.toggle = v; },
  },

  // ---- Audio ----
  {
    id: 'masterVolume', section: 'Volume', tab: 'Audio', label: 'Master volume', type: 'slider',
    hint: 'Adjust the overall volume of the game.',
    min: 0, max: 1, step: 0.05, default: audio.masterVolume, format: percent,
    apply: (v: number, ctx: SettingsContext) => {
      audio.masterVolume = v;
      ctx.sound.setMasterVolume(v);
    },
  },
  {
    id: 'ambienceVolume', tab: 'Audio', label: 'Mall ambience', type: 'slider',
    min: 0, max: 1, step: 0.05, default: audio.ambienceVolume, format: percent,
    apply: (v: number) => { audio.ambienceVolume = v; },
  },

  {
    id: 'musicVolume', tab: 'Audio', label: 'Background music', type: 'slider',
    min: 0, max: 1, step: 0.05, default: audio.musicVolume, format: percent,
    apply: (v: number, ctx: SettingsContext) => { audio.musicVolume = v; ctx.sound.setMusicVolume?.(v); },
  },
  {
    id: 'soundtrack', section: 'Music & announcements', tab: 'Audio', label: 'Soundtrack', type: 'select', default: audio.soundtrack,
    options: [
      { value: 'studio', label: 'Studio' },
      { value: 'synth', label: 'Classic synth' },
    ],
    hint: 'Studio: generated soundtrack and recorded CC0 sound effects. Classic synth: the original procedural music and synthesized SFX.',
    apply: (v: string, ctx: SettingsContext) => { audio.soundtrack = v; ctx.sound?.setSoundtrack?.(v); },
  },
  {
    id: 'paVoice', tab: 'Audio', label: 'PA voice', type: 'select', default: audio.paVoice,
    options: [
      { value: 'full', label: 'Full' },
      { value: 'minimal', label: 'Minimal' },
      { value: 'off', label: 'Off' },
    ],
    hint: 'Full: every recorded mall announcement. Minimal: run openers, bosses, Closing Time, new enemy intros, and Second Chance. Off: PA chime only.',
    apply: (v: string | boolean, ctx: SettingsContext) => {
      const mode = v === true ? 'full' : v === false ? 'off' : v;
      audio.paVoice = mode;
      ctx.sound?.setPaVoice?.(mode);
    },
  },
  {
    // Where zombie sounds come from (config/spatialAudio.ts mode; audio/sound.js panners). Headphones: HRTF, so behind, above
    // and below are clear. Speakers: plain left/right panning, with a darker sound from behind.
    id: 'spatialMode', section: 'Spatial audio', tab: 'Audio', label: '3D sound', type: 'select', default: spatialAudio.mode,
    options: [
      { value: 'headphones', label: 'Headphones (HRTF)' },
      { value: 'speakers', label: 'Speakers (stereo)' },
    ],
    hint: 'Headphones: hear zombies behind you, upstairs and to each side. Speakers: plain left and right. Zombie sound voices on Fewer always uses Speakers.',
    apply: (v: SpatialAudioMode, ctx: SettingsContext) => { spatialAudio.mode = v; ctx.sound?.setSpatial?.(); },
  },
  {
    id: 'roomEcho', tab: 'Audio', label: 'Room echo', type: 'toggle', default: audio.reverb.enabled,
    hint: 'Shots ring around the big halls and stay tight in the corridors. Turn it off to save a little effort on a slow computer.',
    apply: (v: boolean, ctx: SettingsContext) => { audio.reverb.enabled = v; ctx.sound.setReverbEnabled?.(v); },
  },

  {
    // Zombie sounds placed in 3D (config/spatialAudio.ts quality). Fewer: plain stereo panning whatever Settings > Audio > 3D
    // sound says, half the voices and no extra rooms (the horde's crowd bed covers the rest). The Potato preset picks it.
    id: 'soundVoices', tab: 'Audio', label: 'Zombie sound voices', type: 'select', default: spatialAudio.quality, cost: 'medium',
    hint: 'The Potato graphics preset uses fewer voices and stereo sound. Other presets restore full 3D support.',
    options: [
      { value: 'full', label: `Full (${spatialAudio.voices.full}, 3D)` },
      { value: 'fewer', label: `Fewer (${spatialAudio.voices.fewer}, stereo only)` },
    ],
    apply: (v: SpatialAudioQuality, ctx: SettingsContext) => { spatialAudio.quality = v; ctx.sound?.setSpatial?.(); },
  },

  // ---- Interface and comfort ----
  {
    id: 'uiScale', section: 'Sizing', tab: 'Interface', label: 'UI scale', type: 'slider',
    min: 0.85, max: 1.35, step: 0.05, default: 1, format: percent,
    hint: 'Size of menus and HUD panels. Independent of 3D render resolution.',
    apply: (v: number, ctx: SettingsContext) => ctx.hud?.setUiScale?.(v),
  },
  {
    id: 'textSize', tab: 'Interface', label: 'Text size', type: 'slider',
    min: 1, max: 1.5, step: 0.05, default: 1, format: percent,
    hint: 'Enlarges readable text; panels wrap and scroll to fit.',
    apply: (v: number, ctx: SettingsContext) => ctx.hud?.setTextSize?.(v),
  },
  {
    id: 'challengeTracker', section: 'HUD', tab: 'Interface', label: 'Challenge tracker', type: 'toggle', default: false,
    hint: 'Shows the challenges you pinned (Employee file › Challenges) under the round counter for a few seconds whenever one moves.',
    apply: (v: boolean, ctx: SettingsContext) => ctx.hud?.setChallengeTrackerEnabled?.(v),
  },
  {
    id: 'incentiveMeter', tab: 'Interface', label: 'Employee of the hour meter', type: 'toggle', default: true,
    hint: 'Shows the drop progress bar under the round counter once incentives unlock.',
    apply: (v: boolean, ctx: SettingsContext) => ctx.hud?.setIncentiveMeterEnabled?.(v),
  },
  {
    // Idle saver (core/idleSaver.ts, config/idle.ts): paused and dimmed after this long with no input. 0 = Off.
    id: 'idleUnfocus', section: 'Power saver', tab: 'Interface', label: 'Unfocus after', type: 'slider',
    hint: 'Pause and dim the game after this long with no input (title, pause and results screens only). Off disables it.',
    min: 0, max: 600, step: 15, default: idle.unfocusSeconds,
    format: (v: number) => {
      if (v <= 0) return 'Off';
      if (v < 60) return `${v} s`;
      const m = Math.floor(v / 60);
      const s = v % 60;
      return s === 0 ? `${m} min` : `${m}m ${s}s`;
    },
    apply: (v: number) => { idle.unfocusSeconds = v; },
  },
  {
    id: 'idleMute', tab: 'Interface', label: 'Mute when unfocused', type: 'toggle', default: idle.muteWhenUnfocused,
    hint: 'Suspend the audio while the game is unfocused.',
    apply: (v: boolean) => { idle.muteWhenUnfocused = v; },
  },
  {
    id: 'dimPhoneFlash', section: 'Flashes & motion', tab: 'Comfort', label: 'Dim instead of phone flashes', type: 'toggle', default: false,
    apply: (v: boolean) => { bossComfort.dimPhoneFlash = v; },
  },
  {
    id: 'headBob', tab: 'Comfort', label: 'Head bob', type: 'slider',
    min: 0, max: 1.5, step: 0.05, default: 1, format: percent,
    apply: (v: number) => {
      feel.sprintFx.walkBobHeight = base.walkBob * v;
      feel.sprintFx.sprintBobHeight = base.sprintBob * v;
      feel.sprintFx.sprintBobRollDegrees = base.sprintRoll * v;
    },
  },
  {
    id: 'speedLines', tab: 'Comfort', label: 'Sprint speed lines', type: 'toggle', default: true,
    apply: (v: boolean) => { feel.sprintFx.speedLinesOpacity = v ? base.speedLines : 0; },
  },
  {
    id: 'splatter', section: 'Visual effects', tab: 'Comfort', label: 'Zombie splatter', type: 'select', default: 'confetti',
    options: [
      { value: 'confetti', label: 'Confetti' },
      { value: 'red', label: 'Red (blood)' },
      { value: 'off', label: 'Off' },
    ],
    apply: (v: FeelBloodMode) => { feel.effects.blood.mode = v; }, // effects read it on every hit
  },
  {
    // The horror layer (game/features/horror.js): lamps and neon die as the rounds climb, power cuts to emergency red.
    // Its flicker stays under 3 flashes a second; Calm turns it off.
    id: 'horrorLighting', tab: 'Comfort', label: 'Horror effects (lighting, displays, eerie sounds)', type: 'toggle', default: true,
    apply: (v: boolean) => { look.runtime.horror = v; },
  },
  {
    // Highlights and pings the last few zombies at the end of a round (game/stragglers.js).
    id: 'stragglerHelper', section: 'Assistance', tab: 'Gameplay', label: 'Last-zombie tracker (outline & minimap ping)', type: 'toggle',
    default: true,
    apply: (v: boolean) => { feel.stragglers.enabled = v; },
  },
  {
    // DEBUG MODE (config/debug.ts, game/debugMode.js): the debug keys and window, and the test range. Read when the game opens, so
    // switching it takes effect next time; a run that uses a debug command is not filed in any record.
    id: 'debugMode', tab: 'Gameplay', advanced: true, label: 'Debug mode',
    hint: 'Cheat keys (the ` key lists them) and the test range (T). Takes effect the next time you open the game. A run that uses a cheat is not recorded.',
    type: 'toggle', default: false,
    apply: () => {},
  },
];

// First launch only (game/autoGraphics.js): measure the title flyover's frame rate for a few seconds, then pick the best
// Graphics preset whose fps floor this computer reaches. tiers: best first; the last one is the fallback.
// ---- Remembered choices (tab null: saved like a setting, never shown in the menu, in no preset) ----
settingDefs.push({
  // The run mode last confirmed on the title's chooser (ui/runStart.js): it is focused there next time.
  id: 'closingMode', tab: null, label: 'Run mode', type: 'select', default: closingTime.modes.default,
  options: closingTime.modes.list.map(({ id, label }) => ({ value: id, label })),
  apply: () => {}, // (the game takes the mode when a run starts, not when the value changes)
});
settingDefs.push({
  // The arena last confirmed on Extra Modes (ui/runStart.js), or 'none' after a Directed / Classic run: the chooser focuses
  // Extra Modes and that arena next time.
  id: 'arenaChoice', tab: null, label: 'Arena', type: 'select', default: 'none',
  options: [{ value: 'none', label: 'None' }, ...arenas.list.map(({ id, name }) => ({ value: id, label: name }))],
  apply: () => {},
});
settingDefs.push({
  // Whether Boss Rush was the mode last confirmed on the chooser (ui/runStart.js).
  id: 'bossRushChoice', tab: null, label: 'Boss Rush', type: 'toggle', default: false,
  apply: () => {},
});
settingDefs.push({
  // The corner minimap, shown or hidden with a tap of the minimap button (ui/minimap.js). Hidden until asked for.
  id: 'minimap', tab: null, label: 'Corner map', type: 'toggle', default: false,
  apply: (v: boolean, ctx: SettingsContext) => ctx.hud?.minimap?.setCornerOn?.(v),
});

export interface AutoGraphicsTierConfig {
  label: string;
  minFps: number;
}

export interface AutoGraphicsConfig {
  measureSeconds: number;
  warmupFrames: number;
  maxFrameSeconds: number;
  tiers: AutoGraphicsTierConfig[];
}

export const autoGraphics: AutoGraphicsConfig = {
  measureSeconds: 3, // seconds of good frames to measure
  warmupFrames: 30, // first frames ignored (shader compiles)
  maxFrameSeconds: 0.25, // a frame longer than this is a hitch / background tab, not a measurement
  tiers: [
    { label: 'High', minFps: 50 },
    { label: 'Medium', minFps: 38 },
    { label: 'Low', minFps: 26 },
    { label: 'Potato', minFps: 0 },
  ],
};

export interface SettingPresetConfig {
  label: string;
  values: Record<string, SettingValue>;
}

export interface SettingPresetsConfig {
  Graphics: SettingPresetConfig[];
  Comfort: SettingPresetConfig[];
}

// One-click presets per tab: { label, values: { settingId: value } } (shown as buttons at the top of that tab).
export const settingPresets: SettingPresetsConfig = {
  Graphics: [
    // Potato / Low are for weak computers (a school laptop): lower resolution, no post-processing, no dust / flickering lights.
    { label: 'Potato', values: { renderScale: Math.max(0.5, nativeRatio * 0.5), visualEffects: 'off', ambientEffects: false, lampCount: 4, neonGlow: false, clutter: 'none', detailDistance: 'close', propDistance: 'close', zoneGrading: false, soundVoices: 'fewer' } },
    { label: 'Low', values: { renderScale: Math.max(0.5, nativeRatio * 0.65), visualEffects: 'off', ambientEffects: false, lampCount: 6, neonGlow: false, clutter: 'some', detailDistance: 'near', propDistance: 'near', zoneGrading: true, soundVoices: 'full' } },
    { label: 'Medium', values: { renderScale: Math.max(0.5, nativeRatio * 0.8), visualEffects: 'low', ambientEffects: true, lampCount: 8, neonGlow: true, clutter: 'some', detailDistance: 'all', propDistance: 'all', zoneGrading: true, soundVoices: 'full' } },
    { label: 'High', values: { renderScale: nativeRatio, visualEffects: 'high', ambientEffects: true, lampCount: 'all', neonGlow: true, clutter: 'full', detailDistance: 'all', propDistance: 'all', zoneGrading: true, soundVoices: 'full' } }, // native, capped at 2x for performance
  ],
  Comfort: [
    { label: 'Calm', values: { headBob: 0, speedLines: false, horrorLighting: false, dimPhoneFlash: true } }, // for motion sickness (and no flicker)
    { label: 'Standard', values: { headBob: 1, speedLines: true, horrorLighting: true, dimPhoneFlash: false } }, // (the toggle controls are a choice, not comfort: no preset changes them)
  ],
};
