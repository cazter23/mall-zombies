// =============================================================================
// GAME EVENTS: a tiny synchronous event bus (createGame makes one: g.events).
// Systems announce what happened; anything interested listens. New features (Flash Sales,
// PA announcements, hazards, perk procs, challenges) listen here instead of being threaded
// through main/createGame as more callbacks.
//
//   const off = events.on('kill', ({ zombie }) => ...)   // returns an unsubscribe function
//   events.emit('kill', { zombie, ... })
// Listeners run in ascending `order` (default 0; equal orders keep insertion order), immediately, on the emitting tick.
//
// THE EVENTS (payloads):
//   'shot'        shot (including weaponId)              a gun fired (hitscan result): one per shot = one per staple /
//                                                        sticker / nail / Foam dart (3 per burst) / whole shotgun blast
//                magazineLeft = rounds left after it; a cone gun's (Leaf Blower) hits each carry interrupted = the gust shoved
//                that zombie out of an attack (zombie.isAttacking: a windup, a swing or a cart charge)
//   'projectileImpact' { weaponId, magazineLeft, target, part, point, normal, first, end }  a bouncing projectile (Tennis Ball Launcher)
//                                                        hit a zombie, bounced off a surface, or expired (Build-A-Blaster Hearts)
//   'warrantyClaim' { weaponId, round, pa }              a Platinum gun ran completely dry and its ammo was replaced for free (game/warranty.js)
//   'rungUp'      { zombie, seconds }                    a Barcode Scanner beam RANG UP a zombie it didn't kill (game/rungUp.js): more damage from
//                                                        everything for `seconds`, and a kill bonus
//   'rungUpKill'  { zombie, points }                     a zombie died while rung up: `points` paid on top of its kill (not once the run is over)
//   'shoplifterTheft' { zombie, points }                 a Shoplifter's hit stole `points` and it is running (game/shoplifting.js)
//   'shoplifterRecovered' { zombie, points }             it was killed before it got away: the points came back
//   'shoplifterEscaped' { zombie, points, position }     it got away with them: removed without a kill (no pay, no kill stats)
//   'reload'      { weaponId }                           a reload began on the gun in hand
//   'hit'         { target, killed, headshot, melee, weaponId }  a PLAYER attack hit a shootable (one per target per shot
//                                                        or swing). Non-lethal zombie hits pay +10 here. weaponId = the gun (a
//                                                        ball's: the gun that threw it); none for the box cutter.
//   'kill'        { zombie, headshot, melee, source, weaponId }  a zombie died. weaponId is the gun that dealt the
//                                                        lethal hit or supplied the projectile or build effect, or null.
//                                                        Also distance, bounces, firstWound (for weapon skin challenges;
//                                                        nothing pays by them): distance = metres the lethal shot travelled
//                                                        (a ray to the hit, a ball's whole flight; null for burns, melee,
//                                                        hazards...), bounces = a ball's bounces before the lethal hit (else
//                                                        null), firstWound = { weaponId, seconds }: what first took health off
//                                                        it and how long before this kill (null if nothing ever did).
//                                                        woundedBy = every weaponId (or source, without one) that ever took
//                                                        health off it; projectile = the lethal ball's id, else null.
//                                                        All kill payouts and kill stats come from this event. After the
//                                                        player's death it still fires, but nothing is paid or counted.
//   'mascotHeadPop' { zombie, headshot, source, again }  a Mascot's helmet came off at half health (whatever hit it;
//                                                        zombie.type.variant = the costume; again = a second time,
//                                                        after Captain Coupon put it back on: no bonus)
//   'mascotReclaim' { zombie }                           Captain Coupon put his helmet back on (health restored)
//   'mascotPopBlast' { zombie, position, butter, butterSeconds, flung }   Poppy Corn's pop flung `flung` zombies;
//                                                        butter = the player was shoved too (the HUD's butter splat)
//   'mascotGold'  { zombie }                             an Employee of the Month (a gold Mascot) spawned; its kill
//                                                        always drops a power-up (game/powerUps.ts, type.guaranteedDrop)
//   'playerHit'   { damage, zombie, knockback, attackerPosition, hitDirection, source? }
//                                                        a zombie's swing (or a cart charge / boss attack) landed;
//                                                        knockback = { x, z } m/s shove or null.
//                                                        attackerPosition = { x, z } world coords or null.
//                                                        hitDirection = { x, z } normalized vector from player toward attack source or null.
//                                                        damage is BEFORE clothes: createGame's listener applies stats.damageTakenMultiplier
//   'playerFall'  { drop, damage }                       a landing from a height hurt (feel.fall); damage is already taken
//   'gunBlast'    { weaponId, position, radius, hits, selfDamage, magazineLeft }   a rocket of a gun with `blast` burst (weapons/playerGun.ts; the hits are already
//                                                        done, +10s and kills paid as usual); createGame's listener takes selfDamage off your health
//   'armourHit'   { absorbed, layers, popped }            Bubble Wrap absorbed damage from a zombie hit
//   'kioskStock'  { siteId, stock, pick, pa }            Kevin's cart opened for the run or moved to a new site: where he is, the
//                                                        block's three products and his Pick (PA stays silent when he stays put)
//   'kioskMoved'  { siteId, area, moved }                Kevin's site on a move-round 'roundStart' (moved false: he stays where he is); area = the PA's name
//   'kioskHawk'   { siteId, kind, line }                 Kevin shouted (game/features/kiosk.js; config/kiosk.ts hawk): kind 'lines' (you're
//                                                        near his open cart), 'duck' (a zombie sent him under it) or 'back' (he's up again);
//                                                        his cart shows `line` in a speech bubble (presentation only)
//   'regenStart'  {}                                     health began climbing back (once per recovery: player/health.ts)
//   'secondChance' { status }                            Second Chance changed (game/secondChance.js): 'held' = bought at Customer Service,
//                                                        'used' = it just covered a lethal hit (the player is already back at full health,
//                                                        protected, the shove done; no 'playerDeath' follows), 'available' = cleared by Play again.
//                                                        While its protection lasts no 'playerHit' / 'playerFall' is announced at all.
//   'playerDeath' {}                                     after the death is registered (onPlayerDeath)
//   'escapeVanStart' {}                                  the player finished the van's hold interaction
//   'runWon'      { summary, reason? }                   immutable win snapshot; simulation pauses for the choice (reason: 'closingTime' | 'bossRush')
//   'overtimeStart' { round }                            the player chose Stay for overtime; round = the first overtime round (the next
//                                                        round after a win mid-wave, the already announced one after a win in the break)
//   'runEnd'      { summary, previousSummary? }          final run totals, emitted once per recorded run: on death, on Clock out,
//                                                        or when a won run is left from a menu (createGame's leaveRun)
//   'powerUpMeter' { progress, round, unlocked, available, capped, nearFull, dropped, maxPerRound, silent? }
//                                                        Employee of the Hour meter state changed (game/powerUps.ts)
//   'powerUpDrop' { id, position, seconds }               earned incentive appeared on clear floor
//   'powerUpCollect' { id, name, pa, sound }              walk-through collection (instant effect or benefit start)
//   'incentiveDiscovered' { id, name, icon, tier, found, total }   first career pickup of an incentive type (game/guide.js)
//   'powerUpStart' { id, position, remaining, radius, ... } floor spill or temporary employee benefit began
//   'powerUpEnd'  { id, reason }                         benefit ended (including mopped by the Janitor or roundDiscard)
//   'incentiveComplete' { id, text }                     marked-target bonus earned (PA/HUD feedback)
//   'incentiveBurst' { position, radius, color }          deferred liquidation burst (visual/sound feedback)
//   'clearanceDetonated' { position, area, radius, kills, bossesHit, positions, flatBonus }  (area: the map area cleared, or null and radius)
//                                                        Store-Wide Clearance cleared its area's floor and damaged bosses
//   'powerUpExpire' { id, pointsInstead? }               uncollected incentive timed out (a boss voucher left on the floor pays pointsInstead)
//   'roundStart'  { round }                              the round number flipped (game/rounds.ts)
//   'clockIn'     { round, skipped }                     the player ended the break before `round` early (game/clockIn.js);
//                                                        skipped = seconds of the break given up
//   'waveEnding'  { round, remaining }                   no spawns left and 2 or fewer zombies alive (final clearance cue)
//   'stragglers'  { round, zombies, firstTime }          all spawns done, alive <= threshold, quiet delay elapsed (game/stragglers.js);
//                                                        `zombies` lists non-boss alive targets; `firstTime` = first activation this run
//   'stragglersCleared' { round, reason }                straggler helper turned off (roundEnd, disabled, bossOnly, reset, over)
//   'roundDiscard' { reason }                            the current wave was cleared: reason 'debug' (skipRound / jumpTo) or
//                                                        'overtime' (Stay for overtime with a wave live; an uncollected boss reward stays)
//   'typeIntro'   { typeId, zombie }                     a zombie type's first appearance this run (zombie = that spawn)
//   'mascotVariantIntro' { variant, zombie }             a Mascot costume's first appearance this run, after the type's
//                                                        own intro (game/rounds.ts; banner: config/zombies.js mascotVariants)
//   'returnQuest' { step, stage, pa? }                   a step of the hidden Return to Sender quest was completed ('policy' |
//                                                        'damaged' | 'ticket' | 'called' | 'collect'). game/returnQuest.js
//   'returnLabel' { labelId, fitted?, pa? }              a return label was issued by a ticked duty, or (fitted) fitted at the
//                                                        Returns Desk's label slot (labelId null = no label)
//   'lostFound'   { itemId, found, total, complete, pa? } a piece of lost property was logged for good (game/lostFound.js;
//                                                        itemId null = the debug shortcut changed the record)
//   'guideEntry'  { entryId, stage, pa? }                a Survival Guide page appeared (stage 1) or gained a paragraph (2 = field
//                                                        notes, 3 = the tip; these carry a PA line). game/guide.js
//   'bossEntranceLead' { id, ids, round, boutIndex, boutTotal, displayBoutTotal, overtime, ambush, fakeoutSeconds, leadSeconds, position }
//                                                        pre-spawn blackout/spotlight build-up (or ambush fakeout) began (game/bossDirector.ts)
//   'bossAmbushHijack' { id, round, position }           broadcast hijack fired mid-lead on a secret Boss Rush ambush round (game/bossDirector.ts)
//   'bossEntranceDone' { zombie, round }                 a boss's Grand Entrance intro pose finished (game/bossDirector.ts)
//   'bossRushOpeningLightUp' { card, cardShown }         Boss Rush stage opening title card & marquee light-up beat (game/createGame.ts)
//   'bossSpawn'   { zombie, round, encore, boutIndex?, boutTotal?, displayBoutTotal?, secretAmbush?, overtime?, duoIds?, spawnedIndex? }
//                                                        a scheduled or debug-summoned boss entered the wave
//   'bossPhase'   { zombie, phase, round }               an encounter mechanic began (Janitor: wetFloor)
//   'bossDefeated' { zombie, round }                     an active boss died through the regular kill path
//   'bossVanished' { zombie, round }                     an active boss disappeared without a kill or an explicit round discard
//   'closingBriefing' { pa }                              once per run, shortly after round 1 is announced: the PA introduces the checklist
//   'closingKeyDrop' { bossId, position, pa }             a boss's checklist key appeared on clear floor
//   'closingKey' { bossId, pa }                           the player took a checklist key
//   'fountainKill' { zombie }                            the Electrified Fountain dealt a killing blow during a pulse
//   'fryerKill'   { zombie }                             the Fryer Blast dealt a killing blow during a pulse
//   'sprinklerKill' { zombie }                           the Fire Sprinklers dealt a killing blow during a pulse
//   'paLureKill'  { zombie }                             the PA System Lure dealt a killing blow on its feedback pop
//   'projectorKill' { zombie }                           Projector Overdrive dealt a killing blow during a pulse or film-burn finale
//   'closingProgress' { line, count, needed }            a closing duty advanced (line is the boss id)
//   'closingLine' { line, done, total, pa? }              a checklist line was checked off; done counts completed lines
//   'closingValidated' { round, pa }                     parking validation paid once; closing time is the next round (never replayed on load)
//   'bossFlash' { zombie, seconds, opacity, dimOpacity } telegraphed phone flash; browser presentation respects Comfort settings
//   Fan actors carry noRewards: all hit/kill payouts, incentive and workshop credit ignore them.
//   'purchase'    { label, cost, kind, id, areaId?, openedDoorIds? }  something was bought; kind 'door' | 'weapon' | 'ammo' |
//                                                        'ammoCache' | 'tier' | 'attachment' | 'wardrobe' | 'fittingRoom' | 'secondChance' | 'workshop' | 'other', id as it was BEFORE
//                                                        the purchase (buying a gun is kind 'weapon'; a fitting room emits the id of the item put on, cost 0)
//                                                        Area purchases also include areaId and openedDoorIds (one charge, many barriers).
//   'areaOpened'  { areaId, doorId, openedDoorIds, first, pa }  once per door purchase (game/doorOpenings.js); first = the area's
//                                                        first opening this run, pa = its welcome then (ifQuiet: dropped if
//                                                        another PA line is up). Never on a load or debug open-all
//   'barrierOpening' { door, doorId, areaId, bought, profile }  each barrier that purchase set rolling; bought = the one paid at,
//                                                        the others are free connections (the light show). profile: config/shutters.ts
//   'barrierOpened'  { door, doorId, areaId, bought, profile, near }  that barrier clunked fully open (near = within the nudge range)
//   'wardrobeChange' { slot, worn, removed }              apparel equipped, item ids (removed is null for an empty slot)
//   'outfitPulse' { id, slot }                            a worn item just did its job (game/outfitRail.js): its tag on the outfit rail swings
//   'wardrobeBuy' { id, pa: { kicker, text } }            an item was bought from a showpiece (game/features/wardrobeFixtures.js): the mall PA reads `pa`
//   'flashSaleSoon'  { kind, id, label, categories, target, seconds, pa: { kicker, text } }  a Flash Sale or Doorbuster teaser began (game/flashSales.js)
//   'flashSaleStart' { kind, id, label, categories, target, discount, seconds, pa }            a Flash Sale or Doorbuster began
//   'flashSaleEnd'   { kind, id, label, reason 'expired' | 'sold' | 'reset' | 'cancelled', pa } it ended ('sold': a Doorbuster's item was bought,
//                                                        its rush is on the way; no banner on 'reset' or 'cancelled')
//   'ritualStart' { gunId, gunName, loaner, restuff, pa }  Build-A-Blaster took a gun (game/features/workshopRitual.js)
//   'ritualStage' { stage, pa }                           the gun reached the next stage of the conveyor
//   'chuteDrop'   {}                                      a zombie fell out of the Returns Chute
//   'ritualKill'  { zombie, kills, quality }              a kill in the room went into the tank
//   'ritualQuality' { quality, pa }                       the gauge reached a new quality
//   'ritualReady' { gunId, kills, quality, reason 'lever' | 'time', pa }  the gun is waiting at the Naming Booth
//   'ritualWaiting' { gunId, pa }                         done, but taking it would replace a gun: it waits at the Naming Booth
//   'ritualCollect' { gunId, build, certificate, pa }     the player took the finished gun (certificate = the Birth Certificate's fields)
//   'buildFired'  { stuffing, heart, weaponId, hit: [zombie] }  a finished build's Heart fired its stuffing (game/features/workshopStuffings.js)
//   'bagDrop'      { id, position, pa }    a bag-carrying zombie dropped a bag with one of Kevin's items in it (game/bagDrops.js; id: a
//                                          product id or 'bubbleWrap')
//   'bagTaken'     { id, pa }              the player walked over it and took the item
//   'clawGrab'    { siteId, stock?, capsules: [{ gunId, capsule, refurbished } | { plush: true } | null] }   GRAB-A-GUN was paid: the capsules in its lanes (game/features/clawMachine.js)
//   'clawDrop'    { lane, gunId, plush, reason 'press' | 'time' }  the claw dropped; gunId = the prize (null: the plush or an empty lane)
//   'clawPrize'   { gunId, refurbished, outcome }        the player took the prize from the chute: outcome 'new' | 'refill' | 'refurbish'
//                                                        (game/features/clawMachine.js takeOutcome); refurbished = the attachment fitted, or null
//   'clawClosed'  { reason 'plush' | 'soldOut', siteId, nextSiteId, pa }   out of service (a plush refunds; nextSiteId: picked at the plush)
//   'clawMoved'   { siteId, area, moved, pa }            reopened at the next 'roundStart' (moved false: restocked where it stood)
//   'sunnyEscape' { fromId, toId, lap }                  the plush climbed out and is walking to the next site (game/features/clawSunny.js)
//   'sunnyArrived' { siteId }                            he climbed into that cabinet (it shakes)
//   'sunnyPopped' { siteId, points? }                    shot or slashed: stuffing everywhere, tickets paid, the next site re-picked
//   'equipmentThrown' { id, pocket, left }               a pocket's item was thrown (game/equipment.js; pocket 'lethal' | 'tactical',
//                                                        left = charges still in it)
//   'equipmentBurst'  { id, position, radius, hit }      a thrown Soda Bomb burst, or a Glitter Bomb opened (damage 0: hit = the
//                                                        zombies it confused); hit = [{ target, damage, killed }]. Equipment
//                                                        damage never emits 'hit' (no +10): its kills pay through 'kill', source 'equipment'
//   'airHornBlast'    { position, radius, pushed }       the Stadium Air Horn sounded where you stand (game/equipment.js; it isn't
//                                                        thrown); pushed = how many zombies it staggered. Presentation (the blast ring)
//   'sentryDeployed'  { position }                       a thrown SPIN-O-MATIC Sentry landed and stood up (game/equipment.js); its kills
//                                                        carry weaponId 'sentry'
//   'sentryExpired'   { position }                       its lifetime ran out and it fell apart (death and Play again just clear it)
//   'challengeProgress' { gunId, skinId, count, needed }  a challenge counter changed (game/challenges.js)
//   'skinUnlocked' { gunId, skinId, shared, pa }                  a skin was earned; PA and HUD toast listen here
//   'challengeLive' { gunId, skinId, value, needed, failed }  a feat's attempt in progress changed (game/challenges.js): value = how it
//                                                        stands (config/skins.ts `track` words it), failed = it was just lost (the
//                                                        challenge tracker strikes it through); the next attempt reports failed false
//   'runReset'    {}                                     after Play again reset everything
//   'runSaved'    { round }                              Save & Quit wrote the slot (game/saveGame.ts); the run ends next (main.js)
//   'runLoaded'   { round }                              a save was loaded: the run resumes at that round's break (horror relights, the PA welcomes you back)
// =============================================================================

