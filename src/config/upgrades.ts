// =============================================================================
// GUN UPGRADES CONFIG: Extended Warranty tiers + store attachments (prices: economy.ts `upgrades`).
// Separate from Build-A-Blaster (the one special mod per gun, later). Upgrades belong to the CARRIED gun:
// they stay through ammo buys and go when the gun is replaced or the run ends.
//
// Both are described with EFFECTS (multipliers on what the gun does), not raw stat paths, because guns
// store the same idea differently (the Confetti Cannon reloads shell by shell, the Nail Gun has no
// falloff...). weapons/upgrades.ts turns effects into the exact stat changes for one gun.
//
// WORDS ONLY: the multipliers below are never shown. What a tier or attachment does is told in `lines` next to it (one short line per upside
// or downside; `effect` says which multiplier sizes the {size} token, bands in config/effectWords.js).
//
// EFFECTS (all multipliers; 1 = unchanged):
//   damage        damage per hit (per pellet / dart / nail)
//   magazine      magazine size (rounded to a whole number; burst guns to whole bursts)
//   reload        reload time (shell-by-shell: every phase)
//   falloffRange  where damage starts and stops falling off (> 1 = carries further); needs a gun with falloff
//   hipSpread     hip-fire cone (bloom, movement, air, and a pellet gun's cone) WITHOUT changing aimed accuracy
//   adsSpread     accuracy while aiming down sights (< 1 = tighter)
//   adsTime       time to aim in/out
//   zoom          camera FOV while aimed (< 1 = more zoom)
//   recoil        camera kick + gun-model kick
// =============================================================================

/** One player-facing line of an upgrade (config/effectWords.js). */
export interface UpgradeLine {
  effect?: string;
  text: string;
  good?: boolean;
}

/** Effect multipliers by effect name (effects blocks). */
export type UpgradeEffects = Record<string, number>;

/** One Extended Warranty tier. */
export interface UpgradeTier {
  id: string;
  name: string;
  color: number;
  job?: string;
  effects: UpgradeEffects;
  lines: UpgradeLine[];
  holdsUntilRound?: number;
  claim?: boolean;
}

/** The Warranty Renewal block. */
export interface UpgradeRenewals {
  max: number;
  effects: UpgradeEffects;
  color: number;
  lines: UpgradeLine[];
}

/** Falloff added by an attachment to a gun that has none. */
export interface UpgradeFalloffIfNone {
  start: number;
  end: number;
  minMultiplier: number;
}

/** One store attachment. */
export interface UpgradeAttachment {
  slot: string;
  name: string;
  effects: UpgradeEffects;
  lines: UpgradeLine[];
  disallowBlast?: boolean;
  falloffIfNone?: UpgradeFalloffIfNone;
}

/** One attachment slot. */
export interface UpgradeAttachmentSlot {
  name: string;
  store: string;
}

/** Extended Warranty claim PA lines. */
export interface UpgradeClaimPaConfig {
  kicker: string;
  lines: string[];
}

/** The upgrade config shape. */
export interface UpgradeConfig {
  tiers: UpgradeTier[];
  renewals: UpgradeRenewals;
  transfer: { feeFraction: number };
  claimPa: UpgradeClaimPaConfig;
  attachmentSlots: Record<string, UpgradeAttachmentSlot>;
  attachments: Record<string, UpgradeAttachment>;
}

