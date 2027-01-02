// BOSS RUSH MODE (config/bossRush.ts, g.setMode('bossRush'), Grand Atrium stage):
// Stage isolation & fixture geometry, 5-boss gauntlet + boss HP curve + supply drops,
// Victory screen + double-boss Overtime, Save & Quit round-trip, Career Stats isolation,
// and Run Mode chooser / Continue / Receipt UI wiring.
import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame } from './helpers/headlessGame.ts';
import type { HeadlessGameOptions, HeadlessGameRun } from './helpers/headlessGame.ts';
import type { GameInstance, GameMapArenaDef, GameMapFeature } from '../src/game/createGame.ts';
type MallArena = GameMapArenaDef & {
  colliders: THREE.Box3[];
  group: THREE.Object3D;
  features: GameMapFeature[];
};
import { menuDom } from './helpers/menuDom.ts';
import type { FakeElement } from './helpers/menuDom.ts';
import { bossRush } from '../src/config/bossRush.ts';
import { DEFAULT_RUN_RULES, resolveRunRules } from '../src/game/runRules.ts';
import { createSkinSave } from '../src/game/skinSave.ts';
import { closingRewards } from '../src/config/skins.ts';
import { bossTypes, bossVouchers } from '../src/config/bosses.ts';
import { economy, zombieHealthFor } from '../src/config/economy.ts';
import { weapons } from '../src/config/weapons.ts';
import { attachmentsOf } from '../src/weapons/upgrades.ts';
import { clawMachine as clawCfg } from '../src/config/clawMachine.ts';
import { overlapsSolid } from '../src/world/collision.ts';
import { createCareerStats } from '../src/game/careerStats.ts';

