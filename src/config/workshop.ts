import { fillSize } from './effectWords.ts';
import type { UpgradeEffects } from './upgrades.ts';
// (The Limited Editions, Party Trap and Clearance Rack, were removed on 15 November 2026: a shopping bag carries an item from Kevin's cart
// now, config/kiosk.ts bagDrops and game/bagDrops.js.)

export interface WorkshopQualityConfig {
  id: string;
  name: string;
  minKills: number;
  power: number;
  gun: UpgradeEffects;
  heartCooldown?: number;
  bulge?: boolean;
}

export interface WorkshopStageConfig {
  id: string;
  at: number;
  label: string;
}

export interface WorkshopSpectacleConfig {
  partyColors: number[];
  partySeconds: number;
  bulbSeconds: number;
  jingleSeconds: number;
  jingleRange: number;
  beltSpeed: number;
  fillSeconds: number;
  fluffTurnSpeed: number;
  flapOpenAngle: number;
  flapSeconds: number;
  leverSeconds: number;
  tankDeathSeconds: number;
  tankDeathSpin: number;
  tankDeathArc: number;
}

export interface WorkshopPaLineConfig {
  kicker: string;
  text: string;
}

export interface WorkshopRitualPaConfig {
  start: WorkshopPaLineConfig;
  restuff: WorkshopPaLineConfig;
  qualities: Record<string, WorkshopPaLineConfig>;
  stages: Record<string, WorkshopPaLineConfig>;
  ready: WorkshopPaLineConfig;
  readyAgain: WorkshopPaLineConfig;
  waiting: WorkshopPaLineConfig;
  collect: WorkshopPaLineConfig;
  collectAgain: WorkshopPaLineConfig;
}

export interface WorkshopRitualConfig {
  maxSeconds: number;
  secondsPerKill: number;
  qualities: WorkshopQualityConfig[];
  stages: WorkshopStageConfig[];
  catchUpSeconds: number;
  gunScale: number;
  spectacle: WorkshopSpectacleConfig;
  loaner: { weapon: string; name: string };
  loanerNotes: { returned: string; lost: string };
  chuteDropHeight: number;
  pa: WorkshopRitualPaConfig;
  remarks: Record<string, string>;
}

