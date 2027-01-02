// Gun upgrades (weapons/upgrades.ts + config/upgrades.ts): Extended Warranty tiers and store attachments,
// as mods on a carried gun. What each does to every gun, how they stack, that guns keep their ROLES
// (tests/balance.test.js) at every tier and with any one attachment, and that upgrades live and die
// with the carried gun in the real game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weapons } from '../src/config/weapons.ts';
import { upgrades } from '../src/config/upgrades.ts';
import { economy, zombieHealthForRound } from '../src/config/economy.ts';
import { resolveGun, damageFalloff } from '../src/weapons/gunStats.ts';
import {
  TIER_IDS, tierOf, nextTier, attachmentsOf, attachmentFits, withTier, withAttachment,
} from '../src/weapons/upgrades.ts';
import { createPricing } from '../src/game/pricing.ts';
import { sustainedDps } from '../tools/balance.js';
import { headlessGame } from './helpers/headlessGame.ts';
import type { WeaponDefinition as GunSpec } from '../src/weapons/gunStats.ts';
import type { UpgradeMod } from '../src/weapons/upgrades.ts';

type TestWeapon = GunSpec & {
  id: string;
  name: string;
  fireMode?: string;
  clawOnly?: boolean;
  burst?: { count: number };
  falloff?: { start: number; end: number; minMultiplier?: number };
  blast?: unknown;
  instantKill?: unknown;
  headshotMultiplier: number;
  magazineSize: number;
  reloadTime: number;
  shellReload?: { shellSeconds: number };
  spread?: { base: number; adsMultiplier: number };
  ads?: { seconds: number; fovMultiplier: number };
  recoil?: { pitchDegrees: number };
};

const fx = (id: string) => upgrades.tiers.find((t) => t.id === id)!.effects; // (the numbers live in config/upgrades.ts: tests read them, never copy them)

const guns = (Object.values(weapons) as TestWeapon[]).filter((d) => d.fireMode); // (the box cutter isn't a gun)
const wallGuns = guns.filter((d) => !d.clawOnly); // the role comparisons are between the guns of the wall; a claw-only gun has its own job (tests/balance.test.js)
const { stapleGun, priceGun, nailGun, foamDartBlaster, confettiCannon } = weapons;
const ATTACHMENTS = Object.keys(upgrades.attachments);
const at = (base: GunSpec, tierId: string, ...attachments: string[]): TestWeapon => {
  let mods = withTier(base, [], tierId);
  for (const a of attachments) mods = withAttachment(base, mods, a);
  return resolveGun(base, mods) as TestWeapon;
};

test('tiers: Standard is no mod; each tier multiplies damage and is read back from the mods', () => {
  assert.deepEqual(TIER_IDS, ['standard', 'deluxe', 'premium', 'platinum']);
  assert.deepEqual(withTier(priceGun, [], 'standard'), []);
  for (const tier of upgrades.tiers) {
    const mods = withTier(priceGun, [], tier.id);
    assert.equal(tierOf(mods), tier.id);
    assert.equal(resolveGun(priceGun, mods).damage, priceGun.damage * (tier.effects.damage ?? 1), tier.id);
  }
  assert.equal(nextTier([]), 'deluxe');
  assert.equal(nextTier(withTier(priceGun, [], 'premium')), 'platinum');
  assert.equal(nextTier(withTier(priceGun, [], 'platinum')), null);
  assert.equal(tierOf(withTier(priceGun, withTier(priceGun, [], 'deluxe'), 'premium')), 'premium', 'one tier mod at a time');
  assert.throws(() => withTier(priceGun, [], 'diamond'), /unknown tier/);
});

test('every tier works on every gun: whole magazines (whole bursts), the cannon reloads every phase faster', () => {
  for (const base of guns) {
    for (const tierId of TIER_IDS) {
      const g = at(base, tierId);
      assert.ok(Number.isInteger(g.magazineSize) && g.magazineSize >= 1, `${base.id} ${tierId}`);
      if (base.burst) assert.equal(g.magazineSize % base.burst.count, 0, `${base.id} ${tierId}: whole bursts`);
    }
  }
  assert.equal(at(stapleGun, 'deluxe').magazineSize, Math.round(stapleGun.magazineSize * fx('deluxe').magazine!));
  assert.equal(at(foamDartBlaster, 'platinum').magazineSize, 42); // 30 x 1.35 = 40.5, in whole bursts of 3
  const cannon = at(confettiCannon, 'platinum');
  assert.ok(Math.abs(cannon.shellReload!.shellSeconds - confettiCannon.shellReload!.shellSeconds * fx('platinum').reload!) < 1e-9);
  assert.ok(Math.abs(at(nailGun, 'deluxe').reloadTime - nailGun.reloadTime * fx('deluxe').reload!) < 1e-9);
});

