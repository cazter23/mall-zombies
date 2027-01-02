// =============================================================================
// SOUND
// Plays the synthesized sounds from config/audio.js with the Web Audio API.
// Each play() builds its layers on the fly (noise bursts, tones, clicks, metallic
// partials, FM), so there are no audio files and no loading. The recipe format is
// at the top of config/audio.js; audio/recipes.js reads it.
//
// The graph: every play is one VOICE (its layers -> its parts -> optional drive ->
// its volume -> optional pan) going dry to the master bus and, by its `send`, into
// the shared room reverb (two convolvers, crossfaded when the room changes; their
// impulses come from audio/roomImpulse.js). Master -> compressor -> limiter ->
// soft clip -> speakers. Voices are capped per sound and in total: the oldest is
// stolen (a short fade), so rapid fire never piles up tails.
//
// POSITIONAL voices (a zombie's sounds; play(name, { spatial })): the voice goes volume -> lowpass (walls, the floor
// underfoot) -> level (distance x occlusion) -> PannerNode (HRTF on headphones, equal-power on speakers) -> the world bus,
// and its room send leaves after the lowpass for the reverb of the room the SOUND is in (the room you are in, or one of a
// few extra convolvers). updateSpatial() re-places every live positional voice once a frame (they follow a moving zombie).
// Only config/spatialAudio.ts `voices` are positional at once: a play scoring lower than every live one is dropped, a
// higher one steals the lowest. setCrowd() drives one looped murmur for the rest of the horde (audio/crowdBed.js).
// docs/spatial-audio.md has the whole picture.
//
// Browsers only allow audio after the player clicks or presses a key, so the
// audio context is created/resumed on the first such input. Sounds played before
// that are silently skipped.
// =============================================================================

import { audio } from '../config/audio.ts';
import { spatialAudio } from '../config/spatialAudio.ts';
import { voiceScore, lowestVoice } from './spatial.ts';
import type { SpatialPoint } from './spatial.ts';
import { crowdBedPcm } from './crowdBed.ts';
import { soundUpgrades } from '../config/gunSounds.ts';
import { normalizeRecipe, resolveVariant, variantKey, driveCurve, driveMakeup, softClipCurve } from './recipes.ts';
import type {
  DuckConfig,
  NormalizedLayer,
  NormalizedRecipe,
  SoundLayerDef,
  SoundRecipeDef,
  SoundVariant,
  VaryConfig,
} from './recipes.ts';
import { roomImpulse } from './roomImpulse.ts';
import type { RoomImpulsePreset } from './roomImpulse.ts';
import { atmosphere } from '../config/environment.ts';
import { radio } from '../config/music.ts';
import { radioTracks } from '../config/radioTracks.ts';
import { deathMusic } from '../config/deathMusic.ts';
import { closingMusic } from '../config/closingMusic.ts';
import { noteNumber } from './mallMusic.ts';
import { makeAmbientPulse } from './ambientPulse.ts';

export interface RenderedMusicPcm {
  id?: string;
  title?: string;
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  seconds?: number;
  songStart?: number;
}

export interface SfxClipEntry {
  urls?: readonly string[];
  gain?: number;
  layerParts?: readonly string[];
  layer?: boolean;
}

export interface SoundTrackMeta {
  id: string;
  title: string;
  gain: number;
  lowpassHz: number;
  highpassHz: number;
}

export interface SpatialPlacement {
  x: number;
  y: number;
  z: number;
  gain: number;
  cutoffHz: number;
  sendScale: number;
  room: string | null;
}

export interface SpatialHandle {
  place(out: SpatialPlacement): SpatialPlacement | null;
  priority: number;
}

export interface PlayOptions {
  volume?: number;
  pan?: number;
  side?: 'left' | 'right' | string | null;
  pitch?: number;
  step?: number;
  variant?: SoundVariant | null;
  at?: number | null;
  spatial?: SpatialHandle | null;
}

export interface PlayHandle {
  stop(): void;
}

export interface AmbienceMixItem {
  id: string;
  kind: string;
  pan: number;
  gain: number;
}

export interface CrowdOptions {
  gain?: number;
  x?: number;
  y?: number;
  z?: number;
  cutoffHz?: number;
}

export interface SoundOptions {
  renderMusic?: (id: string) => Promise<RenderedMusicPcm>;
  random?: () => number;
  onTrackChange?: ((track: SoundTrackMeta) => void) | null;
  context?: AudioContext | OfflineAudioContext | null;
  recipes?: Record<string, SoundRecipeDef>;
  reverb?: boolean;
  studioTracks?: Record<string, string> | null;
  paClips?: Record<string, string> | null;
  sfxClips?: Record<string, SfxClipEntry> | null;
}

interface CompressorConfig {
  thresholdDb: number;
  ratio: number;
  attack: number;
  release: number;
  kneeDb: number;
}

interface RoomPreset extends RoomImpulsePreset {
  wet: number;
}

interface AmbienceVoiceDef {
  noise?: boolean;
  wave?: OscillatorType;
  frequency: number;
  filterHz?: number;
  gain: number;
  clickEverySeconds?: number;
  clickSeconds?: number;
}

interface TrackedPannerNode extends PannerNode {
  at?: SpatialPoint;
}

type StoppableAudioNode = AudioNode & { stop?: (when?: number) => void };
type AudioSourceLike = AudioBufferSourceNode | OscillatorNode;
type AudioCtx = AudioContext | OfflineAudioContext;
type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };
type UnrefableTimer = ReturnType<typeof setTimeout> & { unref?: () => void };

interface PositionalEntry {
  voice: ActiveVoice;
  panner: TrackedPannerNode;
  filter: BiquadFilterNode;
  level: GainNode;
  sendGain: GainNode | null;
  send: number;
  spatial: SpatialHandle;
  score: number;
}

interface ActiveVoice {
  key: string;
  nodes: AudioNode[];
  sources: AudioSourceLike[];
  out: GainNode;
  stolen: boolean;
  remaining: number;
  ended: () => void;
  positional?: PositionalEntry;
}

interface RemoteRoomSlot {
  input: GainNode;
  conv: ConvolverNode;
  out: GainNode;
  room: string | null;
  fed: boolean;
  busyUntil: number;
}

interface ReverbSlot {
  conv: ConvolverNode;
  out: GainNode;
  room: string | null;
  fed: boolean;
}

interface StationSong {
  track: SoundTrackMeta;
  buffer: AudioBuffer;
}

interface AmbientVoiceState {
  source: AudioSourceLike;
  gain: GainNode;
  pan: StereoPannerNode;
  nodes: StoppableAudioNode[];
  kind: string;
  startedAt: number;
  offset: number;
  rate: number;
  def: SoundTrackMeta | AmbienceVoiceDef;
  wobbleDepth: GainNode | null;
  spatialGain: number;
}

interface CrowdVoiceState {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  panner: TrackedPannerNode;
  nodes: StoppableAudioNode[];
}

interface SimpleVoiceState {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface DeathVoiceState {
  gain: GainNode;
  sources: AudioSourceLike[];
  remaining: number;
}

interface StationState {
  order: string[];
  at: number;
  last: string | null;
  current: StationSong | null;
  next: StationSong | null;
  loading: boolean;
  failures: number;
  retryAt: number;
  cursor: number;
  wear: number;
  gen: number;
}

interface ScoreState {
  trackId: string | null;
  synthBuffer: AudioBuffer | null;
  synthFallback: boolean;
  loading: boolean;
  wanted: boolean;
  voice: SimpleVoiceState | null;
  duck: number;
  gen: number;
  radioReturnAt: number;
  duckFade: number;
  duckUntil: number;
  chimePending: boolean;
}

interface PaState {
  source: AudioBufferSourceNode | null;
  nodes: AudioNode[] | null;
  raw: Map<string, Promise<ArrayBuffer>>;
  buffers: Map<string, AudioBuffer>;
  loading: Map<string, Promise<AudioBuffer | null>>;
  gen: number;
  duck: number;
  scoreDuck: number;
  important: boolean;
}

function renderMusicInWorker(id: string): Promise<RenderedMusicPcm> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./musicWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<RenderedMusicPcm>) => { worker.terminate(); resolve(data); };
    worker.onerror = error => { worker.terminate(); reject(error); };
    worker.postMessage({ id });
  });
}

const roomTable = audio.rooms as Record<string, RoomPreset | undefined>;
const roomOfTable = audio.roomOf as Record<string, string | undefined>;
const ambienceVoices = atmosphere.ambience.voices as Record<string, AmbienceVoiceDef | undefined>;
const SCORE_GAIN_SCALE: Record<string, number | undefined> = { bossRushIntermission: 0.72, bossRushVictory: 0.85 };