function disposeMap(map: object) {
  if ('dispose' in map && typeof map.dispose === 'function') map.dispose();
}

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => (items.has(key) ? items.get(key)! : null),
    setItem: (key: string, value: string) => { items.set(key, String(value)); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

function game(t: TestContext, options: HeadlessGameOptions = {}) {
  const run = headlessGame(options);
  t.after(() => disposeMap(run.g.map));
  return run;
}

const openZones = (g: GameInstance) => Object.keys(g.map.zones).filter((id) => g.map.zones[id].open).sort();
const mallShape = (g: GameInstance) => ({
  colliders: g.colliders.map((b) => [...b.min.toArray(), ...b.max.toArray()].map((n) => n.toFixed(3)).join(',')).join('|'),
  spawns: g.map.spawnPoints.map((s) => s.name),
  features: (g.map.features ?? []).map((f) => f.name),
  zones: openZones(g),
  doors: g.map.doors.map((d) => [d.id, d.isOpen]),
  sealed: g.map.areaUnlocks!.sealed,
});

function standBefore(run: HeadlessGameRun, feature: GameMapFeature, distance = 1.2) {
  const { position, normal } = feature as GameMapFeature & { position: THREE.Vector3; normal: THREE.Vector3 };
  const floorY = position.y > 4 ? 6.3 : 0;
  const x = position.x + normal.x * distance;
  const z = position.z + normal.z * distance;
  const yaw = Math.atan2(normal.x, normal.z);
  run.g.player.teleport({ position: new THREE.Vector3(x, floorY, z), yaw });
  run.g.player.pitch = 0;
  run.tick(2);
}

test('Boss Rush stage: Grand Atrium isolation, safe colliders, reachable spawns, and working fixtures', (t) => {
  const run = game(t);
  const { g } = run;
  const wholeMall = mallShape(g);
  const baseColliders = [...g.colliders];

  assert.equal(g.setMode('bossRush'), true);
  assert.equal(g.setMode('bossRush'), false, 'setting bossRush again is a no-op');
  assert.equal(g.state.mode, 'bossRush');
  assert.equal(g.state.arena, null, 'state.arena stays null outside Arena Survival');
  assert.equal(g.map.arena, bossRush.stage.id);
  assert.equal(g.stage, bossRush.stage.id);
  assert.deepEqual(openZones(g), ['atrium']);
  assert.equal(g.map.areaUnlocks!.sealed, true);
  assert.equal(g.state.closingQuest, false);
  assert.deepEqual(g.player.position.toArray(), bossRush.stage.playerSpawn.at);

  run.tick(2);
  const own = g.map.arenas![bossRush.stage.id] as MallArena;
  assert.ok(own, 'bossRushAtrium stage is built on the map');

  // Colliders: standable-safe (never a 1.1..2.1 m perch), no overlap with base map solids, clear of spawn markers.
  const usableSpawns = g.map.spawnPoints.filter((p) => p.zone === 'atrium');
  assert.ok(usableSpawns.length >= 6, `atrium has 6 spawn markers (${usableSpawns.length})`);
  for (const box of own.colliders) {
    const height = box.max.y - box.min.y;
    assert.ok(height >= 2.1 || height <= 1.1, `stage collider height ${height.toFixed(2)} m is safe`);
    for (const base of baseColliders) {
      const ix = Math.min(box.max.x, base.max.x) - Math.max(box.min.x, base.min.x);
      const iy = Math.min(box.max.y, base.max.y) - Math.max(box.min.y, base.min.y);
      const iz = Math.min(box.max.z, base.max.z) - Math.max(box.min.z, base.min.z);
      assert.ok(!(ix > 0.02 && iy > 0.02 && iz > 0.02), 'Boss Rush collider does not overlap a base map solid');
    }
    for (const sp of usableSpawns) {
      if (sp.position.y >= box.max.y || sp.position.y + 1.8 <= box.min.y) continue;
      const dx = Math.max(box.min.x - sp.position.x, 0, sp.position.x - box.max.x);
      const dz = Math.max(box.min.z - sp.position.z, 0, sp.position.z - box.max.z);
      assert.ok(Math.hypot(dx, dz) >= 0.7, `collider clears spawn ${sp.name}`);
    }
  }

  // No Boss Rush stage mesh may overlap a base mall solid/prop (directory case, neon signs, upper walls, etc.).
  const underArenas = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name === 'arenas') return true; return false; };
  const meshBoxes = (root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean) => {
    const out: Array<{ name: string; box: THREE.Box3 }> = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || skip(o)) return;
      if (o.name === 'mall_exterior_shell' || o.name.startsWith('light_pool')) return;
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      if (Math.max(size.x, size.y, size.z) > 35) return;
      if (size.y < 0.03 && [0, 6.3].some((y) => Math.abs(box.min.y - y) < 0.06)) return;
      out.push({ name: o.name || o.parent?.name || '?', box });
    });
    return out;
  };
  const stageMeshes = meshBoxes(own.group, () => false);
  const mallMeshes = meshBoxes(g.map.group!, underArenas);
  for (const m of stageMeshes) {
    const inner = m.box.clone().expandByScalar(-0.01);
    if (inner.isEmpty()) continue;
    const hit = mallMeshes.find((o) => inner.intersectsBox(o.box));
    assert.equal(hit?.name, undefined, `Boss Rush fixture ${m.name} overlaps ${hit?.name}`);
  }

  // Every spawn marker reaches the player.
  for (const sp of usableSpawns) {
    const cost = g.zombies.nav.distanceToTarget(sp.position.x, sp.position.z, sp.position.y);
    assert.ok(Number.isFinite(cost), `spawn ${sp.name} reaches player`);
  }

  // Existing Atrium machines (GRAB-A-GUN and Kiosk Kevin) auto-activate at their Atrium sites.
  const claw = g.features.instanceOf('clawMachine')!;
  assert.equal(claw.site.zone, 'atrium');
  assert.equal(claw.status.open, true);
  const kiosk = g.features.instanceOf('kiosk')!;
  assert.equal(kiosk.site.zone, 'atrium');

  // Added stage fixtures work: wall buys (both east-wall guns), Customer Service desk, WEAR-O-MATIC, and Upper Ring attachment counters.
  g.wallet.earn(50000);
  g.zombies.clear();
  for (const weaponId of ['foamDartBlaster', 'confettiCannon'] as const) {
    const wallBuyFeature = own.features.find((f) => f.kind === 'wallBuy' && f.weapon === weaponId)!;
    assert.ok(wallBuyFeature, `${weaponId} wall buy exists`);
    standBefore(run, wallBuyFeature);
    assert.equal(overlapsSolid(g.player.position, 0.35, 1.8, g.colliders, 0.3), false, `clear stand spot before ${weaponId}`);
    run.press('KeyF', 20);
    run.tick(60); // finish equip animation before the next station
    assert.ok(g.gun.owns(weaponId), `${weapons[weaponId].name} bought from east Atrium wall`);
  }

  const deskFeature = own.features.find((f) => f.kind === 'upgradeDesk')!;
  assert.ok(deskFeature);
  standBefore(run, deskFeature);
  const modsBefore = g.gun.modsFor(g.gun.def.id)!.length;
  run.press('KeyF', 20);
  assert.ok(g.gun.modsFor(g.gun.def.id)!.length > modsBefore, 'Extended Warranty bought at Atrium Customer Service');

  const attachmentFeature = own.features.find((f) => f.kind === 'attachmentCounter' && f.attachment === 'laserPointer')!;
  assert.ok(attachmentFeature);
  standBefore(run, attachmentFeature, 0.7);
  assert.equal(g.interactions.prompt?.kind, 'attachment', 'Upper Ring pegboard offers attachment prompt');
  run.press('KeyF', 20);
  assert.equal(attachmentsOf(g.gun.modsFor(g.gun.def.id) ?? undefined).sight, 'laserPointer', 'Upper Ring attachment fitted');

  const wardrobeFeature = own.features.find((f) => f.kind === 'wardrobeMachine')!;
  assert.ok(wardrobeFeature);
  standBefore(run, wardrobeFeature);
  assert.equal(g.interactions.prompt?.kind, 'wardrobeMachine', 'NW WEAR-O-MATIC offers prompt');

  // Mode/arena guards: Boss Rush stage cannot be passed to setArena, setMode('arena') requires an arena,
  // and leaving Boss Rush via setArena resets runRules back to vanilla instead of leaking Boss Rush rules.
  assert.throws(() => g.setArena(bossRush.stage.id), /Unknown arena/);
  assert.throws(() => g.setMode('arena'), /Unknown arena/);
  assert.throws(() => g.setMode('arena', { arena: bossRush.stage.id }), /Unknown arena/);
  assert.equal(g.setArena('cinema'), true);
  assert.equal(g.state.mode, 'arena');
  assert.equal(g.state.arena, 'cinema');
  assert.deepEqual(g.rules, DEFAULT_RUN_RULES, 'switching from Boss Rush to Arena Survival resets rules to vanilla');

  // Switching back to standard restores the exact whole mall and hides all Boss Rush fixtures.
  assert.equal(g.setMode('standard'), true);
  assert.deepEqual(mallShape(g), wholeMall);
  assert.equal(claw.site.id, clawCfg.sites[0].id);
});

