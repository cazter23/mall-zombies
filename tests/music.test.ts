import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/headlessGame.ts';
import { renderTrack, songEvents, noteNumber, parseChord, trackById, tapeWear } from '../src/audio/mallMusic.ts';
type TrackDef = Parameters<typeof renderTrack>[0];
import { radio } from '../src/config/music.ts';
import { radioTracks } from '../src/config/radioTracks.ts';
import { deathMusic } from '../src/config/deathMusic.ts';
import { closingMusic } from '../src/config/closingMusic.ts';
import { feel } from '../src/config/feel.ts';
import { headlessGame } from './helpers/headlessGame.ts';
import { audio } from '../src/config/audio.ts';
import { createSound } from '../src/audio/sound.ts';
type SoundOptions = Parameters<typeof createSound>[0];
import { createAmbience } from '../src/game/ambience.ts';
import type { AmbienceMap, AmbienceVoice } from '../src/game/ambience.ts';
import { createSettings } from '../src/game/settings.ts';
import type { SettingsContext } from '../src/config/settings.ts';
import type { FakeElement } from './helpers/menuDom.ts';
import * as THREE from 'three';

type AudioWin = { AudioContext: unknown };
type FetchGlobal = { fetch: unknown; localStorage: unknown };

test('notes and chord symbols read as expected', () => {
  assert.equal(noteNumber('C4'), 60);
  assert.equal(noteNumber('Bb3'), 58);
  assert.equal(noteNumber('F#5'), 78);
  assert.equal(noteNumber(69), 69);
  assert.deepEqual(parseChord('Ebmaj9'), { root: 3, intervals: [0, 4, 11, 14], bass: 3 });
  assert.equal(parseChord('Bb/F').bass, 5);
  assert.throws(() => parseChord('Cwhatever'));
  assert.throws(() => noteNumber('H2'));
});

test('Galleria FM has six original songs, each parsing into a full form with drums, a melody and a sensible length', () => {
  assert.equal(radioTracks.length, 6);
  assert.equal(new Set(radioTracks.map((t) => t.id)).size, 6);
  for (const track of radioTracks) {
    const events = songEvents(track as unknown as TrackDef);
    const seconds = radio.chime.seconds + events.beats * 60 / track.bpm + radio.tailSeconds;
    assert.ok(seconds > 90 && seconds < 170, `${track.id}: ${seconds.toFixed(0)} s`);
    assert.ok(events.drums.length > 100, `${track.id} has drums`);
    const section = (track.sections as Record<string, { melody?: { part?: string } }>)[track.form[1]];
    assert.ok(events.notes.some((n) => section.melody?.part === n.part), `${track.id} has a melody early on`);
    for (const note of events.notes) assert.ok(note.midi >= 28 && note.midi <= 96, `${track.id}: note ${note.midi} out of range`);
    assert.ok(track.gain > 0 && track.lowpassHz > 1000 && track.highpassHz > 0);
    assert.equal(trackById(track.id), track);
  }
});

test('every song renders deterministically: stereo, no clipping, headroom, the chime first, and no silent stretch', () => {
  const rate = 4000;
  for (const track of radioTracks) {
    const a = renderTrack(track as unknown as TrackDef, { sampleRate: rate }), b = renderTrack(track as unknown as TrackDef, { sampleRate: rate });
    assert.deepEqual(a.left, b.left, `${track.id}: two renders are identical`);
    let energy = 0, stereo = 0;
    for (let i = 0; i < a.left.length; i++) {
      for (const v of [a.left[i], a.right[i]]) { assert.ok(Number.isFinite(v) && Math.abs(v) <= radio.peak + 1e-6); energy += v * v; }
      stereo += Math.abs(a.left[i] - a.right[i]);
    }
    assert.ok(stereo / a.left.length > 0.001, `${track.id} is stereo`);
    assert.ok(Math.sqrt(energy / (a.left.length * 2)) < 0.3, `${track.id} leaves headroom for combat`);
    const rms = (from: number, to: number) => { let sq = 0; for (let i = Math.floor(from * rate); i < Math.floor(to * rate); i++) sq += a.left[i] ** 2; return Math.sqrt(sq / ((to - from) * rate)); };
    assert.ok(rms(0, 0.8) > 0.02, `${track.id} opens with the station chime`);
    for (let t = a.songStart; t < a.seconds - radio.tailSeconds - 2; t += 2) assert.ok(rms(t, t + 2) > 0.01, `${track.id} is silent at ${t.toFixed(0)} s`);
  }
});

test('the tape wears from its round to full, and not at all with the horror layer off', () => {
  const { fromRound, fullRound } = radio.tapeWear;
  assert.equal(tapeWear(1), 0);
  assert.equal(tapeWear(fromRound), 0);
  assert.ok(tapeWear((fromRound + fullRound) / 2) > 0.4 && tapeWear((fromRound + fullRound) / 2) < 0.6);
  assert.equal(tapeWear(fullRound + 10), 1);
  assert.equal(tapeWear(fullRound, false), 0);
});

