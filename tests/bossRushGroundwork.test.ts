// Boss Rush groundwork (game/runRules.ts, multi-boss game/bossDirector.ts, rounds backup overflow, boss spawn fallbacks,
// wallet/pricing hooks, Save & Quit persistence, and stacked HUD boss bars).
import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, snapshot } from './helpers/headlessGame.ts';
import type { HeadlessGameOptions } from './helpers/headlessGame.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import { menuDom } from './helpers/menuDom.ts';
import { DEFAULT_RUN_RULES, resolveRunRules, isDefaultRunRules, runRulesEqual } from '../src/game/runRules.ts';
import type { RunRules } from '../src/game/runRules.ts';
type RunRulesInput = Partial<RunRules>;
import { bossTypes } from '../src/config/bosses.ts';
import { economy, zombieHealthFor } from '../src/config/economy.ts';
import { save as saveConfig } from '../src/config/save.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => (items.has(key) ? items.get(key)! : null),
    setItem: (key: string, value: string) => { items.set(key, String(value)); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

function fixture(t: TestContext, options: HeadlessGameOptions = {}) {
  const run = headlessGame(options);
  t.after(() => { run.g.resetRun(); disposeMap(run.g.map); });
  return run;
}

const kill = (zombie: Zombie, source = 'hazard') => zombie.takeHit({ damage: zombie.health + 1000, part: 'body', source });

test('resolveRunRules validates keys, types, ranges and boss ids', () => {
  assert.equal(resolveRunRules(), DEFAULT_RUN_RULES);
  assert.equal(resolveRunRules(null), DEFAULT_RUN_RULES);
  assert.equal(isDefaultRunRules(resolveRunRules({})), true);
  assert.equal(runRulesEqual(resolveRunRules({ startingPoints: 2000 }), resolveRunRules({ startingPoints: 2000 })), true);
  assert.throws(() => resolveRunRules({ bogusKey: 1 } as unknown as RunRulesInput), /Unknown runRule/);
  assert.throws(() => resolveRunRules({ bossOrder: ['notABoss'] }), /unknown boss id/);
  assert.throws(() => resolveRunRules({ bossMaxConcurrent: 0 }), /bossMaxConcurrent/);
  assert.throws(() => resolveRunRules({ bossWaveFraction: 1.5 }), /bossWaveFraction/);
  assert.throws(() => resolveRunRules({ zombieHealthMultiplier: 0 }), /zombieHealthMultiplier/);
  const normalized = resolveRunRules({ bossOrder: [['janitor'], ['guard', 'manager']] });
  assert.deepEqual(normalized.bossOrder, ['janitor', ['guard', 'manager']]);
});

test('gauntlet schedule spawns every boss immediately with zero regular fodder and loops encores', (t) => {
  const { g, tick } = fixture(t);
  g.health.invulnerable = true;
  assert.equal(g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 0,
    bossSpawnFallback: true,
    allDoorsOpen: true,
  }), true);
  assert.equal(g.state.closingQuest, false);

  const expected = ['janitor', 'guard', 'manager', 'influencer', 'lastCustomer'];
  for (let i = 0; i < expected.length; i++) {
    tick(5);
    assert.equal(g.rounds.round, i + 1);
    assert.equal(g.rounds.remainingToSpawn, 0);
    assert.ok(g.bosses.active, `round ${i + 1} boss spawned`);
    assert.equal(g.bosses.active!.type!.id, expected[i]);
    if (expected[i] === 'lastCustomer') {
      // Lorraine stops at damageFloor=1 and finishes via returnToSender / handReturn.
      const boss = g.bosses.active!;
      boss.takeHit({ damage: boss.health, part: 'body', source: 'hazard' });
      tick(2);
      assert.equal(boss.state, 'speechless');
      boss.die();
      boss.removed = true;
      g.events.emit('kill', { zombie: boss, headshot: false, melee: false, source: 'return' });
    } else {
      kill(g.bosses.active!);
    }
    tick(2);
  }
  // Round 6: encore from the gauntlet roster.
  tick(5);
  assert.equal(g.rounds.round, 6);
  assert.ok(g.bosses.active);
  assert.ok(expected.includes(g.bosses.active!.type!.id));
});