import type * as THREE from 'three';
import type { BossEncoreBannerConfig, BossPhasesConfig } from '../config/bosses.ts';
import type {
  MascotTypeConfig,
  ZombieBannerConfig,
  ZombieSoundConfig,
  ZombieSoundsConfig,
  ZombieTheftConfig,
  ZombieTheftPaConfig,
} from '../config/zombies.ts';
import type { ZombieControlHook, ZombieSoundContext, ZombieUpdateContext } from '../zombies/zombie.ts';
import type { WorkshopBuildConfig, WorkshopQualityConfig, WorkshopStageConfig } from '../config/workshop.ts';

/** Minimal structural shape for a horizontal 2D vector (knockback, attack direction, XZ position). */
export interface Vec2XZ {
  x: number;
  z: number;
}

/** PA announcement object passed through gameplay events to `game/announcer.ts`. */
export interface PaAnnouncement {
  kicker?: string;
  text: string;
  priority?: number;
  ifQuiet?: boolean;
  keep?: boolean;
  flavor?: boolean;
  replace?: boolean;
  archiveOnly?: boolean;
}

/** Structural shape for a shootable / zombie actor passed in event payloads. */
export interface ZombieLike {
  position: THREE.Vector3;
  isAlive: boolean;
  health?: number;
  maxHealth?: number;
  noRewards?: boolean;
  killedByWeaponId?: string | null;
  woundedBy?: ReadonlySet<string>;
  model?: { root: THREE.Object3D; hasBag?: boolean };
  type?: {
    id?: string;
    name?: string;
    title?: string;
    variant?: string;
    boss?: boolean;
    eldritch?: boolean;
    height?: number;
    guaranteedDrop?: boolean;
    gold?: boolean;
    reward?: string;
    sounds?: ZombieSoundsConfig;
    introBanner?: ZombieBannerConfig;
    defeatBanner?: ZombieBannerConfig;
    encoreBanner?: BossEncoreBannerConfig;
    introSound?: string;
    phases?: BossPhasesConfig;
    mascot?: MascotTypeConfig;
    pa?: ZombieTheftPaConfig;
    theft?: ZombieTheftConfig;
    theftSounds?: { theft?: string; recovered?: string; escaped?: string };
  } | null;
  // The Barcode Scanner's mark (game/rungUp.ts) and the Shoplifter's getaway (game/shoplifting.ts).
  applyRungUp?(seconds: number, multiplier: number): boolean;
  rungUpTimer?: number;
  rungUpBonus?: number;
  loot?: number;
  fleeTimer?: number;
  fleeSoundTimer?: number;
  removed?: boolean;
  slowFraction?: number;
  staggerTimer?: number;
  state?: string | null;
  setState?(state: string): void;
  walkToward?(dirX: number, dirZ: number, speed: number, dt: number, ctx: Pick<ZombieUpdateContext, 'colliders'>): void;
  playSound?(sound: ZombieSoundConfig | null | undefined, ctx: ZombieSoundContext): void;
  control?: ZombieControlHook | null;
}

