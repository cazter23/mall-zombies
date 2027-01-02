// =============================================================================
// FAST DEV SERVER (`npm run dev`): bundles the game in memory with esbuild so
// the browser loads ~3 files instead of Vite's 660+ unbundled modules + 22 MB
// of inline sourcemaps. Static assets (.mp3, .woff2, .png) stream straight from
// disk on demand, CSS hot-swaps without reloading, and JS or TS edits rebuild in ~200 ms.
// =============================================================================

import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { createReadStream, existsSync, readFileSync, statSync, watch } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Resolve Vite-style `?url` asset imports (PA clips, CC0 SFX, studio tracks) into
// plain root-relative URL strings served from disk, with zero extra HTTP module fetches.
const urlAssetPlugin = {
  name: 'url-assets',
  setup(build) {
    build.onResolve({ filter: /\?url$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -4)),
      namespace: 'url-asset',
    }));
    build.onLoad({ filter: /.*/, namespace: 'url-asset' }, (args) => ({
      contents: `export default ${JSON.stringify('/' + relative(root, args.path).replaceAll('\\', '/'))};`,
      loader: 'js',
    }));
  },
};

// `src/fonts/fonts.css` is linked directly in <head> so its relative `./files/*.woff2`
// URLs stream straight from disk; stub its import when bundling `src/boot.js`.
const externalFontsCssPlugin = {
  name: 'external-fonts-css',
  setup(build) {
    build.onResolve({ filter: /fonts\/fonts\.css$/ }, (args) => ({
      path: args.path,
      namespace: 'external-fonts-css',
    }));
    build.onLoad({ filter: /.*/, namespace: 'external-fonts-css' }, () => ({
      contents: '',
      loader: 'js',
    }));
  },
};

const bundles = new Map();
const clients = new Set();

function storeOutput(result) {
  for (const file of result.outputFiles) {
    const key = '/' + relative(root, file.path).replaceAll('\\', '/');
    bundles.set(key, Buffer.from(file.contents));
  }
}

const commonBuild = {
  bundle: true,
  format: 'esm',
  target: 'es2022',
  write: false,
  outdir: join(root, '__dev'),
  sourcemap: 'linked',
  define: {
    'import.meta.env.DEV': 'true',
    'import.meta.env.PROD': 'false',
    'import.meta.env.MODE': '"development"',
  },
  plugins: [urlAssetPlugin],
};

const t0 = Date.now();
const [bootCtx, mainCtx, workerCtx] = await Promise.all([
  esbuild.context({ ...commonBuild, plugins: [externalFontsCssPlugin, urlAssetPlugin], entryPoints: { boot: join(root, 'src', 'boot.js') } }),
  esbuild.context({ ...commonBuild, entryPoints: { main: join(root, 'src', 'main.ts') } }),
  esbuild.context({ ...commonBuild, entryPoints: { musicWorker: join(root, 'src', 'audio', 'musicWorker.ts') } }),
]);

storeOutput(await bootCtx.rebuild());
storeOutput(await mainCtx.rebuild());
storeOutput(await workerCtx.rebuild());
const initialMs = Date.now() - t0;

const LIVE_RELOAD_SNIPPET = `
<script>
(() => {
  const es = new EventSource('/__dev/events');
  es.onmessage = (e) => {
    if (e.data === 'css') {
      const stamp = Date.now();
      for (const [id, href] of [['dev-boot-css', '/__dev/boot.css'], ['dev-main-css', '/__dev/main.css']]) {
        const link = document.getElementById(id);
        if (link) link.href = href + '?t=' + stamp;
      }
    } else if (e.data === 'reload') {
      location.reload();
    }
  };
})();
</script>`;

function renderIndex() {
  const raw = readFileSync(join(root, 'index.html'), 'utf8');
  return raw
    .replace(
      '</head>',
      `    <link rel="stylesheet" href="/src/fonts/fonts.css" />\n    <link id="dev-boot-css" rel="stylesheet" href="/__dev/boot.css" />\n    <link id="dev-main-css" rel="stylesheet" href="/__dev/main.css" />\n  </head>`,
    )
    .replace(
      /<script[^>]*src="\/src\/boot\.js"[^>]*><\/script>/i,
      `<script type="module" src="/__dev/boot.js"></script>`,
    )
    .replace(
      /<script[^>]*src="\/src\/main\.ts"[^>]*><\/script>/i,
      `<script type="module" src="/__dev/main.js"></script>${LIVE_RELOAD_SNIPPET}`,
    );
}

