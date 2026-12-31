// =============================================================================
// ECONOMY CONFIG
// Points, prices, round timing and wave scaling. Read by game/wallet.js,
// game/rounds.js, the zombie manager, and buyable things (doors, wall buys).
// =============================================================================

import { bossTypes } from './bosses.ts';
import type { BossId } from './bosses.ts';
import type { ZombieTypeId } from './zombies.ts';

export type KillValueTypeId = ZombieTypeId | BossId;

export type ZombieMixTypeId = 'shoplifter' | 'mallWalker' | 'cartPusher' | 'mannequin' | 'mascot';

export interface EconomyPayoutsConfig {
  nonLethalHit: number;
  headshotKillBonus: number;
  meleeKillBonus: number;
  helmetPopBonus: number;
}

export type KillValuesConfig = Record<KillValueTypeId, number>;

export interface ZombieMixShareRow {
  fromRound: number;
  share: number;
}

export interface ZombieMixEntryConfig {
  fromRound?: number;
  shareByRound?: ZombieMixShareRow[];
  healthMultiplier: number;
  introSpawnIndex?: number;
  maxAlive?: number;
}

export interface ZombieMixConfig {
  shoplifter: ZombieMixEntryConfig;
  mallWalker: ZombieMixEntryConfig;
  cartPusher: ZombieMixEntryConfig;
  mannequin: ZombieMixEntryConfig;
  mascot: ZombieMixEntryConfig;
}

export interface DoorsConfig {
  parkingLot: number;
  hallway: number;
  megaMart: number;
  foodCourt: number;
  serviceCorridor: number;
  departmentStore: number;
  atrium: number;
  upstairs: number;
  cinema: number;
}

export interface WallBuyConfig {
  weapon: number;
  ammo: number;
}

export interface WallBuysConfig {
  priceGun: WallBuyConfig;
  nailGun: WallBuyConfig;
  foamDartBlaster: WallBuyConfig;
  confettiCannon: WallBuyConfig;
  rivetRifle: WallBuyConfig;
  coilNailer: WallBuyConfig;
  barcodeScanner: WallBuyConfig;
}

export interface ClawPriceConfig {
  grab: number;
}

export interface WorkshopUpgradesConfig {
  ritual: number;
  restuff: number;
}

export interface TierUpgradesConfig {
  deluxe: number;
  premium: number;
  platinum: number;
}

export interface AttachmentUpgradesConfig {
  extendedNozzle: number;
  sawnOff: number;
  laserPointer: number;
  zoomLens: number;
  gripTape: number;
  wristband: number;
  jumboPack: number;
  speedLoader: number;
}

export interface UpgradesConfig {
  workshop: WorkshopUpgradesConfig;
  tiers: TierUpgradesConfig;
  renewals: number[];
  attachments: AttachmentUpgradesConfig;
}

export interface WardrobePricesConfig {
  paperHat: number;
  aviators: number;
  glasses: number;
  cardigan: number;
  sandwichBoard: number;
  hiVisVest: number;
  lightUpSneakers: number;
  orthopedicWalkers: number;
  wheelieSneakers: number;
  fannyPack: number;
  foamFinger: number;
  goldCard: number;
}

export interface WearOMaticConfig {
  markup: number;
}

export interface AmmoCacheConfig {
  price: number;
  markup: number;
}

export interface SecondChanceConfig {
  price: number;
}

export interface KioskPricesConfig {
  sodaBomb: number;
  bubbleWrap: number;
  airHorn: number;
  sparklerCake: number;
  glitterBomb: number;
  sentry: number;
}

export interface ClosingPricesConfig {
  nightSafe: number;
  validation: number;
  returnsDesk: number;
  returnsAmmo: number;
}

export interface HazardPricesConfig {
  fountain: number;
  fryer: number;
  sprinklers: number;
  paLure: number;
  projector: number;
}

export interface FlashSaleGapConfig {
  min: number;
  max: number;
}

export interface FlashSaleDiscountRange {
  min: number;
  max: number;
  step: number;
}

export interface FlashSaleLinesPaConfig {
  kicker: string;
  lines: string[];
}