/** Structural shape for a map door / barrier passed in door-opening events. */
export interface DoorLike {
  id: string;
  position: THREE.Vector3;
  opensZones?: readonly string[];
  barrier?: {
    isOpen?: boolean;
    state?: string;
    finish?: { profile?: string };
    [key: string]: unknown;
  };
}

/** Immutable run summary snapshot emitted on `runWon` and `runEnd`. */
export interface RunSummaryLike {
  round: number;
  kills: number;
  headshotKills?: number;
  meleeKills?: number;
  shotsFired?: number;
  shotsHit?: number;
  accuracy?: number;
  pointsEarned?: number;
  pointsSpent?: number;
  won?: boolean;
  assisted?: boolean;
  mode?: string;
  closingMode?: string;
  [key: string]: unknown;
}

/** Individual target hit inside a `shot` payload. */
export interface ShotHit {
  target: ZombieLike;
  part: string;
  point?: THREE.Vector3;
  normal?: THREE.Vector3;
  distance?: number;
  killed?: boolean;
  interrupted?: boolean;
}

export interface ShotEvent {
  weaponId?: string;
  magazineLeft?: number;
  origin?: THREE.Vector3;
  end?: THREE.Vector3;
  endNormal?: THREE.Vector3 | null;
  point?: THREE.Vector3 | null;
  normal?: THREE.Vector3 | null;
  distance?: number;
  target?: ZombieLike | null;
  part?: string | null;
  hits: ShotHit[];
  worldHit?: boolean | object | null;
  cone?: boolean;
  projectile?: boolean;
  blast?: boolean;
}

