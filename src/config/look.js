// =============================================================================
// LOOK: art direction for the visual overhaul, "GRAND OPENING, FOREVER": a 1986 mall that never got the memo it's over.
// Lights on, pastels bright, neon buzzing, the PA still upbeat, and zombies shambling through it. The horror is how
// cheerful everything still is (corporate satire), not darkness. Darkness lives in the BACK of house and arrives with
// later rounds (step 7), not at the front. Zone palettes, neon, painted light, satire signage and clutter, as data. The
// HALLWAY is the reference room (maps/mall/hallwayLook.js builds it).
//
// Rules of the palette:
//   neon      hot pink / cyan / electric purple / sunset orange: signs, slogans, trim (lots of it)
//   base      bright 80s pastels: mint, peach, lavender walls, cream terrazzo, white ceiling, chrome trim
//   horror    in the details: a dead tube, goo on the shiny floor, a red emergency light by the staff door
//
// `runtime` is what the Graphics settings write (config/settings.ts) and the map reads every tick (like
// atmosphere.ambient.enabled), so a change applies at once without rebuilding anything.
// =============================================================================

import { NEON_COLORS } from './neon.js';

export const look = {
  runtime: {
    neonGlow: true, // neon halos + painted light pools (Graphics > Neon glow)
    clutter: 'full', // decoration density: 'none' | 'some' | 'full' (Graphics > Clutter)
    detailDistance: 'all', // small signs and posters drawn: 'all' | 'near' | 'close' (Graphics > Small detail; detailDistance)
    propDistance: 'all', // small objects drawn: 'all' | 'near' | 'close' (Graphics > Far objects; propDistance)
    zoneGrading: true, // per-area colour grading (Graphics > Zone lighting)
    vhs: 'off', // the VHS tape look: 'off' | 'subtle' | 'full' (Graphics > VHS filter; a style choice, off by default)
    horror: true, // the horror layer: lights dying, power cuts (Comfort > Horror lighting)
  },

  // THE HORROR LAYER (game/features/horror.js): the mall falls apart as the rounds climb. Visual only.
  horror: {
    fromRound: 5, // nothing before this round
    // Measured 11 November 2026: at the old 0.2 / lateHours 0.84 a round-21 hallway was only ~14% darker on screen than
    // with the layer off (no one could see it). Now about twice that: the hubs get properly dim, so neon and pickups glow.
    darkness: { perRound: 0.04, max: 0.4 }, // the whole mall's exposure falls this much per round past fromRound
    neonFailure: { perRound: 0.08, max: 0.6 }, // share of flickering neon (letters, tubes) that dies for good, per round
    neonBrownout: { perRound: 0.035, max: 0.5 }, // share of brightness EVERY tube loses (steady ones too), per round
    decay: { perRound: 0.07, max: 1 }, // how far the view drifts towards grading.grades.lateHours, per round (1 = all the way)
    lampDeaths: { everyRounds: 2, maxShare: 0.55, flickerSeconds: 2.5 }, // one more lamp dies every N rounds (it flickers first)
    panels: { dark: 0.06 }, // a lit ceiling panel's glow when every lamp of its area is out (1 = as built)
    powerCuts: {
      fromRound: 6,
      chance: 0.35, // per round
      delay: [10, 40], // seconds into the round
      seconds: [4, 6.5], // how long the area stays dark
      stutterSeconds: 0.8, // the power stutters back on at the end
    },
  },

  // SMALL DETAIL DISTANCE (fx/detailCulling.js, Graphics > Small detail): small printed things (signs, posters, labels up to
  // maxSize metres across) are hidden beyond these distances on weaker settings. 'all' = never hidden.
  detailDistance: { maxSize: 2.2, everyFrames: 6, metres: { all: Infinity, near: 22, close: 14 } },

  // FAR OBJECTS (fx/roomCulling.js, Graphics > Far objects): on the weakest settings, anything in a room whose bounding
  // sphere is under maxRadius metres (a sign, a neon letter, a clothes rack, Kevin's cart, a lost shoe: never a wall, a floor
  // or a merged batch) is not drawn beyond these distances. 'all' = never (Medium and High). It comes back `hysteresis`
  // metres nearer than it went, so it does not blink at the edge. Each is a draw call, and across the hallway a few pixels.
  propDistance: { maxRadius: 2, hysteresis: 1.5, metres: { all: Infinity, near: 30, close: 20 } },

  // BEACONS (fx/beacon.js): the light column over a power-up, a Closing Time key and Kevin's open cart (metres, seconds).
  // ringLift sits above the painted floor pools (0.012) and the medallions (0.016): never sharing a plane.
  beacons: { height: 3.4, radius: 0.14, opacity: 0.5, ringRadius: 0.6, ringOpacity: 0.7, ringLift: 0.022, pulseSeconds: 1.4,
    kevin: 0xffd23f }, // (Kevin's cart: the KIOSK KEVIN sign's yellow)

  // PRINTED SIGNS AND POSTERS (world/mapKit.js printedMaterial): lit like the wall they hang on, plus this much of their
  // own glow (0 = pure paint, 1 = as bright as an unlit sign) so they stay readable in a dim corner.
  print: { glow: 0.35 },
  // A sign's canvas is sized by the sign (world/mapKit.js signPixels): this many pixels per metre of width, within min..max.
  // (Every sign used to get 1024 pixels: about 770 MB of canvases across the mall.) 400/m keeps text crisp at arm's length.
  signTexture: { pixelsPerMetre: 400, min: 256, max: 1024 },

  // METAL SHEEN (fx/metalSheen.js): without anything to reflect, metal renders nearly black. Metal materials (metalness
  // >= minMetalness) get a tiny baked gradient: warm-white ceiling above, a lavender horizon, a dusk floor below.
  metalSheen: { ceiling: 0xf7f3ee, horizon: 0xd9cfe2, floor: 0x7d7290, intensity: 0.9, minMetalness: 0.3, size: 64 },

  // BAKED GROUNDING (world/staticBatch.js shadeAt): walls, counters and shelves darken towards the floor they stand on,
  // baked into the batched vertex colours at load (free to draw). floors = the floor levels (ground, upper floor).
  bakedShade: { strength: 0.2, fade: 1.6, minHeight: 0.35, floors: [0, 6.3] },
  // Static batching's chunk size (metres): merged meshes are split per chunk so the camera can skip far ones. Rooms and floors
  // are already apart (room culling's layers), so chunks can be big: 24 m drew about 10% fewer calls than 12 m (High, Level 2: 1,657 -> 1,480; triangles the same).
  batchCellSize: 24,

  // ZOMBIE EDGE GLOW (zombies/zombieRim.js): a soft rim of light round each zombie so it reads against the pastel walls,
  // tinted by kind. power = how tight the rim is (higher = thinner), strength = how bright.
  // A light rim does nothing against light walls, so in bright areas the edge goes DARK instead (darkEdge: the silhouette
  // shades towards a deep plum, like an ink line), and only where the view is dim (the back of house, late rounds, power
  // cuts) does the light rim take over. darkBelow: the view's exposure (zone grade x horror) at which the edge is all
  // light rim (first number) and all dark edge (second); in between they blend.
  zombieRim: {
    power: 3.2, strength: 0.36, darkStageBoost: 2.35,
    colors: { default: 0xffe6c8, shoplifter: 0xd0b8ff, mallWalker: 0xc8f0ff, cartPusher: 0xffd27a, mannequin: 0xd8e4ff, mascot: 0xffb26b, boss: 0xff8fb0 },
    darkEdge: { color: 0x2a1530, power: 2.2, strength: 0.6 },
    darkBelow: [0.68, 0.90],
    // Last-zombie straggler highlight (on-screen rim boost + through-walls silhouette): dual high-contrast bright/dark edge
    // so remaining zombies read clearly in both sunlit courts and darkened service corridors.
    straggler: {
      color: 0xffc857,          // warm amber-gold core glow in dim areas & occluded pulse
      darkEdgeColor: 0x160a1f,  // deep plum-ink border in bright areas so gold reads against pastel walls
      power: 2.0,               // tighter < 2.0 fills more of the silhouette; 2.0 keeps the form recognizable
      strength: 1.35,           // bright-area/dark-area rim boost intensity
      edgeStrength: 0.85,       // dark border boost around bright-zone stragglers
      pulseSpeed: 3.2,          // rad/s gentle breathing pulse
      pulseMin: 0.65,           // lowest pulse multiplier so the highlight never disappears
      throughWallColor: 0xff9f38,
      throughWallOpacity: 0.72,
      throughWallPower: 1.5,
      throughWallCore: 0.28,    // faint interior fill so distant limbs still read behind walls
    },
  },

  // THE SUN GOES DOWN (game/features/horror.js state.dusk, maps/mall/mall.js setDusk): golden hour at the start of a run,
  // dusk by the middle, a purple night by `toRound`. The skylight, the parking sky, the sky light and the Atrium's sun
  // shafts follow. Part of Comfort > Horror lighting (off = it stays golden hour).
  dusk: {
    fromRound: 2, toRound: 20,
    hemisphere: { sky: 0x5c5684, intensity: 0.38 }, // the mall's sky light at full night (day: config/environment.js)
    fill: { sky: 0x625a82, ground: 0x3b354b, intensity: 0.24 },
    sun: { color: 0x7b6ba8, intensity: 0.08 },
    skylight: { color: 0x5a4a8c, emissive: 0x3a2a6a, emissiveIntensity: 0.9 }, // the Atrium skylight at night
    parkingSky: 0x5b5280, // multiplies the parking sky's gradient at night
    shafts: 0, // the Atrium sun shafts' opacity at night (they fade out)
  },

  // THE VHS FILTER (fx/postProcessing.js VhsShader): a worn rental tape. Each number is at 'full'; 'subtle' scales them all.
  vhs: {
    strength: { off: 0, subtle: 0.5, full: 1 },
    scanlines: 0.14, // darkening between scanlines (one dark line every 2 screen pixels)
    bleed: 0.0028, // colour fringing: red and blue smeared sideways (fraction of the screen width)
    wobble: 0.0007, // the whole picture's gentle sideways waver
    grain: 0.05, // tape noise
    desaturate: 0.18, // tapes lose colour
    trackingBand: { height: 0.06, speed: 0.07, shift: 0.006, streaks: 0.25 }, // the bright rolling band of bad tracking
  },

  // ZONE LIGHTING (fx/zoneGrading.js): each area's grade; the view eases to the grade of the area the camera is in
  // (map.gradeZones says where they are). exposure scales the light (1 = as lit), tint multiplies the colour,
  // saturation 0 = grey / 1 = as is, contrast > 1 = deeper shadows, vignette = extra darkening at the screen edges (High only). Front of house stays bright; back of house goes dark.
  // fog / fogColor: a light per-area haze (three's exponential-squared fog: about 15% at 40 m for 0.01), eased like the rest.
  grading: {
    blendSeconds: 0.8, // how long a change of area takes to settle
    fallback: 'front', // anywhere outside every zone (the hallway)
    grades: {
      parkingLot: { exposure: 1.05, tint: [1.06, .98, .96], saturation: .94, contrast: 1.04, fog: .011, fogColor: 0xb58a8e },
      front: { exposure: 1, tint: [1, 1, 1], saturation: 1.04, contrast: 1.06, fog: .010, fogColor: 0xc9a6a4 }, // (a warm mauve haze, not white: depth without washing out)
      startRoom: { exposure: 0.97, tint: [1.03, 1, 0.94], saturation: 0.92, contrast: 1, fog: .008, fogColor: 0xf0e2c8 }, // faded clearance store
      foodCourt: { exposure: 1.02, tint: [1.04, 1, 0.95], saturation: 1.06, contrast: 1.03, fog: .009, fogColor: 0xe2bea4 }, // warm and hungry
      megaMart: { exposure: 1, tint: [0.97, 1, 1.04], saturation: 0.98, contrast: 1.02, fog: .009, fogColor: 0xe2ebf2 }, // cool fluorescent
      martBack: { exposure: 0.55, tint: [1.1, 0.88, 0.85], saturation: 0.8, contrast: 1.15, vignette: 0.2, fog: .022, fogColor: 0x5a2e2c }, // the stockroom walkway: dim, red
      serviceCorridor: { exposure: 0.42, tint: [0.88, 1.05, 0.8], saturation: 0.6, contrast: 1.2, vignette: 0.3, fog: .03, fogColor: 0x3d4a38 }, // back of house: dark, sick green
      level2: { exposure: 1, tint: [1.05, 0.98, 0.92], saturation: 1.05, contrast: 1.07, fog: .012, fogColor: 0xc3978f }, // the Sunset Promenade
      cinemaLobby: { exposure: 1.02, tint: [1.06, 1, .98], saturation: 1.02, contrast: 1.02, fog: .012, fogColor: 0x3f2a3c },
      cinemaScreen: { exposure: .82, tint: [.99, .96, 1.08], saturation: .94, contrast: 1.04, fog: .02, fogColor: 0x221a2c },
      cinemaService: { exposure: .70, tint: [.98, 1.03, 1.03], saturation: .85, contrast: 1.06, fog: .02, fogColor: 0x3a4440 },
      atrium: { exposure: 1.03, tint: [1.05, 0.99, 0.92], saturation: 1.06, contrast: 1.05, fog: .008, fogColor: 0xd4ab8a }, // under the sunset skylight
      departmentStore: { exposure: 1.01, tint: [1.04, 1, 0.95], saturation: 1, contrast: 1.02, fog: .010, fogColor: 0xe9d6c4 }, // HOFFMAN'S: warm, a little upscale
      // The horror layer's late rounds (horror.decay): MULTIPLIED onto each area's own grade (vignette and fog added), so
      // dark rooms get darker rather than brighter: dimmer, greyer, harder, a little sick, hazier.
      lateHours: { exposure: 0.68, tint: [0.97, 1.0, 0.9], saturation: 0.7, contrast: 1.2, vignette: 0.3, fog: .006, fogColor: 0x262436, fogBlend: 0.55 },
      powerCut: { exposure: 0.34, tint: [1.18, 0.58, 0.54], saturation: 0.55, contrast: 1.18, vignette: 0.38, fog: .03, fogColor: 0x2a0c0c }, // the horror layer: emergency red
    },
  },

  // The start room: Parker's Office Supply (Est. 1974), an independently operated stationery & business-machine store
  // weeks into liquidation. Aged warm ivory walls, deep burgundy wainscot, walnut chair rail, mustard pinstripe, and
  // warm-amber / crimson vintage neon accents that sit distinct from the mall's pastel concourse.
  startRoom: {
    wall: 0xe8ddc6, // warm aged ivory
    wainscot: 0x5c222e, // Parker's deep burgundy
    rail: 0x6b492c, // walnut wood chair rail
    band: 0xc89632, // muted mustard corporate stripe
    baseboard: 0x2c201b, // dark walnut-brown skirting
    signs: { thanks: '#ffbe55', clearance: '#ff3b3b' },
    satire: {
      thanks: 'THANK YOU FOR SHOPPING',
      clearance: 'CLEARANCE',
      closing: ['STORE CLOSING', "After 12 years at Sunset Galleria, Parker's Office Supply is closing its doors. All stock and fixtures must be liquidated. — The Parker Family"],
    },
  },

  hallway: {
    wall: 0xcfeae0, // pale mint (upper wall)
    wainscot: 0xb9a6dc, // lavender, 0 .. wainscotHeight
    wainscotHeight: 1.1,
    rail: 0xd8dce4, // chrome rail on top of the wainscot
    stripe: { color: 0xf7b39b, y0: 1.32, y1: 1.5 }, // a peach band above the rail
    ceiling: 0xf7f3ee,
    // cream terrazzo, pink grout lines; more tile-to-tile variation and a matter finish than the shared tile surface, so
    // the hub's long floor has some value contrast and the lamps don't burn white hot spots into it
    floor: { base: '#efe3d4', grout: '#e893bd', variation: 24, seed: 5, roughness: 0.55 },
    lamp: { color: 0xfff0dc, intensity: 22, distance: 22 }, // warm white: the mall is OPEN
    panel: 0xfff8ee, // ceiling light panels: warm white (one is dead)
    panelGlow: 1.3,
    backing: '#2a1838', // dark panels behind neon on pastel walls (neon alone washes out on light colours)

    trimY: 3.4, // the neon trim tubes along the long walls
    trim: { north: NEON_COLORS.cyan, south: NEON_COLORS.hotPink },
    signs: {
      foodCourt: NEON_COLORS.hotPink,
      megaMart: NEON_COLORS.cyan,
      atrium: NEON_COLORS.sunsetOrange,
      staffOnly: NEON_COLORS.emergencyRed,
      storefront: '#ff4838',
      logo: NEON_COLORS.electricPurple,
      sun: NEON_COLORS.sunsetOrange,
      star: NEON_COLORS.hotPink,
      open: NEON_COLORS.hotPink,
      smile: NEON_COLORS.cyan,
    },

    // Painted light: soft additive glows under neon (no real lights). opacity = strength (subtle on bright walls).
    pools: { wallOpacity: 0.22, floorOpacity: 0.2, trimOpacity: 0.12 },

    // The corporate cheer (world/posterTextures.js + neon): every line is a little wrong.
    satire: {
      open: 'OPEN 24/7/365/FOREVER',
      smile: "SMILE! IT'S IN YOUR CONTRACT",
      customerBanner: ['THE CUSTOMER IS ALWAYS RIGHT', '(BEHIND YOU)'],
      familyBanner: ["WE'RE A FAMILY HERE", "(YOU CAN'T LEAVE)"],
      sunny: ['HAVE A SUNNY DAY!', 'Exits are for customers who have finished shopping.'],
      rewards: ['Galleria Rewards', 'Earn points for every shopper you serve!'],
      lostChildren: ['Lost Children', 'will be kept at Customer Service. Forever.'],
      wetFloor: ['Caution: Wet Floor', "Please don't ask what it is."],
      escalator: ['RIDE AT YOUR OWN RISK', 'Management is not responsible for where it takes you.'],
    },

    // Clutter along the walls (world/scatter.js): kinds + weights, density per m2 at 'full'.
    clutter: {
      seed: 1986,
      perSquareMeter: 0.1,
      kinds: { receipts: 4, sodaCup: 2, shoppingBag: 2, popcorn: 1.5, puddle: 2, brokenGlass: 1, trashPile: 1, coins: 1.2, cassettes: 1, cautionTape: 0.6 },
    },
  },

  // The Food Court: the cheeriest room in the mall (peach, teal, coral), and the hungriest.
  foodCourt: {
    wall: 0xffd9c4, // peach
    wainscot: 0x74c7bd, // teal
    rail: 0xd8dce4,
    band: 0xff9f8b, // coral
    floor: { base: '#fbebd9', grout: '#6cc8bc', variation: 14, seed: 3 }, // cream terrazzo, teal grout
    trimY: 5.4,
    trim: NEON_COLORS.sunsetOrange,
    signs: { meat: NEON_COLORS.hotPink, eat: NEON_COLORS.cyan, refills: NEON_COLORS.electricPurple },
    satire: {
      meat: 'FRESH MEAT DAILY',
      eat: 'EAT · SHOP · REPEAT',
      refills: 'FREE REFILLS*',
      refillsSmall: ['*Of what?', 'Management reserves the right not to say.'],
      inspection: ['Health Inspection: A+', 'Inspector not seen since March.'],
      combo: ['TRY OUR NEW BRAINS COMBO!', '(CONTAINS BRAINS)'],
      seat: ['SEAT YOURSELF!', 'Tables are for paying customers. Mostly.'],
    },
    clutter: {
      seed: 1987,
      perSquareMeter: 0.07,
      kinds: { sodaCup: 4, popcorn: 3, receipts: 2, puddle: 2, trashPile: 1.5, shoppingBag: 1, overturnedChair: 0.8, coins: 0.8 },
    },
  },

  // The Mega Mart: a fluorescent big box, cool white and brand blue, still promising savings. Its back walkway (stockroom,
  // receiving) is back of house: a dying red emergency tube, and that's where the light goes.
  megaMart: {
    wall: 0xe8edf1, // cool white
    wainscot: 0x263d5c, // Mega Mart navy
    rail: 0xd8dce4,
    band: 0xf58a39, // Mega Mart orange
    floor: { base: '#eef1f3', grout: '#9cc3e6', variation: 8, seed: 21 }, // white vinyl, pale blue grout
    trimY: 3.9,
    trim: NEON_COLORS.cyan,
    signs: { slogan: NEON_COLORS.cyan, live: NEON_COLORS.hotPink, emergency: NEON_COLORS.emergencyRed },
    satire: {
      slogan: 'LOW PRICES. LOWER STANDARDS.',
      live: 'SAVE MONEY. LIVE LESS.',
      mustGo: ['EVERYTHING MUST GO!', '(INCLUDING YOU)'],
      priceMatch: ['Price Match Guarantee', "We match any price. We just don't pay it."],
      shopTillYouDrop: ['SHOP TILL YOU DROP!', "We'll take it from there."],
      bulk: ['Bulk Savings', 'Buy 2, get 1 eaten free.'],
      stockroom: ['Stockroom Rules', '1. Do not open the stockroom. 2. See rule 1.'],
    },
    clutter: {
      seed: 1988,
      perSquareMeter: 0.05,
      kinds: { receipts: 3, shoppingBag: 3, sodaCup: 1.5, puddle: 1.5, brokenGlass: 1, coins: 1, trashPile: 1, cautionTape: 0.6 },
    },
  },

  // The Service Corridor: BACK OF HOUSE, where the cheer runs out. Institutional two-tone (sick green under nicotine cream),
  // a dying green tube, a red EXIT, and staff notices that say the quiet part out loud.
  serviceCorridor: {
    wall: 0xcfc6ad, // nicotine cream (upper wall)
    wainscot: 0x6f8c6a, // institutional green
    wainscotHeight: 1.2,
    rail: 0x55595c, // dull steel
    band: 0x9c3b33, // a dull red stripe
    trimY: 2.95,
    signs: { tube: NEON_COLORS.sickGreen, exit: NEON_COLORS.emergencyRed },
    satire: {
      clockIn: ['Have you clocked in?', 'There is no clocking out.'],
      mandatoryFun: ['Mandatory fun', 'Thursdays. Attendance is mandatory. So is fun.'],
      seeSomething: ['If you see something', 'say nothing. Management is aware.'],
      breakRoom: ['Break room closed', 'Breaks are a privilege. Privileges are suspended.'],
    },
    clutter: {
      seed: 1989,
      perSquareMeter: 0.14,
      kinds: { puddle: 3, trashPile: 2, cardboardBox: 1.5, receipts: 1.5, cautionTape: 1.2, brokenGlass: 1.2, ceilingTile: 1, sodaCup: 0.8 },
    },
  },

  // Level 2, the Sunset Promenade (its peach / coral / dusk-purple surfaces are in levelTwo.js): pink trim, a sunset slogan,
  // an empty upper floor still pitching itself to tenants and to shoppers looking down from the balconies.
  level2: {
    trimY: 3.2, // above the floor
    trim: NEON_COLORS.hotPink,
    signs: { sunset: NEON_COLORS.sunsetOrange, leasing: NEON_COLORS.cyan },
    satire: {
      sunset: 'THE SUN NEVER SETS ON SAVINGS',
      leasing: 'YOUR STORE HERE!',
      leasingNote: ['Now leasing', 'Ask about our lifetime lease. Our very literal lifetime lease.'],
      top: ['WELCOME TO THE TOP!', '(PLEASE ENJOY IT. YOU ARE NOT LEAVING.)'],
      view: ['ENJOY THE VIEW!', 'Please do not feed the shoppers below.'],
      comingSoon: ['COMING SOON!', 'A brand-new store. Any day now. Since 1987.'],
      hiring: ['NOW HIRING: EVERYONE', 'Experience required: being here.'],
    },
    clutter: {
      seed: 1990,
      perSquareMeter: 0.05,
      kinds: { receipts: 2, sodaCup: 2, shoppingBag: 1.5, puddle: 1, coins: 1, popcorn: 1, cassettes: 1 },
    },
  },

  // The Grand Atrium: the showpiece. Two neon suns flank the SUNSET GALLERIA sign under the skylight, trim rings both floors
  // (orange round the arcade, pink and cyan round the upper ring), and the mall's promise across the court.
  atrium: {
    arcadeTrimY: 5.4, // round the arcade, under the ring
    ringTrimY: 3.2, // above the ring's floor
    trim: { arcade: NEON_COLORS.sunsetOrange, ringLong: NEON_COLORS.cyan, ringEnds: NEON_COLORS.hotPink },
    signs: { sun: NEON_COLORS.sunsetOrange, promise: NEON_COLORS.hotPink },
    satire: {
      promise: 'COME FOR THE SALES. STAY FOREVER.',
      grandOpening: ['GRAND OPENING!', '(SINCE 1986)'],
      lostFound: ['Lost & Found', 'Found: 1,204 left shoes. Lost: everyone.'],
      wish: ['MAKE A WISH!', 'Coins are non-refundable. So are wishes.'],
      rules: ['Atrium Rules', 'No running. No screaming. No leaving.'],
    },
    clutter: {
      seed: 1991,
      perSquareMeter: 0.06,
      kinds: { receipts: 2, coins: 2.5, sodaCup: 2, shoppingBag: 1.5, popcorn: 1, puddle: 1, brokenGlass: 0.8, fallenSign: 0.5 },
    },
  },

  // HOFFMAN'S · Est. Forever (maps/mall/departmentStore*.js; the room's own colours are config/departmentStore.js): the
  // department store that thinks it's still 1986's classiest address. Cream and gold, burgundy wainscot, a hot-pink script
  // logo, and copy that reads like a store policy written by the undead.
  departmentStore: {
    wainscot: 0x8c2f45, // burgundy
    rail: 0xc9a14a, // brass
    band: 0xe8b4bc, // dusty rose
    trimY: 4.35,
    trim: NEON_COLORS.hotPink,
    signs: { logo: NEON_COLORS.hotPink, border: NEON_COLORS.white, slogan: NEON_COLORS.cyan, size: NEON_COLORS.electricPurple },
    satire: {
      logo: "HOFFMAN'S",
      tagline: 'EST. FOREVER',
      final: 'ALL SALES FINAL. SO ARE YOU.',
      size: 'YOUR SIZE IS IN THE BACK.',
      hiring: ['Now hiring', 'Full time. All the time. Forever.'],
      layaway: ['Layaway plan', 'Pay forever. Take it home never.'],
      fitting: ['FITTING ROOMS', 'Limit 3 items. 0 exits.'],
      handwritten: ['No try-ons after closing', 'We close at death. Management.'],
      opening: ['GRAND OPENING', 'EVERYTHING MUST STAY'],
    },
    clutter: {
      seed: 1988,
      perSquareMeter: 0.05,
      kinds: { receipts: 3, shoppingBag: 3, coins: 1, brokenGlass: 0.8, puddle: 0.8, cautionTape: 0.4 },
    },
  },
};
