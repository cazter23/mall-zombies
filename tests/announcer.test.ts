// The mall PA as data (game/announcer.js), in the real game: each event shows its line with a chime, Directed-only
// lines stay silent in Classic, and the order the tables were registered in still holds where it matters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from './helpers/headlessGame.ts';
import type { HeadlessGameRun } from './helpers/headlessGame.ts';
import { createAnnouncer, pickPaLine } from '../src/game/announcer.ts';
import type { AnnouncerState, AnnouncerHud } from '../src/game/announcer.ts';
import { createEvents, EVENT_ORDER } from '../src/game/events.ts';
import type { KioskStockEvent, ClosingKeyEvent, ReturnLabelEvent, FlashSaleEndEvent, RitualStageEvent, PowerUpCollectEvent, ClosingKeyDropEvent, ClosingLineEvent, ZombieLike } from '../src/game/events.ts';
import { createWarranty } from '../src/game/warranty.ts';
type WarrantyGun = Parameters<typeof createWarranty>[0]['gun'];
type AnnouncerAnnouncement = Parameters<AnnouncerHud['showAnnouncement']>[0];
const emptyState: AnnouncerState = { over: false, winPending: false, showClosingGuidance: false };
import { economy } from '../src/config/economy.ts';
import { bossTiming, bossTypes } from '../src/config/bosses.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { weapons } from '../src/config/weapons.ts';
import { hasStatNumber } from '../src/config/effectWords.ts';
import { save as saveConfig } from '../src/config/save.ts';
import { withTier } from '../src/weapons/upgrades.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

const pa = (text: string) => ({ kicker: 'Attention shoppers', text });
const announcements = (t: HeadlessGameRun, from: number) => t.hud.calls.slice(from).filter(([name]) => name === 'showAnnouncement').map(([, a]) => a as AnnouncerAnnouncement);

test("a system's PA line is shown with a chime; an event without one stays silent", () => {
  const t = headlessGame();
  const h = t.hud.calls.length, s = t.sounds.length;
  t.g.events.emit('kioskStock', { pa: pa('New stock at the kiosk') } as KioskStockEvent);
  t.g.events.emit('kioskStock', {} as KioskStockEvent);
  assert.deepEqual(announcements(t, h), [{ ...pa('New stock at the kiosk'), priority: 1 }]);
  assert.deepEqual(t.sounds.slice(s), ['paChime']);
});

test('Closing Time lines and return labels are Directed only; the key sound plays in both modes, before the chime', () => {
  for (const mode of ['classic', 'directed'] as const) {
    const t = headlessGame();
    t.g.state.closingMode = mode;
    const h = t.hud.calls.length, s = t.sounds.length;
    t.g.events.emit('closingKey', { pa: pa('Key found') } as ClosingKeyEvent);
    t.g.events.emit('returnLabel', { pa: pa('Return label issued') } as ReturnLabelEvent);
    const shown = announcements(t, h).map((a) => a.text);
    if (mode === 'classic') {
      assert.deepEqual(shown, []);
      assert.deepEqual(t.sounds.slice(s), ['closingKey']);
    } else {
      assert.deepEqual(shown, ['Key found', 'Return label issued']);
      assert.deepEqual(t.sounds.slice(s), ['closingKey', 'paChime', 'paChime']);
    }
  }
});

test("Build-A-Blaster's collect line comes before its certificate; a Flash Sale ended by a new run is silent", () => {
  const t = headlessGame();
  const h = t.hud.calls.length;
  t.g.events.emit('ritualCollect', { pa: pa('Your order is ready'), certificate: { name: 'cert' }, gunId: 'stapleGun', build: {} } as unknown as Parameters<typeof t.g.events.emit<'ritualCollect'>>[1]);
  const names = t.hud.calls.slice(h).map(([name]) => name);
  assert.deepEqual(names.filter((n) => n === 'showAnnouncement' || n === 'showCertificate'), ['showAnnouncement', 'showCertificate']);

  const h2 = t.hud.calls.length;
  t.g.events.emit('flashSaleEnd', { reason: 'reset', pa: pa('Sale over') } as FlashSaleEndEvent);
  assert.deepEqual(announcements(t, h2), []);
  t.g.events.emit('flashSaleEnd', { reason: 'expired', pa: pa('Sale over') } as FlashSaleEndEvent);
  assert.deepEqual(announcements(t, h2).map((a) => a.text), ['Sale over']);
});

