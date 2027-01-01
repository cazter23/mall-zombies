// =============================================================================
// SETTINGS MENU
// Builds the options screen from the list in config/settings.ts (tabs on top,
// one row per setting). Works with the mouse, the keyboard (Esc closes) and a
// controller (padNav: D-pad, A, B, LB/RB for tabs).
// =============================================================================

import { settingsTabs, settingPresets, menuFeel, displayPixelRatio } from '../config/settings.ts';
import { createModal } from './modal.js';
import { menuNav, TICK } from './menuFocus.js';
import { hintHtml } from './glyphs.js';
import { sunny } from './sunny.js';
import { menuNav as menuNavCfg } from '../config/controls.ts';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {unknown} settings
 * @param {{ onOpenControls?: (() => void) | null; onTurn?: (() => void) | null }} [options]
 */
export function createSettingsMenu(settings, { onOpenControls = null, onTurn = null } = {}) {
  const root = el('div', 'settings hidden');
  const card = el('div', 'settings-card');
  const title = el('h2', 'settings-title', 'Settings');
  const masthead = el('div', 'facilities');
  masthead.innerHTML = '<div class="letterhead">Sunset Galleria · Facilities</div>' + sunny('headset');
  masthead.append(title, el('span', 'file-memo', 'Adjust your working conditions.'));
  const tabBar = el('div', 'settings-tabs');
  const list = el('div', 'settings-list');
  const description = el('p', 'settings-hint setting-description');
  const resolution = el('p', 'settings-hint settings-resolution');
  const footer = el('div', 'settings-footer');
  const resetButton = el('button', 'settings-reset', 'Reset this tab');
  const resetAllButton = el('button', 'settings-reset', 'Reset everything');
  const backButton = el('button', 'play', 'Back');
  const hint = el('p', 'pad-hint settings-hint');
  hint.setAttribute('data-hint', 'settings'); // (ui/glyphs.js: the buttons of the device used last)
  hint.innerHTML = hintHtml('settings');
  const resets = el('div', 'settings-resets');
  resets.append(resetButton, resetAllButton);
  footer.append(resets, backButton);
  card.append(masthead, tabBar, list, description, resolution, footer, hint);
  root.append(card);
  document.body.append(root);

  let tab = settingsTabs[0];
  let focus = 0; // controller cursor: rows, then Reset tab / Reset everything / Back
  let rows = []; // { def, node, refresh() }
  let advancedOpen = false;
  let closeHandler = null;

  const tabButtons = new Map();
  const footerButtons = [resetButton, resetAllButton, backButton];
  const navigation = () => [...rows.map((r) => r.node), ...footerButtons];
  function refreshResolution() {
    resolution.hidden = tab !== 'Graphics';
    const pixels = (ratio) => `${Math.floor(window.innerWidth * ratio)} × ${Math.floor(window.innerHeight * ratio)}`;
    resolution.textContent = `3D: ${pixels(settings.get('renderScale'))} · Display: ${pixels(displayPixelRatio())}`;
  }
  window.addEventListener('resize', refreshResolution);
  for (const name of settingsTabs) {
    const button = el('button', 'settings-tab', name);
    button.addEventListener('click', () => showTab(name));
    tabBar.append(button);
    tabButtons.set(name, button);
  }

  // --- One row per setting, with the control for its type ---
  function buildRow(def) {
    const node = el('div', 'settings-row');
    const label = el('span', 'settings-label', def.label);
    if (def.cost) label.append(el('span', `settings-cost cost-${def.cost}`, `${def.cost} cost`)); // (how much it costs to run)
    const control = el('div', 'settings-control');
    node.append(label, control);
    const show = (v) => (def.format ? def.format(v) : String(v));
    let refresh;

    if (def.type === 'toggle') {
      const box = el('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label', def.label);
      box.addEventListener('change', () => settings.set(def.id, box.checked));
      control.append(box);
      refresh = () => { box.checked = settings.get(def.id); };
    } else if (def.type === 'slider') {
      const slider = el('input');
      slider.type = 'range';
      slider.setAttribute('aria-label', def.label);
      slider.min = def.min;
      slider.max = def.max;
      slider.step = def.step;
      const readout = el('span', 'settings-value');
      slider.addEventListener('input', () => settings.set(def.id, Number(slider.value)));
      control.append(slider, readout);
      refresh = () => {
        slider.value = settings.get(def.id);
        readout.textContent = show(settings.get(def.id));
      };
    } else {
      const select = el('select');
      select.setAttribute('aria-label', def.label);
      for (const option of def.options) {
        const o = el('option', null, option.label);
        o.value = String(option.value);
        select.append(o);
      }
      select.addEventListener('change', () => {
        const picked = def.options.find((o) => String(o.value) === select.value);
        if (picked) settings.set(def.id, picked.value);
      });
      control.append(select);
      refresh = () => { select.value = String(settings.get(def.id)); };
    }
    if (def.hint) control.querySelector('input, select')?.setAttribute('aria-description', def.hint);
    refresh();
    return { def, node, refresh };
  }

  // A tab's presets (config/settings.ts settingPresets): one row of buttons that set several settings at once.
  // Controller: Left/Right on this row applies the previous/next preset.
  function buildPresetRow(presets) {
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
    const matches = (preset) => Object.entries(preset.values).every(([id, v]) => settings.get(id) === v);
    function apply(preset) {
      selected = presets.indexOf(preset);
      for (const [id, value] of Object.entries(preset.values)) settings.set(id, value);
      refresh();
    }
    let selected = presets.findIndex(matches);
    const refresh = () => {
      if (selected < 0 || !matches(presets[selected])) selected = presets.findIndex(matches);
      buttons.forEach((button, i) => button.classList.toggle('active', i === selected));
    };
    const step = (dir) => {
      refresh();
      const next = selected < 0 ? (dir < 0 ? presets.length - 1 : 0)
        : (selected + dir + presets.length) % presets.length;
      apply(presets[next]);
    };
    refresh();
    return { def: { type: 'preset' }, node, refresh, step };
  }

  function buildActionRow(labelText, buttonText, onClick) {
    const node = el('div', 'settings-row settings-action-row');
    node.append(el('span', 'settings-label', labelText));
    const control = el('div', 'settings-control');
    const button = el('button', 'settings-preset', buttonText);
    button.type = 'button';
    button.addEventListener('click', onClick);
    control.append(button);
    node.append(control);
    return { def: { type: 'action' }, node, refresh: () => {}, run: onClick };
  }

  function buildAdvancedToggle(count) {
    const node = el('div', 'settings-row settings-advanced-toggle');
    node.append(el('span', 'settings-label', `Advanced ${tab.toLowerCase()} (${count})`));
    const control = el('div', 'settings-control');
    const button = el('button', 'settings-preset', advancedOpen ? 'Hide ▴' : 'Show ▾');
    button.type = 'button';
    button.setAttribute('aria-expanded', String(advancedOpen));
    const toggle = () => {
      const keepFocus = rows.findIndex((r) => r.node === node);
      const wasShown = node.classList.contains('focused');
      advancedOpen = !advancedOpen;
      showTab(tab, { keepFocus, showFocus: wasShown });
    };
    button.addEventListener('click', toggle);
    control.append(button);
    node.append(control);
    return { def: { type: 'action' }, node, refresh: () => {}, run: toggle };
  }

  function markFocus(show = true) {
    const hint = show ? rows[focus]?.def.hint ?? '' : '';
    if (description.textContent !== hint) description.textContent = hint;
    navigation().forEach((node, i) => node.classList.toggle('focused', show && i === focus));
  }

  function showTab(name, { keepFocus = null, showFocus = false } = {}) {
    if (name !== tab) {
      advancedOpen = false;
      onTurn?.();
    }
    tab = name;
    focus = keepFocus ?? 0;
    for (const [n, button] of tabButtons) button.classList.toggle('active', n === name);
    list.replaceChildren();
    const tabDefs = settings.defs.filter((d) => d.tab === name);
    const primary = tabDefs.filter((d) => !d.advanced);
    const advanced = tabDefs.filter((d) => d.advanced);
    rows = primary.map(buildRow);
    if (settingPresets[name]) rows.unshift(buildPresetRow(settingPresets[name]));
    if (name === 'Controls' && onOpenControls) rows.unshift(buildActionRow('Keybindings & diagram', 'View controls', onOpenControls));
    if (advanced.length) {
      rows.push(buildAdvancedToggle(advanced.length));
      if (advancedOpen) rows.push(...advanced.map(buildRow));
    }
    for (const r of rows) list.append(r.node);
    rows.forEach(({ node }, i) => {
      const select = () => { focus = i; markFocus(); };
      node.addEventListener('pointermove', () => { if (focus !== i) select(); });
      node.addEventListener('focusin', select);
    });
    markFocus(showFocus);
    refreshResolution();
  }

  const refreshAll = () => {
    rows.forEach((r) => r.refresh());
    refreshResolution();
  };
  settings.onChange(refreshAll);
  resetButton.addEventListener('click', () => settings.reset(tab));
  // Everything at once asks twice (it undoes every tab).
  let resetAllTimer = null;
  resetAllButton.addEventListener('click', () => {
    if (!resetAllTimer) {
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
    settings.reset();
  });

  function close() {
    modal.close();
    clearTimeout(resetAllTimer);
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
    },
    close,

    // Controller navigation (core/menuNav.js, the ui* actions). Called each tick while the menu is open: up / down move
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
        const control = focus < rows.length ? node.querySelector('button, input, select') : node;
        control?.focus({ preventScroll: true });
      }
      const press = nav.confirm;
      if (focus >= rows.length) {
        if (press) footerButtons[focus - rows.length].click();
        return;
      }
      const def = rows[focus].def;
      if (def.type === 'action') {
        if (press) rows[focus].run();
      } else if (def.type === 'preset') {
        if (dir || press) rows[focus].step(dir || 1);
      } else if (def.type === 'toggle' && (press || dir)) settings.set(def.id, !settings.get(def.id));
      else if (def.type === 'slider' && dir) {
        const next = settings.get(def.id) + dir * Math.max(def.step, (def.max - def.min) / menuNavCfg.sliderSteps);
        settings.set(def.id, Math.max(def.min, Math.min(def.max, next)));
      } else if (def.type === 'select' && dir) {
        const i = def.options.findIndex((o) => o.value === settings.get(def.id));
        settings.set(def.id, def.options[(i + dir + def.options.length) % def.options.length].value);
      }
    },
  };
}