test('multi-boss wave spawns concurrent bosses, tracks independent surface slows, and updates HUD cleanly', (t) => {
  const { g, hud, tick } = fixture(t);
  g.health.invulnerable = true;
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: [['janitor', 'guard']],
    bossWaveFraction: 0,
    bossMaxConcurrent: 2,
    bossSpawnStaggerSeconds: 0.2,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 5,
    allDoorsOpen: true,
  });

  tick(3);
  assert.equal(g.bosses.actives.length, 1);
  assert.equal(g.bosses.active!.type!.id, 'janitor');
  assert.equal(g.bosses.pending, true, 'second boss still waiting on stagger');

  tick(20);
  assert.equal(g.bosses.actives.length, 2);
  assert.deepEqual(g.bosses.actives.map((z) => z.type!.id), ['janitor', 'guard']);
  assert.equal(g.bosses.pending, false);

  const multiHudCall = hud.calls.findLast(([name]) => name === 'setBosses');
  assert.ok(multiHudCall, 'HUD received setBosses for concurrent bosses');
  assert.equal((multiHudCall[1] as unknown[]).length, 2);

  // Place Murray in open hallway at mid-range while Kettle is alive: Murray completes a deliberate bucket lob and Kettle doesn't overwrite Murray's slow with 1.
  const [murray, kettle] = g.bosses.actives;
  g.player.teleport({ position: new THREE.Vector3(-4, 0, 2), yaw: 0 });
  murray.position.set(2, 0, 2);
  murray.prevPosition.copy(murray.position);
  murray.setState('chasing');
  kettle.position.set(10, 0, 2);
  kettle.setState('chasing');
  kettle.speed = 0;
  kettle.chargeCooldown = Infinity;
  const bt = bossTypes.janitor.bucketToss;
  tick(Math.ceil((bt.initialCooldownSeconds + bt.firstWindupSeconds + bt.flightSeconds + 0.4) * 60));
  assert.ok(g.bosses.patches.length > 0, 'Murray lobbed a discrete wet slick');
  const patch = g.bosses.patches[0];
  g.player.teleport({ position: patch.position.clone(), yaw: 0 });
  tick(2);
  assert.equal(g.stats.surfaceSpeed, bossTypes.janitor.wetFloor.speedFraction);

  // Killing Murray clears Murray's slow and transitions HUD back to single-boss Kettle without ending the round.
  kill(murray);
  tick(2);
  assert.equal(g.bosses.actives.length, 1);
  assert.equal(g.bosses.active, kettle);
  assert.equal(g.stats.surfaceSpeed, 1);
  assert.equal(g.rounds.round, 1);
  assert.equal(hud.calls.findLast(([name]) => name === 'setBoss')![1], kettle);

  // Killing Kettle finishes the round and clears the HUD boss bar.
  kill(kettle);
  tick(2);
  assert.equal(g.bosses.actives.length, 0);
  assert.equal(g.bosses.active, null);
  assert.equal(hud.calls.findLast(([name]) => name === 'setBoss')![1], null);
  assert.equal(g.rounds.round, 2);
});

test('relay multi-boss wave with bossMaxConcurrent=1 spawns second boss after first dies in the same round', (t) => {
  const { g, tick } = fixture(t);
  g.health.invulnerable = true;
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: [['janitor', 'guard']],
    bossWaveFraction: 0,
    bossMaxConcurrent: 1,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 5,
    allDoorsOpen: true,
  });

  tick(5);
  assert.equal(g.bosses.actives.length, 1);
  assert.equal(g.bosses.active!.type!.id, 'janitor');
  assert.equal(g.bosses.pending, true);

  kill(g.bosses.active!);
  tick(5);
  assert.equal(g.rounds.round, 1, 'round stays open for the second scheduled boss');
  assert.equal(g.bosses.actives.length, 1);
  assert.equal(g.bosses.active!.type!.id, 'guard');
  assert.equal(g.bosses.pending, false);

  kill(g.bosses.active!);
  tick(2);
  assert.equal(g.rounds.round, 2);
});