test('archiveOnly PA lines never call sound.playPA or chime', () => {
  const events = createEvents();
  const shown: AnnouncerAnnouncement[] = [], sounds: string[] = [], spoken: string[] = [];
  const announcer = createAnnouncer({
    events,
    hud: { showAnnouncement: (a) => { shown.push(a); return true; } },
    sound: { play: (s) => { sounds.push(s); }, playPA: (t) => { spoken.push(t); return false; } },
    state: emptyState,
  });
  announcer.runAndFeatures();
  events.emit('ritualStage', { pa: pa('Working on your order.') } as RitualStageEvent);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].archiveOnly, true);
  assert.deepEqual(sounds, []);
  assert.deepEqual(spoken, []);
});

test('features.instanceOf finds a built feature by kind; instancesOf lists them all', () => {
  const t = headlessGame();
  const { features } = t.g;
  assert.equal(features.instanceOf('kiosk'), features.list.find(({ feature }) => feature.kind === 'kiosk')!.instance);
  assert.equal(features.instanceOf('no such kind'), undefined);
  const racks = features.list.filter(({ feature }) => feature.kind === 'wardrobeRack');
  assert.ok(racks.length > 1);
  assert.deepEqual(features.instancesOf('wardrobeRack'), racks.map(({ instance }) => instance));
});

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => (items.has(key) ? items.get(key)! : null),
    setItem: (key: string, value: string) => { items.set(key, String(value)); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

test('PA line pools: counts, lengths, placeholders, and voice match config expectations', () => {
  const lastLines = economy.rounds.lastShoppers.pa.lines;
  assert.ok(lastLines.length >= 15);
  assert.equal(new Set(lastLines).size, lastLines.length);
  assert.equal(lastLines[0], 'Final clearance — registers closing shortly!');
  for (const line of lastLines) {
    assert.ok(line.length <= 'Final clearance — registers closing shortly!'.length, `too long: ${line}`);
  }
  for (const line of lastLines.slice(1)) {
    assert.ok(!line.includes('!'), `new PA line has exclamation mark: ${line}`);
  }

  const clockLines = economy.rounds.clockIn.pa.lines;
  assert.ok(clockLines.length >= 8);
  assert.equal(new Set(clockLines).size, clockLines.length);
  assert.equal(clockLines[0], 'An associate has clocked in early. Doors are opening now!');
  for (const line of clockLines.slice(1)) {
    assert.ok(!line.includes('!'), `new clock-in line has exclamation mark: ${line}`);
  }

  const teaserLines = economy.flashSales.teaser.lines;
  assert.ok(teaserLines.length >= 8);
  assert.equal(new Set(teaserLines).size, teaserLines.length);
  for (const line of teaserLines) {
    assert.ok(line.includes('{lead}') && line.includes('{label}'), `missing placeholder in: ${line}`);
    assert.ok(!line.includes('!'), `teaser line has exclamation mark: ${line}`);
  }
});

test('pickPaLine & createAnnouncer: uses injectable random for waveEnding and clockIn pools', () => {
  assert.equal(pickPaLine([], () => 0), '');
  assert.equal(pickPaLine(['only'], () => 0.7), 'only');
  assert.equal(pickPaLine(['a', 'b', 'c'], () => 0), 'a');
  assert.equal(pickPaLine(['a', 'b', 'c'], () => 0.99), 'c');
  assert.equal(pickPaLine(['a', 'b', 'c'], () => 1), 'a');

  const announceWith = (roll: number) => {
    const events = createEvents();
    const calls: AnnouncerAnnouncement[] = [];
    const sounds: string[] = [];
    const announcer = createAnnouncer({
      events,
      hud: { showAnnouncement: (a) => { calls.push(a); return true; } },
      sound: { play: (s) => { sounds.push(s); } },
      state: { over: false, winPending: false, showClosingGuidance: true },
      random: () => roll,
    });
    announcer.runAndFeatures();
    announcer.sales();
    events.emit('waveEnding', { round: 2, remaining: 1 });
    events.emit('clockIn', { round: 3, skipped: 15 });
    return { calls, sounds };
  };

  const lastLines = economy.rounds.lastShoppers.pa.lines;
  const clockLines = economy.rounds.clockIn.pa.lines;

  const first = announceWith(0);
  assert.deepEqual(first.sounds, ['paChime', 'paChime']);
  assert.equal(first.calls[0].kicker, economy.rounds.lastShoppers.pa.kicker);
  assert.equal(first.calls[0].priority, economy.rounds.lastShoppers.pa.priority);
  assert.equal(first.calls[0].text, lastLines[0]);
  assert.equal(first.calls[1].kicker, economy.rounds.clockIn.pa.kicker);
  assert.equal(first.calls[1].text, clockLines[0]);

  const last = announceWith(0.999);
  assert.equal(last.calls[0].text, lastLines[lastLines.length - 1]);
  assert.equal(last.calls[1].text, clockLines[clockLines.length - 1]);
  assert.notEqual(first.calls[0].text, last.calls[0].text);
  assert.notEqual(first.calls[1].text, last.calls[1].text);

  const seenLast = new Set(lastLines.map((_, i) => announceWith(i / lastLines.length + 1e-6).calls[0].text));
  assert.equal(seenLast.size, lastLines.length);
  const seenClock = new Set(clockLines.map((_, i) => announceWith(i / clockLines.length + 1e-6).calls[1].text));
  assert.equal(seenClock.size, clockLines.length);
});

test('real game & save load: pooled PA announcements always come from config pools and old saves still load', (t) => {
  const storage = memoryStorage();
  const savedRun = headlessGame({ saveStorage: storage });
  t.after(() => disposeMap(savedRun.g.map));
  savedRun.tick();
  savedRun.g.rounds.jumpTo(4);
  savedRun.tick();
  assert.equal(savedRun.g.saveGame.saveAndQuit(), true);

  const rawSave = JSON.parse(storage.getItem(saveConfig.storageKey)!);
  assert.equal(rawSave.version, saveConfig.version);
  assert.equal(rawSave.data.announcer, undefined);

  const loaded = headlessGame({ saveStorage: storage });
  t.after(() => disposeMap(loaded.g.map));
  assert.equal(loaded.g.saveGame.load(), true);
  loaded.tick();

  const h = loaded.hud.calls.length;
  const s = loaded.sounds.length;
  loaded.g.events.emit('waveEnding', { round: 4, remaining: 1 });
  loaded.g.events.emit('clockIn', { round: 5, skipped: 12 });
  assert.equal(loaded.g.flashSales.teaseNow('category'), true);

  const banners = announcements(loaded, h);
  assert.equal(banners.length, 3);
  assert.deepEqual(loaded.sounds.slice(s), ['paChime', 'paChime', 'paChime']);
  assert.ok((economy.rounds.lastShoppers.pa.lines as readonly string[]).includes(banners[0].text));
  assert.ok((economy.rounds.clockIn.pa.lines as readonly string[]).includes(banners[1].text));

  const teaserTemplates = economy.flashSales.teaser.lines.map((line) => line.replace('{lead}', 'ten seconds'));
  assert.ok(
    teaserTemplates.some((tpl) => {
      const prefix = tpl.split('{label}')[0];
      const suffix = tpl.split('{label}')[1];
      return banners[2].text.startsWith(prefix) && banners[2].text.endsWith(suffix);
    }),
    `flashSaleSoon text came from teaser pool: ${banners[2].text}`,
  );
});

test('encoreBanner & warranty claimPa pools: counts, voice, uniqueness, and injected random selection', () => {
  const encoreBossIds = (Object.keys(bossTypes) as Array<keyof typeof bossTypes>).filter((id) => !('encore' in bossTypes[id]) || (bossTypes[id] as { encore?: boolean }).encore !== false);
  assert.deepEqual(encoreBossIds, ['influencer', 'guard', 'manager', 'janitor']);
  for (const id of encoreBossIds) {
    const boss = bossTypes[id] as { introBanner: { text: string; kicker: string }; encoreBanner: { kicker: string; lines: readonly string[] }; introSound: string };
    assert.ok(boss.encoreBanner, `${id} has encoreBanner`);
    assert.ok(!boss.encoreBanner.kicker.includes('!'), `${id} encore kicker has no exclamation mark`);
    assert.ok(!hasStatNumber(boss.encoreBanner.kicker), `${id} encore kicker has no stat number`);
    assert.ok(boss.encoreBanner.lines.length >= 4, `${id} has at least 4 encore lines`);
    assert.equal(new Set(boss.encoreBanner.lines).size, boss.encoreBanner.lines.length, `${id} encore lines are unique`);
    for (const line of boss.encoreBanner.lines) {
      assert.ok(!line.includes('!'), `${id} encore line has exclamation mark: ${line}`);
      assert.ok(!hasStatNumber(line), `${id} encore line has stat number: ${line}`);
      assert.notEqual(line, boss.introBanner.text, `${id} encore line differs from introBanner`);
    }
  }
  assert.equal(bossTypes.lastCustomer.encore, false);
  assert.equal('encoreBanner' in bossTypes.lastCustomer, false);

  const claimLines = upgrades.claimPa.lines;
  assert.ok(claimLines.length >= 8);
  assert.equal(new Set(claimLines).size, claimLines.length);
  assert.equal(claimLines[0], 'Warranty claim approved for your {gun}. Ammunition has been replaced. Terms apply.');
  for (const line of claimLines) {
    assert.ok(line.includes('Warranty claim approved'), `claim line keeps approval phrase: ${line}`);
    assert.ok(line.includes('{gun}'), `claim line keeps {gun} placeholder: ${line}`);
    assert.ok(!line.includes('!'), `claim line has exclamation mark: ${line}`);
    assert.ok(!hasStatNumber(line), `claim line has stat number: ${line}`);
  }

  // Injected random selects encoreBanner on encores and never alters first-fight introBanner.
  for (const id of encoreBossIds) {
    const type = bossTypes[id] as { introBanner: { text: string; kicker: string }; encoreBanner: { kicker: string; lines: readonly string[] }; introSound: string };
    const spawnWith = (roll: number, encore: boolean | undefined) => {
      const events = createEvents();
      const calls: AnnouncerAnnouncement[] = [];
      const sounds: string[] = [];
      const announcer = createAnnouncer({
        events,
        hud: { showAnnouncement: (a) => { calls.push(a); return true; } },
        sound: { play: (s) => { sounds.push(s); } },
        state: emptyState,
        random: () => roll,
      });
      announcer.bossesAndIncentives();
      events.emit('bossSpawn', { zombie: { type } as unknown as ZombieLike, round: 20, encore: Boolean(encore) });
      return { banner: calls[0], sounds };
    };

    for (const roll of [0, 0.999]) {
      assert.deepEqual(spawnWith(roll, false), {
        banner: { ...type.introBanner, priority: bossTiming.introPriority },
        sounds: [type.introSound],
      });
      assert.deepEqual(spawnWith(roll, undefined), {
        banner: { ...type.introBanner, priority: bossTiming.introPriority },
        sounds: [type.introSound],
      });
    }

    const seen = new Set();
    for (let i = 0; i < type.encoreBanner.lines.length; i++) {
      const res = spawnWith(i / type.encoreBanner.lines.length + 1e-6, true);
      assert.equal(res.banner.kicker, type.encoreBanner.kicker);
      assert.equal(res.banner.priority, bossTiming.introPriority);
      assert.equal(res.banner.text, type.encoreBanner.lines[i]);
      assert.deepEqual(res.sounds, [type.introSound]);
      seen.add(res.banner.text);
    }
    assert.equal(seen.size, type.encoreBanner.lines.length);
  }

  // Non-encore boss without encoreBanner still falls back cleanly to introBanner.
  {
    const events = createEvents();
    const calls: AnnouncerAnnouncement[] = [];
    const announcer = createAnnouncer({
      events,
      hud: { showAnnouncement: (a) => { calls.push(a); return true; } },
      sound: { play: () => {} },
      state: emptyState,
      random: () => 0.999,
    });
    announcer.bossesAndIncentives();
    events.emit('bossSpawn', { zombie: { type: bossTypes.lastCustomer } as unknown as ZombieLike, round: 25, encore: true });
    assert.deepEqual(calls, [{ ...bossTypes.lastCustomer.introBanner, priority: bossTiming.introPriority }]);
  }

  // createWarranty picks from claimPa.lines with injected lineRandom and emits PA for announcer.
  const runClaim = (roll: number, useDefaultRandom = false) => {
    const events = createEvents();
    const calls: AnnouncerAnnouncement[] = [];
    const sounds: string[] = [];
    const announcer = createAnnouncer({
      events,
      hud: { showAnnouncement: (a) => { calls.push(a); return true; } },
      sound: { play: (s) => { sounds.push(s); } },
      state: emptyState,
    });
    announcer.runAndFeatures();
    const mods = withTier(weapons.stapleGun, [], 'platinum');
    const weapon = { magazine: 0, reserve: 0, refill() { this.magazine = 12; } };
    const gun = {
      slots: ['stapleGun'],
      modsFor: () => mods,
      weaponFor: () => weapon,
      defOf: () => weapons.stapleGun,
    } as unknown as WarrantyGun;
    const warranty = createWarranty({
      gun,
      events,
      rounds: { round: 4 },
      ...(useDefaultRandom ? {} : { lineRandom: () => roll }),
    });
    warranty.update();
    return { calls, sounds };
  };

  const seenClaims = new Set();
  for (let i = 0; i < claimLines.length; i++) {
    const { calls, sounds } = runClaim(i / claimLines.length + 1e-6);
    assert.deepEqual(sounds, ['paChime']);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].kicker, upgrades.claimPa.kicker);
    assert.equal(calls[0].priority, 1);
    assert.equal(calls[0].text, claimLines[i].replace('{gun}', weapons.stapleGun.name));
    seenClaims.add(calls[0].text);
  }
  assert.equal(seenClaims.size, claimLines.length);
  assert.equal(runClaim(0).calls[0].text, claimLines[0].replace('{gun}', weapons.stapleGun.name));
  assert.equal(runClaim(0.999).calls[0].text, claimLines.at(-1)!.replace('{gun}', weapons.stapleGun.name));

  // Default cosmetic random never invokes Math.random when crypto is present.
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const savedRandom = Math.random;
    Math.random = () => { throw new Error('Math.random should not be called by warranty/boss PA'); };
    try {
      const events = createEvents();
      const calls: AnnouncerAnnouncement[] = [];
      const announcer = createAnnouncer({
        events,
        hud: { showAnnouncement: (a) => { calls.push(a); return true; } },
        sound: { play: () => {} },
        state: emptyState,
      });
      announcer.bossesAndIncentives();
      events.emit('bossSpawn', { zombie: { type: bossTypes.janitor } as unknown as ZombieLike, round: 20, encore: true });
      assert.ok((bossTypes.janitor.encoreBanner.lines as readonly string[]).includes(calls[0].text));

      const claimRes = runClaim(0, true);
      assert.ok(claimRes.calls[0].text.includes('Warranty claim approved'));
    } finally {
      Math.random = savedRandom;
    }
  }
});

