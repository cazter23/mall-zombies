// Settings/Controls sit above another menu (and Controls can open on top of Settings).
// A shared stack keeps only the topmost modal active, handles Escape/Tab for that modal alone,
// and restores pre-modal inert states cleanly even when modals close in any order.
const stack = [];
let baselineInert = null;

function syncInert() {
  const bodyChildren = [...document.body.children];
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
  const top = stack.at(-1).root;
  for (const node of bodyChildren) node.inert = node !== top;
}

export function createModal(root, onClose) {
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.tabIndex = -1;
  let previousFocus = null;
  let openState = false;
  const entry = { root };
  const controls = () => [...root.querySelectorAll('button, input, select, [tabindex]')]
    .filter((node) => !node.disabled && node.tabIndex >= 0 && node.getClientRects().length);
  const focusFirst = () => (controls()[0] ?? root).focus();
  const isTop = () => stack.at(-1) === entry;

  function keydown(event) {
    if (!isTop()) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      onClose();
    } else if (event.code === 'Tab') {
      const nodes = controls();
      const i = nodes.indexOf(document.activeElement);
      event.preventDefault();
      const next = i < 0 ? (event.shiftKey ? nodes.length - 1 : 0)
        : (i + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
      (nodes[next] ?? root).focus();
    }
  }
  function focusin(event) {
    if (!isTop()) return;
    if (!root.contains(event.target)) focusFirst();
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
      if (previousFocus?.isConnected && !previousFocus.closest('[inert], .hidden')) previousFocus.focus();
    },
  };
}
