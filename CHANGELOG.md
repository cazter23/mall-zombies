# Changelog

Standardized release notes for **Sunset Galleria**. Each `## vX.Y.Z` section is used by `.github/workflows/release.yml` (via `tools/releaseNotes.mjs`) to generate the matching GitHub Release titled `vX.Y.Z` with the shared **How to Play**, **Full Changelog**, and licence footer appended automatically.

<!--
Release entry template:

## vX.Y.Z

> One-line summary of the release.

### Highlights
- **Feature name** — short player-facing takeaway (omit on pure bugfix patches).

### Changes

#### Gameplay & Bosses
- ...

#### Weapons & Combat
- ...

#### Maps, Arenas & Hazards
- ...

#### Audio
- ...

#### UI, HUD & Menus
- ...

#### Lifecycle, Save & Quit & FX
- ...

#### Desktop Launcher
- ...

#### Polish & Under the Hood
- ...
-->

## v1.2.1

> A bug-fix and polish update covering audio, UI/HUD, weapons, maps/hazards, Save & Quit lifecycle, and the desktop launcher, along with a new animated opening splash and updated blood effects.

### Changes

#### Desktop Launcher
- **Persistent saves across launches:** The launcher now defaults to port `19890` (falling back to any free port only if busy), so `localStorage` saves, settings, stats, and skins carry over between sessions.
- **Better `--browser` handling:** Non-Chromium browsers (Firefox, Safari, LibreWolf, Zen, and unknown custom browsers) no longer receive unsupported `--app` flags, and Windows path separators are handled properly on Linux/macOS.

#### Audio
- Fixed a race condition when switching score tracks while a previous load is still in flight—the newest track always wins.
- Stopping a score now only plays the chime when radio music actually resumes, not over silence or after a music reset.
- Swallowed rejected `suspend()`/`resume()` promises on audio sleep/wake transitions.
- Removed a retired fitting-rooms PA audio clip (`pa_68ee70c3.mp3`).

#### Weapons & Combat
- Fixed empty BOGO clicks firing `dryFire` sound and viewmodel kick 6 times instead of once.
- Kept the viewmodel hand light in a visible hierarchy while meleeing with BOGO.
- Fixed cancelling a BOGO reload snapping at `0.5`—guns and magazines now ease smoothly back to rest.
- Fixed the wristband attachment to follow `stargazerBoltArm` during reload.
- `viewmodel.reset()` now clears `wasGrounded` and `fallSpeed` so new runs don't start with a landing dip.
- Locker previews and the Build-A-Blaster conveyor display now properly dispose per-instance geometries, materials, and shimmer textures without touching shared assets.
- `playerGun.restore()` now clones saved mods so mid-round changes can't mutate saved snapshots.
- Aligned Glitter confusion sparkles with `workshopStuffings.glitter.confuse.sparkleSeconds`.

#### Lifecycle, Save & Quit & FX
- Fixed arena selection on mouse so map changes and save discards wait until pointer lock is granted.
- Opening an in-game menu while aiming down sights now eases ADS back down even if aim stays held.
- All world FX views now hide active meshes immediately on `clear()`.
- Transient surface slows no longer leak across Save & Quit / Continue.
- Kills with a Build-A-Blaster gun after Continue no longer mutate the round-start snapshot on immediate Save & Quit.
- Save & Quit → Continue now restores Build-A-Blaster spectacle in both running and ready phases.
- Test-range `benchForm` now closes cleanly on run reset.
- Fixed straggler rim pulse to breathe across `[pulseMin, 1]` using cumulative time.

#### Maps, Arenas & Hazards
- Return to Sender ammo redirects to the Returns Desk in whole-mall mode, and is now buyable at RESTOCK-O-MATIC in sealed arenas.
- Removed the cut `SHARPENING` window and melee position from the Last Showing Box Office.
- Wired `pickupHeight` as the floor tolerance for bag drops.
- Verified hazard sound mappings, elevated silhouette pitch direction, and room/batching metadata.

#### UI, HUD & Menus
- Round banner now ignores `::after` pseudo-element `animationend` events.
- Closing Time checklist stays hidden until active and clears cleanly on `null`.
- Fixed layer stacking order for `scopeView` beneath the crosshair, hit marker, and overlays.
- Butter splat clears on animation end, death, and run reset; run reset clears armour cleanly without pop bursts.
- Secondary weapon chip clears `.switched` on animation end so swaps replay the glow every time.
- Fixed `modal` compatibility with `HTMLCollection`-like `document.body.children`, and cleared stale `.focused` highlights when switching screens or collapsing Loadout.
- Minimap now tracks live GRAB-A-GUN relocations, omits the Escape Van in the sealed parking lot arena, and uses `minimap.colors.stragglerRing`.
- Updated Twisty's Survival Guide notes for salt slow and sprint drain.

#### Polish & Under the Hood
- Reworked the boot splash into an animated flipping "Closed / Open" mall sign with Sunny.
- Refined red splatter mode with velocity-aligned faceted blood drops and smoother fading pools.
- Refreshed `README.md` with new screenshots across the mall.

## v1.2.0

> A major update introducing studio audio, a voiced PA announcer, a redesigned HUD and mall visuals, the Projector Overdrive hazard, a balance pass, a one-click desktop launcher, and a hosted web version.

