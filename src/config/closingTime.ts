export type ClosingTimeModeId = 'directed' | 'classic';

export interface ClosingTimeModeOption {
  id: ClosingTimeModeId;
  label: string;
  description: string;
}

export interface ClosingTimeModesConfig {
  default: string;
  kicker: string;
  title: string;
  back: string;
  list: ClosingTimeModeOption[];
}

export interface ClosingTimeClassicConfig {
  needs: string;
  unfinished: string;
}

export interface ClosingTimeVanConfig {
  name: string;
  verb: string;
  priceLabel: string;
  blockedPrefix: string;
  promptHeight: number;
  clearance: number;
}

export interface ClosingVanTickConfig {
  sound: string;
  hearMeters: number;
}

export interface ClosingVanLampConfig {
  x: number;
  y: number;
  size: number[];
  color: number;
}

export interface ClosingVanFlickerConfig {
  side: number;
  rate: number;
  depth: number;
}

export interface ClosingVanBeamConfig {
  length: number;
  radius: number;
  opacity: number;
  tilt: number;
}

export interface ClosingVanPoolConfig {
  length: number;
  width: number;
  y: number;
  opacity: number;
}

export interface ClosingVanFadeConfig {
  color: string;
  zIndex: number;
  outSeconds: number;
}

export interface ClosingVanShowConfig {
  hazardHz: number;
  tick: ClosingVanTickConfig;
  starter: string;
  engine: string;
  catchSeconds: number;
  fadeFrom: number;
  receiptSeconds: number;
  proud: number;
  headlights: ClosingVanLampConfig;
  tailLights: ClosingVanLampConfig;
  hazards: ClosingVanLampConfig;
  flicker: ClosingVanFlickerConfig;
  beam: ClosingVanBeamConfig;
  pool: ClosingVanPoolConfig;
  fade: ClosingVanFadeConfig;
}

export interface ClosingTimeFinaleConfig {
  bossId: string;
  roundOffset: number;
  banner: string;
  missing: string;
}

export interface ClosingPropPart {
  name: string;
  min: number[];
  max: number[];
  color: number;
}

export interface ClosingSignConfig {
  text: string;
  offset: number;
  y: number;
  width: number;
  height: number;
  background: string;
  color: string;
}

export interface ClosingTimeValidationConfig {
  name: string;
  verb: string;
  missing: string;
  done: string;
  complete: string;
  cleared: string;
  promptOffset: number;
  promptHeight: number;
  parts: ClosingPropPart[];
  sign: ClosingSignConfig;
}

export interface ClosingDeskScreenConfig {
  line: string;
  note: string;
  tone: string;
}

export interface ClosingTimeReturnsDeskConfig {
  name: string;
  weaponId: string;
  ammoName: string;
  refill: string;
  equip: string;
  away: string;
  busy: string;
  full: string;
  redirect: string;
  screen: ClosingDeskScreenConfig;
  offsetFromBooth: number;
  promptOffset: number;
  promptHeight: number;
  parts: ClosingPropPart[];
  sign: ClosingSignConfig;
}

export interface ClosingTimeNightSafeConfig {
  name: string;
  verb: string;
  done: string;
  complete: string;
  requires: string;
  mountOffset: number;
  insetFromHallWall: number;
  promptOffset: number;
  promptHeight: number;
  parts: ClosingPropPart[];
  sign: ClosingSignConfig;
}

export interface ClosingTimeDutyLine {
  duty: string;
  key: string;
  needed: number;
  place: string;
  promptCount?: (progress: string) => string;
}

export interface ClosingTimeKeyLine {
  duty: string;
  key: string;
}

export interface ClosingTimeLinesConfig {
  janitor: ClosingTimeDutyLine & { promptCount: (progress: string) => string };
  guard: ClosingTimeDutyLine;
  manager: ClosingTimeDutyLine;
  influencer: ClosingTimeKeyLine;
}

export interface ClosingTimeObjectiveDutyConfig {
  janitor: string;
  guard: string;
  manager: string;
}

export interface ClosingTimeObjectiveConfig {
  waiting: string;
  collect: (key: string) => string;
  duty: ClosingTimeObjectiveDutyConfig;
  keys: string;
  validate: string;
  lastCustomer: string;
  leave: string;
}

export interface ClosingTimeBriefingConfig {
  delaySeconds: number;
}

