# Sunset Galleria — Mall-Wide Visual Depth & Detail Overhaul Spec

**Goal:** Eliminate flat 2D rectangles, painted decals, paper-thin facades, floating planes, and untrimmed box placeholders across the entire mall so every wing matches the visual bar of the mall's best parts:
- **Recessed 3D storefronts:** `src/maps/mall/atriumStorefronts.js`, `src/maps/mall/promenadeStorefronts.js`
- **Multi-part sculpted props & fixtures:** `src/maps/mall/cinemaLobbyDetails.js`, `src/maps/mall/martProducts.js`, `src/maps/mall/kioskCart.js`, `src/maps/mall/startRoomDetails.js`
- **Layered architectural trim:** Hoffman's hallway facade in `src/maps/mall/zoneLooks.js`

---

## Global Guardrails (Read Before Starting Any Pass)

1. **Draw-Call Budget (`tests/drawBudget.test.js`, `src/config/performance.js`):**
   - Budgets: `perShot <= 900`, `average <= 400`, `potatoPerShot <= 540`.
   - **Always reuse cached `kit.mat(color, opts)` materials** (never allocate a fresh `new THREE.MeshStandardMaterial` inside loops) so `batchStatic()` merges static boxes/cylinders/cones automatically into one draw call per cell per material.
   - Avoid spawning dozens of unique canvas-textured `kit.sign` planes; group repeated small 3D parts onto shared materials or instanced/merged geometry.
   - Run `npm test -- tests/drawBudget.test.js` at the end of every pass.
2. **Collision, Spawns & Navigation Invariants:**
   - Purely decorative additions must pass `{ collide: false }` (or live inside an existing solid/sealed footprint).
   - Never shrink walkable corridors, block zombie spawn markers, obstruct `lostFound` pickups, alter `ignoreShots` railing counts (`tests/levelTwo.test.js`), or change vaultable heights (`0.95 m` counters, balcony `ledge` rails).
   - Whenever cutting a new wall opening for a recessed display/alcove (`kit.wall(..., { openings })`), place a solid non-vaultable collider across the sealed opening and **extend the room's `cullAreas` entry in `src/maps/mall/mall.js`** so the recessed room is never culled prematurely.
3. **Material, Atlas & Typeface Rules:**
   - Never use transparent sign styles (`ovalPlaque`, `ribbon`) inside opaque shared atlases (`atriumStorefronts.js`, `concourse.js` — guarded by `tests/atriumStorefronts.test.js` and `tests/concourse.test.js`).
   - Never hardcode CSS font strings; always use `src/config/typefaces.js` roles (`tests/typefaces.test.js`).
   - If creating any new file under `src/`, add a one-line entry in `docs/folder-structure.md` (`tests/docs.test.js`).
4. **Testing & Memory Discipline (16 GB PC):**
   - While iterating, run only targeted test files via `npm test -- tests/a.test.js tests/b.test.js` (never bare `node --test`).
   - Subagents must **never** run the full `npm test` suite; run the full suite once after integrating a wave or completing all passes.
   - Always run `npm run build` after code changes.
   - Shell note on Windows PowerShell 5.1: do not use `&&` or `||` chaining; use `;` and check `$LASTEXITCODE`.

---

## Dependency & Parallelism Plan

