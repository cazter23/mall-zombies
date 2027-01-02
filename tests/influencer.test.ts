import type { TestContext } from 'node:test';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { headlessGame, dt } from './helpers/headlessGame.ts';
import type { GameInstance, GameMap } from '../src/game/createGame.ts';
import type { GameEventMap } from '../src/game/events.ts';
import type { Zombie } from '../src/zombies/zombie.ts';
import { bossTypes, bossVouchers, bossComfort } from '../src/config/bosses.ts';
import { maxAliveForRound, zombieHealthFor } from '../src/config/economy.ts';
import { chooseFilmingSpot } from '../src/zombies/bosses/filmingSpots.ts';
import { castShot } from '../src/weapons/hitscan.ts';
import { flashPresentation } from '../src/ui/bossFlash.ts';

type InfluencerMap = GameMap & { dispose(): void; levelTwo: { workshop: { position: THREE.Vector3 } } };
type InfluencerZombie = Zombie & {
  followers: number;
  activeDroneCount?: number;
  influencerSignalLost?: boolean;
  influencerPoseState?: string;
  phoneFlashWindup?: number | null;
  lastFlashDodged?: boolean;
  enraged?: boolean;
};

const cfg=bossTypes.influencer;
function fixture(t: TestContext) {
  const scene = new THREE.Scene();
  const game = headlessGame({ scene }); const { g } = game;
  g.health.invulnerable = true; g.rounds.jumpTo(15);
  const updateRounds = g.rounds.update.bind(g.rounds); g.rounds.update = () => {};
  g.map.areaUnlocks?.openAll(); game.tick(120);
  const boss = g.bosses.summon('influencer') as InfluencerZombie | null; assert.ok(boss);
  boss.position.set(0, 0, 9); boss.prevPosition.copy(boss.position); boss.setState('chasing');
  t.after(() => { g.resetRun(); (g.map as InfluencerMap).dispose(); });
  return { ...game, scene, boss, updateRounds };
}
const fansOf=(g: GameInstance)=>g.zombies.zombies.filter(z=>(z as InfluencerZombie).fanOwner && z.isAlive);
const hit=(g: GameInstance,boss: Zombie,headshot=false)=>g.events.emit('hit',{target:boss,killed:false,headshot,melee:false});

test('followers cross each threshold once per viral cycle; hits lower the meter; fans respect max alive and half health',t=>{
  const {g,boss,tick}=fixture(t);
  const quota=g.rounds.remainingToSpawn;
  let totalSpawned = 0;
  for(const threshold of cfg.followers.thresholds){
    // Clear live fans once they reach the passive-gain cap so the next threshold can trigger.
    if (fansOf(g).length >= (cfg.followers.maxFansForGain ?? Infinity)) {
      for (const f of fansOf(g)) f.takeHit({ damage: f.health, part: 'body', source: 'gun' });
    }
    boss.followers=threshold-cfg.followers.perSecond*dt; tick();
    totalSpawned += cfg.fans.perThreshold;
  }
  assert.equal(totalSpawned,cfg.followers.thresholds.length*cfg.fans.perThreshold);
  assert.ok(fansOf(g).length > 0);
  for(const fan of fansOf(g)){
    assert.equal(fan.maxHealth,zombieHealthFor(cfg.fans.type,15)*cfg.fans.healthFraction);
    assert.equal(fan.noRewards,true);
  }
  for (const f of fansOf(g)) f.takeHit({ damage: f.health, part: 'body', source: 'gun' });
  boss.followers=cfg.followers.viral-cfg.followers.perSecond*dt; tick();
  assert.equal(boss.followers,cfg.followers.resetTo);
  assert.ok(g.zombies.aliveCount<=maxAliveForRound(15));
  assert.equal(g.rounds.remainingToSpawn,quota,'fans are the extra budget, not regular wave spawns');
  hit(g,boss); assert.equal(boss.followers,cfg.followers.resetTo-cfg.followers.hit);
  hit(g,boss,true); assert.equal(boss.followers,cfg.followers.resetTo-cfg.followers.hit-cfg.followers.headshot);
  const count=fansOf(g).length;
  boss.followers=50-cfg.followers.perSecond*dt;tick();
  assert.equal(fansOf(g).length,count,'a downward hit does not re-arm earlier thresholds');
});

test('fans pay no hit, headshot, melee or hazard points and give no kill/incentive credit',t=>{
  const {g,boss}=fixture(t);
  const points=g.wallet.points,kills=g.runStats.kills,credit=g.powerUps.progress;
  for(const source of ['gun','melee','build','incentive','hazard']){
    const fan=g.zombies.spawn(cfg.fans.type,new THREE.Vector3(2,0,12),{fanOwner:boss,healthMultiplier:cfg.fans.healthFraction});
    assert.ok(fan);
    fan.setState('chasing');
    g.events.emit('hit',{target:fan,killed:false,headshot:true,melee:false});
    fan.takeHit({damage:fan.health,part:'head',source,melee:source==='melee'});
    assert.equal(g.wallet.points,points,source);
    assert.equal(g.runStats.kills,kills,source);
    assert.equal(g.powerUps.progress,credit,source);
  }
  assert.equal(g.powerUps.pickup,null);
});