// THE RITUAL (game/features/workshopRitual.js): hand a gun over, fight for it, collect it at the Naming Booth.
export const workshopRitual: WorkshopRitualConfig = {
  maxSeconds: 30, // how long a ritual runs with nobody fighting
  secondsPerKill: 1, // each kill in the room takes this much off the clock (it still fills the gauge)
  // The gauge: kills in the room set the quality. Listed lowest first; the last one reached wins.
  qualities: [
    // power: how hard the stuffing's effect hits. gun: what the BUILD does to the gun itself (config/upgrades.ts effects), so a build is the big
    // power-up (more than an Extended Warranty tier) and the stuffing and Heart are what make it yours.
    { id: 'understuffed', name: 'Understuffed', minKills: 0, power: 1, gun: { damage: 1.5, magazine: 1.2 } },
    { id: 'regular', name: 'Regular', minKills: 4, power: 1.35, gun: { damage: 1.7, magazine: 1.2 } },
    { id: 'extraStuffed', name: 'Extra Stuffed', minKills: 9, power: 1.7, gun: { damage: 1.9, magazine: 1.3 } },
    { id: 'overstuffed', name: 'Overstuffed', minKills: 15, power: 2.1, gun: { damage: 2.2, magazine: 1.3 }, heartCooldown: .5, bulge: true }, // heartCooldown: x the Heart's cooldown
  ],
  // Where your gun is along the conveyor (fraction of maxSeconds).
  stages: [
    { id: 'intake', at: 0, label: 'On the conveyor' },
    { id: 'stuffing', at: .2, label: 'Being stuffed' },
    { id: 'heart', at: .55, label: 'Getting its heart' },
    { id: 'stitching', at: .8, label: 'Being stitched up' },
  ],
  catchUpSeconds: 2.5, // once it's done: how long the gun takes from the belt to the Naming Booth (then it comes back to you)
  gunScale: 1.6, // the gun on the conveyor
  // RITUAL MODE (game/features/workshopSpectacle.js). Party colours go on the hall's two existing lamps, so it adds no lights.
  spectacle: {
    partyColors: [0xff4e92, 0x54e4cd, 0xffcf51, 0x8b79fd],
    partySeconds: .9, // how long the lamps hold each colour
    bulbSeconds: .22, // how often the bulb string steps along
    jingleSeconds: 6, // the jingle repeats over the fighting
    jingleRange: 26, // metres from the tank at which it fades out
    beltSpeed: 1.4, // slats per second
    fillSeconds: .5, // how fast the tank catches up with the gauge
    fluffTurnSpeed: .5, // radians per second
    flapOpenAngle: .9, flapSeconds: .35, // the chute's flap, and how fast it moves
    leverSeconds: .25,
    tankDeathSeconds: .85, // a kill in the room flying into the tank
    tankDeathSpin: 7, // radians over the flight
    tankDeathArc: 1.1, // metres above the straight line
  },
  // Lent to a player who hands over their only gun, taken back at collection. Plain: no upgrades can be bought for it.
  loaner: { weapon: 'stapleGun', name: 'Courtesy Loaner' },
  // Printed on the Birth Certificate when the Loaner was lent.
  loanerNotes: {
    returned: 'Courtesy Loaner returned. Late fee waived, this once.',
    lost: 'Courtesy Loaner not returned. Late fee: everything you own.',
  },
  chuteDropHeight: 1.5, // a return falls this far out of the hatch (replaces rising from the floor)
  // PA lines. {gun} and {name} are filled in by the ritual. A quality's line plays when the gauge first reaches it.
  pa: {
    start: { kicker: 'Build-A-Blaster', text: 'One {gun} on the conveyor. Please keep the room busy.' },
    restuff: { kicker: 'Build-A-Blaster', text: '{name} is back in for alterations. Please keep the room busy.' },
    qualities: {
      regular: { kicker: 'Build-A-Blaster', text: 'The tank is coming along nicely. Regular.' },
      extraStuffed: { kicker: 'Build-A-Blaster', text: 'Extra Stuffed. A staff member has been told to stand back.' },
      overstuffed: { kicker: 'Build-A-Blaster', text: 'Overstuffed. We cannot be held responsible.' },
    },
    stages: {
      stuffing: { kicker: 'Build-A-Blaster', text: 'Now adding the stuffing. Do not be alarmed by the noise.' },
      heart: { kicker: 'Build-A-Blaster', text: 'Fitting the heart. Everyone make a wish.' },
      stitching: { kicker: 'Build-A-Blaster', text: 'Stitching up. Nearly there.' },
    },
    ready: { kicker: 'Build-A-Blaster', text: 'Your {gun} is done. Coming back to you now.' },
    readyAgain: { kicker: 'Build-A-Blaster', text: '{name} is done. Coming back to you now.' },
    waiting: { kicker: 'Build-A-Blaster', text: 'Your order is waiting at the Naming Booth. Collecting it would replace your {gun}.' },
    collect: { kicker: 'Build-A-Blaster', text: 'Please welcome {name} to the family.' },
    collectAgain: { kicker: 'Build-A-Blaster', text: '{name} has been altered. Please do not tell them.' },
  },
  // What the Birth Certificate says under the details.
  remarks: {
    understuffed: 'A little light. We love them anyway.',
    regular: 'Healthy, loud and ready to go home.',
    extraStuffed: 'A big one. Mind the seams.',
    overstuffed: 'The doctors are concerned.',
  },
};

export interface OrderFormConfig {
  buildBlurb: string;
  deniedSeconds: number;
  closeDistance: number;
}

// The order form at the bench (game/features/workshopOrderForm.js, ui/orderForm.js).
export const orderForm: OrderFormConfig = {
  buildBlurb: fillSize('A built blaster hits {size} harder and holds more ammo.', workshopRitual.qualities[0].gun.damage),
  deniedSeconds: .6, // how long "not enough points" shows
  closeDistance: 3, // metres from the bench before the form closes itself (matches fittingRoomPicker)
};

export interface WorkshopReachConfig {
  chestHeight: number;
  missOffset: number;
  floorSearch: number;
}

// Where a stuffing goes off, in metres (game/features/workshopStuffings.js).
export const workshopReach: WorkshopReachConfig = {
  chestHeight: 1.1, // above a zombie's feet: its line of sight, and where its pops appear
  missOffset: .15, // out from a wall, for a Last Round that missed
  floorSearch: 5, // below a spot, for the floor under a puddle
};

