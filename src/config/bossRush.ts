// =============================================================================
// BOSS RUSH MODE: five sequential mall bosses plus the secret Round 6 Anchor
// Tenant ambush in a sealed Grand Atrium, followed by a Victory screen and
// optional double-boss Overtime (Round 7+).
//
// Single source of truth for Boss Rush tuning, copy, and the Grand Atrium stage
// layout (built by maps/mall/arenas.js alongside Arena Survival without changing
// config/arenas.js ARENA_IDS).
// =============================================================================

import type { RunRuleOverrides } from '../game/runRules.ts';
import type { BossTrackKey } from '../audio/scoreSelect.ts';

export type BossRushVec3 = readonly [number, number, number];

export interface BossRushMenuConfig {
  label: string;
  description: string;
  fastestClear: (clock: string) => string;
  bestRound: (round: number) => string;
  noBest: string;
}

export interface BossRushHudConfig {
  pauseKicker: string;
  subtitle: (round: number, victoryRound: number, displayVictoryRound?: number) => string;
}

export interface BossRushReceiptArtConfig {
  caption: string;
  slipHead: string;
  slipItem: string;
  slipValue: string;
  slipNote: string;
}

export interface BossRushReceiptConfig {
  label: string;
  value: string;
  heading: string;
  stampComplete: string;
  cashier: string;
  thanks: string;
  woreOnShift: string;
  overtimeLine: string;
  quitLabel: string;
  overtimeLabel: string;
  art: BossRushReceiptArtConfig;
}

export interface BossRushStatsConfig {
  title: string;
  clears: string;
  fastestClear: string;
  bestRound: string;
  noClear: string;
  wonMark: string;
  wonTitle: string;
  newFastestClear: string;
  newBestRound: string;
}

export interface BossRushPaLine {
  kicker: string;
  text: string;
  deferToLightUp?: boolean;
}

export interface BossRushPaConfig {
  intro: BossRushPaLine;
  overtime: BossRushPaLine;
  lastCustomerDefeat: BossRushPaLine;
  fakeoutVictory: BossRushPaLine;
  ambushHijack: BossRushPaLine;
}

export interface BossRushBoutCard {
  code: string;
  theme: string;
  badge: string;
  accent: string;
  hex: number;
  tagline: string;
  stamp?: string;
  kicker?: string;
}

export interface BossRushOpeningCard {
  kicker: string;
  title: string;
  subtitle: string;
  tagline: string;
  badge: string;
  code: string;
  theme: string;
  accent: string;
  seconds: number;
}

export interface BossRushOpeningConfig {
  arrivalSeconds: number;
  lightUpSeconds: number;
  bulbStepSeconds: number;
  musicAt: number;
  clockInAt: number;
  card: BossRushOpeningCard;
}

export interface BossRushMarqueeSlot {
  id: BossTrackKey;
  short: string;
  accent: string;
  hex: number;
}

export interface BossRushMarqueeConfig {
  x: number;
  yBottom: number;
  yTop: number;
  zFront: number;
  zBack: number;
  width: number;
  hangerTopY: number;
  slots: readonly BossRushMarqueeSlot[];
}

export interface BossRushRadialGlowConfig {
  apexY: number;
  baseRadius: number;
  opacity: number;
  ringInner: number;
  ringOuter: number;
  ringOpacity: number;
}

export interface BossRushSpotlightConfig extends BossRushRadialGlowConfig {
  durationSeconds: number;
  fadeSeconds: number;
}

export type BossRushBossTrackerConfig = BossRushRadialGlowConfig;

export interface BossRushDefeatBurstConfig {
  count: number;
  speed: number;
  ringRadius: number;
  ringSeconds: number;
}

export interface BossRushStageGrade {
  exposure: number;
  tint: BossRushVec3;
  saturation: number;
  contrast: number;
  vignette: number;
  fog: number;
  fogColor: number;
  level: number;
}

export type BossRushStageGradeKey =
  | BossTrackKey
  | 'arrival'
  | 'intermission'
  | 'intro'
  | 'hijack'
  | 'lockdown'
  | 'anchorTenantPhase3'
  | 'overtime'
  | 'victory';