export const upgrades: UpgradeConfig = {
  // EXTENDED WARRANTY: bought one tier at a time at the Customer Service desk, for the gun in your hand. The SUPPORT upgrade: a Build-A-Blaster build
  // (config/workshop.js qualities) is the big one, so a warranty keeps any gun relevant and stacks with a build.
  // Each tier lets a gun kill in the same number of shots as a plain gun does at round 8, up to
  // `holdsUntilRound` (tests/upgrades.test.js checks that against economy's zombie health).
  // Each tier has a JOB: Deluxe is handling (a bigger magazine and a quicker reload), Premium is damage, Platinum is more damage plus a claim.
  // A later tier keeps at least the handling of the one before (tests/warranty.test.js), and adds a little more of it.
  // `claim`: once per round, a gun that runs completely dry gets its ammo replaced for free (game/warranty.js).
  tiers: [
    { id: 'standard', name: 'Standard', color: 0x6b7280, effects: {}, lines: [], holdsUntilRound: 8 }, // every gun starts here
    { id: 'deluxe', name: 'Deluxe', job: 'Handling', color: 0xb9bec6, effects: { damage: 1.1, magazine: 1.25, reload: 0.85 }, holdsUntilRound: 9,
      lines: [{ effect: 'magazine', text: '{Size} bigger magazine' }, { effect: 'reload', text: 'Reloads {size} faster' }, { effect: 'damage', text: '{Size} more damage' }] },
    // A tier REPLACES the one before (weapons/upgrades.ts withTier), so each keeps at least the previous tier's handling: Premium used to
    // shrink Deluxe's magazine (1.25 -> 1.1) and take its faster reload away (docs/archive/balance-review.md, P1).
    { id: 'premium', name: 'Premium', job: 'Damage', color: 0xdf9f1f, effects: { damage: 1.45, magazine: 1.3, reload: 0.85 }, holdsUntilRound: 12,
      lines: [{ effect: 'damage', text: '{Size} more damage' }, { effect: 'magazine', text: '{Size} bigger magazine' }, { effect: 'reload', text: 'Reloads {size} faster' }] },
    { id: 'platinum', name: 'Platinum', job: 'Damage and claims', color: 0xf2eefc, effects: { damage: 1.9, magazine: 1.35, reload: 0.8 }, holdsUntilRound: 16, claim: true, // (damage was 1.65: 14% over Premium for 6,000; docs/economy-report.md, C. Magazine 1.15 -> 1.35, reload 0.9 -> 0.8: P1)
      lines: [{ effect: 'damage', text: '{Size} more damage' }, { effect: 'magazine', text: '{Size} bigger magazine' }, { effect: 'reload', text: 'Reloads {size} faster' }, { text: 'Run dry? Ammo replaced free, once a round' }] },
  ],

  // WARRANTY RENEWALS: past Platinum, bought again and again at the Customer Service desk (prices: economy.ts upgrades.renewals). Each one multiplies
  // the gun's damage and magazine a little more, so points still matter late in a run.
  renewals: { max: 10, effects: { damage: 1.09, magazine: 1.03 }, color: 0xd9885a, // (damage was 1.06: less than one round of zombie health growth, x1.075)
    lines: [{ effect: 'damage', text: '{Size} more damage' }, { effect: 'magazine', text: '{Size} bigger magazine' }] },

  // TRANSFER: a warranty left behind by a gun you replaced stays on file; the desk moves it onto the gun in hand for this share of that tier's price.
  transfer: { feeFraction: 0.25 },

  // What the warranty says (PA lines; {gun} is the gun's name, entry 0 is the original line).
  claimPa: {
    kicker: 'Customer Service',
    lines: [
      'Warranty claim approved for your {gun}. Ammunition has been replaced. Terms apply.',
      'Warranty claim approved for your {gun}. Fresh ammunition has been issued at no retail charge.',
      'Warranty claim approved for your {gun}. Replacement rounds are billed to store shrinkage.',
      'Warranty claim approved for your {gun}. Please retain your Platinum receipt for future depletion.',
      'Warranty claim approved for your {gun}. Magazine restocked under normal wear and mayhem.',
      'Warranty claim approved for your {gun}. Customer Service appreciates your continued survival.',
      'Warranty claim approved for your {gun}. Extended coverage does not cover operator panic.',
      'Warranty claim approved for your {gun}. Ammunition replenished pending audit review.',
    ],
  },

  // STORE ATTACHMENTS: one per slot. First purchase unlocks free fitting at that store for the run;
  // fitting another attachment in the same slot replaces it. `fits` is worked out per gun (an
  // attachment that would do nothing on a gun isn't offered for it).
  attachmentSlots: {
    barrel: { name: 'Barrel', store: 'Mega Mart hardware' },
    sight: { name: 'Sight', store: 'Byte Me Electronics' },
    grip: { name: 'Grip', store: 'Good Sports' },
    magazine: { name: 'Magazine', store: 'Play Time Toys' },
  },
  attachments: {
    extendedNozzle: {
      slot: 'barrel', name: 'Extended Nozzle', effects: { falloffRange: 1.6, adsTime: 1.1 },
      lines: [{ effect: 'falloffRange', text: 'Damage carries {size} further' }, { effect: 'adsTime', good: false, text: 'Aims {size} slower' }],
    },
    sawnOff: {
      slot: 'barrel', name: 'Sawn-Off', effects: { damage: 1.2, falloffRange: 0.65 }, disallowBlast: true,
      lines: [{ effect: 'damage', text: '{Size} more damage' }, { effect: 'falloffRange', good: false, text: 'Damage fades {size} sooner' }],
      // On a gun with no falloff (the Nail Gun) it adds this one instead.
      falloffIfNone: { start: 8, end: 22, minMultiplier: 0.65 },
    },
    laserPointer: {
      slot: 'sight', name: 'Laser Pointer', effects: { hipSpread: 0.65 },
      lines: [{ effect: 'hipSpread', text: 'Hip fire {size} tighter' }],
    },
    zoomLens: {
      slot: 'sight', name: 'Zoom Lens', effects: { headshotMultiplier: 1.2, zoom: 0.9, adsTime: 1.1 },
      lines: [{ effect: 'headshotMultiplier', text: '{Size} more headshot damage' }, { effect: 'zoom', text: '{Size} more zoom' }, { effect: 'adsTime', good: false, text: 'Aims {size} slower' }],
    },
    gripTape: {
      slot: 'grip', name: 'Grip Tape', effects: { recoil: 0.65 },
      lines: [{ effect: 'recoil', text: '{Size} less recoil' }],
    },
    wristband: {
      slot: 'grip', name: 'Wristband', effects: { adsTime: 0.7, recoil: 1.1 },
      lines: [{ effect: 'adsTime', text: 'Aims {size} faster' }, { effect: 'recoil', good: false, text: '{Size} more recoil' }],
    },
    jumboPack: {
      slot: 'magazine', name: 'Jumbo Pack', effects: { magazine: 1.5, reload: 1.2 },
      lines: [{ effect: 'magazine', text: '{Size} bigger magazine' }, { effect: 'reload', good: false, text: 'Reloads {size} slower' }],
    },
    speedLoader: {
      slot: 'magazine', name: 'Speed Loader', effects: { reload: 0.65, magazine: 0.9 },
      lines: [{ effect: 'reload', text: 'Reloads {size} faster' }, { effect: 'magazine', good: false, text: '{Size} smaller magazine' }],
    },
  },
};