- **Run Pass 1 FIRST.** It upgrades the shared builders in `src/maps/mall/props.js` and `src/maps/mall/lookKit.js` plus the standalone interactive machines, establishing the visual baseline and eliminating `props.js` merge conflicts for later passes.
- **After Pass 1, Passes 2–6 can run either sequentially or in two conflict-free parallel waves:**
  - **Wave A (fully disjoint files):** Pass 3 (Hoffman's + Build-A-Blaster) + Pass 4 (Food Court + Arcade) + Pass 5 (Grand Atrium + Sunset Cinema)*
  - **Wave B (touches `mall.js`):** Pass 2 (Level 2 Promenade + Main Hallway + Start Room + Restrooms), then Pass 6 (Customer Parking + Mall Exterior + Mega Mart + Service Corridor)
  - *Note on `src/maps/mall/mall.js`:* If Pass 5 adds recessed Atrium upper-north alcoves that expand `cullAreas`, apply that 2-line `cullAreas` edit in the integration step so Wave A never touches `mall.js`.

---

## Pass 1 — Shared Mall Foundations & Interactive Machines

**Status:** Prerequisite for Passes 2–6.
**Files Owned:**
- `src/maps/mall/props.js` (shared primitives ONLY — leave `foodStall` for Pass 4)
- `src/maps/mall/lookKit.js`
- `src/maps/mall/restockMachine.js`
- `src/maps/mall/wardrobeMachine.js`
- `src/maps/mall/wardrobeDisplays.js`
- `src/maps/mall/clawCabinet.js`
- `src/maps/mall/kioskCart.js`

### Checklist
1. **Recessed Vending & Interactive Machines:**
   - **`RESTOCK-O-MATIC` (`src/maps/mall/restockMachine.js:123-208`):** Split the cabinet front into back + left/right cheeks + base + header around a real `0.25 m`-deep recessed display bay; place the 4 shelves + ammo boxes *inside* the recess behind a framed transparent glass pane; recess the delivery chute inward with a hinged push-flap; deepen the LCD bezel; add a solid `0.06 m` cabinet core + end-caps inside the projecting `AMMO ▸ ▸` blade sign so it is not hollow edge-on.
   - **`WEAR-O-MATIC` (`src/maps/mall/wardrobeMachine.js:48-110`):** Same structural recess (`0.25 m` display cavity enclosed by transparent glass, shelves inside instead of protruding 17.5 cm out into the aisle); give displayed garments 2–3 part silhouettes (crown+brim hats, torso+sleeve tops); recess the delivery bin with a push-flap.
   - **Hallway Vending Machine (`src/maps/mall/props.js:754-800`):** Recess the product bay behind transparent glass (no protruding shelves/unlit exterior yellow slab) and recess the bottom delivery chute.
2. **Claw Cabinet & Kiosk Kevin Polish:**
   - **GRAB-A-GUN (`src/maps/mall/clawCabinet.js:119-132, 304-354, 369-374`):** Replace the zero-thickness single-sided 2D `PlaneGeometry` `claw_topper` with a 3D double-sided sculpted Sunny medallion (cylinder disc + 3D ray wedges + mounting post into header); add 3D emissive marquee bulb studs around the marquee frame; recess the prize chute pocket and coin-return cup; give prize capsules a two-tone equator split (colored lower half + translucent upper dome).
   - **Kiosk Kevin (`src/maps/mall/kioskCart.js:80-104, 151-181, 193-222`):** Add 3D gold divider trim/frames around the 3 `kevin_labels` slots and a slim bezel on `kevin_notice`; add physical raised horizontal slat ribs + chrome pull handle to `kevin_lid`; add small metal peg hooks and varied-depth stock items on the rear pegboard.
   - **Wardrobe Displays (`src/maps/mall/wardrobeDisplays.js:50-182`):** Add beveled/stepped trim frames around wall backing boards and `ticket` placards; refine boxy hero items (`shoe` angled toe box & collar, `hiVisVest`/`cardigan` notched necklines + hanger hooks, `foamFinger` rounded tip, `sandwichBoard` A-frame hinges/stays).
3. **Shared Architectural Props (`src/maps/mall/props.js`):**
   - **`boardedVent` (`lines 310-315`):** Add a recessed dark duct backing, 4-sided flanged metal vent frame, bent interior louver slats, and slightly crooked planks with nail heads (upgrades Hallway, Atrium, Service Corridor, Mega Mart, Hoffman's at once).
   - **`wallDoor` (`lines 288-307`):** Deepen perimeter jambs (`0.14–0.16 m`) so door leaves sit recessed inside the frame; add horizontal stainless crash/push bars, framed porthole/vision glass, hinges, and a threshold plate.
   - **`elevatorDoors` (`lines 573-592`):** Build a `0.22–0.24 m` stepped steel portal surround with recessed stainless door leaves, center rubber astragal, floor sill track, 3D up/down call buttons, extruded hall-lantern housing, and angled caution-tape strips.
   - **`railing` (`lines 558-566`):** Add a continuous floor base-shoe channel (`floorY..floorY + 0.08`) and vertical chrome/brass stanchion posts every `~1.8 m` + corner posts (preserve exact `ledge` / `ignoreShots` collider behavior!).
   - **`lightPanel` (`lines 172-177`):** Add a slim metallic perimeter troffer frame + cross-mullion grid around the glowing diffuser.
   - **`bench` (`lines 113-125`) & `planter` (`lines 133-168`):** Split bench tops into 3–4 slatted wood planks with support rails; add an overhanging stone coping rim + recessed soil bed to planters and cylindrical/tapered tree trunks.
   - **Escalator hanging sign (`lines 458-466`):** Replace the single-sided floating `ESCALATOR · LEVEL 2` plane with a double-sided solid framed sign housing suspended from its ceiling rods.
   - **Service & Mega Mart shared props (`props.js:258-281, 712-747`):**
     - `pipeRun`: cylindrical pipes (`CylinderGeometry`) + wall-clamp rings + flange collars + red handwheel valves.
     - `electricalPanel`: top/bottom conduit pipes, hinged door bezel, latch handle, and warning placard.
     - `lockerBank`: recessed door frames, louvered vents, base plinth, sloped dust hood, padlock hasps.
     - `checkout`: recessed base kick-plate, chrome bumper rail, recessed glass scanner plate on belt, small impulse-buy rack, sculpted register with angled keypad.
4. **Shared Look Kit (`src/maps/mall/lookKit.js:77-101, 142-151`):**
   - Add an optional `frame` / backing-board mode to `looks.poster` (flush `0.025 m` backing/bezel so posters never float 3 cm in mid-air with an open gap behind them; keep lightweight tape/tack tabs for casual flyers).
   - Add a subtle `0.03 m`-deep dark baseboard/skirting strip at floor level in `looks.bands`.

### Verification (Pass 1)
`npm test -- tests/maps.test.js tests/mall.test.js tests/levelTwo.test.js tests/wardrobe.test.js tests/clawMachine.test.js tests/kiosk.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Pass 2 — Level 2 Promenade, Main Hallway, Start Room & Restrooms

**Depends On:** Pass 1.
**Files Owned:**
- `src/maps/mall/levelTwo.js`
- `src/maps/mall/promenadeDetails.js`
- `src/maps/mall/promenadeShop.js`
- `src/maps/mall/promenadeStorefronts.js`
- `src/maps/mall/concourse.js`
- `src/maps/mall/hallwayLook.js`
- `src/maps/mall/startRoomDetails.js`
- `src/maps/mall/atmosphere.js`
- `src/config/concourse.js`, `src/config/promenade.js`
- `src/maps/mall/mall.js` (Start Room, Main Hallway, Restrooms, and Level 2 `cullAreas` sections only)

### Checklist
1. **Fix the Mystery Orange Block on Level 2 (`src/maps/mall/levelTwo.js:233-235`):**
   - Replace the cuboid "wet floor" cone (whose white stripe is buried inside it) with a real 3D A-frame wet-floor sign (matching `wetFloorCone()` in `atmosphere.js:205-220`) or tapered cone + weighted base + outward reflective collar, plus the tipped shopping bag mentioned in the comment.
2. **Level 2 `PRETZEL PALACE` Recessed 3D Storefront (`promenadeDetails.js:121-140`, `levelTwo.js`, `mall.js`):**
   - Cut a real opening in `level2_wall_north` (`x: 4..10`) matching `promenadeShopOpenings`, add a solid non-vaultable `level2_sealed_shop` collider, expand `level2` `cullAreas` north if needed, and build a `2.0–2.25 m` deep recessed 3D kitchen behind sealed glass/half-lowered security grille: tiled backsplash, stainless counter, deep glass warmer with 3D twisted pretzel tree, glowing pretzel oven, dough mixer, and angled hanging menu board.
3. **Level 2 `YOUR STORE HERE!` & `EAST WING · FUTURE EXPANSION` (`zoneLooks.js:277-298`, `levelTwo.js:87-96`):**
   - Turn `YOUR STORE HERE!` (`x ≈ -18..-13.5`, north wall beside `KEYS CUT`) into a recessed vacant storefront bay (pilasters, doorway frame, kraft-papered glass with a peek gap showing an empty painted interior/ladder/paint tin) so it harmonizes with `KEYS CUT` and `SHOE-PER SALE`.
   - Dress `EAST WING · FUTURE EXPANSION` (`x = 20`) as a 1986 mall construction hoarding: recessed portal frame, plywood panels with vertical batten seams, yellow/black hazard kickboard, small plexiglass peep-window looking into dark studs/plastic sheeting, and framed `COMING SOON` board.
4. **Level 2 `SHOE-PER SALE` Exterior & Promenade Details (`promenadeShop.js:1-64`, `concourse.js:108-143`, `levelTwo.js:137, 189-209, 238-257`, `promenadeDetails.js:28-103`):**
   - Frame `SHOE-PER SALE`'s two exterior doorways with pilasters, jamb trim, a 3D fascia header box, and a shallow glass shoe vitrine on the center pier (`x: -7.7..-6.3`); give the interior `shoe_display` island and `shoe_fitting_bench` proper legs/toe-kicks and cushion trim.
   - Add an identifiable double-framed glass entry door with chrome push-bar + stepped top cornice lip to the 4 recessed Level 2 shops in `concourse.js`, plus masking-tape strips on `KEYS CUT`'s `BACK IN 5 MINUTES` note.
   - Upgrade Level 2's 4 boarded vents (`levelTwo.js:238-257`) with metal duct frames & bent louvers; give `level2_landmark` a stepped plinth, recessed panels, and low-profile sculptural sunburst; match west wall benches to east lounge benches; add brushed-steel acoustic half-hoods to wall phones, angled pockets to magazine rack, and mullion grids + coffer trim to skylight strips.
   - Remove dead legacy flat-facade loop (`levelTwo.js:155-182`) if unused.
5. **Main Hallway Vitrines (`BYTE ME ELECTRONICS` & `PLAY TIME TOYS`, `concourse.js:80-84, 144-157`):**
   - Replace the last two 2D `paintInterior()` canvas quads with recessed 3D display boxes (keeping the `concourse_painted_hallway` / `concourse_glass` test invariants in `tests/concourse.test.js` satisfied!) containing 3D CRT TVs/boomboxes (`Byte Me`) and 3D toy shelves/blocks/plush (`Play Time Toys`) + framed 3D nameplate boxes below.
6. **Start Room Exterior & Interior Polish (`mall.js:274-278, 473-492`, `hallwayLook.js:58-68, 106-117`):**
   - Dress the Start Room hallway exterior (`x: -5..5, z = 6`) with pilasters, 3D fascia box, jamb trim, and flanking clearance display windows (matching the scale of `HOFFMAN'S` and `Customer Service`).
   - Add recessed toe-kick + vertical wood-slat front paneling to the Start Room checkout counter; add top seam flaps, packing tape, and labels to its 3 bare crates; frame `EVERYTHING MUST GO!`, `SUNSET GALLERIA`, and `TRADING HOURS` signs.
7. **Main Hallway Fixtures, Signs & Sealed Restrooms Alcove (`concourse.js:293-310, 446-452`, `mall.js:426-445`, `atmosphere.js:163-183`):**
   - **ATM (`x = 6.4`):** Stepped plinth, angled recessed keypad deck, recessed CRT hood with privacy wings, card slot, cash dispenser tray, lit canopy box.
   - **Drinking Fountain (`x = -20`):** Stainless backsplash, hollowed rimmed basin + drain grate, angled bubbler + chrome guard, front push-bar, louvered cooler sides.
   - **Fire Pull Stations (3x):** Stepped housing, white T-bar pull, vertical conduit pipe, red fire bell/strobe above.
   - **Returns Desk & Night Safe:** Ground the Returns Desk on a solid drop-bin pedestal with side cheeks and recessed CRT; give Night Safe a rotary deposit handle, armored bezel, hinge barrels, and dial.
   - **Hallway Directory, `directory_totem`, Swaying Sign & `mart_window_offer`:** Frame the hallway directory & `mart_window_offer` inside recessed wall cases; add plinth/pilasters/lit cap to `directory_totem`; sandwich a solid housing board inside the swaying `Food Court / Mega Mart` sign.
   - **Sealed Restrooms Alcove:** Add a shallow recessed tiled alcove near the hallway west end / service entry (non-colliding recess or wall-mounted architectural portal with framed Men's/Women's doors, backlit icon plaques, and `OUT OF ORDER` caution tape) so the `RESTROOMS →` signs pay off visually.

### Verification (Pass 2)
`npm test -- tests/concourse.test.js tests/levelTwo.test.js tests/promenade.test.js tests/promenadeDetails.test.js tests/mall.test.js tests/lostFound.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Pass 3 — Hoffman's Department Store & Build-A-Blaster Workshop

**Depends On:** Pass 1. (Independent of Passes 2, 4, 5, 6.)
**Files Owned:**
- `src/maps/mall/departmentStore.js`
- `src/maps/mall/departmentStoreDetails.js`
- `src/maps/mall/departmentStoreFixtures.js`
- `src/maps/mall/seamDetails.js`
- `src/config/departmentStoreDetails.js`
- `src/maps/mall/workshopRoom.js`
- `src/maps/mall/workshopDetails.js`

### Checklist
1. **Hoffman's Cosmetics & Fragrance Counters (`departmentStoreFixtures.js:42-69`):**
   - Keep existing `0..0.95 m` vaultable colliders unchanged.
   - Rebuild the visuals with a solid lower cabinet (`0..0.48 m`) + **real recessed upper glass vitrine (`0.48..0.91 m`)**: velvet display deck, mirrored back, brass corner frames, transparent glass panes + glass top, and real 3D miniature perfume bottles, compacts, and jewelry risers inside.
2. **Hoffman's Fitting Rooms (`departmentStoreFixtures.js:157-175`, `departmentStoreDetails.js:133-179`):**
   - Carve a **real `1.2–1.6 m`-deep recessed booth alcove** for the open middle zombie-spawn booth (preserving spawn clearance and outer collider envelope): side partition walls, carpeted floor, framed back mirror, real 3D bench with legs, coat hook + 3D draped garment, overhead booth downlight.
   - Give closed booths 0 and 2 shallow recessed vestibules behind sinusoidal/pleated 3D curtains on a cylindrical chrome rod with rings; add printed booth numbers (`1`, `2`, `3`) to the gold plaques.
3. **Hoffman's Shoe Wall (`departmentStoreFixtures.js:177-190`):**
   - Replace the solid slab + 2.5 cm flat shoe stickers with real `0.35 m`-deep recessed shelving (matching `westShelving` / `layawayShelving` in `departmentStoreDetails.js`), vertical uprights, angled display ledges, 3D shoe pairs (sole + heel + toe box + upper), and stacked shoeboxes.
4. **Hoffman's Architecture, Signs & Cinema Seam (`departmentStore.js:29-34`, `departmentStoreFixtures.js:65-68, 152-154`, `departmentStoreDetails.js:111-113, 182-213`, `seamDetails.js:19-37`):**
   - Add burgundy/plum wainscoting, baseboard skirting, brass-trimmed crown moulding, and wall pilasters aligned with the ceiling beams (`z = 13.25`, `19.75`).
   - Sandwich solid brass-framed boards (`0.03–0.05 m`) between all back-to-back hanging signs (`COSMETICS`, `FRAGRANCE`, `LAYAWAY`, clothing rack toppers, `EVERYTHING MUST STAY` ceiling banner + bottom dowel); give the makeover easel a tilted A-frame back leg + solid board.
   - Frame the full-length wall mirror with a recessed bezel/plinth and turn `SPRING COLLECTION · 1987` into a boxed shadow-box showcase.
   - Enclose the 5 Cinema Seam Promenade posters (`seamDetails.js:28-29`) in real `0.08–0.10 m`-deep 3D backlit glass poster cases; add bollards + caged bulkhead light over Hoffman's Receiving door.
5. **Build-A-Blaster Naming Booth (`workshopRoom.js:317-324`):**
   - Recess the upper portion (`counterHeight` to `height - 0.45`) by `0.8–1.2 m` into a real lit interior cabin: back wall, framed certificate shelves, overhead interior lamp, pass-through glass window with speaking grille/slot, and a sloped striped awning with scalloped valance & side brackets.
6. **Build-A-Blaster Returns Chute (`workshopRoom.js:195, 364-381`):**
   - Cut a real opening in `hall_north` (`kit.wall(..., { openings })`) and build a `1.0–1.5 m`-deep dark sheet-metal chute tunnel extending behind the wall with side rails, interior ribs, and a dim warning lamp so the animated swinging red flap reveals a real tunnel (ensure `workshop` `cullAreas` covers the tunnel depth).
7. **Build-A-Blaster Storefront, Heart Plaques & Back Hall (`workshopRoom.js:73-131, 174-181, 210-240`, `workshopDetails.js:64-98, 171-255, 317-352`):**
   - **Heart Wall Plaques:** Replace flat `♥` text glyphs with real 3D sculpted/beveled hearts inside glowing recessed display niches + brass nameplates.
   - **Stuffing Hoppers:** Replace rectangular funnels with tapered `CylinderGeometry` frustums and recess the sight-glass windows with visible colored fluff clusters behind translucent glass.
   - **Fire Extinguisher Cabinet (`workshopDetails.js:246-249`):** Hollow into a recessed steel cabinet housing a real red cylinder tank, black hose, and brass valve behind transparent glass.
   - **Family Portraits (`workshopDetails.js:231-240`):** Replace blank solid-color rectangles with miniature canvas portrait silhouettes or subtle 3D toy-blaster reliefs inside the frames.
   - **Storefront & Conveyor Polish:** Add perimeter window framing (jambs/head/sill), vertical roller-shutter side tracks, storefront baseboard/wainscoting, blister-window `display_kit` boxes with mini 3D parts, framed wall signs/safety board, open tubular legs/motor housing under the conveyor (keeping island collider unchanged), and a toe-kick + overhanging butcher-block lip on the order bench.

### Verification (Pass 3)
`npm test -- tests/departmentStore.test.js tests/workshop.test.js tests/mall.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Pass 4 — Food Court & Arcade

**Depends On:** Pass 1. (Independent of Passes 2, 3, 5, 6 — owns `foodStall` & `tableSet` in `props.js`.)
**Files Owned:**
- `src/maps/mall/props.js` (`foodStall` & `tableSet` sections ONLY)
- `src/maps/mall/foodCourtDetails.js`
- `src/maps/mall/stallThemes.js`
- `src/maps/mall/prizeCounter.js`
- `src/maps/mall/setPieces.js` (`arcade`, `tvWall`, `mannequins`, `pyramid`)
- `src/maps/mall/stores.js` (Byte Me west pod exterior wall dressing)

### Checklist
1. **Food Court Stalls (`src/maps/mall/props.js:607-673`):**
   - **Awnings:** Replace flat horizontal slabs with sloped striped awnings + scalloped/trimmed front valance + diagonal wall braces.
   - **Menu Boards (Fix Hood Occlusion):** Relocate menus out from behind the exhaust hood into angled backlit lightbox housings mounted cleanly above/along the fascia valance with slim frame mullions.
   - **Cooking Gear & Counter Food:** Build sloped stainless exhaust hoods with angled baffle slats; sculpt cylindrical/hemispherical woks with handles, wire fryer baskets, and 3D soda fountains (nozzles, levers, ice chute, stainless drip grate — matching `cinemaLobbyDetails.js`); replace counter food cubes with actual mini burgers, fry cartons, noodle bowls, and corn dogs.
2. **Stall Theme Props (`src/maps/mall/stallThemes.js:17-185`):**
   - **Burger Barn:** Recessed hay-loft door with a real diagonal white X-brace, 3D sculpted weathervane, cylindrical squeeze bottles with conical tips.
   - **Wok This Way:** Spherical/ribbed paper lanterns with bottom tassels, cylindrical stacked bamboo steamers with woven lid rim, cylindrical glass fortune-cookie jar with curved cookies inside.
   - **Corn Dog Corral:** Rounded tapered cylinder giant roof corn dog with wavy mustard bead on a wooden stick, triangular prism bunting flags, cylindrical clear lemonade dispenser with lemon-slice disc + curved tap, and cylindrical condiment pumps.
3. **Food Court Tables, Tray Returns & Pod Wall (`props.js:680-707`, `foodCourtDetails.js:104-131`, `stores.js:138-140`):**
   - Upgrade table/stool pedestals to chrome cylinders with flared bases & chrome T-molding edge; upgrade trash cans to hooded/domed bins with recessed dark trash slots.
   - Recess the tray-return trash chute pocket with side cheeks + angled stainless push-flap and put a printed `"THANK YOU · TRAYS HERE"` plaque in the currently blank sign frame above.
   - Dress `Byte Me Electronics`'s bare dark-blue west pod wall facing the seating area with a framed tech promo display / recessed CRT showcase + conduit trim.
4. **Prize Counter ("REDEMPTION") (`src/maps/mall/prizeCounter.js:97-192`):**
   - Replace all 5 paper-thin 2D `PlaneGeometry` prize cards with **real 3D miniature prize models** on angled acrylic risers (ammo crate, snail + mini-claw, wrapped gift box with ribbon bow, chunky gold token, 3D Sunny medallion) with small tilted price placards.
   - Replace the single 2D back-wall plush painting with **3 real `0.22 m`-deep horizontal 3D shelves** stocked with low-poly batched 3D plushies (ducks, bears, Sunny discs).
   - Add 3D side glass panels, upper/lower chrome glass channels, recessed decorative front paneling, and a framed header lightbox.
5. **Arcade Cabinets, TV Wall, Mannequins & Can Pyramid (`src/maps/mall/setPieces.js:99-294`):**
   - **Arcade Cabinets (`lines 99-157`):** Rebuild into classic stepped 1986 silhouettes (lower pedestal, protruding angled control deck with T-molding side cheeks, deeply recessed tilted CRT bezel `~0.18 m`, overhanging backlit marquee box); add pixel-art attract-mode canvas screens, cylindrical ball-top joysticks + round buttons, and recessed coin doors with glowing orange `25¢` reject buttons.
   - **TV Wall (`lines 160-214`):** Recess CRT screens inside beveled TV bezels with side speaker louvers, tuning knobs, and V-shaped rabbit-ear antennas on the top row.
   - **Promenade Mannequins (`lines 248-294`):** Upgrade from pure rectangular boxes to rounded heads (`IcosahedronGeometry`), shoes, and stepped circular plinths (matching `atriumStorefronts.js`).
   - **Pyramid of Savings (`lines 216-245`):** Add metallic top/bottom rims on cans and a 3D cardboard plinth base under the pyramid.

### Verification (Pass 4)
`npm test -- tests/mall.test.js tests/tickets.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Pass 5 — Grand Atrium & Sunset Cinema

**Depends On:** Pass 1. (Independent of Passes 2, 3, 4, 6 — note `cullAreas` if cutting past Atrium north wall.)
**Files Owned:**
- `src/maps/mall/atrium.js`, `atriumDetails.js`, `atriumMurals.js`, `atriumStorefronts.js`, `src/config/atrium.js`
- `src/maps/mall/cinema.js`, `cinemaArchitecture.js`, `cinemaAuditoriumDetails.js`, `cinemaDetails.js`, `cinemaLobbyDetails.js`, `cinemaPublicFinish.js`, `cinemaServiceDetails.js`, `cinemaServiceFinish.js`, `cinemaStairs.js`, `cinemaStoryDetails.js`

### Checklist
1. **Grand Atrium Upper Walls & Portal (`atrium.js:81-129, 228-230`, `config/atrium.js`):**
   - Break up the 24 m bare upper north wall with either 2–3 recessed upper-north display gallery alcoves / storefronts (matching `atriumStorefronts.js`) OR full-height fluted pilasters, recessed illuminated display niches, and cornice moulding.
   - Frame the upper-south Promenade shutter with a deeper architectural portal surround (fluted pilasters, soffit reveal, moulded header).
2. **Grand Atrium Skylight Coffer & Hollowed Fountain (`atrium.js:130-188`, `atriumDetails.js:102-131`):**
   - **Skylight:** Recess the glowing sky plane `0.6–0.9 m` upward into a stepped architectural coffer/lightwell with angled/stepped soffits, perimeter cornice, and a finer secondary grid of aluminum mullions & cross-bracing.
   - **Fountain:** Keep outer collider unchanged, but hollow the basin visually (4 perimeter walls + recessed tiled basin floor at `y = 0.60`, water surface at `y = 0.98`, submerged drain grate & underwater rim lights); replace flat `fountain_stone_panel` stickers with recessed coffers + pilasters + bullnose coping; give the central bowls hollow inner rims and layered/curved falling water curtains with foam rings at the splash base.
3. **Grand Atrium Kiosks, Banners, Mobile, Directory & Storefront Polish (`atrium.js:194-210`, `atriumDetails.js:58-100, 172-223`, `atriumMurals.js:90-120`, `atriumStorefronts.js:84-103, 212-258`):**
   - **Kiosks (`Cell Out` & `Shade Shack`):** Add recessed toe-kick, framed slatwall/vitrine base panels, corner moulding posts, coffered canopy fascia, and real `0.14 m` 3D lightbox headers (no 1 cm backing box).
   - **Hanging Banners & Sunset Mobile:** Give hanging banners solid core boards + top/bottom spreader dowels so edge-on views from Upper Ring show no 1.2 cm hollow gap; replace the zero-thickness `CircleGeometry` `mobile_sun` with a 3D brass-rimmed disc (`0.06 m` thick) with relief bands.
   - **Murals, Noticeboard & Directory:** Recess the ground-floor directory behind a glass pane + brass bezel + top light hood; recess the noticeboard with 3D pinned memos; add stepped moulding surrounds + brass picture-light sconces above the 3 south-wall murals.
   - **Atrium Storefront micro-polish:** Give speaker cones beveled rings + dust domes, TV dials protruding cylinders, luggage wrap-around 3D straps, and replace the vacant-shop 2D `ShapeGeometry` silhouette with a low-poly 3D figure.
4. **Sunset Cinema Lobby (`cinema.js:20-42`, `cinemaArchitecture.js:12-49`, `cinemaDetails.js:62-129`, `cinemaLobbyDetails.js:37-88`, `cinemaPublicFinish.js:33-100`):**
   - **Screen 2 / Screen 3 Doors:** Recess double theater doors `6–8 cm` inside the jambs with center astragal, porthole vision-lites (dark backing + brass bezel + glass), stainless push bars, kickplates, and backlit header lightboxes.
   - **Ticket Booth & Concessions:** Add brass corner mullions, transom rails, recessed stainless deal tray, and framed pass-through arch to the glass enclosures; mirror concessions' fluted paneling + brass toe-kick + counter overhang onto the untrimmed ticket booth base; recess `waste_slot` with a beveled push-flap.
   - **Posters, Menus, Showtime Board & Walls:** Deepen poster lightboxes to `16–18 cm` with recessed art + inner brass mat + translucent glass pane; house `menu_illustration` in backlit menu lightboxes and `showtime_print` in a 3D wood/brass glass frame with top hood light; add top/bottom brass dowels with finials to premiere banners; add matching pilasters/moulded panel frames + continuous baseboard on east/west/south lobby walls.
5. **Sunset Cinema Auditorium & Service Stairs (`cinemaAuditoriumDetails.js:29-83`, `cinemaDetails.js:47-56, 148-161`, `cinemaServiceDetails.js`, `cinemaServiceFinish.js`, `cinemaStairs.js:56-88`):**
   - **Auditorium:** Recess the projection hatch behind its gold frame with dark interior depth, dual cylindrical projector port rings, and glass; sculpt the ceiling projector (cylindrical lens barrel + hood, ceiling flange, cooling louvers, twin reel housings); give wall sconces Art Deco brass top/bottom caps + ribbed diffusers; add a low carpeted stage apron under the screen and angled curtain folds; mount row letters on small angled stanchion plaques.
   - **Service Stairs & Passage:** Add 5–6 wall-mount bracket arms + wall flanges + wall return ends along every floating stair handrail (`cinemaStairs.js:56-61`); wrap bare stairwell/return light bars in bulkhead/batten housings with wire cages; deepen `projector_control_case`, `film_delivery_hatch`, and `access_door` with recessed reveals, louvers, hinges, and lever handles; mount wall forms (`print_log`, `delivery_docket`, `cleaning_checklist`) onto 3D clipboards.

### Verification (Pass 5)
`npm test -- tests/atrium.test.js tests/atriumStorefronts.test.js tests/cinema.test.js tests/cinemaStairs.test.js tests/mall.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Pass 6 — Customer Parking, Mall Exterior, Mega Mart & Service Corridor

**Depends On:** Pass 1 (and after Pass 2 if touching `mall.js` in parallel).
**Files Owned:**
- `src/maps/mall/parkingLot.js`, `parkingDetails.js`, `parkingStreetDetails.js`, `parkingSurroundings.js`
- `src/maps/mall/mallExterior.js`
- `src/maps/mall/megaMartDetails.js`
- `src/maps/mall/serviceDetails.js`
- `src/maps/mall/mall.js` (Mega Mart aisle signs/endcaps & Service Corridor crates only)

### Checklist
1. **Customer Parking Vehicles (`parkingLot.js:79-106`, `parkingDetails.js:94-110, 220-260`, `parkingStreetDetails.js:59-68`, `parkingSurroundings.js:93-97`):**
   - Replace **all square-box tyres and hubcaps** across parked vans/RVs, the box truck, the stopped car, and distant cars with rotated `CylinderGeometry` wheels (outer tyre + recessed rim + hubcap + wheel-arch flares).
   - Upgrade parked vans/RVs with a stepped front hood, slightly raked/recessed windshield frame, front/rear bumpers, grille recess, and framed windows.
   - Upgrade the box truck with cab doors, side windows, grille slats, headlights, bumpers, side mirrors, and rear roll-up door ribbing.
2. **Mall Exterior Shell (`src/maps/mall/mallExterior.js:1-39`):**
   - Add deeper stepped pilasters (`0.25–0.35 m`) and recessed tilt-up concrete bay panels across all visible faces (`atrium_east`, `atrium_north`, `atrium_south_return`, `atrium_west`).
   - Add a raised roof parapet with coping cap, a visible raised atrium skylight monitor ridge, and rooftop HVAC clusters with louver screens on `atrium_roof`.
   - Replace the floating zero-thickness `SUNSET GALLERIA` `PlaneGeometry` with a 3D backlit marquee/channel sign cabinet.
3. **Parking Facade, Strip Mall, Bus Shelter & Street Props (`parkingLot.js:30-37, 123-131`, `parkingDetails.js:54-80, 147-218, 353-396`, `parkingStreetDetails.js:10-29, 70-83`, `parkingSurroundings.js:60-130`):**
   - Break up the 30 m Mega Mart east facade with vertical concrete pilasters every 5–6 m, recessed service-door alcove, cantilevered entrance canopy, and 3D backlit `MEGA MART` sign cabinet.
   - Add bottom kickplates, horizontal crash bars, and vertical mullions to the Entrance Vestibule and Bus Shelter glazing; frame the bus shelter ad in a 3D backlit ad-box.
   - Add `0.15–0.20 m`-deep window frames, sloped ribbed awnings with brackets, and recessed doorway alcoves to the roadside strip-mall shops; add parapets & rooftop HVAC boxes to distant buildings.
   - Replace the square `PlaneGeometry` `stop_sign` (`parkingSurroundings.js:129`) with an **octagonal 3D sign** (`CylinderGeometry(..., 8)` + backing + collar); add metal backing plates to pole/street signs and bottom tension arms to pole banners; add octagonal/cylindrical concrete bumper bases (`~0.5 m` tall) to parking lamp posts.
   - Lower floating `asphalt_wear` and puddle planes from `y = 0.036..0.044+` down to `y = 0.004..0.008` using `polygonOffset` so they sit flush on the asphalt.
4. **Mega Mart (`mall.js:727-767`, `megaMartDetails.js:50-147, 247-249`, `zoneLooks.js:129-147`):**
   - Suspend the floating mid-air aisle signs (`mall.js:740-747`) from ceiling drop rods with a `0.04 m` solid sign housing between back-to-back faces.
   - Add narrow endcap display shelves/wire dump-bins beneath the bare gondola `SALE!` signs and thin shelf-edge price-rail strips.
   - Give the Foam Dart wall-buy toy packages blister-pack depth (peg hooks + backing card + 3D dart pack); mount large department headers (`mart_price_promise`, `mart_savings_header`, `PARKING >`) on 3D framed fascia boards; add packing-tape strips to overstock cartons.
5. **Service Corridor (`src/maps/mall/serviceDetails.js:44-97`, `mall.js:642-643`):**
   - **Fix the `0.04 m` floating wall gap:** Flush-mount `B()` fixtures at `d0 = 0.01` over `paintPanel` instead of `0.04` so nothing floats 4 cm off the east wall.
   - Rebuild the fire extinguisher cabinet as a real recessed red frame + transparent glass pane + cylindrical red extinguisher with brass valve & hose *inside* (instead of a red brick poking out of a white square).
   - Frame the corkboard with 4 separate wood moulding strips around a recessed cork backing; give the time clock a circular framed dial; use cylinders/cones for the broom handle & flared bristles; add lid seam/latches to the first-aid box; add tape/labels to the 2 dead-end crates.

### Verification (Pass 6)
`npm test -- tests/parkingLot.test.js tests/mall.test.js tests/drawBudget.test.js`
Plus `npm run build`.

---

## Final Integration & Full Verification (After All Passes Complete)

1. Run `npm test -- tests/docs.test.js tests/typefaces.test.js tests/drawBudget.test.js`
2. Run the full test suite **once**: `npm test`
3. Run production builds: `npm run build` and `npm run build:single`
4. Visually playtest all wings in the browser (check for Z-fighting, floating props, unintended collider snags, and `Shift+B` benchmark draw calls).
