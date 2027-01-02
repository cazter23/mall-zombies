import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dt, headlessGame } from './helpers/headlessGame.ts';
import { bossRush } from '../src/config/bossRush.ts';
import { bossComfort, bossTypes } from '../src/config/bosses.ts';
import { bossTrackId, selectScoreTrack } from '../src/audio/scoreSelect.ts';
import { createAnnouncements } from '../src/ui/announcements.ts';
import { createBossRushShow } from '../src/fx/bossRushShow.ts';
import { wireRunIntro } from '../src/game/runIntro.ts';
import { createZoneGrading } from '../src/fx/zoneGrading.ts';
import { look } from '../src/config/look.ts';
import { rimShared, setRimBoost } from '../src/zombies/zombieRim.ts';
import type { Zombie } from '../src/zombies/zombie.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

function fixture(t: TestContext, { mode = 'standard' } = {}) {
  const scene = new THREE.Scene();
  const game = headlessGame({ scene });
  const { g } = game;
  if (mode === 'bossRush') g.setMode('bossRush');
  g.health.invulnerable = true;
  t.after(() => { g.resetRun(); disposeMap(g.map); });
  return { ...game, scene };
}

test('Boss Rush menu description is concise and matches the approved line', () => {
  assert.equal(bossRush.menu.description, 'Face all five bosses in one sealed Atrium.');
});

test('universal 50% HP enrage buffs non-Murray boss speed, tightens windup, and emits phase once', (t) => {
  const { g, tick } = fixture(t, { mode: 'bossRush' });
  g.rounds.jumpTo(2);
  g.rounds.update = () => {};
  tick();
  const boss = g.bosses.summon('guard', new THREE.Vector3(20, 0, 12))!;
  boss.setState('chasing');
  const phases: string[] = [];
  g.events.on('bossPhase', ({ phase }) => phases.push(phase));
  const initialWindup = boss.windupSeconds;
  assert.equal(boss.enraged, false);
  assert.equal(boss.speedMultiplier, 1);

  boss.health = boss.maxHealth * bossTypes.guard.enrage.threshold;
  tick(2);
  assert.equal(boss.enraged, true);
  assert.equal(boss.speedMultiplier, bossTypes.guard.enrage.speedMultiplier);
  assert.ok(boss.windupSeconds < initialWindup);
  assert.equal(phases.filter((p) => p === 'enrage').length, 1);

  // Re-ticking does not re-emit enrage.
  tick(10);
  assert.equal(phases.filter((p) => p === 'enrage').length, 1);
});

test('Murray Bucket Toss places a wet puddle into the player lane at mid-range', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks!.openAll();
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick(60);
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: 0 });
  const boss = g.bosses.summon('janitor', new THREE.Vector3(14, 0, 11.2))!;
  boss.setState('chasing');
  const bt = bossTypes.janitor.bucketToss;
  tick(Math.ceil((bt.initialCooldownSeconds + bt.firstWindupSeconds + bt.flightSeconds + 0.35) / dt));
  assert.ok(
    g.bosses.patches.some((p) => Math.hypot(p.position.x - 18.5, p.position.z - 11.2) < 4.0),
    'Bucket Toss lands a discrete slick between Murray and the player',
  );
});

test('Kettle fires a dodgeable Ranged Taser Shot that damages and slows on hit', (t) => {
  const { g, tick } = fixture(t);
  g.map.areaUnlocks!.openAll();
  g.rounds.jumpTo(9);
  g.rounds.update = () => {};
  tick(60);
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: 0 });
  const boss = g.bosses.summon('guard', new THREE.Vector3(10, 0, 11.2))!;
  boss.setState('chasing');
  boss.speed = 0.01; // keep Kettle at mid-range during initial cooldown so he fires instead of walking into melee
  boss.chargeCooldown = Infinity;
  g.health.invulnerable = false;
  const startHp = g.stats.health;
  const hits: unknown[] = [];
  g.events.on('playerHit', (e) => { if (e.source === 'taserShot') hits.push(e); });

  const totalTicks = Math.ceil((bossTypes.guard.taserShot.initialCooldownSeconds + bossTypes.guard.taserShot.windupSeconds + 1.0) / dt);
  for (let i = 0; i < totalTicks && hits.length === 0; i++) tick();
  assert.equal(hits.length, 1);
  assert.equal(g.stats.health, startHp - bossTypes.guard.taserShot.damage);
  assert.equal(g.stats.surfaceSpeed, bossTypes.guard.taserSlow.speed);
});