export interface FlashSaleTextPaConfig {
  kicker: string;
  text: string;
}

export interface FlashSaleDoorbusterRushConfig {
  baseCount: number;
  perRound: number;
  maxCount: number;
  nearestMarkers: number;
  maxMarkerDistance: number;
  spawnIntervalSeconds: number;
  retrySeconds: number;
}

export interface FlashSaleDoorbusterConfig {
  enabled: boolean;
  weight: number;
  fromRound: number;
  durationSeconds: number;
  discounts: FlashSaleDiscountRange;
  teaser: FlashSaleTextPaConfig;
  start: FlashSaleTextPaConfig;
  end: FlashSaleTextPaConfig;
  sold: FlashSaleTextPaConfig;
  reachShareOfWindow: number;
  rush: FlashSaleDoorbusterRushConfig;
}

export interface FlashSaleWorldTagColorsConfig {
  soonBg: string;
  soonBorder: string;
  soonInk: string;
  saleBg: string;
  saleBorder: string;
  saleInk: string;
  doorbusterBg: string;
  doorbusterBorder: string;
  doorbusterInk: string;
}

export interface FlashSaleWorldTagConfig {
  maxNormal: number;
  maxDoorbuster: number;
  hoverY: number;
  wallOffset: number;
  doorOffset: number;
  doorProbe: number;
  beaconFloorDrop: number;
  syncIntervalSeconds: number;
  bobAmplitude: number;
  bobSpeed: number;
  spinSpeed: number;
  doorbusterSpinSpeed: number;
  doorbusterPulseSpeed: number;
  doorbusterPulseAmplitude: number;
  tagWidth: number;
  tagHeight: number;
  doorbusterWidth: number;
  doorbusterHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  fontSize: number;
  minFontSize: number;
  colors: FlashSaleWorldTagColorsConfig;
}

export interface FlashSaleGroupConfig {
  id: string;
  label: string;
  categories: string[];
  weight: number;
  start: FlashSaleTextPaConfig;
  end: FlashSaleTextPaConfig;
}

export interface FlashSalesConfig {
  enabled: boolean;
  firstDelaySeconds: number;
  gapSeconds: FlashSaleGapConfig;
  teaserSeconds: number;
  durationSeconds: number;
  retrySeconds: number;
  discounts: FlashSaleDiscountRange;
  teaser: FlashSaleLinesPaConfig;
  doorbuster: FlashSaleDoorbusterConfig;
  worldTag: FlashSaleWorldTagConfig;
  groups: FlashSaleGroupConfig[];
}

export interface RoundClockInConfig {
  action: string;
  holdSeconds: number;
  leadSeconds: number;
  pa: FlashSaleLinesPaConfig;
  fromRound: number;
}

export interface RoundLastShoppersPaConfig {
  kicker: string;
  priority: number;
  lines: string[];
}

export interface RoundLastShoppersConfig {
  count: number;
  speedUp: boolean;
  pa: RoundLastShoppersPaConfig;
}

export interface RoundsConfig {
  firstRoundDelay: number;
  breakSeconds: number;
  clockIn: RoundClockInConfig;
  spawnRetrySeconds: number;
  lastShoppers: RoundLastShoppersConfig;
}

export interface WavesHealthConfig {
  roundOne: number;
  perRoundIncrease: number;
  linearUntilRound: number;
  multiplierAfter: number;
}

export interface WavesCountConfig {
  base: number;
  perRound: number;
}

export interface WavesSpawnDelayConfig {
  earlyRounds: number[];
  base: number;
  decayPerRound: number;
  minimum: number;
}

export interface WaveMaxAliveTierConfig {
  fromRound: number;
  max: number;
}

export interface WavesConfig {
  health: WavesHealthConfig;
  count: WavesCountConfig;
  spawnDelay: WavesSpawnDelayConfig;
  maxAlive: WaveMaxAliveTierConfig[];
}