interface FakeNode {
  kind: string;
  gain: { value: number };
  frequency: { value: number };
  pan: { value: number };
  detune: { value: number };
  buffer?: { numberOfChannels?: number; tag?: string };
  loop?: boolean;
  disconnected?: boolean;
  started?: unknown[];
  stopped?: number;
  onended?: () => void;
  [key: string]: unknown;
}
function fakeAudio() {
  const nodes: FakeNode[] = [], sources: FakeNode[] = [];
  const param = () => ({ value: 0, setValueAtTime(v: number) { this.value = v; }, linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime(v: number) { this.value = v; } });
  const make = (kind: string): FakeNode => {
    const n: FakeNode = { kind, gain: param(), frequency: param(), pan: param(), Q: param(), threshold: param(), ratio: param(),
      attack: param(), release: param(), knee: param(), detune: param(), delayTime: param(),
      connect() {}, disconnect() { this.disconnected = true; }, start(...args: unknown[]) { this.started = args; },
      stop(at: number) { this.stopped = at; } };
    nodes.push(n); if (kind === 'source' || kind === 'oscillator') sources.push(n); return n;
  };
  let ctx!: FakeAudioContext;
  class FakeAudioContext {
    state = 'running';
    currentTime = 10;
    sampleRate = 16;
    destination = {};
    addEventListener?: (type: string, fn: () => void) => void;
    removeEventListener?: (type: string, fn: () => void) => void;
    decodeAudioData(ab: ArrayBuffer): Promise<unknown> { void ab; return Promise.resolve({}); }
    suspend(): Promise<void> { return Promise.resolve(); }
    resume(): Promise<void> { return Promise.resolve(); }
    constructor() { ctx = this; }
    createBuffer(channels: number, length: number, rate: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { duration: length / rate, numberOfChannels: channels, getChannelData: (n: number) => data[n] };
    }
    createDynamicsCompressor() { return make('compressor'); }
    createGain() { return make('gain'); }
    createBiquadFilter() { return make('filter'); }
    createDelay() { return make('delay'); }
    createStereoPanner() { return make('pan'); }
    createBufferSource() { return make('source'); }
    createOscillator() { return make('oscillator'); }
  }
  return { AudioContext: FakeAudioContext, nodes, sources, context: () => ctx };
}

test('End of Shift schedules once at death, anchors the bell to the receipt, respects music volume, and cancels future notes on restart', () => {
  const f = fakeAudio(), previous = window.AudioContext, volume = audio.musicVolume;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  try {
    const sound = createSound();
    sound.playDeathMusic({ receiptAt: 1.6 });
    assert.equal(f.sources.length, 0, 'locked audio never queues a delayed sting');
    sound.unlock();
    sound.playDeathMusic({ receiptAt: 1.6 });
    const voices = f.sources.slice();
    assert.equal(voices.length, deathMusic.layers.length);
    const bellIndex = deathMusic.layers.findIndex((layer) => 'anchor' in layer && layer.anchor === 'receipt');
    assert.equal(voices[bellIndex].started![0], 11.6);
    assert.ok(voices.some((source) => (source.started![0] as number) > 14), 'ending chords are scheduled in the future');
    const bus = f.nodes.filter((node) => node.kind === 'gain')[2]; // (after the master and the world bus: audio/sound.js unlock)
    sound.setMusicVolume(0);
    assert.equal(bus.gain.value, 0);
    sound.setMusicVolume(0.5);
    assert.equal(bus.gain.value, deathMusic.volume * 0.5);
    sound.stopDeathMusic();
    for (const source of voices) assert.equal(source.stopped, 10 + deathMusic.stopFadeSeconds);
    sound.stopDeathMusic(); // harmless if already stopped
    sound.playDeathMusic({ receiptAt: 1.6 });
    const replacementBus = f.nodes.filter((node) => node.kind === 'gain').at(-deathMusic.layers.length - 1)!;
    voices.forEach((source) => source.onended!());
    assert.ok(bus.disconnected);
    assert.equal(replacementBus.disconnected, undefined, 'old callbacks cannot disconnect the replacement');
    sound.stopDeathMusic();
    for (const source of f.sources.slice(voices.length)) source.onended!();
    assert.ok(f.nodes.filter((node) => node.kind === 'gain').every((node, i) => i <= 1 || node.disconnected)); // (master and the world bus stay)
  } finally { (window as unknown as AudioWin).AudioContext = previous; audio.musicVolume = volume; }
});

test('a real run plays its sting once on death and stops it when Play again or Main Menu resets the run', () => {
  const calls: unknown[][] = [];
  const t = headlessGame({ sound: {
    play() { return null; },
    playDeathMusic: (options) => calls.push(['play', options]),
    stopDeathMusic: () => calls.push(['stop']),
  } });
  t.tick();
  t.g.health.takeDamage(10000);
  t.g.health.takeDamage(10000);
  t.tick(180);
  assert.deepEqual(calls, [['play', { receiptAt: feel.death.resultsDelay }]]);
  t.g.resetRun();
  assert.equal(calls.at(-1)![0], 'stop');
  t.g.resetRun();
  assert.equal(calls.at(-1)![0], 'stop');
});

const pcm = (seconds: number) => ({ left: new Float32Array(seconds * 16), right: new Float32Array(seconds * 16), sampleRate: 16 });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the radio renders the song playing and the next one, crossfades at the end, and announces each song once', async () => {
  const f = fakeAudio(), previous = window.AudioContext, volumes = [audio.musicVolume, audio.ambienceVolume];
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  const rendered: string[] = [], announced: string[] = [];
  try {
    audio.musicVolume = 0.45;
    const sound = createSound({ renderMusic: (id: string) => { rendered.push(id); return pcm(20); }, random: () => 0.5, onTrackChange: (t: { id: string }) => announced.push(t.id) } as unknown as SoundOptions);
    sound.unlock();
    const mix = (id: string) => [{ id, kind: 'music', gain: 0.8, pan: 0 }, { id: 'vent', kind: 'ventilation', gain: 0.5, pan: 0 }];
    sound.setAmbience(mix('hall'));
    assert.equal(f.sources.length, 1, 'HVAC starts while the first song is prepared');
    await settle();
    assert.equal(rendered.length, 2, 'the song playing and the one after it, no more');
    sound.setAmbience(mix('hall'));
    const first = f.sources.find((s) => s.buffer?.numberOfChannels === 2)!;
    assert.ok(first.loop);
    assert.deepEqual(first.started, [10, 0]);
    assert.equal(sound.nowPlaying!.id, rendered[0]);
    assert.deepEqual(announced, [rendered[0]]);

    // Changing speakers keeps the same song and timeline; pausing remembers where it was.
    f.context().currentTime = 12.5; sound.setAmbience(mix('mart'));
    assert.equal(f.sources.filter((s) => s.buffer?.numberOfChannels === 2).length, 1);
    sound.setAmbience([]);
    f.context().currentTime = 13; sound.setAmbience(mix('mart'));
    assert.deepEqual(f.sources.filter((s) => s.buffer?.numberOfChannels === 2).at(-1)!.started, [13, 2.5], 'resume keeps its place');
    assert.equal(announced.length, 1, 'resuming is not a new song');

    // Near the end: the next song starts (from its top, with the chime) and the old one fades out.
    const playing = f.sources.filter((s) => s.buffer?.numberOfChannels === 2).at(-1)!;
    f.context().currentTime = 13 + (20 - 2.5) - radio.crossfadeSeconds + 0.1;
    sound.setAmbience(mix('mart'));
    const next = f.sources.filter((s) => s.buffer?.numberOfChannels === 2).at(-1)!;
    assert.notEqual(next, playing);
    assert.equal(next.started![1], 0);
    assert.ok(playing.stopped! > f.context().currentTime, 'the old song fades out rather than cutting');
    assert.equal(sound.nowPlaying!.id, rendered[1]);
    assert.deepEqual(announced, [rendered[0], rendered[1]]);
    await settle();
    assert.equal(rendered.length, 3, 'the one after that is prepared while this one plays');

    // Volume: music alone.
    sound.setMusicVolume(0);
    const musicGain = f.nodes.filter((n) => n.kind === 'gain').at(-2)!;
    assert.equal(musicGain.gain.value, 0);
    sound.setAmbience([]);
  } finally { (window as unknown as AudioWin).AudioContext = previous; [audio.musicVolume, audio.ambienceVolume] = volumes; }
});