test('Kettle Emergency Lockdown in Boss Rush disables RESTOCK-O-MATIC and GRAB-A-GUN until 3 headshots break his radio', (t) => {
  const { g, tick } = fixture(t, { mode: 'bossRush' });
  g.rounds.jumpTo(2);
  g.rounds.update = () => {};
  tick();
  const boss = g.bosses.summon('guard', new THREE.Vector3(14, 0, 26))!;
  boss.setState('chasing');
  boss.speed = 0;
  boss.chargeCooldown = Infinity;
  const phases: string[] = [];
  g.events.on('bossPhase', ({ phase }) => phases.push(phase));

  boss.health = boss.maxHealth * bossTypes.guard.lockdown.thresholds[0];
  tick();
  tick(Math.ceil(bossTypes.guard.lockdown.alarmSeconds / dt) + 2);
  assert.equal(g.state.machineLockdown, true);
  assert.ok(phases.includes('emergencyLockdown'));

  // Three headshots break the radio and lift machineLockdown.
  for (let i = 0; i < 3; i++) {
    g.events.emit('hit', { target: boss, killed: false, headshot: true, melee: false });
  }
  assert.equal(g.state.machineLockdown, false);
  assert.ok(phases.includes('radioBroken'));
});

test('Fairweather Boss Rush Staff Meeting dispatches sprinting interns and Direct Report buffs partner bosses in Overtime', (t) => {
  const { g, tick } = fixture(t, { mode: 'bossRush' });
  g.rounds.jumpTo(7);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();
  g.zombies.clear();
  const manager = g.bosses.summon('manager', new THREE.Vector3(14, 0, 26))!;
  const partner = g.bosses.summon('janitor', new THREE.Vector3(16, 0, 26))!;
  manager.setState('chasing');
  partner.setState('chasing');
  manager.speed = 0;
  partner.speed = 0;

  // Trigger Direct Report: should buff partner boss in Boss Rush Overtime.
  tick(Math.ceil(bossTypes.manager.report.interval / dt) + 2);
  assert.equal(partner.speedMultiplier, bossTypes.manager.report.speed);

  // Trigger Staff Meeting: dispatches unheld sprinting interns.
  const beforeCount = g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss).length;
  manager.health = manager.maxHealth * bossTypes.manager.meeting.thresholds[0];
  tick(2);
  const sprintingInterns = g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss && !z.hold && z.speedMultiplier > 1);
  assert.ok(sprintingInterns.length >= 1 && g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss).length > beforeCount);
});

test('Lorraine queues a Price Check Purse Slam on threshold and buffs backup walkers during Speechless', (t) => {
  const { g, tick } = fixture(t, { mode: 'bossRush' });
  g.rounds.jumpTo(5);
  g.rounds.update = () => {};
  tick();
  g.player.teleport({ position: new THREE.Vector3(20, 0, 12), yaw: 0 });
  const boss = g.bosses.summon('lastCustomer', new THREE.Vector3(20, 0, 14.5))!;
  boss.setState('chasing');
  boss.speed = 0.01;
  boss.chargeCooldown = Infinity;
  const guard = g.zombies.spawn('mallWalker', new THREE.Vector3(18, 0, 14))!;
  guard.setState('chasing');
  guard.speed = 0;

  g.health.invulnerable = false;
  const hpBefore = g.stats.health;
  boss.health = boss.maxHealth * bossTypes.lastCustomer.backup.thresholds[0];
  tick(Math.ceil((bossTypes.lastCustomer.purseSlam.windupSeconds + 0.6) / dt));
  assert.equal(g.stats.health, hpBefore - bossTypes.lastCustomer.purseSlam.damage, 'Price Check Purse Slam ring hits grounded player');

  // Drop Lorraine to 1 HP -> Speechless rushes nearby walkers.
  g.health.invulnerable = true;
  boss.takeHit({ damage: boss.health, part: 'body', source: 'gun' });
  tick(2);
  assert.equal(boss.state, 'speechless');
  assert.equal(guard.speedMultiplier, bossTypes.lastCustomer.speechlessRush.speed);
});

