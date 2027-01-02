// =============================================================================
// MALL PALETTE
// Flat colors shared by the mall's rooms and props (maps/mall/mall.js, props.js).
// =============================================================================

export const COLORS = {
  concourseWall: 0xf3ead9,
  startRoomWall: 0xc9b9a0,
  storefront: 0x8d7b93,
  ceiling: 0xfaf6ee,
  pillar: 0xe2dbcf,
  pillarBase: 0x9c8f80,
  wood: 0xa8763e,
  woodDark: 0x6e4a26,
  metal: 0x5d636b,
  planter: 0xd8cbb6,
  soil: 0x5a4030,
  leaves: 0x4caf50,
  leavesDark: 0x2f8f46,
  cardboard: 0xc79a5b,
  glass: 0x1e3650,
  lightPanel: 0xf4faff,
  deadLightPanel: 0x565c63,
  shopFrame: 0x2b2b2b,

  // Mega Mart (big-box store): cool white walls, blue + yellow brand stripe, steel shelving.
  megaMartWall: 0xdfe3e6,
  megaMartBlue: 0x1d4e89,
  megaMartYellow: 0xffd23f,
  gondolaBase: 0x4a5560,
  gondolaPanel: 0xb8bfc6,
  gondolaShelf: 0xd2d7dc,
  checkoutBody: 0x34495e,
  checkoutTop: 0xd9d9d9,
  checkoutBelt: 0x1f1f22,
  register: 0x2b2f36,
  registerScreen: 0x63e6be,
  serviceDoor: 0x7d8790,
  exitDoor: 0x9b2c2c,
  doorWindow: 0x24405e,
  plank: 0x7a5230,
  // Escalator + elevator (main hallway)
  escalatorBody: 0xa9b2ba,
  escalatorStep: 0x3d4249,
  escalatorPlate: 0x8d949c,
  safetyYellow: 0xffd23f,
  balustradeGlass: 0x9fd3e6,
  handrail: 0x1d1d22, // escalator rubber
  balustradeRail: 0xd9b86a, // the brass cap on glass balconies (black read as a bar across the view when looking over one)
  escalatorCladding: 0xb9a6dc, // the hallway escalator's painted side (lavender, the hallway's wainscot)
  rope: 0x8b1e2d,
  plywood: 0xc9a26b,
  elevatorSteel: 0xc4c9ce,
  elevatorFrame: 0x5d636b,
  indicator: 0x111114,
  // Food Court: stall kit, tables, bins
  stainless: 0xcfd4d8,
  grill: 0x2b2b2e,
  hotPlate: 0xff7a1a,
  fryerOil: 0xd9a441,
  tableTop: 0xf1faee,
  tableLeg: 0x5d636b,
  stool: 0xff4f9a,
  stoolAlt: 0x2ec4b6,
  trashCan: 0x2d6a4f,
  foodItems: [0xc0763a, 0xffd23f, 0xe63946, 0x58c46b, 0xf1faee, 0x8b5a2b],
  // Vending machine (the ammo cache)
  vendBody: 0x3b4d7a,
  // Customer Service desk
  deskBody: 0x2f6f73,
  deskTop: 0xe9e2d0,
  deskKick: 0x1d3f42,
  deskBell: 0xd8c27a,
  // Attachment counters (glass display cases + the hardware pegboard)
  caseBody: 0x2b2f36,
  caseGlass: 0xbfe6ef,
  pegboard: 0xc79a62,
  pegboardHoles: 0x8a6438,
  vendTrim: 0xffd23f,
  vendGlass: 0x153045,
  vendGlow: 0xb7f0ff,
  vendSlot: 0x1b1b20,
  // Service Corridor (back of house): drab walls, exposed pipes, lockers
  serviceWall: 0xbdb5a6,
  serviceCeiling: 0xd8d2c6,
  pipeGrey: 0x6c7a89,
  pipeRed: 0xb5543a,
  locker: 0x5d7f9e,
  lockerVent: 0x3f5a72,
  electricalPanel: 0x8a8f96,
  // Product boxes on the shelves (cereal, snacks, detergent, toys...)
  products: [0xff4f9a, 0xffd23f, 0x2ec4b6, 0xff8a3d, 0x9b6bff, 0x58c46b, 0xe63946, 0x3a86ff, 0xf1faee, 0xffb4a2],
};

export type MallColors = typeof COLORS;