test('Boss Rush gauntlet: HP curve, clear bonus, ammo drop, Round 5->6 ambush victory, and Round 7 double-boss Overtime', (t) => {
  const skinSave = createSkinSave({ storage: memoryStorage() });
  const run = game(t, { skinSave });
  const { g, hud, tick } = run;
  g.state.closingMode = 'classic'; // ensure even with Classic remembered, Boss Rush never unlocks Closing Time skins
  const wonEvents: Array<{ reason?: string; summary: { mode?: string; round?: number; assisted?: boolean } }> = [];
  g.events.on('runWon', (e) => wonEvents.push(e));

  g.setMode('bossRush');
  assert.equal(g.wallet.points, bossRush.rules.startingPoints);
  tick(2);
  assert.equal(g.rounds.round, 1);
  assert.equal(g.rounds.quota, bossRush.rules.roundCountFlat);
  assert.equal(g.rounds.inBreak, true);

  const leadTicks = Math.ceil((bossRush.rules.bossIntroLeadSeconds + 0.15) * 60);
  const ambushLeadTicks = Math.ceil((bossRush.rules.bossAmbushLeadSeconds + 0.15) * 60);
  const introTicks = Math.ceil((bossRush.rules.bossIntroSeconds + 0.15) * 60);
  const expectedBossHp = (id: keyof typeof bossTypes, roundIdx: number) => Math.round(
    zombieHealthFor(id, bossRush.rules.bossHealthRounds[roundIdx])
    * bossRush.rules.bossHealthMultiplier
    * (('bossRushHealthScale' in bossTypes[id] ? (bossTypes[id] as { bossRushHealthScale?: number }).bossRushHealthScale : undefined) ?? 1),
  );

  // End Round 1 prep break -> entrance blackout lead plays, then Mopwater Murray arrives with scaled Boss Rush HP while Shoppers keep Round 1 HP.
  g.rounds.endBreak(0);
  tick(leadTicks);
  assert.equal(g.bosses.active?.type!.id, 'janitor');
  assert.equal(g.bosses.active!.maxHealth, expectedBossHp('janitor', 0));
  assert.ok(g.bosses.active!.introTimer > 0, 'scheduled Boss Rush boss arrives in Grand Entrance pose');
  tick(introTicks);
  const shopper = g.zombies.spawn('shopper')!;
  assert.ok(shopper);
  assert.equal(shopper.maxHealth, zombieHealthFor('shopper', 1), 'fodder keeps actual round HP');
  shopper.takeHit({ damage: 99999, part: 'body', source: 'gun' });

  // Kill Murray -> receives normal kill value + bossClearBonus, drops Murray's voucher then queued stockroomDelivery, and advances directly to Round 2 break.
  const ptsBefore = g.wallet.points;
  const murray = g.bosses.active!;
  murray.takeHit({ damage: murray.maxHealth + 100, part: 'body', source: 'gun' });
  tick(2);
  assert.equal(g.rounds.round, 2, 'bossEndsWave advances straight to Round 2 when Murray falls');
  assert.equal(g.rounds.inBreak, true, 'Round 2 begins in its short shopping break');
  const expectedGain = economy.killValues.janitor + bossRush.rules.bossClearBonus;
  assert.equal(g.wallet.points - ptsBefore, expectedGain, 'Murray kill pays kill value + Boss Rush clear bonus');
  assert.equal(g.powerUps.pickup?.id, 'spillCleanup', 'Murray drops his own boss reward first');
  // Collect Murray's reward -> guaranteed stockroomDelivery drops next from the bossRewards queue and can be collected.
  const collected: string[] = [];
  g.events.on('powerUpCollect', ({ id }) => collected.push(id));
  g.player.teleport({ position: g.powerUps.pickup!.position.clone(), yaw: 0 });
  tick(4);
  assert.deepEqual(collected, ['spillCleanup', 'stockroomDelivery'], 'Murray voucher and guaranteed stockroomDelivery both drop and collect');

  // Advance through Rounds 2..5 and verify gauntlet order + Round 5 Lorraine triggers immediate Round 6 Ambush!
  const expectedOrder = ['guard', 'manager', 'influencer', 'lastCustomer'] as const;
  for (let idx = 0; idx < expectedOrder.length; idx++) {
    const targetRound = idx + 2;
    g.rounds.jumpTo(targetRound);
    tick(leadTicks);
    const boss: NonNullable<typeof g.bosses.active> = g.bosses.active!;
    assert.equal(boss?.type!.id, expectedOrder[idx], `Round ${targetRound} spawns ${expectedOrder[idx]}`);
    assert.equal(boss.maxHealth, expectedBossHp(expectedOrder[idx], targetRound - 1));
    tick(introTicks);

    // Defeat the boss (Lorraine drops to Speechless at 1 HP, then finishes via the handReturn hold interaction).
    if (boss.type!.id === 'lastCustomer') {
      // Move Lorraine to clear Atrium court floor so her Speechless handReturn prompt is never blocked by a wall vent.
      boss.position.set(20, 0, 12.2);
      boss.takeHit({ damage: boss.maxHealth, part: 'body', source: 'gun' });
      tick(2);
      assert.equal(boss.state, 'speechless', 'Lorraine enters Speechless at her damage floor');
      // Stand right in front of Lorraine on her floor facing her and hold Interact to hand-return her.
      g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: Math.PI });
      g.player.pitch = 0;
      tick(2);
      assert.equal(g.interactions.prompt?.id, 'handReturn', 'handReturn finisher prompt appears on Speechless Lorraine');
      run.press('KeyF', Math.ceil(((boss.type as unknown as { handReturn: { holdSeconds: number } }).handReturn.holdSeconds + 0.3) * 60));
    } else {
      boss.takeHit({ damage: boss.maxHealth + 100, part: 'body', source: 'gun' });
      tick(2);
    }
  }

  // Round 5 Lorraine does NOT win — it ambushes straight into Round 6 with zero shopping break!
  assert.equal(g.state.won, false, 'defeating Lorraine triggers the secret Round 6 ambush instead of ending the run');
  assert.equal(g.rounds.round, 6, 'advances directly into secret Round 6');
  assert.equal(g.rounds.inBreak, false, 'Round 6 ambush skips the shopping break');

  // Wait out the fakeout + hijack lead -> THE ANCHOR TENANT descends over the Fountain!
  tick(ambushLeadTicks);
  const eldritch = g.bosses.active!;
  assert.equal(eldritch?.type!.id, 'anchorTenant', 'Round 6 spawns THE ANCHOR TENANT');
  assert.equal(eldritch.maxHealth, expectedBossHp('anchorTenant', 5));
  tick(introTicks);
  eldritch.takeHit({ damage: eldritch.maxHealth + 100, part: 'head', source: 'gun' });
  tick(2);

  assert.equal(g.state.won, true, 'defeating Round 6 THE ANCHOR TENANT wins Boss Rush');
  assert.equal(g.state.winPending, true);
  assert.equal(g.state.winCelebrating, true, 'Boss Rush enters live winCelebrating finale so player stays free to move');
  assert.equal(g.state.running, true, 'player stays mobile during the Boss Rush victory finale');
  const posAtWin = g.player.position.clone();
  const timeAtWin = g.runStats.timeAlive;
  run.press('KeyW', 15);
  assert.ok(g.player.position.distanceTo(posAtWin) > 0.3, 'player can walk around freely while watching the finale');
  assert.equal(g.runStats.timeAlive, timeAtWin, 'fastest-clear clock stays frozen during victory celebration');
  assert.equal(g.rounds.round, 6, 'victory holds on Round 6 instead of jumping into Round 7');
  assert.equal(wonEvents.length, 1);
  assert.equal(wonEvents[0].reason, 'bossRush');
  assert.equal(wonEvents[0].summary.mode, 'bossRush');
  assert.equal(wonEvents[0].summary.round, 6);
  assert.equal(wonEvents[0].summary.assisted, false, 'unassisted Boss Rush win');
  for (const reward of closingRewards) {
    assert.equal(skinSave.unlocked('stapleGun', reward.id), false, `Boss Rush win does not unlock Closing Time reward ${reward.id}`);
  }
  const vanDefeatAnnounced = hud.calls.some(([m, a]) => m === 'showAnnouncement' && (a as { text?: string })?.text === bossTypes.lastCustomer.defeatBanner.text);
  assert.equal(vanDefeatAnnounced, false, 'Boss Rush never fires Lorraine\'s "start the van" defeat PA');

  // Stay for overtime -> Round 7 starts in break, then spawns 2 staggered bosses from bossOvertimeOrder[0] (janitor + guard).
  g.health.invulnerable = true; // standing idle through the 6 s stagger should not let Murray kill the test player
  assert.equal(g.stayForOvertime(), true);
  assert.equal(g.state.winPending, false);
  assert.equal(g.rounds.round, 7);
  assert.equal(g.rounds.inBreak, true);
  g.rounds.endBreak(0);
  tick(leadTicks);
  assert.deepEqual(g.bosses.actives.map((z) => z.type!.id), ['janitor']);
  tick(Math.ceil((bossRush.rules.bossSpawnStaggerSeconds + 0.5) * 60));
  assert.deepEqual(g.bosses.actives.map((z) => z.type!.id), ['janitor', 'guard']);
  const lastMulti = hud.calls.findLast(([m]) => m === 'setBosses');
  assert.ok(lastMulti && (lastMulti[1] as unknown[]).length === 2, 'HUD stacks both Overtime boss health bars');
});