test('Boss Rush spawns bosses at stage entrances (Skylar on Upper Ring balcony), triggers Bout Cards, and runs bossRushShow + 3D Atrium lighting cleanly', (t) => {
  const { g, tick, scene, hud } = fixture(t, { mode: 'bossRush' });
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, doc: null });
  t.after(() => show.dispose());

  g.rounds.jumpTo(4); // Round 4 = Skylar Sparkle
  g.rounds.update = () => {};
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + 0.15) / dt));
  const skylar = (g.bosses.active ?? g.bosses.summon('influencer'))!;
  assert.ok(skylar);
  assert.equal(skylar.type!.id, 'influencer');
  assert.ok(skylar.position.y >= 6.0, 'Skylar spawns on the Upper Ring balcony stage entrance');
  assert.ok(skylar.introTimer > 0, 'Skylar enters with an invulnerable Grand Entrance timer');
  const hpBefore = skylar.health;
  skylar.takeHit({ damage: 500, part: 'body', source: 'gun' });
  assert.equal(skylar.health, hpBefore, 'boss is invulnerable during Grand Entrance');
  const boutCards = hud.calls.filter(([name]) => name === 'showBoutCard').map(([, card]) => card as { title?: string; theme?: string; code?: string });
  assert.equal(boutCards.length, 1);
  assert.equal(boutCards[0].title, bossTypes.influencer.name);
  assert.equal(boutCards[0].theme, 'influencer');
  assert.equal(boutCards[0].code, '04');

  // Stage grading, 4 skylight corner searchlights, persistent boss tracking halo, and dark-stage rim boost all activate cleanly.
  show.update(0.5);
  assert.equal(show.searchlights.length, 4);
  assert.ok(show.searchlights.every((sl) => sl.pivot.visible), 'all 4 skylight searchlights illuminate during boss fight');
  assert.ok(show.trackers.some((tr) => tr.group.visible), 'persistent boss visibility tracking halo follows living boss');
  assert.equal(show.getRimBoost(), look.zombieRim.darkStageBoost, 'dark-stage rim boost activates during Boss Rush combat');
  setRimBoost(show.getRimBoost());
  assert.equal(rimShared.rimBoost.value, look.zombieRim.darkStageBoost);
  setRimBoost(1);
  const stageMood = show.getStageMood();
  assert.ok(stageMood && stageMood.level > 0);
  const grading = createZoneGrading({ zones: g.map.gradeZones, ...look.grading });
  const baseGrade = grading.update(5, g.player.position, true, null);
  const baseR = baseGrade.tint[0];
  const stagedGrade = grading.update(5, g.player.position, true, { stage: stageMood });
  assert.notEqual(stagedGrade.tint[0], baseR);

  // Dying mid-boss holds the active boss stage lighting & mood over the death camera instead of snapping back to bright intermission.
  g.events.emit('bossSpawn', { zombie: skylar, round: 4, overtime: false, encore: false } as unknown as Parameters<typeof g.events.emit<'bossSpawn'>>[1]);
  show.update(0.2);
  const moodBeforeDeath = show.getStageMood();
  assert.ok(moodBeforeDeath, 'stage mood is active during Skylar fight');
  g.state.over = true;
  g.events.emit('playerDeath');
  show.update(0.2);
  assert.deepEqual(show.getStageMood(), moodBeforeDeath, 'stage mood holds through player death instead of snapping to bright intermission');
  assert.equal(show.getRimBoost(), look.zombieRim.darkStageBoost, 'rim boost holds over death camera');
  show.reset();
  g.state.over = false;
  assert.deepEqual(show.getStageMood(), bossRush.show.stageGrades.intermission, 'reset clears death hold back to theatrical intermission lighting');
  assert.ok(bossRush.show.worldLights.intermission.dusk >= 0.6, 'intermission keeps dark theatrical Atrium dusk');
  assert.ok(bossRush.show.worldLights.intermission.beamOpacity > 0, 'intermission keeps gentle sweeping searchlights active');

  // Victory finale advances through collapse -> flash -> dawn and invokes receipt callback after receiptSeconds.
  let receiptShown = false;
  show.startVictory(() => { receiptShown = true; });
  assert.equal(show.celebrating, true);
  assert.equal(show.getRimBoost(), 1, 'rim boost resets to normal during victory finale');
  const steps = Math.ceil((bossRush.show.victoryShow.receiptSeconds + 0.3) / 0.05);
  for (let i = 0; i < steps; i++) show.update(0.05);
  assert.equal(receiptShown, true);
  assert.equal(show.celebrating, false);
});

