// =============================================================================
// GLYPHS: which buttons the prompts name, for the device used last (keyboard + mouse, an Xbox-style pad, a PlayStation pad).
//   promptDevice(input, gamepad)   'keyboard' | 'xbox' | 'playstation' (input.device, and the pad's type from core/gamepad.js)
//   buttonLabel(action, device)    the button's name in prompts (config/controls.ts buttonLabels), or undefined
//   hintHtml(id, device)           a menu's hint line (config/controls.ts menuHints) as HTML, button names in <kbd>
//   glyphHtml(action, device)      one keycap in running text (How to play): <kbd data-glyph="action">F</kbd>
//   setPromptDevice(device, doc)   main.js calls it every frame: when the device changes, <body data-input="...">, every
//                                  [data-hint] line and every [data-glyph] keycap on the page are rewritten (menus built
//                                  later read currentDevice())
// DOM-free apart from setPromptDevice (tests/controllerMenus.test.js).
// =============================================================================

import { buttonLabels, menuHints } from '../config/controls.ts';
import type { ButtonLabelSet, ControlDevice, MenuHintConfig, MenuHintsConfig } from '../config/controls.ts';

export interface PromptInput {
  device?: string | null;
}

export interface PromptGamepad {
  type?: string | null;
}

export type HintPart = [string, string];

export interface HintParts {
  text?: string;
  prefix?: string;
  parts?: HintPart[];
}

let current: ControlDevice = 'keyboard';

export const currentDevice = (): ControlDevice => current;

const isControlDevice = (value: string | null | undefined): value is ControlDevice =>
  typeof value === 'string' && Object.hasOwn(buttonLabels, value);

export function promptDevice(input: PromptInput | null | undefined, gamepad: PromptGamepad | null | undefined): ControlDevice {
  if (input?.device !== 'gamepad') return 'keyboard';
  return isControlDevice(gamepad?.type) ? gamepad.type : 'xbox';
}

export function buttonLabel(action: string, device: ControlDevice = current): string | undefined {
  const labels = buttonLabels[device];
  if (!Object.hasOwn(labels, action)) return undefined;
  return labels[action as keyof ButtonLabelSet];
}

const escape = (text: unknown): string => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The hint line's pieces: { prefix, parts: [[button, what it does]] }, or { text } for a keyboard line of its own. */
export function hintParts(id: string, device: ControlDevice = current): HintParts {
  const spec: MenuHintConfig | undefined = Object.hasOwn(menuHints, id)
    ? menuHints[id as keyof MenuHintsConfig]
    : undefined;
  if (!spec) return { text: '' };
  if (device === 'keyboard' && spec.keyboard) return { text: spec.keyboard };
  const labels: ControlDevice = device === 'keyboard' ? 'xbox' : device; // (no line of its own: advertise the controller, Xbox names)
  const parts: HintPart[] = [];
  for (const [key, does] of spec.pad) {
    const button = buttonLabel(key, labels);
    if (button) parts.push([button, does]);
  }
  return { prefix: device === 'keyboard' ? 'Controller: ' : '', parts };
}

export function hintHtml(id: string, device: ControlDevice = current): string {
  const { text, prefix = '', parts = [] } = hintParts(id, device);
  if (text !== undefined) return escape(text);
  return escape(prefix) + parts.map(([button, does]) => `<kbd>${escape(button)}</kbd> ${escape(does)}`).join(' · ');
}

export function glyphHtml(action: string, device: ControlDevice = current): string {
  return `<kbd data-glyph="${action}">${escape(buttonLabel(action, device) ?? '')}</kbd>`;
}

export function setPromptDevice(device: ControlDevice, doc: Document | null = globalThis.document): boolean {
  if (device === current) return false;
  current = device;
  if (doc?.body) {
    doc.body.dataset.input = device;
    for (const node of doc.querySelectorAll<HTMLElement>('[data-hint]')) node.innerHTML = hintHtml(node.dataset.hint ?? '', device);
    for (const node of doc.querySelectorAll<HTMLElement>('[data-glyph]')) node.textContent = buttonLabel(node.dataset.glyph ?? '', device) ?? '';
  }
  return true;
}
