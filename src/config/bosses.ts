import { zombieTypes } from './zombies.ts';
import type {
  ZombieAttackConfig,
  ZombieBannerConfig,
  ZombieCartAnimationConfig,
  ZombieCartConfig,
  ZombieChargeConfig,
  ZombieSoundsConfig,
  ZombieTypeConfig,
  ZombieTypeId,
} from './zombies.ts';
import { influencerLook } from './influencerLook.js';
import { lastCustomerLook } from './lastCustomerLook.js';

export type BossId = 'janitor' | 'guard' | 'manager' | 'influencer' | 'lastCustomer' | 'anchorTenant';

export type BossVoucherId = 'discountCode' | 'masterKey' | 'signedApproval';

export type BossRewardId = BossVoucherId | 'spillCleanup';

export interface BossPaLine {
  kicker: string;
  text: string;
}

export interface BossEncoreBannerConfig {
  kicker: string;
  lines: string[];
}

export interface BossComfortConfig {
  dimPhoneFlash: boolean;
}

export interface BossSpectacleDeathConfig {
  count: number;
  speed: number;
  size: number;
  colors: number[];
}

export interface BossSpectaclePoseConfig {
  pointingArm: number;
  pointingElbow: number;
  radioArm: number;
  radioElbow: number;
}

export interface BossSpectacleConfig {
  death: BossSpectacleDeathConfig;
  pose: BossSpectaclePoseConfig;
}

export interface BossEncoresConfig {
  fromRound: number;
  everyRounds: number;
}

export interface BossTimingConfig {
  waveFraction: number;
  retrySeconds: number;
  introPriority: number;
  encores: BossEncoresConfig;
}

export interface BossVoucherConfig {
  name: string;
  category?: string;
  ids?: string[];
  fraction: number;
  maxSaving?: number;
  excludedCategories?: string[];
  pointsInstead: number;
  color: number;
  icon: string;
  sound: string;
  pa: BossPaLine;
}

export type BossVouchersConfig = Record<BossVoucherId, BossVoucherConfig>;

export interface BossEnrageConfig {
  threshold: number;
  speedMultiplier: number;
  cooldownRate: number;
  windupMultiplier?: number | null;
  minWindupSeconds?: number;
  localPhaseShift?: boolean;
  phaseShiftSeconds?: number;
  followerRateMultiplier?: number;
  relocateMultiplier?: number;
  colors: number[];
}

export interface BossPhasesConfig {
  [phase: string]: ZombieBannerConfig;
}

export interface BossBaseConfig extends ZombieTypeConfig {
  id: BossId;
  boss: true;
  name: string;
  title: string;
  barNotice: string | null;
  barSymbol?: string;
  firstRounds?: number[];
  healthMultiplier: number;
  bossRushHealthScale?: number;
  slowStrength: number;
  encore?: boolean;
  eldritch?: boolean;
  reward?: BossRewardId;
  introBanner: ZombieBannerConfig;
  encoreBanner?: BossEncoreBannerConfig;
  introSound: string;
  defeatBanner: ZombieBannerConfig;
  enrage: BossEnrageConfig;
  phases: BossPhasesConfig;
  spawnMarker?: string;
}

export interface BossFilmingConfig {
  minRange: number;
  maxRange: number;
  preferredRange: number;
  relocateSeconds: number;
  minRelocate: number;
  arriveMeters: number;
  floorTolerance: number;
  lookAhead: number;
  sightHeight: number;
  upperMinY: number;
  upperBonus: number;
}

export interface BossFollowersConfig {
  perSecond: number;
  hit: number;
  headshot: number;
  hitPauseSeconds: number;
  maxFansForGain: number;
  thresholds: number[];
  viral: number;
  resetTo: number;
}

export interface BossFansConfig {
  type: string;
  healthFraction: number;
  perThreshold: number;
  viralCount: number;
  maxPending: number;
  leaveSeconds: number;
}

export interface BossFlashConfig {
  range: number;
  windupSeconds: number;
  cooldownSeconds: number;
  seconds: number;
  opacity: number;
  dimOpacity: number;
  gazeDotThreshold: number;
  caughtFanCount: number;
}

export interface BossDronesConfig {
  maxActive: number;
  maxActiveEnraged: number;
  initialDelaySeconds: number;
  respawnSeconds: number;
  healthFraction: number;
  orbitRadius: number;
  orbitHeight: number;
  orbitSpeed: number;
  bobAmplitude: number;
  bobSpeed: number;
  hitboxHalfExtent: number;
  followerPerSecond: number;
  bodyDamageMultiplier: number;
  feedDropChunkFraction: number;
  staggerSeconds: number;
  exposedDamageMultiplier: number;
  spotlightColor: number;
  rimColor: number;
  burstColors: number[];
}

export interface BossTrailConfig {
  intervalSeconds: number;
  lifeSeconds: number;
  maxSegments: number;
  minSpeed: number;
}

export interface InfluencerBossConfig extends BossBaseConfig {
  id: 'influencer';
  walkAnimation: ZombieTypeConfig['walkAnimation'];
  enrage: BossEnrageConfig & {
    followerRateMultiplier: number;
    relocateMultiplier: number;
  };
  filming: BossFilmingConfig;
  followers: BossFollowersConfig;
  fans: BossFansConfig;
  flash: BossFlashConfig;
  drones: BossDronesConfig;
  trail: BossTrailConfig;
  introBanner: ZombieBannerConfig;
  encoreBanner: BossEncoreBannerConfig;
  reward: 'discountCode';
  appearance: typeof influencerLook;
}

export interface BossInterruptConfig {
  healthFraction: number;
  chunkFraction: number;
  stunSeconds: number;
  damageMultiplier: number;
  hitboxSize: number[];
  hitboxOffset: number[];
  burstColors: number[];
}

export interface GuardTaserSlowConfig {
  seconds: number;
  speed: number;
}

export interface GuardTaserShotConfig {
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  windupSeconds: number;
  minRange: number;
  maxRange: number;
  speed: number;
  hitRadius: number;
  maxSeconds: number;
  damage: number;
  color: number;
  coreColor: number;
  interrupt: BossInterruptConfig;
}

export interface GuardLockdownPylonConfig {
  healthFraction: number;
  height: number;
  width: number;
  depth: number;
  pulseRadius: number;
}

export interface GuardLockdownConfig {
  thresholds: number[];
  alarmSeconds: number;
  seconds: number;
  arenaSeconds: number;
  headshots: number;
  backup: number;
  arenaBackup: number;
  backupType: ZombieTypeId;
  chargeCooldownScale: number;
  bodyDamageMultiplier: number;
  sabotageChunkFraction: number;
  sabotageStunSeconds: number;
  radioHitboxSize: number[];
  radioHitboxOffset: number[];
  pylon: GuardLockdownPylonConfig;
}

