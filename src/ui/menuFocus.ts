// =============================================================================
// MENU FOCUS: the controller cursor of a DOM menu, the same on every screen (with core/menuNav.js, which reads the pad).
//   const focus = createFocusList({ items: () => [...buttons], onFocus })
//   focus.move(dx, dy)   to the nearest item that way on screen (core/menuNav.js spatialStep), then shown
//   focus.show()         the cursor: class 'focused', real DOM focus (no page jump) and scrolled into view; onFocus(element)
//   focus.hide()         no cursor drawn (the mouse is in charge); focus.index / focus.current / focus.set(i)
//   menuNav              the one navigator every DOM menu reads (only one menu reads per tick: main.js routes the pad)
//   scrollPage(node, px) scrolls a long page by the navigator's `scroll` (the right stick or a held trigger)
// =============================================================================

import { createMenuNav, spatialStep } from '../core/menuNav.ts';
import type { MenuNavInput, MenuRect } from '../core/menuNav.ts';
import { feel } from '../config/feel.ts';

export const menuNav = createMenuNav();
export const TICK = 1 / feel.simulation.tickRate; // padNav runs on the fixed tick

const menuKeys: Record<string, string> = {
  KeyW: 'uiUp', KeyS: 'uiDown', KeyA: 'uiLeft', KeyD: 'uiRight',
  KeyQ: 'uiTabPrev', KeyE: 'uiTabNext', Enter: 'uiConfirm', NumpadEnter: 'uiConfirm',
};

export interface MenuKeyEvent {
  code: string;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  repeat?: boolean;
  target?: unknown;
  preventDefault(): void;
  stopPropagation(): void;
}

interface MenuKeyTarget {
  isContentEditable?: boolean;
  matches?: (selector: string) => boolean;
}

const isMenuKeyTarget = (value: unknown): value is MenuKeyTarget => typeof value === 'object' && value !== null;

export interface KeyboardPadMenu {
  padNav(input: { device: 'keyboard'; consumeAction: (action: string) => boolean }): unknown;
}

// Dispatch synchronously so a keyboard start can request pointer lock in the user gesture.
export function menuKey(event: MenuKeyEvent, menu: KeyboardPadMenu | null): boolean {
  const action = menuKeys[event.code];
  if (!menu || !action || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey) return false;
  const target = isMenuKeyTarget(event.target) ? event.target : null;
  if (target?.isContentEditable || target?.matches?.('textarea, input:not([type="range"], [type="checkbox"])')) return false;
  if (action === 'uiConfirm') {
    if (event.repeat) { event.preventDefault(); return false; }
    // Focused buttons already receive a native keyboard click.
    if (target?.matches?.('button, select, a[href]')) return false;
  }
  event.preventDefault();
  event.stopPropagation();
  menu.padNav({ device: 'keyboard', consumeAction: id => id === action });
  return true;
}

export interface FocusNode {
  classList: { toggle(token: string, force?: boolean): boolean };
  getBoundingClientRect?(): MenuRect;
  focus?(options?: FocusOptions): void;
  scrollIntoView?(options?: ScrollIntoViewOptions): void;
  click?(): void;
}

export interface FocusListOptions<T extends FocusNode = FocusNode> {
  items: () => readonly (T | null | undefined)[];
  onFocus?: ((node: T) => void) | null;
  focusClass?: string;
}

export interface FocusList<T extends FocusNode = FocusNode> {
  readonly index: number;
  readonly current: T | null;
  readonly shown: boolean;
  set(i: number, options?: { show?: boolean; scroll?: boolean }): void;
  move(dx: number, dy: number): void;
  show(options?: { scroll?: boolean }): void;
  hide(): void;
}

const rectOf = (node: FocusNode): MenuRect | null => node.getBoundingClientRect?.() ?? null;

export function createFocusList<T extends FocusNode = FocusNode>({ items, onFocus = null, focusClass = 'focused' }: FocusListOptions<T>): FocusList<T> {
  let index = 0;
  let shown = false;
  const list = (): T[] => items().filter((node): node is T => Boolean(node));
  const clamp = (all: readonly T[]): number => Math.max(0, Math.min(index, all.length - 1));

  function mark(all: readonly T[]): void {
    all.forEach((node, i) => node.classList.toggle(focusClass, shown && i === index));
  }

  const api: FocusList<T> = {
    get index() { return index; },
    get current() { const all = list(); return all[clamp(all)] ?? null; },
    get shown() { return shown; },
    set(i, { show = shown, scroll = true } = {}) {
      index = Math.max(0, i);
      shown = show;
      if (shown) api.show({ scroll });
      else mark(list());
    },
    move(dx, dy) {
      const all = list();
      if (!all.length) return;
      index = spatialStep(all.map(rectOf), clamp(all), dx, dy);
      api.show();
    },
    show({ scroll = true } = {}) {
      const all = list();
      if (!all.length) return;
      index = clamp(all);
      shown = true;
      mark(all);
      const node = all[index];
      node.focus?.({ preventScroll: true });
      if (scroll) node.scrollIntoView?.({ block: 'nearest' });
      onFocus?.(node);
    },
    hide() {
      shown = false;
      mark(list());
    },
  };
  return api;
}

// The three "book" screens (ui/locker.js, ui/guide.js, ui/challengeBoard.js) share this padNav: they keep their own
// focus (a mouse or the arrow keys move it too), so they hand over how to read and set it.
//   list()     their buttons, in order          at()        the focused one's index
//   focusAt(i) focus that one (and show it)     back()      B
//   tab(dir)   LB / RB (optional)               scrollHost  what the right stick / triggers scroll
export interface ScrollableNode {
  scrollBy?(options: ScrollToOptions): void;
  scrollTop?: number;
  clientHeight?: number;
}

export interface PadBookOptions {
  list: () => readonly FocusNode[];
  at: () => number;
  focusAt: (index: number) => void;
  back: () => unknown;
  tab?: ((dir: number) => unknown) | null;
  scrollHost?: ScrollableNode | null;
}

export function padBook(input: MenuNavInput, { list, at, focusAt, back, tab = null, scrollHost = null }: PadBookOptions): unknown {
  const nav = menuNav.read(input, TICK);
  if (nav.back) return back();
  const all = list();
  if ((nav.x || nav.y) && all.length) focusAt(spatialStep(all.map(rectOf), at(), nav.x, nav.y));
  if (nav.tab && tab) tab(nav.tab);
  scrollPage(scrollHost, nav.scroll);
  if (nav.confirm) list()[at()]?.click?.();
}

export function scrollPage(node: ScrollableNode | null | undefined, pixels: number): void {
  if (!pixels || !node) return;
  if (typeof node.scrollBy === 'function') node.scrollBy({ top: pixels, behavior: 'instant' });
  else node.scrollTop = (node.scrollTop ?? 0) + pixels;
}
