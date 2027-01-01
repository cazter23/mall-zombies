// Build-A-Blaster's order form, drawn from the game's view of it (game/features/workshopOrderForm.ts). Only draws: the choices are made on
// the fixed tick from actions, so the mouse stays locked and the game keeps running behind it.
// It is read mid-fight, so: sizes follow the screen height (retail.css), the column you are moving in is the one with a solid highlight,
// stuffings you can't pick fold into one short list, the summary explains the selected effect and the gun boost, and the buttons are drawn as keycaps.
import type { OrderFormHeartView, OrderFormStuffingView, OrderFormView } from '../game/features/workshopOrderForm.ts';

export interface OrderFormLabels {
  confirm?: string | undefined;
  back?: string | undefined;
  move?: string | undefined;
  switch?: string | undefined;
}

export interface OrderFormViewParts {
  element: HTMLDivElement;
  update(view: OrderFormView | null, labels: OrderFormLabels): void;
}

interface OrderFormRowItem {
  name: string;
  blurb: string;
  color?: number;
  selected: boolean;
}

interface OrderFormOutItem {
  name: string;
  note?: string | null;
  color?: number;
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

function query<T extends Element>(root: Element, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`orderForm: missing ${selector}`);
  return node;
}

/** 'W/S' -> two keys, '◀ ▶' -> two keys, 'D-pad' -> one. */
export function keycaps(label: string | undefined): HTMLElement[] {
  const parts = String(label).split(/\/|\s+(?=\S)/).filter(Boolean);
  return parts.map((part) => {
    const key = document.createElement('kbd');
    key.className = 'order-key';
    key.textContent = part;
    return key;
  });
}

/** One line on what the order does: "Fires on a headshot: slows everything round the hit". */
export function orderSummary(
  stuffing: { blurb: string } | null | undefined,
  heart: { blurb: string } | null | undefined,
): string {
  if (!stuffing || !heart) return '';
  return `${heart.blurb.replace(/\.$/, '')}: ${lowerFirst(stuffing.blurb).replace(/\.$/, '')}.`;
}