test('the rotation plays every song once before any repeats, never the same song twice running; a new run moves on', async () => {
  const f = fakeAudio(), previous = window.AudioContext;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  const rendered: string[] = [];
  let seed = 3;
  const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  try {
    const sound = createSound({ renderMusic: (id: string) => { rendered.push(id); return pcm(10); }, random } as unknown as SoundOptions);
    sound.unlock();
    const mix = [{ id: 'hall', kind: 'music', gain: 0.8, pan: 0 }];
    for (let i = 0; i < 20; i++) {
      sound.setAmbience(mix);
      await settle();
      sound.setAmbience([]);
      sound.resetMusic(); // (a new run: the next song)
    }
    assert.equal(rendered[0], radio.opener, 'every session opens with the mall theme');
    const n = radioTracks.length;
    for (let start = 0; start + n <= rendered.length; start += n) {
      assert.equal(new Set(rendered.slice(start, start + n)).size, n, `songs ${start}..${start + n - 1} are all different`);
    }
    for (let i = 1; i < rendered.length; i++) assert.notEqual(rendered[i], rendered[i - 1], 'never the same song twice running');
  } finally { (window as unknown as AudioWin).AudioContext = previous; }
});

test('tape wear sags the pitch and wobbles it, and the timeline runs at the sagged speed', async () => {
  const f = fakeAudio(), previous = window.AudioContext;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  try {
    const sound = createSound({ renderMusic: () => pcm(60) } as unknown as SoundOptions);
    sound.unlock();
    const mix = [{ id: 'hall', kind: 'music', gain: 0.8, pan: 0 }];
    sound.setAmbience(mix); await settle(); sound.setAmbience(mix);
    const source = f.sources.find((s) => s.buffer?.numberOfChannels === 2)!;
    assert.equal(source.detune.value, 0);
    sound.setTapeWear(1);
    assert.equal(source.detune.value, radio.tapeWear.detuneCents);
    f.context().currentTime = 20;
    sound.setAmbience([]);
    f.context().currentTime = 21;
    sound.setTapeWear(0);
    sound.setAmbience(mix);
    const resumed = f.sources.filter((s) => s.buffer?.numberOfChannels === 2).at(-1)!;
    const sagged = 10 * 2 ** (radio.tapeWear.detuneCents / 1200);
    assert.ok(Math.abs((resumed.started![1] as number) - sagged) < 1e-6, 'ten seconds at the sagged speed is a little less than ten seconds of song');
    sound.setAmbience([]);
  } finally { (window as unknown as AudioWin).AudioContext = previous; }
});

test('one strongest music speaker leaves space for mechanical ambience; reset rewinds the soundtrack', () => {
  let mix: AmbienceVoice[] = [], resets = 0;
  const emit = (id: string, kind: string, x: number) => ({ id, kind, zone: 'room', position: [x, 1.6, 0], range: 10 });
  const a = createAmbience({
    map: { zones: { room: { open: true } }, ambience: [emit('speaker1', 'music', 1), emit('speaker2', 'music', 2),
      emit('speaker3', 'music', 3), emit('vent', 'ventilation', 4), emit('fridge', 'refrigerator', 5)] } as unknown as AmbienceMap,
    player: { position: new THREE.Vector3(), height: 2, yaw: 0 }, colliders: [],
    sound: { setAmbience(v: AmbienceVoice[]) { mix = v; }, resetMusic() { resets++; } },
  });
  a.update(1 / 60, true);
  assert.deepEqual(mix.map(v => v.id), ['speaker1', 'vent', 'fridge']);
  a.reset(); assert.deepEqual(mix, []); assert.equal(resets, 1);
});

test('music volume is saved/restored and independent of master and environmental sound', () => {
  const savedStorage = globalThis.localStorage, volumes = [audio.masterVolume, audio.ambienceVolume, audio.musicVolume];
  const saved: Record<string, string> = {};
  (globalThis as unknown as FetchGlobal).localStorage = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } };
  const ctx = { renderer: { setPixelRatio() {} }, hud: { setFpsVisible() {} }, sound: { setMasterVolume() {}, setMusicVolume() {} } } as unknown as SettingsContext;
  try {
    const s = createSettings(ctx), master = s.get('masterVolume'), ambience = s.get('ambienceVolume');
    s.set('musicVolume', 0); assert.equal(audio.musicVolume, 0);
    assert.equal(s.get('masterVolume'), master); assert.equal(s.get('ambienceVolume'), ambience);
    assert.equal(createSettings(ctx).get('musicVolume'), 0);
    s.reset('Audio'); assert.equal(s.get('musicVolume'), s.defs.find(d => d.id === 'musicVolume')!.default);
  } finally {
    (globalThis as unknown as FetchGlobal).localStorage = savedStorage;
    [audio.masterVolume, audio.ambienceVolume, audio.musicVolume] = volumes;
  }
});

