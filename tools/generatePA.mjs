// =============================================================================
// GENERATE PA: calls Gemini API v1beta Voice Design (/v1beta/voices) and
// Interactions TTS (/v1beta/interactions with gemini-3.8-flash-tts) to design
// custom mall PA voices and synthesize WAV clips with sibling .json metadata.
//
// Usage:
//   Audition: node tools/generatePA.mjs --audition [--force]
//   Single:   node tools/generatePA.mjs --voice <id> --text "..." --out path.wav [--style "..."] [--mime audio/mp3] [--force]
//   Batch:    node tools/generatePA.mjs --batch scratch/pa-manifest.json --voice <id> --out-dir src/audio/pa [--concurrency 1] [--rpm 9] [--style "..."] [--mime audio/mp3] [--index src/audio/paClips.js] [--force]
//   Index:    node tools/generatePA.mjs --write-index src/audio/paClips.js --batch scratch/pa-manifest.json --out-dir src/audio/pa
//
// Existing output files are skipped unless --force is passed.
// =============================================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';

const VOICES_URL = 'https://generativelanguage.googleapis.com/v1beta/voices';
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';
const DEFAULT_MODEL = 'gemini-3.8-flash-tts';
const TIMEOUT_MS = 120_000;

const AUDITION_DIR = 'scratch/pa-previews';
const AUDITION_LINE = 'Attention Sunset Galleria shoppers: cleanup on aisle four. And aisle five. Please keep your arms inside the perimeter, and thank you for shopping at Sunset Galleria.';

const AUDITION_OPTIONS = [
  {
    key: 'corporate',
    file: 'option1-corporate.wav',
    label: 'Option 1 — Polite Corporate Deadpan',
    displayName: 'Sunset Galleria PA — Corporate Deadpan',
    gender: 'male',
    languageCode: 'en-US',
    prompt: 'A smooth, mid-baritone American male in his late 30s with the polished, impeccably courteous tone of a 1990s upscale department-store intercom announcer. Even-paced, reassuring, warmly professional, and completely unfazed by anything unusual.',
    style: 'calm, polite, matter-of-fact mall PA announcement, smooth and completely unfazed',
  },
  {
    key: 'hostess',
    file: 'option2-hostess.wav',
    label: 'Option 2 — Perky Galleria Hostess',
    displayName: 'Sunset Galleria PA — Perky Hostess',
    gender: 'female',
    languageCode: 'en-US',
    prompt: 'A bright, breezy American woman in her late 20s with the sparkling, relentlessly upbeat voice of a 1990s suburban shopping mall hospitality hostess. Crisp diction, warm customer-service smile heard in every syllable, bubbly and cheerful.',
    style: 'bright, cheerful, relentlessly upbeat 1990s mall PA hostess',
  },
  {
    key: 'nightshift',
    file: 'option3-nightshift.wav',
    label: 'Option 3 — Tired Night-Shift Manager',
    displayName: 'Sunset Galleria PA — Night-Shift Manager',
    gender: 'male',
    languageCode: 'en-US',
    prompt: 'A dry, slightly raspy American man in his mid-40s who works the closing shift as a retail mall manager. Low-key, unhurried, mildly weary, deadpan delivery as if reading from a laminated binder near the end of a long double shift.',
    style: 'dry, tired, deadpan closing-shift mall manager on the intercom',
  },
];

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
  const args = { force: false, audition: false, model: DEFAULT_MODEL, concurrency: 6, mime: null, rpm: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') args.force = true;
    else if (a === '--audition') args.audition = true;
    else if (a === '--batch') args.batch = argv[++i];
    else if (a === '--out-dir') args.outDir = argv[++i];
    else if (a === '--concurrency') args.concurrency = Math.max(1, Number(argv[++i]) || 6);
    else if (a === '--rpm') args.rpm = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--mime') args.mime = argv[++i];
    else if (a === '--index') args.index = argv[++i];
    else if (a === '--write-index') args.writeIndex = argv[++i];
    else if (a === '--voice') args.voice = argv[++i];
    else if (a === '--text') args.text = argv[++i];
    else if (a === '--style') args.style = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--model') args.model = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function extractAudio(data) {
  if (Array.isArray(data.steps)) {
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const step = data.steps[i];
      if (step?.type !== 'model_output') continue;
      for (let j = (step.content?.length ?? 0) - 1; j >= 0; j--) {
        const block = step.content[j];
        if (block?.type === 'audio' && block.data) {
          return {
            audioData: block.data,
            mimeType: block.mime_type ?? block.mimeType ?? 'audio/wav',
          };
        }
      }
    }
  }
  if (data.output_audio?.data) {
    return {
      audioData: data.output_audio.data,
      mimeType: data.output_audio.mime_type ?? data.output_audio.mimeType ?? 'audio/wav',
    };
  }
  return { audioData: null, mimeType: null };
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

