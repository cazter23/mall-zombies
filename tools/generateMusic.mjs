// =============================================================================
// GENERATE MUSIC: calls Gemini API v1beta Interactions (lyria-3-clip-preview /
// lyria-4) to generate MP3 soundtrack files and sibling .json metadata.
//
// Usage:
//   Single: node tools/generateMusic.mjs --out path.mp3 --prompt "..." [--model lyria-3-clip-preview] [--previous-id id] [--force]
//   Batch:  node tools/generateMusic.mjs --batch path/to/batch.json [--force]
//
// Batch JSON is an array of { id, out, prompt, model?, previousId? }.
// Existing output files are skipped unless --force is passed.
// =============================================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const API_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';
const DEFAULT_MODEL = 'lyria-3-clip-preview';
const TIMEOUT_MS = 300_000;

function loadApiKey() {
  if (process.env.GEMINI_API_KEY?.trim()) return process.env.GEMINI_API_KEY.trim();
  const envPath = resolve('.env');
  if (!existsSync(envPath)) return null;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== 'GEMINI_API_KEY') continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val) return val;
  }
  return null;
}

function parseArgs(argv) {
  const args = { force: false, model: DEFAULT_MODEL };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') args.force = true;
    else if (a === '--batch') args.batch = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--prompt') args.prompt = argv[++i];
    else if (a === '--model') args.model = argv[++i];
    else if (a === '--previous-id') args.previousId = argv[++i];
    else if (a === '--id') args.id = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function extractOutput(data) {
  let audioData = null;
  let mimeType = null;
  const texts = [];

  if (Array.isArray(data.steps)) {
    for (const step of data.steps) {
      if (step?.type !== 'model_output') continue;
      for (const block of step.content ?? []) {
        if (block?.type === 'audio' && block.data) {
          audioData = block.data;
          mimeType = block.mime_type ?? block.mimeType ?? 'audio/mpeg';
        } else if (block?.type === 'text' && block.text) {
          texts.push(block.text);
        }
      }
    }
  }

  if (!audioData && data.output_audio?.data) {
    audioData = data.output_audio.data;
    mimeType = data.output_audio.mime_type ?? data.output_audio.mimeType ?? 'audio/mpeg';
  }
  if (!texts.length && data.output_text) {
    texts.push(data.output_text);
  }

  return {
    audioData,
    mimeType,
    text: texts.join('\n').trim(),
  };
}

function describeShape(data) {
  const topKeys = Object.keys(data ?? {});
  const stepSummary = Array.isArray(data?.steps)
    ? data.steps.map((s) => ({
      type: s?.type,
      contentTypes: Array.isArray(s?.content) ? s.content.map((c) => c?.type) : undefined,
    }))
    : undefined;
  return JSON.stringify({ topKeys, status: data?.status, error: data?.error, stepSummary });
}

async function generateOne(apiKey, item, force) {
  const model = item.model || DEFAULT_MODEL;
  const outPath = resolve(item.out);
  const metaPath = `${outPath}.json`;
  const label = item.id || item.out;

  if (!force && existsSync(outPath)) {
    console.log(`[skip] ${label} (already exists at ${item.out})`);
    return;
  }

  const body = { model, input: item.prompt };
  if (item.previousId) body.previous_interaction_id = item.previousId;

  console.log(`[gen]  ${label} (${model}) -> ${item.out}`);
  const started = Date.now();
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Api-Revision': API_REVISION,
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} for ${label}: ${errText.slice(0, 1000)}`);
  }

  const data = await res.json();
  const { audioData, mimeType, text } = extractOutput(data);
  if (!audioData) {
    throw new Error(`No audio block returned for ${label}. Response shape: ${describeShape(data)}`);
  }

  const buffer = Buffer.from(audioData, 'base64');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, buffer);
  const meta = {
    id: data.id ?? null,
    model,
    prompt: item.prompt,
    mimeType,
    bytes: buffer.length,
    text,
  };
  writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`[done] ${label}: ${(buffer.length / 1024).toFixed(1)} KB (${mimeType}) in ${elapsed}s`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY not found in environment or .env');
    process.exit(1);
  }

  let items;
  if (args.batch) {
    const batchPath = resolve(args.batch);
    const parsed = JSON.parse(readFileSync(batchPath, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('Batch file must be a JSON array');
    items = parsed;
  } else if (args.out && args.prompt) {
    items = [{
      id: args.id || args.out,
      out: args.out,
      prompt: args.prompt,
      model: args.model,
      previousId: args.previousId,
    }];
  } else {
    throw new Error('Provide either --batch <file> or both --out <path> and --prompt <text>');
  }

  for (const item of items) {
    await generateOne(apiKey, item, args.force);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
