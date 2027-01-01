// The default browser storage probe shared by the persistent save modules (settings, Save & Quit, career stats,
// guide, skins, challenge pins). Reading `globalThis.localStorage` directly in Node 25+ emits an
// ExperimentalWarning on every test file when --localstorage-file was not provided; centralized here so we can
// avoid that warning while still honoring assigned mocks and blocked-storage errors.

/** The key/value surface the save modules need from browser storage. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** True for Node's own lazy `localStorage` accessor, which warns on read without --localstorage-file. */
function isNodeBuiltinGetter(get: () => unknown): boolean {
  if (typeof process === 'undefined' || !process.versions?.node) return false;
  const source = Function.prototype.toString.call(get);
  return source.includes('internal/webstorage')
    || source.includes('lazyLocalStorage')
    || source.includes('--localstorage-file');
}

/** Read Node's accessor with only its "not available" ExperimentalWarning filtered out (restored synchronously). */
function readNodeGetter(get: () => unknown): unknown {
  const emitWarning = process.emitWarning;
  try {
    process.emitWarning = ((warning: unknown, ...rest: unknown[]) => {
      const message = typeof warning === 'string' ? warning : warning instanceof Error ? warning.message : '';
      if (message.includes('localStorage is not available')) return;
      return (emitWarning as unknown as (...args: unknown[]) => void).call(process, warning, ...rest);
    }) as typeof process.emitWarning;
    return get.call(globalThis);
  } finally {
    process.emitWarning = emitWarning;
  }
}

/** Return the default storage, or null when there is none. Callers handle a throwing (blocked) store themselves. */
export function getDefaultStorage(): StorageLike | null {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  // Assigned mocks (and Object.defineProperty with a value) replace Node's accessor with a plain data property.
  if (desc && 'value' in desc) return (desc.value as StorageLike | null | undefined) ?? null;
  if (desc && typeof desc.get === 'function') {
    // Node's accessor also has a setter: `globalThis.localStorage = mock` stores the mock behind this getter.
    if (isNodeBuiltinGetter(desc.get)) return (readNodeGetter(desc.get) as StorageLike | null | undefined) ?? null;
    // A custom accessor (e.g. a test simulating blocked storage): let its error reach the caller's try/catch,
    // which distinguishes a blocked store from "no browser storage at all".
    return (desc.get.call(globalThis) as StorageLike | null | undefined) ?? null;
  }
  if (typeof window !== 'undefined') {
    try {
      return window.localStorage ?? null;
    } catch {
      return null; // SecurityError / blocked storage
    }
  }
  return null;
}