test('Boss Rush Save & Quit: peek reports bossRush mode and load restores stage, rules, and idempotent snapshot', (t) => {
  const storage = memoryStorage();
  const { g, tick } = game(t, { saveStorage: storage });

  g.setMode('bossRush');
  tick(2);
  g.rounds.jumpTo(2);
  tick(2);
  assert.equal(g.saveGame.saveAndQuit(), true);
  const peeked = g.saveGame.peek()!;
  assert.equal(peeked.round, 2);
  assert.equal(peeked.mode, 'bossRush');
  assert.equal(peeked.arena, null);

  // Reset to standard whole mall, then load the Boss Rush save.
  g.setMode('standard');
  assert.equal(g.state.mode, 'standard');
  assert.equal(g.map.arena, null);
  assert.equal(g.saveGame.load(), true);
  assert.equal(g.state.mode, 'bossRush');
  assert.equal(g.map.arena, bossRush.stage.id);
  assert.equal(g.rounds.round, 2);
  assert.deepEqual(g.rules, resolveRunRules(bossRush.rules));
  assert.deepEqual(g.saveGame.serializeNow(), g.saveGame.snapshot!.data, 'snapshot is idempotent after load');
});

test('Boss Rush Career Stats: isolated from whole-mall bests and arenas, persists fastest clear and best round', () => {
  const storage = memoryStorage();
  const career = createCareerStats({ storage });

  // Failed Boss Rush attempt (Round 3).
  const loss = career.recordRun({
    mode: 'bossRush', arena: null, round: 3, timeAlive: 180, kills: 35, headshotKills: 10, meleeKills: 2,
    shotsFired: 100, shotsHit: 60, pointsEarned: 5000, pointsSpent: 4000, won: false, winTime: null,
  });
  assert.equal(loss.saved, true);
  assert.deepEqual(loss.newRecords, [bossRush.stats.newBestRound]);
  assert.equal(loss.snapshot.bests.round, 0, 'whole-mall best round untouched');
  assert.deepEqual(loss.snapshot.bossRush, { runs: 1, clears: 0, fastestClear: null, bestRound: 3 });

  // Cleared Boss Rush run (Round 5 clear + Overtime Round 7).
  const win = career.recordRun({
    mode: 'bossRush', arena: null, round: 7, timeAlive: 420, kills: 90, headshotKills: 30, meleeKills: 4,
    shotsFired: 200, shotsHit: 120, pointsEarned: 18000, pointsSpent: 14000, won: true, winTime: 310,
  });
  assert.deepEqual(win.newRecords, [bossRush.stats.newBestRound, bossRush.stats.newFastestClear]);
  assert.deepEqual(win.snapshot.bossRush, { runs: 2, clears: 1, fastestClear: 310, bestRound: 7 });
  assert.equal(win.snapshot.bests.round, 0);
  assert.equal(win.snapshot.bests.fastestWin, null);
  assert.equal(win.snapshot.recentRuns[0].mode, 'bossRush');

  // Survives reload in a fresh session.
  const reloaded = createCareerStats({ storage }).snapshot();
  assert.deepEqual(reloaded.bossRush, { runs: 2, clears: 1, fastestClear: 310, bestRound: 7 });

  // Immediate victory recording + Overtime delta update via previousSummary: updates bestRound & totals without double-counting runs/clears.
  const initialClear = {
    mode: 'bossRush', arena: null, round: 6, timeAlive: 260, kills: 70, headshotKills: 25, meleeKills: 2,
    shotsFired: 180, shotsHit: 120, pointsEarned: 15000, pointsSpent: 12000, won: true, winTime: 260,
  };
  const cleared = career.recordRun(initialClear);
  assert.deepEqual(cleared.newRecords, [bossRush.stats.newFastestClear]);
  assert.deepEqual(cleared.snapshot.bossRush, { runs: 3, clears: 2, fastestClear: 260, bestRound: 7 });
  const overtimeFinal = {
    ...initialClear, round: 9, timeAlive: 390, kills: 110, headshotKills: 40,
    shotsFired: 260, shotsHit: 180, pointsEarned: 24000, pointsSpent: 20000,
  };
  const updated = career.recordRun(overtimeFinal, { previousSummary: initialClear });
  assert.deepEqual(updated.newRecords, [bossRush.stats.newBestRound]);
  assert.deepEqual(updated.snapshot.bossRush, { runs: 3, clears: 2, fastestClear: 260, bestRound: 9 });
  assert.equal(updated.snapshot.totals.runs, 3, 'Overtime delta update does not double-count total runs');
  assert.equal(updated.snapshot.totals.kills, 35 + 90 + 110, 'Overtime delta update adds only the extra kills');
  assert.equal(updated.snapshot.recentRuns[0].round, 9, 'recent run row updates in place with final Overtime round');
});