export function createSound({
  renderMusic = renderMusicInWorker,
  random = Math.random,
  onTrackChange = null,
  context = null,
  recipes = audio.sounds as Record<string, SoundRecipeDef>,
  reverb: reverbAllowed = true,
  studioTracks = null,
  paClips = null,
  sfxClips = null,
}: SoundOptions = {}) {
  let ctx: AudioCtx | null = null;
  let master: GainNode | null = null;
  let world: GainNode | null = null; // (the ducked bus: see unlock)
  let noiseBuffer: AudioBuffer | null = null;
  const isOffline = () => typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
  const canPlay = () => !disposed && !!ctx && (ctx.state === 'running' || isOffline());
  const ambientVoices = new Map<string, AmbientVoiceState>();
  const ambientPulseBuffers = new Map<string, AudioBuffer>();
  let deathVoice: DeathVoiceState | null = null;
  const studioRaw = new Map<string, Promise<ArrayBuffer>>();
  const studioBuffers = new Map<string, AudioBuffer>();
  const studioLoading = new Map<string, Promise<AudioBuffer>>();
  // Decoded audio is kept in least-recently-used caches (audio.cache): a Map remembers insertion order, so re-inserting marks a use.
  // A voice that is playing holds its own reference to its buffer, so dropping one from here never cuts a sound off.
  const recall = <T>(map: Map<string, T>, key: string): T | undefined => {
    const value = map.get(key);
    if (value !== undefined) { map.delete(key); map.set(key, value); }
    return value;
  };
  function remember<T>(map: Map<string, T>, key: string, value: T, max: number, pinned: readonly string[] = []) {
    map.delete(key);
    map.set(key, value);
    let over = [...map.keys()].filter((k) => !pinned.includes(k)).length - max;
    for (const k of map.keys()) {
      if (over <= 0) break;
      if (pinned.includes(k)) continue;
      map.delete(k);
      over--;
    }
  }
  const sfxBuffers = new Map<string, AudioBuffer>();
  const sfxLoading = new Set<string>();
  const sfxLastPick = new Map<string, number>();
  const useSfxSamples = () => audio.soundtrack === 'studio' && !!sfxClips;
  function preloadSfx() {
    const audioCtx = ctx;
    if (!useSfxSamples() || !sfxClips || typeof fetch !== 'function' || !audioCtx?.decodeAudioData) return;
    for (const entry of Object.values(sfxClips)) {
      for (const url of entry.urls ?? []) {
        if (!url || sfxBuffers.has(url) || sfxLoading.has(url)) continue;
        sfxLoading.add(url);
        fetch(url)
          .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.arrayBuffer(); })
          .then((ab) => audioCtx.decodeAudioData(ab.slice(0)))
          .then((buf) => { sfxBuffers.set(url, buf); sfxLoading.delete(url); })
          .catch(() => { sfxLoading.delete(url); });
      }
    }
  }
  const useStudio = (id: string) => audio.soundtrack === 'studio' && !!studioTracks?.[id];
  const musicGainOf = (def: SoundTrackMeta) => def.gain * (useStudio(def.id) ? radio.studioGain : 1);
  function prefetchStudio(id: string): Promise<ArrayBuffer> | null {
    const url = studioTracks?.[id];
    if (!url) return null;
    const existing = studioRaw.get(id);
    if (existing) return existing;
    const promise = fetch(url)
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.arrayBuffer(); })
      .catch((err) => { studioRaw.delete(id); throw err; });
    studioRaw.set(id, promise);
    return promise;
  }
  function loadStudioBuffer(id: string): Promise<AudioBuffer> {
    const cached = studioBuffers.get(id);
    if (cached) return Promise.resolve(recall(studioBuffers, id)!);
    const loading = studioLoading.get(id);
    if (loading) return loading;
    const raw = prefetchStudio(id);
    if (!raw || !ctx) return Promise.reject(new Error(`Studio track unavailable: ${id}`));
    const audioCtx = ctx;
    const promise = raw
      .then((ab) => audioCtx.decodeAudioData(ab.slice(0)))
      .then((buf) => {
        remember(studioBuffers, id, buf, audio.cache.studioBuffers, audio.cache.pinnedStudio);
        studioRaw.delete(id); // the compressed bytes are no longer needed once decoded
        studioLoading.delete(id);
        return buf;
      })
      .catch((err) => { studioLoading.delete(id); throw err; });
    studioLoading.set(id, promise);
    return promise;
  }
  function playStationChime(gainScale = 1) {
    if (!ctx || ctx.state !== 'running' || !world || audio.musicVolume <= 0) return;
    const duck = effectiveRadioDuck();
    if (duck <= 0.001 || gainScale <= 0.001) return;
    const bus = ctx.createGain();
    bus.gain.value = 0.18 * audio.musicVolume * duck * gainScale;
    bus.connect(world);
    const now = ctx.currentTime;
    let remaining = radio.chime.notes.length;
    for (const [offset, note, held] of radio.chime.notes) {
      const freq = 440 * 2 ** ((noteNumber(note as string | number) - 69) / 12);
      const source = playLayer(
        { type: 'tone', wave: 'sine', freq, gain: 1, attack: 0.008, decay: Math.max(0.3, held as number) },
        now + (offset as number),
        1,
        1,
        bus,
      );
      const cleanup = source.onended;
      source.onended = (ev) => { cleanup?.call(source, ev); if (--remaining === 0) bus.disconnect(); };
    }
  }

  // ---- Galleria FM: the opener (After Closing), then a shuffled rotation (every song once before any repeats, never the same
  // song twice running). Only the song playing and the one after it are held; the next is rendered while the current plays.
  // The speakers share one timeline, which moves only while one is audible (so the radio waits for you while you are out of earshot).
  const station: StationState = { order: [], at: 0, last: null, current: null, next: null, loading: false, failures: 0, retryAt: 0, cursor: 0, wear: 0, gen: 0 };
  const byId = new Map<string, SoundTrackMeta>(radioTracks.map(t => [t.id, t as SoundTrackMeta]));
  function nextTrackId(): string {
    if (station.at >= station.order.length) {
      const ids = radioTracks.map(t => t.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      if (ids.length > 1 && ids[0] === station.last) [ids[0], ids[1]] = [ids[1], ids[0]];
      // The session's first shuffle opens with the mall's theme.
      if (!station.last && ids.includes(radio.opener)) ids.unshift(...ids.splice(ids.indexOf(radio.opener), 1));
      station.order = ids; station.at = 0;
    }
    return (station.last = station.order[station.at++]);
  }
  function prepareMusic() {
    if (disposed || station.loading || (station.current && station.next) || !ctx) return;
    if (station.retryAt && Date.now() < station.retryAt) return;
    const audioCtx = ctx;
    const id = nextTrackId();
    const gen = station.gen;
    const studio = useStudio(id);
    station.loading = true;
    const pending = studio
      ? loadStudioBuffer(id)
      : Promise.resolve().then(() => renderMusic(id)).then((pcm) => {
        const buffer = audioCtx.createBuffer(2, pcm.left.length, pcm.sampleRate);
        buffer.getChannelData(0).set(pcm.left);
        buffer.getChannelData(1).set(pcm.right);
        return buffer;
      });
    pending.then((buffer) => {
      if (gen !== station.gen || disposed) return;
      const track = byId.get(id);
      if (!track) { station.loading = false; return; }
      const song: StationSong = { track, buffer };
      if (!station.current) station.current = song; else station.next = song;
      station.loading = false;
      station.failures = 0;
      station.retryAt = 0;
      prepareMusic(); // (the one after it, while this one plays)
    }).catch((error) => {
      if (gen !== station.gen || disposed) return;
      station.loading = false;
      station.failures++;
      console.warn('Galleria FM could not prepare a song:', error);
      // Skip a single transient failure; back off once a full cycle of tracks has failed.
      if (station.failures < radioTracks.length) {
        prepareMusic();
      } else {
        const backoffMs = Math.min(30000, 1000 * 2 ** (station.failures - radioTracks.length));
        station.retryAt = Date.now() + backoffMs;
      }
    });
  }
  const wearCents = () => (station.wear ? station.wear * radio.tapeWear.detuneCents : 0);
  const positionOf = (voice: AmbientVoiceState, now: number) => voice.offset + (now - voice.startedAt) * voice.rate;
  function fadeOut(voice: AmbientVoiceState, now: number, seconds: number) {
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, seconds / 3);
    for (const node of voice.nodes) if (node.stop) node.stop(now + seconds);
    voice.source.onended = () => { for (const node of voice.nodes) node.disconnect(); };
  }

  // Four seconds of white noise, reused by every noise layer and ambience loop (avoids an obvious 1 Hz repeating wobble).
  function makeNoiseBuffer(): AudioBuffer {
    const audioCtx = ctx!;
    const buffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 4, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // Create (or wake up) the audio context. Must happen during a user gesture.
  function makeCompressor({ thresholdDb, ratio, attack, release, kneeDb }: CompressorConfig): DynamicsCompressorNode {
    const node = ctx!.createDynamicsCompressor();
    node.threshold.value = thresholdDb;
    node.ratio.value = ratio;
    if (node.attack) node.attack.value = attack;
    if (node.release) node.release.value = release;
    if (node.knee) node.knee.value = kneeDb;
    return node;
  }

  let sleeping = false;
  let disposed = false;
  let unlockAttached = false;
  let crowdTimer: UnrefableTimer | null = null;
  const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;
  function attachUnlockListeners() {
    if (unlockAttached || disposed || typeof window === 'undefined' || !window.addEventListener) return;
    for (const type of UNLOCK_EVENTS) window.addEventListener(type, unlock);
    unlockAttached = true;
  }
  function detachUnlockListeners() {
    if (!unlockAttached || typeof window === 'undefined' || !window.removeEventListener) return;
    for (const type of UNLOCK_EVENTS) window.removeEventListener(type, unlock);
    unlockAttached = false;
  }
  function onContextStateChange() {
    if (disposed || !ctx) return;
    if (ctx.state === 'running') {
      detachUnlockListeners();
      if (!sleeping && title.wanted && !title.voice) startTitleMusic();
    } else if (ctx.state === 'suspended' && !sleeping && !isOffline()) {
      attachUnlockListeners();
    }
  }

  function unlock() {
    if (disposed) return;
    if (!ctx) {
      if (context) ctx = context;
      else {
        const AudioContextClass = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
        if (!AudioContextClass) return;
        ctx = new AudioContextClass();
      }
      ctx.addEventListener?.('statechange', onContextStateChange);
      // A gentle compressor on the master bus keeps rapid fire from clipping; a fast limiter after it catches what the
      // compressor lets through, and a soft clip (where the browser has WaveShaper) keeps the very last peak under 0 dBFS.
      const compressor = makeCompressor(audio.compressor);
      const limiter = makeCompressor(audio.limiter);
      master = ctx.createGain();
      master.gain.value = audio.masterVolume;
      master.connect(compressor);
      // Everything plays through `world`, which a big shot dips for a moment (a recipe's `duck`); the ducking shot itself
      // and the hit sounds (`duckExempt`) go straight to master, so they stand out against the dip.
      world = ctx.createGain();
      world.connect(master);
      compressor.connect(limiter);
      if (ctx.createWaveShaper) {
        const clip = ctx.createWaveShaper();
        clip.curve = softClipCurve(audio.softClip);
        limiter.connect(clip);
        clip.connect(ctx.destination);
      } else limiter.connect(ctx.destination);
      noiseBuffer = makeNoiseBuffer();
      // The crowd bed's loop takes a moment to synthesise: done now offline, a little after the first click live (the title).
      if (isOffline()) buildCrowdBuffer();
      else { crowdTimer = setTimeout(() => { crowdTimer = null; if (!disposed) buildCrowdBuffer(); }, 1500); crowdTimer.unref?.(); } // (unref: never holds Node open in tests)
      // Pre-decode Galleria FM's opener while still on the title screen so it starts instantly on Play.
      if (!isOffline() && useStudio(radio.opener)) loadStudioBuffer(radio.opener).catch(() => {});
      if (!isOffline()) preloadSfx();
    }
    if (ctx.state === 'running') {
      detachUnlockListeners();
      if (title.wanted && !title.voice) startTitleMusic();
    } else if (ctx.state === 'suspended' && !isOffline() && !sleeping) {
      const audioCtx = ctx;
      const resumed = audioCtx.resume();
      resumed?.then?.(() => {
        if (disposed) return;
        if (audioCtx.state === 'running') detachUnlockListeners();
        if (title.wanted && !title.voice) startTitleMusic();
      }, () => {});
    } else if (!sleeping && title.wanted && !title.voice) {
      startTitleMusic();
    }
  }
  attachUnlockListeners();

  // Volume envelope: quick rise to `peak`, then an exponential fade to silence.
  function envelope(param: AudioParam, start: number, peak: number, attack: number, decay: number) {
    param.setValueAtTime(0.0001, start);
    param.linearRampToValueAtTime(peak, start + attack);
    param.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  }

  function playLayer(layer: SoundLayerDef, start: number, volume: number, pitch: number, destination: AudioNode | null = world): AudioSourceLike {
    const audioCtx = ctx!;
    const attack = layer.attack ?? 0.001;
    const decay = layer.decay ?? 0.1;
    const gain = audioCtx.createGain();
    envelope(gain.gain, start, Math.max(0.0001, layer.gain * volume), attack, decay);
    if (destination) gain.connect(destination);
    const end = start + attack + decay + 0.02;

    let source: AudioSourceLike;
    let filter: BiquadFilterNode | undefined;
    if (layer.type === 'noise') {
      const bufSrc = audioCtx.createBufferSource();
      bufSrc.buffer = noiseBuffer;
      filter = audioCtx.createBiquadFilter();
      filter.type = (layer.filter ?? 'lowpass') as BiquadFilterType;
      filter.frequency.value = (layer.freq ?? 1000) * pitch;
      filter.Q.value = layer.q ?? 1;
      bufSrc.connect(filter);
      filter.connect(gain);
      // Start somewhere random in the noise so repeats aren't identical.
      bufSrc.start(start, Math.random() * 0.5);
      source = bufSrc;
    } else {
      const osc = audioCtx.createOscillator();
      osc.type = (layer.wave ?? 'sine') as OscillatorType;
      osc.frequency.setValueAtTime((layer.freq ?? 440) * pitch, start);
      if (layer.freqEnd) {
        osc.frequency.exponentialRampToValueAtTime(layer.freqEnd * pitch, start + attack + decay);
      }
      osc.connect(gain);
      osc.start(start);
      source = osc;
    }
    source.stop(end);
    source.onended = () => { source.disconnect(); filter?.disconnect(); gain.disconnect(); };
    return source;
  }

  // ---- Voices: one play of a recipe (play, playAmbient) -----------------------------------------------------------

  const voicesByKey = new Map<string, ActiveVoice[]>(); // sound name -> its live voices, oldest first
  const liveVoices: ActiveVoice[] = []; // every live voice, oldest first
  const resolved = new Map<string, NormalizedRecipe>(); // name + variant -> resolved recipe
  const flavourCount = new Map<string, number>(); // name -> plays with a stuffing so far (flavourEvery)
  const clickBuffers = new Map<string, AudioBuffer>();
  const shaperMakeup = (amount: number) => driveMakeup(amount);

  // A few ms of shaped noise (a crack) or a near-impulse (a tick), reused by every click layer: four of each, one picked
  // per play, so a held trigger never repeats the same crack.
  function clickBuffer(shape: string, ms: number): AudioBuffer {
    const key = `${shape}:${ms}:${Math.floor(Math.random() * 4)}`;
    const existing = clickBuffers.get(key);
    if (existing) return existing;
    const audioCtx = ctx!;
    const length = Math.max(2, Math.round(audioCtx.sampleRate * ms / 1000));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    if (shape === 'impulse') { data[0] = 1; data[1] = -0.4 - Math.random() * 0.3; data[2] = Math.random() * 0.3; }
    else {
      const rise = Math.max(1, Math.round(length * 0.06));
      for (let i = 0; i < length; i++) {
        const fall = (1 - i / length) ** 2.2;
        data[i] = (Math.random() * 2 - 1) * fall * Math.min(1, (i + 1) / rise);
      }
    }
    clickBuffers.set(key, buffer);
    return buffer;
  }

  function makeShaper(amount: number | undefined, nodes: AudioNode[]): WaveShaperNode | null {
    const audioCtx = ctx!;
    if (!(amount && amount > 0) || !audioCtx.createWaveShaper) return null;
    const shaper = audioCtx.createWaveShaper();
    shaper.curve = driveCurve(amount);
    nodes.push(shaper);
    return shaper;
  }

  const jitter = (amount: number | undefined) => (amount ? 1 + (Math.random() * 2 - 1) * amount : 1);

  /** Schedules one layer of a voice into `dest`. Returns when it ends (seconds, context time). */
  function startLayer(layer: NormalizedLayer, start: number, pitch: number, dest: AudioNode, voice: ActiveVoice, fallbackVary: VaryConfig | null): number {
    const audioCtx = ctx!;
    const v = layer.vary ?? fallbackVary;
    const p = pitch * jitter(v?.pitch);
    const peak = Math.max(0.0001, layer.gain * jitter(v?.gain));
    const decay = Math.max(0.001, layer.decay * jitter(v?.decay));
    const fq = jitter(v?.freq);
    const s = start + layer.delay * jitter(v?.delay);
    const attack = layer.attack;
    const end = s + attack + decay + 0.02;
    const { nodes } = voice;
    const track = (source: AudioSourceLike) => { voice.sources.push(source); source.onended = () => voice.ended(); };

    // The layer's level (and its own drive, if any) into the part.
    const gain = audioCtx.createGain();
    nodes.push(gain);
    const shaper = makeShaper(layer.drive, nodes);
    if (shaper) {
      const makeup = audioCtx.createGain(); nodes.push(makeup);
      makeup.gain.value = shaperMakeup(layer.drive ?? 0);
      gain.connect(shaper); shaper.connect(makeup); makeup.connect(dest);
    } else gain.connect(dest);

    if (layer.type === 'click') {
      const ms = layer.ms ?? 3;
      gain.gain.value = peak;
      const source = audioCtx.createBufferSource();
      source.buffer = clickBuffer(layer.shape ?? 'noise', ms);
      nodes.push(source);
      if (layer.filter) {
        const filter = audioCtx.createBiquadFilter(); nodes.push(filter);
        filter.type = layer.filter as BiquadFilterType;
        filter.frequency.value = (layer.freq ?? 1000) * p * fq;
        filter.Q.value = layer.q ?? 1;
        source.connect(filter); filter.connect(gain);
      } else source.connect(gain);
      source.start(s);
      source.stop(s + ms / 1000 + 0.01);
      track(source);
      return s + ms / 1000 + 0.01;
    }

    envelope(gain.gain, s, peak, attack, decay);
    // (freqTime: the sweep reaches its end in that long, then holds there: a kick's fast drop then its low thud)
    const sweepEnd = s + (layer.freqTime ?? attack + decay);
    const sweepTo = (param: AudioParam, from: number, to: number | undefined | null) => {
      param.setValueAtTime(from, s);
      if (to) param.exponentialRampToValueAtTime(to, sweepEnd);
    };

    const baseFreq = layer.freq ?? 440;
    if (layer.type === 'noise') {
      const source = audioCtx.createBufferSource(); nodes.push(source);
      source.buffer = noiseBuffer;
      const filter = audioCtx.createBiquadFilter(); nodes.push(filter);
      filter.type = (layer.filter ?? 'lowpass') as BiquadFilterType;
      if (layer.freqEnd) sweepTo(filter.frequency, baseFreq * p * fq, layer.freqEnd * p * fq);
      else filter.frequency.value = baseFreq * p * fq;
      filter.Q.value = layer.q ?? 1;
      source.connect(filter); filter.connect(gain);
      source.start(s, Math.random() * 0.5); // (somewhere random in the noise, so repeats aren't identical)
      source.stop(end);
      track(source);
    } else if (layer.type === 'tone') {
      const source = audioCtx.createOscillator(); nodes.push(source);
      source.type = (layer.wave ?? 'sine') as OscillatorType;
      sweepTo(source.frequency, baseFreq * p, layer.freqEnd ? layer.freqEnd * p : null);
      source.connect(gain);
      source.start(s); source.stop(end);
      track(source);
    } else if (layer.type === 'metal') {
      // Inharmonic partials (a spring, a struck bolt, a bell): each its own oscillator with a fade that shortens up the series.
      const ratios = layer.ratios ?? [1], sweep = layer.freqEnd ? layer.freqEnd / baseFreq : null;
      for (let i = 0; i < ratios.length; i++) {
        const osc = audioCtx.createOscillator(); nodes.push(osc);
        osc.type = (layer.wave ?? 'sine') as OscillatorType;
        const f = baseFreq * ratios[i] * p;
        sweepTo(osc.frequency, f, sweep ? f * sweep : null);
        if (layer.detune && osc.detune) osc.detune.value = layer.detune * (i % 2 ? 1 : -1) * (0.5 + (i % 3) * 0.25);
        const pg = audioCtx.createGain(); nodes.push(pg);
        const partialDecay = decay * (layer.partialDecay ?? 0.8) ** i;
        envelope(pg.gain, s, (layer.gains?.[i] ?? 1) / ratios.length, attack, partialDecay);
        osc.connect(pg); pg.connect(gain);
        osc.start(s); osc.stop(end);
        track(osc);
      }
    } else if (layer.type === 'fm') {
      // FM: a modulator wobbling the carrier's frequency; a falling index = a twang or a boing, a high one = a rattle or a buzz.
      const ratio = layer.ratio ?? 1;
      const index = layer.index ?? 0;
      const carrier = audioCtx.createOscillator(); nodes.push(carrier);
      carrier.type = (layer.wave ?? 'sine') as OscillatorType;
      const f = baseFreq * p, fEnd = layer.freqEnd ? layer.freqEnd * p : null;
      sweepTo(carrier.frequency, f, fEnd);
      const mod = audioCtx.createOscillator(); nodes.push(mod);
      mod.type = (layer.modWave ?? 'sine') as OscillatorType;
      sweepTo(mod.frequency, f * ratio, fEnd ? fEnd * ratio : null);
      const depth = audioCtx.createGain(); nodes.push(depth);
      depth.gain.setValueAtTime(index * f * ratio, s);
      if (layer.indexEnd !== undefined) depth.gain.linearRampToValueAtTime(layer.indexEnd * f * ratio, s + attack + decay);
      mod.connect(depth); depth.connect(carrier.frequency);
      carrier.connect(gain);
      mod.start(s); carrier.start(s); mod.stop(end); carrier.stop(end);
      track(carrier); track(mod);
    }
    return end;
  }

  function forget(voice: ActiveVoice) {
    const list = voicesByKey.get(voice.key);
    if (list) { const i = list.indexOf(voice); if (i !== -1) list.splice(i, 1); }
    const j = liveVoices.indexOf(voice); if (j !== -1) liveVoices.splice(j, 1);
    if (voice.positional) { const k = positional.indexOf(voice.positional); if (k !== -1) positional.splice(k, 1); }
  }

  // ---- Positional voices (config/spatialAudio.ts) ---------------------------------------------------------------
  const positional: PositionalEntry[] = []; // { voice, panner, filter, level, sendGain, send, spatial, score } for every live positional voice
  const placed: SpatialPlacement = { x: 0, y: 0, z: -1, gain: 1, cutoffHz: 20000, sendScale: 1, room: null };
  function readSpatial() {
    const q = spatialAudio.quality === 'fewer' ? 'fewer' : 'full';
    return { hrtf: spatialAudio.mode === 'headphones' && q === 'full', maxVoices: spatialAudio.voices[q], remoteRooms: spatialAudio.remoteRooms[q] };
  }
  let spatialState = { ...readSpatial(), dropped: 0 };
  const panningModel = (): PanningModelType => (spatialState.hrtf ? 'HRTF' : 'equalpower');
  function makePanner(): TrackedPannerNode {
    const p = ctx!.createPanner() as TrackedPannerNode;
    p.panningModel = panningModel();
    p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; p.maxDistance = 10000; // (distance is ours: placed.gain)
    return p;
  }
  function setParam(param: AudioParam, value: number, now: number, smooth: number) {
    if (smooth > 0 && param.setTargetAtTime) param.setTargetAtTime(value, now, smooth);
    else param.value = value;
  }
  function placePanner(panner: TrackedPannerNode, x: number, y: number, z: number, now: number, smooth: number) {
    if (panner.positionX) {
      setParam(panner.positionX, x, now, smooth); setParam(panner.positionY, y, now, smooth); setParam(panner.positionZ, z, now, smooth);
    } else panner.setPosition?.(x, y, z);
    panner.at = { x, y, z }; // (what it was last told: the tests and the audition read it)
  }
  /** Speakers only: equal-power panning can't tell front from back, so a sound behind is darker and a little quieter. */
  function behindShade(p: SpatialPlacement) {
    if (spatialState.hrtf || !(p.z > 0)) return { cutoff: p.cutoffHz, gain: p.gain };
    const behind = p.z / Math.max(1e-6, Math.hypot(p.x, p.z));
    const { cutoffHz, gain } = spatialAudio.speakersBehind;
    return { cutoff: Math.min(p.cutoffHz, 20000 * (cutoffHz / 20000) ** behind), gain: p.gain * (1 - (1 - gain) * behind) };
  }
  /** Places a positional entry from a fresh placement (on its first play: at once; then gliding). */
  function applyPlacement(entry: PositionalEntry, p: SpatialPlacement, now: number, first: boolean) {
    const shade = behindShade(p);
    const glide = first ? 0 : spatialAudio.levelSmoothSeconds;
    placePanner(entry.panner, p.x, p.y, p.z, now, first ? 0 : spatialAudio.positionSmoothSeconds);
    setParam(entry.filter.frequency, Math.max(40, Math.min(20000, shade.cutoff)), now, glide);
    setParam(entry.level.gain, shade.gain, now, glide);
    if (entry.sendGain) setParam(entry.sendGain.gain, entry.send * p.sendScale, now, glide);
    entry.score = voiceScore(entry.spatial.priority, p.gain);
  }

  // ---- Extra rooms: a few more convolvers, so a sound rings like the room it is IN (not just the one you're in) -----
  const remote: RemoteRoomSlot[] = []; // { input, conv, out, room, fed, busyUntil }
  function roomBus(roomId: string | null): GainNode | null {
    const own = ensureReverb();
    const roomDef = roomId ? roomTable[roomId] : undefined;
    if (!own || !roomId || roomId === reverb.room || !roomDef || !ctx || !world) return own;
    const now = ctx.currentTime;
    let slot = remote.find((s) => s.room === roomId);
    if (!slot) {
      if (remote.length < spatialState.remoteRooms) {
        slot = { input: ctx.createGain(), conv: ctx.createConvolver(), out: ctx.createGain(), room: null, fed: false, busyUntil: -Infinity };
        slot.conv.normalize = false;
        slot.conv.connect(slot.out); slot.out.connect(world);
        remote.push(slot);
      } else {
        // Only a slot whose last tail has died away changes room (a buffer swapped while ringing would click).
        for (const s of remote) if (now > s.busyUntil && (!slot || s.busyUntil < slot.busyUntil)) slot = s;
        if (!slot || remote.indexOf(slot) >= spatialState.remoteRooms) return own; // (all busy: the room you're in will do)
      }
      if (slot.room !== roomId) { slot.conv.buffer = impulseFor(roomId); slot.room = roomId; slot.out.gain.value = roomDef.wet; }
    }
    if (!slot.fed) { slot.input.connect(slot.conv); slot.fed = true; }
    slot.busyUntil = now + roomDef.seconds + 2;
    return slot.input;
  }
  function idleRemoteRooms(now: number, all = false) {
    for (const s of remote) if (s.fed && (all || now > s.busyUntil + 1)) { s.input.disconnect(s.conv); s.fed = false; }
  }

  // ---- The crowd bed: the horde's murmur, one looped voice (setCrowd) -------------------------------------------------
  const crowd: { buffer: AudioBuffer | null; voice: CrowdVoiceState | null; offAt: number | null } = { buffer: null, voice: null, offAt: null };
  function buildCrowdBuffer() {
    if (crowd.buffer || !ctx) return;
    const cfg = spatialAudio.crowd;
    const pcm = crowdBedPcm(ctx.sampleRate, cfg);
    crowd.buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
    crowd.buffer.getChannelData(0).set(pcm);
  }
  function setCrowd({ gain = 0, x = 0, y = 0, z = -1, cutoffHz = 20000 }: CrowdOptions = {}) {
    if (!canPlay() || !crowd.buffer || !ctx || !world) return;
    const cfg = spatialAudio.crowd, now = ctx.currentTime, smooth = cfg.smoothSeconds / 3;
    if (!(gain > 0.0005)) {
      if (!crowd.voice) return;
      setParam(crowd.voice.gain.gain, 0, now, smooth);
      if (crowd.offAt === null) crowd.offAt = now + cfg.smoothSeconds * 3;
      else if (now >= crowd.offAt) { // (quiet long enough: stop it, so an empty mall costs nothing)
        const v = crowd.voice; crowd.voice = null; crowd.offAt = null;
        v.source.stop(); v.source.onended = () => { for (const n of v.nodes) n.disconnect(); };
      }
      return;
    }
    crowd.offAt = null;
    if (!crowd.voice) {
      const source = ctx.createBufferSource(); source.buffer = crowd.buffer; source.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = cutoffHz;
      const g = ctx.createGain(); g.gain.value = 0;
      const panner = makePanner();
      source.connect(filter); filter.connect(g); g.connect(panner); panner.connect(world);
      const nodes: StoppableAudioNode[] = [source, filter, g, panner];
      const room = ensureReverb();
      if (room) { const send = ctx.createGain(); send.gain.value = cfg.send; g.connect(send); send.connect(room); nodes.push(send); }
      source.start(now, Math.random() * crowd.buffer.duration);
      crowd.voice = { source, filter, gain: g, panner, nodes };
      placePanner(panner, x, y, z, now, 0);
    }
    const v = crowd.voice;
    setParam(v.gain.gain, gain * cfg.volume, now, smooth);
    setParam(v.filter.frequency, Math.max(80, Math.min(20000, cutoffHz)), now, smooth);
    placePanner(v.panner, x, y, z, now, smooth);
  }

  // Stealing: a quick fade, then every source stops (ones not started yet never play).
  function steal(voice: ActiveVoice, when = ctx!.currentTime) {
    if (voice.stolen) return;
    voice.stolen = true;
    forget(voice);
    const fade = audio.voices.stealFadeSeconds;
    voice.out.gain.cancelScheduledValues(when);
    voice.out.gain.setTargetAtTime(0, when, fade / 3);
    for (const source of voice.sources) {
      try { source.stop(when + fade * 2); } catch {}
    }
  }

  interface PlayRecipeOptions {
    volume?: number;
    pan?: number;
    panned?: boolean;
    side?: string | null;
    at?: number | null;
    pitch?: number;
    step?: number;
    destination?: AudioNode | null;
    send?: boolean;
    spatial?: SpatialHandle | null;
  }

  /**
   * One play of a recipe: its parts, drive, volume, pan, and its send into the room.
   * Returns { stop() } (or null when audio can't play).
   */
  function playRecipe(
    key: string,
    recipe: NormalizedRecipe,
    { volume = 1, pan = 0, panned = false, side = null, at = null, pitch: pitchScale = 1, step = 0, destination = world, send = true, spatial = null }: PlayRecipeOptions = {},
  ): PlayHandle | null {
    const audioCtx = ctx!;
    const start = Math.max(at ?? audioCtx.currentTime, audioCtx.currentTime);
    // A positional play: where is it, and does it earn a voice? (dropped before it takes anything from anyone)
    let place: SpatialPlacement | null = null;
    if (spatial && typeof audioCtx.createPanner === 'function') {
      const nextPlace = spatial.place(placed);
      if (!nextPlace || !(nextPlace.gain > 0)) return null;
      place = { ...nextPlace };
      if (positional.length >= spatialState.maxVoices) {
        const low = lowestVoice(positional);
        if (!low || low.score >= voiceScore(spatial.priority, place.gain)) { spatialState.dropped++; return null; }
        steal(low.voice, start);
      }
    }
    // (a positional sound is capped by the positional voices above, which keep the most important, not the newest)
    const cap = Math.max(recipe.maxVoices ?? audio.voices.perSound, place ? spatialState.maxVoices : 0);
    let list = voicesByKey.get(key);
    if (!list) voicesByKey.set(key, (list = []));
    while (list.length >= cap) steal(list[0], start);
    while (liveVoices.length >= audio.voices.total) steal(liveVoices[0], start);

    const variation = recipe.pitchVariation ?? audio.pitchVariation;
    const pitch = (1 + (Math.random() * 2 - 1) * variation) * pitchScale * (1 + recipe.pitchStep) ** step;
    // (sidePan: a play from the left or right gun of a pair sits that far over: BOGO's two guns)
    if (recipe.sidePan && side) pan += (side === 'left' ? -1 : 1) * recipe.sidePan;
    const nodes: AudioNode[] = [];
    const sampleEntry = useSfxSamples() && sfxClips ? sfxClips[key] ?? null : null;
    const readySamples = sampleEntry?.urls?.length ? sampleEntry.urls.filter((u) => sfxBuffers.has(u)) : [];
    const hasSample = readySamples.length > 0;
    const synthParts = hasSample
      ? (sampleEntry?.layerParts?.length
        ? recipe.parts.filter((part) => sampleEntry.layerParts!.includes(part.name))
        : (sampleEntry?.layer ? recipe.parts : []))
      : recipe.parts;

    // CC0 Studio samples are normalized to -1.5 dBFS and carry their own explicit linear gain:
    // bypass synth recipe.volume, driveMakeup and WaveShaper distortion.
    const out = audioCtx.createGain(); nodes.push(out);
    const voice: ActiveVoice = { key, nodes, sources: [], out, stolen: false, remaining: 0, ended: () => {} };
    out.gain.value = hasSample
      ? volume
      : recipe.volume * volume * (recipe.drive > 0 && typeof audioCtx.createWaveShaper === 'function' ? shaperMakeup(recipe.drive) : 1);
    let synthInput: AudioNode | null = null;
    if (synthParts.length) {
      if (hasSample) {
        const synthOut = audioCtx.createGain(); nodes.push(synthOut);
        synthOut.gain.value = recipe.volume * (recipe.drive > 0 && typeof audioCtx.createWaveShaper === 'function' ? shaperMakeup(recipe.drive) : 1);
        synthOut.connect(out);
        const shaper = makeShaper(recipe.drive, nodes);
        synthInput = shaper ?? synthOut;
        if (shaper) shaper.connect(synthOut);
      } else {
        const shaper = makeShaper(recipe.drive, nodes);
        synthInput = shaper ?? out;
        if (shaper) shaper.connect(out);
      }
    }
    let tail: AudioNode = out;
    let sendFrom: AudioNode = out;
    let entry: PositionalEntry | null = null;
    if (place && spatial) {
      // volume -> lowpass (walls, the floor) -> level (distance x occlusion) -> panner; the room send leaves after the lowpass.
      const filter = audioCtx.createBiquadFilter(); nodes.push(filter);
      filter.type = 'lowpass';
      const level = audioCtx.createGain(); nodes.push(level);
      const panner = makePanner(); nodes.push(panner);
      out.connect(filter); filter.connect(level); level.connect(panner);
      tail = panner; sendFrom = filter;
      entry = { voice, panner, filter, level, sendGain: null, send: recipe.send ?? 0, spatial, score: 0 };
      voice.positional = entry;
    } else if ((pan || panned) && audioCtx.createStereoPanner) {
      const panner = audioCtx.createStereoPanner(); nodes.push(panner);
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(panner); tail = panner; sendFrom = panner;
    }
    const exempt = recipe.duck || recipe.duckExempt;
    const finalDest = exempt && destination === world ? master : destination;
    if (finalDest) tail.connect(finalDest);
    if (recipe.duck && world) duck(recipe.duck, start);
    // (a positional sound with no send of its own gets the default: a zombie is somewhere, so it rings like that place)
    const sendLevel = place && !(recipe.send > 0) ? spatialAudio.defaultSend : recipe.send;
    if (entry) entry.send = sendLevel;
    const room = send && sendLevel > 0 ? (place ? roomBus(place.room) : ensureReverb()) : null;
    if (room) {
      const sendGain = audioCtx.createGain(); nodes.push(sendGain);
      sendGain.gain.value = sendLevel;
      sendFrom.connect(sendGain); sendGain.connect(room);
      if (entry) entry.sendGain = sendGain;
    }
    if (entry && place) applyPlacement(entry, place, start, true);

    if (hasSample) {
      let pick = 0;
      if (readySamples.length > 1) {
        const prev = sfxLastPick.get(key);
        pick = Math.floor(Math.random() * readySamples.length);
        if (pick === prev) pick = (pick + 1 + Math.floor(Math.random() * (readySamples.length - 1))) % readySamples.length;
      }
      sfxLastPick.set(key, pick);
      const source = audioCtx.createBufferSource(); nodes.push(source);
      source.buffer = sfxBuffers.get(readySamples[pick]) ?? null;
      if (source.playbackRate) source.playbackRate.value = pitch;
      const sampleGain = audioCtx.createGain(); nodes.push(sampleGain);
      sampleGain.gain.value = sampleEntry?.gain ?? 1;
      source.connect(sampleGain);
      sampleGain.connect(out);
      voice.sources.push(source);
      source.onended = () => voice.ended();
      source.start(start);
    }
    if (synthInput) {
      for (const part of synthParts) {
        let dest: AudioNode = synthInput;
        if (part.gain !== 1 || part.drive > 0) {
          const partGain = audioCtx.createGain(); nodes.push(partGain);
          const partShaper = makeShaper(part.drive, nodes);
          partGain.gain.value = part.gain * (partShaper ? shaperMakeup(part.drive) : 1);
          if (partShaper) { partShaper.connect(partGain); dest = partShaper; } else dest = partGain;
          partGain.connect(synthInput);
        }
        for (const layer of part.layers) startLayer(layer, start, pitch, dest, voice, recipe.vary);
      }
    }
    voice.remaining = voice.sources.length;
    voice.ended = () => {
      if (--voice.remaining > 0) return;
      for (const node of nodes) node.disconnect();
      forget(voice);
    };
    if (voice.remaining === 0) { for (const node of nodes) node.disconnect(); return null; }
    list.push(voice);
    liveVoices.push(voice);
    if (entry) positional.push(entry);
    return { stop: () => { if (!voice.stolen && voice.remaining > 0) steal(voice); } };
  }

  /** A big shot's dip of everything else: down by `db` in a few ms, back over `seconds`. A newer duck replaces an older one. */
  function duck({ db, seconds }: DuckConfig, start: number) {
    const g = world!.gain;
    g.cancelScheduledValues(start);
    g.setTargetAtTime(10 ** (-db / 20), start, 0.003);
    g.setTargetAtTime(1, start + 0.02, seconds / 3);
  }

  /** The recipe a sound name plays with a variant (upgrade tier, stuffing, low ammo), cached. */
  function recipeFor(name: string, variant?: SoundVariant | null): NormalizedRecipe | null {
    const def = recipes[name];
    if (!def) return null;
    const vKey = variantKey(variant);
    const key = vKey ? `${name}#${vKey}` : name;
    let recipe = resolved.get(key);
    if (!recipe) {
      recipe = resolveVariant(normalizeRecipe(def), variant, soundUpgrades);
      resolved.set(key, recipe);
    }
    return recipe;
  }

  // ---- The room: one shared reverb, two convolvers crossfaded on a room change ----------------------------------

  const reverb: {
    input: GainNode | null;
    slots: ReverbSlot[];
    active: number;
    room: string | null;
    wanted: string;
    enabled: boolean;
    switchedAt: number;
  } = { input: null, slots: [], active: -1, room: null, wanted: audio.reverb.defaultRoom, enabled: audio.reverb.enabled !== false, switchedAt: -Infinity };
  const impulses = new Map<string, AudioBuffer>();
  function impulseFor(roomId: string): AudioBuffer {
    const cached = impulses.get(roomId);
    if (cached) return cached;
    const audioCtx = ctx!;
    const preset = roomTable[roomId]!;
    const pcm = roomImpulse(preset, audioCtx.sampleRate);
    const buffer = audioCtx.createBuffer(2, pcm.left.length, audioCtx.sampleRate);
    buffer.getChannelData(0).set(pcm.left);
    buffer.getChannelData(1).set(pcm.right);
    impulses.set(roomId, buffer);
    return buffer;
  }
  function ensureReverb(): GainNode | null {
    if (!reverbAllowed || !reverb.enabled || !ctx?.createConvolver || !world) return null;
    if (!reverb.input) {
      reverb.input = ctx.createGain();
      for (let i = 0; i < 2; i++) {
        const conv = ctx.createConvolver();
        conv.normalize = false;
        const out = ctx.createGain();
        out.gain.value = 0;
        conv.connect(out);
        out.connect(world);
        reverb.slots.push({ conv, out, room: null, fed: false });
      }
      switchRoom(true);
    }
    return reverb.input;
  }
  function switchRoom(instant = false) {
    const roomId = reverb.wanted;
    const roomDef = roomTable[roomId];
    if (roomId === reverb.room || !reverb.input || !ctx || !roomDef) return;
    const input = reverb.input;
    const now = ctx.currentTime, fade = instant ? 0.005 : audio.reverb.crossfadeSeconds;
    const old = reverb.slots[reverb.active];
    const next = reverb.slots[reverb.active === 0 ? 1 : 0];
    if (next.room !== roomId) { next.conv.buffer = impulseFor(roomId); next.room = roomId; }
    if (!next.fed) { input.connect(next.conv); next.fed = true; }
    next.out.gain.cancelScheduledValues(now);
    next.out.gain.setTargetAtTime(roomDef.wet, now, fade / 3);
    if (old) {
      old.out.gain.cancelScheduledValues(now);
      old.out.gain.setTargetAtTime(0, now, fade / 3);
      // Once it has faded, stop feeding it (a silent convolver still costs CPU).
      const unfeed = () => { if (reverb.slots[reverb.active] !== old && old.fed) { input.disconnect(old.conv); old.fed = false; } };
      if (instant || isOffline()) unfeed(); else setTimeout(unfeed, fade * 2000);
    }
    reverb.active = reverb.slots.indexOf(next);
    reverb.room = roomId;
    reverb.switchedAt = now;
  }
  /** The room the player is in (a grade-zone id: map.gradeZones, or null for the hallway). Cheap to call every frame. */
  function setRoom(zoneId: string | null | undefined, { now = false }: { now?: boolean } = {}) {
    reverb.wanted = (zoneId ? roomOfTable[zoneId] : undefined) ?? audio.reverb.defaultRoom;
    if (now) { if (ctx && reverb.input) switchRoom(true); return; } // (the audition page: switch at once)
    // (A switch waits for the previous crossfade to finish, so a quick back-and-forth never swaps a buffer that is still audible.)
    if (ctx && reverb.input && reverb.wanted !== reverb.room && ctx.currentTime - reverb.switchedAt > audio.reverb.crossfadeSeconds * 2) switchRoom();
  }
  /** Settings > Audio > Room echo. Off: no sends, and the convolvers go silent and unfed. */
  function setReverbEnabled(on: boolean) {
    reverb.enabled = !!on;
    if (!reverb.input || !ctx) return;
    const now = ctx.currentTime;
    if (!on) idleRemoteRooms(now, true);
    const activeWet = reverb.room ? (roomTable[reverb.room]?.wet ?? 0) : 0;
    for (const slot of reverb.slots) {
      slot.out.gain.cancelScheduledValues(now);
      slot.out.gain.setTargetAtTime(on && slot === reverb.slots[reverb.active] ? activeWet : 0, now, 0.05);
      if (!on && slot.fed) { reverb.input.disconnect(slot.conv); slot.fed = false; }
    }
    if (on) { const slot = reverb.slots[reverb.active]; if (slot && !slot.fed) { reverb.input.connect(slot.conv); slot.fed = true; } }
  }

  // At most a few nearby emitters. Removed sources fade, stop and disconnect;
  // paused/dead games never retain a running soundtrack.
  function setAmbience(mix: readonly AmbienceMixItem[]) {
    if (disposed || !ctx || !world) return;
    if (score.wanted && !score.voice) playScore(score.trackId ?? closingMusic.track.id, { synthFallback: score.synthFallback }); // (wanted before the audio could start it, or before it was rendered)
    if (title.wanted && !title.voice) startTitleMusic();
    const now = ctx.currentTime, cfg = atmosphere.ambience;
    const hasMusic = mix.some((v) => v.kind === 'music');
    if (score.radioReturnAt > 0 && now >= score.radioReturnAt) {
      score.radioReturnAt = 0;
      score.duck = 1;
      score.duckFade = closingMusic.radioReturnFadeSeconds;
      score.duckUntil = now + closingMusic.radioReturnFadeSeconds;
      if (score.chimePending) { score.chimePending = false; if (hasMusic) playStationChime(); }
    }
    // Every speaker shares one track and timeline; changing rooms only moves its pan/gain.
    const entries = mix.slice(0, cfg.maxVoices).map(v => v.kind === 'music' ? { ...v, id: 'mall_music' } : v);
    const wanted = new Set(entries.map(v => v.id));
    for (const [id, voice] of ambientVoices) {
      if (wanted.has(id)) continue;
      if (voice.kind === 'music') {
        const buf = (voice.source as AudioBufferSourceNode).buffer;
        if (buf) station.cursor = positionOf(voice, now) % buf.duration;
      }
      fadeOut(voice, now, cfg.fadeSeconds);
      ambientVoices.delete(id);
    }
    for (const item of entries) {
      if (ctx.state !== 'running') break;
      const isMusic = item.kind === 'music';
      if (isMusic && !station.current) { if (audio.musicVolume > 0) prepareMusic(); continue; }
      let voice = ambientVoices.get(item.id);
      // The song is ending and the next one is ready: crossfade (the next one opens with the station chime).
      let fadeIn = cfg.fadeSeconds;
      if (isMusic && voice && station.next) {
        const buf = (voice.source as AudioBufferSourceNode).buffer;
        if (buf && positionOf(voice, now) >= buf.duration - radio.crossfadeSeconds) {
          fadeOut(voice, now, radio.crossfadeSeconds);
          ambientVoices.delete(item.id);
          station.current = station.next; station.next = null; station.cursor = 0;
          if (useStudio(station.current.track.id)) playStationChime(item.gain ?? 1);
          voice = undefined; fadeIn = radio.crossfadeSeconds;
        }
      }
      if (isMusic && !station.next) prepareMusic();
      const musicDef = isMusic ? station.current!.track : undefined;
      const ambientDef = isMusic ? undefined : ambienceVoices[item.kind];
      const def = isMusic ? musicDef : ambientDef;
      if (!def) continue;
      if (!voice) {
        const isBufferSource = isMusic || !!ambientDef?.noise;
        let source: AudioSourceLike;
        if (isBufferSource) {
          const bufSrc = ctx.createBufferSource();
          if (ambientDef?.clickEverySeconds && noiseBuffer && !ambientPulseBuffers.has(item.kind)) {
            ambientPulseBuffers.set(item.kind, makeAmbientPulse(ctx, noiseBuffer, {
              clickEverySeconds: ambientDef.clickEverySeconds,
              clickSeconds: ambientDef.clickSeconds ?? 0.018,
            }));
          }
          bufSrc.buffer = isMusic ? station.current!.buffer : ambientDef?.clickEverySeconds ? (ambientPulseBuffers.get(item.kind) ?? noiseBuffer) : noiseBuffer;
          bufSrc.loop = true;
          source = bufSrc;
        } else {
          const osc = ctx.createOscillator();
          osc.type = ambientDef?.wave || 'sine';
          osc.frequency.value = ambientDef?.frequency ?? 60;
          source = osc;
        }
        const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
        filter.frequency.value = musicDef
          ? (useStudio(musicDef.id) ? Math.max(musicDef.lowpassHz, radio.studioMinLowpassHz) : musicDef.lowpassHz)
          : (ambientDef!.filterHz ?? ambientDef!.frequency * 2.5);
        const gain = ctx.createGain(); gain.gain.value = 0;
        const pan = ctx.createStereoPanner();
        source.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(world);
        const nodes: StoppableAudioNode[] = [source, filter, gain, pan];
        let rate = 1;
        let wobbleDepth: GainNode | null = null;
        if (musicDef) {
          const bufSrc = source as AudioBufferSourceNode;
          bufSrc.disconnect();
          const highpass = ctx.createBiquadFilter(); highpass.type = 'highpass'; highpass.frequency.value = musicDef.highpassHz;
          bufSrc.connect(highpass); highpass.connect(filter); nodes.push(highpass);
          // Tape wear (later rounds): the pitch sags and wobbles; the timeline runs at the sagged speed.
          const wobble = ctx.createOscillator(); wobble.frequency.value = radio.tapeWear.wobbleHz;
          const depth = ctx.createGain(); depth.gain.value = station.wear * radio.tapeWear.wobbleCents;
          wobble.connect(depth);
          if (bufSrc.detune) { depth.connect(bufSrc.detune); bufSrc.detune.value = wearCents(); }
          wobble.start(now);
          nodes.push(wobble, depth);
          wobbleDepth = depth;
          rate = 2 ** (wearCents() / 1200);
          if (station.cursor < 0.05) onTrackChange?.(musicDef);
        }
        if (isBufferSource) {
          (source as AudioBufferSourceNode).start(now, isMusic ? station.cursor : ambientDef?.clickEverySeconds ? now % ambientDef.clickEverySeconds : 0);
        } else {
          (source as OscillatorNode).start(now);
        }
        voice = { source, gain, pan, nodes, kind: item.kind, startedAt: now, offset: isMusic ? station.cursor : 0, rate, def, wobbleDepth, spatialGain: 0 };
        ambientVoices.set(item.id, voice);
      }
      voice.pan.pan.setTargetAtTime(item.pan, now, cfg.fadeSeconds);
      voice.spatialGain = Math.max(0, item.gain);
      const gainFade = isMusic && now < score.duckUntil && score.duckFade > 0 ? score.duckFade / 3 : fadeIn;
      const targetGain = voice.spatialGain * (musicDef ? musicGainOf(musicDef) * audio.musicVolume * effectiveRadioDuck() : (ambientDef?.gain ?? 0) * audio.ambienceVolume);
      voice.gain.gain.setTargetAtTime(targetGain, now, gainFade);
    }
  }

  function stopDeathMusic() {
    if (!deathVoice || !ctx) return;
    const voice = deathVoice;
    deathVoice = null;
    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, deathMusic.stopFadeSeconds / 3);
    for (const source of voice.sources) source.stop(now + deathMusic.stopFadeSeconds);
    // A suspended context cannot advance the fade; disconnect so resuming cannot leak the old sting.
    if (ctx.state !== 'running') voice.gain.disconnect();
  }

  function playDeathMusic({ receiptAt }: { receiptAt?: number } = {}) {
    if (disposed) return;
    stopDeathMusic();
    if (!ctx || ctx.state !== 'running' || !world) return;
    const gain = ctx.createGain();
    gain.gain.value = deathMusic.volume * audio.musicVolume;
    gain.connect(world);
    const voice: DeathVoiceState = { gain, sources: [], remaining: deathMusic.layers.length };
    deathVoice = voice;
    const now = ctx.currentTime;
    for (const layer of deathMusic.layers as readonly SoundLayerDef[]) {
      const delay = (layer.delay ?? 0) + (layer.anchor === 'receipt' ? (receiptAt ?? 0) : 0);
      const source = playLayer(layer, now + delay, 1, 1, gain);
      voice.sources.push(source);
      const cleanup = source.onended;
      source.onended = (ev) => {
        cleanup?.call(source, ev);
        if (--voice.remaining === 0) {
          gain.disconnect();
          if (deathVoice === voice) deathVoice = null;
        }
      };
    }
  }

  // ---- Title Theme (studioTracks.titleTheme): plays on the main menu flyover once audio is unlocked.
  const title: { wanted: boolean; voice: SimpleVoiceState | null; loading: boolean } = { wanted: false, voice: null, loading: false };
  const scoreVolumeOf = (trackId: string | null) => (
    (trackId && useStudio(trackId) ? (closingMusic.studioVolume ?? closingMusic.volume) : closingMusic.volume)
    * ((trackId ? SCORE_GAIN_SCALE[trackId] : undefined) ?? 1)
  );
  const titleTargetGain = () => scoreVolumeOf('titleTheme') * 0.85 * audio.musicVolume;
  function stopTitleVoice(seconds = 0.8) {
    const voice = title.voice;
    title.voice = null;
    if (!voice || !ctx) return;
    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, seconds / 3);
    voice.source.stop(now + seconds);
    voice.source.onended = () => { voice.source.disconnect(); voice.gain.disconnect(); };
  }
  function launchTitleBuffer(buffer: AudioBuffer) {
    if (!title.wanted || title.voice || !useStudio('titleTheme') || !ctx || ctx.state !== 'running' || !world) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(titleTargetGain(), now, 0.25 / 3);
    gain.connect(world);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(now);
    title.voice = { source, gain };
  }
  function startTitleMusic() {
    if (!title.wanted || title.voice || !useStudio('titleTheme') || !ctx || ctx.state !== 'running') return;
    if (studioBuffers.has('titleTheme')) { launchTitleBuffer(recall(studioBuffers, 'titleTheme')!); return; }
    if (title.loading) return;
    title.loading = true;
    loadStudioBuffer('titleTheme').then((buffer) => {
      title.loading = false;
      launchTitleBuffer(buffer);
    }).catch((error) => {
      title.loading = false;
      console.warn('Title theme could not be loaded:', error);
    });
  }
  function playTitleMusic() {
    if (disposed) return;
    title.wanted = true;
    if (useStudio('titleTheme')) prefetchStudio('titleTheme')?.catch?.(() => {});
    if (typeof window !== 'undefined' && (!ctx || ctx.state === 'suspended')) unlock();
    startTitleMusic();
  }
  function stopTitleMusic() {
    title.wanted = false;
    stopTitleVoice(0.8);
  }

  // ---- Boss & Closing Time scores: straight to you (not through the speakers), looped.
  // In Studio mode, each boss has its own MP3; in Classic synth mode only Last Call plays.
  // While a score plays, the radio is ducked (score.duck, read by setAmbience).
  const score: ScoreState = { trackId: null, synthBuffer: null, synthFallback: false, loading: false, wanted: false, voice: null, duck: 1, gen: 0, radioReturnAt: 0, duckFade: 0, duckUntil: 0, chimePending: false };
  const pa: PaState = { source: null, nodes: null, raw: new Map(), buffers: new Map(), loading: new Map(), gen: 0, duck: 1, scoreDuck: 1, important: false };
  const paVoiceMode = (v: string | boolean) => (v === true ? 'full' : v === false ? 'off' : (v || 'off'));
  const paAllows = (mode: string, important: boolean) => mode === 'full' || (mode === 'minimal' && important);
  const effectiveRadioDuck = () => Math.min(score.duck, pa.duck);
  function applyRadioDuck(fade = 0.25) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const voice of ambientVoices.values()) if (voice.kind === 'music') {
      voice.gain.gain.setTargetAtTime(voice.spatialGain * musicGainOf(voice.def as SoundTrackMeta) * audio.musicVolume * effectiveRadioDuck(), now, fade / 3);
    }
    if (score.voice) {
      score.voice.gain.gain.setTargetAtTime(scoreVolumeOf(score.trackId) * audio.musicVolume * pa.scoreDuck, now, fade / 3);
    }
  }
  function prefetchPaClip(text: string): Promise<ArrayBuffer> | null {
    const url = paClips?.[text];
    if (!url) return null;
    const existing = pa.raw.get(url);
    if (existing) return existing;
    const promise = fetch(url)
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.arrayBuffer(); })
      .catch((err) => { pa.raw.delete(url); throw err; });
    pa.raw.set(url, promise);
    return promise;
  }
  function loadPaBuffer(text: string): Promise<AudioBuffer | null> {
    const url = paClips?.[text];
    if (!url) return Promise.resolve(null);
    if (pa.buffers.has(url)) return Promise.resolve(recall(pa.buffers, url) ?? null);
    const loading = pa.loading.get(url);
    if (loading) return loading;
    const raw = prefetchPaClip(text);
    if (!raw || !ctx) return Promise.resolve(null);
    const audioCtx = ctx;
    const promise = raw
      .then((ab) => audioCtx.decodeAudioData(ab.slice(0)))
      .then((buf) => {
        remember(pa.buffers, url, buf, audio.cache.paBuffers);
        pa.raw.delete(url); // the compressed bytes are no longer needed once decoded
        pa.loading.delete(url);
        return buf;
      })
      .catch((err) => { pa.loading.delete(url); throw err; });
    pa.loading.set(url, promise);
    return promise;
  }
  function stopPA() {
    pa.gen++;
    pa.important = false;
    if (pa.source) {
      const src = pa.source;
      const nodes = pa.nodes ?? [];
      pa.source = null;
      pa.nodes = null;
      pa.important = false;
      src.onended = null;
      try { src.stop(); } catch (_) {}
      try { src.disconnect(); } catch (_) {}
      for (const n of nodes) { try { n.disconnect(); } catch (_) {} }
    }
    if (pa.duck !== 1 || pa.scoreDuck !== 1) {
      pa.duck = 1;
      pa.scoreDuck = 1;
      applyRadioDuck(0.6);
    }
  }
  function launchPaBuffer(buffer: AudioBuffer | null | undefined, { delay = 0, gen, important = false }: { delay?: number; gen: number; important?: boolean }) {
    const mode = paVoiceMode(audio.paVoice);
    if (gen !== pa.gen || !paAllows(mode, important) || !buffer || !ctx || ctx.state !== 'running' || !master) return;
    pa.important = important;
    const cfg = audio.pa;
    const now = ctx.currentTime;
    const startAt = now + Math.max(0, delay);

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // Overhead mall ceiling speaker chain: bandpass + gentle high-shelf rolloff + atrium slapback echo + soft compressor.
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = cfg.bandpassHz;
    bandpass.Q.value = cfg.bandpassQ;

    const highshelf = ctx.createBiquadFilter();
    highshelf.type = 'highshelf';
    highshelf.frequency.value = cfg.highshelfHz;
    highshelf.gain.value = cfg.highshelfDb;

    const dryGain = ctx.createGain();
    dryGain.gain.value = cfg.dryGain;

    const delayNode = ctx.createDelay(0.5);
    delayNode.delayTime.value = cfg.slapbackDelay;

    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = cfg.echoLowpassHz;

    const feedback = ctx.createGain();
    feedback.gain.value = cfg.slapbackFeedback;

    const wetGain = ctx.createGain();
    wetGain.gain.value = cfg.slapbackWet;

    const compressor = makeCompressor(cfg.compressor);

    const outGain = ctx.createGain();
    outGain.gain.value = cfg.volume;

    src.connect(bandpass);
    bandpass.connect(highshelf);
    highshelf.connect(dryGain);
    dryGain.connect(compressor);

    highshelf.connect(delayNode);
    delayNode.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delayNode);
    echoFilter.connect(wetGain);
    wetGain.connect(compressor);

    compressor.connect(outGain);
    outGain.connect(master);

    const nodes: AudioNode[] = [bandpass, highshelf, dryGain, delayNode, echoFilter, feedback, wetGain, compressor, outGain];
    pa.source = src;
    pa.nodes = nodes;
    pa.duck = cfg.radioDuck;
    pa.scoreDuck = cfg.scoreDuck ?? cfg.radioDuck;
    applyRadioDuck(0.25);

    src.onended = () => {
      if (pa.source !== src) return;
      pa.source = null;
      pa.nodes = null;
      pa.important = false;
      try { src.disconnect(); } catch (_) {}
      for (const n of nodes) { try { n.disconnect(); } catch (_) {} }
      pa.duck = 1;
      pa.scoreDuck = 1;
      applyRadioDuck(0.6);
    };
    src.start(startAt);
  }
  function playPA(text: string | null | undefined, { delay = 0, important = false }: { delay?: number; important?: boolean } = {}) {
    if (disposed) return false;
    const mode = paVoiceMode(audio.paVoice);
    if (!paAllows(mode, important) || !text || !paClips?.[text]) return false;
    stopPA();
    if (!ctx || ctx.state !== 'running') return false;
    const gen = ++pa.gen;
    const url = paClips[text];
    if (pa.buffers.has(url)) {
      launchPaBuffer(recall(pa.buffers, url), { delay, gen, important });
      return true;
    }
    loadPaBuffer(text).then((buffer) => {
      if (buffer) launchPaBuffer(buffer, { delay, gen, important });
    }).catch((err) => {
      console.warn('PA clip could not be loaded:', err);
    });
    return true;
  }
  function setPaVoice(enabled: string | boolean) {
    const mode = paVoiceMode(enabled);
    audio.paVoice = mode;
    if (mode === 'off' || (mode === 'minimal' && !pa.important)) stopPA();
  }
  function stopScoreVoice(seconds: number) {
    const voice = score.voice;
    score.voice = null;
    if (!voice || !ctx) return;
    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, seconds / 3);
    voice.source.stop(now + seconds);
    voice.source.onended = () => { voice.source.disconnect(); voice.gain.disconnect(); };
  }
  function startScore(buffer: AudioBuffer) {
    if (!score.wanted || score.voice || !buffer || !ctx || ctx.state !== 'running' || !world) return;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(scoreVolumeOf(score.trackId) * audio.musicVolume * pa.scoreDuck, now, closingMusic.fadeInSeconds / 3);
    gain.connect(world);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start(now);
    score.voice = { source, gain };
  }
  function playScore(trackId: string = closingMusic.track.id, { synthFallback = false }: { synthFallback?: boolean } = {}) {
    if (disposed) return;
    const studio = useStudio(trackId);
    score.synthFallback = synthFallback;
    // Clean no-op in Classic synth mode for mid-run boss tracks unless synthFallback is requested (e.g. Boss Rush):
    // remember trackId so switching live back to Studio resumes it, without leaving score.wanted true.
    if (!studio && !synthFallback && trackId !== closingMusic.track.id) {
      if (score.voice) stopScoreVoice(0.5);
      score.wanted = false;
      score.trackId = trackId;
      score.duck = 1;
      score.radioReturnAt = 0;
      score.chimePending = false;
      score.loading = false;
      score.gen++;
      return;
    }
    if (score.wanted && score.trackId === trackId && (score.voice || score.loading)) return;
    if (score.trackId !== trackId) {
      if (score.voice) stopScoreVoice(0.5);
      score.loading = false;
      score.gen++;
    }
    score.wanted = true;
    score.trackId = trackId;
    score.duck = closingMusic.radioDuck;
    score.radioReturnAt = 0;
    score.chimePending = false;
    score.duckFade = closingMusic.radioDuckOutSeconds;
    score.duckUntil = (ctx?.currentTime ?? 0) + closingMusic.radioDuckOutSeconds;
    if (!ctx) return;
    const audioCtx = ctx;
    if (studio && studioBuffers.has(trackId)) { score.loading = false; score.gen++; startScore(recall(studioBuffers, trackId)!); return; }
    if (!studio && score.synthBuffer) { score.loading = false; score.gen++; startScore(score.synthBuffer); return; }
    if (score.loading) return;
    const gen = ++score.gen;
    score.loading = true;
    const pending = studio
      ? loadStudioBuffer(trackId)
      : Promise.resolve().then(() => renderMusic(closingMusic.track.id)).then((pcm) => {
        const buffer = audioCtx.createBuffer(2, pcm.left.length, pcm.sampleRate);
        buffer.getChannelData(0).set(pcm.left);
        buffer.getChannelData(1).set(pcm.right);
        score.synthBuffer = buffer;
        return buffer;
      });
    pending.then((buffer) => {
      if (gen !== score.gen) return;
      score.loading = false;
      if (score.wanted && score.trackId === trackId && useStudio(trackId) === studio) startScore(buffer);
    }).catch((error) => {
      if (gen !== score.gen) return;
      score.loading = false;
      console.warn(`${trackId} could not be prepared:`, error);
    });
  }
  /** Ends the score: faded out, or (resolve) cut short under a resolving chord on the same bus. */
  function stopScore({ resolve = false }: { resolve?: boolean } = {}) {
    const prevTrackId = score.trackId;
    score.wanted = false;
    score.trackId = null;
    score.loading = false;
    score.gen++;
    const hadVoice = !!score.voice;
    const seconds = resolve ? closingMusic.resolveFadeSeconds : closingMusic.fadeOutSeconds;
    stopScoreVoice(seconds);
    if (hadVoice && ctx && ctx.state === 'running') {
      score.duck = closingMusic.radioDuck;
      score.radioReturnAt = ctx.currentTime + closingMusic.radioReturnDelaySeconds;
      score.chimePending = true;
    } else {
      score.duck = 1;
      score.radioReturnAt = 0;
      score.chimePending = false;
    }
    if (hadVoice && resolve && ctx && ctx.state === 'running' && world) {
      const now = ctx.currentTime;
      const chord = ctx.createGain();
      chord.gain.value = scoreVolumeOf(prevTrackId) * audio.musicVolume * pa.scoreDuck;
      chord.connect(world);
      let remaining = closingMusic.resolve.length;
      for (const layer of closingMusic.resolve as readonly SoundLayerDef[]) {
        const source = playLayer(layer, now + (layer.delay ?? 0), 1, 1, chord);
        const cleanup = source.onended;
        source.onended = (ev) => { cleanup?.call(source, ev); if (--remaining === 0) chord.disconnect(); };
      }
    }
  }
  /** Switches between 'studio' (MP3 OST) and 'synth' (classic procedural engine) live. */
  function setSoundtrack(mode: string) {
    audio.soundtrack = mode;
    if (mode === 'studio' && ctx && !isOffline()) preloadSfx();
    station.gen++;
    station.current = null; station.next = null; station.cursor = 0; station.failures = 0; station.retryAt = 0; station.loading = false;
    if (ctx) {
      const voice = ambientVoices.get('mall_music');
      if (voice) { fadeOut(voice, ctx.currentTime, atmosphere.ambience.fadeSeconds); ambientVoices.delete('mall_music'); }
    }
    if (title.wanted && useStudio('titleTheme')) startTitleMusic();
    else stopTitleVoice(0.35);
    if (score.wanted || score.trackId) {
      const id = score.trackId ?? closingMusic.track.id;
      const fallback = Boolean(score.synthFallback);
      stopScoreVoice(0.35);
      score.trackId = null; score.loading = false; score.gen++;
      playScore(id, { synthFallback: fallback });
    }
  }

  return {
    playDeathMusic,
    stopDeathMusic,
    playTitleMusic,
    stopTitleMusic,
    playScore,
    stopScore,
    playPA,
    stopPA,
    setPaVoice,
    setSoundtrack,
    get scorePlaying() { return score.wanted; },
    setAmbience,
    // A new run: the next song in the rotation if it is ready (else this one again), from the top.
    resetMusic() {
      if (station.next) { station.current = station.next; station.next = null; }
      station.cursor = 0;
      score.chimePending = false;
      score.radioReturnAt = 0;
      if (!score.wanted) score.duck = 1;
    },
    /** The song on the radio now: { id, title } or null. */
    get nowPlaying() { return station.current && { id: station.current.track.id, title: station.current.track.title }; },
    /** 0..1: how worn the tape sounds (main.ts, from the round and the horror setting: audio/mallMusic.ts tapeWear). */
    setTapeWear(amount: number) {
      const wear = Math.max(0, Math.min(1, amount));
      if (wear === station.wear) return;
      station.wear = wear;
      if (!ctx) return;
      const now = ctx.currentTime, voice = ambientVoices.get('mall_music');
      if (!voice) return;
      voice.offset = positionOf(voice, now); voice.startedAt = now; voice.rate = 2 ** (wearCents() / 1200);
      const src = voice.source as AudioBufferSourceNode;
      if (src.detune) src.detune.value = wearCents();
      if (voice.wobbleDepth) voice.wobbleDepth.gain.value = wear * radio.tapeWear.wobbleCents;
    },
    // The idle saver (core/idleSaver.js): the whole audio graph stops while nobody is there, and carries on from the same spot.
    setSleeping(isSleeping: boolean) {
      sleeping = Boolean(isSleeping);
      if (!ctx || disposed) return;
      const audioCtx = ctx as AudioContext;
      if (sleeping) audioCtx.suspend?.()?.catch?.(() => {});
      else if (audioCtx.state === 'suspended') {
        const resumed = audioCtx.resume?.();
        resumed?.then?.(() => {
          if (disposed) return;
          if (audioCtx.state === 'running') detachUnlockListeners();
          else if (!sleeping) attachUnlockListeners();
        }, () => {
          if (!disposed && !sleeping) attachUnlockListeners();
        });
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      detachUnlockListeners();
      if (crowdTimer !== null) { clearTimeout(crowdTimer); crowdTimer = null; }
      station.gen++;
      station.loading = false;
      score.gen++;
      score.loading = false;
      score.wanted = false;
      score.trackId = null;
      score.chimePending = false;
      score.radioReturnAt = 0;
      score.duck = 1;
      title.wanted = false;
      title.loading = false;
      stopPA();
      if (ctx) {
        ctx.removeEventListener?.('statechange', onContextStateChange);
        const now = ctx.currentTime;
        if (deathVoice) {
          const voice = deathVoice;
          deathVoice = null;
          for (const source of voice.sources) { try { source.stop(now); } catch {} }
          try { voice.gain.disconnect?.(); } catch {}
        }
        if (title.voice) {
          const voice = title.voice;
          title.voice = null;
          voice.source.onended = null;
          try { voice.source.stop(now); } catch {}
          try { voice.source.disconnect?.(); } catch {}
          try { voice.gain.disconnect?.(); } catch {}
        }
        if (score.voice) {
          const voice = score.voice;
          score.voice = null;
          voice.source.onended = null;
          try { voice.source.stop(now); } catch {}
          try { voice.source.disconnect?.(); } catch {}
          try { voice.gain.disconnect?.(); } catch {}
        }
        if (crowd.voice) {
          const voice = crowd.voice;
          crowd.voice = null;
          crowd.offAt = null;
          voice.source.onended = null;
          for (const node of voice.nodes) {
            try { if (node.stop) node.stop(now); } catch {}
            try { node.disconnect?.(); } catch {}
          }
        }
        for (const voice of ambientVoices.values()) {
          voice.source.onended = null;
          for (const node of voice.nodes) {
            try { if (node.stop) node.stop(now); } catch {}
            try { node.disconnect?.(); } catch {}
          }
        }
      }
      ambientVoices.clear();
      for (const voice of liveVoices.slice()) {
        try { steal(voice); } catch {}
        forget(voice);
      }
    },
    setMusicVolume(volume: number) {
      audio.musicVolume = volume;
      if (deathVoice) deathVoice.gain.gain.value = deathMusic.volume * volume;
      if (!ctx) return;
      for (const voice of ambientVoices.values()) if (voice.kind === 'music') {
        voice.gain.gain.setTargetAtTime(voice.spatialGain * musicGainOf(voice.def as SoundTrackMeta) * volume * effectiveRadioDuck(), ctx.currentTime, atmosphere.ambience.fadeSeconds);
      }
      if (score.voice) score.voice.gain.gain.setTargetAtTime(scoreVolumeOf(score.trackId) * volume * pa.scoreDuck, ctx.currentTime, 0.05);
      if (title.voice) title.voice.gain.gain.setTargetAtTime(titleTargetGain(), ctx.currentTime, 0.05);
    },
    /** A positional world sound (game/ambience.js): panned, at the ambience volume, no pitch wobble. */
    playAmbient(name: string, { volume = 1, pan = 0 }: { volume?: number; pan?: number } = {}) {
      const recipe = recipeFor(name);
      if (!recipe || !canPlay()) return null;
      return playRecipe(name, { ...recipe, pitchVariation: 0 }, { volume: volume * audio.ambienceVolume, pan, panned: true });
    },
    /**
     * Play a sound by name (see config/audio.ts).
     */
    play(name?: string | null, { volume = 1, pan = 0, side = null, pitch = 1, step = 0, variant = null, at = null, spatial = null }: PlayOptions = {}): PlayHandle | null {
      if (!name) return null;
      // (flavourEvery: an automatic gun's build flavour rides on every Nth shot, not all of them: clearer, and cheaper)
      if (variant?.stuffing && recipes[name]) {
        const every = normalizeRecipe(recipes[name]).flavourEvery;
        if (every > 1) {
          const n = (flavourCount.get(name) ?? 0) + 1;
          flavourCount.set(name, n);
          if (n % every) variant = { ...variant, stuffing: null };
        }
      }
      const recipe = recipeFor(name, variant);
      if (!recipe || !canPlay()) return null;
      return playRecipe(name, recipe, { volume, pan, side, pitch, step, at, spatial });
    },
    /** Once a frame (main.ts render): every live positional voice is re-placed (it follows its zombie), idle rooms unfed. */
    updateSpatial() {
      if (!ctx) return;
      const now = ctx.currentTime;
      for (const entry of positional) {
        const p = entry.spatial.place(placed);
        if (p) applyPlacement(entry, p, now, false); // (null: the zombie is gone; the tail stays where it was)
      }
      idleRemoteRooms(now);
    },
    setCrowd,
    /** Settings (3D sound, Zombie sound voices): re-reads config/spatialAudio.ts mode and quality. Live panners switch too. */
    setSpatial() {
      spatialState = { ...readSpatial(), dropped: spatialState.dropped };
      const model = panningModel();
      for (const entry of positional) entry.panner.panningModel = model;
      if (crowd.voice) crowd.voice.panner.panningModel = model;
      while (positional.length > spatialState.maxVoices) {
        const low = lowestVoice(positional);
        if (!low) break;
        steal(low.voice);
      }
    },
    /** How the positional side stands: { voices, max, hrtf, dropped, rooms (extra rooms fed), crowd (its gain or 0) }. */
    get spatialStats() {
      return { voices: positional.length, max: spatialState.maxVoices, hrtf: spatialState.hrtf, dropped: spatialState.dropped,
        rooms: remote.filter((s) => s.fed).map((s) => s.room), crowd: crowd.voice ? crowd.voice.gain.gain.value : 0 };
    },
    /** The live positional voices' panners (where each was last placed: { x, y, z }), for the tests and the audition. */
    get positionalVoices() { return positional.map((e) => ({ key: e.voice.key, at: e.panner.at, model: e.panner.panningModel, score: e.score })); },
    setRoom,
    setReverbEnabled,
    /** The room preset the reverb is in now (config/audio.ts rooms), or the one it will start in. */
    get room() { return reverb.room ?? reverb.wanted; },
    /** How many voices are playing (the audition page and the tests watch it). */
    get voiceCount() { return liveVoices.length; },
    /** The context once unlocked (the audition page renders through it). */
    get context() { return ctx; },

    unlock, // also called when the game starts (a click), just in case

    // Settings > Audio. Safe before the audio context exists (unlock() then starts at audio.masterVolume).
    setMasterVolume(volume: number) {
      if (master) master.gain.value = volume;
    },

    get ready() {
      return !!ctx && ctx.state === 'running';
    },
  };
}
