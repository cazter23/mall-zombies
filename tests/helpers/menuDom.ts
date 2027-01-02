// Minimal DOM for menu logic tests. Native keyboard activation/inert behavior is also
// checked in a real browser; this stand-in only supplies the DOM API the menus use.

export interface FakeClassList {
  contains(name: string): boolean;
  add(...names: string[]): void;
  remove(...names: string[]): void;
  toggle(name: string, on?: boolean): boolean;
}

export interface FakeStyle {
  [key: string]: unknown;
  setProperty(key: string, value: unknown): void;
  getPropertyValue(key: string): string;
  removeProperty(key: string): void;
}

export type FakeCanvasContext = Record<PropertyKey, unknown>;

export interface FakeElement extends EventTarget {
  tagName: string;
  children: FakeElement[];
  parentElement: FakeElement | null;
  className: string;
  attributes: Map<string, string>;
  dataset: Record<string, string>;
  inert: boolean;
  hidden: boolean;
  disabled: boolean;
  tabIndex: number;
  style: FakeStyle;
  classList: FakeClassList;
  text?: string | number | null;
  width?: number;
  height?: number;
  getContext?: () => FakeCanvasContext;
  textContent: string;
  innerHTML: string;
  readonly isConnected: boolean;
  append(...nodes: FakeElement[]): void;
  replaceChildren(...nodes: FakeElement[]): void;
  remove(): void;
  setAttribute(key: string, value: unknown): void;
  getAttribute(key: string): string | null;
  matches(selector: string): boolean;
  closest(selector: string): FakeElement | null;
  contains(node: FakeElement | null): boolean;
  querySelectorAll(selector: string): FakeElement[];
  querySelector(selector: string): FakeElement | null;
  getClientRects(): object[];
  focus(): void;
  click(): void;
  scrollIntoView(): void;
}

export interface FakeDocument extends EventTarget {
  createElement(tag: string): FakeElement;
  body: FakeElement;
  activeElement: FakeElement;
  querySelector(selector: string): FakeElement | null;
  querySelectorAll(selector: string): FakeElement[];
}

export interface FakeWindow extends EventTarget {
  devicePixelRatio: number;
  innerWidth: number;
  innerHeight: number;
}

export interface FakeKeyEvent extends Event {
  code: string;
  shiftKey: boolean;
}

export interface MenuDomHarness {
  document: FakeDocument;
  window: FakeWindow;
  key(code: string, shiftKey?: boolean): FakeKeyEvent;
}