test('each tier keeps a gun killing in round-8 shot counts until its holdsUntilRound (and is priced)', () => {
  const round8 = zombieHealthForRound(8);
  for (const tier of upgrades.tiers) {
    const mult = tier.effects.damage ?? 1;
    const needed = zombieHealthForRound(tier.holdsUntilRound!) / round8;
    assert.ok(mult >= needed - 0.02, `${tier.id}: x${mult} vs needed x${needed.toFixed(2)} at round ${tier.holdsUntilRound}`);
    if (tier.id !== 'standard') assert.equal(createPricing().priceOf('tier', tier.id), (economy.upgrades.tiers as unknown as Record<string, number>)[tier.id]);
  }
  assert.throws(() => createPricing().priceOf('tier', 'standard'), /no tier price/, 'Standard is not for sale');
});

test('attachments: one per slot (a new one replaces the old), read back from the mods, Build-A-Blaster mods untouched', () => {
  const bab: UpgradeMod = { id: 'buildABlaster', modifiers: [{ stat: 'damage', op: 'add', value: 1 }] };
  let mods = withTier(priceGun, [bab], 'deluxe');
  mods = withAttachment(priceGun, mods, 'sawnOff');
  mods = withAttachment(priceGun, mods, 'laserPointer');
  mods = withAttachment(priceGun, mods, 'extendedNozzle'); // replaces Sawn-Off
  assert.deepEqual(attachmentsOf(mods), { barrel: 'extendedNozzle', sight: 'laserPointer' });
  assert.equal(tierOf(mods), 'deluxe');
  assert.ok(mods.includes(bab));
  assert.throws(() => withAttachment(priceGun, mods, 'rocketBooster'), /unknown attachment/);
  for (const id of ATTACHMENTS) assert.equal(createPricing().priceOf('attachment', id), (economy.upgrades.attachments as unknown as Record<string, number>)[id], id);
});

test('what each attachment does (on the Price Gun), and that the Laser Pointer leaves aimed accuracy alone', () => {
  const g = (id: string) => at(priceGun, 'standard', id);
  const aimed = (d: TestWeapon) => d.spread!.base * d.spread!.adsMultiplier;
  assert.equal(g('extendedNozzle').falloff!.start, priceGun.falloff!.start * 1.6);
  assert.ok(g('extendedNozzle').ads!.seconds > priceGun.ads!.seconds);
  assert.ok(g('sawnOff').damage > priceGun.damage && g('sawnOff').falloff!.end < priceGun.falloff!.end);
  assert.ok(g('laserPointer').spread!.base < priceGun.spread!.base);
  assert.ok(Math.abs(aimed(g('laserPointer')) - aimed(priceGun)) < 1e-9, 'aimed accuracy is preserved');
  assert.ok(g('zoomLens').ads!.fovMultiplier < priceGun.ads!.fovMultiplier && g('zoomLens').headshotMultiplier > priceGun.headshotMultiplier);
  assert.ok(g('gripTape').recoil!.pitchDegrees < priceGun.recoil!.pitchDegrees);
  assert.ok(g('wristband').ads!.seconds < priceGun.ads!.seconds && g('wristband').recoil!.pitchDegrees > priceGun.recoil!.pitchDegrees);
  assert.ok(g('jumboPack').magazineSize > priceGun.magazineSize && g('jumboPack').reloadTime > priceGun.reloadTime);
  assert.ok(g('speedLoader').magazineSize < priceGun.magazineSize && g('speedLoader').reloadTime < priceGun.reloadTime);
});