// STUFFINGS: what a build does. Each round the bins offer todayCount of what is stocked. stockedBy = the zone that has to be owned (null = always).
// gunSeconds = damage as seconds of the gun's own fire (weapons/gunStats.ts gunPower), scaled again by the build's power.
// (WORDS ONLY, config/effectWords.ts: a blurb's {size} is filled from `blurbRatio`, the multiplier it describes, which is never shown.)
export interface WorkshopStuffingPopConfig {
  colors: number[];
  count: number;
  speed: number;
  size: number;
}

export interface WorkshopStuffingBaseConfig {
  name: string;
  stockedBy: string | null;
  defaultHeart: string;
  color: number;
  sound: string;
  blurb: string;
  blurbRatio?: number;
  pop: WorkshopStuffingPopConfig;
}

export interface SmoothieStuffingConfig extends WorkshopStuffingBaseConfig {
  slow: { seconds: number; fraction: number; radius: number };
  vulnerable: { multiplier: number };
}

export interface FryerOilStuffingConfig extends WorkshopStuffingBaseConfig {
  burn: {
    gunSeconds: number;
    seconds: number;
    tickSeconds: number;
    radius: number;
    emberSeconds: number;
    ember: WorkshopStuffingPopConfig;
  };
}

export interface NeonTubeStuffingConfig extends WorkshopStuffingBaseConfig {
  chain: {
    gunSeconds: number;
    jumps: number;
    maxJumps: number;
    range: number;
    falloff: number;
    width: number;
    seconds: number;
    maxFraction: number;
  };
}

export interface PopcornButterStuffingConfig extends WorkshopStuffingBaseConfig {
  puddle: {
    radius: number;
    seconds: number;
    slowFraction: number;
    slowSeconds: number;
    maxPuddles: number;
    lift: number;
    opacity: number;
    slipSeconds: number;
    slipDrag: number;
    slipImmuneSeconds: number;
    fallenHeadshotMultiplier: number;
    slipAngle: number;
    bubbleSeconds: number;
  };
}

export interface AntifreezeStuffingConfig extends WorkshopStuffingBaseConfig {
  chill: { seconds: number; fraction: number; radius: number };
  shatter: { gunSeconds: number; maxTargets: number; splashRadius: number; splashGunSeconds: number };
}

export interface GlitterStuffingConfig extends WorkshopStuffingBaseConfig {
  confuse: {
    seconds: number;
    maxSeconds: number;
    radius: number;
    maxTargets: number;
    gunSeconds: number;
    sparkleSeconds: number;
    sparkle: WorkshopStuffingPopConfig;
  };
}

export type WorkshopStuffingsConfig = {
  smoothie: SmoothieStuffingConfig;
  fryerOil: FryerOilStuffingConfig;
  neonTube: NeonTubeStuffingConfig;
  popcornButter: PopcornButterStuffingConfig;
  antifreeze: AntifreezeStuffingConfig;
  glitter: GlitterStuffingConfig;
};

