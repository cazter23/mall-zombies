// THE ANCHOR TENANT (secret Boss Rush Round 6 eldritch final boss, Channel 86):
// Custom non-zombie 3D model & floating hitboxes, Round 5 -> 6 zero-break fakeout
// victory -> broadcast hijack ambush, corrupted Bout Card & bossRushShow marquee/lighting,
// Clearance Rifts, Dead-Channel Bolts, Phase 2/3 Mannequins + Spatial Blink + Broadcast Beam,
// and Save & Quit round-trip on Round 6.
import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dt, headlessGame } from './helpers/headlessGame.ts';
import type { HeadlessGameOptions } from './helpers/headlessGame.ts';
import { bossRush } from '../src/config/bossRush.ts';
import { bossTypes } from '../src/config/bosses.ts';
import { createBossRushShow } from '../src/fx/bossRushShow.ts';
import { getDeathReport } from '../src/config/deathReports.ts';
import { boutCardEmblemSvg } from '../src/ui/boutCardArt.ts';
import {
  createSmpteBarsTexture,
  createCrtStaticTexture,
  createRelayOverloadTexture,
  createRiftSigilTexture,
  createBeamHaloTexture,
  createNovaRingTexture,
} from '../src/zombies/bosses/anchorTenantArt.ts';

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

function fixture(t: TestContext, { mode = 'bossRush', saveStorage = null }: { mode?: string; saveStorage?: HeadlessGameOptions['saveStorage'] | null } = {}) {
  const scene = new THREE.Scene();
  const game = headlessGame({ scene, ...(saveStorage ? { saveStorage } : {}) });
  const { g } = game;
  if (mode === 'bossRush') g.setMode('bossRush');
  g.health.invulnerable = true;
  t.after(() => { g.resetRun(); disposeMap(g.map); });
  return { ...game, scene };
}

