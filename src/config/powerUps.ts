// Employee incentives. Gameplay and presentation tuning live here; no map entries needed.
export type PowerUpTier = 'common' | 'jackpot';

export interface PowerUpThresholdConfig {
  min: number;
  max: number;
}

export interface PowerUpCreditConfig {
  kill: number;
  headshot: number;
  melee: number;
  multiKillBonus: number;
  multiKillSeconds: number;
}

export interface PowerUpJackpotConfig {
  firstRound: number;
  chance: number;
}

export interface PowerUpNeedWeightConfig {
  minFactor: number;
  maxFactor: number;
}

export interface PowerUpMeterConfig {
  heading: string;
  nearFullFraction: number;
  sound: string;
  readyLabel: string;
  cappedLabel: string;
  heldLabel: string;
  newDiscoveryLabel: string;
  discoveryToastSeconds: number;
}

export interface PowerUpClearanceFlashConfig {
  color: string;
  maxOpacity: number;
  dimOpacity: number;
  fadeOutSeconds: number;
}

export interface PowerUpClearanceFlickerConfig {
  seconds: number;
  lampLevel: number;
  neonLevel: number;
}

export interface PowerUpJackpotBeaconConfig {
  widthScale: number;
  heightScale: number;
}

export interface PowerUpVisualConfig {
  hover: number;
  bob: number;
  bobSpeed: number;
  spinSpeed: number;
  blinkLastSeconds: number;
  blinkHz: number;
  floorOffset: number;
  jackpotHover: number;
  jackpotBob: number;
  jackpotBobSpeed: number;
  jackpotSpinSpeed: number;
  jackpotTilt: number;
  jackpotHaloSpinSpeed: number;
  jackpotGlowScale: number;
  jackpotBeacon: PowerUpJackpotBeaconConfig;
  haloTiltX: number;
  haloTiltZ: number;
  haloOffsetY: number;
  ringRadius: number;
  ringTube: number;
  ringY: number;
  jackpotRingRadius: number;
  jackpotRingTube: number;
  commonEmissive: number;
  jackpotEmissive: number;
  darkColor: number;
  darkEmissive: number;
  creamColor: number;
  creamEmissive: number;
  cardboardColor: number;
  cardboardEmissive: number;
  goldColor: number;
  goldEmissive: number;
  goldEmissiveIntensity: number;
  markerHoverAboveTarget: number;
  markerRadius: number;
  clearanceFlash: PowerUpClearanceFlashConfig;
  clearanceFlicker: PowerUpClearanceFlickerConfig;
}

export interface PowerUpPaLine {
  kicker: string;
  text: string;
}

export interface PowerUpNeedConfig {
  startBelowFraction?: number;
  maxAtFraction?: number;
  maxMultiplier?: number;
  minRatio?: number;
  idealRatio?: number;
  maxRatio?: number;
  excludeKinds?: string[];
}

export interface PowerUpStaggerConfig {
  seconds: number;
  knockback: number;
  drag: number;
}

export interface PowerUpBonusConfig {
  perRoundZombie: number;
  roundTo: number;
}

export interface PowerUpTypeConfig {
  tier: PowerUpTier;
  name: string;
  color: number;
  weight: number;
  hint: string;
  summary: string;
  icon: string;
  sound: string;
  pa: PowerUpPaLine;
  magazineFraction?: number;
  seconds?: number;
  radius?: number;
  healing?: number;
  healPerSecond?: number;
  maxSeconds?: number;
  killExtension?: number;
  reloadMultiplier?: number;
  switchMultiplier?: number;
  speedMultiplier?: number;
  charges?: number;
  damageMultiplier?: number;
  stagger?: PowerUpStaggerConfig;
  shoveRadius?: number;
  shovePulseSeconds?: number;
  shoveStagger?: PowerUpStaggerConfig;
  damage?: number;
  healthFraction?: number;
  splatColors?: number[];
  splatCount?: number;
  fraction?: number;
  maxSaving?: number;
  targetRadius?: number;
  points?: number;
  ammoFraction?: number;
  behindMeters?: number;
  slowFraction?: number;
  slowSeconds?: number;
  attractRadius?: number;
  crossRadius?: number;
  giveUpSeconds?: number;
  bonus?: PowerUpBonusConfig;
  bossDamageFraction?: number;
  pointsMultiplier?: number;
  holdWhileQuiet?: boolean;
  bossDamageMultiplier?: number;
  need?: PowerUpNeedConfig;
  [key: string]: unknown;
}

