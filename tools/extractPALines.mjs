// =============================================================================
// EXTRACT PA LINES: imports config modules that define PA announcements,
// collects every unique static/pooled line (skipping {placeholder} templates),
// assigns deterministic sha256 IDs (pa_<8-hex>), and writes
// scratch/pa-manifest.json.
// =============================================================================

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import * as arenas from '../src/config/arenas.js';
import * as bosses from '../src/config/bosses.js';
import * as bossRush from '../src/config/bossRush.ts';
import * as clawMachine from '../src/config/clawMachine.js';
import * as closingTime from '../src/config/closingTime.js';
import * as economy from '../src/config/economy.js';
import * as feel from '../src/config/feel.js';
import * as guide from '../src/config/guide.js';
import * as kiosk from '../src/config/kiosk.js';
import * as lostFound from '../src/config/lostFound.js';
import * as powerUps from '../src/config/powerUps.js';
import * as returnQuest from '../src/config/returnQuest.js';
import * as save from '../src/config/save.js';
import * as shutters from '../src/config/shutters.js';
import * as skins from '../src/config/skins.js';
import * as upgrades from '../src/config/upgrades.js';
import * as wardrobe from '../src/config/wardrobe.js';
import * as workshop from '../src/config/workshop.js';
import * as zombies from '../src/config/zombies.ts';

const MODULES = {
  arenas,
  bosses,
  bossRush,
  clawMachine,
  closingTime,
  economy,
  feel,
  guide,
  kiosk,
  lostFound,
  powerUps,
  returnQuest,
  save,
  shutters,
  skins,
  upgrades,
  wardrobe,
  workshop,
  zombies,
};

// Keys whose object values are known PA announcement objects.
const PA_KEYS = new Set([
  'pa',
  'introBanner',
  'encoreBanner',
  'defeatBanner',
  'helmetPopLine',
  'spawnLine',
  'loadedPa',
  'runIntro',
  'claimPa',
]);

// Hardcoded PA lines emitted directly outside config files.
const EXTRA_LINES = [
  { source: 'createGame.js:secondChance', text: 'Second Chance redeemed. Please return to your shift.' },
];

// Non-PA kickers that belong to UI menus/boards rather than spoken announcements.
const SKIP_KICKERS = new Set([
  'Extra Modes',
  'Personnel · Goals you may set yourself',
  'Property of Human Resources · Do not remove from the break room',
]);

const seen = new Set();
const skippedDynamic = [];
const manifest = [];

function hashId(text) {
  return `pa_${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
}

function addLine(raw, source) {
  if (typeof raw !== 'string') return;
  const text = raw.trim();
  if (!text) return;
  if (text.includes('{') && text.includes('}')) {
    skippedDynamic.push({ source, text });
    return;
  }
  if (seen.has(text)) return;
  seen.add(text);
  manifest.push({ id: hashId(text), text, source });
}

function collectFromPaObject(obj, source) {
  if (!obj || typeof obj !== 'object') return;
  if (obj.kicker && SKIP_KICKERS.has(obj.kicker)) return;
  if (typeof obj.text === 'string') addLine(obj.text, source);
  if (Array.isArray(obj.lines)) {
    for (const line of obj.lines) {
      if (typeof line === 'string') addLine(line, source);
    }
  } else if (obj.lines && typeof obj.lines === 'object') {
    // Area-keyed pools like shutters.opening.welcome.lines = { hallway: [...], ... }
    for (const [k, v] of Object.entries(obj.lines)) {
      if (Array.isArray(v)) {
        for (const line of v) {
          if (typeof line === 'string') addLine(line, `${source}.lines.${k}`);
        }
      }
    }
  }
  // Pooled sub-fields like shoplifter.pa = { kicker, theft: [...], recovered: [...], escaped: [...] }
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'kicker' || k === 'text' || k === 'lines' || k === 'priority' || k === 'ifQuiet' || k === 'archiveOnly' || k === 'keep' || k === 'flavor') continue;
    if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
      for (const s of v) addLine(s, `${source}.${k}`);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (typeof v.kicker === 'string' && (typeof v.text === 'string' || Array.isArray(v.lines))) {
        collectFromPaObject(v, `${source}.${k}`);
      }
    }
  }
}

function walk(value, path, visited) {
  if (!value || typeof value !== 'object') return;
  if (visited.has(value)) return;
  visited.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      walk(value[i], `${path}[${i}]`, visited);
    }
    return;
  }

  // Direct PA object detection: has kicker + (text | lines)
  const hasKicker = typeof value.kicker === 'string';
  const hasPayload = typeof value.text === 'string' || Array.isArray(value.lines) || (value.lines && typeof value.lines === 'object');
  if (hasKicker && hasPayload && !SKIP_KICKERS.has(value.kicker)) {
    collectFromPaObject(value, path);
  }

  for (const [k, v] of Object.entries(value)) {
    if (!v || typeof v !== 'object') continue;
    const childPath = `${path}.${k}`;
    if (PA_KEYS.has(k)) {
      collectFromPaObject(v, childPath);
    } else if (k === 'phases' && !Array.isArray(v)) {
      for (const [pk, pv] of Object.entries(v)) {
        if (pv && typeof pv === 'object' && typeof pv.kicker === 'string') {
          collectFromPaObject(pv, `${childPath}.${pk}`);
        }
      }
    } else if (k === 'line' && typeof v.kicker === 'string') {
      collectFromPaObject(v, childPath);
    }
    walk(v, childPath, visited);
  }
}

for (const [modName, mod] of Object.entries(MODULES)) {
  const visited = new Set();
  walk(mod, modName, visited);
}

for (const extra of EXTRA_LINES) {
  addLine(extra.text, extra.source);
}

// Sanity check: check for hash collisions
const ids = new Set();
for (const item of manifest) {
  if (ids.has(item.id)) {
    throw new Error(`Hash collision for ${item.id}: ${item.text}`);
  }
  ids.add(item.id);
}

const outPath = resolve('scratch/pa-manifest.json');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(manifest.map(({ id, text }) => ({ id, text })), null, 2)}\n`);

console.log(`Extracted ${manifest.length} unique static PA lines -> scratch/pa-manifest.json`);
console.log(`Skipped ${skippedDynamic.length} dynamic template lines containing {placeholders}`);
const byMod = {};
for (const m of manifest) {
  const top = m.source.split('.')[0];
  byMod[top] = (byMod[top] || 0) + 1;
}
console.log('By module:', byMod);