### Highlights
- **Desktop launcher & web version** — Native offline launcher builds for Windows, Linux, and macOS (x64 and arm64) alongside instant browser play on GitHub Pages.
- **Audio overhaul** — Studio-recorded music, a new title theme, a fully voiced PA announcer, spatial audio, and capped decoded-audio memory.
- **Projector Overdrive** — A new cinema trap hazard.
- **Visual & HUD redesign** — Rebuilt lighting, sky, storefronts, arcade cabinets, HUD, and compact receipt death screen.

### Changes

#### Audio
- Studio-recorded music, including a new title theme.
- A fully voiced PA announcer.
- New spatial audio and mall atmosphere.
- Decoded audio is now capped in memory, so long sessions use much less RAM.

#### Maps, Arenas & Hazards
- Added a new cinema trap: **Projector Overdrive**.

#### Weapons & Combat
- Muzzle flash and smoke have been rebuilt.
- Aiming down sights no longer blocks your view on the Heavy Coil Nailer, Leaf Blower, Return to Sender, and Tennis Ball Launcher.
- First-person animations have been reworked.
- Fixed the tennis launcher's reload animation.
- Gameplay feel and combat fixes, plus fixes for differences between arenas.

#### Gameplay & Balance
- New pacing for Round 11 and beyond.
- Reworked Build-A-Blaster and restock economy.
- Weapon, perk, and boss balance changes; boss health is up across the board.
- Cut bloat: ticket, prize counter, and box cutter tiers, plus the fitting rooms.
- Kevin's kiosk now has its full stock.
- Flash sales are rarer.

#### UI, HUD & Menus
- Redesigned HUD: a bolder round counter, a new store credit and ammo block, and a new round announcement banner.
- Death screen redesign: a compact receipt, and Play Again is now a normal button.
- Streamlined menus.
- The FPS counter shows its unit.

#### Polish & Under the Hood
- Redesigned lighting, sky, and atmosphere, plus a depth overhaul across the mall.
- New food court details, printed banners, lit storefronts, tenant signs, window prints, and thresholds.
- Each arcade machine now has its own design, and kiosk shutters are fixed.
- Character animation pass; perks and apparel (fanny pack, cardigan, sandwich board, and others) now sit on the player properly.
- Fast esbuild-based dev server (`npm run dev` is usable again).
- Audit fixes for stale tests and doc drift (about 2,000 tests).

## v1.1.0

<!-- how-to-play: single-file -->

> A bug-fix update addressing hazard boss-damage clamping, ammo/attachment exploits, GRAB-A-GUN Save & Quit refunds, slide recovery, audio cleanup, and resume state.

### Changes

#### Maps, Arenas & Hazards
- **Environmental hazards vs. bosses and Mascots:** Fixed a clamp bug where hazard pulses forced damage up to `maxHealthCap` instead of capping `baseDamage`, preventing Fire Sprinklers, Electrified Fountain, and Fryer Blast from melting bosses in a single activation.

#### Weapons & Combat
- **Magazine attachment swapping:** Fixed an infinite-ammo exploit from toggling owned Speed Loader and Jumbo Pack at zero reserve or after firing, and persisted magazine unload/peak state across Save & Quit.
- **Return to Sender & Build-A-Blaster:** Customer Service no longer reissues a free duplicate Return to Sender while your original is away on the Build-A-Blaster conveyor.
- **Landing chain-slides:** Pressing crouch while stationary with no directional input after a sprint-jump now falls back to crouching instead of locking the player in a zero-velocity slide.
- **Zombie burn cleanup:** Removed a stray merge artifact from `Zombie.updateBurn`.

#### Lifecycle, Save & Quit & FX
- **GRAB-A-GUN Save & Quit:** Saving mid-grab now refunds consumed **Free Grab** and **Slow Claw** Prize Counter tokens along with spent points.
- **Continue pause card:** Resuming a saved run when pointer lock is delayed now shows your restored shift's arena, Closing Time checklist, and stats instead of a blank fresh-shift card.

#### Audio
- **Barcode Scanner audio:** Stopping a run, restarting, or dying mid-charge now immediately stops the scanner charge whine.

## v1.0.0

<!-- how-to-play: single-file -->

> Initial release of **Sunset Galleria** — a campy wave-survival zombie shooter set in a dying 1986 shopping mall. Solo, one life, stylized low-poly, cartoon splatter.

### Highlights
- A two-storey mall with nine areas to buy into, from the Food Court to HOFFMAN'S department store, the Sunset Cinema, and the parking lot.
- Wall guns, the GRAB-A-GUN claw machine and its wonder weapons, warranty tiers, attachments, and Build-A-Blaster builds.
- Shoppers, Shoplifters, Cart Pushers, Mannequins, Mascots in five costumes, four bosses, and the Last Customer.
- Kiosk Kevin, Flash Sales, hazards, the Wardrobe, weapon skins and challenges, and Galleria FM.
- Closing Time, the run's ending, plus Extra Modes: arena survival in the Start Room, the Cinema, or the parking lot.
- Full controller support, Save & Quit, and graphics presets down to "Potato".

### Controls
- **Keyboard & mouse:** WASD and mouse (`F` to buy, `R` to reload, `V` to melee, `Tab` for the map).
- **Controller:** Full gamepad support; everything can be rebound in **Controls**.
