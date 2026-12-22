# Sunset Galleria — Zero-Visual-Loss Performance Overhaul Spec

**Goal:** Eliminate the measured GPU, CPU draw-call, simulation frame-pacing, DOM reflow, VRAM, and startup bottlenecks identified in the December 2026 read-only performance audit **without degrading visual fidelity** (Category 1: 100% pixel-identical; Category 2: practically invisible nuance).

**Measured Baseline (21 Dec 2026 — RTX 3060, Chromium ANGLE D3D11 WebGL2, production build):**
- **GPU (`High`, Hallway, locked pose, `EXT_disjoint_timer_query_webgl2`):**
  - `High (1.0× = 800×654)`: **17.29 ms** GPU (`p95 18.93 ms`) — already over 16.67 ms.
  - `High (2.0× = 1600×1308)`: **39.54–40.72 ms** GPU (`p95 44.09 ms`) → **19.6 FPS avg / 15.0 FPS 1% low** in round-26 combat.
  - `High (2.0×)` with `MSAA = 0` only (full Bloom + Lens + Grade + 32 lights): **5.68–7.25 ms** GPU (**6–7× faster**).
- **CPU render submission (Hallway):** `7.3–11.0 ms` median (`p95 18.5–23.6 ms`) across Potato–High; `updateMatrixWorld` + `multiplyMatrices` = ~16.5% of active browser CPU; `1,780 frozen` vs `1,751 live` objects; `478` static batches; `211–260` `dynamic` draw calls in worst views.
- **Headless draw calls (`tests/drawBudget.test.js`):** Food Court `844` (budget `900`), Level 2 `748`, Hallway `713`, Potato worst `514` (budget `540`).
- **Simulation tick (`npm run perf -- --profile`, round 28):** `1.05–1.64 ms` avg, `p99 3.89–6.27 ms`, worst `104.3 ms` (lazy `impactMarks` cache), periodic 4 Hz `navigation.computeField` spikes (`7–11.6 ms`), ~30 MB/s combat allocation rate (`6 MinorGC` in 4 s).
- **DOM/HUD in 4 s combat trace:** `UpdateLayoutTree` 231× (`128.8 ms`), `Layout` 103× (`17.2 ms`), `Paint` 544× (`32.3 ms`).
- **VRAM & Programs:** `866` textures ≈ **529.5 MB** uncompressed VRAM; `renderer.info.programs` grows `86 → 146 → 221 → 286` across preset switches.
- **Cold startup:** `7.82 s` to title 3D gate, `16.28 s` to warmup done, `7.55 s` main-thread long-task blocking (worst single freeze `5.42 s` + `1.32 s` title frame freeze).

---

## Global Guardrails (Read Before Starting Any Pass)

1. **Speed-ups must preserve gameplay and visual behavior:**
   - Nothing here changes gameplay balance, physics outcomes, zombie routing decisions, or art direction.
   - Verify with `npm run build` after every pass, targeted tests while iterating, and the full `npm test` suite once when all passes (or a wave) finish.
2. **Test & Memory Discipline (16 GB PC):**
   - Run targeted tests via `npm test -- tests/a.test.js tests/b.test.js` (never bare `node --test`).
   - One browser preview server at a time; stop it when done.
   - Windows PowerShell 5.1: avoid `&&` / `||` chaining; use `;` and check `$LASTEXITCODE`.
3. **Project Rules (`CLAUDE.md`):**
   - Every tunable number lives in `src/config/` (especially `src/config/performance.js` or `src/config/environment.js`), never hardcoded in logic.
   - Any new file under `src/` must be documented in `docs/folder-structure.md` (`tests/docs.test.js`).
   - Any new test file under `tests/` must be described in `docs/tests.md`.
   - Never seed `Math.random` before building the map in tests.
   - Every static map object that moves/hides at runtime must stay under a parent flagged `userData.dynamic` (`__mall.movedWhileFrozen()` must return `[]`).
   - Never break `tests/coplanar.test.js`, `tests/staticBatch.test.js`, `tests/drawBudget.test.js`, `tests/colliderGrid.test.js`, `tests/navigationField.test.js`, or `tests/typefaces.test.js`.
4. **Before/After Verification:**
   - Capture before/after measurements on the exact same machine using `npm run perf`, `tests/drawBudget.test.js`, and a visible foreground browser preview (`?debug`) using `window.__mall.benchmark()` + WebGL2 timer queries (`EXT_disjoint_timer_query_webgl2`) + live round-26 combat sampling.

---

## Pass Map & Difficulty Summary