export interface ProjectileImpactEvent {
  weaponId: string;
  magazineLeft: number;
  target: ZombieLike | null;
  part: string | null;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  first: boolean;
  end: boolean;
}

export interface WarrantyClaimEvent {
  weaponId: string;
  round: number;
  pa: PaAnnouncement;
}

export interface RungUpEvent {
  zombie: ZombieLike;
  seconds: number;
}

export interface RungUpKillEvent {
  zombie: ZombieLike;
  points: number;
}

export interface ShoplifterEvent {
  zombie: ZombieLike;
  points: number;
}

export interface ShoplifterEscapedEvent {
  zombie: ZombieLike;
  points: number;
  position: THREE.Vector3;
}

export interface ReloadEvent {
  weaponId: string;
}

export interface HitEvent {
  target: ZombieLike;
  killed: boolean;
  headshot: boolean;
  melee: boolean;
  weaponId?: string | null;
}

export interface FirstWoundInfo {
  weaponId: string | null;
  seconds: number;
  source?: string | null;
}

export interface KillEvent {
  zombie: ZombieLike;
  headshot: boolean;
  melee: boolean;
  source?: string | null;
  weaponId?: string | null;
  distance?: number | null;
  bounces?: number | null;
  projectile?: number | string | null;
  firstWound?: FirstWoundInfo | null;
  woundedBy?: string[];
}