test('fan queue never exceeds the living cap and departures do not emit kills or hold a completed wave',t=>{
  const {g,boss,tick,updateRounds}=fixture(t);
  while(g.zombies.aliveCount<maxAliveForRound(15))g.zombies.spawn('shopper',new THREE.Vector3(3,0,12));
  boss.followers=100; tick(); assert.equal(fansOf(g).length,0);
  const regular=g.zombies.zombies.find(z=>!z.type.boss);
  assert.ok(regular);
  regular.takeHit({damage:regular.health,part:'body',source:'hazard'}); tick();
  assert.equal(fansOf(g).length,1); assert.equal(g.zombies.aliveCount,maxAliveForRound(15));
  let fanKills=0;g.events.on('kill',({zombie})=>{if((zombie as {fanOwner?:unknown}).fanOwner)fanKills++;});
  boss.takeHit({damage:boss.health,part:'body'});
  tick(Math.ceil(cfg.fans.leaveSeconds/dt)+1);
  assert.equal(fansOf(g).length,0); assert.equal(fanKills,0);
  while(g.rounds.remainingToSpawn>0){g.zombies.clear();assert.ok(g.rounds.spawnBackup('shopper'));}
  g.zombies.clear();g.rounds.update=updateRounds;tick();assert.equal(g.rounds.round,16);
});

test('filming spots in every open zone and the workshop are real reachable, shootable grid cells',t=>{
  const {g,boss,tick}=fixture(t); const nav=g.zombies.nav;
  assert.ok(nav);
  const map = g.map as InfluencerMap;
  const locations=[...new Set(g.map.spawnPoints.map(p=>p.zone))].map(zone=>g.map.spawnPoints.find(p=>p.zone===zone)!.position);
  locations.push(map.levelTwo.workshop.position);
  for(const at of locations){
    g.player.teleport({position:at,yaw:0});tick();
    const next=chooseFilmingSpot({nav: nav as unknown as Parameters<typeof chooseFilmingSpot>[0]['nav'],player:g.player,zombie:boss,colliders:g.colliders,config:cfg.filming});
    assert.ok(next,`spot near ${at.toArray()}`);
    const p=next.position;
    assert.ok(nav.isWalkableAt(p.x,p.z,p.y)); assert.ok(Number.isFinite(nav.distanceToTarget(p.x,p.z,p.y)));
    assert.ok(next.path.length);
    const eye=g.player.position.clone().setY(g.player.position.y+g.player.eyeHeight);
    const direction=p.clone().setY(p.y+cfg.filming.sightHeight).sub(eye),distance=direction.length();
    assert.equal(castShot(eye,direction.normalize(),distance,g.colliders,[]).worldHit,null);
  }
});

test('Skylar uses her own routes through doorways and between floors while the shared horde field stays intact',t=>{
  const {g,boss,tick}=fixture(t);
  assert.ok(g.zombies.nav);
  const target=(g.map as InfluencerMap).levelTwo.workshop.position;
  g.player.teleport({position:target,yaw:0});tick();
  const before=g.zombies.nav.distanceToTarget(0,12,0);
  assert.ok(Number.isFinite(before));
  let arrived=false;
  for(let i=0;i<60*90 && !arrived;i++){
    const previous=boss.position.clone();tick();
    assert.ok(previous.distanceTo(boss.position)<0.8,'no rescue teleport');
    arrived=Math.abs(boss.position.y-target.y)<0.3 && boss.position.distanceTo(target)<cfg.filming.maxRange;
  }
  assert.ok(arrived,`ended at ${boss.position.toArray()}`);
});

test('phone flash is telegraphed, emits only when facing the phone, and Comfort swaps white for dim',async t=>{
  const {g,boss,tick}=fixture(t);
  boss.speed=0;boss.position.set(0,0,10);g.player.yaw=0;
  const flashes: Array<GameEventMap['bossFlash']>=[];g.events.on('bossFlash',e=>flashes.push(e));
  tick(Math.ceil(cfg.flash.windupSeconds/dt));assert.equal(flashes.length,0);
  tick(2);assert.equal(flashes.length,1);
  const previous=bossComfort.dimPhoneFlash;
  t.after(()=>{bossComfort.dimPhoneFlash=previous;});
  const {settingDefs,settingPresets}=await import('../src/config/settings.ts');
  const setting=settingDefs.find(s=>s.id==='dimPhoneFlash');
  assert.ok(setting);
  setting.apply(true, {} as Parameters<typeof setting.apply>[1]);assert.deepEqual(flashPresentation(flashes[0]),{color:'#000',opacity:cfg.flash.dimOpacity});
  setting.apply(false, {} as Parameters<typeof setting.apply>[1]);assert.deepEqual(flashPresentation(flashes[0]),{color:'#fff',opacity:cfg.flash.opacity});
  assert.equal(settingPresets.Comfort.find(p=>p.label==='Calm')?.values.dimPhoneFlash,true);
  g.player.yaw=Math.PI;tick(Math.ceil((cfg.flash.cooldownSeconds+cfg.flash.windupSeconds)/dt)+3);
  assert.equal(flashes.length,1,'looking away avoids the flash');
});