export type PowerUpTypesConfig = {
  stockroomDelivery: PowerUpTypeConfig;
  paidBreak: PowerUpTypeConfig;
  shiftBonus: PowerUpTypeConfig;
  lossPrevention: PowerUpTypeConfig;
  inventoryLiquidation: PowerUpTypeConfig;
  employeeDiscount: PowerUpTypeConfig;
  mysteryShopper: PowerUpTypeConfig;
  spillCleanup: PowerUpTypeConfig;
  storeWideClearance: PowerUpTypeConfig;
  commissionDay: PowerUpTypeConfig;
  blackFriday: PowerUpTypeConfig;
};

export interface PowerUpConfig {
  firstRound: number;
  threshold: PowerUpThresholdConfig;
  credit: PowerUpCreditConfig;
  maxPerRound: number;
  lifetime: number;
  pickupRadius: number;
  floorTolerance: number;
  clearRadius: number;
  clearHeight: number;
  sightHeight: number;
  sightEpsilon: number;
  nearFullFraction: number;
  placementRadii: number[];
  placementDirections: number;
  jackpot: PowerUpJackpotConfig;
  needWeight: PowerUpNeedWeightConfig;
  meter: PowerUpMeterConfig;
  visual: PowerUpVisualConfig;
  types: PowerUpTypesConfig;
}