export interface MascotHeadPopEvent {
  zombie: ZombieLike;
  headshot: boolean;
  source: string | null;
  again: boolean;
}

export interface MascotZombieEvent {
  zombie: ZombieLike;
}

export interface MascotPopBlastEvent {
  zombie: ZombieLike;
  position: THREE.Vector3;
  butter: boolean;
  butterSeconds: number;
  flung: number;
}

export interface PlayerHitEvent {
  damage: number;
  zombie: ZombieLike | null;
  knockback?: Vec2XZ | null;
  attackerPosition?: Vec2XZ | THREE.Vector3 | null;
  hitDirection?: Vec2XZ | null;
  source?: string;
}

export interface PlayerFallEvent {
  drop: number;
  damage: number;
}

export interface GunBlastHit {
  target: ZombieLike;
  part: string;
  killed: boolean;
  distance: number;
}

export interface GunBlastEvent {
  weaponId: string;
  position: THREE.Vector3;
  radius: number;
  hits: GunBlastHit[];
  selfDamage: number;
  magazineLeft: number;
}

export interface ArmourHitEvent {
  absorbed: number;
  layers: number;
  popped: number | boolean;
}

export interface KioskStockEvent {
  siteId: string;
  stock: string[];
  pick: string | null;
  pa: PaAnnouncement | null;
}

export interface KioskMovedEvent {
  siteId: string;
  area: string;
  moved: boolean;
}

export type KioskHawkKind = 'lines' | 'duck' | 'back';

export interface KioskHawkEvent {
  siteId: string;
  kind: KioskHawkKind;
  line: string;
}

export type SecondChanceStatus = 'held' | 'used' | 'available';

export interface SecondChanceEvent {
  status: SecondChanceStatus;
}

export type RunWonReason = 'closingTime' | 'bossRush' | (string & {});

export interface RunWonEvent {
  summary: Readonly<RunSummaryLike>;
  reason?: RunWonReason;
}

export interface RunEndEvent {
  summary: Readonly<RunSummaryLike>;
  previousSummary?: Readonly<RunSummaryLike> | null;
}

export interface RoundEvent {
  round: number;
}

export interface PowerUpMeterEvent {
  progress: number;
  round: number;
  unlocked: boolean;
  available: boolean;
  capped: boolean;
  nearFull: boolean;
  dropped: number;
  maxPerRound: number;
  silent?: boolean;
}

export interface PowerUpDropEvent {
  id: string;
  position: THREE.Vector3;
  seconds: number;
}

export interface PowerUpCollectEvent {
  id: string;
  name: string;
  pa: PaAnnouncement;
  sound?: string;
}

export interface IncentiveDiscoveredEvent {
  id: string;
  name: string;
  icon: string;
  tier: string;
  found: number;
  total: number;
}

export interface PowerUpStartEvent {
  id: string;
  position: THREE.Vector3;
  remaining: number;
  elapsed?: number;
  charges?: number;
  radius?: number;
  bossReward?: boolean;
  modifiers?: Record<string, number>;
  healing?: number;
  targets?: ZombieLike[];
  [key: string]: unknown;
}

export interface PowerUpEndEvent {
  id: string;
  reason: string;
}

export interface IncentiveCompleteEvent {
  id: string;
  text: string;
}

export interface IncentiveBurstEvent {
  position: THREE.Vector3;
  radius: number;
  color: number;
}

export interface ClearanceDetonatedEvent {
  position: THREE.Vector3;
  area: string | null;
  radius: number | null;
  kills: number;
  bossesHit: number;
  positions: THREE.Vector3[];
  flatBonus: number;
}

export interface PowerUpExpireEvent {
  id: string;
  pointsInstead?: number;
}

export interface ClockInEvent {
  round: number;
  skipped: number;
}

export interface WaveEndingEvent {
  round: number;
  remaining: number;
}

export interface StragglersEvent {
  round: number;
  zombies: ZombieLike[];
  firstTime: boolean;
}

export type StragglersClearReason = 'roundEnd' | 'disabled' | 'bossOnly' | 'reset' | 'over' | (string & {});

export interface StragglersClearedEvent {
  round: number;
  reason: StragglersClearReason;
}

