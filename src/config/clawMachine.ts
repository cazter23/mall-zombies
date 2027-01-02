// =============================================================================
// GRAB-A-GUN, the claw machine (game/features/clawMachine.js; the cabinet: maps/mall/clawCabinet.js; the plan:
// docs/archive/claw-machine-plan.md). Every number the machine uses. Its price is economy.claw (read through g.pricing).
//
// A grab: pay (hold), three capsules fall into the pit, one per lane, and the claw sweeps over them. Press interact once
// to drop it (or it drops by itself after autoDropSeconds); the capsule under it is the prize. It lifts, the gun sits in
// the chute for takeSeconds (hold to take), then the machine is ready again.
// =============================================================================

export interface ClawPrizeConfig {
  weight: number;
  capsule: string;
  value?: number;
}

export interface ClawCapsuleConfig {
  color: number;
  label: string;
}

export interface ClawSweepConfig {
  firstSeconds: number;
  stepSeconds: number;
  minSeconds: number;
}

export interface ClawPlushConfig {
  name: string;
  color: number;
  label: string;
}

export interface ClawSunnyConfig {
  speed: number;
  popPoints: number;
  climbOutSeconds: number;
  lookSeconds: number;
  climbInSeconds: number;
  shake: { seconds: number; metres: number; hz: number };
  standOff: number;
  lap: number;
  size: number;
  hitbox: { radius: number; height: number };
  waddle: { hz: number; sway: number; bob: number };
  pop: { count: number; speed: number; size: number; colors: number[] };
  stuffing: number[];
}

export interface ClawShowConfig {
  lift: { down: number; grip: number; up: number };
  wobble: { amplitude: number; hz: number; scare: number };
  flapSeconds: number;
  soundRange: number;
  hum: { range: number; gain: number };
  attractSeconds: number;
}

export interface ClawCabinetConfig {
  width: number;
  depth: number;
  height: number;
  prizeScale: number;
}

export interface ClawSiteConfig {
  id: string;
  zone: string;
  back: { x: number; z: number };
  faces: '+z' | '-z' | '+x' | '-x';
  floorY: number;
}

export interface ClawPaLineConfig {
  kicker: string;
  text: string;
}

export interface ClawPaConfig {
  plush: ClawPaLineConfig[];
  soldOut: ClawPaLineConfig[];
  moved: ClawPaLineConfig[];
  restocked: ClawPaLineConfig[];
}

export interface ClawScreenConfig {
  idle: string;
  attract: string[][];
  sweeping: string;
  lifting: string;
  prize: string;
  closed: string;
  closedNote: string;
  soldOut: string;
  soldOutNote: string;
  away: string;
  empty: string;
}

export interface ClawMachineConfig {
  name: string;
  lanes: number;
  prizes: Record<string, ClawPrizeConfig>;
  capsules: Record<string, ClawCapsuleConfig>;
  sweep: ClawSweepConfig;
  autoDropSeconds: number;
  liftSeconds: number;
  takeSeconds: number;
  stock: number;
  plushChance: number[];
  plush: ClawPlushConfig;
  pityGrabs: number;
  sunny: ClawSunnyConfig;
  show: ClawShowConfig;
  cabinet: ClawCabinetConfig;
  sites: ClawSiteConfig[];
  pa: ClawPaConfig;
  screen: ClawScreenConfig;
}