export interface BossSoundCueSetConfig {
  telegraph?: { name: string; maxDistance?: number; profile?: string };
  [slot: string]: { name: string; maxDistance?: number; profile?: string } | undefined;
}

export interface GuardBossConfig extends BossBaseConfig {
  id: 'guard';
  attack: ZombieAttackConfig;
  charge: ZombieChargeConfig;
  taserSlow: GuardTaserSlowConfig;
  taserShot: GuardTaserShotConfig;
  sounds: BossSoundCueSetConfig;
  lockdown: GuardLockdownConfig;
  hatPop: { headshots: number };
  encoreBanner: BossEncoreBannerConfig;
  reward: 'masterKey';
}

export interface ManagerReportConfig {
  interval: number;
  radius: number;
  maxTargets: number;
  seconds: number;
  speed: number;
}

export interface ManagerWhiteboardCoverConfig {
  frontDistance: number;
  frontalCos: number;
  frontalBodyMultiplier: number;
  hingeHealthFraction: number;
  hingeHitboxSize: number[];
  shatterChunkFraction: number;
  stunDamageMultiplier: number;
  demoralizeSeconds: number;
  demoralizeSlowFraction: number;
  demoralizeStunSeconds: number;
}

export interface ManagerMeetingConfig {
  thresholds: number[];
  seconds: number;
  radius: number;
  damageTaken: number;
  cancelFraction: number;
  stunSeconds: number;
  buffSeconds: number;
  speed: number;
  damage: number;
  arenaInterns: number;
  internSpeed: number;
  internBuffSeconds: number;
  whiteboardCover: ManagerWhiteboardCoverConfig;
}

export interface ManagerTetherConfig {
  maxMarked: number;
  seconds: number;
  armorBodyMultiplier: number;
  killChunkFraction: number;
  shockSeconds: number;
  clipboardOffset: number[];
}

export interface ManagerMemoVolleyConfig {
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  windupSeconds: number;
  count: number;
  enragedCount: number;
  spreadRadians: number;
  speed: number;
  hitRadius: number;
  maxSeconds: number;
  damage: number;
  minRange: number;
  maxRange: number;
}

export interface ManagerBossConfig extends BossBaseConfig {
  id: 'manager';
  attack: ZombieAttackConfig;
  encoreBanner: BossEncoreBannerConfig;
  reward: 'signedApproval';
  report: ManagerReportConfig;
  meeting: ManagerMeetingConfig;
  tether: ManagerTetherConfig;
  memoVolley: ManagerMemoVolleyConfig;
}

export interface JanitorGuardConfig {
  frontalCos: number;
  bodyMultiplier: number;
  splashColors: number[];
}

export interface JanitorTankConfig {
  healthFraction: number;
  weakpointMultiplier: number;
  ruptureChunkFraction: number;
  ruptureStaggerSeconds: number;
  ruptureSpawnsSlick: boolean;
  refillSeconds: number;
  size: number[];
  offset: number[];
  burstColors: number[];
  burstCount: number;
}

export interface JanitorRushConfig {
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  retrySeconds: number;
  minRange: number;
  maxRange: number;
  trackSeconds: number;
  firstTrackSeconds: number;
  trackTurnRate: number;
  lockSeconds: number;
  firstLockSeconds: number;
  maxLockSeconds: number;
  speed: number;
  overshootMeters: number;
  maxTravelMeters: number;
  mopReach: number;
  halfWidth: number;
  damage: number;
  skidMaxSeconds: number;
  skidMaxMeters: number;
  dryRecoverSeconds: number;
  abortRecoverSeconds: number;
  downFallSeconds: number;
  downStableSeconds: number;
  downGetUpSeconds: number;
  downDamageMultiplier: number;
  slipCrashFraction: number;
  reactionAllowanceSeconds: number;
  accelMarginSeconds: number;
  escapeMargin: number;
  floorTolerance: number;
  trackColor: number;
  lockedColor: number;
  borderColor: number;
  skidColor: number;
  safeExitColor: number;
}

export interface JanitorSweepConfig {
  windupSeconds: number;
  lockFinalSeconds: number;
  activeSeconds: number;
  recoverSeconds: number;
  cooldownSeconds: number;
  startRange: number;
  reach: number;
  arcDegrees: number;
  damage: number;
  floorTolerance: number;
  trackColor: number;
  lockedColor: number;
}

export interface JanitorWetFloorConfig {
  maxPatches: number;
  phase2MaxPatches: number;
  seconds: number;
  pinAllowanceSeconds: number;
  speedFraction: number;
  radius: number;
  minRadius: number;
  radiusStep: number;
  coneHeight: number;
  floorTolerance: number;
  clearanceHeight: number;
  surfaceOffset: number;
  color: number;
  rim: number;
  outerRim: number;
  opacity: number;
  rimOpacity: number;
  rimWidth: number;
  segments: number;
}

export interface JanitorBucketTossConfig {
  windupSeconds: number;
  firstWindupSeconds: number;
  flightSeconds: number;
  followThroughSeconds: number;
  cooldownSeconds: number;
  phase2CooldownSeconds: number;
  initialCooldownSeconds: number;
  retrySeconds: number;
  minRange: number;
  maxRange: number;
  idealMinDist: number;
  idealMaxDist: number;
  leadSeconds: number;
  arcHeight: number;
  splashColors: number[];
  splashCount: number;
}

export interface JanitorSudsWaveConfig {
  enrageOnly: boolean;
  windupSeconds: number;
  startRadius: number;
  maxRadius: number;
  speed: number;
  ringWidth: number;
  crestHeight: number;
  jumpClearanceY: number;
  damage: number;
  recoverSeconds: number;
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  retrySeconds: number;
  minHeadroom: number;
  minPlayerRange: number;
  sectors: number;
  floorTolerance: number;
  color: number;
  rimColor: number;
  soundName: string;
}

export interface JanitorNoticesConfig {
  approach: string;
  bucket: string;
  rushTrack: string;
  rushLocked: string;
  skidding: string;
  down: string;
  sweep: string;
  wave: string;
  refill: string;
  phaseShift: string;
}

export interface JanitorUniformPieceConfig {
  color: number;
  size: number[];
  at: number[];
  tilt?: number;
}

export interface JanitorBossConfig extends BossBaseConfig {
  id: 'janitor';
  guard: JanitorGuardConfig;
  attack: ZombieAttackConfig;
  encoreBanner: BossEncoreBannerConfig;
  notices: JanitorNoticesConfig;
  reward: 'spillCleanup';
  tank: JanitorTankConfig;
  rush: JanitorRushConfig;
  sweep: JanitorSweepConfig;
  wetFloor: JanitorWetFloorConfig;
  bucketToss: JanitorBucketTossConfig;
  sudsWave: JanitorSudsWaveConfig;
  uniform: JanitorUniformPieceConfig[];
  cap: JanitorUniformPieceConfig[];
  mop: JanitorUniformPieceConfig[];
}