test('immediate gameplay SFX play right away behind queued PA, and preempting stops prior PA voice', () => {
  const events = createEvents();
  const played: string[] = [], spoken: Array<{ text: string; opts: unknown }> = [], stopped: string[] = [];
  const callbacks: Array<{ a: AnnouncerAnnouncement; hooks?: { onStart?: () => void } }> = [];
  const hud = {
    supportsAnnouncementHooks: true,
    showAnnouncement: (a: AnnouncerAnnouncement, hooks?: { onStart?: () => void }) => {
      if ((a.priority ?? 0) > 1 || callbacks.length === 0) hooks?.onStart?.();
      callbacks.push({ a, hooks });
      return true;
    },
  };
  const sound = {
    play: (id: string) => { played.push(id); },
    playPA: (text: string, opts?: unknown) => { spoken.push({ text, opts }); return false; },
    stopPA: () => { stopped.push('stop'); },
  };
  const announcer = createAnnouncer({ events, hud, sound, state: emptyState });
  announcer.runAndFeatures();
  announcer.bossesAndIncentives();
  // First banner is up and speaking.
  events.emit('kioskStock', { pa: pa('Kevin is open') } as KioskStockEvent);
  assert.deepEqual(played, ['paChime']);
  // Power-up collected while another banner is active: its SFX fires immediately instead of waiting in queue.
  events.emit('powerUpCollect', { pa: pa('Double points'), sound: 'incentiveRestock' } as PowerUpCollectEvent);
  assert.deepEqual(played, ['paChime', 'incentiveRestock']);
  // Higher-priority preemption calls stopPA even when the new banner has no voice clip.
  const stopsBefore = stopped.length;
  events.emit('bossSpawn', { zombie: { type: bossTypes.janitor } as unknown as ZombieLike, round: 5, encore: false });
  assert.ok(stopped.length > stopsBefore, 'preempting banner stops prior PA voice');
});