test('Boss Rush pacing: ambient fodder trickles during boss fights, vanishes when the boss dies, and Phase 2 shift applies 80% armor', (t) => {
  const { g, tick } = fixture(t, { mode: 'bossRush' });
  const leadEvents: unknown[] = [];
  const doneEvents: unknown[] = [];
  g.events.on('bossEntranceLead', (e) => leadEvents.push(e));
  g.events.on('bossEntranceDone', (e) => doneEvents.push(e));

  tick(2);
  g.rounds.endBreak(0);
  tick(5);
  assert.equal(leadEvents.length, 1, 'blackout entrance lead fires before boss materializes');
  assert.equal(g.bosses.inEntranceLead, true);

  // Wait for lead + Grand Entrance + several seconds of active combat -> ambient fodder spawns alongside Murray.
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + bossRush.rules.bossIntroSeconds + 5.5) / dt));
  assert.equal(doneEvents.length, 1, 'bossEntranceDone emits once Grand Entrance finishes');
  const murray = g.bosses.active!;
  assert.ok(murray && murray.type!.id === 'janitor');
  assert.equal(murray.introTimer, 0);
  const fodderDuringFight = g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss).length;
  assert.ok(fodderDuringFight >= 2, `ambient fodder spawns during boss fight (got ${fodderDuringFight})`);

  // Drop Murray to 50% HP -> Murray opts out of 80% phase armor (normal incoming damage during local transition).
  murray.health = murray.maxHealth * 0.5;
  tick(2);
  assert.equal(murray.phaseShiftTimer, 0, 'Murray uses local phase shift without 80% armor');

  // Finish Murray -> remaining ambient fodder vanishes immediately and Round 2 break begins without mop-up!
  murray.takeHit({ damage: murray.health + 100, part: 'body', source: 'gun' });
  tick(2);
  assert.equal(g.rounds.round, 2, 'Round 2 starts immediately upon boss death');
  assert.equal(g.rounds.inBreak, true);
  assert.equal(g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss).length, 0, 'leftover fodder is dismissed with zero mop-up');

  // Other Boss Rush bosses (e.g. Kettle on Round 2) still retain 80% phaseShiftTimer armor.
  const kettle = g.bosses.summon('guard', new THREE.Vector3(20, 0, 24))!;
  kettle.setState('chasing');
  kettle.health = kettle.maxHealth * 0.5;
  tick(2);
  assert.ok(kettle.phaseShiftTimer > 0, 'other bosses retain dramatic Phase 2 shift timer');
  const hpAtShift = kettle.health;
  kettle.takeHit({ damage: 1000, part: 'body', source: 'gun' });
  assert.equal(hpAtShift - kettle.health, 200, 'Phase 2 shift reduces incoming damage by 80% on other bosses');
});