test('Boss Rush gates out weapon skin challenges and guarantees Round 5->6 stockroomDelivery even behind a stale floor pickup', (t) => {
  const skinSave = createSkinSave({ storage: memoryStorage() });
  const run = game(t, { skinSave });
  const { g, tick } = run;
  g.health.invulnerable = true;
  g.setMode('bossRush');
  tick(2);

  // Killing a Shopper and a boss in Boss Rush must never advance any weapon skin challenge (mastery, bossKills, loyalty, etc.).
  g.rounds.endBreak(0);
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + bossRush.rules.bossIntroSeconds + 0.2) * 60));
  const murray = g.bosses.active!;
  assert.equal(murray?.type!.id, 'janitor');
  murray.takeHit({ damage: murray.maxHealth + 100, part: 'head', source: 'gun', weaponId: 'stapleGun' });
  tick(2);
  assert.equal(skinSave.progress('stapleGun', 'night-shift'), 0, 'mastery kills do not advance in Boss Rush');
  assert.equal(skinSave.progress('stapleGun', 'interoffice'), 0, 'headshot kills do not advance in Boss Rush');
  assert.equal(skinSave.progress('stapleGun', 'company-man'), 0, 'loyalty feat does not advance in Boss Rush');

  // Round 5 Lorraine with a stale uncollected floor pickup still drops stockroomDelivery immediately for Round 6 ambush!
  g.rounds.jumpTo(5);
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + bossRush.rules.bossIntroSeconds + 0.2) * 60));
  const lorraine = g.bosses.active!;
  assert.equal(lorraine?.type!.id, 'lastCustomer');
  g.powerUps.debugDrop('spillCleanup', new THREE.Vector3(24, 0, 24));
  assert.equal(g.powerUps.pickup?.id, 'spillCleanup');
  lorraine.position.set(20, 0, 12.2);
  lorraine.takeHit({ damage: lorraine.maxHealth, part: 'body', source: 'gun' });
  tick(2);
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: Math.PI });
  g.player.pitch = 0;
  tick(2);
  run.press('KeyF', Math.ceil(((lorraine.type as unknown as { handReturn: { holdSeconds: number } }).handReturn.holdSeconds + 0.3) * 60));
  tick(3);
  assert.equal(g.rounds.round, 6);
  assert.equal(g.powerUps.pickup?.id, 'stockroomDelivery', 'Round 5->6 ambush clears stale pickup so stockroomDelivery drops immediately');
});