export interface ClosingTimePaLine {
  kicker: string;
  text: string;
  keep?: boolean;
}

export interface ClosingTimePaConfig {
  briefing: ClosingTimePaLine;
  drop: (key: string) => ClosingTimePaLine;
  vanKeys: (key: string) => ClosingTimePaLine;
  openFountain: (key: string, needed: number) => ClosingTimePaLine;
  openNightSafe: (key: string, needed: number) => ClosingTimePaLine;
  completeNightSafe: ClosingTimePaLine;
  completeFountain: ClosingTimePaLine;
  openLastOrders: (key: string) => ClosingTimePaLine;
  validated: ClosingTimePaLine;
  completeLastOrders: ClosingTimePaLine;
}

export interface ClosingTimeOvertimeConfig {
  healthPerRound: number;
  killPay: number;
}

export interface ClosingReceiptArtConfig {
  caption: string;
  returnHead: string;
  returnItem: string;
  returnValue: string;
  returnNote: string;
  couponHead: string;
  couponLines: (terms: ClosingTimeOvertimeConfig) => string[];
  couponFine: string;
}

export interface ClosingTimeReceiptConfig {
  shiftComplete: string;
  cashier: string;
  stampComplete: string;
  woreOnShift: string;
  thanks: string;
  clockedOut: string;
  overtimeRounds: string;
  art: ClosingReceiptArtConfig;
}

export interface ClosingTimeStatsConfig {
  wins: string;
  fastestWin: string;
  noWin: string;
  wonMark: string;
  wonTitle: string;
}

export interface ClosingTimeMarkerConfig {
  floorGap: number;
  up: string;
  down: string;
}

export interface ClosingTimeRingConfig {
  radius: number;
  tube: number;
  radialSegments: number;
  tubularSegments: number;
}

export interface ClosingTimeShapeConfig {
  size: number[];
  at: number[];
}

export interface ClosingTimeSignaturePartConfig {
  size: number[];
  at: number[];
}

export interface ClosingTimeSignatureConfig {
  paper: ClosingTimeSignaturePartConfig;
  ink: ClosingTimeSignaturePartConfig;
  inkColor: number;
}

export interface ClosingTimeVisualConfig {
  hover: number;
  spinSpeed: number;
  color: number;
  emissiveIntensity: number;
  ring: ClosingTimeRingConfig;
  shaft: ClosingTimeShapeConfig;
  teeth: ClosingTimeShapeConfig[];
  signature: ClosingTimeSignatureConfig;
}

export interface ClosingTimeConfig {
  title: string;
  modes: ClosingTimeModesConfig;
  classic: ClosingTimeClassicConfig;
  van: ClosingTimeVanConfig;
  vanShow: ClosingVanShowConfig;
  finale: ClosingTimeFinaleConfig;
  validation: ClosingTimeValidationConfig;
  returnsDesk: ClosingTimeReturnsDeskConfig;
  nightSafe: ClosingTimeNightSafeConfig;
  lines: ClosingTimeLinesConfig;
  objective: ClosingTimeObjectiveConfig;
  briefing: ClosingTimeBriefingConfig;
  pa: ClosingTimePaConfig;
  receipt: ClosingTimeReceiptConfig;
  overtimeTag: string;
  overtime: ClosingTimeOvertimeConfig;
  stats: ClosingTimeStatsConfig;
  lineProgress: (count: number, needed: number) => string;
  receiptProgress: (done: number, total: number) => string;
  marker: ClosingTimeMarkerConfig;
  visual: ClosingTimeVisualConfig;
}