export interface BossRushWorldLight {
  dusk: number;
  skylightColor: number;
  skylightEmissive: number;
  skylightIntensity: number;
  shaftColor: number;
  shaftOpacity: number;
  lampColor: number;
  lampIntensity: number;
  beams: readonly number[];
  beamOpacity: number;
}

export type BossRushWorldLightKey =
  | BossTrackKey
  | 'arrival'
  | 'intermission'
  | 'blackout'
  | 'hijack'
  | 'lockdown'
  | 'anchorTenantPhase3'
  | 'overtime'
  | 'victory';

export interface BossRushSearchlightsConfig {
  corners: readonly BossRushVec3[];
  length: number;
  radius: number;
}

export interface BossRushFinaleConfig {
  collapseBursts: readonly number[];
  collapseColors: readonly number[];
  flashAt: number;
  flashPeakSeconds: number;
  flashFadeSeconds: number;
  fountainBursts: readonly number[];
  burstCount: number;
  burstColors: readonly number[];
  fadeFrom: number;
  receiptSeconds: number;
  fadeOutSeconds: number;
  fadeZIndex: number;
}

export interface BossRushStageSpawn {
  id: string;
  at: BossRushVec3;
  balcony?: boolean;
  fountain?: boolean;
}

export interface BossRushShowConfig {
  fountainCenter: BossRushVec3;
  fountainFloodSpots: readonly BossRushVec3[];
  stageSpawns: readonly BossRushStageSpawn[];
  minSpawnDistanceFromPlayer: number;
  spotlight: BossRushSpotlightConfig;
  bossTracker: BossRushBossTrackerConfig;
  defeatBurst: BossRushDefeatBurstConfig;
  marquee: BossRushMarqueeConfig;
  boutCardSeconds: number;
  openingShow: BossRushOpeningConfig;
  boutCards: Record<BossTrackKey, BossRushBoutCard> & { overtime: BossRushBoutCard };
  stageGrades: Record<BossRushStageGradeKey, BossRushStageGrade>;
  worldLights: Record<BossRushWorldLightKey, BossRushWorldLight>;
  searchlights: BossRushSearchlightsConfig;
  victoryShow: BossRushFinaleConfig;
}

export interface BossRushStageSpawnPoint {
  id: string;
  at: BossRushVec3;
}

export interface BossRushStageDeskConfig {
  along: 'x' | 'z';
  center: number;
  wallAt: number;
  facing: number;
  floorY: number;
}

export interface BossRushStageWardrobeConfig {
  x: number;
  wallZ: number;
  facing: number;
  floorY: number;
}

export interface BossRushStageWallBuyConfig {
  id: string;
  weapon: string;
  at: BossRushVec3;
  normal: BossRushVec3;
}

export interface BossRushStageAttachmentDisplayConfig {
  id: string;
  along: 'x' | 'z';
  center: number;
  wallAt: number;
  facing: number;
  floorY: number;
  style: string;
  width: number;
  bottom: number;
  top: number;
  title: string;
  titleColor: string;
  items: readonly string[];
}

export interface BossRushStageConfig {
  id: string;
  name: string;
  zones: readonly string[];
  playerSpawn: { at: BossRushVec3; yaw: number };
  spawns: readonly BossRushStageSpawnPoint[];
  desk: BossRushStageDeskConfig;
  wardrobeMachine: BossRushStageWardrobeConfig;
  wallBuys: readonly BossRushStageWallBuyConfig[];
  attachmentDisplays: readonly BossRushStageAttachmentDisplayConfig[];
}

export interface BossRushConfig {
  id: string;
  name: string;
  menu: BossRushMenuConfig;
  hud: BossRushHudConfig;
  receipt: BossRushReceiptConfig;
  stats: BossRushStatsConfig;
  pa: BossRushPaConfig;
  rules: RunRuleOverrides;
  show: BossRushShowConfig;
  stage: BossRushStageConfig;
}

