import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fonts } from '../src/config/fonts.ts';
import { waitForFonts } from '../src/core/fontsReady.ts';

type FontLoadFn = (font: string, text?: string) => Promise<unknown>;
const fakeDoc = (load: FontLoadFn) => ({ fonts: { load } });

test('startup waits for every canvas font before it continues', async () => {
  const asked: string[] = [];
  let finish: (value?: unknown) => void = () => {};
  const doc = fakeDoc((font) => { asked.push(font); return new Promise((resolve) => { finish = resolve; }); });
  let done = false;
  const wait = waitForFonts(doc, { canvas: ['400 40px "A"'], sampleText: 'Aa', maxWaitMs: 1000 }).then(() => { done = true; });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(asked, ['400 40px "A"']);
  assert.equal(done, false);
  finish();
  await wait;
  assert.equal(done, true);
});

test('a stuck network or a failed font never stops the game starting', async () => {
  await waitForFonts(fakeDoc(() => new Promise(() => {})), { canvas: ['x'], sampleText: 'Aa', maxWaitMs: 5 });
  await waitForFonts(fakeDoc(() => Promise.reject(new Error('offline'))), { canvas: ['x'], sampleText: 'Aa', maxWaitMs: 1000 });
});

test('the page boots through the wait, and the fonts come from the local bundle, not a font host', () => {
  const html = readFileSync('index.html', 'utf8');
  const splash = html.indexOf('src="/src/boot.ts"');
  assert.ok(splash >= 0 && splash < html.indexOf('src="/src/main.ts"'));
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(html), 'index.html must not load fonts from the network');
  const boot = readFileSync('src/boot.ts', 'utf8');
  assert.ok(boot.includes("./fonts/fonts.css"));
  const main = readFileSync('src/main.ts', 'utf8');
  const wait = main.indexOf('await waitForFonts(document, fonts)');
  assert.ok(wait >= 0 && wait < main.indexOf('new THREE.WebGLRenderer'), 'pause before startup even when main is inlined');
  assert.ok(fonts.canvas.length > 0);
});

test('one failed face does not cause the rest of the signs to use fallback fonts', async () => {
  let finish: (value?: unknown) => void = () => {};
  let ready = false;
  const doc = fakeDoc(font => font === 'missing' ? Promise.reject(new Error('missing')) : new Promise(resolve => { finish = resolve; }));
  const wait = waitForFonts(doc, { canvas: ['missing', 'local'], sampleText: 'Aa', maxWaitMs: 1000 }).then(() => { ready = true; });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(ready, false);
  finish();
  await wait;
});