test('Boss Rush UI: chooser button, preview, runStart persistence, Continue label, receipt, and stats card', async (t) => {
  const { g } = game(t);
  const { document } = menuDom();
  const { createScreens, receiptLinesFor } = await import('../src/ui/screens.ts');
  const { createRunStart } = await import('../src/ui/runStart.ts');
  const { createSettings } = await import('../src/game/settings.ts');

  const stored = new Map<string, string>();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, String(v)); } },
  });
  t.after(() => (before ? Object.defineProperty(globalThis, 'localStorage', before) : delete (globalThis as { localStorage?: unknown }).localStorage));
  const anything: unknown = new Proxy(function () {}, { get: () => anything, apply: () => anything, set: () => true });

  const settings = createSettings(anything as Parameters<typeof createSettings>[0]);
  const screens = createScreens();
  const play = () => screens.show(null);
  createRunStart({ game: g.state, screens, settings, play, setArena: g.setArena, setMode: g.setMode });

  screens.setBossRushBest({ runs: 1, clears: 1, fastestClear: 245, bestRound: 7 });
  const bestNode = document.querySelector('.boss-rush-best')!;
  assert.equal(bestNode.hidden, false);
  assert.match(bestNode.textContent, /Fastest clear 4:05/);
  assert.doesNotMatch(bestNode.textContent, /Best round/);
  screens.setBossRushBest({ bestRound: 4 });
  assert.equal(bestNode.hidden, true);
  assert.equal(bestNode.textContent, '');

  screens.setContinue({ round: 4, mode: 'bossRush', arena: null });
  assert.equal(document.querySelector('[data-action="continue"]')!.textContent, 'Continue · Round 4 · Boss Rush');
  screens.setContinue(null);

  screens.show('title');
  (document.querySelector('[data-action="play"]') as FakeElement).click();
  const brButton = document.querySelector('[data-action="bossRush"]') as FakeElement;
  brButton.focus();
  assert.equal(screens.arenaPreview, 'bossRush', 'focusing Boss Rush previews the Grand Atrium');
  brButton.click();
  assert.equal(g.state.mode, 'bossRush');
  assert.equal(g.map.arena, bossRush.stage.id);
  assert.equal(settings.get('bossRushChoice'), true);

  const lines = receiptLinesFor({
    mode: 'bossRush', arena: null, round: 5, timeAlive: 245, kills: 60, headshotKills: 20, meleeKills: 2,
    bossesDefeated: 5, accuracy: 0.55, pointsEarned: 12000, won: true, shiftComplete: true,
  });
  assert.deepEqual(lines[0], [bossRush.receipt.label, bossRush.receipt.value]);

  screens.show('results', {
    mode: 'bossRush', arena: null, round: 6, timeAlive: 245, kills: 60, headshotKills: 20, meleeKills: 2,
    bossesDefeated: 6, accuracy: 0.55, pointsEarned: 12000, won: true, shiftComplete: true,
  });
  assert.equal(document.querySelector('.receipt-shift-heading')!.textContent, bossRush.receipt.heading);
  assert.equal(document.querySelector('.receipt-art')!.hidden, false, 'Boss Rush receipt renders bespoke Channel 86 sunrise thermal art');
  assert.match(document.querySelector('.receipt-art')!.textContent, /SIGNAL TERMINATED/);
  assert.match(document.querySelector('.receipt-coupon')!.textContent, /Two bosses every round/);
  // Direct victory choices: Stay for overtime (full-width top row), Play again, Details, Quit to menu (Clock out hidden for Boss Rush).
  assert.equal(document.querySelector('.results-screen')!.classList.contains('boss-rush-win'), true);
  assert.equal(document.querySelector('[data-action="clockOut"]')!.hidden, true);
  assert.equal(document.querySelector('[data-action="overtime"]')!.hidden, false);
  assert.equal(document.querySelector('[data-action="playAgain"]')!.hidden, false);
  assert.equal(document.querySelector('[data-action="mainMenu"]')!.hidden, false);
  assert.equal(document.querySelector('[data-action="mainMenu"]')!.textContent, bossRush.receipt.quitLabel);
});