export async function createVoice(apiKey, { displayName, gender, languageCode = 'en-US', prompt, model = DEFAULT_MODEL }) {
  console.log(`[voice] Creating "${displayName}" (${gender}, ${languageCode})`);
  const started = Date.now();
  const res = await fetch(VOICES_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      store: true,
      voice: {
        model,
        type: 'prompted',
        display_name: displayName,
        gender,
        language_code: languageCode,
        prompted: { input: prompt },
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} creating voice "${displayName}": ${errText.slice(0, 1000)}`);
  }

  const data = await res.json();
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`[voice] Created ${data.id} in ${elapsed}s`);
  return data;
}

class DailyQuotaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DailyQuotaError';
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function synthesize(apiKey, { voice, displayName = null, text, style = null, outPath, model = DEFAULT_MODEL, force = false, mime = null, writeMeta = true }) {
  const resolvedOut = resolve(outPath);
  const metaPath = `${resolvedOut}.json`;

  if (!force && existsSync(resolvedOut)) {
    return { skipped: true };
  }

  const contentItem = { type: 'text', text };
  if (style) {
    contentItem.annotations = [{ type: 'speech_metadata', style }];
  }

  const responseFormat = mime ? { type: 'audio', mime_type: mime } : { type: 'audio' };
  const body = {
    model,
    input: [{
      type: 'user_input',
      content: [contentItem],
    }],
    response_format: responseFormat,
    generation_config: {
      speech_config: [{ voice }],
    },
  };

  const maxAttempts = 5;
  let lastErr = null;
  const started = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Api-Revision': API_REVISION,
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (res.status === 429 || res.status >= 500) {
        const errText = await res.text();
        lastErr = new Error(`HTTP ${res.status} synthesizing "${outPath}": ${errText.slice(0, 400)}`);
        if (res.status === 429 && /per day/i.test(errText)) {
          throw new DailyQuotaError(lastErr.message);
        }
        if (attempt < maxAttempts) {
          const retryMatch = res.status === 429 ? errText.match(/retry in (\d+)s/i) : null;
          const delayMs = retryMatch
            ? (Number(retryMatch[1]) + 2) * 1000
            : Math.min(30_000, 1500 * (2 ** (attempt - 1)));
          console.warn(`[retry] ${outPath} attempt ${attempt}/${maxAttempts} (HTTP ${res.status}), waiting ${(delayMs / 1000).toFixed(1)}s`);
          await sleep(delayMs);
          continue;
        }
        throw lastErr;
      }

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`HTTP ${res.status} synthesizing "${outPath}": ${errText.slice(0, 1000)}`);
      }

      const data = await res.json();
      const { audioData, mimeType } = extractAudio(data);
      if (!audioData) {
        throw new Error(`No audio block returned for ${outPath}. Response shape: ${describeShape(data)}`);
      }

      const buffer = Buffer.from(audioData, 'base64');
      mkdirSync(dirname(resolvedOut), { recursive: true });
      writeFileSync(resolvedOut, buffer);

      const meta = {
        interactionId: data.id ?? null,
        model,
        voiceId: voice,
        displayName,
        style,
        text,
        mimeType,
        bytes: buffer.length,
      };
      if (writeMeta) {
        writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
      }

      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`[done]  ${outPath}: ${(buffer.length / 1024).toFixed(1)} KB (${mimeType}) in ${elapsed}s`);
      return meta;
    } catch (err) {
      lastErr = err;
      if (err instanceof DailyQuotaError) throw err;
      const retryable = err?.name === 'TimeoutError' || err?.name === 'TypeError' || /fetch failed/i.test(String(err?.message));
      if (retryable && attempt < maxAttempts) {
        const delayMs = Math.min(30_000, 1500 * (2 ** (attempt - 1)));
        console.warn(`[retry] ${outPath} attempt ${attempt}/${maxAttempts} (${err.message}), waiting ${(delayMs / 1000).toFixed(1)}s`);
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function runAudition(apiKey, { force, model }) {
  const dir = resolve(AUDITION_DIR);
  mkdirSync(dir, { recursive: true });
  const registryPath = resolve(AUDITION_DIR, 'voices.json');
  const registry = existsSync(registryPath) ? JSON.parse(readFileSync(registryPath, 'utf8')) : {};

  for (const opt of AUDITION_OPTIONS) {
    let voiceEntry = registry[opt.key];
    if (force || !voiceEntry?.id) {
      const created = await createVoice(apiKey, {
        displayName: opt.displayName,
        gender: opt.gender,
        languageCode: opt.languageCode,
        prompt: opt.prompt,
        model,
      });
      voiceEntry = {
        id: created.id,
        displayName: opt.displayName,
        label: opt.label,
        gender: opt.gender,
        languageCode: opt.languageCode,
        prompt: opt.prompt,
        style: opt.style,
        file: opt.file,
      };
      registry[opt.key] = voiceEntry;
      writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`);
    } else {
      console.log(`[skip] Reusing voice ${opt.key}: ${voiceEntry.id}`);
    }

    await synthesize(apiKey, {
      voice: voiceEntry.id,
      displayName: opt.displayName,
      text: AUDITION_LINE,
      style: opt.style,
      outPath: `${AUDITION_DIR}/${opt.file}`,
      model,
      force,
    });
  }
}