| Pass | Scope | Category | Visual Impact | Difficulty | Recommended Model Tier |
|---|---|---|---|---|---|
| **Pass 1** | GPU Post-Processing: Single-Resolve MSAA + Fused Final Pass | Cat 1 | **Zero** | **Medium–High** | Strong reasoning/coding model |
| **Pass 2** | HUD Reflow Removal & Compositor-Only Crosshair | Cat 1 | **Zero** | **Easy** | Fast / standard coding model |
| **Pass 3** | Simulation Tick, Spatial Raycasts, Ambience & Nav Pacing | Cat 1 | **Zero** | **Medium–High** | Strong reasoning/coding model |
| **Pass 4** | Dynamic Subtree Reduction, `staticBatch.js` & Frozen Matrix Skip | Cat 1 + 2 | **Zero** (or negligible if roughness quantized) | **High** | Top-tier coding/architecture model |
| **Pass 5** | VRAM Sharing, Sign/Poster Atlasing & Zombie Geometry Pooling | Cat 1 + 2 | **Zero / Negligible** | **Medium–High** *(Part B SkinnedMesh: **High**)* | Strong / top-tier model |
| **Pass 6** | Non-Blocking Startup, Gun Pre-Warmup & Shader Program Cleanup | Cat 1 | **Zero** | **Medium** | Standard–strong coding model |

**Recommended Execution Order:**
1. **Pass 1 first** (biggest single FPS jump: fixes `High` from ~20 FPS → 60+ FPS at 1080p/HiDPI).
2. **Pass 2 + Pass 3** next (eliminates DOM reflows, 4 Hz nav hitches, first-shot 104 ms spike, and ~20–30% simulation CPU). Can be run in parallel (disjoint files).
3. **Pass 4** next (cuts 200–300 CPU draw calls and `updateMatrixWorld` overhead).
4. **Pass 5 + Pass 6** last (cuts ~150+ remaining sign draw calls, trims VRAM & GC churn, and eliminates 5.4 s cold startup freeze).

---

## Pass 1 — GPU Post-Processing: Single-Resolve MSAA & Fused Final Pass

**Difficulty:** Medium–High · **Category:** 1 (Zero visual loss)  
**Target files:** `src/fx/postProcessing.js`, `src/config/environment.js` (optional flag if needed)

### Problem
In `src/fx/postProcessing.js:190-262`:
1. `EffectComposer` clones `renderTarget` (`HalfFloatType`, `samples: 2`, `stencilBuffer: true`) for both `renderTarget1` and `renderTarget2`.
2. Every post-processing `ShaderPass` (`bloomPass`, `gradePass`, `vhsPass`, `lensPass`, `outputPass`) resolves a multisampled RGBA16F framebuffer (`glBlitFramebuffer`) and writes full-screen quads into a 2× MSAA HalfFloat + stencil buffer. That alone consumes **~33 ms of GPU time at 1600×1308** on an RTX 3060 (~82% of total GPU time).
3. `GradeShader`, `VhsShader`, `CinemaLensShader`, and `OutputPass` execute as **3–4 separate full-screen HalfFloat read/write passes** per frame.

### Required Changes
1. **Decouple scene MSAA from post-processing ping-pong targets (Single-Resolve MSAA):**
   - Drop `stencilBuffer: true` (verify nothing in the codebase uses stencil testing; `depthBuffer: true` is sufficient).
   - Keep `composer.renderTarget1` and `composer.renderTarget2` at **`samples: 0`** (`HalfFloatType`, no MSAA on post-processing ping-pong buffers).
   - On `quality === 'high'`, render `worldPass` into a dedicated multisampled `sceneTarget` (`HalfFloatType`, `samples: cfg.msaaSamples`, `depthBuffer: true`, `stencilBuffer: false`), then **resolve once** (via a blit/copy or single resolve pass) into `composer.readBuffer` (`samples: 0`).
   - **Important ordering constraint:** `viewmodelPass` currently runs *after* `bloomPass` so the close-up muzzle flash doesn't trigger full-screen bloom (`postProcessing.js:211-223`). Preserve that exact visual rule:
     - Option A (cleanest, 0 extra MSAA resolves): Render `worldPass` into MSAA `sceneTarget` → resolve once to `samples: 0` `composer.readBuffer` → run `bloomPass` on `samples: 0` → render `viewmodelPass` into a `samples: 0` buffer (or MSAA if desired, though a subtle FXAA/single-sample viewmodel edge is tiny — verify visually, or clear depth on a second small MSAA resolve only if viewmodel edges look aliased; even simpler: render world into MSAA `sceneTarget`, resolve to `rt1`, run `bloomPass` additively into `rt1`, then render `viewmodelPass` into `rt1` with depth cleared — verify viewmodel edge smoothness at 1× and 2×).
     - Note: if `viewmodelPass` needs MSAA too, benchmark whether rendering viewmodel onto MSAA `sceneTarget` *with bloom excluded via threshold/layer* vs drawing viewmodel on `rt1` (`samples: 0`) looks better; do **not** put `samples > 0` back on `composer.renderTarget1` / `renderTarget2`.