test('bossRushShow restores cleared marquee slots & Overtime on runLoaded and respects Comfort dimPhoneFlash', (t) => {
  const { g, scene } = fixture(t, { mode: 'bossRush' });
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, rounds: g.rounds, getRules: () => g.rules, doc: null });
  t.after(() => { bossComfort.dimPhoneFlash = false; show.dispose(); });

  // Continuing on Round 4 restores prior 3 gauntlet bosses as cleared, not Overtime.
  g.events.emit('runLoaded', { round: 4 });
  assert.deepEqual([...show.clearedIds], ['janitor', 'guard', 'manager']);
  assert.equal(show.overtime, false);

  // Continuing on Round 7 restores all gauntlet bosses + Overtime state.
  g.events.emit('runLoaded', { round: 7 });
  assert.equal(show.overtime, true);
  assert.equal(show.clearedIds.size, bossRush.rules.bossOrder.length);

  // Comfort dimPhoneFlash (Calm preset): Kettle lockdown stage mood holds steady instead of strobing.
  bossComfort.dimPhoneFlash = true;
  g.state.machineLockdown = true;
  show.update(0.1);
  const levelA = show.getStageMood()!.level;
  show.update(0.25);
  const levelB = show.getStageMood()!.level;
  assert.equal(levelA, levelB, 'lockdown stage mood holds steady when Comfort dimPhoneFlash is enabled');
  g.state.machineLockdown = false;
});

test('Boss Rush soundtrack arc: intermission, R1-R6 bosses (distinct Anchor Tenant), collapse/dawn Victory, and Overtime', () => {
  assert.equal(bossTrackId('lastCustomer'), 'lastCall');
  assert.equal(bossTrackId('anchorTenant'), 'bossAnchorTenant');

  // Round 1 calm arrival / marquee light-up -> silent (no instant intermission music).
  assert.equal(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, inBreak: true, inOpening: true }),
    null,
  );
  // Opening countdown / intermission break -> bossRushIntermission (Studio only, no synthFallback).
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, inBreak: true }),
    { trackId: 'bossRushIntermission', synthFallback: false },
  );
  // Entrance blackout lead -> silent tension (null).
  assert.equal(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, inBreak: false, inEntranceLead: true }),
    null,
  );
  // Round 1..5 bosses -> dedicated boss track with synthFallback.
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, activeBossId: 'janitor' }),
    { trackId: 'bossJanitor', synthFallback: true },
  );
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 5, activeBossId: 'lastCustomer' }),
    { trackId: 'lastCall', synthFallback: true },
  );
  // Round 6 fakeout/hijack ambush lead -> silent (no intermission).
  assert.equal(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 6, inBreak: false, inEntranceLead: true }),
    null,
  );
  // Round 6 Anchor Tenant -> dedicated bossAnchorTenant theme.
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 6, activeBossId: 'anchorTenant' }),
    { trackId: 'bossAnchorTenant', synthFallback: true },
  );
  // Round 6 collapse beat -> silent; breaking-dawn flash/dawn & Victory receipt -> bossRushVictory.
  assert.equal(
    selectScoreTrack({ mode: 'bossRush', running: true, winPending: true, finaleStage: 'collapse' }),
    null,
  );
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, winPending: true, finaleStage: 'flash' }),
    { trackId: 'bossRushVictory', synthFallback: false },
  );
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: false, won: true, victoryScreen: true }),
    { trackId: 'bossRushVictory', synthFallback: false },
  );
  // Round 7+ Double-Boss Overtime -> unified bossOvertime regardless of which boss is active.
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 7, victoryRound: 6, activeBossId: 'janitor' }),
    { trackId: 'bossOvertime', synthFallback: true },
  );
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 7, victoryRound: 6, activeBossId: 'guard' }),
    { trackId: 'bossOvertime', synthFallback: true },
  );
  // Paused or dead -> null.
  assert.equal(selectScoreTrack({ mode: 'bossRush', running: false, round: 3, activeBossId: 'manager' }), null);
  assert.equal(selectScoreTrack({ mode: 'bossRush', running: true, over: true, round: 6, activeBossId: 'anchorTenant' }), null);
});

