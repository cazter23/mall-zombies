// Settings presets (config/settings.ts settingPresets): every preset only sets real settings, to values
// those settings accept (inside a slider's range, one of a select's options, a boolean for a toggle).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/headlessGame.ts'; // (first: it stubs the browser globals settings.js reads)
import { settingDefs, settingPresets, settingsTabs, nativeRenderRatio, type SettingsContext } from '../src/config/settings.ts';
import { createSettings } from '../src/game/settings.ts';

type SettingsTab = (typeof settingsTabs)[number];

test('every preset sets real settings to values they accept', () => {
  for (const [tab, presets] of Object.entries(settingPresets)) {
    assert.ok((settingsTabs as readonly string[]).includes(tab), `${tab} is a real tab`);
    assert.ok(presets.length >= 2, `${tab}: a choice of presets`);
    for (const preset of presets) {
      for (const [id, value] of Object.entries(preset.values)) {
        const def = settingDefs.find((d) => d.id === id);
        assert.ok(def, `${tab} / ${preset.label}: ${id} is a real setting`);
        // Graphics tiers also budget spatial audio voices on slower machines.
        const category = tab === 'Graphics' && id === 'soundVoices' ? 'Audio' : (tab as SettingsTab);
        assert.equal(def.tab, category, `${id} lives on the ${category} tab`);
        if (def.type === 'slider') assert.ok(typeof value === 'number' && def.min !== undefined && def.max !== undefined && value >= def.min && value <= def.max, `${id}: ${value} in range`);
        if (def.type === 'toggle') assert.equal(typeof value, 'boolean', id);
        if (def.type === 'select') assert.ok(def.options?.some((o) => o.value === value), id);
      }
    }
  }
});

test('the Standard comfort preset is the shipped defaults (so picking it undoes Calm)', () => {
  const standard = settingPresets.Comfort.find((p) => p.label === 'Standard');
  assert.ok(standard);
  for (const [id, value] of Object.entries(standard.values)) {
    const def = settingDefs.find((d) => d.id === id);
    assert.ok(def);
    assert.equal(value, def.default, id);
  }
});

test('Graphics presets have distinct resolutions; High and the default retain exact native density without rounding down', () => {
  const saved = window.devicePixelRatio;
  try {
    for (const ratio of [1, 1.1, 1.25, 1.5, 2, 3]) {
      window.devicePixelRatio = ratio;
      assert.equal(nativeRenderRatio(), Math.min(ratio, 2));
    }
  } finally { window.devicePixelRatio = saved; }
  const values = settingPresets.Graphics.map((preset) => preset.values.renderScale);
  assert.equal(new Set(values).size, values.length, 'controller can cycle every preset at DPR 1 too');
  assert.equal(values.at(-1), nativeRenderRatio());
  assert.equal(settingDefs.find((def) => def.id === 'renderScale')?.default, nativeRenderRatio());
});

test('every Graphics setting says what it costs, and every Graphics preset sets every costed setting', () => {
  const graphics = settingDefs.filter((d) => d.tab === 'Graphics' && d.cost);
  assert.ok(graphics.length >= 3);
  for (const def of graphics) assert.ok(def.cost !== undefined && ['low', 'medium', 'high'].includes(def.cost), def.id);
  for (const preset of settingPresets.Graphics) {
    for (const def of graphics) assert.ok(def.id in preset.values, `${preset.label} sets ${def.id}`);
  }
});

test('setMany batches preset updates into one save, skips unchanged settings, and renderScale defers drag apply', () => {
  const savedStorage = globalThis.localStorage;
  let saves = 0;
  let data: string | null = null;
  globalThis.localStorage = { getItem: () => data, setItem: (_: string, value: string) => { saves++; data = value; } } as unknown as Storage;
  const calls: Array<[string, unknown]> = [];
  const noop = new Proxy({}, { get: () => () => {} });
  const ctx = {
    renderer: { setPixelRatio: (v: number) => calls.push(['pixelRatio', v]) },
    sound: noop,
    hud: noop,
    postProcessing: { setQuality: (v: string) => calls.push(['quality', v]) },
    lightPool: { setSize: (v: number) => calls.push(['lamps', v]) },
    haptics: noop,
  } as unknown as SettingsContext;
  try {
    const settings = createSettings(ctx);
    const mediumPreset = settingPresets.Graphics.find((p) => p.label === 'Medium');
    assert.ok(mediumPreset);
    const medium = mediumPreset.values;
    calls.length = 0;
    saves = 0;
    let notified = 0;
    settings.onChange?.(() => { notified++; });
    settings.setMany!(medium);
    assert.equal(saves, 1, 'preset applies with a single storage write');
    assert.equal(notified, 1, 'and a single listener notification');
    // Re-applying the exact same preset is a complete no-op (no GPU work, no save).
    calls.length = 0;
    saves = 0;
    notified = 0;
    settings.setMany!(medium);
    assert.deepEqual(calls, []);
    assert.equal(saves, 0);
    assert.equal(notified, 0);
    assert.equal(settingDefs.find((d) => d.id === 'renderScale')?.deferApply, true);
  } finally {
    globalThis.localStorage = savedStorage;
  }
});
