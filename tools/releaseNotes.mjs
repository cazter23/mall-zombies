#!/usr/bin/env node
// =============================================================================
// RELEASE NOTES ASSEMBLER
// Extracts a version section (`## vX.Y.Z`) from CHANGELOG.md and appends the
// standardized "How to Play", "Full Changelog" compare link, and licence footer
// for GitHub Releases (.github/workflows/release.yml).
//
// Usage:
//   node tools/releaseNotes.mjs v1.2.1
//   node tools/releaseNotes.mjs v1.2.1 --out release-notes.md --repo cazter23/mall-zombies
// =============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CHANGELOG = resolve(ROOT, 'CHANGELOG.md');
const DEFAULT_REPO = 'cazter23/mall-zombies';
const PAGES_URL = 'https://cazter23.github.io/mall-zombies/';

const HOW_TO_PLAY_FULL = `## How to Play

- **Play online:** ${PAGES_URL}
- **Desktop launcher:** Download the build for your OS below (Windows, Linux, or macOS x64/arm64), unzip, and run. Opens in its own window with Chrome, Edge, Brave, or Chromium (or falls back to your default browser) — no install and no internet needed.
- **Single file:** Download \`sunset-galleria.html\` and open it in Chrome or Firefox — no install, no server, no internet.
- **Verify:** Checksums are in \`SHA256SUMS.txt\`.`;

const HOW_TO_PLAY_SINGLE = `## How to Play

- **Single file:** Download \`sunset-galleria.html\` below and open it in Chrome or Firefox — no install, no server, no internet.`;

const LICENCE_FOOTER = '<sub>Bundled fonts keep their open licences (SIL OFL 1.1 / Apache 2.0); licence texts are included in `src/fonts/` and inside `sunset-galleria.html`.</sub>';

/**
 * Parse `CHANGELOG.md` into ordered `{ tag, body }` sections (newest first).
 * @param {string} markdown
 * @returns {{ tag: string, body: string }[]}
 */
export function parseChangelog(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const sections = [];
  let current = null;
  for (const line of lines) {
    const match = /^##\s+(v\d+\.\d+\.\d+(?:[-+][\w.-]+)?)\s*$/.exec(line);
    if (match) {
      if (current) sections.push({ tag: current.tag, body: current.lines.join('\n').trim() });
      current = { tag: match[1], lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push({ tag: current.tag, body: current.lines.join('\n').trim() });
  return sections;
}

/** Promote `###` / `####` headings in CHANGELOG.md by one level (`##` / `###`) for standalone GitHub Release pages. */
function promoteHeadings(body) {
  return body.replace(/^(#{3,6})(\s+)/gm, (_, hashes, space) => `${hashes.slice(1)}${space}`);
}

/**
 * Build the complete GitHub Release markdown body for `tag`, or `null` if not found in `markdown`.
 * @param {string} markdown
 * @param {string} tag
 * @param {{ repo?: string }} [options]
 * @returns {string | null}
 */
export function renderReleaseNotes(markdown, tag, { repo = DEFAULT_REPO } = {}) {
  const sections = parseChangelog(markdown);
  const index = sections.findIndex((s) => s.tag === tag);
  if (index === -1) return null;

  let body = sections[index].body;
  let mode = 'full';
  body = body.replace(/^<!--\s*how-to-play:\s*(single-file|full|none)\s*-->\s*\n*/i, (_, m) => {
    mode = m.toLowerCase();
    return '';
  }).trim();

  const parts = [promoteHeadings(body)];
  if (mode === 'full') parts.push(HOW_TO_PLAY_FULL);
  else if (mode === 'single-file') parts.push(HOW_TO_PLAY_SINGLE);

  const prev = sections[index + 1]?.tag ?? null;
  const footerLines = [];
  if (prev) footerLines.push(`**Full Changelog:** https://github.com/${repo}/compare/${prev}...${tag}`);
  footerLines.push(LICENCE_FOOTER);
  parts.push(`---\n${footerLines.join('  \n')}`);

  return `${parts.join('\n\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let tag = null;
  let outPath = null;
  let changelogPath = DEFAULT_CHANGELOG;
  let repo = DEFAULT_REPO;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out') outPath = args[++i];
    else if (a === '--changelog') changelogPath = resolve(args[++i]);
    else if (a === '--repo') repo = args[++i];
    else if (!a.startsWith('-') && !tag) tag = a;
  }

  if (!tag) {
    console.error('Usage: node tools/releaseNotes.mjs <vX.Y.Z> [--out <file>] [--repo <owner/repo>]');
    process.exit(1);
  }

  const markdown = readFileSync(changelogPath, 'utf8');
  const rendered = renderReleaseNotes(markdown, tag, { repo });
  if (!rendered) {
    console.error(`releaseNotes: no "## ${tag}" section found in ${changelogPath}`);
    process.exit(2);
  }

  if (outPath) writeFileSync(outPath, rendered, 'utf8');
  else process.stdout.write(rendered);
}