function writePaIndex(manifestPath, outDir, indexPath, ext = 'mp3') {
  const manifest = JSON.parse(readFileSync(resolve(manifestPath), 'utf8'));
  const resolvedIndex = resolve(indexPath);
  const resolvedOutDir = resolve(outDir);
  const indexDir = dirname(resolvedIndex);

  const entries = [];
  for (const item of manifest) {
    const candidates = [ext, 'mp3', 'wav'].filter((e, i, arr) => arr.indexOf(e) === i);
    const filePath = candidates.map((e) => resolve(resolvedOutDir, `${item.id}.${e}`)).find((p) => existsSync(p));
    if (!filePath) continue;
    let rel = relative(indexDir, filePath).split('\\').join('/');
    if (!rel.startsWith('.')) rel = `./${rel}`;
    entries.push({ id: item.id, text: item.text, rel: posix.normalize(rel).startsWith('.') ? rel : `./${rel}` });
  }

  const lines = [
    '// =============================================================================',
    '// PA VOICE CLIPS (generated by tools/generatePA.mjs --write-index)',
    '// Maps exact PA announcement text to Vite ?url-imported mono MP3 clips.',
    '// Missing lines fall back cleanly to the synthesized PA chime.',
    '// =============================================================================',
    '',
  ];
  for (const e of entries) {
    lines.push(`import ${e.id} from '${e.rel}?url';`);
  }
  lines.push('');
  lines.push('export const paClips = {');
  for (const e of entries) {
    lines.push(`  ${JSON.stringify(e.text)}: ${e.id},`);
  }
  lines.push('};');
  lines.push('');

  mkdirSync(indexDir, { recursive: true });
  writeFileSync(resolvedIndex, lines.join('\n'));
  console.log(`[index] Wrote ${entries.length}/${manifest.length} clips -> ${indexPath}`);
  return entries.length;
}