export type RoundDiscardReason = 'debug' | 'overtime' | (string & {});

export interface RoundDiscardEvent {
  reason: RoundDiscardReason;
}

export interface TypeIntroEvent {
  typeId: string;
  zombie: ZombieLike;
}

export interface MascotVariantIntroEvent {
  variant: string;
  zombie: ZombieLike;
}

export type ReturnQuestStep = 'policy' | 'damaged' | 'ticket' | 'called' | 'collect';

export interface ReturnQuestEvent {
  step: ReturnQuestStep;
  stage: string;
  pa?: PaAnnouncement;
}

export interface ReturnLabelEvent {
  labelId: string | null;
  fitted?: boolean;
  pa?: PaAnnouncement;
}

export interface LostFoundEvent {
  itemId: string | null;
  found: number;
  total: number;
  complete: boolean;
  pa?: PaAnnouncement;
}

export interface GuideEntryEvent {
  entryId: string;
  stage: number;
  pa?: PaAnnouncement;
}

export interface BossEntranceLeadEvent {
  id: string;
  ids: string[];
  round: number;
  boutIndex: number;
  boutTotal: number;
  displayBoutTotal: number;
  overtime: boolean;
  ambush: boolean;
  fakeoutSeconds: number;
  leadSeconds: number;
  position: THREE.Vector3 | null;
}

export interface BossAmbushHijackEvent {
  id: string | null;
  round: number;
  position: THREE.Vector3 | null;
}

export interface BossEntranceDoneEvent {
  zombie: ZombieLike;
  round: number;
}

export interface BossRushOpeningLightUpEvent {
  card: Record<string, unknown> | null;
  cardShown: boolean;
}

export interface BossSpawnEvent {
  zombie: ZombieLike;
  round: number;
  encore: boolean;
  boutIndex?: number;
  boutTotal?: number;
  displayBoutTotal?: number;
  secretAmbush?: boolean;
  overtime?: boolean;
  duoIds?: string[] | null;
  spawnedIndex?: number;
}

export interface BossPhaseEvent {
  zombie: ZombieLike;
  phase: string;
  round: number;
}

export interface BossEncounterEvent {
  zombie: ZombieLike;
  round: number;
}

export interface ClosingBriefingEvent {
  pa: PaAnnouncement;
}

export interface ClosingKeyDropEvent {
  bossId: string;
  position: THREE.Vector3;
  pa: PaAnnouncement;
}

export interface ClosingKeyEvent {
  bossId: string;
  pa: PaAnnouncement;
}

export interface HazardKillEvent {
  zombie: ZombieLike;
}

export interface ClosingProgressEvent {
  line: string;
  count: number;
  needed: number;
}

export interface ClosingLineEvent {
  line: string;
  done: number;
  total: number;
  pa?: PaAnnouncement;
}

export interface ClosingValidatedEvent {
  round: number;
  pa: PaAnnouncement;
}

export interface BossFlashEvent {
  zombie: ZombieLike;
  seconds: number;
  opacity: number;
  dimOpacity: number;
  [key: string]: unknown;
}

export type PurchaseKind =
  | 'door'
  | 'weapon'
  | 'ammo'
  | 'ammoCache'
  | 'tier'
  | 'attachment'
  | 'wardrobe'
  | 'fittingRoom'
  | 'secondChance'
  | 'workshop'
  | 'closing'
  | 'kiosk'
  | 'claw'
  | 'hazard'
  | 'other'
  | (string & {});

export interface PurchaseEvent {
  label: string;
  cost: number;
  kind: PurchaseKind;
  id: string | null;
  areaId?: string;
  openedDoorIds?: string[];
}

export interface AreaOpenedEvent {
  areaId: string | null;
  doorId: string | null;
  openedDoorIds: (string | null)[];
  first: boolean;
  pa: PaAnnouncement | null;
}

export interface BarrierOpeningEvent {
  door: DoorLike;
  doorId: string;
  areaId: string | null;
  bought: boolean;
  profile: string;
}

export interface BarrierOpenedEvent extends BarrierOpeningEvent {
  near: boolean;
}

export interface WardrobeChangeEvent {
  slot: string;
  worn: string | null;
  removed: string | null;
}

export interface OutfitPulseEvent {
  id: string;
  slot: string;
}

export interface WardrobeBuyEvent {
  id: string;
  pa: PaAnnouncement;
}

export type FlashSaleKind = 'category' | 'doorbuster';
export type FlashSaleEndReason = 'expired' | 'sold' | 'reset' | 'cancelled';

export interface FlashSaleTarget {
  category: string;
  id: string;
  itemLabel?: string;
  zoneLabel?: string;
  [key: string]: unknown;
}

export interface FlashSaleSoonEvent {
  kind: FlashSaleKind;
  id: string;
  label: string;
  categories: string[];
  target: FlashSaleTarget | null;
  seconds: number;
  pa: PaAnnouncement | null;
}

export interface FlashSaleStartEvent {
  kind: FlashSaleKind;
  id: string;
  label: string;
  categories: string[];
  target: FlashSaleTarget | null;
  discount: number;
  seconds: number;
  pa: PaAnnouncement | null;
}

export interface FlashSaleEndEvent {
  kind: FlashSaleKind;
  id: string;
  label: string;
  reason: FlashSaleEndReason;
  pa: PaAnnouncement | null;
}

export type RitualStageInfo = WorkshopStageConfig;

export type RitualQualityInfo = WorkshopQualityConfig;

export type RitualBuildInfo = WorkshopBuildConfig & Required<Pick<WorkshopBuildConfig, 'name' | 'kills' | 'confirmed'>>;

export interface RitualCertificateInfo {
  name: string;
  gunName: string;
  combo: string;
  stuffing: string;
  heart: string;
  quality: string;
  kills: number;
  round: number;
  remark: string;
  note: string;
}

