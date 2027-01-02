// The docs keep up with the code: every source file has an entry in docs/folder-structure.md, every test file is described
// in docs/tests.md, and every doc that CLAUDE.md points to exists. (Several tools add files; this is what stops the docs
// drifting again. To fix a failure, add the missing one-line entry rather than loosening the test.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const read = (path: string): string => readFileSync(path, 'utf8');

function filesUnder(dir: string, keep: (name: string) => boolean): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && keep(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

test('every source file has an entry in docs/folder-structure.md', () => {
  const doc = read('docs/folder-structure.md');
  const missing = filesUnder('src', (name) => /\.(js|ts|css)$/.test(name)).filter((file) => !doc.includes(basename(file)));
  assert.deepEqual(missing, [], `add a line for each to docs/folder-structure.md, under its folder: ${missing.join(', ')}`);
});

test('every test file is described in docs/tests.md', () => {
  const doc = read('docs/tests.md');
  const missing = readdirSync('tests').filter((name) => /\.test\.[jt]s$/.test(name))
    .filter((name) => !doc.includes(name) && !new RegExp(`\\b${name.replace(/\.test\.[jt]s$/, '')}\\b`).test(doc));
  assert.deepEqual(missing, [], `describe each in docs/tests.md: ${missing.join(', ')}`);
});

test('every doc CLAUDE.md points to exists', () => {
  const linked = [...new Set(read('CLAUDE.md').match(/docs\/[\w./-]+\.md/g) ?? [])];
  assert.ok(linked.length >= 5, 'CLAUDE.md links its docs');
  const missing = linked.filter((path) => !existsSync(path));
  assert.deepEqual(missing, [], `CLAUDE.md links to docs that don't exist: ${missing.join(', ')}`);
});

// Parse the indented folder tree in docs/folder-structure.md (first fenced block), tracking the
// directory stack by indentation. Wrapped description lines sit far deeper than their entry, so
// prose and file names mentioned in descriptions are never mistaken for tree entries.
function treeFiles(doc: string): string[] {
  const block = doc.match(/```\r?\n([\s\S]*?)\r?\n```/)?.[1] ?? '';
  const stack: Array<{ indent: number; name: string }> = []; // { indent, name } of open directories
  const files: string[] = [];
  let lastIndent = -1;
  for (const line of block.split(/\r?\n/)) {
    const m = line.match(/^( *)([^\s]+)/);
    if (!m) continue;
    const indent = m[1].length;
    const name = m[2];
    if (lastIndent >= 0 && indent > lastIndent + 2) continue; // wrapped prose
    if (!/^[\w.-]+\/?$/.test(name)) continue; // wildcards / placeholders
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack.map((dir) => dir.name).join('/');
    if (name.endsWith('/')) stack.push({ indent, name: name.slice(0, -1) });
    else if (/\.(js|ts|mjs|css|html)$/.test(name)) files.push(parent ? `${parent}/${name}` : name);
    lastIndent = indent;
  }
  return files;
}

test('files listed in docs/folder-structure.md exist', () => {
  const listed = treeFiles(read('docs/folder-structure.md')).filter((path) => /^(src|tools)\//.test(path));
  assert.ok(listed.length > 100, 'the folder tree lists the source and tool files');
  const missing = listed.filter((path) => !existsSync(path));
  assert.deepEqual(missing, [], `remove or update stale entries in docs/folder-structure.md: ${missing.join(', ')}`);
});

test('source modules named in CLAUDE.md exist', () => {
  const pattern = /(?:src\/)?(?:core|player|weapons|zombies|game|config|maps|world|fx|audio|ui)\/[\w/-]+\.(?:ts|js)\b/g;
  const refs = [...new Set(read('CLAUDE.md').match(pattern) ?? [])]
    .filter((path) => !/[*?<>{}]|\.\.\./.test(path));
  assert.ok(refs.length >= 5, 'CLAUDE.md names source modules');
  const missing = refs.filter((path) => !existsSync(path.startsWith('src/') ? path : `src/${path}`));
  assert.deepEqual(missing, [], `CLAUDE.md names modules that don't exist: ${missing.join(', ')}`);
});