export const clawMachine: ClawMachineConfig = {
  name: 'GRAB-A-GUN',
  lanes: 3,

  // The prize pool: weight (how likely, drawn without repeats in one grab) and capsule (its rarity colour).
  // The Staple Gun is never a prize (the Courtesy Loaner relies on it never being bought again).
  prizes: {
    priceGun: { weight: 26, capsule: 'green' },
    nailGun: { weight: 22, capsule: 'green' },
    foamDartBlaster: { weight: 18, capsule: 'blue' },
    confettiCannon: { weight: 12, capsule: 'blue' },
    rivetRifle: { weight: 12, capsule: 'blue' },
    barcodeScanner: { weight: 7, capsule: 'purple' },
    returnToSender: { weight: 1, capsule: 'rainbow' }, // WONDER WEAPON: otherwise issued by the Return quest (config/returnQuest.ts), so this stays the rarest prize; report value comes from economy.closing
    tennisBallLauncher: { weight: 7, capsule: 'purple', value: 1500 }, // CLAW-ONLY, like the Leaf Blower
    stargazer: { weight: 6, capsule: 'purple', value: 1500 }, // CLAW-ONLY: the sniper
    balloonLauncher: { weight: 6, capsule: 'purple', value: 1500 }, // CLAW-ONLY: homing balloons
    bogo: { weight: 6, capsule: 'purple', value: 1500 }, // CLAW-ONLY: the akimbo SMGs (Buy One Get One)
    bottleRocket: { weight: 2, capsule: 'gold', value: 2500 }, // CLAW-ONLY: the rocket launcher (gold: rarer than the purples, still above the wonder weapon)
    leafBlower: { weight: 4, capsule: 'purple', value: 1500 }, // (weight was 7: a prize that kills nothing came up as often as a real gun; docs/archive/balance-review.md, G10) CLAW-ONLY (config/weapons.ts clawOnly): it is on no wall, this is the only way to it. `value`: a nominal worth for tools/clawOdds.js only (a wall gun's is its wall price); the game never reads it
    coilNailer: { weight: 3, capsule: 'gold' },
  },
  capsules: {
    green: { color: 0x58c46b, label: 'GREEN' },
    blue: { color: 0x3a86ff, label: 'BLUE' },
    purple: { color: 0x9b6bff, label: 'PURPLE' },
    gold: { color: 0xffc83d, label: 'GOLD' },
    rainbow: { color: 0xff4fd8, label: 'RAINBOW' }, // (the wonder weapon: the rarest capsule, hot pink and nothing else is)
  },

  // The sweep: the claw travels across the lanes and back. One trip there and back takes firstSeconds on a site's first
  // grab, stepSeconds less on each grab after, never under minSeconds. Each lane is a third of the travel, so on the first
  // grab the claw is over the middle lane about 0.4 s per pass and over an end lane 0.8 s (it turns round there).
  sweep: { firstSeconds: 2.4, stepSeconds: 0.2, minSeconds: 1.4 },
  autoDropSeconds: 6, // nothing pressed: it drops wherever it is (a grab can never hang)
  liftSeconds: 1.5, // down, grab, up and over to the chute (the prize was settled at the press)
  takeSeconds: 15, // the prize waits in the chute this long; then it's gone (no refund)

  // THE RELOCATION RULE. Each site has `stock` grabs (the screen counts down). From a site's third grab a plush (Sunny) may take
  // one lane: plushChance[n - 1] on its n-th grab. Land on him and the machine refunds what that grab charged and closes; sell
  // out and it closes once the last prize is taken or gone. It reopens at the next 'roundStart' at a random OTHER site whose
  // zone is open (after a plush the site is picked the moment he lands), or restocks where it stands if there is none.
  stock: 6,
  plushChance: [0, 0, 0.2, 0.4, 0.6, 0.8],
  plush: { name: 'Sunny', color: 0xffc21a, label: 'SUNNY' },
  // Bad-luck protection: after this many consecutive Green/Blue grabs, the next grab guarantees at least one Purple+ capsule in the pit.
  pityGrabs: 3,

  // SUNNY RUNS AWAY (game/features/clawSunny.js; his model: world/sunnyModel.js). When a grab lands on him he climbs out of the chute,
  // looks around, and waddles to the machine's next site along the zombies' grid (only through open areas), then climbs into the
  // cabinet and it shakes. Shoot or slash him and he pops (stuffing and confetti): popPoints bonus, and the next site is picked
  // again. He is not a zombie: no kill, no +10, no power-up credit, no aim assist pull, never blocks a vault, no collider.
  sunny: {
    speed: 2, // m/s, a waddle
    popPoints: 250, // store credit bonus for popping Sunny as he runs off
    climbOutSeconds: 0.9, // out of the chute and down to the floor
    lookSeconds: 0.8, // a look left and right before setting off
    climbInSeconds: 0.6, // into the cabinet at the far end
    shake: { seconds: 0.6, metres: 0.035, hz: 9 }, // the cabinet (its moving parts and sheet) shakes once he's in
    standOff: 1.1, // m in front of a cabinet: where he walks to (and starts from)
    lap: 1.3, // m: no other site open, so he walks a lap this far round the front of the machine and climbs back in
    size: 0.62, // m tall
    hitbox: { radius: 0.26, height: 0.6 },
    waddle: { hz: 3.2, sway: 0.2, bob: 0.035 },
    pop: { count: 48, speed: 4.2, size: 0.07, colors: [0xfff6e0, 0xffd23f, 0xffb21a, 0xff9fd2, 0x3a86ff] }, // stuffing and confetti
    stuffing: [0xfff6e0, 0xf3ead2, 0xffd23f], // the splat colours of a hit (fluff, not blood)
  },

  // THE SHOW: how the lift looks and sounds. None of it changes the prize, which was settled at the press.
  show: {
    lift: { down: 0.28, grip: 0.4, up: 0.68 }, // fractions of liftSeconds: down (prongs open), grip (they close), up, then over to the chute
    wobble: { amplitude: 0.035, hz: 5.5, scare: 0.6 }, // the carried capsule swings, worst just after `scare` (it nearly slips: it never does)
    flapSeconds: 0.5, // the chute flap swings open and shut as the prize lands
    soundRange: 14, // m: the machine's own sounds (jingle, lane ticks, motor) fade to nothing this far away
    hum: { range: 9, gain: 1 }, // the live machine's hum: an ambience voice (config/environment.js clawHum) that follows the machine
    attractSeconds: 3.5, // the idle screen's lines take turns
  },

  // The cabinet (maps/mall/clawCabinet.js): one solid collider, at least 2.1 m tall so it can't be stood on.
  cabinet: {
    width: 1.3, depth: 1.0, height: 2.2,
    prizeScale: 0.85, // the won gun's display in the chute
  },

  // The machine's sites: where its cabinets stand (`back` = the middle of the cabinet's back, on the wall; `faces` = the way
  // its front looks; floorY = the floor it stands on). The machine starts at the first one every run.
  // Each passed the headless checks (tests/clawMachine.test.js): one collider touching only its wall, a clear stand point zombies
  // can reach, zombie routes unchanged, no coplanar faces. Dust-sheeted ("BACK SOON") while the machine is elsewhere.
  sites: [
    { id: 'hallway', zone: 'hallway', back: { x: 8, z: -2 }, faces: '+z', floorY: 0 }, // between the Food Court gate and the Nail Gun
    { id: 'foodCourt', zone: 'foodCourt', back: { x: 8.5, z: -2.3 }, faces: '-z', floorY: 0 }, // between the RESTOCK-O-MATIC and Byte Me
    { id: 'megaMart', zone: 'megaMart', back: { x: 28, z: 6 }, faces: '-z', floorY: 0 }, // past the checkouts, where a real store keeps one
    { id: 'atrium', zone: 'atrium', back: { x: 27, z: 6.6 }, faces: '+z', floorY: 0 }, // the south arcade
    { id: 'cinema', zone: 'cinema', back: { x: -34.1, z: -10.5 }, faces: '+z', floorY: 6.3 }, // every cinema lobby has one (clear of the screen door's jamb)
    { id: 'parkingLot', zone: 'parkingLot', back: { x: 34.43, z: -8 }, faces: '+x', floorY: 0 }, // against the Mart's outside wall (its facade), in the sunset
  ],

  // The mall PA ({area} = the new site's area): one line of each list, at random. (game/features/clawMachine.js emits them as
  // 'clawClosed' / 'clawMoved'; createGame plays them with the chime.)
  pa: {
    plush: [
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is temporarily out of service. Sunny has been informed.' },
      { kicker: 'Attention shoppers', text: 'A shopper has won Sunny. Sunny did not agree to this. GRAB-A-GUN is closed while we talk it through.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is out of order. Please do not make eye contact with the plush.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has been temporarily suspended following an unapproved plush extraction.' },
      { kicker: 'Attention shoppers', text: 'Please return Sunny to GRAB-A-GUN if found in your possession. Management is handling the transition.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is taking a brief administrative pause while facilities recalibrates Sunny.' },
      { kicker: 'Attention shoppers', text: 'The Sunny plush has been removed from GRAB-A-GUN. An incident report has been opened on your behalf.' },
    ],
    soldOut: [
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is sold out. A restock is on its way. Nobody knows where.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has run out of prizes. It still has plenty of claw.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is empty. Management thanks you for your enthusiasm, and for your points.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is out of stock. Please refrain from shaking the glass to generate additional prizes.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has dispensed its final item for this location. Fulfillment is reviewing the bin.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is temporarily depleted. The lights remain on for morale.' },
      { kicker: 'Attention shoppers', text: 'All merchandise inside GRAB-A-GUN has been liberated. Please stop feeding it points for now.' },
    ],
    moved: [
      { kicker: 'Attention shoppers', text: "GRAB-A-GUN is now in {area}. We don't know how either." },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has relocated to {area}. It did not take the escalator. It does not have legs.' },
      { kicker: 'Attention shoppers', text: 'Shoppers who enjoyed losing to GRAB-A-GUN can now do so in {area}.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has been reassigned to {area}. Facilities did not sign a work order.' },
      { kicker: 'Attention shoppers', text: 'By popular request from nobody, GRAB-A-GUN is now operating in {area}.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN can now be found in {area}. Please ignore any drag marks across the tile.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has updated its floor plan to {area}. Management continues to monitor the cabinet.' },
    ],
    restocked: [
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has been restocked in {area}. Same machine. Same odds.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN in {area} has been restocked and the claw tightened. (The claw has not been tightened.)' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN has been refilled in {area}. All prizes have been thoroughly unseated for your convenience.' },
      { kicker: 'Attention shoppers', text: 'Fresh inventory has arrived at GRAB-A-GUN in {area}. Bring points and tempered expectations.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN in {area} is once again full of heavy firearms. Standard claw grip still applies.' },
      { kicker: 'Attention shoppers', text: 'GRAB-A-GUN is back in service in {area}. The drop chute has been lubricated. Again.' },
    ],
  },

  // The machine's screen (three lines). The idle lines take turns ({price} = the grab's price right now).
  screen: {
    idle: 'HOLD TO PLAY',
    attract: [
      ["EVERYONE'S", 'A WINNER*', '{price} PTS'],
      ["TODAY'S", 'LUCKY', 'SHOPPER?'],
      ['NO REFUNDS', '(EXCEPT', 'SUNNY)'],
      ['THE CLAW', 'BELIEVES', 'IN YOU'],
      ['SO CLOSE', 'LAST TIME!', 'TRY AGAIN!'],
      ['BIG PRIZES', 'WAITING!', '{price} PTS'],
      ['SUNNY', 'SAYS:', 'PLAY NOW!'],
      ['AIM! DROP!', 'CHEER!', 'WIN!'],
      ['PURE FUN!', 'RESULTS', 'MAY VARY*'],
      ['FEELING', 'BOLD?', 'GRAB ONE!'],
    ],
    sweeping: 'DROP NOW!',
    lifting: 'HOLD ON...',
    prize: 'WINNER!*',
    closed: 'OUT OF ORDER',
    closedNote: 'SUNNY HAS BEEN INFORMED',
    soldOut: 'SOLD OUT',
    soldOutNote: 'RESTOCKING ELSEWHERE',
    away: 'BACK SOON',
    empty: 'BETTER LUCK',
  },
};
