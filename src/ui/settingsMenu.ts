// =============================================================================
// SETTINGS MENU
// Builds the options screen from the list in config/settings.ts (categories on the left,
// one row per setting). Works with the mouse, the keyboard (Esc closes) and a
// controller (padNav: D-pad, A, B, LB/RB for tabs).
// =============================================================================

import { settingsTabs, settingPresets, menuFeel, displayPixelRatio } from '../config/settings.ts';
import type { SettingPresetConfig } from '../config/settings.ts';
import type { SettingDefinition, SettingsController, SettingValue } from '../game/settings.ts';
import { createModal } from './modal.ts';
import { menuNav, TICK } from './menuFocus.ts';
import { hintHtml } from './glyphs.ts';
import { sunny } from './sunny.ts';
import { menuNav as menuNavCfg } from '../config/controls.ts';
import { perf } from '../config/performance.ts';
import type { MenuNavInput } from '../core/menuNav.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | null = null, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

interface SyntheticRowDef {
  type: 'preset' | 'action';
  hint?: string;
}

interface SettingsRowBase {
  node: HTMLDivElement;
  refresh: () => void;
}

interface SettingRow extends SettingsRowBase {
  kind: 'setting';
  def: SettingDefinition;
}

interface PresetRow extends SettingsRowBase {
  kind: 'preset';
  def: SyntheticRowDef;
  step: (dir: number) => void;
}

interface ActionRow extends SettingsRowBase {
  kind: 'action';
  def: SyntheticRowDef;
  run: () => void;
}

type SettingsRow = SettingRow | PresetRow | ActionRow;

export interface SettingsMenu {
  readonly isOpen: boolean;
  onClose(fn: () => void): void;
  open(): void;
  close(): void;
  padNav(input: MenuNavInput): void;
}

export interface SettingsMenuOptions {
  onOpenControls?: ((device: 'keyboard' | 'gamepad') => void) | null;
  onTurn?: (() => void) | null;
}