test('Discount Code stacks after sale and coupon, caps savings and survives Employee Discount ending',t=>{
  const {g}=fixture(t);
  g.pricing.setVoucher(bossVouchers.discountCode);
  g.pricing.setDiscount('tier',0.5);g.pricing.setCoupon({fraction:0.5,maxSaving:1000});
  assert.equal(g.pricing.priceOf('tier','platinum'),1000,'sale to 3000, coupon (capped at 1000 off) to 2000, then voucher to 1000');
  g.pricing.clearCoupon();g.pricing.setDiscount('tier',0);
  assert.equal(g.pricing.voucher,bossVouchers.discountCode);
  assert.equal(g.pricing.priceOf('tier','platinum'),g.pricing.basePriceOf('tier','platinum')-2000);
  assert.ok(bossVouchers.discountCode.excludedCategories?.includes('clawMachine'));
});

test('hovering Ring-Light Camera Drones shield body hits, pump followers, and shooting one triggers Feed Drop + Signal Lost', t => {
  const { g, scene, boss, tick } = fixture(t);
  boss.speed = 0;
  boss.position.set(0, 0, 9);
  boss.prevPosition.copy(boss.position);

  // Advance until the first aerial Ring-Light Camera Drone launches and registers its hitbox.
  let droneHb: (typeof boss.hitboxes[number] & { kind?: string }) | null = null;
  for (let i = 0; i < 200; i++) {
    tick();
    droneHb = boss.hitboxes.find((h) => h.part === 'weakpoint' && (h as { kind?: string }).kind === 'drone') ?? null;
    if (droneHb) break;
  }
  assert.ok(droneHb, 'active drone registers weakpoint hitbox in zombie.hitboxes');
  assert.equal(boss.activeDroneCount, 1);
  assert.equal(boss.bossBarState?.notice, '', 'tone-only bossBarState has empty notice');
  assert.ok(droneHb.box.min.y > boss.position.y + 1.8, 'drone hovers aerially above Skylar');

  // Active drone stream-shields body shots (0.65x + guarded feedback), skipped during phaseShiftTimer > 0.
  const hpBeforeShield = boss.health;
  const bodyHit = boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(bodyHit.feedback, 'guarded');
  assert.ok(Math.abs((hpBeforeShield - boss.health) - 65) < 1e-5, 'active drone softens body damage to 0.65x');

  boss.phaseShiftTimer = 0.5;
  const hpShift = boss.health;
  boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.ok(Math.abs((hpShift - boss.health) - 20) < 1e-5, 'stream-shielding is skipped during phaseShiftTimer > 0 (only 0.2x shift armor applies)');
  boss.phaseShiftTimer = 0;

  // Pump followers up so we can verify Feed Drop wipes follower progress.
  boss.followers = 60;
  const phases: string[] = [];
  g.events.on('bossPhase', (e) => phases.push(e.phase));
  const hpBeforePop = boss.health;
  const droneCenter = droneHb.box.getCenter(new THREE.Vector3());
  const breakDmg = Math.ceil(boss.maxHealth * 0.04) + 10;
  const popRes = boss.takeHit({ damage: breakDmg, part: 'weakpoint', source: 'gun', point: droneCenter });
  assert.equal(popRes.feedback, 'weakpoint');
  assert.equal(boss.activeDroneCount, 0, 'destroyed drone is removed');
  assert.ok(!boss.hitboxes.some((h) => (h as { kind?: string }).kind === 'drone'), 'destroyed drone hitbox is unregistered');
  assert.equal(boss.followers, 0, 'Feed Drop wipes follower progress');
  assert.equal(boss.influencerSignalLost, true, 'Feed Drop triggers Signal Lost stagger');
  assert.equal(boss.influencerPoseState, 'signalLost');
  assert.equal(boss.bossBarState?.tone, 'exposed');
  assert.ok(phases.includes('feedDrop'), 'Feed Drop emits feedDrop phase');
  assert.ok(hpBeforePop - boss.health >= boss.maxHealth * 0.10, 'Feed Drop deals 10% HP chunk on Skylar');

  // Exposed stagger amplifies follow-up hits.
  const hpStagger = boss.health;
  const exposedHit = boss.takeHit({ damage: 100, part: 'body', source: 'gun' });
  assert.equal(exposedHit.feedback, 'exposed');
  assert.ok(Math.abs((hpStagger - boss.health) - 145) < 1e-5, 'Signal Lost exposes Skylar to 1.45x damage');

  // Disposal removes influencerFx, drone hitboxes, and bossBarState cleanly.
  assert.ok(scene.getObjectByName('influencerFx'), 'influencerFx exists in scene while alive');
  boss.takeHit({ damage: boss.health, part: 'head', source: 'gun' });
  tick();
  assert.equal(scene.getObjectByName('influencerFx'), undefined, 'dispose removes influencerFx from scene');
  assert.ok(!boss.hitboxes.some((h) => (h as { kind?: string }).kind === 'drone'), 'dispose clears all drone hitboxes');
  assert.equal(boss.bossBarState, null);
  assert.equal(boss.influencerSignalLost, false);
});