test('the now-playing card shows the station and the song', async () => {
  const { menuDom } = await import('./helpers/menuDom.ts');
  menuDom();
  const { createRadioTicker } = await import('../src/ui/radioTicker.ts');
  const ticker = createRadioTicker();
  assert.equal(ticker.showing, false);
  ticker.show(trackById('escalatorBossa')!);
  assert.equal(ticker.showing, true);
  assert.equal(ticker.title, 'Escalator Bossa');
  assert.ok((ticker.element as unknown as FakeElement).textContent.includes(radio.station));
  ticker.show(trackById('foodCourtFunk')!); // (a second song restarts the card's timer)
  assert.equal(ticker.title, 'Food Court Funk');
});

test('soundtrack setting is saved/restored and switches live between Studio and Classic synth', () => {
  const savedStorage = globalThis.localStorage, previousMode = audio.soundtrack;
  const saved: Record<string, string> = {}, switched: string[] = [];
  (globalThis as unknown as FetchGlobal).localStorage = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } };
  const ctx = { renderer: { setPixelRatio() {} }, hud: { setFpsVisible() {} }, sound: { setMasterVolume() {}, setMusicVolume() {}, setSoundtrack: (m: string) => switched.push(m) } } as unknown as SettingsContext;
  try {
    const s = createSettings(ctx);
    assert.equal(s.get('soundtrack'), 'studio');
    s.set('soundtrack', 'synth');
    assert.equal(audio.soundtrack, 'synth');
    assert.equal(switched.at(-1), 'synth');
    assert.equal(createSettings(ctx).get('soundtrack'), 'synth');
    s.reset('Audio');
    assert.equal(s.get('soundtrack'), 'studio');
  } finally {
    (globalThis as unknown as FetchGlobal).localStorage = savedStorage;
    audio.soundtrack = previousMode;
  }
});

test('Studio OST plays title theme and per-boss scores, and stops cleanly when switching to Classic synth', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext, prevFetch = globalThis.fetch, prevMode = audio.soundtrack;
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    async decodeAudioData() {
      return { duration: 90, numberOfChannels: 2, getChannelData: () => new Float32Array(16) };
    }
  };
  const fetched: unknown[] = [];
  (globalThis as unknown as FetchGlobal).fetch = async (url: unknown) => { fetched.push(url); return { ok: true, async arrayBuffer() { return new ArrayBuffer(8); } }; };
  const fakeTracks = {
    titleTheme: 'mock://titleTheme.mp3',
    bossJanitor: 'mock://bossJanitor.mp3',
    lastCall: 'mock://lastCall.mp3',
  };
  try {
    audio.soundtrack = 'studio';
    const sound = createSound({ studioTracks: fakeTracks, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    sound.playTitleMusic();
    await settle();
    assert.equal(fetched[0], 'mock://titleTheme.mp3');
    assert.equal(f.sources.length, 1);
    const titleSource = f.sources[0];
    assert.equal(titleSource.loop, true);
    sound.stopTitleMusic();
    assert.ok(titleSource.stopped! > f.context().currentTime);

    sound.playScore('bossJanitor');
    await settle();
    assert.equal(fetched[1], 'mock://bossJanitor.mp3');
    assert.equal(sound.scorePlaying, true);
    const bossSource = f.sources.at(-1)!;
    assert.equal(bossSource.loop, true);

    sound.setSoundtrack('synth');
    assert.ok(bossSource.stopped! > f.context().currentTime, 'switching to synth stops the Studio boss score');
    sound.stopScore();
    assert.equal(sound.scorePlaying, false);
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
    audio.soundtrack = prevMode;
  }
});

test('PA voice setting persists Full/Minimal/Off across reloads and Audio tab reset', () => {
  const savedStorage = globalThis.localStorage, prevPa = audio.paVoice;
  const saved: Record<string, string> = {}, switched: string[] = [];
  (globalThis as unknown as FetchGlobal).localStorage = { getItem: (key: string) => saved[key] ?? null, setItem: (key: string, value: string) => { saved[key] = value; } };
  const ctx = { renderer: { setPixelRatio() {} }, hud: { setFpsVisible() {} }, sound: { setMasterVolume() {}, setMusicVolume() {}, setPaVoice: (v: string) => switched.push(v) } } as unknown as SettingsContext;
  try {
    const s = createSettings(ctx);
    assert.equal(s.get('paVoice'), 'full');
    s.set('paVoice', 'minimal');
    assert.equal(audio.paVoice, 'minimal');
    assert.equal(switched.at(-1), 'minimal');
    assert.equal(createSettings(ctx).get('paVoice'), 'minimal');
    s.set('paVoice', 'off');
    assert.equal(audio.paVoice, 'off');
    assert.equal(switched.at(-1), 'off');
    s.reset('Audio');
    assert.equal(s.get('paVoice'), 'full');
  } finally {
    (globalThis as unknown as FetchGlobal).localStorage = savedStorage;
    audio.paVoice = prevPa;
  }
});