2. **Fuse final full-screen post-processing passes into one Uber Final Pass:**
   - Combine **`GradeShader` + `VhsShader` + `CinemaLensShader` + ACES Filmic Tone Mapping + Linear-to-sRGB conversion** into **one** `ShaderPass` (replacing `gradePass` + `vhsPass` + `lensPass` + `outputPass` in the chain).
   - Uniform flags / branches (`uGradeEnabled`, `uVhsStrength`, `uLensEnabled`) skip inactive work cheaply without recompiling shaders on zone changes or sprint start/stop.
   - Keep the exact math and constants from the existing shaders (`GradeShader`, `VhsShader`, `CinemaLensShader`, `THREE.ACESFilmicToneMapping` + `sRGBTransferOETF`) and preserve exported properties (`gradePass`, `vhsPass`, `lensPass`, `bloomPass`, `usesComposer`, `setQuality`, `quality`) or thin compatibility shims so existing callers and tests keep working seamlessly.
   - On `quality === 'low'` (Medium preset), ensure `FXAAShader` runs cleanly in sRGB space after the fused final pass (only 2 passes total instead of 5).
3. **Sync resizing cleanly:** Ensure `sceneTarget` resizes whenever `width`, `height`, or `pixelRatio` changes, and disposes cleanly in `dispose()`.

### Acceptance Criteria & Verification
- `npm test -- tests/visualEffects.test.js tests/vhsFilter.test.js tests/zoneGrading.test.js tests/settingsPresets.test.js`
- `npm run build`
- **Browser check (`?debug`, RTX 3060, Hallway locked pose, `1600×1308` = `2.0×`):**
  - `High (2.0×)` GPU time drops from **~40 ms** to **< 10 ms** (target: `6–9 ms`).
  - `High (1.0×)` GPU time drops from **17.3 ms** to **< 6 ms**.
  - Live round-26 combat on `High (2.0×)` holds **~60 FPS** (up from 19.6 FPS).
  - Visual screenshot comparison (before vs after on Hallway, Atrium, Food Court, VHS on/off, sprint lens boost, firing muzzle flash) confirms bloom, zone tint, lens vignette/aberration, VHS tracking, and anti-aliasing match the original.

---

## Pass 2 — HUD Reflow Removal & Compositor-Only Crosshair

**Difficulty:** Easy · **Category:** 1 (Zero visual loss)  
**Target files:** `src/ui/hud.js`, `src/style.css`, `src/ui/retail.css`

### Problem
In a 4-second live combat trace, the HUD triggered `UpdateLayoutTree` 231× (`128.8 ms`), `Layout` 103× (`17.2 ms`), `Paint` 544× (`32.3 ms`), and `PrePaint` 220× (`26.1 ms`) — roughly **1 ms every frame**.
- `hud.showHitMarker` (`src/ui/hud.js:808`) calls `void hitMarker.offsetWidth`, forcing a **synchronous full-page layout reflow on every single bullet hit** mid-frame.
- Same forced-reflow pattern exists on `purchaseStamp` (`hud.js:489`), `roundBanner` (`hud.js:660`), `ammoSecondary` (`hud.js:949`), `announceBanner` (`hud.js:293`), and `butter` (`hud.js:73`).
- `setCrosshair` updates `--gap` every recoil tick, causing style recalc & layout on the 4 crosshair lines if positioned via `top`/`left`/`margin`.
- `setBoss` (`hud.js:459-463`) writes `bossHealth.value` and `bossNotice.textContent` every frame without change-guarding.
- `pointsPopup` (`hud.js:629-638`) creates and removes DOM nodes on every hit/kill.

### Required Changes
1. **Eliminate all `void el.offsetWidth` forced reflows:**
   - Replace `classList.remove('show'); void el.offsetWidth; classList.add('show');` with a tiny helper using either:
     - Web Animations API (`el.getAnimations().forEach(a => a.cancel())` / `el.animate(...)`) where supported, OR
     - Toggling between two identical keyframe classes (`show-a` / `show-b`) so CSS restarts the animation with **zero synchronous layout read**.
   - Guard carefully for headless/jsdom tests where `getAnimations` may not exist (class-swap works identically in both browser and headless tests!).
2. **Make crosshair spread compositor-only:**
   - Move `.ch-top / .ch-bottom / .ch-left / .ch-right` positioning from layout offsets (`top`/`bottom`/`left`/`right` or `margin`) to `transform: translate3d(...)` driven by `--gap`, with `will-change: transform` on `.ch-lines` / `.ch-line` so recoil spread changes skip `Layout` and `Paint`.