test('Anchor Tenant non-zombie model, elevated CRT-eye hitboxes, and death report work cleanly', (t) => {
  const { g, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();

  const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
  assert.ok(boss);
  assert.equal(boss.model.root.name, 'anchorTenant');
  assert.equal(boss.type!.eldritch, true);
  assert.equal(boss.eldritchPhase, 1);

  // Elevated hitboxes: body clears the ground/fountain coping, head covers the central CRT eye.
  const headBox = boss.hitboxes.find((h) => h.part === 'head')!.box;
  const bodyBox = boss.hitboxes.find((h) => h.part === 'body')!.box;
  assert.ok(bodyBox.min.y > boss.position.y + 0.5, 'floating body hitbox sits above floor level');
  assert.ok(headBox.min.y >= boss.position.y + 1.5 && headBox.max.y <= boss.position.y + 2.7, 'head hitbox aligns with CRT eye');

  // Model updates through intro descent, Phase 2/3 ring ignition, and death implosion cleanly.
  boss.introDuration = 2.8;
  boss.introTimer = 2.0;
  boss.model.update(0.1, boss, 1);
  boss.introTimer = 0;
  boss.eldritchPhase = 2;
  boss.model.update(0.1, boss, 1);
  boss.eldritchPhase = 3;
  boss.model.update(0.1, boss, 1);
  boss.takeHit({ damage: boss.health + 100, part: 'head', source: 'gun' });
  boss.model.update(0.2, boss, 1);

  const report = getDeathReport({ type: 'zombie', id: 'anchorTenant', boss: 'anchorTenant' });
  assert.match(report.cause, /Channel 86/);
});

test('Round 5 Lorraine triggers fakeout victory -> broadcast hijack -> Fountain descent & corrupted Bout Card / Marquee', (t) => {
  const run = fixture(t);
  const { g, hud, scene, tick } = run;
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, doc: null });
  t.after(() => show.dispose());

  const leads: Array<{ round?: number; ambush?: boolean }> = [];
  const hijacks: unknown[] = [];
  g.events.on('bossEntranceLead', (e) => leads.push(e));
  g.events.on('bossAmbushHijack', (e) => hijacks.push(e));

  // Jump to Round 5, finish Lorraine via handReturn.
  g.rounds.jumpTo(5);
  tick(Math.ceil((bossRush.rules.bossIntroLeadSeconds + bossRush.rules.bossIntroSeconds + 0.2) / dt));
  const lorraine = g.bosses.active!;
  assert.equal(lorraine?.type!.id, 'lastCustomer');
  lorraine.position.set(20, 0, 12.2);
  lorraine.takeHit({ damage: lorraine.maxHealth, part: 'body', source: 'gun' });
  tick(2);
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: Math.PI });
  g.player.pitch = 0;
  tick(2);
  run.press('KeyF', Math.ceil(((lorraine.type as unknown as { handReturn: { holdSeconds: number } }).handReturn.holdSeconds + 0.3) * 60));
  tick(4);

  // Immediately in Round 6 active (no break!), no "Round 6" banner, fakeout victory lead active.
  assert.equal(g.rounds.round, 6);
  assert.equal(g.rounds.inBreak, false);
  const round6Banner = hud.calls.some(([m, n]) => m === 'showRoundBanner' && n === 6);
  assert.equal(round6Banner, false, 'secret ambush round suppresses the normal Round 6 banner');
  const ambushLead = leads.find((e) => e.round === 6);
  assert.ok(ambushLead && ambushLead.ambush === true, 'Round 6 emits ambush entrance lead');
  assert.equal(show.ambushPhase, 'fakeout');
  assert.equal(show.getStageMood(), bossRush.show.stageGrades.victory, 'fakeout lights Atrium in golden Victory wash');
  const fakeoutPa = hud.calls.some(([m, a]) => m === 'showAnnouncement' && (a as { text?: string })?.text === bossRush.pa.fakeoutVictory.text);
  assert.equal(fakeoutPa, true, 'fakeout Victory PA plays first');

  // Advance past fakeoutSeconds -> Broadcast Hijack fires and flips lighting + marquee to corrupted Channel 86!
  tick(Math.ceil((bossRush.rules.bossAmbushFakeoutSeconds + 0.15) / dt));
  show.update(0.1);
  assert.equal(hijacks.length, 1, 'bossAmbushHijack fires mid-lead');
  assert.equal(show.ambushPhase, 'hijack');
  assert.equal(show.getStageMood(), bossRush.show.stageGrades.hijack, 'hijack slams Atrium lighting into void magenta');
  const hijackPa = hud.calls.some(([m, a]) => m === 'showAnnouncement' && (a as { text?: string })?.text === bossRush.pa.ambushHijack.text);
  assert.equal(hijackPa, true, 'Broadcast Override PA cuts in on hijack');

  // Wait remainder of ambush lead -> THE ANCHOR TENANT spawns over the Fountain with glitched Bout Card!
  tick(Math.ceil((bossRush.rules.bossAmbushLeadSeconds - bossRush.rules.bossAmbushFakeoutSeconds + 0.25) / dt));
  const boss = g.bosses.active!;
  assert.equal(boss?.type!.id, 'anchorTenant');
  assert.ok(boss.position.y >= 2.0, 'Anchor Tenant hovers above the Grand Atrium Fountain tiers');
  assert.equal(show.ambushPhase, 'live');
  const card = hud.calls.findLast(([m]) => m === 'showBoutCard')?.[1] as { glitch?: boolean; kicker?: string } | undefined;
  assert.ok(card && card.glitch === true && /SIGNAL OVERRIDE/.test(card.kicker ?? ''), 'shows glitched Signal Override Bout Card');

  // Defeating Anchor Tenant flips show to cleared and triggers true Victory.
  boss.introTimer = 0;
  boss.takeHit({ damage: boss.maxHealth + 100, part: 'head', source: 'gun' });
  tick(2);
  assert.equal(show.ambushPhase, 'cleared');
  assert.equal(g.state.won, true);
  assert.equal(bossRush.hud.subtitle(5, 6, 5), 'Boss Rush · Boss 5 of 5');
  assert.equal(bossRush.hud.subtitle(6, 6, 5), 'Boss Rush · SIGNAL OVERRIDE');
  assert.equal(bossRush.hud.subtitle(7, 6, 5), 'Boss Rush · Overtime');
});