test('PA voice fetches, routes through ceiling-speaker FX, honors delay and Minimal mode, and stops cleanly when disabled', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext, prevFetch = globalThis.fetch, prevPa = audio.paVoice;
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    async decodeAudioData() {
      return { duration: 3, numberOfChannels: 1, getChannelData: () => new Float32Array(16) };
    }
  };
  const fetched: unknown[] = [];
  (globalThis as unknown as FetchGlobal).fetch = async (url: unknown) => { fetched.push(url); return { ok: true, async arrayBuffer() { return new ArrayBuffer(8); } }; };
  const fakePa = { 'Attention shoppers.': 'mock://pa_test.mp3', 'Boss spawned.': 'mock://pa_boss.mp3' };
  try {
    audio.paVoice = 'full';
    const sound = createSound({ paClips: fakePa, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    assert.equal(sound.playPA('Unknown line.'), false);
    assert.equal(sound.playPA('Attention shoppers.', { delay: 0.52 }), true);
    await settle();
    assert.equal(fetched[0], 'mock://pa_test.mp3');
    const paSource = f.sources.at(-1)!;
    assert.ok(Math.abs((paSource.started![0] as number) - (f.context().currentTime + 0.52)) < 1e-6);
    assert.ok(f.nodes.some((n) => n.kind === 'delay'), 'ceiling speaker slapback delay node created');

    // Switching to Minimal stops non-important clips and only allows important ones.
    sound.setPaVoice('minimal');
    assert.equal(audio.paVoice, 'minimal');
    assert.ok(paSource.disconnected, 'switching to minimal stops a routine active clip');
    assert.equal(sound.playPA('Attention shoppers.', { important: false }), false);
    assert.equal(sound.playPA('Boss spawned.', { important: true }), true);
    await settle();
    assert.equal(fetched[1], 'mock://pa_boss.mp3');
    const bossSource = f.sources.at(-1)!;

    sound.setPaVoice('off');
    assert.equal(audio.paVoice, 'off');
    assert.ok(bossSource.disconnected, 'setting PA voice to off stops and disconnects the active clip');
    assert.equal(sound.playPA('Boss spawned.', { important: true }), false);
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
    audio.paVoice = prevPa;
  }
});

test('Pass C: Classic synth boss no-op leaves scorePlaying false; PA ducks boss scores; CC0 SFX bypass recipe.volume & drive', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext, prevFetch = globalThis.fetch, prevMode = audio.soundtrack, prevPa = audio.paVoice;
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    createWaveShaper() { return { curve: null, connect() {}, disconnect() {} }; }
    async decodeAudioData() {
      return { duration: 10, numberOfChannels: 2, getChannelData: () => new Float32Array(16) };
    }
  };
  (globalThis as unknown as FetchGlobal).fetch = async () => ({ ok: true, async arrayBuffer() { return new ArrayBuffer(8); } });
  const fakeTracks = { bossJanitor: 'mock://bossJanitor.mp3' };
  const fakePa = { 'Boss phase.': 'mock://pa_phase.mp3' };
  const fakeSfx = { bottleRocketBurst: { urls: ['mock://burst.mp3'], gain: 0.9 } };
  try {
    // 1. Classic synth no-op on mid-run boss never leaves score.wanted / scorePlaying true.
    audio.soundtrack = 'synth';
    const sound = createSound({ studioTracks: fakeTracks, paClips: fakePa, sfxClips: fakeSfx, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    sound.playScore('bossJanitor');
    assert.equal(sound.scorePlaying, false, 'Classic synth boss no-op does not set scorePlaying');

    // 2. Switching to Studio starts the boss score and PA ducks it.
    audio.paVoice = 'full';
    sound.setSoundtrack('studio');
    await settle();
    assert.equal(sound.scorePlaying, true);
    const bossSource = f.sources.at(-1)!;
    const bossGain = f.nodes[f.nodes.indexOf(bossSource) - 1];
    const unducked = bossGain.gain.value;
    sound.playPA('Boss phase.', { important: true });
    await settle();
    assert.ok(Math.abs(bossGain.gain.value - unducked * audio.pa.scoreDuck) < 1e-6, 'PA ducks boss score');
    sound.stopPA();
    assert.ok(Math.abs(bossGain.gain.value - unducked) < 1e-6, 'stopping PA restores boss score');

    // 3. CC0 Studio sample bypasses synth recipe.volume & driveMakeup (explicit gain only).
    const beforeNodes = f.nodes.length;
    sound.play('bottleRocketBurst');
    const newGains = f.nodes.slice(beforeNodes).filter((n) => n.kind === 'gain');
    assert.equal(newGains[0].gain.value, 1, 'voice output stays unity for sample-only play');
    assert.equal(newGains[1].gain.value, 0.9, 'sample plays at explicit sfxClips gain');
    assert.equal(f.nodes.slice(beforeNodes).filter((n) => n.kind === 'source').length, 1, 'no synth layers stacked');
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
    audio.soundtrack = prevMode;
    audio.paVoice = prevPa;
  }
});