function sendFile(req, res, filePath, cacheControl) {
  const stat = statSync(filePath);
  const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.writeHead(206, {
          'Content-Type': type,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Cache-Control': cacheControl,
        });
        createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
  });
  createReadStream(filePath).pipe(res);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/__dev/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    const html = renderIndex();
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  if (bundles.has(pathname)) {
    const buf = bundles.get(pathname);
    res.writeHead(200, {
      'Content-Type': MIME[extname(pathname)] ?? 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'no-store',
    });
    res.end(buf);
    return;
  }

  const candidate = resolve(root, '.' + pathname);
  if (candidate.startsWith(root) && existsSync(candidate) && statSync(candidate).isFile()) {
    const ext = extname(candidate).toLowerCase();
    const cache = ext === '.woff2' || ext === '.mp3' ? 'public, max-age=3600' : 'no-store';
    sendFile(req, res, candidate, cache);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

function broadcast(msg) {
  for (const client of clients) client.write(`data: ${msg}\n\n`);
}

let timer = null;
let pendingCssOnly = true;
let rebuilding = false;
let rerunNeeded = false;

async function triggerRebuild() {
  if (rebuilding) {
    rerunNeeded = true;
    return;
  }
  rebuilding = true;
  const cssOnly = pendingCssOnly;
  pendingCssOnly = true;
  const start = Date.now();
  try {
    storeOutput(await bootCtx.rebuild());
    storeOutput(await mainCtx.rebuild());
    if (!cssOnly) storeOutput(await workerCtx.rebuild());
    const ms = Date.now() - start;
    console.log(`[dev] rebuilt ${cssOnly ? 'css' : 'bundle'} in ${ms} ms`);
    broadcast(cssOnly ? 'css' : 'reload');
  } catch (err) {
    console.error('[dev] rebuild failed:\n' + (err?.message ?? err));
  } finally {
    rebuilding = false;
    if (rerunNeeded) {
      rerunNeeded = false;
      triggerRebuild();
    }
  }
}

const watcher = watch(join(root, 'src'), { recursive: true }, (_event, filename) => {
  if (!filename) return;
  const ext = extname(filename).toLowerCase();
  if (ext !== '.js' && ext !== '.ts' && ext !== '.css') return;
  if (ext !== '.css') pendingCssOnly = false;
  clearTimeout(timer);
  timer = setTimeout(triggerRebuild, 60);
});

const args = process.argv.slice(2);
const portIdx = args.indexOf('--port');
const strictPort = args.includes('--strictPort');
const hostIdx = args.indexOf('--host');
const explicitHost = hostIdx !== -1 ? (args[hostIdx + 1] && !args[hostIdx + 1].startsWith('--') ? args[hostIdx + 1] : '0.0.0.0') : null;
let port = portIdx !== -1 ? Number(args[portIdx + 1]) || 5173 : 5173;

// On Windows, a process bound only to ::1 (or only to 127.0.0.1) still lets
// another process bind the other address on the same port, then `localhost`
// routes to the wrong app. Probe both stacks before claiming a port.
function canBind(p, h) {
  return new Promise((res) => {
    const probe = createNetServer();
    probe.once('error', (err) => res(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'));
    probe.once('listening', () => probe.close(() => res(true)));
    probe.listen({ port: p, host: h, exclusive: true });
  });
}

async function findFreePort(startPort) {
  let p = startPort;
  while (true) {
    const hosts = explicitHost ? [explicitHost] : ['127.0.0.1', '::1'];
    const checks = await Promise.all(hosts.map((h) => canBind(p, h)));
    if (checks.every(Boolean)) return p;
    if (strictPort) {
      console.error(`Port ${p} is already in use.`);
      process.exit(1);
    }
    p += 1;
  }
}

port = await findFreePort(port);
server.listen({ port, host: explicitHost ?? 'localhost', exclusive: true }, () => {
  const shownHost = !explicitHost || explicitHost === '127.0.0.1' ? 'localhost' : explicitHost;
  console.log(`\n  Sunset Galleria dev server ready in ${initialMs} ms`);
  console.log(`  ➜  Local:   http://${shownHost}:${port}/\n`);
});

function shutdown() {
  watcher.close();
  server.close();
  Promise.all([bootCtx.dispose(), mainCtx.dispose(), workerCtx.dispose()]).finally(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