test('fits: everything fits every gun except Extended Nozzle without falloff, Sawn-Off on blast/instantKill guns, and Zoom Lens without headshot multiplier', () => {
  for (const base of guns) {
    for (const id of ATTACHMENTS) {
      const fits = attachmentFits(base, id);
      const expected = !((!base.falloff && id === 'extendedNozzle')
        || ((base.blast || base.instantKill) && id === 'sawnOff')
        || (!(base.headshotMultiplier > 1) && id === 'zoomLens'));
      assert.equal(fits, expected, `${id} on ${base.id}`);
    }
    if (['nailGun', 'returnToSender', 'bottleRocket', 'balloonLauncher'].includes(base.id)) assert.equal(base.falloff, undefined, `${base.id} has no falloff`);
    for (const id of ATTACHMENTS) {
      const fits = attachmentFits(base, id);
      if (fits) at(base, 'platinum', id); // resolves without throwing
    }
  }
  assert.throws(() => withAttachment(nailGun, [], 'extendedNozzle'), /doesn't fit/);
  assert.deepEqual(at(nailGun, 'standard', 'sawnOff').falloff, upgrades.attachments.sawnOff.falloffIfNone);
  assert.equal((nailGun as TestWeapon).falloff, undefined, 'the config entry is never touched');
});

// --- Roles survive upgrades (the same relationships as tests/balance.test.js) ---
const style = (d: TestWeapon) => ({ ads: !d.pellets, samples: 600 });
const dps = (d: TestWeapon, m: number) => sustainedDps(d, m, style(d));

// Tiers aren't a pure damage scale (magazine and reload changes help guns differently),
// so allow a small near-tie while checking the intended roles at every tier.
const TIE = 1.03;

test('roles hold at EVERY tier when guns are compared at the same tier (near-ties allowed)', () => {
  for (const tierId of TIER_IDS) {
    const t: Record<string, TestWeapon> = Object.fromEntries(wallGuns.map((b) => [b.id, at(b, tierId)]));
    const others = (id: string) => wallGuns.filter((b) => b.id !== id).map((b) => t[b.id]);
    const msg = (what: string) => `${tierId}: ${what}`;
    for (const d of others('confettiCannon')) assert.ok(dps(t.confettiCannon, 2) > dps(d, 2), msg(`cannon vs ${d.name} at 2 m`));
    assert.ok(dps(t.priceGun, 5) > dps(t.stapleGun, 5), msg('price beats the starter at 5 m'));
    assert.ok(dps(t.priceGun, 5) > dps(t.nailGun, 5), msg('Price sprays faster than Nail against one close target'));
    assert.ok(dps(t.foamDartBlaster, 5) > 1.05 * dps(t.priceGun, 5), msg('Foam improves close sustained fire'));
    for (const id of ['rivetRifle', 'coilNailer'])
      assert.ok(dps(t[id], 5) > 1.1 * dps(t.priceGun, 5), msg(`${id} beats the early-game gun`));
    for (const d of [t.stapleGun, t.priceGun, t.nailGun]) assert.ok(TIE * dps(t.foamDartBlaster, 15) > dps(d, 15), msg(`foam vs ${d.name} at 15 m`));
    assert.ok(dps(t.nailGun, 30) > 0.98 * dps(t.nailGun, 5), msg('Nail keeps its damage at range'));
    assert.ok(dps(t.nailGun, 30) > dps(t.priceGun, 30), msg('Nail beats the early gun at 30 m'));
    for (const d of others('stapleGun')) assert.ok(dps(t.stapleGun, 5) < dps(d, 5), msg(`staple vs ${d.name} at 5 m`));
  }
});

test('one attachment shifts a gun while the Cannon keeps its close advantage and the starter stays weakest', () => {
  for (const base of wallGuns) {
    for (const id of ATTACHMENTS.filter((a) => attachmentFits(base, a))) {
      const g = at(base, 'standard', id);
      const name = `${base.name} + ${id}`;
      if (base !== confettiCannon) assert.ok(dps(confettiCannon, 2) > dps(g, 2), `${name}: cannon still rules 2 m against an attached gun`);
      if (base !== nailGun && base !== confettiCannon)
        assert.ok(dps(g, 40) < dps(g, 5), `${name}: range falloff still matters`);
      if (base === stapleGun) for (const d of [priceGun, nailGun, foamDartBlaster]) assert.ok(dps(g, 5) < dps(d, 5), `${name} vs ${d.name}`);
    }
  }
});

// --- In the real game: upgrades belong to the carried gun ---

test('the real game: upgrades stay through an ammo buy, go with a replaced gun, and a new run starts plain', () => {
  const t = headlessGame();
  const { g } = t;
  t.tick(1);
  g.gun.give(priceGun); t.tick(40);
  const up = (fn: (b: GunSpec, m: UpgradeMod[]) => UpgradeMod[]) =>
    g.gun.setMods('priceGun', fn(g.gun.def.base, g.gun.modsFor('priceGun') ?? []));
  up((b, m) => withTier(b, m, 'premium'));
  up((b, m) => withAttachment(b, m, 'jumboPack'));
  assert.equal(g.gun.def.damage, priceGun.damage * fx('premium').damage!);
  assert.equal(g.gun.def.magazineSize, Math.round(priceGun.magazineSize * fx('premium').magazine! * 1.5));
  g.gun.weapon.magazine = 1;
  g.gun.give(priceGun); // ammo buy
  assert.equal(g.gun.weapon.magazine, g.gun.def.magazineSize, 'refilled to the UPGRADED magazine');
  assert.equal(tierOf(g.gun.modsFor('priceGun') ?? []), 'premium');
  g.resetRun();
  t.tick(1);
  assert.equal(g.gun.owns('priceGun'), false);
  assert.deepEqual(g.gun.modsFor('stapleGun'), []);
});

test('a barrel on a RISING falloff (the Stargazer) works the way its line says: the Extended Nozzle brings the long-range bonus in closer, the Sawn-Off pushes it out', () => {
  const { stargazer } = weapons;
  const plain = at(stargazer, 'standard'), nozzle = at(stargazer, 'standard', 'extendedNozzle'), sawn = at(stargazer, 'standard', 'sawnOff');
  for (const metres of [10, 14, 18]) { // (inside its rising ramp, 8 to 20 m)
    const base = damageFalloff(metres, plain.falloff);
    assert.ok(damageFalloff(metres, nozzle.falloff!) > base, `Extended Nozzle at ${metres} m: more, not less`);
    assert.ok(damageFalloff(metres, sawn.falloff!) < base, `Sawn-Off at ${metres} m: its falloff side is the downside`);
  }
  assert.equal(damageFalloff(60, nozzle.falloff!), stargazer.falloff!.minMultiplier, 'the ceiling stays where it was');
  // (a fading falloff as before: the nozzle pushes the fade out)
  assert.ok(at(priceGun, 'standard', 'extendedNozzle').falloff!.end > priceGun.falloff!.end);
});
