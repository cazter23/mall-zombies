// Settings/Controls sit above another menu (and Controls can open on top of Settings).
// A shared stack keeps only the topmost modal active, handles Escape/Tab for that modal alone,
// and restores pre-modal inert states cleanly even when modals close out of order.
type InertNode = Element & { inert?: boolean };
interface ModalEntry {
  root: HTMLElement;
}
interface ControlElement extends HTMLElement {
  disabled?: boolean;
}
interface FocusableElement extends Element {
  focus(options?: FocusOptions): void;
}

const stack: ModalEntry[] = [];
let baselineInert: [InertNode, boolean | undefined][] | null = null;

function isFocusable(node: Element | null): node is FocusableElement {
  return Boolean(node && 'focus' in node && typeof node.focus === 'function');
}

function syncInert(): void {
  const bodyChildren: InertNode[] = [...document.body.children];
  for (let i = stack.length - 1; i >= 0; i--) {
    if (!bodyChildren.includes(stack[i].root)) stack.splice(i, 1);
  }
  if (!stack.length) {
    if (baselineInert) {
      for (const [node, inert] of baselineInert) node.inert = inert;
      baselineInert = null;
    }
    return;
  }
  if (!baselineInert) {
    baselineInert = bodyChildren.map((node) => [node, node.inert]);
  }
  const top = stack.at(-1)?.root;
  for (const node of bodyChildren) node.inert = node !== top;
}

export interface Modal {
  open(): void;
  close(): void;
}

export function createModal(root: HTMLElement, onClose: () => void): Modal {
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.tabIndex = -1;
  let previousFocus: Element | null = null;
  let openState = false;
  const entry: ModalEntry = { root };
  const controls = (): ControlElement[] => [...root.querySelectorAll<ControlElement>('button, input, select, [tabindex]')]
    .filter((node) => !node.disabled && node.tabIndex >= 0 && node.getClientRects().length);
  const focusFirst = (): void => (controls()[0] ?? root).focus();
  const isTop = (): boolean => stack.at(-1) === entry;

  function keydown(event: KeyboardEvent): void {
    if (!isTop()) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      onClose();
    } else if (event.code === 'Tab') {
      const nodes = controls();
      const i = nodes.findIndex((node) => node === document.activeElement);
      event.preventDefault();
      const next = i < 0 ? (event.shiftKey ? nodes.length - 1 : 0)
        : (i + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
      const target = next >= 0 && next < nodes.length ? nodes[next] : root;
      target.focus();
    }
  }
  function focusin(event: FocusEvent): void {
    if (!isTop()) return;
    if (!root.contains(event.target as Node | null)) focusFirst();
  }

  return {
    open() {
      if (openState) return;
      openState = true;
      previousFocus = document.activeElement;
      root.classList.remove('hidden');
      stack.push(entry);
      syncInert();
      document.addEventListener('keydown', keydown, { capture: true });
      document.addEventListener('focusin', focusin, { capture: true });
      focusFirst();
    },
    close() {
      if (!openState) return;
      openState = false;
      document.removeEventListener('keydown', keydown, { capture: true });
      document.removeEventListener('focusin', focusin, { capture: true });
      root.classList.add('hidden');
      const idx = stack.indexOf(entry);
      if (idx >= 0) stack.splice(idx, 1);
      syncInert();
      if (previousFocus?.isConnected && !previousFocus.closest('[inert], .hidden') && isFocusable(previousFocus)) previousFocus.focus();
    },
  };
}