test('backup overflow spawns Kettle and Lorraine reinforcements past zero quota with noRewards', (t) => {
  const { g, tick } = fixture(t);
  g.health.invulnerable = true;
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: ['guard', 'lastCustomer'],
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 0,
    allowBackupOverflow: true,
    bossSpawnFallback: true,
    allDoorsOpen: true,
  });

  tick(5);
  const kettle = g.bosses.active!;
  assert.equal(kettle.type!.id, 'guard');
  assert.equal(g.rounds.remainingToSpawn, 0);
  kettle.setState('chasing');
  // Drop Kettle below lockdown threshold (0.75) and tick through the 3s alarm.
  kettle.takeHit({ damage: kettle.maxHealth * 0.3, part: 'body', source: 'hazard' });
  tick(Math.ceil((bossTypes.guard.lockdown.alarmSeconds + 0.5) * 60));
  const backups = g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss);
  assert.equal(backups.length, bossTypes.guard.lockdown.backup, 'Kettle spawned overflow backups despite 0 wave quota');
  assert.ok(backups.every((z) => z.noRewards), 'overflow backups award no points');
  const beforePts = g.wallet.points;
  for (const b of backups) kill(b, 'gun');
  assert.equal(g.wallet.points, beforePts, 'killing overflow backups pays zero points');

  // When regular wave quota remains (> 0), Kettle spends quota normally and those backups DO pay rewards;
  // Dennis's noRewards fallback adds never steal from remaining wave quota.
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: ['guard'],
    bossWaveFraction: 0,
    roundCountFlat: 10,
    firstRoundDelay: 0,
    breakSeconds: 0,
    allowBackupOverflow: true,
    allDoorsOpen: true,
  });
  tick(5);
  const kettle2 = g.bosses.active!;
  assert.ok(g.rounds.remainingToSpawn > 0);
  kettle2.setState('chasing');
  kettle2.takeHit({ damage: kettle2.maxHealth * 0.3, part: 'body', source: 'hazard' });
  tick(Math.ceil((bossTypes.guard.lockdown.alarmSeconds + 0.5) * 60));
  const paidWalkers = g.zombies.zombies.filter((z) => z.isAlive && z.type!.id === 'mallWalker');
  assert.ok(paidWalkers.length > 0 && paidWalkers.every((z) => !z.noRewards), 'quota-spending Kettle backups pay normal rewards');
  for (const z of g.zombies.zombies) if (z.isAlive && !z.type!.boss) kill(z);
  const quotaBeforeNoRewards = g.rounds.remainingToSpawn;
  assert.ok(quotaBeforeNoRewards > 0);
  const freeAdd = g.rounds.spawnBackup('mallWalker', { ignoreQuota: true, noRewards: true });
  assert.ok(freeAdd && freeAdd.noRewards);
  assert.equal(g.rounds.remainingToSpawn, quotaBeforeNoRewards, 'noRewards fallback spawn does not steal regular wave quota');
});

test('Lorraine falls back to open spawns when parkingLot is closed, and uses deliveryGate when open', (t) => {
  const { g, tick } = fixture(t);
  g.health.invulnerable = true;
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: ['lastCustomer'],
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 0,
    allowBackupOverflow: true,
    bossSpawnFallback: true,
  });
  assert.equal(g.map.zones.parkingLot.open, false);

  tick(5);
  const boss = g.bosses.active!;
  assert.ok(boss && boss.type!.id === 'lastCustomer', 'Lorraine spawns even with parkingLot closed');
  const startPoints = g.map.spawnPoints.filter((p) => p.zone === 'startRoom');
  assert.ok(startPoints.some((p) => p.position.distanceTo(boss.position) < 0.5), 'spawned in open startRoom');

  // Drop Lorraine below backup threshold (0.66): Mall Walkers spawn in open zones too.
  boss.setState('chasing');
  boss.takeHit({ damage: boss.maxHealth * 0.4, part: 'body', source: 'hazard' });
  tick(5);
  const walkers = g.zombies.zombies.filter((z) => z.isAlive && !z.type!.boss);
  assert.ok(walkers.length > 0, 'Lorraine backup spawned via fallback in open zones');

  // When parkingLot IS open, Lorraine still prefers her authored deliveryGate marker.
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: ['lastCustomer'],
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 0,
    bossSpawnFallback: true,
    allDoorsOpen: true,
  });
  tick(5);
  const gate = g.map.spawnPoints.find(({ name }) => name === bossTypes.lastCustomer.spawnMarker)!;
  assert.ok(g.bosses.active && g.bosses.active.position.distanceTo(gate.position) < 0.5, 'uses deliveryGate when parkingLot is open');
});

test('Dennis summons fallback Mall Walkers during Staff Meeting when bossFallbackAdds is enabled', (t) => {
  const { g, tick } = fixture(t);
  g.health.invulnerable = true;
  g.setRunRules({
    closingQuest: false,
    bossSchedule: 'gauntlet',
    bossOrder: ['manager'],
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
    breakSeconds: 0,
    allowBackupOverflow: true,
    bossFallbackAdds: true,
    allDoorsOpen: true,
  });

  tick(5);
  const dennis = g.bosses.active!;
  assert.equal(dennis.type!.id, 'manager');
  dennis.setState('chasing');
  assert.equal(g.zombies.zombies.filter((z) => !z.type!.boss && z.isAlive).length, 0);
  // Trigger Staff Meeting (threshold 0.66).
  dennis.takeHit({ damage: dennis.maxHealth * 0.4, part: 'body', source: 'hazard' });
  tick(2);
  const summoned = g.zombies.zombies.filter((z) => !z.type!.boss && z.isAlive);
  assert.ok(summoned.length > 0, 'Dennis summoned fallback Mall Walkers');
  assert.ok(summoned.every((z) => z.noRewards && z.hold?.source === dennis), 'summoned attendees are held for the meeting and pay no rewards');
});