async function runBatch(apiKey, args) {
  if (!args.voice || !args.outDir) {
    throw new Error('Batch mode requires --batch <manifest.json> --voice <id> --out-dir <dir>');
  }
  const manifest = JSON.parse(readFileSync(resolve(args.batch), 'utf8'));
  if (!Array.isArray(manifest)) throw new Error('Batch manifest must be a JSON array');

  const mime = args.mime || 'audio/mp3';
  const ext = mime === 'audio/mp3' ? 'mp3' : mime === 'audio/ogg_opus' ? 'ogg' : 'wav';
  mkdirSync(resolve(args.outDir), { recursive: true });

  const minIntervalMs = args.rpm > 0 ? Math.ceil(60_000 / args.rpm) : 0;
  let nextSlotAt = 0;

  let done = 0;
  let skipped = 0;
  let failed = 0;
  let quotaHit = null;
  const failures = [];
  let cursor = 0;

  async function waitForSlot() {
    if (!minIntervalMs) return;
    const now = Date.now();
    const slot = Math.max(now, nextSlotAt);
    nextSlotAt = slot + minIntervalMs;
    if (slot > now) await sleep(slot - now);
  }

  async function worker() {
    while (!quotaHit) {
      const idx = cursor++;
      if (idx >= manifest.length) return;
      const item = manifest[idx];
      const outPath = `${args.outDir}/${item.id}.${ext}`;
      if (!args.force && existsSync(resolve(outPath))) {
        skipped++;
        const processed = done + skipped + failed;
        if (processed % 20 === 0 || processed === manifest.length) {
          console.log(`[prog]  ${processed}/${manifest.length} (gen=${done}, skip=${skipped}, fail=${failed})`);
        }
        continue;
      }
      await waitForSlot();
      if (quotaHit) return;
      try {
        const res = await synthesize(apiKey, {
          voice: args.voice,
          text: item.text,
          style: args.style ?? null,
          outPath,
          model: args.model,
          force: args.force,
          mime,
          writeMeta: false,
        });
        if (res?.skipped) skipped++;
        else done++;
      } catch (err) {
        if (err instanceof DailyQuotaError) {
          quotaHit = err;
          console.error(`[quota] Daily quota exhausted — stopping immediately: ${err.message}`);
          return;
        }
        failed++;
        failures.push({ id: item.id, error: err.message });
        console.error(`[fail]  ${item.id}: ${err.message}`);
      }
      const processed = done + skipped + failed;
      if (processed % 20 === 0 || processed === manifest.length) {
        console.log(`[prog]  ${processed}/${manifest.length} (gen=${done}, skip=${skipped}, fail=${failed})`);
      }
    }
  }

  const workers = Array.from({ length: args.concurrency }, () => worker());
  await Promise.all(workers);

  if (args.index) {
    writePaIndex(args.batch, args.outDir, args.index, ext);
  }

  if (quotaHit) {
    console.error(`Stopped on daily quota after generating ${done} new clips (${skipped} skipped).`);
    process.exitCode = 1;
  } else if (failures.length) {
    console.error(`Batch finished with ${failures.length} failures.`);
    process.exitCode = 1;
  } else {
    console.log(`Batch complete: ${done} generated, ${skipped} skipped, 0 failed.`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.writeIndex) {
    if (!args.batch || !args.outDir) {
      throw new Error('--write-index requires --batch <manifest.json> and --out-dir <dir>');
    }
    const ext = args.mime === 'audio/ogg_opus' ? 'ogg' : args.mime === 'audio/wav' ? 'wav' : 'mp3';
    writePaIndex(args.batch, args.outDir, args.writeIndex, ext);
    return;
  }

  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY not found in environment or .env');
    process.exit(1);
  }

  if (args.audition) {
    await runAudition(apiKey, args);
    return;
  }

  if (args.batch) {
    await runBatch(apiKey, args);
    return;
  }

  if (!args.voice || !args.text || !args.out) {
    throw new Error('Provide --audition, --batch, or --voice <id> --text "..." --out path.wav [--style "..."]');
  }

  await synthesize(apiKey, {
    voice: args.voice,
    text: args.text,
    style: args.style ?? null,
    outPath: args.out,
    model: args.model,
    force: args.force,
    mime: args.mime,
  });
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('generatePA.mjs')) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