const SMOOTHIE_VULNERABLE = 1.25;
const BUTTER_FALLEN_HEADSHOT = 2;
export const workshopStuffings: WorkshopStuffingsConfig = {
  smoothie: {
    name: 'Smoothie', stockedBy: null, defaultHeart: 'headshot', color: 0xff7fb2, sound: 'stuffingSmoothie', blurb: 'Slows zombies, and they take {size} more from everything', blurbRatio: SMOOTHIE_VULNERABLE,
    slow: { seconds: 3, fraction: .55, radius: 2.5 },
    vulnerable: { multiplier: SMOOTHIE_VULNERABLE }, // while slowed, every hit on it (any gun, any source) does this much more
    pop: { colors: [0xff7fb2, 0xffd1e3, 0xfff3d4], count: 8, speed: 1.6, size: .05 },
  },
  fryerOil: {
    name: 'Fryer Oil', stockedBy: 'foodCourt', defaultHeart: 'lastRound', color: 0xff5a1a, sound: 'stuffingFryer', blurb: 'Sets the target burning',
    burn: { gunSeconds: .35, seconds: 3, tickSeconds: .5, radius: 1.2, emberSeconds: .25,
      ember: { colors: [0xff8a1f, 0xffd24a], count: 3, speed: 1.1, size: .035 } },
    pop: { colors: [0xff8a1f, 0xffd24a, 0xff4d1f], count: 8, speed: 2, size: .05 },
  },
  neonTube: {
    name: 'Neon Tube', stockedBy: 'megaMart', defaultHeart: 'headshot', color: 0x4fe0ff, sound: 'stuffingNeon', blurb: 'Arcs from zombie to zombie, hard',
    chain: { gunSeconds: .25, jumps: 3, maxJumps: 6, range: 6, falloff: .85, width: .05, seconds: .25, maxFraction: .6 }, // width, seconds: how fat the arc is and how long it stays. maxFraction: one arc never takes more than this share of a zombie's health, so a big gun's arc can't delete one
    pop: { colors: [0x4fe0ff, 0xc9f5ff, 0xff4fd8], count: 8, speed: 2.4, size: .045 },
  },
  popcornButter: {
    name: 'Popcorn Butter', stockedBy: 'cinema', defaultHeart: 'reload', color: 0xfff2b8, sound: 'stuffingButter', blurb: 'Zombies slip and fall; headshots on a fallen one do {size} more', blurbRatio: BUTTER_FALLEN_HEADSHOT,
    // Spill Cleanup's zone, per proc: anything on it keeps being slowed while it stands there, and slips. slip*: a zombie crossing the puddle slides and
    // falls for slipSeconds (steering lost, speed kept; drag = how fast the slide dies), then can't slip again for slipImmuneSeconds. While it's down,
    // headshots do fallenHeadshotMultiplier. slipAngle: how far back it lies.
    puddle: { radius: 1.8, seconds: 6, slowFraction: .35, slowSeconds: .2, maxPuddles: 3, lift: .03, opacity: .55,
      slipSeconds: 1.1, slipDrag: .8, slipImmuneSeconds: 2.5, fallenHeadshotMultiplier: BUTTER_FALLEN_HEADSHOT, slipAngle: Math.PI / 2 - .15, bubbleSeconds: .3 },
    pop: { colors: [0xffd24a, 0xfff1a8, 0xe0a526], count: 8, speed: 1.4, size: .05 },
  },
  antifreeze: {
    name: 'Antifreeze', stockedBy: 'parkingLot', defaultHeart: 'headshot', color: 0x7dff9a, sound: 'stuffingFreeze', blurb: 'Chills zombies, then a second proc shatters them',
    // A slowed zombie (by anything) shatters and loses the slow; one that isn't slowed is chilled. A shatter also hits (and chills) what stands round it.
    chill: { seconds: 3, fraction: .5, radius: 2.2 },
    shatter: { gunSeconds: .32, maxTargets: 4, splashRadius: 2.2, splashGunSeconds: .12 },
    pop: { colors: [0x7dff9a, 0xd7ffe6, 0x49c9ff], count: 10, speed: 2.8, size: .05 },
  },
  glitter: {
    name: 'Glitter', stockedBy: 'departmentStore', defaultHeart: 'lastRound', color: 0xe08bff, sound: 'stuffingGlitter', blurb: 'Confused zombies fight each other',
    // gunSeconds = how hard a confused zombie hits. Its behaviour is zombies/confusion.ts (numbers: config/zombies.js zombieConfusion).
    confuse: { seconds: 3, maxSeconds: 6, radius: 2.2, maxTargets: 3, gunSeconds: .06, sparkleSeconds: .3,
      sparkle: { colors: [0xe08bff, 0xfff3d4, 0x8bd8ff], count: 3, speed: .9, size: .03 } },
    pop: { colors: [0xe08bff, 0xff8bd8, 0xfff3d4, 0x8bd8ff], count: 14, speed: 2.2, size: .04 },
  },
};
export const todayCount = 3; // bins open per round

export type WorkshopStuffingId = keyof WorkshopStuffingsConfig;
export type WorkshopStuffingConfig = WorkshopStuffingsConfig[WorkshopStuffingId];

export function isStuffingId(id: string): id is WorkshopStuffingId {
  return Object.hasOwn(workshopStuffings, id);
}

/** Look up a stuffing config by id, or undefined if unknown. */
export function stuffingById(id: string): WorkshopStuffingConfig | undefined {
  return isStuffingId(id) ? workshopStuffings[id] : undefined;
}

/** A stuffing's blurb for the order form, its {size} filled from the bands in config/effectWords.ts. */
export const stuffingBlurb = (id: string): string => {
  const stuffing = stuffingById(id);
  if (!stuffing) throw new Error(`workshop: unknown stuffing "${id}"`);
  return fillSize(stuffing.blurb, stuffing.blurbRatio);
};