export interface LastCustomerCartArmorConfig {
  frontalCos: number;
  bodyMultiplier: number;
  sparkColors: number[];
}

export interface LastCustomerWallCrashConfig {
  punishSeconds: number;
  damageMultiplier: number;
  chunkFraction: number;
  spillCount: number;
  spillColors: number[];
}

export interface LastCustomerPurseSlamConfig {
  windupSeconds: number;
  recoverSeconds: number;
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  minRange: number;
  maxRange: number;
  startRadius: number;
  maxRadius: number;
  speed: number;
  ringWidth: number;
  jumpClearanceY: number;
  floorTolerance: number;
  damage: number;
  pushSpeed: number;
  liftSpeed: number;
  colors: number[];
  count: number;
}

export interface LastCustomerShockwaveConfig {
  radius: number;
  damage: number;
  pushSpeed: number;
  liftSpeed: number;
  colors: number[];
  count: number;
}

export interface LastCustomerSpeechlessRushConfig {
  speed: number;
  extraGuards: number;
}

export interface LastCustomerHandReturnConfig {
  holdSeconds: number;
  height: number;
  priority: number;
  label: string;
  verb: string;
  priceLabel: string;
}

export interface LastCustomerBackupConfig {
  thresholds: number[];
  count: number;
  type: ZombieTypeId;
  zone: string;
}

export interface LastCustomerBalanceConfig {
  rounds: number[];
  range: number;
}

export interface LastCustomerBossConfig extends Omit<BossBaseConfig, 'cart'> {
  id: 'lastCustomer';
  encore: false;
  attack: ZombieAttackConfig;
  charge: ZombieChargeConfig;
  cart: typeof lastCustomerLook.trolley & { heap: typeof lastCustomerLook.heap };
  cartAnimation: ZombieCartAnimationConfig;
  cartArmor: LastCustomerCartArmorConfig;
  wallCrash: LastCustomerWallCrashConfig;
  purseSlam: LastCustomerPurseSlamConfig;
  shockwave: LastCustomerShockwaveConfig;
  speechlessRush: LastCustomerSpeechlessRushConfig;
  sounds: ZombieSoundsConfig;
  returnRequired: boolean;
  damageFloor: number;
  returnToSenderFraction: number;
  speechlessSeconds: number;
  recoverHealthFraction: number;
  speechlessNotice: string;
  handReturn: LastCustomerHandReturnConfig;
  backup: LastCustomerBackupConfig;
  balance: LastCustomerBalanceConfig;
}