export const powerUps: PowerUpConfig = {
  firstRound: 2,
  threshold: { min: 12, max: 16 },
  credit: { kill: 1, headshot: 1.25, melee: 1.5, multiKillBonus: 0.25, multiKillSeconds: 0.6 },
  maxPerRound: 3,
  lifetime: 15,
  pickupRadius: 0.85,
  floorTolerance: 0.65,
  clearRadius: 0.38,
  clearHeight: 1.1,
  sightHeight: 0.5,
  sightEpsilon: 1e-6,
  nearFullFraction: 0.9,
  placementRadii: [0, 0.7, 1.4],
  placementDirections: 8,
  jackpot: { firstRound: 4, chance: 0.125 },
  // Global bounds on per-type need weighting (multiplies type.weight among eligible commons; never touches jackpots).
  needWeight: { minFactor: 1, maxFactor: 4 },
  meter: {
    heading: 'Employee of the hour',
    nearFullFraction: 0.8,
    sound: 'incentiveMeterReady',
    readyLabel: 'ALMOST DUE',
    cappedLabel: 'ROUND CAP · CAPPED',
    heldLabel: 'ON HOLD', // an active benefit row whose clock is waiting for shoppers (holdWhileQuiet)
    newDiscoveryLabel: 'NEW INCENTIVE',
    discoveryToastSeconds: 4.5,
  },
  visual: {
    hover: 0.82, bob: 0.09, bobSpeed: 2.8, spinSpeed: 1.2, blinkLastSeconds: 4, blinkHz: 5, floorOffset: 0.035,
    jackpotHover: 0.98, jackpotBob: 0.14, jackpotBobSpeed: 3.4, jackpotSpinSpeed: 2.0,
    jackpotTilt: 0.14, jackpotHaloSpinSpeed: -2.4, jackpotGlowScale: 1.38,
    jackpotBeacon: { widthScale: 1.65, heightScale: 1.4 },
    haloTiltX: Math.PI / 2 - 0.45, haloTiltZ: 0.3, haloOffsetY: 0.05,
    ringRadius: 0.44, ringTube: 0.025, ringY: -0.34,
    jackpotRingRadius: 0.54, jackpotRingTube: 0.036,
    commonEmissive: 0.78, jackpotEmissive: 0.95,
    darkColor: 0x202437, darkEmissive: 0.25,
    creamColor: 0xfff1d6, creamEmissive: 0.28,
    cardboardColor: 0xc28952, cardboardEmissive: 0.18,
    goldColor: 0xffe066, goldEmissive: 0xe6a119, goldEmissiveIntensity: 0.52,
    markerHoverAboveTarget: 0.45, markerRadius: 0.18,
    // dimOpacity: the black flash used instead when Comfort's "Dim instead of phone flashes" is on.
    clearanceFlash: { color: '#fff3c4', maxOpacity: 0.75, dimOpacity: 0.16, fadeOutSeconds: 0.55 },
    // The area's lights stutter (game/features/horror.js): lamps and neons drop to these levels on each "off" beat.
    clearanceFlicker: { seconds: 1.8, lampLevel: 0.12, neonLevel: 0.15 },
  },
  types: {
    stockroomDelivery: {
      tier: 'common', name: 'STOCKROOM DELIVERY', color: 0xffc04d, weight: 1,
      magazineFraction: 0.5,
      hint: 'REFILLS YOUR RESERVES',
      summary: 'Refills the reserve of every gun you carry and tops up the magazine in your hand.',
      icon: 'stockroom', sound: 'incentiveRestock',
      pa: { kicker: 'Employee incentive', text: 'Unscheduled stockroom delivery authorized. Please retain all packaging.' },
      need: { startBelowFraction: 0.85, maxAtFraction: 0.15, maxMultiplier: 4 },
    },
    paidBreak: {
      tier: 'common', name: 'PAID BREAK', color: 0x82efa2, weight: 1,
      seconds: 20, radius: 2.5, healing: 60, healPerSecond: 15,
      hint: 'HEAL INSIDE THE GREEN CIRCLE',
      summary: 'Projects a green circle on the floor that heals up to 60 HP over 20 s.',
      icon: 'cross', sound: 'incentiveRestock',
      pa: { kicker: 'Paid Break', text: 'A short recovery break is authorized inside the green circle. Seating is not provided.' },
      need: { startBelowFraction: 0.9, maxAtFraction: 0.25, maxMultiplier: 4 },
    },
    shiftBonus: {
      tier: 'common', name: 'SHIFT BONUS', color: 0x81e5b0, weight: 1,
      seconds: 12, maxSeconds: 24, killExtension: 1.5,
      reloadMultiplier: 1.6, switchMultiplier: 1.8, speedMultiplier: 1.25,
      hint: 'MOVE, RELOAD & SWAP FASTER · KILLS EXTEND',
      summary: 'Move, reload and swap weapons faster for 12 s; eliminations extend the timer.',
      icon: 'shift', sound: 'incentiveRestock',
      pa: { kicker: 'Shift Bonus', text: 'Productivity targets adjusted. Move, reload and swap faster; eliminations extend your shift.' },
    },
    lossPrevention: {
      tier: 'common', name: 'LOSS PREVENTION', color: 0xff92af, weight: 1,
      seconds: 25, charges: 3, damageMultiplier: 2, radius: 2.5,
      stagger: { seconds: 0.8, knockback: 2, drag: 8 },
      shoveRadius: 1.8, shovePulseSeconds: 0.35,
      shoveStagger: { seconds: 0.5, knockback: 4, drag: 6 },
      hint: 'HEAVY MELEE STAGGERS · SPRINT SHOVES SHOPPERS',
      summary: 'Your next 3 melee hits deal 2× damage and stagger the crowd around them, while sprinting shoves shoppers aside.',
      icon: 'shield', sound: 'incentiveSecurity',
      pa: { kicker: 'Loss Prevention', text: 'Enhanced crowd control authorized. Heavy blade strikes stagger, and sprinting clears the aisle.' },
    },
    inventoryLiquidation: {
      tier: 'common', name: 'INVENTORY LIQUIDATION', color: 0xff9454, weight: 1,
      seconds: 30, charges: 3, radius: 3, damage: 160, healthFraction: 0.45,
      splatColors: [0xff9454, 0xffd176], splatCount: 24,
      hint: 'YOUR NEXT KILLS BURST INTO NEARBY SHOPPERS',
      summary: 'Makes your next 3 eliminations burst outward and damage nearby shoppers.',
      icon: 'burst', sound: 'incentiveSecurity',
      pa: { kicker: 'Inventory Liquidation', text: 'Your next few eliminations include complimentary flying merchandise.' },
    },
    employeeDiscount: {
      tier: 'common', name: 'EMPLOYEE DISCOUNT', color: 0xe7b4ff, weight: 1,
      seconds: 30, fraction: 0.3, maxSaving: 300,
      hint: 'YOUR NEXT PURCHASE IS CHEAPER',
      summary: 'Saves 30% (up to 300 credits) on your next eligible purchase within 30 s.',
      icon: 'ticket', sound: 'incentiveRestock',
      pa: { kicker: 'Employee Discount', text: 'A discount on your next purchase. The offer will not last.' },
      need: { minRatio: 0.65, idealRatio: 0.9, maxRatio: 1.15, maxMultiplier: 3, excludeKinds: ['ammo', 'ammoCache', 'hazard'] },
    },
    mysteryShopper: {
      tier: 'common', name: 'MYSTERY SHOPPER', color: 0xf8ef83, weight: 1,
      seconds: 20, targetRadius: 30, points: 150, ammoFraction: 0.25,
      hint: 'ELIMINATE THE GOLD-MARKED SHOPPER',
      summary: 'Marks a nearby shopper in gold; eliminating them within 20 s pays 150 credits and ammo.',
      icon: 'eye', sound: 'incentiveSpill',
      pa: { kicker: 'Mystery Shopper', text: 'Management has identified a secret evaluator. Eliminate the gold-marked shopper for a bonus.' },
    },
    spillCleanup: {
      tier: 'common', name: 'SPILL CLEANUP', color: 0x6de5db, weight: 1,
      seconds: 18, radius: 2.2, behindMeters: 1.4, slowFraction: 0.35, slowSeconds: 0.2,
      // Shoppers are drawn THROUGH it: a non-boss within attractRadius (m, same floor, clear line, the spill nearer than you)
      // walks to it first, and is done with it once within crossRadius (m) of its middle (game/incentiveEffects.js).
      attractRadius: 10, crossRadius: 0.8, giveUpSeconds: 4, // (drawn this long without reaching it: something is in the way)
      hint: 'TEAL SPILL SLOWS SHOPPERS',
      summary: 'Drops a slippery teal spill behind you for 18 s. Nearby shoppers walk through it and slow down.',
      icon: 'spill', sound: 'incentiveSpill',
      pa: { kicker: 'Spill Cleanup', text: 'A slippery patch has been left behind you. Customers are advised to disregard this warning.' },
    },
    storeWideClearance: {
      tier: 'jackpot', name: 'STORE-WIDE CLEARANCE', color: 0xffe45e, weight: 1,
      // Clears the AREA the pickup lies in (map.areaAt: the Food Court, the Hallway...), on its floor only. `radius` is the
      // fallback for a map without areas. One flat credit, no per-kill pay: bonus.perRoundZombie x the round's wave size
      // (economy zombieCountForRound), rounded to bonus.roundTo, so it stays about a fifth of a round's income all game
      // (420 at round 4, 870 at round 10, 1,620 at round 20).
      radius: 28, bonus: { perRoundZombie: 30, roundTo: 10 }, bossDamageFraction: 0.45,
      splatColors: [0xffe45e, 0xff9f43, 0xffffff], splatCount: 22,
      hint: 'CLEARS THIS AREA · FLAT CLEARANCE CREDIT',
      summary: 'Jackpot: clears every non-boss shopper in this area of the floor for one flat credit that grows each round, and heavily wounds bosses there.',
      icon: 'clearance', sound: 'incentiveClearance',
      pa: { kicker: 'Jackpot · Clearance', text: 'Attention shoppers, everything on this floor must go. Management extends a flat clearance credit.' },
    },
    commissionDay: {
      tier: 'jackpot', name: 'COMMISSION DAY', color: 0xffd147, weight: 1,
      // holdWhileQuiet: the timer only runs while a zombie is up to fight (game/incentiveEffects.js), so a jackpot grabbed
      // at the end of a wave keeps its seconds for the next one.
      seconds: 20, pointsMultiplier: 2, holdWhileQuiet: true,
      hint: 'DOUBLE POINTS ON ALL PAYOUTS',
      summary: 'Jackpot: doubles all eligible point payouts for 20 s of fighting (the clock waits while no shopper is up).',
      icon: 'commission', sound: 'incentiveCommission',
      pa: { kicker: 'Jackpot · Commission Day', text: 'Commission Day is now open. All eligible associates are earning double on every transaction.' },
    },
    blackFriday: {
      tier: 'jackpot', name: 'BLACK FRIDAY', color: 0xff5252, weight: 1,
      seconds: 10, bossDamageMultiplier: 3, holdWhileQuiet: true,
      hint: 'ONE-HIT ELIMINATIONS · HEAVY BOSS DAMAGE',
      summary: 'Jackpot: one-hit kills non-boss shoppers and deals 3× damage to bosses for 10 s of fighting (the clock waits while no shopper is up).',
      icon: 'blackFriday', sound: 'incentiveBlackFriday',
      pa: { kicker: 'Jackpot · Black Friday', text: 'Doors are open. All stock moves on first contact; heavy markdowns apply to management.' },
    },
  },
};