3. **Change-guard remaining per-frame HUD setters:**
   - In `setBoss`: track `lastBossHp` and `lastBossNotice`; only touch `bossHealth.value` and `bossNotice.textContent` when they actually change.
   - In `setOrderForm`, `setFittingRoom`, `setRoundFlashing`, `setSecondChance`, `setClosing`: avoid redundant DOM attribute/class writes when unchanged.
   - In `src/main.js:770-784`: avoid allocating fresh `{ ...prompt }`, `Object.entries(upgrades.attachmentSlots).map(...)`, and `menuLabels` objects every single frame (reuse scratch objects or check dirty references).
4. **Optional pooled `pointsPopup` nodes:**
   - Pool a small ring buffer (e.g., 12 reusable `.points-pop` elements) instead of `createElement` + `remove()` on every hit during automatic gunfire.

### Acceptance Criteria & Verification
- `npm test -- tests/damageDirection.test.js tests/retailUi.test.js tests/uiReadability.test.js tests/uiInformationPriority.test.js tests/bossPolish.test.js tests/bugHunt.test.js`
- `npm run build`
- **Browser combat trace (4 s firing nailGun into horde):** `Layout` count drops from `103` to near `0`, and `UpdateLayoutTree` total time drops sharply. Hit markers, crosshair spread, boss bar, and floating point popups look and animate identically.

---

## Pass 3 — Simulation Tick, Spatial Raycasts, Ambience & Navigation Pacing

**Difficulty:** Medium–High · **Category:** 1 (Zero visual loss, zero gameplay change)  
**Target files:** `src/game/ambience.js`, `src/game/soundStage.js`, `src/world/colliderGrid.js`, `src/weapons/hitscan.js`, `src/fx/effects.js`, `src/fx/contactShadows.js`, `src/fx/impactMarks.js`, `src/zombies/zombieManager.js`, `src/zombies/zombie.js`, `src/zombies/navigation.js`, `src/config/performance.js`

### Problem
`npm run perf -- --profile` (round 28) revealed:
- **Periodic 4 Hz (`7–11.6 ms`) spikes** from `navigation.js:computeField` (8.1% of tick CPU).
- **104–138 ms first-shot spike** + **~9.7% tick CPU** from `fx/impactMarks.js:gather` scanning all ~2,200 still meshes and calling `root.updateWorldMatrix(true, true)` on every dynamic root on every wall hit.
- **`game/ambience.js` = 7.3% of tick CPU** running at 60 Hz and raycasting occlusion on every ambient event every tick even when its timer isn't due.
- **Unindexed 705-collider linear loops** in `hitscan.castShot`, `effects.floorAt` (per particle spawned!), and `contactShadows.boxesNear`.
- **`zombieManager.js`** runs `z.updateHitboxes()` twice per tick per zombie and allocates `new Map`, `new Set`, closures, and slot objects in `assignSurroundSlots` at 60 Hz.
- **`soundStage.walkGraph()`** re-runs full portal BFS with fresh arrays at 60 Hz even when the player hasn't changed rooms or opened a door.
- **`hitscan.boxNormalAt`** allocates 7 temporary arrays per closer wall hit.