export interface AnchorTenantHoverBoundsConfig {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface AnchorTenantHoverFountainConfig {
  x: number;
  z: number;
  clearRadius: number;
}

export interface AnchorTenantHoverConfig {
  minRange: number;
  maxRange: number;
  preferredRange: number;
  orbitSpeed: number;
  chaseSpeed: number;
  bounds: AnchorTenantHoverBoundsConfig;
  fountain: AnchorTenantHoverFountainConfig;
}

export interface AnchorTenantThresholdsConfig {
  phase2: number;
  phase3: number;
}

export interface AnchorTenantPhaseNoticesConfig {
  1: string;
  2: string;
  3: string;
}

export interface AnchorTenantRiftsConfig {
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  chargeSeconds: number;
  phase3ChargeSeconds: number;
  eruptSeconds: number;
  radius: number;
  damage: number;
  liftSpeed: number;
  countByPhase: number[];
  leadSeconds: number;
  color: number;
  coreColor: number;
}

export interface AnchorTenantBoltsConfig {
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  windupSeconds: number;
  speed: number;
  hitRadius: number;
  maxSeconds: number;
  damage: number;
  countByPhase: number[];
  spreadRadians: number;
  color: number;
  coreColor: number;
}

export interface AnchorTenantBeamConfig {
  minPhase: number;
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  telegraphSeconds: number;
  dualRailTelegraphSeconds: number;
  sweepSeconds: number;
  sweepRate: number;
  range: number;
  hitRadius: number;
  tickSeconds: number;
  damage: number;
  color: number;
  telegraphColor: number;
}

export interface AnchorTenantBlinkConfig {
  minPhase: number;
  cooldownSeconds: number;
  initialCooldownSeconds: number;
  telegraphSeconds: number;
  novaStartRadius: number;
  novaRadius: number;
  novaSpeed: number;
  novaRingWidth: number;
  novaJumpClearanceY: number;
  novaDamage: number;
  novaPushSpeed: number;
  color: number;
  spots: number[][];
}

export interface AnchorTenantRelaysConfig {
  count: number;
  minPhase: number;
  orbitSpeed: number;
  verticalSpread: number;
  hitboxHalfSize: number[];
  healthFraction: number;
  respawnSeconds: number;
  overloadWindowSeconds: number;
  overloadCooldownSeconds: number;
  backlashChunkFraction: number;
  backlashSeconds: number;
  backlashDamageMultiplier: number;
  weakpointDamageMultiplier: number;
}

export interface AnchorTenantSummonsConfig {
  type: ZombieTypeId;
  phase2Count: number;
  phase3Count: number;
}

export interface AnchorTenantBossConfig extends BossBaseConfig {
  id: 'anchorTenant';
  encore: false;
  eldritch: true;
  hover: AnchorTenantHoverConfig;
  thresholds: AnchorTenantThresholdsConfig;
  phaseShiftSeconds: number;
  phaseNotices: AnchorTenantPhaseNoticesConfig;
  rifts: AnchorTenantRiftsConfig;
  bolts: AnchorTenantBoltsConfig;
  beam: AnchorTenantBeamConfig;
  blink: AnchorTenantBlinkConfig;
  relays: AnchorTenantRelaysConfig;
  summons: AnchorTenantSummonsConfig;
}

export interface BossTypesConfig {
  influencer: InfluencerBossConfig;
  guard: GuardBossConfig;
  manager: ManagerBossConfig;
  janitor: JanitorBossConfig;
  lastCustomer: LastCustomerBossConfig;
  anchorTenant: AnchorTenantBossConfig;
}

const { shopper } = zombieTypes;
export const bossComfort: BossComfortConfig = { dimPhoneFlash: false };

export const bossSpectacle: BossSpectacleConfig = {
  death: { count: 100, speed: 5.5, size: 0.08, colors: [0xffc95b, 0x63d9d0, 0xf284ca, 0xffefc9] },
  pose: { pointingArm: 0.35, pointingElbow: -0.2, radioArm: 0.8, radioElbow: -1.4 },
};

export const bossTiming: BossTimingConfig = {
  waveFraction: 1 / 3, // after this share of regular spawns, without spending any of their quota
  retrySeconds: 0.3,
  introPriority: 3,
  encores: { fromRound: 20, everyRounds: 4 },
};

export const bossVouchers: BossVouchersConfig = {
  discountCode: {
    name: 'Discount Code', fraction: 0.5, maxSaving: 2000, excludedCategories: ['clawMachine', 'claw'], pointsInstead: 1500,
    color: 0xe7a3ed, icon: 'ticket', sound: 'incentiveRestock',
    pa: { kicker: 'Sponsored content', text: 'A discount on your next purchase. The claw machine has declined to participate.' },
  },
  masterKey: {
    name: 'Master Key', category: 'door', fraction: 1, pointsInstead: 1250,
    color: 0x9adbd7, icon: 'door', sound: 'incentiveRestock',
    pa: { kicker: 'Access granted', text: 'One free area unlock. Please return the key to a member of staff who is still alive.' },
  },
  signedApproval: {
    name: 'Signed Approval', category: 'tier', ids: ['deluxe', 'premium'], fraction: 1,
    pointsInstead: 1500, color: 0xe4c779, icon: 'ticket', sound: 'incentiveRestock',
    pa: { kicker: 'Approval received', text: 'One warranty tier, through Premium. Management accepts no responsibility for your aim.' },
  },
};

export const bossTypes: BossTypesConfig = {
  influencer: {
    ...shopper, id: 'influencer', boss: true, name: 'Skylar Sparkle', title: 'Content Creator',
    barNotice: null, barSymbol: '●', firstRounds: [15, 17], healthMultiplier: 14, slowStrength: 0.5,
    speed: 4.1, speedVariation: 0, gaits: null, gaitsByRound: null, bagChance: 0,
    shirtColors: [influencerLook.colors.top], pantsColors: [influencerLook.colors.trousers], shoeColor: influencerLook.colors.shoe,
    skinColors: [influencerLook.colors.skin], hairColors: [influencerLook.colors.blonde],
    walkAnimation: { ...shopper.walkAnimation, hunch: 0.02, headLoll: 0.04, torsoSway: 0.025, runLean: 0 },
    modelScale: { width: 1.04, height: 1.08 },
    hitbox: { bodyHalfWidth: 0.28, bodyTop: 1.51, headHalfSize: 0.20, headBottom: 1.51, headTop: 1.93 },
    enrage: { threshold: 0.5, speedMultiplier: 1.15, cooldownRate: 1.35, windupMultiplier: 0.85, minWindupSeconds: 0.35,
      followerRateMultiplier: 1.35, relocateMultiplier: 0.72, colors: [0xf778d6, 0x7df9ff, 0xfff3c4] },
    filming: { minRange: 10, maxRange: 16, preferredRange: 13, relocateSeconds: 4.2,
      minRelocate: 3, arriveMeters: 0.35, floorTolerance: 0.3, lookAhead: 8, sightHeight: 1.4, upperMinY: 5.5, upperBonus: 5.5 },
    followers: { perSecond: 8.5, hit: 4, headshot: 12, hitPauseSeconds: 0.5, maxFansForGain: 10, thresholds: [25, 50, 75], viral: 100, resetTo: 50 },
    fans: { type: 'mallWalker', healthFraction: 0.5, perThreshold: 4, viralCount: 10, maxPending: 20, leaveSeconds: 2 },
    flash: { range: 13, windupSeconds: 1.1, cooldownSeconds: 5.5, seconds: 0.55, opacity: 0.28, dimOpacity: 0.38, gazeDotThreshold: 0.25, caughtFanCount: 2 },
    drones: {
      maxActive: 1, maxActiveEnraged: 2, initialDelaySeconds: 1.5, respawnSeconds: 8.5,
      healthFraction: 0.03, orbitRadius: 2.75, orbitHeight: 2.85, orbitSpeed: 1.15,
      bobAmplitude: 0.24, bobSpeed: 2.6, hitboxHalfExtent: 0.42, followerPerSecond: 5.0,
      bodyDamageMultiplier: 0.65, feedDropChunkFraction: 0.10, staggerSeconds: 2.4,
      exposedDamageMultiplier: 1.45, spotlightColor: 0xff4fd8, rimColor: 0x6ef7ff,
      burstColors: [0xff4fd8, 0x6ef7ff, 0xffe66d, 0xffffff],
    },
    trail: { intervalSeconds: 0.12, lifeSeconds: 1.1, maxSegments: 18, minSpeed: 0.6 },
    introBanner: { kicker: 'Live from the Galleria', text: 'Skylar Sparkle is filming. Dislike and unsubscribe with your weapon.' },
    encoreBanner: {
      kicker: 'Stream resumed',
      lines: [
        'Skylar Sparkle is back on air. Her audience requested a rematch.',
        'Skylar Sparkle has returned with a second livestream. Please keep the frame tidy.',
        'Skylar Sparkle is filming again. Management reminds shoppers not to feed the algorithm.',
        'Skylar Sparkle has resumed broadcasting from the concourse. Do not like or subscribe.',
      ],
    },
    introSound: 'influencerSting', reward: 'discountCode',
    defeatBanner: { kicker: 'Stream ended', text: 'Skylar has logged off. Her followers have discovered another channel.' },
    phases: {
      followers: { kicker: 'Fan meet-up', text: 'Four valued followers have arrived. Their engagement has no cash value.' },
      viral: { kicker: 'Going viral', text: 'Ten more followers. No refunds on popularity.' },
      flashWindup: { kicker: 'Ring-light charging', text: 'Look away. This content is about to be overexposed.' },
      enrage: { kicker: 'Algorithm boosted', text: 'Skylar has gone live in high definition. Her follower feed is accelerating.' },
      feedDrop: { kicker: 'Signal lost', text: 'Camera drone down. Her feed dropped — push the stagger while she reconnects.' },
      flashCaught: { kicker: 'Overexposed', text: 'Caught in the ring-light flash. A viral fan burst just clicked in.' },
      flashDodged: { kicker: 'Bad angle', text: 'Looked away in time. Skylar missed the shot and lost the viral clip.' },
    },
    appearance: influencerLook,
  },
  guard: {
    ...shopper, id: 'guard', boss: true, name: 'Officer Doug Kettle', title: 'Loss Prevention',
    barNotice: null, barSymbol: '★', firstRounds: [9, 11], healthMultiplier: 15, bossRushHealthScale: 0.95,
    slowStrength: 0.5, speed: 3.7, speedVariation: 0, gaits: null, gaitsByRound: null, bagChance: 0,
    shirtColors: [0x3d5975], pantsColors: [0x1f2d42], shoeColor: 0x171822,
    modelScale: { width: 1.3, height: 1.06 },
    hitbox: { bodyHalfWidth: 0.34, bodyTop: 1.48, headHalfSize: 0.23, headBottom: 1.48, headTop: 1.94 },
    enrage: { threshold: 0.5, speedMultiplier: 1.18, cooldownRate: 1.35, windupMultiplier: 0.85, minWindupSeconds: 0.4,
      colors: [0xff5d6c, 0x8ef7ff, 0xffd23f] },
    attack: { ...shopper.attack, damage: 45, windupSeconds: 0.5, minWindupSeconds: 0.5, windupShrinkPerRound: 0, moveSpeedFraction: 0.78 },
    charge: { ...zombieTypes.cartPusher.charge!, minRange: 3, maxRange: 12, laneHalfWidth: 0.45,
      telegraphSeconds: 0.70, speed: 12.5, maxMeters: 11, overshootMeters: 1.5, noseReach: 0.45,
      hitHalfWidth: 0.38, damage: 45, knockback: 0, crashSeconds: 1.5, crashDamageTakenMultiplier: 1.5, cooldownSeconds: 3.8 },
    taserSlow: { seconds: 1.4, speed: 0.55 },
    taserShot: { cooldownSeconds: 7.0, initialCooldownSeconds: 3.0, windupSeconds: 1.35, minRange: 5.5, maxRange: 16.5,
      speed: 19, hitRadius: 0.62, maxSeconds: 1.2, damage: 25, color: 0x8ef7ff, coreColor: 0xffffff,
      interrupt: {
        healthFraction: 0.015,
        chunkFraction: 0.10,
        stunSeconds: 2.5,
        damageMultiplier: 1.6,
        hitboxSize: [0.44, 0.44, 0.50],
        hitboxOffset: [0.28, 0.42, -0.62],
        burstColors: [0x8ef7ff, 0xffe14d, 0xffffff],
      },
    },
    sounds: { telegraph: { name: 'guardWhistle', maxDistance: 36, profile: 'boss' } },
    lockdown: { thresholds: [0.75, 0.35], alarmSeconds: 3, seconds: 25, arenaSeconds: 16, headshots: 3,
      backup: 2, arenaBackup: 3, backupType: 'mallWalker', chargeCooldownScale: 0.55,
      bodyDamageMultiplier: 0.65,
      sabotageChunkFraction: 0.12, sabotageStunSeconds: 2.2,
      radioHitboxSize: [0.30, 0.38, 0.28], radioHitboxOffset: [0.20, 0.42, -0.18],
      pylon: { healthFraction: 0.05, height: 1.55, width: 0.42, depth: 0.22, pulseRadius: 4.5 },
    },
    hatPop: { headshots: 2 },
    introBanner: { kicker: 'Loss Prevention advisory', text: 'Officer Kettle has mistaken survival for suspicious behaviour.' },
    encoreBanner: {
      kicker: 'Loss Prevention follow-up',
      lines: [
        'Officer Kettle is back on patrol. Your earlier receipt failed inspection.',
        'Officer Kettle has returned to the floor for a secondary bag check.',
        'Officer Kettle is making another round. Unauthorised breathing remains a policy concern.',
        'Officer Kettle has clocked back in. The incident report was apparently incomplete.',
      ],
    },
    introSound: 'guardSting', reward: 'masterKey',
    defeatBanner: { kicker: 'Loss reported', text: 'Officer Kettle has clocked out. This incident has been filed under Loss Prevention.' },
    phases: {
      alarm: { kicker: 'Lockdown in three seconds', text: 'For your safety, your exits are being removed. Shoot his radio or head to cancel this service.' },
      lockdown: { kicker: 'Area secured', text: 'Please remain calm and available for questioning.' },
      emergencyLockdown: { kicker: 'Atrium security lockdown', text: 'Vending and claw machines are suspended. Smash the security pylon or disconnect Kettle’s radio.' },
      radioBroken: { kicker: 'Radio disconnected', text: 'Loss Prevention is experiencing a loss of reception.' },
      released: { kicker: 'Lockdown lifted', text: 'Thank you for your patience during this avoidable inconvenience.' },
      enrage: { kicker: 'Code Red patrol', text: 'Officer Kettle has escalated to full pursuit. Taser battery at maximum output.' },
    },
  },
  manager: {
    ...shopper, id: 'manager', boss: true, name: 'Dennis Fairweather', title: 'General Manager',
    barNotice: null, barSymbol: '✓', firstRounds: [12, 13, 14], healthMultiplier: 15,
    slowStrength: 0.5, speed: 3.5, speedVariation: 0, gaits: null, gaitsByRound: null, bagChance: 0,
    shirtColors: [0x45425d], pantsColors: [0x292638], shoeColor: 0x171821,
    modelScale: { width: 1.16, height: 1.1 },
    hitbox: { bodyHalfWidth: 0.31, bodyTop: 1.54, headHalfSize: 0.21, headBottom: 1.54, headTop: 1.97 },
    enrage: { threshold: 0.5, speedMultiplier: 1.18, cooldownRate: 1.35, windupMultiplier: 0.85, minWindupSeconds: 0.42,
      colors: [0x7cf29c, 0xffd23f, 0xffffff] },
    attack: { ...shopper.attack, damage: 60, windupSeconds: 0.55, minWindupSeconds: 0.55, windupShrinkPerRound: 0, moveSpeedFraction: 0.72 },
    introBanner: { kicker: 'Management is on the floor', text: 'Dennis Fairweather would like a quick word. Please budget the rest of your life.' },
    encoreBanner: {
      kicker: 'Management follow-up',
      lines: [
        'Dennis Fairweather has returned to revisit your earlier performance review.',
        'Dennis Fairweather is back on the floor. This meeting could not wait for an email.',
        'Dennis Fairweather has rescheduled a second quick word. Attendance remains mandatory.',
        'Dennis Fairweather is following up in person. Unresolved action items have been noted.',
      ],
    },
    introSound: 'managerSting', reward: 'signedApproval',
    defeatBanner: { kicker: 'Position vacant', text: 'Dennis Fairweather is no longer pursuing this opportunity. Internal applications are welcome.' },
    report: { interval: 6, radius: 16, maxTargets: 6, seconds: 6, speed: 1.4 },
    meeting: { thresholds: [0.66, 0.33], seconds: 6.5, radius: 12, damageTaken: 1.15, cancelFraction: 0.20,
      stunSeconds: 1.6, buffSeconds: 24, speed: 1.35, damage: 1.35, arenaInterns: 3, internSpeed: 1.35, internBuffSeconds: 10,
      whiteboardCover: {
        frontDistance: 1.08,
        frontalCos: 0.30,
        frontalBodyMultiplier: 0.45,
        hingeHealthFraction: 0.025,
        hingeHitboxSize: [0.34, 0.34, 0.28],
        shatterChunkFraction: 0.12,
        stunDamageMultiplier: 1.45,
        demoralizeSeconds: 4.0,
        demoralizeSlowFraction: 0.55,
        demoralizeStunSeconds: 1.2,
      },
    },
    tether: {
      maxMarked: 3,
      seconds: 12.0,
      armorBodyMultiplier: 0.60,
      killChunkFraction: 0.06,
      shockSeconds: 0.75,
      clipboardOffset: [0.30, 0.44, -0.52],
    },
    memoVolley: {
      cooldownSeconds: 6.5,
      initialCooldownSeconds: 3.5,
      windupSeconds: 0.85,
      count: 5,
      enragedCount: 7,
      spreadRadians: 0.68,
      speed: 15.5,
      hitRadius: 0.55,
      maxSeconds: 1.5,
      damage: 18,
      minRange: 3.5,
      maxRange: 18.0,
    },
    phases: {
      report: { kicker: 'Direct Report', text: 'Management has identified six employees with spare capacity.' },
      meeting: { kicker: 'Staff Meeting', text: 'Attendance is mandatory. Shoot the presenter to submit feedback.' },
      cancelled: { kicker: 'Meeting cancelled', text: 'Your feedback has been received at considerable velocity.' },
      failed: { kicker: 'Action items assigned', text: 'Productivity is up. Morale remains unmeasured.' },
      enrage: { kicker: 'Mandatory overtime', text: 'Dennis Fairweather has cancelled all breaks. Expectations have been revised upward.' },
    },
  },
  janitor: {
    ...shopper,
    id: 'janitor',
    boss: true,
    name: 'Mopwater Murray',
    title: 'Night Janitor',
    barNotice: null,
    firstRounds: [5, 7],
    healthMultiplier: 16,
    bossRushHealthScale: 1.0,
    slowStrength: 0.5,
    speed: 3.6,
    speedVariation: 0,
    gaits: null,
    gaitsByRound: null,
    guard: {
      frontalCos: 0.35,
      bodyMultiplier: 0.55,
      splashColors: [0xffd23f, 0x9cfaff, 0xffffff],
    },
    enrage: {
      threshold: 0.5,
      speedMultiplier: 1,
      cooldownRate: 1,
      windupMultiplier: null,
      localPhaseShift: true,
      phaseShiftSeconds: 1.0,
      colors: [0x56e0e8, 0xc5f9ff, 0xffcf31],
    },
    attack: {
      ...shopper.attack, damage: 25, windupSeconds: 0.85, minWindupSeconds: 0.85,
      windupShrinkPerRound: 0, moveSpeedFraction: 0,
    },
    modelScale: { width: 1.18, height: 1.14 },
    hitbox: { bodyHalfWidth: 0.32, bodyTop: 1.58, headHalfSize: 0.22, headBottom: 1.58, headTop: 2.07 },
    shirtColors: [0x318582],
    pantsColors: [0x235652],
    shoeColor: 0x27232d,
    introBanner: { kicker: 'Maintenance advisory', text: "Murray's floor treatment also affects Murray. Lead his rush through the wet floor signs." },
    encoreBanner: {
      kicker: 'Maintenance callback',
      lines: [
        'Mopwater Murray is back on shift. Fresh footprints were detected in aisle three.',
        'Mopwater Murray has returned with a spare bucket. The floor was not wet enough.',
        'Mopwater Murray is scrubbing the concourse again. Lead his rush through the wet floor signs.',
        'Mopwater Murray has clocked back in for rework. Mind the wet floor.',
      ],
    },
    introSound: 'janitorSting',
    defeatBanner: { kicker: 'Cleaning completed', text: 'Murray has left a vacancy on the rota and a substantial mess on the floor.' },
    phases: {
      enrage: { kicker: 'Industrial cleaning', text: 'Murray has changed detergents. Jump the approaching foam wall.' },
      tankRupture: { kicker: 'Bleach tank ruptured', text: 'Murray’s backpack bleach tank burst open, flooding the tile beneath him.' },
    },
    notices: {
      approach: 'Mop braced · bait rush through wet floor',
      bucket: 'Slosh toss · mind the landing zone',
      rushTrack: 'Scrub rush lining up',
      rushLocked: 'Rush committed · step aside',
      skidding: 'Wiping out · keep clear',
      down: 'Slipped · attack now',
      sweep: 'Mop sweep · back off',
      wave: 'Suds wave · jump',
      refill: 'Repressurizing bleach tank',
      phaseShift: 'Industrial cleaning',
    },
    reward: 'spillCleanup',
    tank: {
      healthFraction: 0.08,
      weakpointMultiplier: 1.35,
      ruptureChunkFraction: 0.10,
      ruptureStaggerSeconds: 0.9,
      ruptureSpawnsSlick: true,
      refillSeconds: 1.3,
      // Oversized upper right-back shoulder sprayer canister (top valve peeks over collarbone; shared by render & hitscan).
      size: [0.36, 0.54, 0.34],
      offset: [0.22, 0.50, 0.24],
      burstColors: [0x56f0ff, 0xffd23f, 0xffffff],
      burstCount: 52,
    },
    rush: {
      cooldownSeconds: 4.0,
      initialCooldownSeconds: 1.8,
      retrySeconds: 0.35,
      minRange: 3.0,
      maxRange: 12.5,
      trackSeconds: 0.6,
      firstTrackSeconds: 0.75,
      trackTurnRate: 4.2,
      lockSeconds: 0.6,
      firstLockSeconds: 0.85,
      maxLockSeconds: 1.05,
      speed: 10.2,
      overshootMeters: 1.8,
      maxTravelMeters: 13.8,
      mopReach: 0.68,
      halfWidth: 0.64,
      damage: 30,
      skidMaxSeconds: 0.45,
      skidMaxMeters: 1.5,
      dryRecoverSeconds: 2.2,
      abortRecoverSeconds: 0.75,
      downFallSeconds: 0.25,
      downStableSeconds: 3.0,
      downGetUpSeconds: 0.45,
      downDamageMultiplier: 1.85,
      slipCrashFraction: 0.09,
      reactionAllowanceSeconds: 0.2,
      accelMarginSeconds: 0.12,
      escapeMargin: 0.22,
      floorTolerance: 0.35,
      trackColor: 0xff9f2e,
      lockedColor: 0xffe14d,
      borderColor: 0x1b1e24,
      skidColor: 0xffd23f,
      safeExitColor: 0x6ee7b7,
    },
    sweep: {
      windupSeconds: 0.85,
      lockFinalSeconds: 0.45,
      activeSeconds: 0.25,
      recoverSeconds: 1.0,
      cooldownSeconds: 2.5,
      startRange: 2.0,
      reach: 2.1,
      arcDegrees: 100,
      damage: 25,
      floorTolerance: 0.45,
      trackColor: 0xff9f2e,
      lockedColor: 0xff5d6c,
    },
    wetFloor: {
      maxPatches: 3,
      phase2MaxPatches: 4,
      seconds: 13,
      pinAllowanceSeconds: 1.0,
      speedFraction: 0.8,
      radius: 1.45,
      minRadius: 0.8,
      radiusStep: 0.13,
      coneHeight: 0.68,
      floorTolerance: 0.16,
      clearanceHeight: 0.25,
      surfaceOffset: 0.018,
      color: 0x56dff0,
      rim: 0xffffff,
      outerRim: 0xffd23f,
      opacity: 0.56,
      rimOpacity: 0.94,
      rimWidth: 0.11,
      segments: 28,
    },
    bucketToss: {
      windupSeconds: 0.65,
      firstWindupSeconds: 0.85,
      flightSeconds: 0.78,
      followThroughSeconds: 0.45,
      cooldownSeconds: 5.2,
      phase2CooldownSeconds: 4.2,
      initialCooldownSeconds: 0.8,
      retrySeconds: 0.35,
      minRange: 3.0,
      maxRange: 14.5,
      idealMinDist: 2.6,
      idealMaxDist: 7.5,
      leadSeconds: 0.2,
      arcHeight: 2.4,
      splashColors: [0x56dff0, 0xffe14d, 0xffffff],
      splashCount: 32,
    },
    sudsWave: {
      enrageOnly: true,
      windupSeconds: 1.2,
      startRadius: 0.75,
      maxRadius: 7.5,
      speed: 5.2,
      ringWidth: 0.45,
      crestHeight: 0.40,
      jumpClearanceY: 0.40,
      damage: 20,
      recoverSeconds: 1.2,
      cooldownSeconds: 10.0,
      initialCooldownSeconds: 2.5,
      retrySeconds: 0.5,
      minHeadroom: 2.45,
      minPlayerRange: 2.2,
      sectors: 48,
      floorTolerance: 0.28,
      color: 0x56dff0,
      rimColor: 0xffe14d,
      soundName: 'sudsWave',
    },
    // The stock skeleton faces -Z. The industrial push-mop follows the arm through its braced stance, wind-up and swing.
    uniform: [
      { color: 0x194648, size: [0.44, 0.085, 0.31], at: [0, 0.15, 0] },
      { color: 0xffe699, size: [0.048, 0.34, 0.038], at: [0.07, 0.38, -0.14], tilt: -0.32 },
      { color: 0x1e2228, size: [0.16, 0.14, 0.12], at: [-0.24, 0.12, 0.02] },
    ],
    cap: [
      { color: 0x235652, size: [0.36, 0.10, 0.34], at: [0, 0.335, 0] },
      { color: 0xffd23f, size: [0.32, 0.038, 0.17], at: [0, 0.298, -0.19] },
    ],
    mop: [
      { color: 0xc9884e, size: [0.06, 0.06, 1.02], at: [0, 0, -0.48] },
      { color: 0xffd23f, size: [0.62, 0.14, 0.13], at: [0, 0, -0.98] },
      { color: 0x292b24, size: [0.64, 0.04, 0.145], at: [0, 0.04, -0.98] },
      { color: 0xe8e4c8, size: [0.60, 0.13, 0.24], at: [0, -0.02, -1.09] },
      { color: 0xd5f4f8, size: [0.18, 0.11, 0.27], at: [-0.20, -0.03, -1.12], tilt: -0.12 },
      { color: 0xf4f1dc, size: [0.20, 0.11, 0.28], at: [0, -0.03, -1.14], tilt: 0 },
      { color: 0xd5f4f8, size: [0.18, 0.11, 0.27], at: [0.20, -0.03, -1.12], tilt: 0.12 },
    ],
  },
  lastCustomer: {
    ...shopper, id: 'lastCustomer', boss: true, name: 'Lorraine Pruitt', title: 'The Last Customer',
    barNotice: null, barSymbol: '↩', encore: false,
    healthMultiplier: 17, slowStrength: 0.5, speed: 3.5, speedVariation: 0,
    gaits: null, gaitsByRound: null, bagChance: 0,
    // Her look (twinset, perm, glasses, the trolley of returns): config/lastCustomerLook.js, zombies/bosses/lastCustomerModel.js.
    // The trolley and its pose are visual only: the charge reach is the Cart Pusher's, and no cart hitbox is added.
    shirtColors: [0xb48bc4], pantsColors: [0x5b3b5e], shoeColor: 0x3a2a33, hairColors: [0xa69dba],
    cart: { ...lastCustomerLook.trolley, heap: lastCustomerLook.heap }, cartAnimation: lastCustomerLook.pushing,
    modelScale: { width: 1.3, height: 1.06 },
    hitbox: { bodyHalfWidth: 0.34, bodyTop: 1.48, headHalfSize: 0.23, headBottom: 1.48, headTop: 1.94 },
    enrage: { threshold: 0.5, speedMultiplier: 1.18, cooldownRate: 1.35, windupMultiplier: 0.85, minWindupSeconds: 0.4,
      colors: [0xffbe55, 0xb48bc4, 0xfff3c4] },
    attack: { ...shopper.attack, damage: 60, windupSeconds: 0.5, minWindupSeconds: 0.5, windupShrinkPerRound: 0, moveSpeedFraction: 0.78 },
    charge: { ...zombieTypes.cartPusher.charge!, speed: 12.5, telegraphSeconds: 0.65, cooldownSeconds: 4.0,
      crashSeconds: 1.3, crashDamageTakenMultiplier: 1.3 },
    cartArmor: {
      frontalCos: 0.35,
      bodyMultiplier: 0.50,
      sparkColors: [0xdde4ee, 0xffd23f, 0xffffff],
    },
    wallCrash: {
      punishSeconds: 2.8,
      damageMultiplier: 1.75,
      chunkFraction: 0.06,
      spillCount: 5,
      spillColors: [0xd9443f, 0xf284ca, 0x5b8fc7, 0xffd23f, 0xf1e3c6],
    },
    purseSlam: {
      windupSeconds: 0.95,
      recoverSeconds: 0.65,
      cooldownSeconds: 7.5,
      initialCooldownSeconds: 3.5,
      minRange: 0,
      maxRange: 11.5,
      startRadius: 0.75,
      maxRadius: 8.5,
      speed: 6.8,
      ringWidth: 0.65,
      jumpClearanceY: 0.42,
      floorTolerance: 0.35,
      damage: 22,
      pushSpeed: 7.0,
      liftSpeed: 2.0,
      colors: [0xffd23f, 0xf284ca, 0xfff3c4],
      count: 42,
    },
    shockwave: { radius: 4.5, damage: 20, pushSpeed: 8.5, liftSpeed: 2.2, colors: [0xffbe55, 0xf284ca, 0xfff3c4], count: 40 },
    speechlessRush: { speed: 1.45, extraGuards: 2 },
    sounds: zombieTypes.cartPusher.sounds,
    spawnMarker: 'spawn_parkingLot_deliveryGate',
    returnRequired: true, damageFloor: 1, returnToSenderFraction: 0.03,
    speechlessSeconds: 6, recoverHealthFraction: 0.1, speechlessNotice: 'SPEECHLESS · Return now',
    handReturn: { holdSeconds: 0.8, height: 1.1, priority: 1, label: 'The Last Customer · Speechless', verb: 'stamp RETURNED', priceLabel: 'Return by hand' },
    backup: { thresholds: [0.66, 0.33], count: 4, type: 'mallWalker', zone: 'parkingLot' },
    introBanner: { kicker: 'One customer remains', text: 'Lorraine Pruitt has arrived with a receipt. Closing time is not her problem.' },
    introSound: 'guardSting',
    defeatBanner: { kicker: 'Last customer served', text: 'Lorraine has left the premises. Associates, start the van and clock out.' },
    phases: {
      backup: { kicker: 'Additional customers', text: 'More Mall Walkers have arrived in Customer Parking. They insist they were here before closing.' },
      speechless: { kicker: 'Speechless', text: 'Return accepted. Use Return to Sender or hold to stamp her RETURNED by hand before she recovers.' },
      enrage: { kicker: 'Speaking to the manager', text: 'Lorraine Pruitt is no longer waiting in line. Stand clear of the trolley.' },
    },
    balance: { rounds: [16, 18, 20], range: 10 }, // the requested Platinum Rivet Rifle report, body shots without crash bonuses
  },
  anchorTenant: {
    ...shopper,
    id: 'anchorTenant',
    boss: true,
    eldritch: true,
    encore: false,
    name: 'THE ANCHOR TENANT',
    title: 'Broadcast Authority · Channel 86',
    barNotice: null,
    barSymbol: '◉',
    healthMultiplier: 20,
    slowStrength: 0.2,
    speed: 4.2,
    speedVariation: 0,
    gaits: null,
    gaitsByRound: null,
    bagChance: 0,
    height: 3.1,
    radius: 0.68,
    turnSpeed: 5.5,
    fallSeconds: 2.6,
    corpseSeconds: 0.4,
    sinkSeconds: 0.4,
    splatColors: [0xff2ea6, 0x3ef2ff, 0xb05cff, 0xfff0f8],
    hitbox: { bodyHalfWidth: 0.72, bodyBottom: 0.75, bodyTop: 3.15, headHalfSize: 0.44, headBottom: 1.62, headTop: 2.52 },
    hover: {
      minRange: 6.5,
      maxRange: 13.5,
      preferredRange: 9.5,
      orbitSpeed: 0.62,
      chaseSpeed: 4.4,
      bounds: { minX: 11.2, maxX: 28.8, minZ: 10.2, maxZ: 27.6 },
      fountain: { x: 20.0, z: 18.6, clearRadius: 3.7 },
    },
    thresholds: { phase2: 0.66, phase3: 0.33 },
    phaseShiftSeconds: 1.8,
    phaseNotices: {
      1: 'STORE HOURS: ETERNAL',
      2: 'ALL SALES ARE FINAL',
      3: 'GRAND OPENING, FOREVER',
    },
    enrage: {
      threshold: 0.33,
      speedMultiplier: 1.22,
      cooldownRate: 1.4,
      colors: [0xff2ea6, 0x3ef2ff, 0xfff0f8],
    },
    rifts: {
      cooldownSeconds: 5.8,
      initialCooldownSeconds: 2.6,
      chargeSeconds: 1.35,
      phase3ChargeSeconds: 1.12,
      eruptSeconds: 0.45,
      radius: 1.85,
      damage: 30,
      liftSpeed: 4.2,
      countByPhase: [1, 2, 3],
      leadSeconds: 0.45,
      color: 0xff2ea6,
      coreColor: 0x3ef2ff,
    },
    bolts: {
      cooldownSeconds: 4.6,
      initialCooldownSeconds: 1.8,
      windupSeconds: 0.6,
      speed: 19,
      hitRadius: 0.62,
      maxSeconds: 1.6,
      damage: 22,
      countByPhase: [3, 4, 5],
      spreadRadians: 0.14,
      color: 0x3ef2ff,
      coreColor: 0xff2ea6,
    },
    beam: {
      minPhase: 2,
      cooldownSeconds: 10.5,
      initialCooldownSeconds: 4.2,
      telegraphSeconds: 1.0,
      dualRailTelegraphSeconds: 1.2,
      sweepSeconds: 2.2,
      sweepRate: 0.72,
      range: 24,
      hitRadius: 0.78,
      tickSeconds: 0.35,
      damage: 16,
      color: 0xff2ea6,
      telegraphColor: 0x3ef2ff,
    },
    blink: {
      minPhase: 2,
      cooldownSeconds: 12.0,
      initialCooldownSeconds: 5.5,
      telegraphSeconds: 0.9,
      novaStartRadius: 0.65,
      novaRadius: 6.2,
      novaSpeed: 7.2,
      novaRingWidth: 0.78,
      novaJumpClearanceY: 0.48,
      novaDamage: 25,
      novaPushSpeed: 9.0,
      color: 0xb05cff,
      spots: [
        [20.0, 2.35, 18.6],
        [14.2, 0, 26.2],
        [25.8, 0, 26.2],
        [13.8, 0, 13.8],
        [26.2, 0, 13.8],
        [20.0, 6.3, 28.0],
      ],
    },
    relays: {
      count: 3,
      minPhase: 2,
      orbitSpeed: 0.72,
      verticalSpread: 0.42,
      hitboxHalfSize: [0.38, 0.32, 0.38],
      healthFraction: 0.025,
      respawnSeconds: 14.0,
      overloadWindowSeconds: 4.0,
      overloadCooldownSeconds: 8.5,
      backlashChunkFraction: 0.095,
      backlashSeconds: 2.6,
      backlashDamageMultiplier: 1.6,
      weakpointDamageMultiplier: 1.35,
    },
    summons: {
      type: 'mannequin',
      phase2Count: 2,
      phase3Count: 3,
    },
    introBanner: { kicker: 'Signal override · Channel 86', text: 'THE ANCHOR TENANT has assumed direct management. Store hours are now eternal.' },
    introSound: 'influencerSting',
    defeatBanner: { kicker: 'Broadcast terminated', text: 'Channel 86 has signed off. For the first time since 1986, the sun is rising.' },
    phases: {
      phase2: { kicker: 'All sales are final', text: 'The broadcast signal has widened. Watch the skylight beam and the floor displays.' },
      enrage: { kicker: 'Grand Opening, Forever', text: 'Channel 86 is at full transmitter power. Aim for the central CRT eye.' },
    },
  },
};