test('Boss Rush PA discipline: silences mall chatter, replaces stale boss lines instead of stacking, and guards waveEnding/stragglers', (t) => {
  const { g, hud, tick } = fixture(t, { mode: 'bossRush' });
  hud.calls.length = 0;

  // Routine chatter is silenced in Boss Rush (never triggers or queues).
  g.events.emit('waveEnding', { round: 1, remaining: 1 });
  g.events.emit('kioskStock', { pa: { kicker: 'Kiosk', text: 'Kevin restocked' } } as unknown as Parameters<typeof g.events.emit<'kioskStock'>>[1]);
  g.events.emit('clockIn', { round: 1, skipped: 4 });
  g.events.emit('typeIntro', { typeId: 'walker', zombie: null } as unknown as Parameters<typeof g.events.emit<'typeIntro'>>[1]);
  assert.equal(hud.calls.filter(([m]) => m === 'showAnnouncement').length, 0, 'routine mall PA chatter is silenced in Boss Rush');

  // Boss beats get replace: true and secondary notices get ifQuiet: true -> live lines supersede stale ones with zero backlog.
  const murray = { type: bossTypes.janitor, position: new THREE.Vector3(20, 0, 18) } as unknown as Zombie;
  g.events.emit('bossSpawn', { zombie: murray, round: 1, encore: false });
  g.events.emit('powerUpCollect', { id: 'stockroomDelivery', name: 'Stockroom', pa: { kicker: 'Power', text: 'Stockroom Delivery' }, sound: 'paChime' });
  g.events.emit('bossPhase', { zombie: murray, phase: 'enrage', round: 1 });
  g.events.emit('bossDefeated', { zombie: murray, round: 1 });

  const emitted = hud.calls.filter(([m]) => m === 'showAnnouncement').map(([, msg]) => msg as { kicker?: string; text: string; replace?: boolean; ifQuiet?: boolean });
  assert.equal(emitted[0].replace, true, 'bossSpawn supersedes stale PA lines in Boss Rush');
  assert.equal(emitted[1].ifQuiet, true, 'powerUpCollect never queues behind active boss PA');
  assert.equal(emitted[2].replace, true, 'bossPhase supersedes stale PA lines in Boss Rush');
  assert.equal(emitted[3].replace, true, 'bossDefeated supersedes stale PA lines in Boss Rush');

  const shown: string[] = [];
  let timerCb: (() => void) | null = null;
  const board = createAnnouncements({
    show: (m) => { shown.push(m.text); },
    hide() {},
    schedule: (fn) => { timerCb = fn; return 1 as unknown as ReturnType<typeof setTimeout>; },
    cancel: () => { timerCb = null; },
  });
  for (const msg of emitted) board.push(msg);
  assert.deepEqual(shown, [
    bossTypes.janitor.introBanner.text,
    bossTypes.janitor.phases.enrage.text,
    bossTypes.janitor.defeatBanner.text,
  ]);
  const beforeEnd = shown.length;
  (timerCb as (() => void) | null)?.();
  assert.equal(shown.length, beforeEnd, 'no queued backlog plays after the live boss line finishes');

  // rounds.ts never emits waveEnding during a Boss Rush wave, and stragglers stays inactive.
  let waveEnded = 0;
  g.events.on('waveEnding', () => { waveEnded += 1; });
  g.rounds.endBreak(0);
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + 0.5) / dt));
  assert.equal(waveEnded, 0, 'Boss Rush never emits waveEnding on a 1-boss wave');
  assert.equal(g.stragglers.active, false, 'stragglers never activates in Boss Rush');
});