export interface EconomyConfig {
  startingPoints: number;
  payouts: EconomyPayoutsConfig;
  killValues: KillValuesConfig;
  zombieMix: ZombieMixConfig;
  doors: DoorsConfig;
  wallBuys: WallBuysConfig;
  claw: ClawPriceConfig;
  discountRoundTo: number;
  upgrades: UpgradesConfig;
  wardrobe: WardrobePricesConfig;
  wearOMatic: WearOMaticConfig;
  ammoCache: AmmoCacheConfig;
  secondChance: SecondChanceConfig;
  kiosk: KioskPricesConfig;
  closing: ClosingPricesConfig;
  hazards: HazardPricesConfig;
  flashSales: FlashSalesConfig;
  rounds: RoundsConfig;
  waves: WavesConfig;
}

export const economy: EconomyConfig = {
  startingPoints: 500,

  // Points earned from combat
  payouts: {
    nonLethalHit: 10,
    headshotKillBonus: 40, // added on top of the zombie's kill value
    meleeKillBonus: 70, // added on top of the zombie's kill value
    helmetPopBonus: 100, // a gun or box cutter headshot that knocks Sir Waffles' helmet off
  },

  // Base points for killing each zombie type
  killValues: {
    shopper: 60,
    shoplifter: 70, // a little over a Shopper: it's the one you have to prioritise
    mallWalker: 60,
    mannequin: 100,
    cartPusher: 130, // 1.8x a Shopper's health (an even per-bullet payout would be 108), a little extra for how dangerous it is
    mascot: 300,
    janitor: 550,
    manager: 1000,
    guard: 750,
    influencer: 1000,
    lastCustomer: 2500,
    anchorTenant: 5000,
  },

  // Special zombie types mixed into the waves (every other spawn is a Shopper).
  //   fromRound        first round they can show up
  //   shareByRound     chance that each spawn is this type, from the last row whose fromRound is reached
  //   healthMultiplier x the round's zombie health (waves.health below)
  //   introSpawnIndex  in the first round they can appear, the spawn with this index (0 = the first) is
  //                    forced to be one if none has come yet, so the "they're here" banner always has a zombie
  //   maxAlive         further selections become Shoppers while this many are alive
  zombieMix: {
    // Round 4+: the Shoplifter (zombies.js; game/shoplifting.js). It took the Mall Walker's slot (13 November 2026): it pressures your
    // points, not your legs. At most 3 alive (further picks become Shoppers).
    shoplifter: {
      fromRound: 4,
      shareByRound: [
        { fromRound: 4, share: 0.12 },
        { fromRound: 6, share: 0.18 },
        { fromRound: 9, share: 0.2 },
      ],
      healthMultiplier: 0.8,
      introSpawnIndex: 2,
      maxAlive: 3,
    },
    // SUMMON ONLY (no fromRound / shareByRound: never in a wave): the Mall Walker is the bosses' backup now (Skylar's fans, Kettle's
    // lockdown, the Last Customer: config/bosses.ts). It was in the waves from round 4 at up to 30%, outrunning your walk: rounds
    // turned into running away (playtest, 13 November 2026).
    mallWalker: {
      healthMultiplier: 0.65,
    },
    cartPusher: {
      fromRound: 6,
      shareByRound: [
        { fromRound: 6, share: 0.1 },
        { fromRound: 10, share: 0.15 },
      ],
      healthMultiplier: 1.8, // (was 2.2: a bullet sponge by round 12)
      introSpawnIndex: 1,
      maxAlive: 3,
    },
    mannequin: {
      fromRound: 8, shareByRound: [{ fromRound: 8, share: .05 }, { fromRound: 12, share: .08 }],
      healthMultiplier: .8, introSpawnIndex: 3, maxAlive: 2,
    },
    mascot: {
      fromRound: 10, shareByRound: [{ fromRound: 10, share: 0.04 }],
      healthMultiplier: 5, introSpawnIndex: 4, maxAlive: 2,
    },
  },

  // One purchase per destination, through any entrance. Shared connections are free
  // once both adjoining areas are unlocked. Category stays 'door' for Flash Sales.
  doors: {
    parkingLot: 1250,
    hallway: 500,
    megaMart: 750,
    foodCourt: 1000,
    serviceCorridor: 1000,
    departmentStore: 1250,
    atrium: 1250,
    upstairs: 1250,
    cinema: 1250,
  },

  // Wall-buy weapon prices. Buying a weapon you already own refills its ammo for `ammo`.
  wallBuys: {
    priceGun: { weapon: 500, ammo: 250 },
    nailGun: { weapon: 1000, ammo: 500 },
    // The Mega Mart's and the Service Corridor's guns:
    foamDartBlaster: { weapon: 1200, ammo: 600 },
    confettiCannon: { weapon: 1500, ammo: 500 }, // (was 750: dearer than the 400 RESTOCK-O-MATIC refill)
    // The three late guns (priced from `npm run balance`): ammo about half the gun, like the others.
    rivetRifle: { weapon: 1500, ammo: 750 }, // stronger automatic rifle; smaller magazine and quicker handling than Coil (Grand Atrium)
    coilNailer: { weapon: 2500, ammo: 650 }, // late Cinema purchase: large drum, slow reload and 2-target pierce
    barcodeScanner: { weapon: 1750, ammo: 600 }, // a full 420 beam every scan, pierces 4, rings up what it hits (HOFFMAN'S; 13 November 2026 rework). Ammo was 900: the dearest refill for the fewest shots (docs/archive/balance-review.md, G5)
  },

  // GRAB-A-GUN, the claw machine (config/clawMachine.js): one grab. 1,500 = what a site's first grab wins in wall value (it was 1,000 and
  // won 1.52x that: docs/economy-report.md, D).
  claw: { grab: 1500 },

  // Discounted prices (Flash Sales, game/pricing.js) are rounded to the nearest multiple of this.
  discountRoundTo: 10,

  // Gun upgrades (what they do: config/upgrades.js). Tiers are bought one at a time for the gun in your hand;
  // each tier costs about one round's earnings at the round it's meant for (round 12 pays ~3,400).
  upgrades: {
    workshop: { ritual: 4000, restuff: 750 },
    tiers: { deluxe: 1000, premium: 3000, platinum: 6000 },
    renewals: [4000, 5000, 6500, 8000, 10000, 12500, 15000, 18000, 21000, 25000], // Warranty Renewals past Platinum (config/upgrades.js renewals), each dearer than the last
    attachments: {
      extendedNozzle: 1000, sawnOff: 1000, // barrel (Mega Mart hardware)
      laserPointer: 750, zoomLens: 750, // sight (Byte Me Electronics)
      gripTape: 750, wristband: 750, // grip (Good Sports)
      jumboPack: 1000, speedLoader: 1000, // magazine (Play Time Toys)
    },
  },

  wardrobe: {
    paperHat: 750, aviators: 1250, glasses: 1500,
    cardigan: 1500, sandwichBoard: 1500, hiVisVest: 1250, // (cardigan was 2,500: the same four Shopper hits as the Sandwich Board for 1,000 more; docs/archive/balance-review.md, P4)
    lightUpSneakers: 1250, orthopedicWalkers: 1000, wheelieSneakers: 1000,
    fannyPack: 1500, foamFinger: 750, goldCard: 2000,
  },

  // The WEAR-O-MATIC (arena survival only: config/arenas.js wardrobeMachine): any Wardrobe item at its price above times this,
  // a convenience fee, rounded to discountRoundTo. Read through g.pricing.priceOf('wearOMatic', id).
  wearOMatic: { markup: 1.2 },

  // Ammo cache (RESTOCK-O-MATIC): refills the gun in your hand for 1.25x its wall-buy ammo price (or `price` for non-wall guns).
  ammoCache: { price: 500, markup: 1.25 },
  // Second Chance (Customer Service's third window; game/secondChance.js): one automatic self-revive per run. What the revive
  // gives is in config/feel.js (health.secondChance). In no Flash Sale group; the Discount Code and Employee Discount apply.
  secondChance: { price: 2000 },
  // Kiosk Kevin (phase 7, from `npm run kiosk`: each at least 40% of what round 2 pays; the Soda Bomb was 300).
  kiosk: { sodaBomb: 500, bubbleWrap: 500, airHorn: 500, sparklerCake: 400, glitterBomb: 750, sentry: 1500 },

  // Closing Time's quest prices (docs/archive/closing-time-plan.md): one Night Safe deposit. Read through g.pricing.priceOf('closing', id).
  // returnsDesk: no longer a price anyone pays (the Return quest issues the gun free: config/returnQuest.js). It stays as the
  // gun's nominal worth, which the claw machine's report reads.
  closing: { nightSafe: 1000, validation: 5000, returnsDesk: 10000, returnsAmmo: 2500 },

  // Environmental hazards (docs/archive/hazards-plan.md, config/hazards.js): pay-to-trigger mall traps with cooldowns.
  hazards: {
    fountain: 750,
    fryer: 750,
    sprinklers: 600,
    paLure: 500,
    projector: 750,
  },

  // FLASH SALES (game/flashSales.js): the mall PA announces a discount on one group of prices for a while. Times are
  // play time (not while paused or dead). `groups`: id, label, categories (pricing categories, game/pricing.js),
  // weight (how likely), and the PA lines ({pct} = the discount). A sale is a PRICE, so it is the one place a percentage is still shown (the words-only rule covers what upgrades DO: config/effectWords.js). A group is skipped when it would be useless right
  // now (every door already open, every wall gun owned, every gun already Platinum).
  flashSales: {
    enabled: true,
    firstDelaySeconds: 180, // quiet time into a run before the first teaser (190 s to go-live with teaserSeconds)
    gapSeconds: { min: 240, max: 420 }, // quiet time after a sale ends (rarer, higher-signal events)
    teaserSeconds: 10, // warning lead time announced on the PA before a sale goes live
    durationSeconds: 45,
    retrySeconds: 30, // when nothing was worth discounting, look again this soon
    discounts: { min: 0.25, max: 0.5, step: 0.05 }, // "25-50% off"
    teaser: {
      kicker: 'Flash sale soon',
      lines: [
        'Attention shoppers: in {lead}, a flash sale on {label}. Please do not run. Running comes later.',
        'In {lead}, prices drop on {label}. Please form an orderly stampede.',
        'Markdowns on {label} begin in {lead}. Keep elbows tucked.',
        'A temporary promotion on {label} starts in {lead}. Stay calm.',
        'Wait {lead} for discounts on {label}. Impulse violence waits too.',
        'In {lead}, corporate will regret discounting {label}. Browse safely.',
        'Savings on {label} go live in {lead}. Carts remain single-file.',
        'Prepare wallets: {lead} until reduced pricing on {label}.',
      ],
    },
    doorbuster: {
      enabled: true,
      weight: 0.85, // weighted alongside eligible normal groups
      fromRound: 3, // never before round 3 on scheduled rolls
      durationSeconds: 20, // short window on one specific unowned / reachable item
      discounts: { min: 0.65, max: 0.75, step: 0.05 }, // steep 65-75% off one item
      teaser: {
        kicker: 'Doorbuster soon',
        text: 'Attention shoppers: in {lead}, a Doorbuster on {item} in {area}. Sensible shoes are recommended.',
      },
      start: {
        kicker: 'Doorbuster',
        text: 'Doorbuster! {Item} in {area}, {pct}% off, while supplies last.',
      },
      end: {
        kicker: 'Doorbuster over',
        text: 'The Doorbuster on {item} has ended. Thank you for trampling responsibly.',
      },
      sold: { // you bought it: the sale ends and the rush comes
        kicker: 'Sold',
        text: 'Sold! {Item}, {pct}% off. The other shoppers saw that.',
      },
      // Only an item you can get to in time: by route (zombie nav) within this share of the window at your sprint speed
      // (stats.sprintSpeed; 0.5 of 20 s at 8 m/s = 80 m of route).
      reachShareOfWindow: 0.5,
      // The shoppers who saw you buy it: extra zombies near the item (open zones only), coming when you BUY the Doorbuster
      // (a sale you let pass costs nothing). Extra (not taken from rounds.remainingToSpawn), so wave sizes never shrink.
      rush: {
        baseCount: 3,
        perRound: 0.5, // +1 extra shopper per 2 rounds past fromRound
        maxCount: 8, // hard cap regardless of round
        nearestMarkers: 5, // pick from this many closest open-zone spawn markers to the item...
        maxMarkerDistance: 18, // ...that are within this many metres of it (another floor counts 4x); else the single nearest
        spawnIntervalSeconds: 0.45,
        retrySeconds: 0.35,
      },
    },
    // In-world floating clearance tag & Doorbuster beacon (fx/saleTagView.js). Kept tiny and shared across instances.
    worldTag: {
      maxNormal: 24,
      maxDoorbuster: 6,
      hoverY: 0.72,
      wallOffset: 0.28, // nudge forward along a spot's outward wall normal so tags sit clear of frames
      doorOffset: 0.8, // a shutter's tag: out on the bought side, clear of the shutter (half its depth + the spinning tag's half width)
      doorProbe: 1.5, // metres out from a shutter on each side to find which side is bought (game/flashSales.js doorNormal)
      beaconFloorDrop: 1.25,
      syncIntervalSeconds: 0.25,
      bobAmplitude: 0.08,
      bobSpeed: 2.6,
      spinSpeed: 0.9,
      doorbusterSpinSpeed: 1.5,
      doorbusterPulseSpeed: 4.5,
      doorbusterPulseAmplitude: 0.08,
      tagWidth: 0.62,
      tagHeight: 0.3,
      doorbusterWidth: 0.86,
      doorbusterHeight: 0.36,
      canvasWidth: 256,
      canvasHeight: 128,
      fontSize: 56,
      minFontSize: 22,
      colors: {
        soonBg: '#f6ebd0',
        soonBorder: '#a14759',
        soonInk: '#422731',
        saleBg: '#f3c66e',
        saleBorder: '#2a1c2e',
        saleInk: '#422731',
        doorbusterBg: '#d62839',
        doorbusterBorder: '#ffe066',
        doorbusterInk: '#fff4e0',
      },
    },
    groups: [
      {
        id: 'doors', label: 'Security shutters', categories: ['door'], weight: 1,
        start: { kicker: 'Flash sale', text: 'Security shutters are {pct}% off! Please do not ask what is behind them.' },
        end: { kicker: 'Sale over', text: 'The shutter sale has ended. Thank you for shopping. Please stop.' },
      },
      {
        id: 'weapons', label: 'Wall guns', categories: ['weapon'], weight: 1,
        start: { kicker: 'Flash sale', text: 'Wall guns are {pct}% off! Limited stock. Unlimited shoppers.' },
        end: { kicker: 'Sale over', text: 'The gun sale has ended. All sales are final. So are you.' },
      },
      {
        id: 'ammo', label: 'Ammo', categories: ['ammo', 'ammoCache'], weight: 1.3,
        start: { kicker: 'Flash sale', text: 'Ammo is {pct}% off! Please shoot responsibly. Or do not.' },
        end: { kicker: 'Sale over', text: 'The ammo sale has ended. We regret nothing.' },
      },
      {
        id: 'tiers', label: 'Extended Warranties', categories: ['tier'], weight: 1,
        start: { kicker: 'Flash sale', text: 'Extended Warranties are {pct}% off at Customer Service! Dying is not covered.' },
        end: { kicker: 'Sale over', text: 'The warranty sale has ended. Your gun is now only a little bit covered.' },
      },
      {
        id: 'attachments', label: 'Gun attachments', categories: ['attachment'], weight: 1,
        start: { kicker: 'Flash sale', text: 'Gun attachments are {pct}% off in every store! Today only. (Today is all there is.)' },
        end: { kicker: 'Sale over', text: 'The attachment sale has ended. Please remove your shopping from the zombies.' },
      },
      {
        id: 'apparel', label: 'Apparel', categories: ['wardrobe', 'wearOMatic'], weight: 1, // (the racks, and the arenas' WEAR-O-MATIC)
        start: { kicker: 'Flash sale', text: 'Apparel is {pct}% off! Try before you die.' },
        end: { kicker: 'Sale over', text: 'The apparel sale has ended. Style remains optional.' }, // (unvoiced replacement for retired fitting-rooms line pa_68ee70c3)
      },
      {
        // GRAB-A-GUN (game/features/clawMachine.js). No eligibility rule: a sale while the machine is closed is simply wasted.
        // A plush refunds the sale price you paid, never the shelf price. (The Discount Code never applies to the claw.)
        id: 'claw', label: 'GRAB-A-GUN', categories: ['claw'], weight: 1,
        start: { kicker: 'Flash sale', text: 'GRAB-A-GUN is {pct}% off! Everyone\'s a winner.* (*See small print. Small print is out of stock.)' },
        end: { kicker: 'Sale over', text: 'The GRAB-A-GUN sale has ended. The claw is back to its usual grip.' },
      },
      {
        id: 'kiosk', label: "Kevin's cart", categories: ['kiosk'], weight: 1,
        start: { kicker: 'Flash sale', text: "Everything on Kevin's cart is {pct}% off. Kevin was not consulted." },
        end: { kicker: 'Sale over', text: "Kevin's cart is back to regular prices. Kevin was consulted." },
      },
      {
        id: 'hazards', label: 'Mall hazards', categories: ['hazard'], weight: 0.8,
        start: { kicker: 'Flash sale', text: 'Mall hazard switches are {pct}% off! Please stand clear of the wet floor.' },
        end: { kicker: 'Sale over', text: 'The hazard switch sale has ended. Management assumes no liability.' },
      },
    ],
  },

  // Round pacing
  rounds: {
    firstRoundDelay: 3, // seconds after the game starts before round 1's zombies begin spawning
    // When a round's last zombie dies, the next round number goes up immediately, then this
    // short break, then its zombies start trickling in.
    // 20 s = the SHOPPING WINDOW: time to walk to a shop and buy something (it was 10, with the last two zombies
    // of a round already running: there was no calm moment). The player can end it early: clockIn below.
    breakSeconds: 20,
    // "Clock in": hold this action during the break to call the next round now (game/clockIn.js). Not interact:
    // that one is busy buying things, and a missed Hold F at a shop must never end the break by accident.
    clockIn: {
      action: 'inspect', // an existing action (config/controls.js): I / D-pad down. A tap still inspects the gun
      holdSeconds: 0.8, // how long it must be held
      leadSeconds: 1.5, // the zombies come this long after clocking in (never later than the break would have ended)
      pa: {
        kicker: 'Attention shoppers',
        lines: [
          'An associate has clocked in early. Doors are opening now!',
          'Break declined. Management appreciates your eagerness.',
          'Early punch-in logged. Next wave approaching.',
          'Associate requested extra hours. Request approved.',
          'Timecard accepted. Rest period forfeited.',
          'Break ended by employee initiative. Please stand by.',
          'Early clock-in recorded. Floor is back in service.',
          'Overtime volunteered. Sending out the next shift.',
        ],
      },
      fromRound: 2, // offered in the break BEFORE this round and later (the short wait before round 1 is not a break)
    },
    spawnRetrySeconds: 0.5, // no usable spawn point (none open/reachable)? try again this soon
    // The last shoppers: once a round has nothing left to spawn and this many or fewer zombies are alive, the PA says so
    // ('waveEnding'). With speedUp, the stragglers (not bosses) also speed up to their fastest gait so the end of a round
    // isn't a hunt; it is OFF (13 November 2026: a sudden sprint from the last zombies caused cheap deaths). The straggler
    // helper (feel.stragglers: the last zombies glow through walls) does the finding instead.
    lastShoppers: {
      count: 2,
      speedUp: false,
      pa: {
        kicker: 'Attention shoppers',
        priority: 1,
        lines: [
          'Final clearance — registers closing shortly!',
          'Remaining shoppers, please make it quick.',
          'Few shoppers left. Till count imminent.',
          'Shutters closing shortly. Please clear out.',
          'Last call for late-shift browsing.',
          'Cashiers are counting down their drawers.',
          'Clearance aisle is nearly picked clean.',
          'Mopping starts right after this batch.',
          'Kindly wrap up your final selections.',
          'Floor sweeping commences momentarily.',
          'Nearly empty. Just the stubborn ones left.',
          'All stragglers, report to the register.',
          'Management is waiting to lock the doors.',
          'End-of-wave sweep is now in progress.',
          'Final foot traffic is now expedited.',
        ],
      },
    },
  },

  waves: {
    // HP: 150 at round 1, +75 per round through round 9, then x1.075 per round
    health: { roundOne: 150, perRoundIncrease: 75, linearUntilRound: 9, multiplierAfter: 1.075 },
    // Zombie count: round(6 + 2.5 * (round - 1))
    count: { base: 6, perRound: 2.5 },
    // Spawn delay: a slow trickle in the first rounds (earlyRounds, seconds, for rounds 1, 2, 3, 4),
    // then max(0.5, 2.0 * 0.95^(round - 1)) seconds from round 5 on.
    spawnDelay: { earlyRounds: [3.0, 2.6, 2.2, 1.9], base: 2.0, decayPerRound: 0.95, minimum: 0.5 },
    // Max zombies alive at once. Each entry applies from that round onward.
    maxAlive: [
      { fromRound: 1, max: 5 },
      { fromRound: 2, max: 6 },
      { fromRound: 3, max: 9 },
      { fromRound: 4, max: 12 },
      { fromRound: 6, max: 14 },
      { fromRound: 8, max: 16 },
      { fromRound: 10, max: 20 },
      { fromRound: 15, max: 24 },
    ],
  },
};