test('decoded audio is cached least-recently-used: old PA clips and tracks are dropped, the pinned title theme and recent ones stay', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext, prevFetch = globalThis.fetch, prevPa = audio.paVoice, prevMode = audio.soundtrack;
  const prevCache = { ...audio.cache };
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    async decodeAudioData() {
      return { duration: 3, numberOfChannels: 2, getChannelData: () => new Float32Array(16) };
    }
  };
  const fetched: unknown[] = [];
  (globalThis as unknown as FetchGlobal).fetch = async (url: unknown) => { fetched.push(url); return { ok: true, async arrayBuffer() { return new ArrayBuffer(8); } }; };
  const fakePa = { A: 'mock://pa_a.mp3', B: 'mock://pa_b.mp3', C: 'mock://pa_c.mp3' };
  try {
    audio.paVoice = 'full';
    audio.cache.paBuffers = 2;
    const sound = createSound({ paClips: fakePa, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    for (const line of ['A', 'B', 'C']) { sound.playPA(line, { important: true }); await settle(); }
    assert.deepEqual(fetched, ['mock://pa_a.mp3', 'mock://pa_b.mp3', 'mock://pa_c.mp3']);
    sound.playPA('C', { important: true }); await settle();
    sound.playPA('B', { important: true }); await settle();
    assert.equal(fetched.length, 3, 'the two most recent clips are still decoded: no new fetch');
    sound.playPA('A', { important: true }); await settle();
    assert.equal(fetched.length, 4, 'the oldest clip was dropped, so it is fetched and decoded again');
    assert.equal(fetched.at(-1), 'mock://pa_a.mp3');

    // Studio tracks: only audio.cache.studioBuffers stay decoded; the pinned title theme never counts against the limit.
    audio.soundtrack = 'studio';
    audio.cache.studioBuffers = 2;
    fetched.length = 0;
    const tracks = { titleTheme: 'mock://title.mp3', t1: 'mock://t1.mp3', t2: 'mock://t2.mp3', t3: 'mock://t3.mp3' };
    const studio = createSound({ studioTracks: tracks, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    studio.unlock();
    for (const id of ['titleTheme', 't1', 't2', 't3']) { studio.playScore(id); await settle(); studio.stopScore(); await settle(); }
    fetched.length = 0;
    for (const id of ['titleTheme', 't3', 't2']) { studio.playScore(id); await settle(); studio.stopScore(); await settle(); }
    assert.deepEqual(fetched, [], 'the title theme (pinned) and the two newest tracks are still decoded');
    studio.playScore('t1'); await settle();
    assert.deepEqual(fetched, ['mock://t1.mp3'], 'the evicted track is fetched and decoded again');
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
    audio.paVoice = prevPa;
    audio.soundtrack = prevMode;
    Object.assign(audio.cache, prevCache);
  }
});

test('Bug #13: switching score tracks while a previous load is in flight plays the new track regardless of resolution order', async () => {
  const prevAC = window.AudioContext, prevFetch = globalThis.fetch, prevMode = audio.soundtrack;
  const fakeTracks = {
    bossJanitor: 'mock://bossJanitor.mp3',
    lastCall: 'mock://lastCall.mp3',
  };
  const makeDeferred = () => {
    let resolve!: (v: unknown) => void, reject!: (e?: unknown) => void;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
  const runScenario = async (resolveOrder: string[]) => {
    const f = fakeAudio();
    const pending = new Map<string, () => void>();
    const buffers: Record<string, unknown> = {
      bossJanitor: { tag: 'bossJanitor', duration: 60, numberOfChannels: 2, getChannelData: () => new Float32Array(16) },
      lastCall: { tag: 'lastCall', duration: 60, numberOfChannels: 2, getChannelData: () => new Float32Array(16) },
    };
    (window as AudioWin).AudioContext = class extends f.AudioContext {
      decodeAudioData = (ab: ArrayBuffer) => {
        const key = new TextDecoder().decode(ab);
        const d = makeDeferred();
        pending.set(key, () => d.resolve(buffers[key]));
        return d.promise;
      };
    };
    (globalThis as unknown as FetchGlobal).fetch = async (url: unknown) => ({
      ok: true,
      async arrayBuffer() {
        const key = url === fakeTracks.bossJanitor ? 'bossJanitor' : 'lastCall';
        return new TextEncoder().encode(key).buffer;
      },
    });
    audio.soundtrack = 'studio';
    const sound = createSound({ studioTracks: fakeTracks, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    sound.playScore('bossJanitor');
    await settle();
    assert.ok(pending.has('bossJanitor'), 'bossJanitor decode is in flight');
    sound.playScore('lastCall');
    await settle();
    assert.ok(pending.has('lastCall'), 'lastCall decode starts despite bossJanitor still loading');
    for (const key of resolveOrder) {
      pending.get(key)!();
      await settle();
    }
    const musicSources = f.sources.filter((s) => s.buffer?.tag);
    assert.equal(musicSources.length, 1, `only one score starts (${resolveOrder.join(' -> ')})`);
    assert.equal(musicSources[0].buffer!.tag, 'lastCall', `lastCall wins (${resolveOrder.join(' -> ')})`);
    assert.equal(sound.scorePlaying, true);

    // Switching to a cached track while another load is in flight also plays the cached track.
    sound.stopScore();
    const bossJanitorBuf = buffers.bossJanitor;
    sound.playScore('bossJanitor'); // now cached from the earlier resolved decode
    await settle();
    assert.equal(f.sources.filter((s) => s.buffer === bossJanitorBuf).length, 1);
  };
  try {
    await runScenario(['bossJanitor', 'lastCall']);
    await runScenario(['lastCall', 'bossJanitor']);

    // Also test switching from an uncached in-flight load to an already-cached track.
    const f = fakeAudio();
    const pending = new Map<string, () => void>();
    const buffers: Record<string, unknown> = {
      bossJanitor: { tag: 'bossJanitor', duration: 60, numberOfChannels: 2, getChannelData: () => new Float32Array(16) },
      lastCall: { tag: 'lastCall', duration: 60, numberOfChannels: 2, getChannelData: () => new Float32Array(16) },
    };
    (window as AudioWin).AudioContext = class extends f.AudioContext {
      decodeAudioData = (ab: ArrayBuffer) => {
        const key = new TextDecoder().decode(ab);
        if (key === 'lastCall') return Promise.resolve(buffers.lastCall);
        const d = makeDeferred();
        pending.set(key, () => d.resolve(buffers[key]));
        return d.promise;
      };
    };
    (globalThis as unknown as FetchGlobal).fetch = async (url: unknown) => ({
      ok: true,
      async arrayBuffer() {
        const key = url === fakeTracks.bossJanitor ? 'bossJanitor' : 'lastCall';
        return new TextEncoder().encode(key).buffer;
      },
    });
    audio.soundtrack = 'studio';
    const sound = createSound({ studioTracks: fakeTracks, renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    sound.playScore('lastCall');
    await settle();
    sound.stopScore();
    sound.playScore('bossJanitor');
    await settle();
    assert.ok(pending.has('bossJanitor'));
    sound.playScore('lastCall'); // cached hit while bossJanitor is still loading
    pending.get('bossJanitor')!();
    await settle();
    const played = f.sources.filter((s) => s.buffer?.tag);
    assert.equal(played.at(-1)!.buffer!.tag, 'lastCall', 'cached lastCall is not overridden by stale bossJanitor');
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
    audio.soundtrack = prevMode;
  }
});

test('Bug #14: stopping a score only chimes when radio music returns, never over silence or after resetMusic', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext, prevMode = audio.soundtrack, prevVol = audio.musicVolume;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  try {
    audio.soundtrack = 'synth';
    audio.musicVolume = 0.5;
    const sound = createSound({ renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    const radioMix = [{ id: 'hall', kind: 'music', gain: 1, pan: 0 }];

    // Case 1: stopScore followed by silence (pause/death/title) -> no station chime.
    sound.playScore(closingMusic.track.id);
    await settle();
    const oscBeforeSilence = f.sources.filter((s) => s.kind === 'oscillator').length;
    sound.stopScore();
    sound.setAmbience([]);
    f.context().currentTime += closingMusic.radioReturnDelaySeconds + 0.1;
    sound.setAmbience([]);
    assert.equal(f.sources.filter((s) => s.kind === 'oscillator').length, oscBeforeSilence, 'no chime over empty ambience');

    // Case 2: stopScore followed by active radio music -> chime fires after radioReturnDelaySeconds.
    sound.setAmbience(radioMix);
    await settle();
    sound.setAmbience(radioMix);
    const radioSource = f.sources.filter((s) => s.buffer?.numberOfChannels === 2).at(-1)!;
    const radioGain = f.nodes[f.nodes.indexOf(radioSource) + 2];
    sound.playScore(closingMusic.track.id);
    await settle();
    sound.stopScore();
    const oscBeforeReturn = f.sources.filter((s) => s.kind === 'oscillator').length;
    sound.setAmbience(radioMix);
    assert.equal(f.sources.filter((s) => s.kind === 'oscillator').length, oscBeforeReturn, 'no chime before delay');
    f.context().currentTime += closingMusic.radioReturnDelaySeconds + 0.1;
    sound.setAmbience(radioMix);
    const oscAfterReturn = f.sources.filter((s) => s.kind === 'oscillator').length;
    assert.equal(oscAfterReturn - oscBeforeReturn, radio.chime.notes.length, 'chime fires when music returns');

    // Case 3: resetMusic cancels pending chime and return timer (and restores duck).
    sound.playScore(closingMusic.track.id);
    await settle();
    sound.stopScore();
    sound.resetMusic();
    const oscBeforeReset = f.sources.filter((s) => s.kind === 'oscillator').length;
    f.context().currentTime += closingMusic.radioReturnDelaySeconds + 0.1;
    sound.setAmbience(radioMix);
    assert.equal(f.sources.filter((s) => s.kind === 'oscillator').length, oscBeforeReset, 'no chime after resetMusic');
    const afterResetGain = trackById(sound.nowPlaying!.id)!.gain * 0.5;
    assert.ok(Math.abs(radioGain.gain.value - afterResetGain) < 1e-9, 'radio is not left ducked after resetMusic');
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    audio.soundtrack = prevMode;
    audio.musicVolume = prevVol;
  }
});

test('Bug #33: setSleeping swallows rejected suspend and resume promises', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext;
  let suspendCalls = 0, resumeCalls = 0;
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    suspend = () => {
      suspendCalls++;
      this.state = 'suspended';
      return Promise.reject(new Error('suspend blocked'));
    };
    resume = () => {
      resumeCalls++;
      return Promise.reject(new Error('resume blocked'));
    };
  };
  const rejections: unknown[] = [];
  const onUnhandled = (err: unknown) => rejections.push(err);
  process.on('unhandledRejection', onUnhandled);
  try {
    const sound = createSound({ renderMusic: () => pcm(20) } as unknown as SoundOptions);
    sound.unlock();
    sound.setSleeping(true);
    sound.setSleeping(false);
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(suspendCalls, 1);
    assert.equal(resumeCalls, 1);
    assert.deepEqual(rejections, [], 'no unhandled promise rejections from suspend/resume');
  } finally {
    process.off('unhandledRejection', onUnhandled);
    (window as unknown as AudioWin).AudioContext = prevAC;
  }
});

test('setTapeWear updates wobble depth gain directly on the music voice', async () => {
  const f = fakeAudio(), previous = window.AudioContext;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  try {
    const sound = createSound({ renderMusic: () => pcm(60) } as unknown as SoundOptions);
    sound.unlock();
    const mix = [{ id: 'mall_music', kind: 'music', gain: 0.8, pan: 0 }];
    sound.setAmbience(mix); await settle(); sound.setAmbience(mix);
    // The wobble depth gain is the last gain node created for the mall_music voice.
    const wobbleDepth = f.nodes.filter((n) => n.kind === 'gain').at(-1)!;
    assert.equal(wobbleDepth.gain.value, 0);
    sound.setTapeWear(0.5);
    assert.equal(wobbleDepth.gain.value, 0.5 * radio.tapeWear.wobbleCents);
    sound.setTapeWear(1);
    assert.equal(wobbleDepth.gain.value, radio.tapeWear.wobbleCents);
    sound.setTapeWear(0);
    assert.equal(wobbleDepth.gain.value, 0);
    sound.dispose();
  } finally { (window as unknown as AudioWin).AudioContext = previous; }
});

test('setSleeping(true) prevents unlock() from resuming, and dispose() detaches window listeners cleanly and idempotently', async () => {
  const f = fakeAudio();
  const prevAC = window.AudioContext;
  const prevAdd = window.addEventListener;
  const prevRemove = window.removeEventListener;
  const listeners = new Map<string, Set<unknown>>();
  (window as AudioWin & { addEventListener: unknown }).addEventListener = (type: string, fn: unknown) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(fn);
  };
  (window as AudioWin & { removeEventListener: unknown }).removeEventListener = (type: string, fn: unknown) => {
    listeners.get(type)?.delete(fn);
  };
  let resumeCalls = 0;
  (window as AudioWin).AudioContext = class extends f.AudioContext {
    constructor() {
      super();
      this.state = 'suspended';
    }
    suspend = () => {
      this.state = 'suspended';
      return Promise.resolve();
    };
    resume = () => {
      resumeCalls++;
      this.state = 'running';
      return Promise.resolve();
    };
  };
  try {
    const sound = createSound({ renderMusic: () => pcm(20) } as unknown as SoundOptions);
    assert.equal(listeners.get('pointerdown')?.size, 1, 'pointerdown listener attached');
    assert.equal(listeners.get('keydown')?.size, 1, 'keydown listener attached');

    sound.setSleeping(true);
    sound.unlock();
    assert.equal(resumeCalls, 0, 'unlock() does not resume while sleeping');

    // Waking up resumes and detaches the unlock listeners once running.
    sound.setSleeping(false);
    await settle();
    assert.equal(resumeCalls, 1, 'setSleeping(false) resumes');
    assert.equal(listeners.get('pointerdown')?.size, 0, 'pointerdown listener detached when running');
    assert.equal(listeners.get('keydown')?.size, 0, 'keydown listener detached when running');

    // If a non-gesture wake fails to resume, unlock listeners are re-attached so the next user gesture recovers audio.
    sound.setSleeping(true);
    let rejectNext = true;
    const prevResume = (window.AudioContext.prototype as unknown as { resume: () => Promise<void> }).resume;
    (window.AudioContext.prototype as unknown as { resume: () => Promise<void> }).resume = function (this: unknown) {
      if (rejectNext) {
        rejectNext = false;
        return Promise.reject(new Error('not a user gesture'));
      }
      return prevResume.call(this);
    };
    sound.setSleeping(false);
    await settle();
    assert.equal(listeners.get('pointerdown')?.size, 1, 'pointerdown listener re-attached after failed wake resume');
    assert.equal(listeners.get('keydown')?.size, 1, 'keydown listener re-attached after failed wake resume');
    (window.AudioContext.prototype as unknown as { resume: () => Promise<void> }).resume = prevResume;

    // A second instance disposed before unlock also detaches cleanly and is idempotent.
    const sound2 = createSound({ renderMusic: () => pcm(20) } as unknown as SoundOptions);
    assert.equal(listeners.get('pointerdown')?.size, 2);
    assert.equal(listeners.get('keydown')?.size, 2);
    sound2.dispose();
    sound2.dispose();
    assert.equal(listeners.get('pointerdown')?.size, 1, 'dispose detaches pointerdown listener');
    assert.equal(listeners.get('keydown')?.size, 1, 'dispose detaches keydown listener');
    sound.dispose();
    assert.equal(listeners.get('pointerdown')?.size, 0, 'disposing first sound detaches re-attached pointerdown listener');
    assert.equal(listeners.get('keydown')?.size, 0, 'disposing first sound detaches re-attached keydown listener');

    // Disposed sound ignores subsequent playback calls.
    assert.equal(sound.play('staple'), null, 'play() is a no-op after dispose');
  } finally {
    (window as unknown as AudioWin).AudioContext = prevAC;
    window.addEventListener = prevAdd;
    window.removeEventListener = prevRemove;
  }
});

test('Galleria FM recovers from a single failed track load and backs off instead of spinning when all loads fail', async () => {
  const f = fakeAudio(), previous = window.AudioContext;
  (window as unknown as AudioWin).AudioContext = f.AudioContext;
  const origWarn = console.warn;
  console.warn = () => {};
  try {
    // 1. Single transient failure skips the bad track and still plays Galleria FM.
    let attempts = 0;
    const rendered: string[] = [];
    const sound = createSound({
      renderMusic: (id: string) => {
        attempts++;
        if (attempts === 1) throw new Error('transient decode failure');
        rendered.push(id);
        return pcm(20);
      },
    } as unknown as SoundOptions);
    sound.unlock();
    const mix = [{ id: 'hall', kind: 'music', gain: 0.8, pan: 0 }];
    sound.setAmbience(mix);
    await settle();
    await settle();
    assert.ok(attempts >= 3, 'skipped failed track and prepared current + next');
    sound.setAmbience(mix);
    assert.equal(sound.nowPlaying!.id, rendered[0], 'radio plays the next healthy track');
    sound.dispose();

    // 2. When every track fails, it stops after one cycle instead of spinning infinitely.
    let failCount = 0;
    const offline = createSound({
      renderMusic: () => {
        failCount++;
        throw new Error('offline');
      },
    } as unknown as SoundOptions);
    offline.unlock();
    offline.setAmbience(mix);
    for (let i = 0; i < 10; i++) await settle();
    assert.equal(failCount, radioTracks.length, 'tries each track once per cycle before backing off');
    offline.setAmbience(mix);
    await settle();
    assert.equal(failCount, radioTracks.length, 'does not retry immediately during backoff cooldown');
    offline.dispose();
  } finally {
    console.warn = origWarn;
    (window as unknown as AudioWin).AudioContext = previous;
  }
});

test('playTitleMusic retries unlock when suspended and starts title music when AudioContext statechange reaches running', async () => {
  const prevAudioCtx = window.AudioContext;
  const prevFetch = globalThis.fetch;
  let resumeCalls = 0;
  let stateChangeHandler: (() => void) | null = null;
  let removedHandler = false;
  const fake = fakeAudio();
  const ctx = new fake.AudioContext();
  ctx.state = 'suspended';
  ctx.resume = () => {
    resumeCalls++;
    return Promise.resolve();
  };
  ctx.addEventListener = (type: string, fn: () => void) => { if (type === 'statechange') stateChangeHandler = fn; };
  ctx.removeEventListener = (type: string, fn: () => void) => { if (type === 'statechange' && fn === stateChangeHandler) removedHandler = true; };
  ctx.decodeAudioData = () => Promise.resolve({ duration: 10 });
  (globalThis as unknown as FetchGlobal).fetch = () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
  (window as AudioWin).AudioContext = function AudioContext() { return ctx; };
  const prevSoundtrack = audio.soundtrack;
  audio.soundtrack = 'studio';
  try {
    const sound = createSound({ studioTracks: { titleTheme: 'title.mp3' } } as unknown as SoundOptions);
    sound.playTitleMusic();
    assert.equal(resumeCalls, 1, 'initial playTitleMusic attempts unlock');
    assert.equal(sound.ready, false);
    // Calling playTitleMusic again while still suspended retries resume.
    sound.playTitleMusic();
    assert.equal(resumeCalls, 2, 'retries unlock when context is still suspended');
    // Browser transitions context to running (e.g., autoplay allowed): statechange starts title music immediately.
    ctx.state = 'running';
    (stateChangeHandler as (() => void) | null)?.();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(sound.ready, true);
    assert.ok(fake.sources.length >= 1, 'title theme started after statechange -> running');
    sound.dispose();
    assert.equal(removedHandler, true, 'statechange listener cleaned up on dispose');
  } finally {
    audio.soundtrack = prevSoundtrack;
    (window as unknown as AudioWin).AudioContext = prevAudioCtx;
    (globalThis as unknown as FetchGlobal).fetch = prevFetch;
  }
});