test('registerAll preserves ordering invariants regardless of listener registration order', () => {
  const events = createEvents();
  const timeline: Array<[string, string]> = [];
  const announcer = createAnnouncer({
    events,
    hud: {
      showAnnouncement: (a) => {
        timeline.push(['pa', a.text]);
        return true;
      },
    },
    sound: {
      play: (name) => { timeline.push(['sound', name]); },
    },
    state: { over: false, winPending: false, showClosingGuidance: true },
  });

  // Register closingTime's bossDefeated emitter BEFORE announcer.registerAll().
  events.on('bossDefeated', () => {
    timeline.push(['closingTime', 'emitKeyDrop']);
    events.emit('closingKeyDrop', { pa: pa('Key dropped') } as ClosingKeyDropEvent);
  });

  announcer.registerAll();

  // Register coupled listeners AFTER announcer.registerAll() using explicit EVENT_ORDER constants.
  events.on('closingKey', () => timeline.push(['sound', 'closingKey']), { order: EVENT_ORDER.PRE_PA });
  events.on('closingLine', () => timeline.push(['sound', 'closingDuty']), { order: EVENT_ORDER.PRE_PA });
  events.on('ritualCollect', () => timeline.push(['cert', 'shown']), { order: EVENT_ORDER.POST_PA });

  // closingKey sound plays before PA chime.
  timeline.length = 0;
  events.emit('closingKey', { pa: pa('Key found') } as ClosingKeyEvent);
  assert.deepEqual(timeline, [
    ['sound', 'closingKey'],
    ['pa', 'Key found'],
    ['sound', 'paChime'],
  ]);

  // closingLine sound plays before PA chime.
  timeline.length = 0;
  events.emit('closingLine', { pa: pa('Line done') } as ClosingLineEvent);
  assert.deepEqual(timeline, [
    ['sound', 'closingDuty'],
    ['pa', 'Line done'],
    ['sound', 'paChime'],
  ]);

  // bossDefeated defeat banner queues before closingTime emits closingKeyDrop.
  timeline.length = 0;
  events.emit('bossDefeated', { zombie: { type: bossTypes.janitor } as unknown as ZombieLike, round: 5 });
  assert.deepEqual(timeline, [
    ['pa', bossTypes.janitor.defeatBanner.text],
    ['closingTime', 'emitKeyDrop'],
    ['pa', 'Key dropped'],
    ['sound', 'paChime'],
  ]);

  // ritualCollect PA queues before certificate display.
  timeline.length = 0;
  events.emit('ritualCollect', { pa: pa('Your order is ready'), certificate: { name: 'cert' }, gunId: 'stapleGun', build: {} } as unknown as Parameters<typeof events.emit<'ritualCollect'>>[1]);
  assert.deepEqual(timeline, [
    ['pa', 'Your order is ready'],
    ['sound', 'paChime'],
    ['cert', 'shown'],
  ]);
});