test('economy, pricing, health and allDoorsOpen hooks apply and revert cleanly on setRunRules(null)', (t) => {
  const { g, tick } = fixture(t);
  const fresh = snapshot(g);

  g.setRunRules({
    startingPoints: 4500,
    priceMultiplier: 0.5,
    zombieHealthMultiplier: 2,
    allDoorsOpen: true,
    bossSchedule: 'gauntlet',
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 0,
  });
  assert.equal(g.wallet.points, 4500);
  assert.equal(g.pricing.priceOf('door', 'hallway'), Math.round((economy.doors.hallway * 0.5) / economy.discountRoundTo) * economy.discountRoundTo);
  assert.ok(Object.values(g.map.zones).every((z) => z.open), 'all zones open immediately');
  tick(5);
  assert.equal(g.bosses.active!.maxHealth, Math.round(zombieHealthFor('janitor', 1) * 2));

  assert.equal(g.setRunRules(null), true);
  assert.equal(g.setRunRules(null), false, 'setting same rules again is a no-op');
  assert.deepEqual(snapshot(g), fresh, 'reverting to vanilla rules restores exact fresh state');
});

test('Save & Quit preserves runRules and multi-boss schedules, and loads legacy saves without runRules', (t) => {
  const storage = memoryStorage();
  const run = fixture(t, { saveStorage: storage });
  const { g } = run;
  const custom: RunRulesInput = {
    closingQuest: false,
    startingPoints: 3000,
    priceMultiplier: 0.5,
    bossSchedule: 'gauntlet',
    bossOrder: ['janitor', ['guard', 'manager']],
    bossMaxConcurrent: 2,
    bossWaveFraction: 0,
    roundCountFlat: 0,
    firstRoundDelay: 1,
    breakSeconds: 5,
    allowBackupOverflow: true,
    bossSpawnFallback: true,
    allDoorsOpen: true,
  };
  g.setRunRules(custom);
  run.tick(1);
  g.rounds.jumpTo(2);
  run.tick(1);
  const atStart = g.saveGame.serializeNow();
  assert.deepEqual((atStart.bosses as { schedule: unknown }).schedule, [[1, 'janitor'], [2, ['guard', 'manager']]]);
  assert.equal(g.saveGame.saveAndQuit(), true);

  const loaded = fixture(t, { saveStorage: storage });
  assert.equal(loaded.g.saveGame.load(), true);
  assert.deepEqual(loaded.g.rules, g.rules);
  assert.deepEqual(loaded.g.saveGame.serializeNow(), atStart);

  // Legacy save missing `runRules` loads cleanly with vanilla defaults.
  const legacyStorage = memoryStorage();
  const legacyData: Record<string, unknown> = structuredClone(atStart);
  delete legacyData.runRules;
  (legacyData.bosses as { schedule: unknown }).schedule = [[5, 'janitor']];
  legacyStorage.setItem(saveConfig.storageKey, JSON.stringify({
    version: saveConfig.version, round: 2, savedAt: new Date().toISOString(), data: legacyData,
  }));
  const legacyLoaded = fixture(t, { saveStorage: legacyStorage });
  assert.equal(legacyLoaded.g.saveGame.load(), true);
  assert.equal(isDefaultRunRules(legacyLoaded.g.rules), true);
});

test('HUD setBosses stacks multiple boss bars and collapses cleanly back through setBoss', async () => {
  menuDom();
  const { createHud } = await import('../src/ui/hud.ts');
  const hud = createHud();

  const murray = { type: bossTypes.janitor, health: 700, maxHealth: 1050, state: 'chasing' } as unknown as Zombie;
  const kettle = { type: bossTypes.guard, health: 1200, maxHealth: 1800, state: 'chasing' } as unknown as Zombie;

  hud.setBosses([murray, kettle]);
  const stack = hud.element.querySelector('.boss-bar-stack') as HTMLElement;
  assert.equal(stack.hidden, false);
  const visibleBars = () => [...stack.querySelectorAll('.boss-bar')].filter((n) => !(n as HTMLElement).hidden);
  assert.equal(visibleBars().length, 2);
  assert.deepEqual(visibleBars().map((n) => n.getAttribute('data-boss')), ['janitor', 'guard']);

  hud.setBoss(kettle);
  assert.equal(stack.hidden, false);
  assert.equal(visibleBars().length, 1);
  assert.equal(visibleBars()[0].getAttribute('data-boss'), 'guard');

  hud.setBoss(null);
  assert.equal(stack.hidden, true);
  assert.equal(visibleBars().length, 0);
});
