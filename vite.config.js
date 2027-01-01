// Dev server. Vite serves the game as separate files and compiles each one the
// first time it is asked for, in memory, so every server start begins cold.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const forwardSlashes = (path) => path.replaceAll('\\', '/');

// Folders the game never loads from. Absolute, from THIS checkout, on purpose: a `**/.claude/**` glob would also match every file of a
// checkout that itself sits in .claude/worktrees/ and silently turn off its hot reload.
const notSource = ['.claude', 'dist', 'dist-single', 'dist-audition', 'references', 'scratch'].map((folder) => forwardSlashes(resolve(root, folder)));

export const isNotSource = (path) => {
  const file = forwardSlashes(path);
  return notSource.some((folder) => file === folder || file.startsWith(`${folder}/`));
};

export default {
  // The entry module waits for local fonts even when the single-file build inlines main.
  esbuild: { supported: { 'top-level-await': true } },
  // Only the real page decides what gets pre-bundled, not any other .html left in dist-single/ or a worktree.
  optimizeDeps: { entries: ['index.html'] },
  server: {
    // Compile the game while the server starts, not while the browser waits. index.html loads boot.js and main.ts statically and
    // the music is a worker, so neither main.ts nor the worker is reached by following boot.js's own imports: each is listed.
    warmup: { clientFiles: ['./src/boot.js', './src/main.ts', './src/audio/musicWorker.js'] },
    watch: { ignored: isNotSource },
  },
};