// --- Helpers that turn the wave data above into numbers for a given round ---

export function zombieHealthForRound(round: number): number {
  const h = economy.waves.health;
  const linearRound = Math.min(round, h.linearUntilRound);
  const linearHealth = h.roundOne + h.perRoundIncrease * (linearRound - 1);
  if (round <= h.linearUntilRound) return linearHealth;
  return Math.round(linearHealth * Math.pow(h.multiplierAfter, round - h.linearUntilRound));
}

// Health of one zombie of `typeId` in `round` (special types scale the round's health; see zombieMix).
export function zombieHealthFor(typeId: string, round: number): number {
  const mix = Object.hasOwn(economy.zombieMix, typeId)
    ? economy.zombieMix[typeId as ZombieMixTypeId]
    : undefined;
  const boss = Object.hasOwn(bossTypes, typeId)
    ? bossTypes[typeId as BossId]
    : undefined;
  const multiplier = mix?.healthMultiplier ?? boss?.healthMultiplier ?? 1;
  return Math.round(zombieHealthForRound(round) * multiplier);
}

// Which type the next spawn in `round` is, from zombieMix (`roll` 0..1, random by default).
export function zombieTypeForRound(round: number, roll: number = Math.random()): ZombieTypeId {
  for (const [typeId, mix] of Object.entries(economy.zombieMix) as [ZombieMixTypeId, ZombieMixEntryConfig][]) {
    if (!mix.shareByRound || round < mix.fromRound!) continue; // (a summon-only type, the Mall Walker, is never rolled)
    let share = 0;
    for (const row of mix.shareByRound) if (round >= row.fromRound) share = row.share;
    if (roll < share) return typeId;
    roll -= share;
  }
  return 'shopper';
}

export function zombieCountForRound(round: number): number {
  const c = economy.waves.count;
  return Math.round(c.base + c.perRound * (round - 1));
}

export function spawnDelayForRound(round: number): number {
  const s = economy.waves.spawnDelay;
  if (round <= s.earlyRounds.length) return s.earlyRounds[round - 1];
  return Math.max(s.minimum, s.base * Math.pow(s.decayPerRound, round - 1));
}

export function maxAliveForRound(round: number): number {
  let max = economy.waves.maxAlive[0].max;
  for (const tier of economy.waves.maxAlive) {
    if (round >= tier.fromRound) max = tier.max;
  }
  return max;
}
