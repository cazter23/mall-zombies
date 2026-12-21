// =============================================================================
// BATCH PA: submits remaining PA announcement lines to Gemini Batch API
// (v1beta batchGenerateContent on gemini-3.8-flash-tts), polls until complete,
// and writes decoded audio files into src/audio/pa/.
//
// Usage:
//   Submit & poll: node tools/batchPA.mjs [--voice voice_kvhzsdgzyoq8] [--manifest scratch/pa-manifest.json] [--out-dir src/audio/pa] [--keys-from scratch/pa-batch-job.json]
//   Resume poll:   node tools/batchPA.mjs --poll
// =============================================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_VOICE = 'voice_kvhzsdgzyoq8';
const DEFAULT_MANIFEST = 'scratch/pa-manifest.json';
const DEFAULT_OUT_DIR = 'src/audio/pa';
const JOB_FILE = 'scratch/pa-batch-job.json';
const POLL_INTERVAL_MS = 15_000;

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
  const args = {
    poll: false,
    voice: DEFAULT_VOICE,
    manifest: DEFAULT_MANIFEST,
    outDir: DEFAULT_OUT_DIR,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--poll') args.poll = true;
    else if (a === '--voice') args.voice = argv[++i];
    else if (a === '--manifest') args.manifest = argv[++i];
    else if (a === '--out-dir') args.outDir = argv[++i];
    else if (a === '--keys-from') args.keysFrom = argv[++i];
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function pcmToWav(pcmBuffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function parseRate(mimeType, fallback = 24000) {
  const m = String(mimeType || '').match(/rate=(\d+)/i);
  return m ? Number(m[1]) : fallback;
}

function parseChannels(mimeType, fallback = 1) {
  const m = String(mimeType || '').match(/channels=(\d+)/i);
  return m ? Number(m[1]) : fallback;
}

function getRemaining(manifest, outDir) {
  return manifest.filter((item) => {
    const mp3 = resolve(outDir, `${item.id}.mp3`);
    const wav = resolve(outDir, `${item.id}.wav`);
    return !existsSync(mp3) && !existsSync(wav);
  });
}

async function submitBatch(apiKey, items, voice) {
  const requests = items.map((item) => ({
    request: {
      contents: [{
        role: 'user',
        parts: [{ text: item.text }],
      }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    },
    metadata: { key: item.id },
  }));

  console.log(`[submit] Submitting ${requests.length} PA lines to ${MODEL}:batchGenerateContent...`);
  const res = await fetch(`${API_BASE}/models/${MODEL}:batchGenerateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      batch: {
        display_name: 'sunset-galleria-pa-remaining',
        input_config: {
          requests: { requests },
        },
      },
    }),
    signal: AbortSignal.timeout(120_000),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} submitting batch: ${text.slice(0, 1500)}`);
  }

  const job = JSON.parse(text);
  const jobName = job.name;
  if (!jobName) {
    throw new Error(`No job name returned: ${text.slice(0, 800)}`);
  }

  mkdirSync(resolve('scratch'), { recursive: true });
  writeFileSync(resolve(JOB_FILE), `${JSON.stringify({
    name: jobName,
    model: MODEL,
    voice,
    count: items.length,
    keys: items.map((x) => x.id),
    submittedAt: new Date().toISOString(),
  }, null, 2)}\n`);

  console.log(`[submit] Created batch job: ${jobName} (${items.length} requests)`);
  return { jobName, keys: items.map((x) => x.id) };
}

function getJobState(data) {
  return data?.metadata?.state ?? data?.state ?? (data?.done ? 'DONE' : 'UNKNOWN');
}

function extractInlinedResponses(data) {
  const candidates = [
    data?.response?.inlinedResponses?.inlinedResponses,
    data?.response?.inlined_responses?.inlined_responses,
    data?.dest?.inlinedResponses,
    data?.metadata?.output?.inlinedResponses?.inlinedResponses,
    data?.metadata?.output?.inlined_responses?.inlined_responses,
    data?.output?.inlinedResponses?.inlinedResponses,
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) return c;
  }
  return null;
}

function extractAudioPart(respObj) {
  const parts = respObj?.candidates?.[0]?.content?.parts ?? [];
  for (const p of parts) {
    const inline = p?.inlineData ?? p?.inline_data;
    if (inline?.data) {
      return {
        data: inline.data,
        mimeType: inline.mimeType ?? inline.mime_type ?? 'audio/wav',
      };
    }
  }
  return null;
}

async function pollAndSave(apiKey, jobName, keys, outDir) {
  mkdirSync(resolve(outDir), { recursive: true });
  const started = Date.now();
  let lastState = null;

  while (true) {
    const res = await fetch(`${API_BASE}/${jobName}`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} polling ${jobName}: ${text.slice(0, 1000)}`);
    }
    const data = JSON.parse(text);
    const state = getJobState(data);
    const elapsedSec = ((Date.now() - started) / 1000).toFixed(0);
    if (state !== lastState) {
      console.log(`[poll]   ${jobName}: ${state} (${elapsedSec}s elapsed)`);
      lastState = state;
    }

    if (data.error) {
      throw new Error(`Batch job error: ${JSON.stringify(data.error).slice(0, 1000)}`);
    }

    const terminalFail = ['JOB_STATE_FAILED', 'JOB_STATE_CANCELLED', 'JOB_STATE_EXPIRED', 'BATCH_STATE_FAILED', 'BATCH_STATE_CANCELLED', 'BATCH_STATE_EXPIRED'];
    if (terminalFail.includes(state)) {
      throw new Error(`Batch job ended with state ${state}: ${JSON.stringify(data.metadata ?? data).slice(0, 1000)}`);
    }

    const succeeded = state === 'JOB_STATE_SUCCEEDED' || state === 'BATCH_STATE_SUCCEEDED' || data.done === true;
    if (succeeded) {
      const inlined = extractInlinedResponses(data);
      if (!inlined) {
        writeFileSync(resolve('scratch/pa-batch-raw.json'), `${JSON.stringify(data, null, 2).slice(0, 50_000)}\n`);
        throw new Error(`Job succeeded but no inlinedResponses array found. Raw snippet saved to scratch/pa-batch-raw.json`);
      }

      let saved = 0;
      let failed = 0;
      const mimeCounts = {};

      for (let i = 0; i < inlined.length; i++) {
        const entry = inlined[i];
        const key = entry?.metadata?.key ?? keys?.[i];
        if (!key) {
          failed++;
          console.error(`[fail]   index ${i}: missing metadata.key`);
          continue;
        }
        if (entry?.error) {
          failed++;
          console.error(`[fail]   ${key}: ${JSON.stringify(entry.error).slice(0, 300)}`);
          continue;
        }
        const audio = extractAudioPart(entry?.response ?? entry);
        if (!audio) {
          failed++;
          console.error(`[fail]   ${key}: no audio inlineData in response`);
          continue;
        }
        const rawBuf = Buffer.from(audio.data, 'base64');
        const mimeLower = String(audio.mimeType).toLowerCase();
        mimeCounts[audio.mimeType] = (mimeCounts[audio.mimeType] || 0) + 1;

        let outBuf = rawBuf;
        let ext = 'wav';
        if (mimeLower.includes('mp3') || mimeLower.includes('mpeg')) {
          ext = 'mp3';
        } else if (mimeLower.includes('wav')) {
          ext = 'wav';
        } else if (mimeLower.includes('l16') || mimeLower.includes('pcm')) {
          outBuf = pcmToWav(rawBuf, parseRate(mimeLower, 24000), parseChannels(mimeLower, 1), 16);
          ext = 'wav';
        }

        const outPath = resolve(outDir, `${key}.${ext}`);
        writeFileSync(outPath, outBuf);
        saved++;
      }

      console.log(`[done]   Saved ${saved}/${inlined.length} clips (failed=${failed}). Formats: ${JSON.stringify(mimeCounts)}`);
      if (failed > 0) process.exitCode = 1;
      return;
    }

    await sleep(POLL_INTERVAL_MS);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY not found in environment or .env');
    process.exit(1);
  }

  if (args.poll) {
    if (!existsSync(resolve(JOB_FILE))) {
      throw new Error(`No saved batch job found at ${JOB_FILE}`);
    }
    const saved = JSON.parse(readFileSync(resolve(JOB_FILE), 'utf8'));
    await pollAndSave(apiKey, saved.name, saved.keys, args.outDir);
    return;
  }

  const manifest = JSON.parse(readFileSync(resolve(args.manifest), 'utf8'));
  let remaining;
  if (args.keysFrom) {
    const keySource = JSON.parse(readFileSync(resolve(args.keysFrom), 'utf8'));
    const keySet = new Set(Array.isArray(keySource) ? keySource : keySource.keys);
    remaining = manifest.filter((item) => keySet.has(item.id));
    console.log(`Re-generating ${remaining.length} keys loaded from ${args.keysFrom}.`);
  } else {
    remaining = getRemaining(manifest, args.outDir);
  }
  if (!remaining.length) {
    console.log('All PA clips already exist — nothing to submit.');
    return;
  }
  if (!args.keysFrom) {
    console.log(`Found ${remaining.length}/${manifest.length} remaining PA lines.`);
  }
  const { jobName, keys } = await submitBatch(apiKey, remaining, args.voice);
  await pollAndSave(apiKey, jobName, keys, args.outDir);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