export interface RitualStartEvent {
  gunId: string;
  gunName: string;
  loaner: boolean;
  restuff: boolean;
  pa: PaAnnouncement;
}

export interface RitualStageEvent {
  stage: RitualStageInfo;
  pa: PaAnnouncement;
}

export interface RitualKillEvent {
  zombie: ZombieLike;
  kills: number;
  quality: RitualQualityInfo;
}

export interface RitualQualityEvent {
  quality: RitualQualityInfo;
  pa: PaAnnouncement;
}

export interface RitualReadyEvent {
  gunId: string;
  kills: number;
  quality: RitualQualityInfo;
  reason: 'lever' | 'time';
  pa: PaAnnouncement;
}

export interface RitualWaitingEvent {
  gunId: string;
  pa: PaAnnouncement;
}

export interface RitualCollectEvent {
  gunId: string;
  build: RitualBuildInfo;
  certificate: RitualCertificateInfo;
  pa: PaAnnouncement;
}

export interface BuildFiredEvent {
  stuffing: string;
  heart: string;
  weaponId: string;
  hit: ZombieLike[];
}

export interface BagDropEvent {
  id: string;
  position: THREE.Vector3;
  pa: PaAnnouncement;
}

export interface BagTakenEvent {
  id: string;
  pa: PaAnnouncement;
}

export type ClawCapsuleEntry =
  | { plush: true }
  | { gunId: string; capsule: string; refurbished?: string | null }
  | null;

export interface ClawGrabEvent {
  siteId: string;
  stock?: number;
  capsules: ClawCapsuleEntry[];
}

export interface ClawDropEvent {
  lane: number;
  gunId: string | null;
  plush: boolean;
  reason: 'press' | 'time';
}

export interface ClawPrizeEvent {
  gunId: string;
  refurbished: string | null;
  outcome: 'new' | 'refill' | 'refurbish';
}

export interface ClawClosedEvent {
  reason: 'plush' | 'soldOut';
  siteId: string;
  nextSiteId: string | null;
  pa: PaAnnouncement;
}

export interface ClawMovedEvent {
  siteId: string;
  area: string;
  moved: boolean;
  pa: PaAnnouncement;
}

export interface SunnyEscapeEvent {
  fromId: string;
  toId: string;
  lap: boolean;
}

export interface SunnySiteEvent {
  siteId: string;
}

export interface SunnyPoppedEvent {
  siteId: string;
  points?: number;
}

export interface EquipmentThrownEvent {
  id: string;
  pocket: 'lethal' | 'tactical';
  left: number;
}

export interface EquipmentBurstHit {
  target: ZombieLike;
  damage: number;
  killed: boolean;
}

export interface EquipmentBurstEvent {
  id: string;
  position: THREE.Vector3;
  radius: number;
  hit: EquipmentBurstHit[];
}

export interface AirHornBlastEvent {
  position: THREE.Vector3;
  radius: number;
  pushed: number;
}

export interface SentryPositionEvent {
  position: THREE.Vector3;
}

export interface ChallengeProgressEvent {
  gunId: string;
  skinId: string;
  count: number;
  needed: number;
}

export interface SkinUnlockedEvent {
  gunId: string;
  skinId: string;
  shared: boolean;
  pa: PaAnnouncement;
}

export interface ChallengeLiveEvent {
  gunId: string;
  skinId: string;
  value: number;
  needed: number;
  failed: boolean;
}