export function createOrderFormView(): OrderFormViewParts {
  const element = document.createElement('div');
  element.className = 'order-form';
  element.hidden = true;
  element.innerHTML = `
    <div class="order-head"><span class="order-kicker">Build-A-Blaster · Order form</span><span class="order-title"></span></div>
    <div class="order-scroll"><div class="order-columns">
      <div class="order-column" data-column="0"><div class="order-label">Stuffing <span class="order-hint" data-hint="move"></span></div><ul class="order-list" data-list="stuffings"></ul><div class="order-out" data-out="stuffings"></div></div>
      <div class="order-column" data-column="1"><div class="order-label">Heart <span class="order-hint" data-hint="move"></span></div><ul class="order-list" data-list="hearts"></ul><div class="order-out" data-out="hearts"></div></div>
    </div></div>
    <div class="order-summary">
      <span class="order-summary-label">Your blaster</span>
      <span class="order-summary-text" data-summary="effect"></span>
      <span data-summary="build"></span>
    </div>
    <div class="order-foot">
      <div class="order-keys">
        <span class="order-keyhint" data-hint="switch"></span>
        <span class="order-keyhint" data-hint="back"></span>
      </div>
      <div class="order-action">
        <div class="order-button"><span class="order-button-keys"></span><span class="order-button-text">Order</span><span class="order-price"></span></div>
        <div class="order-need"></div>
      </div>
    </div>`;
  const $ = <T extends Element>(selector: string): T => query<T>(element, selector);
  const title = $<HTMLElement>('.order-title');
  const lists = {
    stuffings: $<HTMLUListElement>('[data-list="stuffings"]'),
    hearts: $<HTMLUListElement>('[data-list="hearts"]'),
  };
  const columns = [...element.querySelectorAll<HTMLElement>('.order-column')];
  const out = $<HTMLElement>('[data-out="stuffings"]');
  const outHearts = $<HTMLElement>('[data-out="hearts"]');
  const summary = $<HTMLElement>('[data-summary="effect"]');
  const buildBlurb = $<HTMLElement>('[data-summary="build"]');
  const switchHint = $<HTMLElement>('[data-hint="switch"]');
  const backHint = $<HTMLElement>('[data-hint="back"]');
  const moveHints = [...element.querySelectorAll<HTMLElement>('.order-label [data-hint="move"]')];
  const buttonKeys = $<HTMLElement>('.order-button-keys');
  const price = $<HTMLElement>('.order-price');
  const need = $<HTMLElement>('.order-need');
  let lastKey = '';

  function row(item: OrderFormRowItem): HTMLLIElement {
    const li = document.createElement('li');
    li.className = `order-row${item.selected ? ' selected' : ''}`;
    if (item.color !== undefined) li.style.setProperty('--swatch', hex(item.color));
    const name = document.createElement('b');
    name.textContent = item.name;
    const blurb = document.createElement('span');
    blurb.textContent = item.blurb;
    li.append(name, blurb);
    return li;
  }

  /** The options you can't pick yet, one short line each, under the list. */
  function outOfStock(target: HTMLElement, headingText: string, items: readonly OrderFormOutItem[]): void {
    target.replaceChildren();
    target.hidden = !items.length;
    if (!items.length) return;
    const heading = document.createElement('div');
    heading.className = 'order-out-heading';
    heading.textContent = headingText;
    target.append(heading);
    for (const item of items) {
      const line = document.createElement('div');
      line.className = 'order-out-row';
      if (item.color !== undefined) line.style.setProperty('--swatch', hex(item.color));
      const name = document.createElement('b');
      name.textContent = item.name;
      const note = document.createElement('span');
      note.textContent = item.note ?? '';
      line.append(name, note);
      target.append(line);
    }
  }

  function hint(target: HTMLElement, label: string | undefined, text: string): void {
    const words = document.createElement('span');
    words.textContent = text;
    target.replaceChildren(...keycaps(label), words);
  }

  function rowFor(item: OrderFormStuffingView | OrderFormHeartView): HTMLLIElement {
    return row(item);
  }

  return {
    element,
    /** view: null hides it. labels: { confirm, back, move, switch } button names for the device in use. */
    update(view, labels) {
      element.hidden = !view;
      if (!view) {
        lastKey = '';
        return;
      }
      const key = JSON.stringify([view, labels]);
      if (key === lastKey) return;
      lastKey = key;
      title.textContent = view.title;
      lists.stuffings.replaceChildren(...view.stuffings.filter((s) => s.available !== false).map(rowFor));
      outOfStock(out, 'Not in stock', view.stuffings.filter((s) => s.available === false));
      lists.hearts.replaceChildren(...view.hearts.filter((h) => h.available !== false).map(rowFor));
      outOfStock(outHearts, 'Not compatible', view.hearts.filter((h) => h.available === false));
      columns.forEach((c, i) => c.classList.toggle('active', i === view.column));
      // The up/down keys show on the column you are in.
      moveHints.forEach((h, i) => (i === view.column ? h.replaceChildren(...keycaps(labels.move)) : h.replaceChildren()));
      // Keep keyboard/controller selection readable inside the bounded scroll
      // area; the order/cancel footer stays outside it on short displays.
      lists[view.column === 0 ? 'stuffings' : 'hearts'].querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
      hint(switchHint, labels.switch, view.column === 0 ? 'Heart' : 'Stuffing');
      hint(backHint, labels.back, 'Cancel');
      buttonKeys.replaceChildren(...keycaps(labels.confirm));
      summary.textContent = orderSummary(view.stuffings.find((s) => s.selected), view.hearts.find((h) => h.selected));
      buildBlurb.textContent = view.buildBlurb;
      price.textContent = view.cost.toLocaleString('en-US');
      need.textContent = view.canAfford ? '' : `Need ${view.shortfall.toLocaleString('en-US')} more points`;
      need.hidden = view.canAfford;
      element.classList.toggle('cant', !view.canAfford);
      element.classList.toggle('denied', view.denied);
    },
  };
}