test('Boss Rush Round 1 introduction: calm arrival -> gameplay emits light-up, bulb-by-bulb marquee, Opening Title Card, and delayed intermission music', (t) => {
  const { g, hud, scene, tick } = fixture(t, { mode: 'bossRush' });
  const played: string[] = [];
  const sound = { play: (name: string) => { played.push(name); } };
  const lightUpEvents: unknown[] = [];
  const offLightUp = g.events.on('bossRushOpeningLightUp', (payload) => lightUpEvents.push(payload));
  const offIntro = wireRunIntro({ events: g.events, hud: hud as unknown as Parameters<typeof wireRunIntro>[0]['hud'], sound, modeLine: () => bossRush.pa.intro });
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, sound, hud, rounds: g.rounds, getRules: () => g.rules, doc: null });
  t.after(() => { offIntro(); offLightUp(); show.dispose(); });

  hud.calls.length = 0;
  // First game tick starts Round 1 and emits roundStart { round: 1 }.
  tick(1);
  show.update(0.1);

  // Phase 1 (0..1.8 s): Calm warm Atrium arrival — no instant intermission music, searchlights off, no title card or PA yet.
  assert.equal(show.openingPhase, 'arrival');
  assert.equal(show.inOpening, true);
  assert.equal(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, inBreak: true, inOpening: show.inOpening }),
    null,
    'bossRushIntermission does not play on frame 1',
  );
  assert.deepEqual(show.getStageMood(), bossRush.show.stageGrades.arrival, 'warm after-hours arrival lighting active');
  assert.ok(show.searchlights.every((sl) => !sl.pivot.visible), 'searchlights remain off during calm arrival');
  assert.equal(show.openingLitBulbs, 0, 'marquee bulbs stay dark during arrival');
  assert.equal(lightUpEvents.length, 0, 'bossRushOpeningLightUp waits for gameplay arrival countdown');
  assert.equal(hud.calls.filter(([m]) => m === 'showBoutCard').length, 0, 'Opening Title Card waits for light-up');
  assert.equal(hud.calls.filter(([m]) => m === 'showAnnouncement').length, 0, 'Management Review PA waits for light-up');

  // Advancing bossRushShow alone does NOT emit bossRushOpeningLightUp or drive gameplay state.
  show.update(2.0);
  assert.equal(show.openingPhase, 'arrival', 'presentation does not advance arrival into lightUp without gameplay event');
  assert.equal(show.openingLitBulbs, 0, 'marquee stays dark until gameplay emits bossRushOpeningLightUp');
  assert.equal(lightUpEvents.length, 0, 'bossRushShow never emits bossRushOpeningLightUp');
  assert.equal(hud.calls.filter(([m]) => m === 'showBoutCard').length, 0, 'bossRushShow never calls hud.showBoutCard');

  // Phase 2 (~1.8 s of gameplay ticks): gameplay emits bossRushOpeningLightUp -> lights dim, card slams in, bulbs light up.
  tick(Math.ceil((bossRush.show.openingShow.arrivalSeconds + 0.05) / dt));
  show.update(0.1);
  assert.equal(lightUpEvents.length, 1, 'gameplay emits bossRushOpeningLightUp once');
  assert.deepEqual(lightUpEvents[0], { card: bossRush.show.openingShow.card, cardShown: true });
  assert.equal(show.openingPhase, 'lightUp');
  assert.deepEqual(show.getStageMood(), bossRush.show.stageGrades.intermission, 'Atrium shifts to midnight velvet stage mood');
  assert.equal(show.openingLitBulbs, 1, 'first marquee bulb (MURRAY) lights up first');
  assert.ok(show.searchlights.every((sl) => sl.pivot.visible), 'searchlights sweep up during theatrical light-up');

  const openingCards = hud.calls.filter(([m]) => m === 'showBoutCard').map(([, card]) => card as { kicker?: string; title?: string; subtitle?: string });
  assert.equal(openingCards.length, 1, 'Opening Title Card slams in via hud.showBoutCard exactly once');
  assert.equal(openingCards[0].kicker, 'SUNSET GALLERIA · AFTER HOURS');
  assert.equal(openingCards[0].title, 'MANAGEMENT REVIEW');
  assert.equal(openingCards[0].subtitle, '5 SENIOR STAFF · 1 SEALED ATRIUM · GEAR UP FOR BOUT 01');

  const introAnnouncements = hud.calls.filter(([m]) => m === 'showAnnouncement').map(([, msg]) => msg as { kicker?: string });
  assert.equal(introAnnouncements.length, 1);
  assert.equal(introAnnouncements[0].kicker, bossRush.pa.intro.kicker);

  // Bulb-by-bulb progression across the marquee (MURRAY -> KETTLE -> DENNIS -> SKYLAR -> LORRAINE).
  show.update(0.41); // ~2.31 s -> 3 bulbs lit
  assert.equal(show.openingLitBulbs, 3, 'marquee lights up bulb-by-bulb');
  assert.equal(show.inOpening, true, 'music stays held until after marquee light-up beat');

  // Phase 3 (>= 3.0 s): Intermission music fades/starts in and light-up completes.
  show.update(0.8); // ~3.11 s -> >= musicAt (3.0 s)
  assert.equal(show.inOpening, false, 'opening hold releases after ~3.0 s');
  assert.deepEqual(
    selectScoreTrack({ mode: 'bossRush', running: true, round: 1, inBreak: true, inOpening: show.inOpening }),
    { trackId: 'bossRushIntermission', synthFallback: false },
    'bossRushIntermission starts after the arrival & light-up beat',
  );
  show.update(0.3); // ~3.41 s -> opening sequence finished
  assert.equal(show.openingPhase, 'none');
  assert.equal(show.openingLitBulbs, bossRush.show.marquee.slots.length);
});