export const bossRush = {
  id: 'bossRush',
  name: 'Boss Rush',
  menu: {
    label: 'Boss Rush',
    description: 'Face all five bosses in one sealed Atrium.',
    fastestClear: (clock: string) => `Fastest clear ${clock}`,
    bestRound: (round: number) => `Best round ${round}`,
    noBest: 'No shifts filed yet',
  },
  hud: {
    pauseKicker: 'Boss Rush',
    subtitle: (round: number, victoryRound: number, displayVictoryRound: number = victoryRound) => {
      if (round > victoryRound) return 'Boss Rush · Overtime';
      if (round > displayVictoryRound) return 'Boss Rush · SIGNAL OVERRIDE';
      return `Boss Rush · Boss ${Math.min(Math.max(1, round), displayVictoryRound)} of ${displayVictoryRound}`;
    },
  },
  receipt: {
    label: 'Mode',
    value: 'Boss Rush',
    heading: 'BOSS RUSH CLEARED',
    stampComplete: 'Signal terminated',
    cashier: 'Cashier: YOU (promoted)',
    thanks: 'All five senior staff—and Channel 86—have been escorted off the premises.<br>For the first time since 1986, the mall is actually closed.',
    woreOnShift: 'Wore on shift',
    overtimeLine: 'Two bosses every round',
    quitLabel: 'Quit to menu',
    overtimeLabel: 'Stay for overtime',
    art: {
      caption: 'CHANNEL 86 OFF AIR · FIRST DAWN SINCE 1986',
      slipHead: 'BROADCAST TERMINATION SLIP',
      slipItem: 'Channel 86 · The Anchor Tenant',
      slipValue: 'OFF AIR',
      slipNote: 'All exits restored. Morning sun cleared for entry.',
    },
  },
  stats: {
    title: 'Boss Rush',
    clears: 'Clears',
    fastestClear: 'Fastest clear',
    bestRound: 'Best round',
    noClear: 'None yet',
    wonMark: 'CLEARED',
    wonTitle: 'Gauntlet cleared: all bosses defeated',
    newFastestClear: 'Fastest clear · Boss Rush',
    newBestRound: 'Best round · Boss Rush',
  },
  pa: {
    intro: {
      kicker: 'Management review',
      text: 'Five senior staff would like a word in the Grand Atrium. All exits have been rescheduled.',
      deferToLightUp: true,
    },
    overtime: {
      kicker: 'Overtime approved',
      text: 'Double-boss overtime has begun. Two senior staff will attend each round.',
    },
    lastCustomerDefeat: {
      kicker: 'Last customer served',
      text: 'Lorraine has left the premises. Her receipt has been stamped and filed.',
    },
    fakeoutVictory: {
      kicker: 'All shifts complete',
      text: 'All five senior staff have been escorted off the premises. Management thanks you for your—',
    },
    ambushHijack: {
      kicker: 'BROADCAST OVERRIDE · CH. 86',
      text: '—your shift has been extended indefinitely. Do not adjust your receiver.',
    },
  },
  // Per-run rule overrides passed into game/runRules.ts resolveRunRules().
  rules: {
    closingQuest: false,
    startingPoints: 4000,
    roundCountFlat: 0,
    bossEndsWave: true,
    ambientFodderCap: 9,
    ambientSpawnSeconds: 2.2,
    firstRoundDelay: 22,
    breakSeconds: 12,
    allowBackupOverflow: true,
    bossSchedule: 'gauntlet',
    bossOrder: ['janitor', 'guard', 'manager', 'influencer', 'lastCustomer', 'anchorTenant'],
    // Overtime Round 7+ cycles the 5 human bosses in pairs (easily editable to include anchorTenant later).
    bossOvertimeOrder: [
      ['janitor', 'guard'],
      ['manager', 'influencer'],
      ['guard', 'lastCustomer'],
      ['janitor', 'influencer'],
      ['manager', 'lastCustomer'],
    ],
    bossEncoreAfterOrder: true,
    bossWaveFraction: 0,
    // Rounds 1-6 schedule 1 boss each (Round 6 is the secret ambush finale); Round 7+ schedules 2 concurrent bosses.
    bossMaxConcurrent: 2,
    bossSpawnStaggerSeconds: 6,
    bossIntroLeadSeconds: 1.4,
    bossIntroSeconds: 2.8,
    bossPhaseShiftSeconds: 1.8,
    bossAmbushRounds: [6],
    bossAmbushLeadSeconds: 4.2,
    bossAmbushFakeoutSeconds: 1.9,
    bossSpawnFallback: true,
    bossFallbackAdds: true,
    bossArenaTwists: true,
    // Tuned for punchy 35-70 s mechanic-driven boss fights in the Grand Atrium (+2 effective HP rounds per Overtime round).
    bossHealthRounds: [7, 10, 12, 14, 16, 18],
    bossHealthMultiplier: 1.85,
    bossOvertimeHealthStep: 2,
    bossClearBonus: 3000,
    bossAmmoDrop: true,
    victoryRound: 6,
    displayVictoryRound: 5,
  } satisfies RunRuleOverrides,
  // Theatrical presentation ("Main Event at the Galleria"): stage entrances, spotlight rig,
  // north-balcony 5-lamp Bout Marquee, retro Bout Cards, per-boss lighting wash, and Victory finale.
  show: {
    fountainCenter: [20, 0, 18.6],
    // Four open diagonal court corners around the fountain (clear of the fountain basin, benches, planters, kiosks, and escalator).
    fountainFloodSpots: [
      [16.3, 0, 14.9],
      [23.7, 0, 14.9],
      [16.0, 0, 22.1],
      [24.0, 0, 22.1],
    ],
    // Dramatic open-court entrances for Boss Rush bosses (fodder still uses perimeter vents).
    stageSpawns: [
      { id: 'stageNorthWest', at: [14.2, 0, 26.8] },
      { id: 'stageNorthEast', at: [25.8, 0, 26.8] },
      { id: 'stageWest', at: [13.5, 0, 19.6] },
      { id: 'stageEast', at: [26.5, 0, 19.6] },
      { id: 'stageBalcony', at: [20.0, 6.3, 28.4], balcony: true },
      { id: 'stageFountain', at: [20.0, 2.35, 18.6], fountain: true },
    ],
    minSpawnDistanceFromPlayer: 8,
    spotlight: {
      durationSeconds: 3.6,
      fadeSeconds: 0.9,
      apexY: 9.85,
      baseRadius: 2.15,
      opacity: 0.17,
      ringInner: 1.55,
      ringOuter: 1.95,
      ringOpacity: 0.55,
    },
    // Persistent soft visibility halo following every living boss during dark fights.
    bossTracker: {
      apexY: 9.85,
      baseRadius: 1.45,
      opacity: 0.085,
      ringInner: 1.10,
      ringOuter: 1.42,
      ringOpacity: 0.44,
    },
    defeatBurst: {
      count: 140,
      speed: 6.4,
      ringRadius: 2.6,
      ringSeconds: 0.7,
    },
    // Retro 5-lamp Bout Marquee suspended beneath the north Upper Ring balcony lip, facing -Z toward player spawn.
    marquee: {
      x: 20,
      yBottom: 5.15,
      yTop: 5.92,
      zFront: 26.92,
      zBack: 27.04,
      width: 6.2,
      hangerTopY: 5.995,
      slots: [
        { id: 'janitor', short: 'MURRAY', accent: '#56e0e8', hex: 0x56e0e8 },
        { id: 'guard', short: 'KETTLE', accent: '#ff5d6c', hex: 0xff5d6c },
        { id: 'manager', short: 'DENNIS', accent: '#7cf29c', hex: 0x7cf29c },
        { id: 'influencer', short: 'SKYLAR', accent: '#f778d6', hex: 0xf778d6 },
        { id: 'lastCustomer', short: 'LORRAINE', accent: '#ffbe55', hex: 0xffbe55 },
      ],
    },
    boutCardSeconds: 3.1,
    // Round 1 calm after-hours arrival -> theatrical light-up (marquee bulb-by-bulb, searchlights, Opening Title Card) -> prep window.
    openingShow: {
      arrivalSeconds: 1.8,
      lightUpSeconds: 1.5,
      bulbStepSeconds: 0.25,
      musicAt: 3.0,
      clockInAt: 3.0,
      card: {
        kicker: 'SUNSET GALLERIA · AFTER HOURS',
        title: 'MANAGEMENT REVIEW',
        subtitle: '5 SENIOR STAFF · 1 SEALED ATRIUM · GEAR UP FOR BOUT 01',
        tagline: 'Spend your 3,000 pts around the Atrium. Hold Clock In whenever ready.',
        badge: 'AFTER HOURS · SEALED ATRIUM',
        code: 'BR',
        theme: 'overtime',
        accent: '#ffd23f',
        seconds: 4.2,
      },
    },
    boutCards: {
      janitor: {
        code: '01', theme: 'janitor', badge: 'CAUTION · WET FLOOR', accent: '#56e0e8', hex: 0x56e0e8,
        tagline: 'Wet floors ahead. Please do not slip into eternity.',
      },
      guard: {
        code: '02', theme: 'guard', badge: 'CODE RED · SECURITY', accent: '#ff5d6c', hex: 0xff5d6c,
        tagline: 'All exits sealed. Submit your receipt for immediate inspection.',
      },
      manager: {
        code: '03', theme: 'manager', badge: 'MEMO · MANDATORY', accent: '#7cf29c', hex: 0x7cf29c,
        tagline: 'Mandatory performance review. Overtime is non-negotiable.',
      },
      influencer: {
        code: '04', theme: 'influencer', badge: '● LIVE · 4K STREAM', accent: '#f778d6', hex: 0xf778d6,
        tagline: 'Broadcasting live from the Upper Ring. Do not blink.',
      },
      lastCustomer: {
        code: '05', theme: 'lastCustomer', badge: 'FINAL SALE · NO REFUNDS', stamp: 'NO REFUNDS', accent: '#ffbe55', hex: 0xffbe55,
        tagline: 'Closing time is not her problem. Stamp RETURNED to clock out.',
      },
      anchorTenant: {
        code: '86', theme: 'anchorTenant', badge: 'CH. 86 · SIGNAL OVERRIDE', stamp: 'OFF AIR', accent: '#ff2ea6', hex: 0xff2ea6,
        tagline: 'Grand Opening, Forever. All exits, refunds, and dawns have been cancelled.',
      },
      overtime: {
        code: 'OT', theme: 'overtime', badge: 'OVERTIME · 2X STAFF', stamp: 'DOUBLE SHIFT',
        kicker: 'OVERTIME · DOUBLE SHIFT', accent: '#ff6b57', hex: 0xff6b57,
        tagline: 'Two senior staff on the floor. Management demands maximum coverage.',
      },
    },
    // Per-boss Atrium colour grading wash (moody dark shadows with crisp mid-fight exposure & thin fog for combat visibility).
    stageGrades: {
      arrival: { exposure: 1.02, tint: [1.04, 1.00, 0.94], saturation: 1.04, contrast: 1.02, vignette: 0.04, fog: 0.0025, fogColor: 0xffe4c4, level: 0.22 },
      intermission: { exposure: 0.88, tint: [0.92, 0.90, 1.10], saturation: 1.14, contrast: 1.10, vignette: 0.16, fog: 0.0058, fogColor: 0x261d46, level: 0.72 },
      intro: { exposure: 0.76, tint: [0.84, 0.88, 1.04], saturation: 1.10, contrast: 1.14, vignette: 0.28, fog: 0.010, fogColor: 0x1a1530, level: 0.88 },
      hijack: { exposure: 0.68, tint: [1.12, 0.72, 1.18], saturation: 1.24, contrast: 1.20, vignette: 0.36, fog: 0.012, fogColor: 0x26082c, level: 0.94 },
      janitor: { exposure: 0.90, tint: [0.84, 1.04, 1.10], saturation: 1.10, contrast: 1.08, vignette: 0.14, fog: 0.0055, fogColor: 0x2ea8ba, level: 0.72 },
      guard: { exposure: 0.88, tint: [1.08, 0.88, 0.88], saturation: 1.12, contrast: 1.10, vignette: 0.18, fog: 0.0065, fogColor: 0x8e2430, level: 0.76 },
      lockdown: { exposure: 0.78, tint: [1.22, 0.74, 0.78], saturation: 1.20, contrast: 1.14, vignette: 0.26, fog: 0.0095, fogColor: 0xb81828, level: 0.90 },
      manager: { exposure: 0.92, tint: [0.88, 1.06, 0.92], saturation: 1.00, contrast: 1.10, vignette: 0.14, fog: 0.0055, fogColor: 0x3b8a58, level: 0.70 },
      influencer: { exposure: 0.90, tint: [1.08, 0.88, 1.14], saturation: 1.22, contrast: 1.10, vignette: 0.16, fog: 0.0065, fogColor: 0xa63ca0, level: 0.76 },
      lastCustomer: { exposure: 0.86, tint: [1.14, 0.88, 0.76], saturation: 1.14, contrast: 1.12, vignette: 0.20, fog: 0.0075, fogColor: 0xa84828, level: 0.80 },
      anchorTenant: { exposure: 0.82, tint: [1.06, 0.80, 1.18], saturation: 1.22, contrast: 1.16, vignette: 0.24, fog: 0.0085, fogColor: 0x481068, level: 0.86 },
      anchorTenantPhase3: { exposure: 0.80, tint: [1.16, 0.78, 1.22], saturation: 1.28, contrast: 1.18, vignette: 0.28, fog: 0.0095, fogColor: 0x76105e, level: 0.90 },
      overtime: { exposure: 0.84, tint: [1.14, 0.82, 0.96], saturation: 1.18, contrast: 1.14, vignette: 0.22, fog: 0.0080, fogColor: 0x8a1e4c, level: 0.84 },
      victory: { exposure: 1.16, tint: [1.14, 1.05, 0.84], saturation: 1.18, contrast: 1.04, vignette: 0.03, fog: 0.0035, fogColor: 0xffd27a, level: 0.92 },
    },
    // Real 3D Grand Atrium lighting states: dark dramatic dusk overhead with bright Atrium court point lights for crisp floor readability.
    worldLights: {
      arrival: { dusk: 0.08, skylightColor: 0xffe8c8, skylightEmissive: 0xffd8a8, skylightIntensity: 1.55, shaftColor: 0xffe4b8, shaftOpacity: 0.18, lampColor: 0xfff0d4, lampIntensity: 44, beams: [0xffbe55, 0x6c8cff], beamOpacity: 0 },
      intermission: { dusk: 0.66, skylightColor: 0x3b2c68, skylightEmissive: 0x4e3588, skylightIntensity: 1.18, shaftColor: 0x7e68d8, shaftOpacity: 0.14, lampColor: 0xffd0a8, lampIntensity: 38, beams: [0xffbe55, 0x6c8cff], beamOpacity: 0.11 },
      blackout: { dusk: 0.86, skylightColor: 0x1c1830, skylightEmissive: 0x2a2448, skylightIntensity: 0.62, shaftColor: 0x6c7aff, shaftOpacity: 0.07, lampColor: 0x5c5892, lampIntensity: 16, beams: [0x6cf0ff, 0xffd23f], beamOpacity: 0.24 },
      hijack: { dusk: 0.92, skylightColor: 0x180424, skylightEmissive: 0x8c1070, skylightIntensity: 1.15, shaftColor: 0xff2ea6, shaftOpacity: 0.18, lampColor: 0x8c2ea8, lampIntensity: 20, beams: [0xff2ea6, 0x3ef2ff], beamOpacity: 0.30 },
      janitor: { dusk: 0.64, skylightColor: 0x3ec8d8, skylightEmissive: 0x24a8bc, skylightIntensity: 1.18, shaftColor: 0x56e8f2, shaftOpacity: 0.16, lampColor: 0x8ef2ff, lampIntensity: 36, beams: [0x38e2f0, 0x9cfaff], beamOpacity: 0.14 },
      guard: { dusk: 0.72, skylightColor: 0x8f2438, skylightEmissive: 0xc42038, skylightIntensity: 1.20, shaftColor: 0xff4658, shaftOpacity: 0.16, lampColor: 0xff808a, lampIntensity: 34, beams: [0xff2844, 0x2c7cff], beamOpacity: 0.19 },
      lockdown: { dusk: 0.86, skylightColor: 0x6e0e1c, skylightEmissive: 0xff1c36, skylightIntensity: 1.48, shaftColor: 0xff2842, shaftOpacity: 0.20, lampColor: 0xff5a68, lampIntensity: 38, beams: [0xff1e38, 0x246eff], beamOpacity: 0.28 },
      manager: { dusk: 0.62, skylightColor: 0x62c484, skylightEmissive: 0x46b06e, skylightIntensity: 1.18, shaftColor: 0x80f0a8, shaftOpacity: 0.15, lampColor: 0xc8ffdc, lampIntensity: 38, beams: [0x5cf096, 0xe8fff0], beamOpacity: 0.14 },
      influencer: { dusk: 0.70, skylightColor: 0xd446b6, skylightEmissive: 0xe838c8, skylightIntensity: 1.38, shaftColor: 0xff62dc, shaftOpacity: 0.18, lampColor: 0xff94e8, lampIntensity: 38, beams: [0xff3cc8, 0x3ef2ff], beamOpacity: 0.22 },
      lastCustomer: { dusk: 0.78, skylightColor: 0xd96432, skylightEmissive: 0xf05828, skylightIntensity: 1.38, shaftColor: 0xff9a44, shaftOpacity: 0.20, lampColor: 0xffbe7a, lampIntensity: 36, beams: [0xffa634, 0xd8325c], beamOpacity: 0.22 },
      anchorTenant: { dusk: 0.86, skylightColor: 0x5c1488, skylightEmissive: 0xba188e, skylightIntensity: 1.50, shaftColor: 0xd636ff, shaftOpacity: 0.22, lampColor: 0xc472ff, lampIntensity: 36, beams: [0xff2ea6, 0x3ef2ff], beamOpacity: 0.26 },
      anchorTenantPhase3: { dusk: 0.90, skylightColor: 0x8a1068, skylightEmissive: 0xff2ea6, skylightIntensity: 1.78, shaftColor: 0x3ef2ff, shaftOpacity: 0.26, lampColor: 0xff78d4, lampIntensity: 42, beams: [0x3ef2ff, 0xff2ea6], beamOpacity: 0.32 },
      overtime: { dusk: 0.82, skylightColor: 0xb82064, skylightEmissive: 0xe8246e, skylightIntensity: 1.42, shaftColor: 0xff4c7a, shaftOpacity: 0.20, lampColor: 0xff86a8, lampIntensity: 38, beams: [0xff3458, 0xffd23f], beamOpacity: 0.24 },
      victory: { dusk: 0.0, skylightColor: 0xffe8ac, skylightEmissive: 0xffd264, skylightIntensity: 1.85, shaftColor: 0xffe48c, shaftOpacity: 0.26, lampColor: 0xfff0c2, lampIntensity: 44, beams: [0xffd23f, 0x7dffb0], beamOpacity: 0.22 },
    },
    searchlights: {
      corners: [
        [12.2, 9.75, 10.8],
        [27.8, 9.75, 10.8],
        [12.2, 9.75, 26.4],
        [27.8, 9.75, 26.4],
      ],
      length: 13.5,
      radius: 1.65,
    },
    // Round 6 True Victory finale: 3-stage Anchor Tenant ring-shatter collapse -> white-gold breaking dawn -> golden 1986 sunrise!
    victoryShow: {
      collapseBursts: [0.05, 0.85, 1.65],
      collapseColors: [0xff2ea6, 0x3ef2ff, 0xb05cff, 0xfff0f8],
      flashAt: 2.6,
      flashPeakSeconds: 0.32,
      flashFadeSeconds: 0.85,
      fountainBursts: [3.45, 4.05, 4.65],
      burstCount: 105,
      burstColors: [0xffd23f, 0x56e0e8, 0xf778d6, 0x7cf29c, 0xfff3c4],
      fadeFrom: 4.75,
      receiptSeconds: 5.4,
      fadeOutSeconds: 0.65,
      fadeZIndex: 25,
    },
  },
  // Grand Atrium stage (built by maps/mall/arenas.js; hidden outside Boss Rush).
  // Already in the Grand Atrium: RESTOCK-O-MATIC (NE north wall), GRAB-A-GUN (south arcade x 27),
  // Kiosk Kevin (south arcade x 9.14), Electrified Fountain Hazard (center), Rivet Rifle (west wall z 21.5),
  // and 5 perimeter/ring spawn vents.
  stage: {
    id: 'bossRushAtrium',
    name: 'Boss Rush',
    zones: ['atrium'],
    // South court facing north across the fountain toward Customer Service and the plaque (> 5 m from all spawns).
    playerSpawn: { at: [20, 0, 11.2], yaw: Math.PI },
    // One extra perimeter marker at the sealed south Hallway gate alcove for 6 total spawns.
    spawns: [
      { id: 'southGate', at: [15.5, 0, 7.6] },
    ],
    // North wall center under "THE GRAND ATRIUM" plaque (clear of storefronts x 15..18 and x 22.5..25.5, and 1 cm clear of the 2 cm wall stripe): x 18.4..22.0.
    desk: { along: 'x', center: 20.2, wallAt: 30.57, facing: -1, floorY: 0 },
    // North-west arcade corner (clear of west wall x 8 and NW vent x 12.3..13.7): body x 9.55..10.85, z 29.6..30.4.
    wardrobeMachine: { x: 10.2, wallZ: 30.4, facing: -1, floorY: 0 },
    // East blank walls clear of directory (z 8.6..9.8), east vent (z 11.3..12.7), storefronts, and escalator: reliable early/mid wall guns alongside Rivet Rifle.
    wallBuys: [
      { id: 'foamDartBlaster', weapon: 'foamDartBlaster', at: [31.98, 1.5, 10.55], normal: [-1, 0, 0] },
      { id: 'confettiCannon', weapon: 'confettiCannon', at: [31.98, 1.5, 27.8], normal: [-1, 0, 0] },
    ],
    // Upper Ring (y 6.3) south blank wall east of the Promenade shutter (x 14.5..32), kept below the upper south neon sign (y >= 8.21): all 4 attachment pegboards (0 floor colliders; wallAt 6.63 clears the 2 cm stripe at 6.62).
    attachmentDisplays: [
      { id: 'barrel', along: 'x', center: 17.5, wallAt: 6.63, facing: 1, floorY: 6.3, style: 'pegboard', width: 2.3, bottom: 0.72, top: 1.84,
        title: 'BARRELS', titleColor: '#ffd23f', items: ['extendedNozzle', 'sawnOff'] },
      { id: 'sight', along: 'x', center: 20.5, wallAt: 6.63, facing: 1, floorY: 6.3, style: 'pegboard', width: 2.3, bottom: 0.72, top: 1.84,
        title: 'SIGHTS', titleColor: '#63b3ff', items: ['laserPointer', 'zoomLens'] },
      { id: 'grip', along: 'x', center: 23.5, wallAt: 6.63, facing: 1, floorY: 6.3, style: 'pegboard', width: 2.3, bottom: 0.72, top: 1.84,
        title: 'GRIPS', titleColor: '#6ee7b7', items: ['gripTape', 'wristband'] },
      { id: 'magazine', along: 'x', center: 26.5, wallAt: 6.63, facing: 1, floorY: 6.3, style: 'pegboard', width: 2.3, bottom: 0.72, top: 1.84,
        title: 'MAGAZINES', titleColor: '#f472b6', items: ['jumboPack', 'speedLoader'] },
    ],
  },
} satisfies BossRushConfig;
