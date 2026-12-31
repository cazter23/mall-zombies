// Smoke test for TypeScript compatibility: verifies Node executes .test.ts directly with erasable types,
// imports existing .js modules cleanly, and tsconfig.json keeps JS+TS coexistence enabled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bossRush } from '../src/config/bossRush.ts';
import { bossTypes } from '../src/config/bosses.ts';
import { economy, zombieHealthFor } from '../src/config/economy.ts';
import { weapons } from '../src/config/weapons.ts';
import type { WeaponId } from '../src/config/weapons.ts';
import { mascotTypes, zombieTypes } from '../src/config/zombies.ts';
import { createSurfaceSlows } from '../src/game/surfaceSlows.ts';
import { createRunStats } from '../src/game/runStats.ts';
import { createWallet } from '../src/game/wallet.ts';
import { createPricing } from '../src/game/pricing.ts';
import { createPlayerStats } from '../src/player/stats.ts';
import { createPlayerHealth } from '../src/player/health.ts';
import { createEvents } from '../src/game/events.ts';
import type { EventBus } from '../src/game/events.ts';
import type { HapticsEvents } from '../src/core/haptics.ts';
import { resolveRunRules } from '../src/game/runRules.ts';
import { hitDamage, resolveGun } from '../src/weapons/gunStats.ts';
import type { WeaponDefinition } from '../src/weapons/gunStats.ts';
import { selectScoreTrack } from '../src/audio/scoreSelect.ts';
import { createSpring } from '../src/core/spring.ts';
import { createIdleGovernor } from '../src/core/idleGovernor.ts';
import { createMenuNav } from '../src/core/menuNav.ts';
import { createFuel, tickFuel } from '../src/weapons/fuel.ts';
import { blastFalloff } from '../src/weapons/blast.ts';
import { createBlastPay } from '../src/weapons/coneBlast.ts';
import { tierOf, withTier } from '../src/weapons/upgrades.ts';
import { Weapon } from '../src/weapons/weapon.ts';
import { chooseBossSchedule, isEncoreRound } from '../src/game/bossDirector.ts';

interface TsConfigShape {
  compilerOptions: {
    allowJs: boolean;
    noEmit: boolean;
    strict: boolean;
    erasableSyntaxOnly: boolean;
    allowImportingTsExtensions: boolean;
  };
}

test('TypeScript test files run natively in Node and import src/ JS modules', () => {
  const order: readonly string[] = bossRush.rules.bossOrder;
  assert.ok(order.length >= 5, 'bossOrder should list the Boss Rush roster');
});

test('tsconfig.json preserves gradual JS+TS coexistence and native Node type stripping', () => {
  const cfg = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as TsConfigShape;
  assert.equal(cfg.compilerOptions.allowJs, true);
  assert.equal(cfg.compilerOptions.noEmit, true);
  assert.equal(cfg.compilerOptions.strict, true);
  assert.equal(cfg.compilerOptions.erasableSyntaxOnly, true);
  assert.equal(cfg.compilerOptions.allowImportingTsExtensions, true);
});

test('Phase 1 TypeScript modules interoperate with strict types at compile and runtime', () => {
  const bus: EventBus = createEvents();
  const asHapticsEvents: HapticsEvents = bus;
  let deaths = 0;
  bus.on('playerDeath', () => { deaths++; });
  bus.emit('playerDeath');
  bus.emit('playerDeath', {});
  assert.equal(deaths, 2);
  assert.equal(typeof asHapticsEvents.on, 'function');

  const customBus = createEvents<{ ping: number }>();
  let pingVal = 0;
  customBus.on('ping', (v) => { pingVal = v; });
  customBus.emit('ping', 42);
  assert.equal(pingVal, 42);

  const rules = resolveRunRules({ startingPoints: 2500, bossSchedule: 'gauntlet' });
  assert.equal(rules.startingPoints, 2500);
  assert.equal(rules.bossSchedule, 'gauntlet');

  const baseGun: WeaponDefinition = {
    id: 'testGun',
    damage: 100,
    headshotMultiplier: 2,
    magazineSize: 10,
    fireInterval: 0.2,
  };
  const modded = resolveGun(baseGun, [
    { id: 'plus', modifiers: [{ stat: 'damage', op: 'add', value: 25 }, { stat: 'magazineSize', op: 'mul', value: 1.5 }] },
  ]);
  assert.equal(modded.damage, 125);
  assert.equal(modded.magazineSize, 15);
  assert.equal(hitDamage(modded, { part: 'visor', distance: 5 }, 0, { damageMultiplier: 1 }), 125);

  const track = selectScoreTrack({ mode: 'bossRush', running: true, activeBossId: 'janitor', round: 1 });
  assert.deepEqual(track, { trackId: 'bossJanitor', synthFallback: true });

  const spring = createSpring({ frequency: 10, damping: 1 });
  spring.kick(1);
  spring.update(0.016);
  assert.ok(spring.value > 0);

  const gov = createIdleGovernor({ config: { enabled: true, delay: 'normal', delays: { normal: { dim: 10, sleep: 30 } } } });
  assert.equal(gov.update(15), 'dim');

  const nav = createMenuNav();
  assert.equal(nav.read({}, 1 / 60).x, 0);

  // Phase 2 config schemas
  const starterId: WeaponId = 'stapleGun';
  assert.equal(weapons[starterId].id, 'stapleGun');
  assert.ok(zombieHealthFor('janitor', 1) > zombieHealthFor('shopper', 1));
  assert.equal(bossTypes.anchorTenant.id, 'anchorTenant');
  assert.equal(mascotTypes.scoops.variant, 'scoops');
  assert.equal(zombieTypes.shopper.id, 'shopper');
  assert.ok(economy.startingPoints > 0);

  // Phase 3 core simulation
  const stats = createPlayerStats();
  const slows = createSurfaceSlows(stats);
  slows.set('boss', 0.7);
  slows.set('melt', 0.5);
  assert.equal(stats.surfaceSpeed, 0.5);
  const wallet = createWallet();
  assert.equal(wallet.points, economy.startingPoints);
  const pricing = createPricing();
  assert.ok(pricing.priceOf('door', 'hallway') > 0);
  const runStats = createRunStats();
  assert.equal(runStats.accuracy, 0);
  let died = false;
  const health = createPlayerHealth({ stats, onDeath: () => { died = true; } });
  health.takeDamage(stats.maxHealth);
  assert.equal(died, true);

  // Phase 4 combat engine: weapons & boss director
  const fuel = createFuel();
  assert.equal(tickFuel(fuel, { regenDelay: 0.5, regenPerSecond: 10, restartAt: 5 }, 0.1, { fired: true, level: 0, capacity: 40 }), 0);
  assert.equal(fuel.locked, true);
  assert.equal(blastFalloff(0, { radius: 4, edgeFraction: 0.25 }), 1);
  assert.equal(blastFalloff(5, { radius: 4, edgeFraction: 0.25 }), 0);
  const pay = createBlastPay(3);
  const dummyTarget = {};
  pay.pulse();
  assert.equal(pay.take(dummyTarget), true);
  pay.pulse();
  assert.equal(pay.take(dummyTarget), false);
  const deluxeMods = withTier(weapons.stapleGun, [], 'deluxe');
  assert.equal(tierOf(deluxeMods), 'deluxe');
  const weapon = new Weapon(weapons.stapleGun, stats);
  assert.equal(weapon.magazine, weapons.stapleGun.magazineSize);
  const bossSchedule = chooseBossSchedule(() => 0);
  assert.ok(bossSchedule.size >= 4);
  assert.equal(typeof isEncoreRound(12), 'boolean');
});