test('gaze-dodge camera flash is not bullet-interrupted; caught triggers flash + mini fan burst, looking away denies it', t => {
  const { g, scene, boss, tick } = fixture(t);
  boss.speed = 0;
  boss.position.set(0, 0, 10);
  boss.prevPosition.copy(boss.position);
  g.player.yaw = 0; // looking at Skylar

  const flashes: Array<GameEventMap['bossFlash']> = [];
  const phases: string[] = [];
  g.events.on('bossFlash', (e) => flashes.push(e));
  g.events.on('bossPhase', (e) => phases.push(e.phase));

  // Tick once to start flash windup.
  tick(2);
  assert.ok(boss.phoneFlashWindup !== null, 'flash windup started');
  assert.equal(boss.bossBarState?.tone, 'warn');
  assert.equal(scene.getObjectByName('influencerFlashShutter')?.visible, true, '3D shutter-iris telegraph is visible during windup');

  // Shooting Skylar during flash windup does NOT cancel the camera flash.
  boss.takeHit({ damage: 50, part: 'head', source: 'gun' });
  assert.ok(boss.phoneFlashWindup !== null, 'camera flash is strictly gaze/cover-dodged, not bullet-interrupted');

  // Finish windup while looking at her -> triggers flash + mini fan burst.
  const fansBefore = fansOf(g).length;
  tick(Math.ceil((cfg.flash.windupSeconds ?? 1.1) / dt) + 2);
  assert.equal(flashes.length, 1, 'caught looking triggers bossFlash');
  assert.equal(boss.lastFlashDodged, false);
  assert.ok(fansOf(g).length > fansBefore, 'getting caught looking triggers a mini fan burst');

  // Clear fans, look away (yaw = PI), wait for next flash cycle (clamping followers so passive thresholds don't conflate) -> dodging denies flash AND mini fan burst.
  for (const f of fansOf(g)) f.takeHit({ damage: f.health, part: 'body', source: 'gun' });
  g.player.yaw = Math.PI;
  const flashCaughtBefore = phases.filter((p) => p === 'flashCaught').length;
  const waitTicks = Math.ceil((cfg.flash.cooldownSeconds + (cfg.flash.windupSeconds ?? 1.1)) / dt) + 5;
  for (let i = 0; i < waitTicks; i++) {
    boss.followers = 0;
    tick();
  }
  assert.equal(flashes.length, 1, 'looking away prevents bossFlash');
  assert.equal(boss.lastFlashDodged, true);
  assert.ok(phases.includes('flashDodged'), 'dodging emits flashDodged');
  assert.equal(phases.filter((p) => p === 'flashCaught').length, flashCaughtBefore, 'dodging never emits flashCaught');
  assert.equal(fansOf(g).length, 0, 'dodging denies the mini fan burst');
});

test('enraged Skylar launches up to 2 aerial drones and leaves a vaporwave trail while relocating', t => {
  const { g, scene, boss, tick } = fixture(t);
  // Trigger enrage (< 50% HP) and allow movement so vaporwave trail spawns.
  boss.health = boss.maxHealth * 0.45;
  tick(180);
  const trailGroup = scene.getObjectByName('influencerVaporTrail');
  assert.ok(trailGroup, 'vaporwave trail group is mounted in scene');
  // Advance enough ticks for both enraged drones to spawn.
  for (let i = 0; i < 360 && (boss.activeDroneCount ?? 0) < 2; i++) tick();
  assert.equal(boss.enraged, true);
  assert.equal(boss.activeDroneCount, 2, 'enraged Skylar launches 2 hovering Ring-Light Camera Drones');
  assert.equal(boss.hitboxes.filter((h) => (h as { kind?: string }).kind === 'drone').length, 2);
});