/** Complete map of every Sunset Galleria gameplay event name to its payload type (`void` = no payload). */
export interface GameEventMap {
  shot: ShotEvent;
  projectileImpact: ProjectileImpactEvent;
  warrantyClaim: WarrantyClaimEvent;
  rungUp: RungUpEvent;
  rungUpKill: RungUpKillEvent;
  shoplifterTheft: ShoplifterEvent;
  shoplifterRecovered: ShoplifterEvent;
  shoplifterEscaped: ShoplifterEscapedEvent;
  reload: ReloadEvent;
  hit: HitEvent;
  kill: KillEvent;
  mascotHeadPop: MascotHeadPopEvent;
  mascotReclaim: MascotZombieEvent;
  mascotPopBlast: MascotPopBlastEvent;
  mascotGold: MascotZombieEvent;
  playerHit: PlayerHitEvent;
  playerFall: PlayerFallEvent;
  gunBlast: GunBlastEvent;
  armourHit: ArmourHitEvent;
  kioskStock: KioskStockEvent;
  kioskMoved: KioskMovedEvent;
  kioskHawk: KioskHawkEvent;
  regenStart: void;
  secondChance: SecondChanceEvent;
  playerDeath: void;
  escapeVanStart: void;
  runWon: RunWonEvent;
  overtimeStart: RoundEvent;
  runEnd: RunEndEvent;
  powerUpMeter: PowerUpMeterEvent;
  powerUpDrop: PowerUpDropEvent;
  powerUpCollect: PowerUpCollectEvent;
  incentiveDiscovered: IncentiveDiscoveredEvent;
  powerUpStart: PowerUpStartEvent;
  powerUpEnd: PowerUpEndEvent;
  incentiveComplete: IncentiveCompleteEvent;
  incentiveBurst: IncentiveBurstEvent;
  clearanceDetonated: ClearanceDetonatedEvent;
  powerUpExpire: PowerUpExpireEvent;
  roundStart: RoundEvent;
  clockIn: ClockInEvent;
  waveEnding: WaveEndingEvent;
  stragglers: StragglersEvent;
  stragglersCleared: StragglersClearedEvent;
  roundDiscard: RoundDiscardEvent;
  typeIntro: TypeIntroEvent;
  mascotVariantIntro: MascotVariantIntroEvent;
  returnQuest: ReturnQuestEvent;
  returnLabel: ReturnLabelEvent;
  lostFound: LostFoundEvent;
  guideEntry: GuideEntryEvent;
  bossEntranceLead: BossEntranceLeadEvent;
  bossAmbushHijack: BossAmbushHijackEvent;
  bossEntranceDone: BossEntranceDoneEvent;
  bossRushOpeningLightUp: BossRushOpeningLightUpEvent;
  bossSpawn: BossSpawnEvent;
  bossPhase: BossPhaseEvent;
  bossDefeated: BossEncounterEvent;
  bossVanished: BossEncounterEvent;
  closingBriefing: ClosingBriefingEvent;
  closingKeyDrop: ClosingKeyDropEvent;
  closingKey: ClosingKeyEvent;
  fountainKill: HazardKillEvent;
  fryerKill: HazardKillEvent;
  sprinklerKill: HazardKillEvent;
  paLureKill: HazardKillEvent;
  projectorKill: HazardKillEvent;
  closingProgress: ClosingProgressEvent;
  closingLine: ClosingLineEvent;
  closingValidated: ClosingValidatedEvent;
  bossFlash: BossFlashEvent;
  purchase: PurchaseEvent;
  areaOpened: AreaOpenedEvent;
  barrierOpening: BarrierOpeningEvent;
  barrierOpened: BarrierOpenedEvent;
  wardrobeChange: WardrobeChangeEvent;
  outfitPulse: OutfitPulseEvent;
  wardrobeBuy: WardrobeBuyEvent;
  flashSaleSoon: FlashSaleSoonEvent;
  flashSaleStart: FlashSaleStartEvent;
  flashSaleEnd: FlashSaleEndEvent;
  ritualStart: RitualStartEvent;
  ritualStage: RitualStageEvent;
  chuteDrop: void;
  ritualKill: RitualKillEvent;
  ritualQuality: RitualQualityEvent;
  ritualReady: RitualReadyEvent;
  ritualWaiting: RitualWaitingEvent;
  ritualCollect: RitualCollectEvent;
  buildFired: BuildFiredEvent;
  bagDrop: BagDropEvent;
  bagTaken: BagTakenEvent;
  clawGrab: ClawGrabEvent;
  clawDrop: ClawDropEvent;
  clawPrize: ClawPrizeEvent;
  clawClosed: ClawClosedEvent;
  clawMoved: ClawMovedEvent;
  sunnyEscape: SunnyEscapeEvent;
  sunnyArrived: SunnySiteEvent;
  sunnyPopped: SunnyPoppedEvent;
  equipmentThrown: EquipmentThrownEvent;
  equipmentBurst: EquipmentBurstEvent;
  airHornBlast: AirHornBlastEvent;
  sentryDeployed: SentryPositionEvent;
  sentryExpired: SentryPositionEvent;
  challengeProgress: ChallengeProgressEvent;
  skinUnlocked: SkinUnlockedEvent;
  challengeLive: ChallengeLiveEvent;
  runReset: void;
  runSaved: RoundEvent;
  runLoaded: RoundEvent;
}

export type GameEventName = keyof GameEventMap;

/** Named execution-order buckets for `events.on(event, fn, { order })` (ascending; lower runs first). */
export const EVENT_ORDER = {
  /** Pre-PA sound cues and state updates that must run before announcer listeners. */
  PRE_PA: -20,
  /** Early PA lines that must queue before default-order listeners emit follow-up events. */
  PA_EARLY: -10,
  /** Default order for listeners registered without an explicit `order`. */
  DEFAULT: 0,
  /** Post-PA presentation and secondary announcer listeners that run after default-order listeners. */
  POST_PA: 10,
} as const;

/** Optional configuration for `EventBus.on`. */
export interface EventListenerOptions {
  /** Execution order relative to other listeners for the same event (lower runs first; default `0`). Equal orders preserve insertion order. */
  order?: number;
}

/** Synchronous gameplay event bus returned by `createEvents()`. */
export interface EventBus<Events extends object = GameEventMap> {
  on<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void, options?: EventListenerOptions): () => void;

  emit<K extends keyof Events>(
    event: K,
    ...args: Events[K] extends void ? [payload?: Record<string, never>] : [payload: Events[K]]
  ): void;

  /** How many listeners an event has (for tests / debugging). */
  count(event: keyof Events | (string & {})): number;
}

type AnyListener = (payload: any) => void;

interface ListenerEntry {
  fn: AnyListener;
  order: number;
}

export function createEvents<Events extends object = GameEventMap>(): EventBus<Events> {
  const listeners = new Map<PropertyKey, ListenerEntry[]>(); // name -> sorted [{ fn, order }]

  function on<K extends keyof Events>(
    event: K,
    fn: (payload: Events[K]) => void,
    options?: EventListenerOptions,
  ): () => void {
    const order = options?.order ?? EVENT_ORDER.DEFAULT;
    let list = listeners.get(event);
    if (!list) {
      list = [];
      listeners.set(event, list);
    }
    const entry: ListenerEntry = { fn, order };
    const insertAt = list.findIndex((existing) => existing.order > order);
    if (insertAt === -1) list.push(entry);
    else list.splice(insertAt, 0, entry);
    return () => {
      const current = listeners.get(event);
      if (!current) return;
      const i = current.indexOf(entry);
      if (i !== -1) current.splice(i, 1);
    };
  }

  function emit<K extends keyof Events>(
    event: K,
    ...args: Events[K] extends void ? [payload?: Record<string, never>] : [payload: Events[K]]
  ): void {
    const list = listeners.get(event);
    if (!list) return;
    const payload = args.length > 0 && args[0] !== undefined ? args[0] : {};
    // A copy, so a listener that unsubscribes (or subscribes) mid-emit doesn't skip anyone.
    for (const entry of [...list]) entry.fn(payload);
  }

  /** How many listeners an event has (for tests / debugging). */
  function count(name: keyof Events | (string & {})): number {
    return listeners.get(name)?.length ?? 0;
  }

  return { on, emit, count };
}