export function menuDom(): MenuDomHarness {
  class FakeNode extends EventTarget implements FakeElement {
    tagName: string;
    children: FakeElement[];
    parentElement: FakeElement | null;
    className: string;
    attributes: Map<string, string>;
    dataset: Record<string, string>;
    inert: boolean;
    hidden: boolean;
    disabled: boolean;
    tabIndex: number;
    style: FakeStyle;
    classList: FakeClassList;
    text?: string | number | null;
    width?: number;
    height?: number;
    getContext?: () => FakeCanvasContext;

    constructor(tag: string) {
      super();
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentElement = null;
      this.className = '';
      this.attributes = new Map();
      this.dataset = {};
      this.inert = false;
      this.hidden = false;
      this.disabled = false;
      this.tabIndex = ['BUTTON', 'INPUT', 'SELECT'].includes(this.tagName) ? 0 : -1;
      const style: FakeStyle = {
        setProperty: (k: string, v: unknown) => { style[k] = String(v); },
        getPropertyValue: (k: string) => {
          const val = style[k];
          return typeof val === 'string' ? val : '';
        },
        removeProperty: (k: string) => { delete style[k]; },
      };
      this.style = style;
      const classList: FakeClassList = {
        contains: (name: string) => this.className.split(' ').includes(name),
        add: (...names: string[]) => names.forEach((name) => { classList.toggle(name, true); }),
        remove: (...names: string[]) => names.forEach((name) => { classList.toggle(name, false); }),
        toggle: (name: string, on = !classList.contains(name)) => {
          const names = new Set(this.className.split(' ').filter(Boolean));
          if (on) names.add(name); else names.delete(name);
          this.className = [...names].join(' ');
          return on;
        },
      };
      this.classList = classList;
    }

    append(...nodes: FakeElement[]): void {
      for (const node of nodes) {
        this.children.push(node);
        node.parentElement = this;
      }
    }

    replaceChildren(...nodes: FakeElement[]): void {
      for (const child of this.children) child.parentElement = null;
      this.children = [];
      this.append(...nodes);
    }

    remove(): void {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx !== -1) this.parentElement.children.splice(idx, 1);
        this.parentElement = null;
      }
    }

    set textContent(text: string) {
      this.replaceChildren();
      this.text = text;
    }

    get textContent(): string {
      return String(this.text ?? '') + this.children.map((node) => node.textContent).join('');
    }

    set innerHTML(html: string) {
      this.replaceChildren();
      const tokens = html.matchAll(/<(\/?[a-zA-Z0-9]+)([^>]*)>|([^<]+)/g);
      const stack: FakeElement[] = [this];
      const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
      for (const match of tokens) {
        if (match[3]) {
          const text = match[3].trim();
          if (text) {
            const top = stack[stack.length - 1];
            top.text = String(top.text ?? '') + text;
          }
          continue;
        }
        const tag = match[1];
        const rest = match[2] ?? '';
        const lower = tag.toLowerCase();
        if (tag.startsWith('/')) {
          const closeTag = lower.slice(1);
          if (stack.length > 1 && stack[stack.length - 1].tagName.toLowerCase() === closeTag) {
            stack.pop();
          }
        } else {
          const child = new FakeNode(tag);
          const classMatch = rest.match(/class=["']([^"']+)["']/);
          if (classMatch) child.className = classMatch[1];
          const attrMatches = rest.matchAll(/([a-zA-Z0-9_-]+)=["']([^"']+)["']/g);
          for (const attr of attrMatches) child.setAttribute(attr[1], attr[2]);
          stack[stack.length - 1].append(child);
          if (!voidTags.has(lower) && !rest.trim().endsWith('/')) {
            stack.push(child);
          }
        }
      }
    }

    setAttribute(key: string, value: unknown): void {
      this.attributes.set(key, String(value));
      if (key.startsWith('data-')) {
        const prop = key.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
        this.dataset[prop] = String(value);
      }
    }

    getAttribute(key: string): string | null {
      return this.attributes.get(key) ?? null;
    }

    matches(selector: string): boolean {
      return selector.split(',').some((part) => {
        const s = part.trim();
        if (s === '[inert]') return this.inert;
        if (s.startsWith('[') && s.endsWith(']')) {
          const [attr, val] = s.slice(1, -1).split('=');
          const cleanVal = val?.replace(/['"]/g, '');
          return cleanVal !== undefined ? this.getAttribute(attr) === cleanVal : this.attributes.has(attr);
        }
        if (s.startsWith('.')) return this.classList.contains(s.slice(1));
        return this.tagName === s.toUpperCase();
      });
    }

    closest(selector: string): FakeElement | null {
      return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null;
    }

    contains(node: FakeElement | null): boolean {
      return node === this || this.children.some((child) => child.contains(node));
    }

    querySelectorAll(selector: string): FakeElement[] {
      return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }

    querySelector(selector: string): FakeElement | null {
      return this.querySelectorAll(selector)[0] ?? null;
    }

    get isConnected(): boolean {
      return document.body.contains(this);
    }

    getClientRects(): object[] {
      for (let node: FakeElement | null = this; node; node = node.parentElement) {
        if (node.hidden || node.classList.contains('hidden')) return [];
      }
      return [{}];
    }

    focus(): void {
      if (this.closest('[inert]')) return;
      document.activeElement = this;
      const event = new Event('focusin');
      Object.defineProperty(event, 'target', { value: this });
      document.dispatchEvent(event);
    }

    click(): void {
      if (!this.closest('[inert]')) this.dispatchEvent(new Event('click'));
    }

    scrollIntoView(): void {}
  }

  const dummyCtx: FakeCanvasContext = new Proxy<FakeCanvasContext>({}, {
    get: (target, key) => (key in target ? target[key] : (target[key] = () => dummyCtx)),
    set: (target, key, value) => { target[key] = value; return true; },
  });

  const body = new FakeNode('body');
  const document: FakeDocument = Object.assign(new EventTarget(), {
    createElement(tag: string): FakeElement {
      const node = new FakeNode(tag);
      if (tag.toLowerCase() === 'canvas') {
        node.width = 0;
        node.height = 0;
        node.getContext = () => dummyCtx;
      }
      return node;
    },
    body,
    activeElement: body as FakeElement,
    querySelector: (s: string) => body.querySelector(s),
    querySelectorAll: (s: string) => body.querySelectorAll(s),
  });

  const window: FakeWindow = Object.assign(new EventTarget(), {
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 720,
  });

  const globals = globalThis as unknown as {
    document?: FakeDocument;
    window?: FakeWindow;
  };
  globals.document = document;
  globals.window = window;

  return {
    document,
    window,
    key(code: string, shiftKey = false): FakeKeyEvent {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { code, shiftKey });
      document.dispatchEvent(event);
      return event;
    },
  };
}
