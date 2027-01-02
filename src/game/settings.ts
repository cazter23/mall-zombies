// =============================================================================
// SETTINGS STORE
// Holds the current value of every setting in config/settings.ts, saves them in
// the browser (localStorage) and applies them to the game. The menu talks to this.
// =============================================================================

import { settingDefs } from '../config/settings.ts';
import { getDefaultStorage } from '../core/storage.ts';

const STORAGE_KEY = 'mallZombies.settings';

/** A value stored for one setting (toggle, slider, or select option). */
export type SettingValue = string | number | boolean;

/** One option of a select setting. */
export interface SettingOption<Value extends SettingValue = SettingValue> {
  value: Value;
  label: string;
}

/** One setting definition from config/settings.ts, generic over its value type (boolean toggle, number slider, or a select's option values). */
export interface SettingDefinition<Value extends SettingValue = SettingValue> {
  id: string;
  tab: string | null;
  label: string;
  type: string;
  default: Value;
  min?: number;
  max?: number;
  step?: number;
  options?: readonly SettingOption<Value>[];
  format?(value: Value): string;
  apply(value: Value, ctx: SettingsContext): void;
  cost?: string;
  hint?: string;
  section?: string; // Start a new group above this row.
  advanced?: boolean;
  deferApply?: boolean; // Heavy GPU sliders: update readout live on input, commit on release / debounce.
}

/** The browser/game services a setting's apply() can call. */
export interface SettingsContext {
  renderer: { setPixelRatio(ratio: number): void };
  sound: {
    setMasterVolume(volume: number): void;
    setMusicVolume?(volume: number): void;
    setSoundtrack?(mode: string): void;
    setPaVoice?(mode: string): void;
    setSpatial?(): void;
    setReverbEnabled?(enabled: boolean): void;
  };
  hud: {
    setFpsVisible(visible: boolean): void;
    setUiScale?(scale: number): void;
    setTextSize?(size: number): void;
    setChallengeTrackerEnabled?(enabled: boolean): void;
    setIncentiveMeterEnabled?(enabled: boolean): void;
    minimap?: { setCornerOn?(enabled: boolean): void } | null;
  };
  postProcessing?: { setQuality?(quality: string): void } | null;
  lightPool?: { setSize?(size: unknown): void } | null;
  haptics?: { setStrength?(strength: number): void } | null;
}

/** Change listener called with the setting id/value (or null/null on a reset). */
export type SettingsListener = (id: string | null, value: unknown) => void;

/** The settings store returned by createSettings. */
export interface SettingsController {
  defs: readonly SettingDefinition[];
  get(id: string): SettingValue | undefined;
  set(id: string, value: unknown): void;
  setMany?(patch: Readonly<Record<string, unknown>>): void;
  reset(tab?: string | null): void;
  onChange(fn: SettingsListener): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Make a loaded/typed value safe for its setting (wrong type, out of range, unknown option).
function sanitize(def: SettingDefinition, value: unknown): SettingValue {
  if (def.type === 'toggle') return typeof value === 'boolean' ? value : def.default;
  if (def.type === 'slider') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return def.default;
    let clamped = value;
    if (def.min !== undefined) clamped = Math.max(def.min, clamped);
    if (def.max !== undefined) clamped = Math.min(def.max, clamped);
    return clamped;
  }
  if (def.type === 'select') {
    const match = def.options?.find((o) => o.value === value);
    return match ? match.value : def.default;
  }
  return def.default;
}

/** Has this browser saved settings before? (false on the very first launch: game/autoGraphics.js then picks a preset) */
export function hasSavedSettings(): boolean {
  try {
    const store = getDefaultStorage();
    return store ? store.getItem(STORAGE_KEY) !== null : true;
  } catch {
    return true; // no storage: don't guess, keep the defaults
  }
}

/** One saved setting as it was last saved, before the settings are created (debug mode is decided first: game/debugMode.js). */
export function readSavedSetting(id: string): unknown {
  try {
    const parsed: unknown = JSON.parse(getDefaultStorage()?.getItem(STORAGE_KEY) ?? 'null');
    return isRecord(parsed) ? parsed[id] : undefined;
  } catch {
    return undefined; // no storage / corrupt data
  }
}

export function createSettings(ctx: SettingsContext): SettingsController {
  const defs: readonly SettingDefinition[] = settingDefs;
  const values: Record<string, SettingValue> = {};
  const listeners: SettingsListener[] = [];

  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(getDefaultStorage()?.getItem(STORAGE_KEY) ?? 'null');
    saved = isRecord(parsed) ? parsed : {};
  } catch {
    saved = {}; // no storage / corrupt data: just use the defaults
  }

  function save(): void {
    try {
      getDefaultStorage()?.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch {
      /* storage blocked: settings still work for this session */
    }
  }

  function applyOne(def: SettingDefinition): void {
    def.apply(values[def.id], ctx);
  }

  for (const def of defs) {
    values[def.id] = sanitize(def, saved[def.id]);
    applyOne(def);
  }

  return {
    defs,
    get: (id) => values[id],

    set(id, value) {
      const def = defs.find((d) => d.id === id);
      if (!def) return;
      values[id] = sanitize(def, value);
      applyOne(def);
      save();
      for (const fn of listeners) fn(id, values[id]);
    },

    // Apply a preset or multi-setting patch in one pass: skips unchanged values and saves once.
    setMany(patch) {
      let changed = false;
      for (const [id, value] of Object.entries(patch)) {
        const def = defs.find((d) => d.id === id);
        if (!def) continue;
        const next = sanitize(def, value);
        if (next === values[id]) continue;
        values[id] = next;
        applyOne(def);
        changed = true;
      }
      if (!changed) return;
      save();
      for (const fn of listeners) fn(null, null);
    },

    // Put every setting (or just one tab's) back to its default (only re-applying settings that actually differed).
    reset(tab = null) {
      let changed = false;
      for (const def of defs) {
        if (!def.tab || (tab && def.tab !== tab)) continue; // (a remembered choice with no tab is not a menu setting: kept)
        if (values[def.id] === def.default) continue;
        values[def.id] = def.default;
        applyOne(def);
        changed = true;
      }
      if (changed) save();
      for (const fn of listeners) fn(null, null);
    },

    onChange(fn) {
      listeners.push(fn);
    },
  };
}