test('Boss Rush & sealed arenas: Kettle never drops masterKey on the floor or plays door-unlock PA', (t) => {
  const { g, hud, tick } = game(t);
  g.health.invulnerable = true;
  g.setMode('bossRush');
  tick(2);

  g.rounds.jumpTo(2);
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + bossRush.rules.bossIntroSeconds + 0.2) * 60));
  const kettle = g.bosses.active!;
  assert.equal(kettle?.type!.id, 'guard');

  const dropped: string[] = [];
  const collected: string[] = [];
  g.events.on('powerUpDrop', ({ id }) => dropped.push(id));
  g.events.on('powerUpCollect', ({ id }) => collected.push(id));
  hud.calls.length = 0;

  kettle.takeHit({ damage: kettle.maxHealth + 100, part: 'body', source: 'gun' });
  tick(4);

  assert.equal(dropped.includes('masterKey'), false, 'masterKey never drops on the floor in Boss Rush');
  assert.equal(g.powerUps.pickup?.id, 'stockroomDelivery', 'guaranteed stockroomDelivery drops directly with no masterKey ahead of it');
  assert.equal(
    hud.calls.some(([m, a]) => m === 'showAnnouncement' && (a as { text?: string })?.text === bossVouchers.masterKey.pa.text),
    false,
    'door-unlock PA line never plays in Boss Rush',
  );

  // Collect stockroomDelivery and verify no second masterKey pickup appears behind it.
  g.player.teleport({ position: g.powerUps.pickup!.position.clone(), yaw: 0 });
  tick(4);
  assert.deepEqual(collected, ['stockroomDelivery']);
  assert.equal(g.powerUps.pickup, null);

  // Sealed Arena Survival: Kettle also never drops a floor masterKey, and silently awards pointsInstead.
  g.setArena('cinema');
  tick(2);
  g.rounds.jumpTo(9);
  g.rounds.update = () => {};
  const arenaKettle = g.bosses.summon('guard', g.player.position.clone().add(new THREE.Vector3(2, 0, 0)))!;
  assert.ok(arenaKettle);
  const ptsBefore = g.wallet.points;
  const arenaDrops: string[] = [];
  g.events.on('powerUpDrop', ({ id }) => arenaDrops.push(id));
  arenaKettle.takeHit({ damage: arenaKettle.maxHealth + 100, part: 'body', source: 'gun' });
  tick(4);
  assert.equal(arenaDrops.includes('masterKey'), false, 'masterKey never drops on the floor in sealed Arena Survival');
  assert.equal(g.powerUps.pickup, null);
  assert.equal(
    g.wallet.points - ptsBefore,
    economy.killValues.guard + bossVouchers.masterKey.pointsInstead,
    'sealed Arena Survival silently awards masterKey pointsInstead',
  );
});