// What a stuffing's effect LOOKS like (zombies/statusTint.js, and the fx in game/features/workshopStuffings.js). Pure looks: nothing here changes play.
// tint: the glow a zombie's whole model gets while the effect is on it (emissive colour x strength). flicker: how fast it flickers, per second.
export interface WorkshopStuffingLookTintConfig {
  color?: number;
  strength: number;
  flicker?: number;
  hueSpeed?: number;
}

export interface WorkshopStuffingLookPopConfig {
  colors: number[];
  count: number;
  speed: number;
  size: number;
}

export interface WorkshopStuffingLookFlashConfig {
  seconds: number;
  size: number;
  opacity: number;
}

export interface WorkshopStuffingLookConfig {
  burn: WorkshopStuffingLookTintConfig;
  antifreeze: WorkshopStuffingLookTintConfig;
  smoothie: WorkshopStuffingLookTintConfig;
  butter: WorkshopStuffingLookTintConfig;
  shock: WorkshopStuffingLookTintConfig;
  glitter: WorkshopStuffingLookTintConfig;
  flame: WorkshopStuffingLookPopConfig;
  frost: WorkshopStuffingLookPopConfig;
  drip: WorkshopStuffingLookPopConfig;
  bubble: WorkshopStuffingLookPopConfig;
  hearts: WorkshopStuffingLookPopConfig;
  flash: WorkshopStuffingLookFlashConfig;
  statusSeconds: number;
}

export const stuffingLook: WorkshopStuffingLookConfig = {
  burn: { color: 0xff5a1a, strength: .8, flicker: 13 },
  antifreeze: { color: 0x8fe8ff, strength: .6 },
  smoothie: { color: 0xff6fb0, strength: .5 },
  butter: { color: 0xffd24a, strength: .35 },
  shock: { color: 0x5fe3ff, strength: .7, flicker: 18 }, // Electrified Fountain slow
  glitter: { strength: .65, hueSpeed: .9 }, // a rainbow that cycles
  flame: { colors: [0xff5a1a, 0xffb02e, 0xffe27a], count: 2, speed: 1.6, size: .06 }, // flames licking up a burning zombie
  frost: { colors: [0xeafcff, 0x8fe8ff, 0xffffff], count: 18, speed: 3.4, size: .07 }, // the ice burst when one shatters
  drip: { colors: [0xff6fb0, 0xffd1e3], count: 2, speed: .6, size: .05 }, // pink goo dripping off a slowed zombie
  bubble: { colors: [0xffe27a, 0xfff6c4], count: 2, speed: 1, size: .045 }, // bubbles popping on the butter
  hearts: { colors: [0xff8bd8, 0xffffff, 0x8bd8ff], count: 2, speed: 1.2, size: .05 }, // glitter's hearts floating up
  flash: { seconds: .18, size: .55, opacity: .5 }, // the burst of light where a build fires
  statusSeconds: .15, // how often the ongoing looks (flames, drips, hearts) puff
};

// HEARTS: when a build fires. strength multiplies the stuffing; cooldownSeconds stops a fast gun firing it every shot.
export interface WorkshopHeartConfig {
  name: string;
  blurb: string;
  strength: number;
  cooldownSeconds: number;
  nearRange?: number;
  everyKills?: number;
}

export const workshopHearts: Record<string, WorkshopHeartConfig> = {
  headshot: { name: 'Headshot', blurb: 'Fires on a headshot', strength: 1, cooldownSeconds: .75 },
  lastRound: { name: 'Last Round', blurb: 'Fires on the last round in the magazine', strength: 1.5, cooldownSeconds: 0 },
  reload: { name: 'Reload', blurb: 'Fires a big blast when you reload with zombies close', strength: 2.5, cooldownSeconds: 3, nearRange: 6 }, // nearRange: a living zombie this close (metres)
  everyTenth: { name: 'Every 5th', blurb: 'Fires on every 5th kill with this gun', strength: 2.5, cooldownSeconds: 0, everyKills: 5 }, // (the id keeps its old name: saved names and combos use it)
};

/** Whether a Heart can ever fire on `def` (null = available; string = why not). */
export function heartBlockReason(heartId: string, def: { cone?: unknown; blast?: unknown; fuel?: unknown } | null | undefined): string | null {
  if (!def) return null;
  if (heartId === 'headshot' && (def.cone || def.blast)) return 'Body shots only';
  if (heartId === 'reload' && def.fuel) return 'No reload';
  return null;
}