test('Anchor Tenant combat kit: Clearance Rifts, Dead-Channel Bolts, Phase 2/3 Mannequins, Blink, and Broadcast Beam', (t) => {
  const { g, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: Math.PI });
  const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
  boss.setState('chasing');

  const hitEvents: Array<{ source?: string; attackerPosition?: unknown; hitDirection?: unknown }> = [];
  const hitSources: string[] = [];
  const phases: string[] = [];
  g.events.on('playerHit', (e) => { hitEvents.push(e); if (e.source) hitSources.push(e.source); });
  g.events.on('bossPhase', ({ phase }) => phases.push(phase));

  // Stand still for ~4.8 s in Phase 1 -> hit by both Dead-Channel Bolts and an erupting Clearance Rift!
  tick(Math.ceil(4.8 / dt));
  assert.ok(hitSources.includes('deadChannelBolt'), `Phase 1 fires Dead-Channel Bolts (got ${hitSources})`);
  assert.ok(hitSources.includes('clearanceRift'), `Phase 1 erupts Clearance Rifts (got ${hitSources})`);
  for (const ev of hitEvents) {
    assert.ok(ev.attackerPosition && ev.hitDirection, `${ev.source} includes attackerPosition and hitDirection`);
  }

  // Verify Second Chance revive protection blocks Anchor Tenant attacks cleanly (no armor pop or damage).
  g.health.invulnerable = false;
  g.health.addArmour(2);
  g.health.revive(2);
  const armourBefore = g.health.armour.length;
  const hpBefore = g.stats.health;
  g.events.emit('playerHit', { damage: 30, zombie: boss, source: 'clearanceRift' });
  assert.equal(g.health.armour.length, armourBefore, 'Second Chance grace protects Bubble Wrap from boss ability hits');
  assert.equal(g.stats.health, hpBefore, 'Second Chance grace protects health from boss ability hits');
  g.health.invulnerable = true;

  // Drop to Phase 2 (66% HP) -> armored Phase Shift, Mannequins manifest, Broadcast Beam & Spatial Blink unlock!
  boss.health = boss.maxHealth * bossTypes.anchorTenant.thresholds.phase2;
  tick(2);
  assert.equal(boss.eldritchPhase, 2);
  assert.ok(boss.phaseShiftTimer > 0, 'Phase 2 triggers armored phase shift');
  assert.ok(phases.includes('phase2'));
  const mannequinsP2 = g.zombies.zombies.filter((z) => z.isAlive && z.type!.id === 'mannequin').length;
  assert.ok(mannequinsP2 >= 1, `Phase 2 manifests Mannequins (got ${mannequinsP2})`);
  g.zombies.clearNonBosses?.({ puff: false }); // keep Mannequins from nudging the idle test player out of the sweeping beam

  // Let Phase 2 play out past phase shift + beam + blink -> Broadcast Beam hits and boss blinks to a new spot!
  const posBeforeBlink = boss.position.clone();
  boss.phaseShiftTimer = 0;
  tick(Math.ceil(10.0 / dt));
  assert.ok(hitSources.includes('broadcastBeam'), `Phase 2 sweeps Broadcast Beam (got ${hitSources})`);
  assert.ok(boss.position.distanceTo(posBeforeBlink) > 2.5, 'Phase 2 Spatial Blink relocates Anchor Tenant');

  // Drop to Phase 3 (33% HP) -> enrage phase fires and sets boss.enraged = true!
  boss.health = boss.maxHealth * bossTypes.anchorTenant.thresholds.phase3;
  tick(2);
  assert.equal(boss.eldritchPhase, 3);
  assert.equal(boss.enraged, true);
  assert.ok(phases.includes('enrage'));
});