test('Boss Rush Round 1: generous 22 s prep window and Round 1 Clock-In after the ~3 s opener beat', (t) => {
  const run = game(t);
  const { g, tick } = run;
  assert.equal(bossRush.rules.firstRoundDelay, 22);

  g.setMode('bossRush');
  tick(2);
  assert.equal(g.rounds.round, 1);
  assert.equal(g.rounds.inBreak, true);
  assert.ok(g.rounds.breakRemaining > 20, 'Round 1 starts with a generous ~22 s prep window');
  assert.equal(g.clockIn.prompt, null, 'Clock-In is hidden during the ~3 s opener beat');

  // Advance 2.0 s (still inside the 3.0 s opener beat) -> still hidden.
  tick(120);
  assert.equal(g.clockIn.prompt, null, 'Clock-In stays hidden before 3.0 s');

  // Cross 3.0 s -> Round 1 Clock-In prompt activates.
  tick(70);
  const prompt = g.clockIn.prompt as { action?: string } | null;
  assert.ok(prompt, 'Clock-In is offered on Round 1 in Boss Rush after the opener beat');
  assert.equal(prompt.action, economy.rounds.clockIn.action);

  // Hold the Clock-In key (KeyI -> inspect) to jump straight into Bout 01's blackout lead.
  const clockIns: Array<{ round: number; skipped: number }> = [];
  g.events.on('clockIn', (e) => clockIns.push(e));
  run.press('KeyI', Math.ceil((economy.rounds.clockIn.holdSeconds + 0.15) * 60));
  assert.equal(clockIns.length, 1);
  assert.equal(clockIns[0].round, 1);
  assert.ok(clockIns[0].skipped > 10, 'Clock-In skips the remaining Round 1 prep window');

  // Wait out the short clock-in lead -> Bout 01 blackout lead begins immediately.
  tick(Math.ceil((economy.rounds.clockIn.leadSeconds + 0.25) * 60));
  assert.equal(g.rounds.inBreak, false);
  assert.equal(g.bosses.inEntranceLead, true, 'Round 1 Clock-In jumps straight into Bout 01 blackout lead');
});