// Every finished gun gets a name at the Naming Booth, and keeps it through a re-stuff. A run uses each name once while any are left.
export const workshopNames: string[] = ['Gerald', 'Doris', 'Mavis', 'Todd', 'Nigel', 'Beverly', 'Clive', 'Agnes', 'Stanley', 'Rhonda', 'Gus', 'Mildred',
  'Dale', 'Phyllis', 'Norman', 'Bernice', 'Wendell', 'Trudy', 'Earl', 'Hortense', 'Steve', 'Lorraine', 'Vern', 'Gladys'];

// What a Stuffing and Heart make together: the model name on the Birth Certificate and the receipt.
const workshopComboNames: Record<string, Record<string, string>> = {
  smoothie: { headshot: 'Brain Freeze', lastRound: 'Last Sip', reload: 'Free Refill', everyTenth: 'Punch Card' },
  fryerOil: { headshot: 'Hot Head', lastRound: 'Final Fry', reload: 'Grease Fire', everyTenth: 'Combo Meal' },
  neonTube: { headshot: 'Bright Idea', lastRound: 'Closing Time', reload: 'Power Surge', everyTenth: 'Vacancy' },
  popcornButter: { headshot: 'Extra Butter', lastRound: 'End Credits', reload: 'Bottomless Tub', everyTenth: 'Matinee Special' },
  antifreeze: { headshot: 'Cold Call', lastRound: 'Deep Freeze', reload: 'Cold Snap', everyTenth: 'Frequent Freezer' },
  glitter: { headshot: 'Razzle Dazzle', lastRound: 'Grand Finale', reload: 'Glitter Bomb', everyTenth: 'Party Favor' },
};
export const comboName = ({ stuffing, heart }: { stuffing: string; heart: string }): string => workshopComboNames[stuffing][heart];

/** A named gun on the death receipt: "Gerald (Grand Finale), 212 confirmed". */
export const survivorLine = ({ name, combo, confirmed }: { name: string; combo: string; confirmed: number }): string => `${name} (${combo}), ${confirmed} confirmed`;

export const qualityFor = (kills: number): WorkshopQualityConfig =>
  workshopRitual.qualities.reduce((best, q) => (kills >= q.minKills ? q : best), workshopRitual.qualities[0]);
export const qualityById = (id: string): WorkshopQualityConfig | undefined => workshopRitual.qualities.find(q => q.id === id);
export const nextQualityFor = (kills: number): WorkshopQualityConfig | null => workshopRitual.qualities.find(q => q.minKills > kills) ?? null;
export const stageFor = (fraction: number): WorkshopStageConfig =>
  workshopRitual.stages.reduce((best, stage) => (fraction >= stage.at ? stage : best), workshopRitual.stages[0]);

// A finished ritual lives on the gun as a mod: { id: 'build', build: { name, stuffing, heart, quality, kills, confirmed } }. kills = what filled the tank,
// confirmed = the gun's kills since it was named, kept through a re-stuff. It stacks with tiers and attachments.
export interface WorkshopBuildConfig {
  name?: string;
  combo?: string;
  stuffing: string;
  heart: string;
  quality: string;
  kills?: number;
  confirmed?: number;
  [key: string]: unknown;
}

export interface WorkshopBuildMod {
  id: string;
  build?: WorkshopBuildConfig;
}

export const buildOf = (mods?: readonly WorkshopBuildMod[] | null): WorkshopBuildConfig | null =>
  mods?.find((m) => m.id === 'build')?.build ?? null;

/** What a gun is called on the HUD: "Gerald · Nail Gun" once it has been named. `def` is a resolved gun. */
export const gunLabel = (def: { name: string; modList?: readonly WorkshopBuildMod[] | null }): string => {
  const build = buildOf(def.modList);
  return build?.name ? `${build.name} · ${def.name}` : def.name;
};

/** The Birth Certificate's description: "a Regular Nail Gun", "an Extra Stuffed Nail Gun". */
export const certificateSubtitle = (quality: string, gunName: string): string => `${/^[aeiou]/i.test(quality) ? 'an' : 'a'} ${quality} ${gunName}`;

/** Fill a PA line's {gun} and {name}. */
export const paLine = (line: WorkshopPaLineConfig, values: Record<string, string>): WorkshopPaLineConfig => ({ ...line, text: line.text.replace(/\{(\w+)\}/g, (_, key) => values[key]) });