test('Boss Rush Round 6 Save & Quit preserves ambush rules, suppresses Round 6 banner, and resumes active with zero break', (t) => {
  const storage = memoryStorage();
  const { g, hud, tick } = fixture(t, { saveStorage: storage });
  g.rounds.jumpTo(6);
  tick(2);
  assert.equal(g.saveGame.saveAndQuit(), true);
  assert.equal(g.saveGame.peek()?.round, 6);

  g.setMode('standard');
  hud.calls.length = 0;
  assert.equal(g.saveGame.load(), true);
  assert.equal(g.state.mode, 'bossRush');
  assert.equal(g.rounds.round, 6);
  assert.equal(g.rounds.inBreak, false, 'loading Round 6 ambush resumes active with zero break');
  assert.equal(hud.calls.some(([m, n]) => m === 'showRoundBanner' && n === 6), false, 'loading Round 6 suppresses normal Round 6 banner');
  assert.deepEqual(g.rules.bossAmbushRounds, [6]);
});

test('Anchor Tenant Clearance Rifts clamp to solid Atrium floor even when player is airborne', (t) => {
  const { g, scene, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();
  // Position player mid-air above the Atrium court floor so ungrounded player.position.y would float without floor clamping.
  g.player.teleport({ position: new THREE.Vector3(20, 2.2, 11.2), yaw: Math.PI });
  const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
  boss.setState('chasing');
  const riftYs: number[] = [];
  for (let i = 0; i < Math.ceil(4.2 / dt); i++) {
    g.player.position.y = 2.2;
    tick();
    const rifts = scene.getObjectByName('anchorTenantFx')?.children ?? [];
    for (const obj of rifts) {
      if (obj instanceof THREE.Mesh && obj.geometry?.type === 'RingGeometry') riftYs.push(obj.position.y);
    }
  }
  assert.ok(riftYs.length > 0, 'at least one Clearance Rift spawned');
  assert.ok(riftYs.every((y) => y < 0.25), `rifts clamp to ground floor instead of floating at player y=2.2 (got ${riftYs.slice(0, 3)})`);
});

test('Anchor Tenant Victory finale plays 3-beat collapse -> white-gold flash -> dawn and bespoke bout emblems exist for every boss', (t) => {
  const { g, scene } = fixture(t);
  const played: string[] = [];
  const sound = { play: (name: string) => { played.push(name); } };
  const show = createBossRushShow({ scene, map: g.map, effects: g.effects, events: g.events, state: g.state, sound, doc: null });
  t.after(() => show.dispose());

  let done = false;
  show.startVictory(() => { done = true; });
  assert.equal(show.finaleStage, 'collapse');

  // Step through Signal Collapse (0 -> 2.5 s): 3 ring-shatter signalCollapse cues fire while marquee stays corrupted.
  for (let i = 0; i < 25; i++) show.update(0.1);
  assert.equal(show.finaleStage, 'collapse');
  assert.equal(played.filter((n) => n === 'signalCollapse').length, 3, 'all 3 ring-shatter collapse cues fire');
  assert.equal(show.ambushPhase, 'live', 'marquee stays corrupted until the breaking-dawn flash');

  // Step past flashAt (2.6 s) -> dawnBreak plays, marquee flips to cleared sunrise!
  show.update(0.2);
  assert.equal(show.finaleStage, 'flash');
  assert.ok(played.includes('dawnBreak'), 'breaking-dawn chord plays on white-gold flash');
  assert.equal(show.ambushPhase, 'cleared');

  // Step through dawn to receipt callback (5.4 s total).
  for (let i = 0; i < 35; i++) show.update(0.1);
  assert.equal(done, true);
  assert.equal(show.finaleStage, 'none');

  // Every Boss Rush card theme has a distinct inline SVG emblem.
  const svgs = new Set(['janitor', 'guard', 'manager', 'influencer', 'lastCustomer', 'anchorTenant', 'overtime'].map((id) => boutCardEmblemSvg(id)));
  assert.equal(svgs.size, 7);
  for (const svg of svgs) assert.match(svg, /<svg viewBox="0 0 64 64"/);
});

test('Anchor Tenant Channel Relay weakpoints shatter into Dead-Air Backlash (chunk, beam interrupt, 1.6x exposed)', (t) => {
  const { g, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();
  g.player.teleport({ position: new THREE.Vector3(20, 0, 11.2), yaw: Math.PI });
  const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
  boss.setState('chasing');

  // Advance to Phase 2 and skip phase shift armor so Broadcast Beam + Channel Relay weakpoints activate.
  boss.health = boss.maxHealth * bossTypes.anchorTenant.thresholds.phase2;
  tick(2);
  boss.phaseShiftTimer = 0;
  g.zombies.clearNonBosses?.({ puff: false });

  // Tick until Broadcast Beam starts (which also lights up an active CRT Relay weakpoint).
  type RelayState = { state: string; maxHp: number };
  const bossWithRelays = boss as typeof boss & { anchorRelays?: RelayState[]; anchorBacklash?: boolean };
  let activeRelay: RelayState | null = null;
  for (let i = 0; i < Math.ceil(6.0 / dt); i++) {
    tick();
    activeRelay = bossWithRelays.anchorRelays?.find((r) => r.state === 'active') ?? null;
    if (activeRelay && g.bosses.active) break;
  }
  assert.ok(activeRelay, 'Phase 2 activates an orbiting CRT Channel Relay weakpoint');
  assert.equal(boss.bossBarState?.notice, '', 'bossBarState stays tone-only (empty notice)');
  assert.equal(boss.bossBarState?.tone, 'warn', 'active relay/beam sets warn tone on boss bar');

  const weakpointHb = boss.hitboxes.find((h) => h.part === 'weakpoint' && (h as { kind?: string }).kind === 'crtRelay')!;
  assert.ok(weakpointHb, 'active CRT Relay registers a shootable weakpoint hitbox in zombie.hitboxes');

  const hitPoint = new THREE.Vector3();
  weakpointHb.box.getCenter(hitPoint);
  const hpBeforeShatter = boss.health;

  // Shatter the active relay with a precision gun shot -> Dead-Air Backlash!
  const shatterHit = boss.takeHit({
    damage: activeRelay.maxHp + 10,
    part: 'weakpoint',
    source: 'gun',
    point: hitPoint,
  });
  assert.equal(shatterHit.feedback, 'weakpoint');
  assert.equal(activeRelay.state, 'shattered', 'relay transitions to shattered state');
  assert.equal(bossWithRelays.anchorBacklash, true, 'shattering relay triggers Dead-Air Backlash');
  assert.equal(boss.bossBarState?.tone, 'exposed', 'Dead-Air Backlash flips boss bar tone to exposed');
  assert.equal(boss.bossBarState?.notice, '', 'exposed bossBarState remains tone-only');
  assert.equal(
    boss.hitboxes.some((h) => h.part === 'weakpoint' && (h as { kind?: string }).kind === 'crtRelay'),
    false,
    'weakpoint hitboxes are cleared during Dead-Air Backlash',
  );

  const expectedMinDrop = boss.maxHealth * 0.085;
  assert.ok(
    hpBeforeShatter - boss.health >= expectedMinDrop,
    `Dead-Air Backlash deals ~9.5% instant HP chunk (lost ${hpBeforeShatter - boss.health} of ${boss.maxHealth})`,
  );

  // Follow-up hits during Dead-Air Backlash take 1.6x exposed damage.
  const hpBeforeExposed = boss.health;
  const exposedHit = boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(exposedHit.feedback, 'exposed');
  assert.ok(
    Math.abs((hpBeforeExposed - boss.health) - 160) < 1e-4,
    `exposed backlash applies 1.6x damage multiplier (took ${hpBeforeExposed - boss.health})`,
  );

  // Model updates cleanly through backlash core exposure, and backlash ends after ~2.6 s.
  boss.model.update(0.1, boss, 1);
  tick(Math.ceil(3.0 / dt));
  assert.equal(bossWithRelays.anchorBacklash, false, 'Dead-Air Backlash recovers after ~2.6 s');
});

test('Anchor Tenant Spatial Blink Signal Nova damages grounded players and is cleanly jumpable', (t) => {
  const { g, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();

  const novaHits: unknown[] = [];
  g.events.on('playerHit', (e) => {
    if (e.source === 'signalNova') novaHits.push(e);
  });

  // Helper to run one Phase 2 Spatial Blink and keep player at a fixed height near the arrival spot.
  function runBlinkTest(playerY: number) {
    novaHits.length = 0;
    g.bosses.reset();
    g.player.teleport({ position: new THREE.Vector3(20, playerY, 11.2), yaw: Math.PI });
    const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
    boss.setState('chasing');
    boss.health = boss.maxHealth * bossTypes.anchorTenant.thresholds.phase2;
    tick(2);
    boss.phaseShiftTimer = 0;
    g.zombies.clearNonBosses?.({ puff: false });

    const startPos = boss.position.clone();
    let blinked = false;
    let waveY = 0;
    for (let i = 0; i < Math.ceil(11.0 / dt); i++) {
      g.player.position.y = blinked ? waveY + playerY : playerY;
      g.player.velocity.y = 0;
      if (playerY > 0) g.player.grounded = false;
      tick();
      if (!blinked && boss.position.distanceTo(startPos) > 2.5) {
        blinked = true;
        // Place player ~2.2 m away from the blink landing so the expanding Signal Nova sweeps across them.
        waveY = (boss.position.y > 0.5 && boss.position.y < 3.5) ? 0 : boss.position.y;
        g.player.position.set(boss.position.x + 2.2, waveY + playerY, boss.position.z);
        g.player.velocity.y = 0;
        if (playerY > 0) g.player.grounded = false;
      }
      if (blinked && novaHits.length > 0) break;
    }
    assert.equal(blinked, true, 'Anchor Tenant executed Spatial Blink in Phase 2');
    return novaHits.length;
  }

  assert.equal(runBlinkTest(0), 1, 'grounded player is hit by the expanding Signal Nova');
  assert.equal(runBlinkTest(0.85), 0, 'jumping player (y=0.85) clears the Signal Nova with zero damage');
});

test('Anchor Tenant procedural 1986 broadcast art is headless-safe and disposes cleanly', (t) => {
  const factories = [
    createSmpteBarsTexture,
    createCrtStaticTexture,
    createRelayOverloadTexture,
    createRiftSigilTexture,
    createBeamHaloTexture,
    createNovaRingTexture,
  ];

  // Headless Node (typeof document === 'undefined') returns null cleanly.
  const prevDoc = globalThis.document;
  try {
    delete (globalThis as { document?: Document }).document;
    assert.equal(typeof globalThis.document, 'undefined');
    for (const fn of factories) {
      assert.equal(fn(), null, `${fn.name} returns null in headless Node`);
    }
  } finally {
    if (prevDoc !== undefined) globalThis.document = prevDoc;
  }

  // With a mock 2D canvas document, every factory returns a disposable CanvasTexture.
  const noop = () => {};
  const mockGrad = { addColorStop: noop };
  const mockCtx = {
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    clip: noop,
    createRadialGradient: () => mockGrad,
    createLinearGradient: () => mockGrad,
  };
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx }),
  } as unknown as Document;
  try {
    for (const fn of factories) {
      const tex = fn();
      assert.ok(tex instanceof THREE.CanvasTexture, `${fn.name} creates a THREE.CanvasTexture`);
      tex.dispose();
    }
  } finally {
    if (prevDoc === undefined) delete (globalThis as { document?: Document }).document;
    else globalThis.document = prevDoc;
  }

  // Full behavior + model disposal removes anchorTenantFx and clears boss hooks cleanly.
  const { g, scene, tick } = fixture(t);
  g.rounds.jumpTo(6);
  g.rounds.update = () => {};
  tick();
  g.bosses.reset();
  const boss = g.bosses.summon('anchorTenant', new THREE.Vector3(20, 2.35, 18.6))!;
  assert.ok(scene.getObjectByName('anchorTenantFx'), 'anchorTenantFx group attached to scene');
  assert.equal(scene.getObjectByName('anchorTenantFx')!.userData.dynamic, true);
  assert.equal(boss.model.root.userData.dynamic, true);

  g.bosses.reset();
  assert.equal(scene.getObjectByName('anchorTenantFx'), undefined, 'dispose removes anchorTenantFx from scene');
  assert.equal(boss.onBeforeHit, null);
  assert.equal(boss.updateExtraHitboxes, null);
  assert.equal((boss as typeof boss & { anchorRelays?: unknown }).anchorRelays, null);
  assert.equal(boss.bossBarState, null);
});