export function createSettingsMenu(
  settings: SettingsController,
  { onOpenControls = null, onTurn = null }: SettingsMenuOptions = {},
): SettingsMenu {
  const root = el('div', 'settings hidden');
  const card = el('div', 'settings-card preferences');
  const title = el('h2', 'settings-title', 'Settings');
  const masthead = el('div', 'facilities');
  masthead.innerHTML = '<div class="letterhead">Sunset Galleria · Facilities</div>' + sunny('headset');
  masthead.append(title, el('span', 'file-memo', 'Adjust your working conditions.'));
  const body = el('div', 'settings-body');
  const tabBar = el('div', 'settings-tabs');
  const list = el('div', 'settings-list');
  const description = el('p', 'settings-hint setting-description');
  const resolution = el('p', 'settings-hint settings-resolution');
  const footer = el('div', 'settings-footer');
  const resetButton = el('button', 'settings-reset', 'Reset category');
  const resetAllButton = el('button', 'settings-reset', 'Reset everything');
  const backButton = el('button', 'play', 'Back');
  const hint = el('p', 'pad-hint settings-hint');
  hint.setAttribute('data-hint', 'settings'); // (ui/glyphs.ts: the buttons of the device used last)
  hint.innerHTML = hintHtml('settings');
  const resets = el('div', 'settings-resets');
  resets.append(resetButton, resetAllButton);
  footer.append(resets, backButton);
  body.append(tabBar, list);
  const help = el('div', 'settings-help');
  const helpTitle = el('strong', 'settings-help-title');
  help.append(helpTitle, description);
  const tips = el('div', 'settings-tips');
  tips.append(hint, el('span', 'settings-hint settings-keys', 'Q / E  ·  Switch category'));
  card.append(masthead, body, help, footer, tips);
  root.append(card);
  document.body.append(root);

  let tab = settingsTabs[0];
  let focus = 0; // controller cursor: rows, then Reset tab / Reset everything / Back
  let rows: SettingsRow[] = [];
  let advancedOpen = false;
  let closeHandler: (() => void) | null = null;

  const tabButtons = new Map<string, HTMLButtonElement>();
  const footerButtons = [resetButton, resetAllButton, backButton];
  const pendingSliders = new Map<string, { timer: ReturnType<typeof setTimeout>; commit: () => void }>();
  const navigation = (): HTMLElement[] => [...rows.map((r) => r.node), ...footerButtons];
  function flushPendingSlider(id: string): void {
    const entry = pendingSliders.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingSliders.delete(id);
    entry.commit();
  }
  function flushAllPendingSliders(): void {
    for (const id of [...pendingSliders.keys()]) flushPendingSlider(id);
  }
  function cancelAllPendingSliders(): void {
    for (const entry of pendingSliders.values()) clearTimeout(entry.timer);
    pendingSliders.clear();
  }
  function refreshResolution(overrideRatio?: number): void {
    resolution.hidden = tab !== 'Graphics';
    const pixels = (ratio: number): string => `${Math.floor(window.innerWidth * ratio)} × ${Math.floor(window.innerHeight * ratio)}`;
    const ratio = overrideRatio ?? Number(settings.get('renderScale'));
    resolution.textContent = `3D: ${pixels(ratio)} · Display: ${pixels(displayPixelRatio())}`;
  }
  window.addEventListener('resize', () => refreshResolution());
  for (const name of settingsTabs) {
    const button = el('button', 'settings-tab', name);
    button.addEventListener('click', () => showTab(name));
    tabBar.append(button);
    tabButtons.set(name, button);
  }

  // --- One row per setting, with the control for its type ---
  function defaultLabel(def: SettingDefinition): string {
    return def.options?.find(o => o.value === def.default)?.label
      ?? def.format?.(def.default)
      ?? (def.type === 'toggle' ? (def.default ? 'On' : 'Off') : String(def.default));
  }

  function buildRow(def: SettingDefinition): SettingRow {
    const node = el('div', 'settings-row');
    const label = el('span', 'settings-label', def.label);
    if (def.cost) label.append(el('span', `settings-cost cost-${def.cost}`, `${def.cost} cost`)); // (how much it costs to run)
    const control = el('div', 'settings-control');
    node.append(label, control);
    const show = (v: SettingValue | undefined): string => (def.format && v !== undefined ? def.format(v) : String(v));
    let refreshControl: () => void;

    if (def.type === 'toggle') {
      const box = el('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', def.label);
      box.addEventListener('change', () => settings.set(def.id, box.checked));
      control.append(box);
      refreshControl = () => { box.checked = Boolean(settings.get(def.id)); };
    } else if (def.type === 'slider') {
      const slider = el('input');
      slider.type = 'range';
      slider.setAttribute('aria-label', def.label);
      if (def.min !== undefined) slider.min = String(def.min);
      if (def.max !== undefined) slider.max = String(def.max);
      if (def.step !== undefined) slider.step = String(def.step);
      const readout = el('span', 'settings-value');
      if (def.deferApply) {
        const preview = (val: number): void => {
          readout.textContent = show(val);
          const changed = val !== def.default;
          node.classList.toggle('modified', changed);
          label.title = changed ? `Default: ${defaultLabel(def)}` : '';
          if (def.id === 'renderScale') refreshResolution(val);
        };
        slider.addEventListener('input', () => {
          const val = Number(slider.value);
          preview(val);
          const prev = pendingSliders.get(def.id);
          if (prev) clearTimeout(prev.timer);
          const commit = (): void => settings.set(def.id, val);
          const timer = setTimeout(() => {
            pendingSliders.delete(def.id);
            commit();
          }, perf.settings.sliderDebounceMs);
          pendingSliders.set(def.id, { timer, commit });
        });
        slider.addEventListener('change', () => {
          if (pendingSliders.has(def.id)) flushPendingSlider(def.id);
          else settings.set(def.id, Number(slider.value));
        });
      } else {
        slider.addEventListener('input', () => settings.set(def.id, Number(slider.value)));
      }
      control.append(slider, readout);
      refreshControl = () => {
        slider.value = String(settings.get(def.id));
        readout.textContent = show(settings.get(def.id));
      };
    } else {
      const select = el('select');
      select.setAttribute('aria-label', def.label);
      const options = def.options ?? [];
      for (const option of options) {
        const o = el('option', null, option.label);
        o.value = String(option.value);
        select.append(o);
      }
      select.addEventListener('change', () => {
        const picked = options.find((o) => String(o.value) === select.value);
        if (picked) settings.set(def.id, picked.value);
      });
      control.append(select);
      refreshControl = () => { select.value = String(settings.get(def.id)); };
    }
    if (def.hint) control.querySelector('input, select')?.setAttribute('aria-description', def.hint);
    const refresh = (): void => {
      refreshControl();
      const changed = settings.get(def.id) !== def.default;
      node.classList.toggle('modified', changed);
      label.title = changed ? `Default: ${defaultLabel(def)}` : '';
    };
    refresh();
    return { kind: 'setting', def, node, refresh };
  }

  // A tab's presets (config/settings.ts settingPresets): one row of buttons that set several settings at once.
  // Controller: Left/Right on this row applies the previous/next preset.
  function buildPresetRow(presets: readonly SettingPresetConfig[]): PresetRow {
    const node = el('div', 'settings-row settings-presets');
    node.append(el('span', 'settings-label', 'Quick preset'));
    const control = el('div', 'settings-control');
    const buttons = presets.map((preset) => {
      const button = el('button', 'settings-preset', preset.label);
      button.type = 'button';
      button.addEventListener('click', () => apply(preset));
      control.append(button);
      return button;
    });
    node.append(control);
    const matches = (preset: SettingPresetConfig): boolean => Object.entries(preset.values).every(([id, v]) => settings.get(id) === v);
    function apply(preset: SettingPresetConfig): void {
      cancelAllPendingSliders();
      selected = presets.indexOf(preset);
      if (settings.setMany) settings.setMany(preset.values);
      else for (const [id, value] of Object.entries(preset.values)) settings.set(id, value);
      refresh();
    }
    let selected = presets.findIndex(matches);
    const refresh = (): void => {
      if (selected < 0 || !matches(presets[selected])) selected = presets.findIndex(matches);
      buttons.forEach((button, i) => button.classList.toggle('active', i === selected));
    };
    const step = (dir: number): void => {
      refresh();
      const next = selected < 0 ? (dir < 0 ? presets.length - 1 : 0)
        : (selected + dir + presets.length) % presets.length;
      apply(presets[next]);
    };
    refresh();
    return { kind: 'preset', def: { type: 'preset' }, node, refresh, step };
  }

  function buildActionRow(labelText: string, buttonText: string, onClick: () => void): ActionRow {
    const node = el('div', 'settings-row settings-action-row');
    node.append(el('span', 'settings-label', labelText));
    const control = el('div', 'settings-control');
    const button = el('button', 'settings-preset', buttonText);
    button.type = 'button';
    button.addEventListener('click', onClick);
    control.append(button);
    node.append(control);
    return { kind: 'action', def: { type: 'action' }, node, refresh: () => {}, run: onClick };
  }

  function buildAdvancedToggle(count: number): ActionRow {
    const node = el('div', 'settings-row settings-advanced-toggle');
    node.append(el('span', 'settings-label', `Advanced ${tab.toLowerCase()} (${count})`));
    const control = el('div', 'settings-control');
    const button = el('button', 'settings-preset', advancedOpen ? 'Hide ▴' : 'Show ▾');
    button.type = 'button';
    button.setAttribute('aria-expanded', String(advancedOpen));
    const toggle = (): void => {
      const keepFocus = rows.findIndex((r) => r.node === node);
      const wasShown = node.classList.contains('focused');
      advancedOpen = !advancedOpen;
      showTab(tab, { keepFocus, showFocus: wasShown });
      if (advancedOpen) rows[keepFocus + 1].node.scrollIntoView({ block: 'nearest' });
    };
    button.addEventListener('click', toggle);
    control.append(button);
    node.append(control);
    return { kind: 'action', def: { type: 'action' }, node, refresh: () => {}, run: toggle };
  }

  function markFocus(show = true): void {
    const row = show ? rows[focus] : undefined;
    let title = 'Settings guide';
    let hint = 'Changes save automatically. A diamond marks a value that differs from its default.';
    if (row?.kind === 'setting') {
      const def = row.def;
      title = def.label;
      hint = def.hint ?? `Default: ${defaultLabel(def)}`;
    } else if (row?.kind === 'preset') {
      title = 'Quick preset';
      hint = tab === 'Graphics' ? 'Adjust resolution, visual detail and zombie sound voices together.' : 'Calm reduces motion and flashing effects. Standard restores the original effects.';
    }
    if (helpTitle.textContent !== title) helpTitle.textContent = title;
    if (description.textContent !== hint) {
      description.textContent = hint;
      help.scrollTop = 0;
    }
    navigation().forEach((node, i) => node.classList.toggle('focused', show && i === focus));
  }

  function showTab(name: string, { keepFocus = null, showFocus = false }: { keepFocus?: number | null; showFocus?: boolean } = {}): void {
    flushAllPendingSliders();
    if (name !== tab) {
      advancedOpen = false;
      onTurn?.();
    }
    tab = name;
    focus = keepFocus ?? 0;
    for (const [n, button] of tabButtons) {
      button.classList.toggle('active', n === name);
      button.setAttribute('aria-pressed', String(n === name));
      if (n === name) button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const scroll = keepFocus === null ? 0 : list.scrollTop;
    list.replaceChildren();
    const tabDefs = settings.defs.filter((d) => d.tab === name);
    const primary = tabDefs.filter((d) => !d.advanced);
    const advanced = tabDefs.filter((d) => d.advanced);
    rows = primary.map(buildRow);
    const presetKey = name as keyof typeof settingPresets;
    if (Object.hasOwn(settingPresets, name)) rows.unshift(buildPresetRow(settingPresets[presetKey]));
    if ((name === 'Mouse & keyboard' || name === 'Controller') && onOpenControls) {
      rows.unshift(buildActionRow('Bindings & diagram', 'View controls',
        () => onOpenControls(name === 'Controller' ? 'gamepad' : 'keyboard')));
    }
    if (advanced.length) {
      rows.push(buildAdvancedToggle(advanced.length));
      if (advancedOpen) rows.push(...advanced.map(buildRow));
    }
    for (const row of rows) {
      if (row.kind === 'setting' && row.def.section) list.append(el('h3', 'settings-section', row.def.section));
      list.append(row.node);
      if (row.kind === 'setting' && row.def.id === 'renderScale') list.append(resolution);
    }
    list.scrollTop = scroll;
    if (keepFocus !== null && showFocus) rows[focus].node.querySelector('button')?.focus({ preventScroll: true });
    rows.forEach(({ node }, i) => {
      const select = (): void => { focus = i; markFocus(); };
      node.addEventListener('pointermove', () => { if (focus !== i || !node.classList.contains('focused')) select(); });
      node.addEventListener('focusin', select);
    });
    markFocus(showFocus);
    refreshResolution();
  }

  const refreshAll = (): void => {
    rows.forEach((r) => r.refresh());
    refreshResolution();
  };
  settings.onChange(refreshAll);
  resetButton.addEventListener('click', () => {
    cancelAllPendingSliders();
    settings.reset(tab);
  });
  // Everything at once asks twice (it undoes every tab).
  let resetAllTimer: ReturnType<typeof setTimeout> | null = null;
  resetAllButton.addEventListener('click', () => {
    if (resetAllTimer === null) {
      resetAllButton.textContent = 'Sure? Press again';
      resetAllTimer = setTimeout(() => {
        resetAllButton.textContent = 'Reset everything';
        resetAllTimer = null;
      }, menuFeel.confirmSeconds * 1000);
      return;
    }
    clearTimeout(resetAllTimer);
    resetAllTimer = null;
    resetAllButton.textContent = 'Reset everything';
    cancelAllPendingSliders();
    settings.reset();
  });

  function close(): void {
    flushAllPendingSliders();
    modal.close();
    if (resetAllTimer !== null) clearTimeout(resetAllTimer);
    resetAllTimer = null;
    resetAllButton.textContent = 'Reset everything';
    if (closeHandler) closeHandler();
  }
  const modal = createModal(root, close);
  root.setAttribute('aria-label', 'Settings');
  backButton.addEventListener('click', close);
  showTab(tab);

  return {
    get isOpen() { return !root.classList.contains('hidden'); },
    onClose(fn) { closeHandler = fn; },
    open() {
      refreshAll();
      modal.open();
      tabButtons.get(tab)?.focus();
    },
    close,

    // Controller navigation (core/menuNav.ts, the ui* actions). Called each tick while the menu is open: up / down move
    // (held: they repeat), left / right change the setting (a slider keeps sliding while held), A toggles or presses,
    // LB / RB switch tabs, B or Start close. On the footer, left / right move between its buttons.
    padNav(input) {
      const nav = menuNav.read(input, TICK);
      const tabIndex = settingsTabs.indexOf(tab);
      if (nav.back || nav.start) return close();
      if (nav.tab) showTab(settingsTabs[(tabIndex + nav.tab + settingsTabs.length) % settingsTabs.length]);
      const nodes = navigation();
      const keyboard = input.device === 'keyboard' && (nav.x || nav.y || nav.tab || nav.confirm);
      if (keyboard && !nav.tab) {
        const active = nodes.findIndex(node => node.contains(document.activeElement));
        if (active >= 0) focus = active;
      }
      let dir = nav.x;
      if (focus >= rows.length && dir) { // (the footer is a row of buttons: left / right walk along it)
        focus = rows.length + (focus - rows.length + dir + footerButtons.length) % footerButtons.length;
        dir = 0;
      }
      if (nav.y) {
        focus = (focus + nav.y + nodes.length) % nodes.length;
        nodes[focus].scrollIntoView({ block: 'nearest' });
      }
      markFocus();
      if (keyboard) {
        const node = nodes[focus];
        const control = focus < rows.length ? node.querySelector<HTMLElement>('button, input, select') : node;
        control?.focus({ preventScroll: true });
      }
      const press = nav.confirm;
      if (focus >= rows.length) {
        if (press) footerButtons[focus - rows.length].click();
        return;
      }
      const row = rows[focus];
      if (row.kind === 'action') {
        if (press) row.run();
        return;
      }
      if (row.kind === 'preset') {
        if (dir || press) row.step(dir || 1);
        return;
      }
      const def = row.def;
      if (def.type === 'toggle' && (press || dir)) settings.set(def.id, !settings.get(def.id));
      else if (def.type === 'slider' && dir) {
        const min = def.min ?? 0;
        const max = def.max ?? 0;
        const step = def.step ?? 0;
        const next = Number(settings.get(def.id)) + dir * Math.max(step, (max - min) / menuNavCfg.sliderSteps);
        settings.set(def.id, Math.max(min, Math.min(max, next)));
      } else if (def.type === 'select' && dir) {
        const options = def.options ?? [];
        const i = options.findIndex((o) => o.value === settings.get(def.id));
        settings.set(def.id, options[(i + dir + options.length) % options.length].value);
      }
    },
  };
}