export const closingTime: ClosingTimeConfig = {
  title: 'Closing checklist',
  // RUN MODES, chosen on the title (ui/screens.js): listed in this order. `default` is focused the first time (after
  // that, the mode last chosen: the 'closingMode' setting) and is the engine's own default (game/createGame.js).
  // Directed is the game as decision 10 describes it. Classic is the opt-in: no checklist, key pointers or quest PA.
  modes: {
    default: 'directed',
    kicker: 'Closing Time',
    title: 'Select mode',
    back: 'Back',
    list: [
      { id: 'directed', label: 'Directed', description: 'Guided objectives and waypoints.' },
      { id: 'classic', label: 'Classic', description: 'Find clues and solve the quest on your own.' },
    ],
  },
  // Classic's prompts stay short but say what is true: "Needs <key>" at the safe and the van; with every key held the
  // van names an unfinished duty by its place ("Unfinished: Fountain").
  classic: { needs: 'Needs ', unfinished: 'Unfinished: ' },
  van: {
    name: "Skylar's van", verb: 'start the van', priceLabel: 'Free',
    blockedPrefix: 'Still needed: ',
    promptHeight: 1.2, clearance: 0.12,
  },
  // The van's lights and engine (fx/vanLights.js, browser only; nothing here changes the game). Dark until the Last Customer
  // is returned; then the hazards blink (a beacon across the lot). Start the van: the starter cranks, the engine catches, the
  // headlights come on (the cracked right one flickers) and the screen fades to the receipt. Through overtime it idles, lit.
  // Positions are on the 'abandoned' van (config/parkingLot.js), which faces +Z: x across it, z from its front or back face.
  vanShow: {
    hazardHz: 1.4, // blinks a second
    tick: { sound: 'vanHazardTick', hearMeters: 14 }, // the relay's click, fading out with distance from the camera
    starter: 'vanStarter', engine: 'vanEngine',
    catchSeconds: 0.75, // the starter cranks this long, then the engine catches and the lights come on full
    fadeFrom: 1.5, receiptSeconds: 2.3, // the screen fades to black from here, and the receipt shows at the end
    proud: 0.09, // lenses this far in front of the van's own lamp faces (its cracked lamp cover is 7 cm proud)
    // x: a fraction of the van's width either side of its centre line (its own lamps sit at 0.34).
    headlights: { x: 0.34, y: 0.9, size: [0.29, 0.19], color: 0xfff2cc },
    tailLights: { x: 0.34, y: 0.9, size: [0.29, 0.19], color: 0xff3b4e },
    hazards: { x: 0.47, y: 0.66, size: [0.2, 0.12], color: 0xffa62b },
    flicker: { side: 1, rate: 17, depth: 0.55 }, // the cracked headlight (on the van's +x side)
    beam: { length: 6, radius: 1.0, opacity: 0.05, tilt: 0.08 },
    pool: { length: 5.5, width: 2.8, y: 0.035, opacity: 0.11 }, // the light thrown on the asphalt ahead
    fade: { color: '#000', zIndex: 25, outSeconds: 0.6 }, // over the screens (no z-index), under the settings menu (30)
  },
  finale: { bossId: 'lastCustomer', roundOffset: 1, banner: 'CLOSING TIME', missing: 'The Last Customer' },
  validation: {
    name: 'Parking Validation', verb: 'validate parking', missing: 'Parking validation',
    done: 'Validated', complete: 'Validated · Defeat the Last Customer', cleared: 'Validated · Start the van',
    // Mounted on the mauve van's west flank, inside its painted bay. No new collider or obstruction in the combat lanes.
    promptOffset: 0.38, promptHeight: 1.4,
    parts: [
      { name: 'validation_housing', min: [-0.18, 0.80, -0.32], max: [0.02, 1.86, 0.32], color: 0x343c50 },
      { name: 'validation_face', min: [-0.22, 0.88, -0.28], max: [-0.17, 1.80, 0.28], color: 0x698b86 },
      { name: 'validation_screen', min: [-0.24, 1.36, -0.23], max: [-0.21, 1.63, 0.23], color: 0x162b32 },
      { name: 'validation_slot', min: [-0.24, 1.12, -0.18], max: [-0.21, 1.18, 0.18], color: 0x161622 },
      { name: 'validation_button', min: [-0.25, 0.96, 0.12], max: [-0.21, 1.05, 0.21], color: 0xf7bd62 },
    ],
    sign: { text: 'VALIDATE', offset: 0.25, y: 1.72, width: 0.48, height: 0.12, background: '#243042', color: '#ffe4a0' },
  },
  returnsDesk: {
    name: 'Returns Desk', weaponId: 'returnToSender', ammoName: 'Return to Sender ammo',
    // (The desk no longer sells the gun or waits for the duties: the Return quest issues it, config/returnQuest.ts.)
    refill: 'refill', equip: 'Equip Return to Sender for ammo', away: 'At Build-A-Blaster',
    busy: 'Finish switching weapons first', full: 'Ammo full',
    redirect: 'Return to Sender ammo is sold at the Returns Desk · Customer Service',
    screen: { line: 'RETURNS DESK', note: 'Customer Service', tone: '#ff9f43' },
    offsetFromBooth: 4.8, promptOffset: 0.42, promptHeight: 1.42,
    parts: [
      { name: 'returns_desk_housing', min: [-0.24, 1.04, -0.42], max: [0.02, 1.84, 0.42], color: 0x253e4d },
      { name: 'returns_desk_screen', min: [-0.28, 1.20, -0.34], max: [-0.23, 1.56, 0.34], color: 0x151f2c },
      { name: 'returns_desk_tray', min: [-0.46, 0.98, -0.42], max: [0.02, 1.04, 0.42], color: 0x698b86 },
    ],
    sign: { text: 'RETURNS DESK', offset: 0.30, y: 1.70, width: 0.70, height: 0.18, background: '#243042', color: '#ffe4a0' },
  },
  nightSafe: {
    name: 'Night Safe',
    verb: 'deposit',
    done: 'Done',
    complete: 'Takings banked',
    requires: 'Requires ', // + the key's name, while the Safe Key is not held
    mountOffset: 1.8, // east wall of Customer Service, measured from the booth center
    insetFromHallWall: 0.88,
    promptOffset: 0.32,
    promptHeight: 1.42,
    // Bounds are local to the booth's east wall, centered on the safe along Z.
    parts: [
      { name: 'night_safe_housing', min: [0.02, 1.00, -0.36], max: [0.23, 1.82, 0.36], color: 0x343c50 },
      { name: 'night_safe_door', min: [0.22, 1.07, -0.30], max: [0.27, 1.75, 0.30], color: 0x69788c },
      { name: 'night_safe_slot', min: [0.26, 1.34, -0.21], max: [0.30, 1.43, 0.21], color: 0x161622 },
      { name: 'night_safe_lock', min: [0.26, 1.15, 0.16], max: [0.30, 1.23, 0.24], color: 0xf7bd62 },
    ],
    sign: { text: 'NIGHT SAFE', offset: 0.29, y: 1.59, width: 0.52, height: 0.19, background: '#243042', color: '#ffe4a0' },
  },
  lines: {
    // place: where the duty is done (Classic's van prompt names it). promptCount: the count on the fountain switch's own
    // prompt while the Key Ring is held and the line is open, in both run modes.
    janitor: { duty: 'Water features off', key: "Murray's Key Ring", needed: 12, place: 'Fountain', promptCount: (progress) => 'Shocked ' + progress },
    guard: { duty: 'Takings banked', key: "Kettle's Safe Key", needed: 4, place: 'Night Safe' },
    manager: { duty: 'Last orders signed off', key: "Fairweather's Signature", needed: 1, place: 'Build-A-Blaster' },
    influencer: { duty: 'Car park cleared', key: "Skylar's Van Keys" },
  },
  // The NEXT STEP under the round box in Directed mode (g.closing.nextStep; HUD objective line, once the shutter hint is gone).
  // First match wins: a key on the floor, an open duty (with its count), validation, the Last Customer, the van; with
  // nothing to act on yet, `waiting` says who carries the keys. Kept short: it shares the round box's width.
  objective: {
    waiting: 'Closing checklist · staff carry the keys',
    collect: (key) => `Collect ${key}`,
    duty: {
      janitor: 'Shock zombies at the Atrium fountain',
      guard: 'Make deposits at the Night Safe',
      manager: 'Collect a build at Build-A-Blaster',
    },
    keys: 'Closing checklist · more keys to find',
    validate: 'Validate parking by the van',
    lastCustomer: 'Closing time: serve the Last Customer',
    leave: "Start Skylar's van",
  },
  // The PA introduces the checklist once per run, this long after round 1 is announced: after the run's opening line
  // (game/runIntro.js, feel.runIntro), whose longest line stays up about 7 s.
  briefing: { delaySeconds: 8 },
  pa: {
    briefing: {
      kicker: 'Closing time',
      text: 'Attention associates. The mall cannot close until the closing checklist is done. The key for each line is carried by a member of staff.',
    },
    drop: (key) => ({ kicker: 'Closing time', text: key + ' is on the floor. Associates, please collect it for the closing checklist.' }),
    // The Van Keys tick nothing by themselves: line 4 is ticked by the win (game/createGame.js onRunWon).
    // keep: these line-opening and line-complete messages are never dropped from the PA queue (ui/announcements.js).
    vanKeys: (key) => ({ kicker: 'Closing time', keep: true, text: key + ' collected. Finish the duties, then validate parking at the ticket machine by the van.' }),
    openFountain: (key, needed) => ({ kicker: 'Closing time', keep: true, text: `${key} collected. Use the Electrified Fountain in the Grand Atrium to take out ${needed} zombies.` }),
    openNightSafe: (key, needed) => ({ kicker: 'Closing time', keep: true, text: `${key} collected. Make ${needed} deposits at the Night Safe beside Customer Service.` }),
    completeNightSafe: { kicker: 'Closing time', keep: true, text: 'Takings banked is checked off. Thank you, associates.' },
    completeFountain: { kicker: 'Closing time', keep: true, text: 'Water features off is checked off. Thank you, associates.' },
    openLastOrders: (key) => ({ kicker: 'Closing time', keep: true, text: `${key} collected. Collect a build or Restuff from Build-A-Blaster’s Naming Booth.` }),
    validated: { kicker: 'Closing time', keep: true, text: 'Parking validated. Attention associates: closing time is the next round.' },
    completeLastOrders: { kicker: 'Closing time', keep: true, text: 'Last orders signed off. Thank you, associates.' },
  },
  // The win receipt, and the two lines a later death receipt gains after a win (ui/screens.js).
  receipt: {
    shiftComplete: 'SHIFT COMPLETE',
    cashier: 'Cashier: YOU',
    stampComplete: 'Complete',
    woreOnShift: 'WORE ON SHIFT',
    thanks: 'Thank you for closing Sunset Galleria.',
    clockedOut: 'CLOCKED OUT',
    overtimeRounds: 'Overtime rounds survived',
    // The win receipt's art (ui/receiptArt.js): a printed picture of the van leaving into the sunset, the return slip for
    // the Last Customer, and (while the choice is open) a coupon that states overtime's terms from `overtime` below.
    art: {
      caption: 'Last vehicle leaving the lot',
      returnHead: '*** RETURN PROCESSED ***',
      returnItem: '1 x CUSTOMER, LAST', returnValue: 'RETURNED',
      returnNote: 'Receipt: extremely long. Refund: declined.',
      couponHead: 'OVERTIME COUPON',
      couponLines: ({ killPay, healthPerRound }) => [
        `Kills pay ${Math.round(killPay * 100)}%`,
        `Zombies +${Math.round((healthPerRound - 1) * 100)}% health every round`,
      ],
      couponFine: 'Valid until death. No cash value. No refunds.',
    },
  },
  overtimeTag: 'OVERTIME', // beside the round counter while overtime is played (ui/hud.js)
  // OVERTIME's two changes (game/closingTime.ts; docs/archive/closing-time-plan.md "Overtime"). Nothing changes before the win.
  // healthPerRound: every zombie and boss spawned in overtime has its health x this, compounded once per overtime round
  //   (the first overtime round is x1.03, the fifth x1.03^5), on top of the normal round scaling. Counts, spawn pace and the
  //   alive cap are untouched.
  // killPay: multiplied into the stats' killPayMultiplier once, when overtime starts (so it stacks with the Gold Card).
  overtime: { healthPerRound: 1.03, killPay: 1.25 },
  // The Statistics screen (ui/screens.js): career wins, the fastest win, and the mark on a won shift in the recent list.
  stats: { wins: 'Shifts completed', fastestWin: 'Fastest close', noWin: '—', wonMark: 'CLOSED', wonTitle: 'Shift completed: the mall was closed' },
  lineProgress: (count, needed) => `${count}/${needed}`,
  receiptProgress: (done, total) => done + ' of ' + total,
  marker: { floorGap: 2, up: 'upstairs', down: 'downstairs' },
  visual: {
    hover: 0.47,
    spinSpeed: 1.5,
    color: 0xffcb5b,
    emissiveIntensity: 0.8,
    ring: { radius: 0.12, tube: 0.035, radialSegments: 6, tubularSegments: 12 },
    shaft: { size: [0.07, 0.30, 0.065], at: [0, -0.26, 0] },
    teeth: [
      { size: [0.11, 0.06, 0.065], at: [0.07, -0.30, 0] },
      { size: [0.15, 0.06, 0.065], at: [0.075, -0.38, 0] },
    ],
    signature: {
      paper: { size: [0.26, 0.36, 0.035], at: [0, -0.12, 0] },
      ink: { size: [0.16, 0.035, 0.045], at: [0, -0.19, 0] },
      inkColor: 0x392940,
    },
  },
};