### Required Changes
1. **Spatial raycast & point-column lookup on `world/colliderGrid.js`:**
   - Add two grid helpers that return the **exact same result** as scanning `colliders` (and add parity tests in `tests/colliderGrid.test.js`):
     - `boxesAtXZ(colliders, x, z)` — returns the cell's deduplicated boxes covering `(x, z)` for `effects.floorAt` and `contactShadows.boxesNear`.
     - `raycastColliders(colliders, ray, maxDist, opts)` — 2D Amanatides–Woo grid traversal (DDA) over the 2 m collider grid cells along `(origin.xz, dir.xz)` up to `maxDist`, using a stamp counter to test each box at most once, stopping early once the cell's entry `t > bestDist`.
   - Wire `hitscan.castShot` (and replace `boxNormalAt`'s 7-array allocation with 6 plain scalar comparisons), `effects.floorAt`, and `contactShadows.boxesNear` to use these helpers.
2. **Throttle `game/ambience.js` & fix ambient-event occlusion ordering:**
   - Run the emitter spatial mix at **10 Hz** (every 6 ticks, configurable in `config/performance.js`) instead of 60 Hz; preserve exact behavior on `reset()` and `silence()`.
   - For `ambientEvents`: decrement `state.remaining -= dt` only when in an open zone (or check distance² first), and run `spatialMix()` occlusion raycast only when `state.remaining <= 0` (or keep exact gating with distance check before raycast — verify `tests/ambience.test.js` / any ambient tests still pass).
3. **Dirty-check `game/soundStage.js:walkGraph()`:**
   - Cache the previous `here` room IDs and an open-door bitmask/count; skip the BFS completely when neither the listener's room set nor the open-door state changed. Reuse scratch arrays in `areasNear` and `walkGraph`.
4. **Optimize `fx/impactMarks.js:gather()`:**
   - Index `cache.still` entries into a 2D spatial grid (e.g., 4 m cells, rebuilt on `buildCache()`). Traverse cells along the bullet ray instead of looping over all ~2,200 still boxes.
   - For `cache.roots` / `cache.moving`: skip hidden roots (`!root.visible`, e.g., `arenas` during a normal mall run!) before calling `updateWorldMatrix(true, true)`. Better yet, compute each visible dynamic root's coarse world bounding sphere/box once per tick (or per shot only if the root is visible and in a visible/nearby region).
5. **Clean up `zombieManager.js` double hitboxes & `assignSurroundSlots` allocations:**
   - Remove redundant `updateHitboxes()` calls inside `zombie.js:update()` when `zombieManager.js:575` already calls `updateHitboxes()` for every alive zombie immediately after overlap resolution (keep `updateHitboxes()` on initial spawn / direct unit-test calls to `zombie.update()` if tests call `z.update()` standalone — check `tests/zombies.test.js` first!).
   - In `assignSurroundSlots`: preallocate and reuse `slots` Map, `taken` Set, `candidates` array, and pooled slot objects instead of allocating ~40–60 objects every tick.
6. **Eliminate 4 Hz `navigation.computeField()` spikes (`src/zombies/navigation.js`):**
   - **Step A (Dirty check):** Track the player's last seeded cell `(layer, col, row)` and collider/door signature. If the player is still in the same cell and no door opened/closed, skip recomputing the field completely (0 ms instead of 7–11 ms!).
   - **Step B (Time-slicing when moving):** Double-buffer `dist` (`activeDist` read by zombies, `workDist` being flooded). Spread a full flood across **3–4 ticks** (processing a fixed cell budget per tick, e.g., ~2,500–3,000 cells/tick from `config/performance.js`), swapping buffers atomically when the flood finishes. Keep a synchronous `computeNow()` path for tests (`tests/navigationField.test.js`, `tests/navFloors.test.js`) and initial spawn/door-open frames.

### Acceptance Criteria & Verification
- `npm test -- tests/colliderGrid.test.js tests/navigationField.test.js tests/navFloors.test.js tests/zombies.test.js tests/spatialAudio.test.js tests/clawMachine.test.js tests/spawning.test.js`
- `npm run perf -- --profile`
  - Avg tick drops from `1.05–1.64 ms` → **< 0.75 ms**; `p99` drops from `3.89–6.27 ms` → **< 1.8 ms**.
  - 4 Hz spike (`7–11.6 ms` every 15 ticks) disappears completely.
  - Allocation rate drops substantially from `507 KB/tick`.
- `npm run build`

---

## Pass 4 — Scene Graph, Dynamic Subtree & Static Batching Overhaul

**Difficulty:** High · **Category:** 1 + 2 (Zero visual change; optional 0.05 roughness quantization is practically invisible)  
**Target files:** `src/world/staticBatch.js`, `src/maps/mall/arenas.js`, `src/maps/mall/kioskCart.js`, `src/game/features/kiosk.js`, `src/maps/mall/clawCabinet.js`, `src/maps/mall/lookKit.js`, `src/maps/mall/mall.js`, `src/main.js`, `src/fx/roomCulling.js`

### Problem
Even on `Potato`, CPU render submission in the Hallway takes `7.3–11.0 ms` (`p95 18–23 ms`), and `updateMatrixWorld` + `multiplyMatrices` consume **~16.5% of active browser CPU**:
- `1,751` objects remain unfrozen (`live`), causing **211–260 `dynamic` draw calls** in Hallway / Food Court / Level 2:
  - `arenas`: **528** meshes stay attached to `map.group` even during normal runs.
  - `look_neon_*` + `look_light_pools`: **214** separate meshes (marked `dynamic` just for visibility toggling / flicker).
  - `kevin_rig_*`: **5 complete 37-mesh copies = 185 meshes** (plus 5 duplicate `kevin_lid` textures), even though Kiosk Kevin only exists at one site at a time.
  - `claw_rig`: **114** separate draw calls for one machine.
- `staticBatch.js` generates **478 batches** (`176–236` visible in one view) and leaves **106 opaque `MeshBasicMaterial` meshes** unbatched, while converting indexed geometries to non-indexed (`toNonIndexed()`), inflating vertex count to `1.66M`.

### Required Changes
1. **Detach `arenas` subtree when not in an Arena mode (`src/maps/mall/arenas.js`):**
   - Keep the built `arenas` group off `map.group` (`arenasRoot.removeFromParent()`) while `state.arena === null`; attach it only inside `setArena(id)` when `id !== null` (and detach again when `id === null`).
   - Verify `tests/mall.test.js`, `tests/staticBatch.test.js`, and all arena tests still pass identically.
2. **Single-rig Kiosk Kevin (`src/maps/mall/kioskCart.js`, `src/game/features/kiosk.js`):**
   - Build **1** active `kevin_rig` (instead of 5 copies) and move/rotate it to whichever site Kevin currently occupies (leaving lightweight static bay markers/signage at the other 4 sites if needed, batched statically!).
   - Inside that single `kevin_rig`, batch all non-moving cart body/frame/shelf meshes into 1–3 merged meshes, keeping only the animated shutter/lid and moving props separate.
   - Cuts **~150–170 meshes** and **4 duplicate `1024×512` `kevin_lid` textures (`-10.7 MB` VRAM)**!
3. **Batch non-moving sub-parts of `claw_rig` & `look_neon_*` / `look_light_pools`:**
   - **`clawCabinet.js` (`claw_rig`, 114 meshes → ~10–15):** Merge all static cabinet panels/trim/frame parts into 1–2 vertex-colored static meshes; keep only the moving gantry, claw arms, plush prizes, and animated lights as dynamic children.
   - **`lookKit.js` (`look_neon_*` & `look_light_pools`, 214 meshes):**
     - Group steady (non-flickering) neon tubes per room/zone into merged meshes by material (toggling `neonGlow` flips `.visible` on 1 merged mesh per room instead of 40–69 individual tubes!).
     - Merge painted light pools (`look_light_pools`, 42 meshes) per room/zone into 1 merged mesh per room (using vertex colors / shared additive-or-alpha pool texture).
     - Keep only individually flickering horror tubes as separate tiny meshes.
4. **Upgrade `world/staticBatch.js`:**
   - Extend `colourKey(m)` to also vertex-color-merge untextured `MeshBasicMaterial` (reclaims **106** unbatched opaque draw calls!) and untextured `MeshLambertMaterial`.
   - Preserve geometry indices during merge: ensure every geometry in a batch has an index buffer (generating trivial `[0..n-1]` indices only for unindexed inputs) instead of calling `toNonIndexed()` on every indexed box/cylinder — cuts static vertex buffer memory & vertex shader work ~40–50%.
   - **Category 2 (negligible visual impact):** Quantize `roughness` and `metalness` in `colourKey(m)` to `0.05` increments (e.g., `Math.round(m.roughness * 20) / 20`) *or* keep exact values if we want 0% difference — measure how many of the 478 batches collapse with 0.05 quantization vs exact (expected: ~478 → ~180–240).
5. **Skip recursive `updateMatrixWorld` traversal on frozen static batches (`src/world/staticBatch.js`, `src/main.js`):**
   - Put all frozen static batches (and any 100%-frozen static subtrees) under a dedicated `staticRoot` group with `staticRoot.matrixAutoUpdate = false` and `staticRoot.matrixWorldAutoUpdate = false` (Three.js r169 supports `object.matrixWorldAutoUpdate = false` to prune the entire subtree out of `scene.updateMatrixWorld()`!).
   - Verify `__mall.movedWhileFrozen()` still returns `[]` and `tests/staticBatch.test.js` passes.

### Acceptance Criteria & Verification
- `npm test -- tests/staticBatch.test.js tests/drawBudget.test.js tests/roomCulling.test.js tests/windowCulling.test.js tests/mall.test.js tests/coplanar.test.js tests/clawMachine.test.js tests/neon.test.js tests/setPieces.test.js`
- `npm run build`
- **Targets:**
  - `frozen` vs `live`: `live` drops from `1,751` → **< 600**.
  - Worst headless draw calls: Food Court `844` → **< 580**, Hallway `713` → **< 460**, Level 2 `748` → **< 500**, Potato worst `514` → **< 340**.
  - Tighten `config/performance.js` `drawBudget` numbers once verified (or leave note for follow-up).
  - Browser `updateMatrixWorld` CPU share drops sharply; `__mall.movedWhileFrozen()` returns `[]`.

---

## Pass 5 — Texture VRAM, Sign/Poster Atlasing & Zombie Geometry Pooling

**Difficulty:** Medium–High *(Optional Part B SkinnedMesh zombies: **High**)* · **Category:** 1 + 2 (Zero / Negligible visual impact)  
**Target files:** `src/world/canvasAtlas.js`, `src/maps/mall/` (sign/poster builders), `src/fx/detailCulling.js`, `src/zombies/shopperBake.js`, `src/zombies/zombieModel.js`

### Problem
- **866 textures ≈ 529.5 MB VRAM.** Note that the top 4 textures (`concourse_painted_level2` `2048×3636`, `atriumStorefronts` `2048×2048`, `cinemaDecorKit` `2048×2048`, `mart_detail_batch` `1024×1792`) are **already shared atlases** — do **not** blindly downscale text inside them. However:
  - **`496 MeshLambertMaterial` + `70 MeshStandardMaterial`** individual signs/posters remain un-atlased (**157–183 draw calls** in Hallway/Food Court/Level 2 and ~388 MB across 529 medium textures!).
  - Non-atlas large textures (e.g., `atrium_floor_mosaic` `1024×1024`, `parking_detail_asphalt_wear` `1024×1024`, duplicate shutter/poster canvases, or wasted blank space in existing atlases) inflate VRAM.
- **Zombie geometry churn & draw calls:**
  - `shopperBake.js` disposes cached bone geometries when `refs` hits `0` and immediately rebuilds/re-merges `BufferGeometry`s as new zombies spawn, driving part of the ~30 MB/s combat allocation rate.
  - Each alive zombie is still **8 draw calls** (~190 calls for 24 alive).

### Required Changes
1. **Part A — Zone Sign/Poster Atlasing using existing `src/world/canvasAtlas.js`:**
   - Audit the top rooms by `texturedSignOrPrint` draw calls (Hallway: 183, Food Court: 182, Level 2: 157, Atrium Ring: 120, Parking Lot: 93).
   - Pack static, opaque printed signs/posters per room into shared `createCanvasAtlas` sheets (with **4 px mipmap gutter padding** so adjacent signs never bleed at grazing angles, and never mixing transparent sign styles `ovalPlaque`/`ribbon` into opaque atlases per `docs/visual-depth-spec.md`).
   - Once signs in a room share one `printedMaterial(atlas.texture)`, `staticBatch.js` automatically merges them into 1–2 draw calls per room!
   - Update `fx/detailCulling.js` if needed (small detail culling can remain for remaining un-atlased signs; atlased signs already cost 0 extra draw calls!).
2. **Part B — VRAM Audit & Deduplication (Zero / Negligible visual impact):**
   - Deduplicate identical canvas textures across instances (e.g., identical posters, warning stickers, floor tiles, shutters).
   - Check `concourse_painted_level2` (`2048×3636` = 37.9 MB): check canvas utilization / pack height tightly (and cap non-text decorative panels at lower texel density while keeping text at full `signTexture.pixelsPerMetre`).
   - Add a `signScale` multiplier in `config/settings.js` or `config/performance.js` ONLY if targeting weak laptops (`1.0` on High/Medium — zero change on High).
3. **Part C — Retain Shopper Baked Bone Cache Across Respawns (`src/zombies/shopperBake.js`):**
   - Instead of immediately `dispose()`ing a baked bone geometry when `refs` drops to `0` mid-run, keep an LRU cache (e.g., cap at `256` entries, configurable in `config/performance.js`) for the duration of the run (evicting/disposing only LRU overflow or on `resetRun()` / `clear()`).
   - Update `bakedGeometryStats()` / tests (`tests/shopperAppearance.test.js` or whichever test checks zero leaks on dispose — verify and keep an explicit `flushBakedGeometryCache()` called on `dispose`/cleanup).
4. **Optional Part D (High Difficulty — only if aiming for 120–144 Hz / cutting another ~165 draw calls):**
   - Convert Shopper 8-bone hierarchy into a single **`THREE.SkinnedMesh`** (8 bones, rigid 1-bone-per-vertex weights, 1 draw call per zombie instead of 8). Cuts a 24-zombie horde from `~190` draw calls → `24` draw calls with 100% identical low-poly silhouettes and animations. Keep Mascots/Bosses/Carts untouched unless needed.

### Acceptance Criteria & Verification
- `npm test -- tests/drawBudget.test.js tests/posterTextures.test.js tests/typefaces.test.js tests/atriumStorefronts.test.js tests/concourse.test.js tests/shopperAppearance.test.js tests/zombies.test.js`
- `npm run build`
- **Targets:**
  - `texturedSignOrPrint` draw calls in Hallway/Food Court/Level 2 cut by **≥ 50–70%** (dropping Hallway total calls below **~300–350** combined with Pass 4!).
  - Total VRAM drops from `530 MB` toward **`< 350 MB`**.
  - Visual spot-check in browser confirms zero texture bleeding on atlased posters/signs and identical zombie animation.

---

## Pass 6 — Non-Blocking Cold Startup, Gun Pre-Warmup & Shader Program Cleanup

**Difficulty:** Medium · **Category:** 1 (Zero visual loss)  
**Target files:** `src/fx/shaderWarmup.js`, `src/main.js`, `src/weapons/viewmodel.js`, `src/config/performance.js`

### Problem
- Cold load (`ignoreCache: true`) blocked the main thread for **`7,546 ms`** across 10 long tasks:
  - A **`5,421 ms`** single blocking task building the mall + 858 canvas textures + `batchStatic` (1.04 s) + `impactMarks.prepare()`.
  - A **`1,317 ms`** freeze on a title frame when `shaderWarmup.start()` synchronously built all zombie/mascot/boss extra models and called `compileAsync`.
  - Total time: `7.82 s` to title 3D gate, `16.28 s` until `shaderWarmup` finished.
- Switching Graphics presets (`High → Medium → Low → Potato`) leaked WebGL shader programs (`86 → 146 → 221 → 286`) and caused a **`1,657 ms` freeze** if resuming before re-warmup completed.
- First-time weapon switches caused minor `44–56 ms` 2-frame stutters because unequipped guns are not in `viewmodel.scene` during warmup.

### Required Changes
1. **Fix `shaderWarmup.js` program release & preset-switch stall:**
   - Audit `keepPrograms()` / `releasePrograms()` in `src/fx/shaderWarmup.js`: when `signature()` changes (`lampCount` or `visualEffects`), ensure materials using the old light-count/target shader permutation actually release old programs cleanly (without destroying still-active ones), preventing unbounded `renderer.info.programs` growth across preset toggles.
   - When `signature()` changes while on the pause/settings screen, immediately trigger `shaderWarmup` (or gate `benchmark` / unpause cleanly with a tiny non-blocking "Compiling shaders..." status rather than freezing for 1.66 s).
2. **Eliminate the 1.32 s `shaderWarmup.start()` frame freeze:**
   - Build `extras()` (warmup zombie/mascot/boss models) incrementally over several frames (1–2 models per frame within `perf.warmup.budgetMs`) instead of all at once on the first title frame, **and** include one lightweight pass of all gun viewmodel materials so first-time weapon equip never compiles a shader mid-combat.
3. **Break up the 5.4 s cold startup task (progressive boot):**
   - Show a lightweight instant HTML/CSS loading state (matching the mall's 80s aesthetic — zero extra assets) before kicking off map build.
   - Yield to the browser (`await new Promise(r => setTimeout(r, 0))` / `requestAnimationFrame`) between major startup stages: (1) core game/map build, (2) `roomCulling.tag` + `batchStatic` + `freezeStatic`, (3) `impactMarks.prepare()` (spread triangle-grid builds across idle frames or behind the title instead of blocking boot!), and (4) `firstFrameGate`.
   - Note: keep headless `createGame()` 100% synchronous so all Node tests stay unchanged — yielding only happens in browser-side `src/main.js`.

### Acceptance Criteria & Verification
- `npm test -- tests/shaderWarmup.test.js tests/viewmodel.test.js tests/singleFile.test.js`
- `npm run build` and `npm run build:single` (verify single-file release still works cleanly)
- **Browser cold reload trace (`ignoreCache: true`):**
  - Max single long task drops well below `5.4 s` (page paints loading state immediately, title frame has no `1.3 s` stall).
  - Switching `High → Medium → Low → Potato → High` does not grow `renderer.info.programs` unboundedly.
  - First-time weapon switches on High stay under `~33 ms` (2 normal 60 Hz frames, zero shader compile hitch).

---

## Final End-to-End Sign-Off Checklist (After All Passes)
1. Run full test suite once: `npm test` (all tests green).
2. Run `npm run build` and `npm run build:single`.
3. Run `npm run perf -- --profile` and compare against the 21 Dec baseline above.
4. Run browser verification (`npm run preview`, `?debug`, visible foreground tab):
   - Full 14-shot `window.__mall.benchmark()` on `High`, `Medium`, `Low`, `Potato`.
   - Hardware GPU timer query (`EXT_disjoint_timer_query_webgl2`) on `High (1.0×)` and `High (2.0×)`.
   - Live round-26 combat stress (6 s each) on `High (1.0×)`, `High (2.0×)`, `Medium`, `Potato` — verify 60 FPS locked & clean 1% lows.
   - Verify `window.__mall.movedWhileFrozen()` is `[]` and zero console errors.
   - Visual screenshot spot-check across Hallway, Food Court, Grand Atrium, Level 2, and Cinema.
5. Update `docs/history.md` with the final measured before/after numbers and `docs/folder-structure.md` / `docs/tests.md` for any new modules or tests.