test('Boss Rush Round 1 early bossEntranceLead cancels pending opening countdown and prevents late title card hijack', (t) => {
  const { g, hud, scene, tick } = fixture(t, { mode: 'bossRush' });
  const played: string[] = [];
  const sound = { play: (name: string) => { played.push(name); } };
  const lightUpEvents: unknown[] = [];
  const offLightUp = g.events.on('bossRushOpeningLightUp', (payload) => lightUpEvents.push(payload));
  const offIntro = wireRunIntro({ events: g.events, hud: hud as unknown as Parameters<typeof wireRunIntro>[0]['hud'], sound, modeLine: () => bossRush.pa.intro });
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, sound, hud, rounds: g.rounds, getRules: () => g.rules, doc: null });
  t.after(() => { offIntro(); offLightUp(); show.dispose(); });

  hud.calls.length = 0;
  // Round 1 starts and enters the 1.8 s calm arrival window.
  tick(1);
  show.update(0.1);
  assert.equal(show.openingPhase, 'arrival');

  // Skip the break early (triggers bossEntranceLead before arrivalSeconds elapses).
  g.rounds.endBreak(0);
  tick(2);
  show.update(0.1);
  assert.equal(show.openingPhase, 'none', 'bossEntranceLead clears the Round 1 opening phase');

  // Advance well past arrivalSeconds: no late bossRushOpeningLightUp or Opening Title Card may fire.
  tick(Math.ceil((bossRush.show.openingShow.arrivalSeconds + 1.0) / dt));
  show.update(0.2);
  assert.equal(lightUpEvents.length, 0, 'cancelled arrival never emits a late bossRushOpeningLightUp');
  const openingCards = hud.calls.filter(([m, card]) => m === 'showBoutCard' && (card as { title?: string })?.title === 'MANAGEMENT REVIEW');
  assert.equal(openingCards.length, 0, 'Opening Title Card never overwrites an active boss entrance');
  assert.equal(show.openingPhase, 'none', 'bossRushShow stays out of opening mode');
});
