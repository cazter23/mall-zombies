# Full TypeScript Migration Spec (`src/` + `tests/`)

**Goal:** Migrate all remaining JavaScript modules in `src/` (**225 files**, ~57,768 lines) and `tests/` (**218 files**, ~54,129 lines — 5 helpers + 213 test suites) to strict, erasable TypeScript so **zero `.js` files remain in `src/` or `tests/`**, with **zero behavioral regressions** and **zero PC freezes or swarm deadlocks**.

**Out of scope:** `tools/` (`.mjs`/`.js` dev scripts) and `vite.config.js` stay JavaScript — only their import paths / path strings pointing into `src/` and `tests/helpers/` are updated when targets rename.

---

## 1. Strict TypeScript Standards & Anti-Shortcut Rules

Every converted `.ts` file must satisfy `tsconfig.json` (`strict: true`, `erasableSyntaxOnly: true`, `verbatimModuleSyntax: true`, `isolatedModules: true`, `allowImportingTsExtensions: true`, `noEmit: true`) and run natively under Node's built-in type stripping alongside Vite.

1. **Erasable syntax only:** Never use `enum`, `namespace`, or constructor parameter properties (`constructor(public x: number)`). Use `const` objects / string-literal unions and normal field assignments.
2. **Verbatim module syntax:** Always use `import type { ... }` / `export type { ... }` for type-only symbols. Always include explicit `.ts` (or `.js` for not-yet-migrated targets) extensions on relative imports.
3. **Zero cheating:**
   - **Forbidden:** `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` (except in a test explicitly asserting a compile error, which we don't need), or blanket `as any` / `: any` on exported APIs.
   - Use `unknown` + narrowing, structural interfaces, or precise Three.js types (`THREE.Object3D`, `THREE.Mesh`, `THREE.Group`, `THREE.Box3`, `THREE.BufferGeometry`, etc.).
   - Where Three.js `userData` or custom runtime tags (e.g. `box.vaultable`, `box.ignoreShots`, `colliders.ramps`, `mesh.userData.dynamic`, `mesh.userData.shared`) are read/written, use existing repo types (e.g. `ColliderList` / `ColliderBox` from `src/world/collision.ts`) or declare clean helper interfaces — never cast whole objects to `any`.
4. **Preserve runtime mutability:** Several configs (`src/config/look.ts` `look.runtime`, `src/config/audio.ts`, `src/config/environment.ts`, etc.) are mutated live by settings/debug/horror systems. **Do not** slap `as const` or `readonly` onto mutable config fields.
5. **Preserve behavior & invariants 100%:**
   - Never change tunable numbers, gameplay logic, geometry coordinates, draw budgets, or test assertions.
   - In tests, never move `Math.random` seeding before map creation (`CLAUDE.md` rule).
   - Keep **LF** line endings on every file.
6. **Out-of-shard caller edits (strict minimalism):**
   - When renaming `foo.js` -> `foo.ts`, you MUST update every static `import`/`export ... from` and dynamic `import(...)` pointing to `foo.js` across `src/`, `tests/`, and `tools/` so `npm run typecheck` passes cleanly in your worktree.
   - In files outside your shard (especially `src/main.ts`, `src/game/createGame.ts`, `tests/helpers/*`), change **ONLY** the `.js` -> `.ts` extension on your own migrated modules (plus minimal type fixes strictly required by `tsc` when a newly typed export exposes a real mismatch). **Never** reformat, reorder imports, or touch unrelated lines — this keeps parallel wave merges clean.
   - **Strictly off-limits to workers:** `docs/folder-structure.md`, `docs/tests.md`, `CLAUDE.md`, `README.md`, `tsconfig.json`, `package.json`, `tests/typescript.test.ts`. Only the **coordinator** edits these at wave checkpoints.

---

## 2. 16 GB RAM, Anti-Bricking & Anti-Stall Guardrails

This machine has **16 GB RAM**. Almost every headless test file builds the full mall (~500–600 MB per Node process), and `tools/runTests.mjs` uses a machine-wide lock for runs of `> 8` files (`LOCK_FREE_FILES = 8`). Violating these rules freezes the PC or deadlocks workers.

| Rule | Limit / Requirement | Why |
|---|---|---|
| **Max concurrent workers** | **Hard cap: 3 active workers** (2 for heavy waves) | Prevents RAM exhaustion and merge churn |
| **Worker workspaces** | Always `workspace: "share"` for parallel authors | Disjoint working copies, fast git merge |
| **Worker test ban** | Workers **NEVER** run `npm test` (full) or `npm run test:quick` | `testQuick.mjs` silently runs ALL 214 files whenever `src/main.ts` or `tests/helpers/` changes! |
| **Allowed worker checks** | `npm run typecheck` (~2s, ~300 MB) + **at most 6 explicit test files** via `MALL_TEST_JOBS=2 npm test -- tests/a.test.js ...` | `<= 6` files skips the global lock and caps RAM at ~1.2 GB per worker |
| **No Vite / browser in workers** | Workers **NEVER** run `npm run build`, `build:single`, `dev`, or `preview` | Coordinator runs builds once per wave merge |
| **Stall circuit breaker** | If a worker hits the same `tsc` error twice in an out-of-scope file, or gets stuck on an ambiguous cross-module type, **STOP and post on the board** | Prevents infinite retry loops or `as any` hacks |
| **Wave checkpointing** | Coordinator merges, verifies, commits, and pushes to `origin/main` after **every wave** | Zero work lost on restart, crash, or quota boundary |
| **Kill finished workers** | Once a worker's branch is merged and verified, `kill` it before starting the next wave | Keeps worktree count, disk, and swarm state clean |

---

## 3. Model Tiers & Effort Allocation

Pick from available swarm models (check `swarm({ action: "models" })` first; leave model unset to inherit coordinator model when matching):

| Role / Wave | Recommended Tier & Effort | Notes |
|---|---|---|
| **Coordinator / Reviewer / Wave Merges / Wave 4C Capstone (`mall.js`)** | **Band 1** (`Gemini 4 Neon` or `GPT-6.3 Astra`, `high`) — or `Gemini Helium` `high` | Handles strict-type fallout in `main.ts`/`createGame.ts`, merge conflicts, final sign-off |
| **Stateful / Three.js Engine Waves** (`Wave 1: audio, world`; `Wave 2: fx, zombies`; `Wave 3A: weapons core`; `Wave 5: tests/helpers`) | **Band 2** (`Gemini Helium`, `high` or `GPT-6.2 Sol`, `medium-high`) | Low shortcut rate (`1.2%`), clean Three.js & factory return types |
| **High-Volume Data, Models, Mall Shards & Test Shards** (`Wave 0: config`; `Wave 2: testRange`; `Wave 3B: gun models`; `Wave 4A/4B: mall shards`; `Wave 6: test shards`) | **Band 2** (`Gemini Helium`, `medium`) — budget fallback: `DeepSeek-V4.1-Flash 1214` (`high`) | Fast throughput without sloppy `any` casts |
| **Wave 7 Mechanical Docs Update** (`docs/folder-structure.md`, `docs/tests.md`, `CLAUDE.md`) | Coordinator directly (scripted/verified) or `Muse Ember 1.1` / `DeepSeek-V4.1-Flash 1214` | Pure `.js` -> `.ts` path sync verified by `tests/docs.test.ts` |

---

## 4. Known Landmines & Non-Standard `.js` References

Every one of these breaks silently if missed during renames. The owning wave MUST update them:

| Target Migrated | Hidden Reference(s) to Update | Owning Wave |
|---|---|---|
| `src/config/typefaces.js`, `src/config/fonts.js` | `tests/typefaces.test.js:72` (`allowed` Set), `tools/buildFontCss.mjs:5` | Wave 0 |
| `src/config/audio.js`, `gunSounds.js`, `radioTracks.js` | `tools/audition.js`, `tools/auditionSpatial.js`, `tools/exportMusic.mjs` | Wave 0 |
| `src/audio/musicWorker.js` | `src/audio/sound.ts:45` (`new URL('./musicWorker.ts', import.meta.url)`), `vite.config.js:26` (`warmup.clientFiles`), `tools/devServer.mjs:95` (`entryPoints.musicWorker`). **Also verify `npm run build:single`** (`tools/buildSingle.mjs:42,56` matches built `musicWorker-HASH.js`). | Wave 1 (`audio`) + Checkpoint #1 |
| `src/audio/sound.js`, `spatial.js`, `mallMusic.js` | `tools/audition.js`, `tools/auditionSpatial.js`, `tools/exportMusic.mjs` | Wave 1 (`audio`) |
| `src/world/typeKit.js`, `src/world/neon.js` | `tests/typefaces.test.js:72` (`src/world/typeKit.ts` in `allowed`), `tools/neonDemo.js` (if importing `neon.js`) | Wave 1 (`world`) |
| `src/fx/effects.js`, `contactShadows.js`, `powerUpView.js`, `closingKeyView.js` | Dynamic `await import(...)` in `tests/helpers/headlessGame.js:26-29` + `tests/levelTwo.test.js`, `tests/workshopRoom.test.js`, `tests/vhsFilter.test.js`, `tests/visualEffects.test.js` | Wave 2 (`fx`) |
| `src/weapons/models/*.js` | `tests/skins.test.js:305` (`new URL('../src/weapons/models/' + id + '.ts', import.meta.url)`), `tools/gunSheet.js:6-7` | Wave 3A/3B |
| `src/maps/mall/mall.js` | Dynamic `await import('../src/maps/mall/mall.js')` across `tests/` (`benchmark`, `lightPool`, `posterTextures`, `roomCulling`, `setPieces`, `zoneGrading`, `gunSounds`, `interactions`, `newGuns`, `ammoCache`, `titleCamera`) | Wave 4C |
| `src/boot.js` | `index.html:11`, `vite.config.js:26` (`warmup.clientFiles`), `tools/devServer.mjs:93,129` (`entryPoints.boot` + `/src/boot.ts` regex), `tests/fontsReady.test.js:30,33` | Wave 4C |
| `tests/helpers/headlessGame.js` | `tools/babReport.mjs:12`, `tools/closingTimeSim.mjs:42`, `tools/economyBot.js:24`, `tools/economySim.mjs:94`, `tools/perfReport.mjs:83` | Wave 5 |
| `tsconfig.json` | `tests/typescript.test.ts:164` asserts `allowJs === true` (keep `allowJs: true` since `tools/` and `vite.config.js` remain JS; add a new assertion that `src/` and `tests/` have **0 `.js` files**). | Wave 7 |

---

## 5. Dependency-DAG Wave Plan (Sequential vs. Parallel)

Waves run **strictly sequentially** (merge + verify + commit + push before starting the next wave). Workers **within** a wave run in parallel on disjoint `share` worktrees.

### Wave 0 — Leaf Configs (Sequential, 1 worker)
- **Shard `config` (32 files, 4,871 lines):** All remaining `src/config/*.js` files.
- **Why first:** Zero JS-folder dependencies; imported by every other folder. Merging first gives all downstream waves real config types instead of `any`.
- **Worker tests (`<= 6` files, `MALL_TEST_JOBS=2`):** `tests/typefaces.test.js`, `tests/gunSounds.test.js`, `tests/music.test.js`, `tests/mall.test.js`, `tests/typescript.test.ts`.
- **Wave merge gate:** `npm run typecheck` + `MALL_TEST_JOBS=3 npm test -- tests/typefaces.test.js tests/gunSounds.test.js tests/music.test.js tests/mall.test.js tests/typescript.test.ts` + `npm run build` -> commit & push.

### Wave 1 — Foundation Engine (Parallel, 2 workers)
Depends only on Wave 0 (`src/config`).
- **Shard `audio` (11 files, 2,887 lines):** All `src/audio/*.js` (`ambientPulse`, `crowdBed`, `mallMusic`, `musicWorker`, `paClips`, `recipes`, `roomImpulse`, `sfxClips`, `sound`, `spatial`, `studioTracks`). Update `vite.config.js:26`, `tools/devServer.mjs:95`, `tools/audition*.js`, `tools/exportMusic.mjs`.
  - Worker tests: `tests/music.test.js`, `tests/spatialAudio.test.js`, `tests/gunSounds.test.js`, `tests/play.test.js`.
- **Shard `world` (24 files, 6,079 lines):** All remaining `src/world/*.js` (`areaUnlocks`, `atmosphereTextures`, `bakeParts`, `canvasAtlas`, `corridor`, `decor`, `door`, `kioskProducts`, `mapKit`, `neon`, `neonDemo`, `paintedInteriors`, `posterTextures`, `scatter`, `shutter`, `signKit`, `signStyles`, `staticBatch`, `sunnyModel`, `tenantSigns`, `textures`, `typeKit`, `wallBuy`, `wallBuyPanel`). Update `tests/typefaces.test.js:72` and `tools/neonDemo.js` if applicable.
  - Worker tests: `tests/typefaces.test.js`, `tests/staticBatch.test.js`, `tests/wallBuyMerge.test.js`, `tests/posterTextures.test.js`, `tests/kiosk.test.js`.
- **Wave merge gate:** Merge `audio` + `world` (resolve any adjacent import lines in `src/main.ts` / `tests/`), run `npm run typecheck` + targeted wave tests (`<= 8` files, `MALL_TEST_JOBS=3`) + `npm run build` -> commit & push.

### Wave 2 — FX, Zombies & Test Range (Parallel, 3 workers)
Depends on Waves 0–1 (`config`, `world`).
- **Shard `fx` (28 files, 6,518 lines):** All `src/fx/*.js`. Update dynamic imports in `tests/helpers/headlessGame.js:26-29` and `tests/*.test.js`.
  - Worker tests: `tests/shaderWarmup.test.js`, `tests/vhsFilter.test.js`, `tests/visualEffects.test.js`, `tests/roomCulling.test.js`, `tests/impactMarks.test.js`, `tests/zoneGrading.test.js`.
- **Shard `zombies` (24 files, 7,416 lines):** All remaining `src/zombies/*.js` (11 files) + `src/zombies/bosses/*.js` (13 files) — kept in one shard because `zombies/` and `zombies/bosses/` are mutually coupled.
  - Worker tests: `tests/bosses.test.js`, `tests/anchorTenant.test.js`, `tests/lastCustomer.test.js`, `tests/shopperAppearance.test.js`, `tests/zombieRim.test.js`, `tests/mascotCostumes.test.js`.
- **Shard `testrange` (9 files, 1,448 lines):** All `src/maps/testRange/*.js`.
  - Worker tests: `tests/testRange.test.js`, `tests/shootingGallery.test.js`, `tests/movementCourse.test.js`, `tests/events.test.js`.
- **Wave merge gate:** Merge all 3, resolve import-only overlaps in `src/main.ts`, run `npm run typecheck` + targeted wave tests (`MALL_TEST_JOBS=3`) + `npm run build` -> commit & push.

### Wave 3 — Weapons & Weapon Models (2 sequential sub-steps)
Depends on Waves 0–2 (`config`, `world`, `fx`). Split 3A -> 3B so all 15 gun models share typed `models/index.ts` & `arms.ts` interfaces with zero collisions.
- **Wave 3A (Sequential, 1 worker — 15 files, ~3,200 lines):**
  - `src/weapons/` (5 files): `muzzleFlash.js`, `returnToSender.js`, `scope.js`, `skinPalette.js`, `viewmodel.js`.
  - `src/weapons/models/` shared infra (10 files): `index.js`, `arms.js`, `buildVisual.js`, `loanerTag.js`, `shortBarrel.js`, `skinBadge.js`, `skinPattern.js`, `skinTreatments.js`, `upgradeParts.js`, `warrantyTrim.js`.
  - Update `tools/gunSheet.js:6-7`.
  - Worker tests: `tests/viewmodel.test.js`, `tests/weaponModels.test.js`, `tests/gunStyle.test.js`, `tests/skinPatterns.test.js`.
- **Wave 3B (Parallel, 2 workers — 15 gun model files, ~3,700 lines):**
  - **Shard `guns-a` (8 files):** `balloonLauncher.js`, `barcodeScanner.js`, `bogo.js`, `bottleRocket.js`, `coilNailer.js`, `confettiCannon.js`, `foamDartBlaster.js`, `leafBlower.js`.
  - **Shard `guns-b` (7 files):** `nailGun.js`, `priceGun.js`, `returnToSender.js`, `rivetRifle.js`, `stapleGun.js`, `stargazer.js`, `tennisBallLauncher.js`.
  - Coordinator (on 3B merge) updates `tests/skins.test.js:305` (`'.js'` -> `'.ts'`) once both halves land.
  - Worker tests: `tests/weaponModels.test.js`, `tests/viewmodel.test.js`, `tests/gunStyle.test.js`, `tests/skinPatterns.test.js`.
- **Wave merge gate:** Merge + update `tests/skins.test.js:305` + `npm run typecheck` + `MALL_TEST_JOBS=3 npm test -- tests/weaponModels.test.js tests/viewmodel.test.js tests/gunStyle.test.js tests/skinPatterns.test.js tests/skins.test.js` + `npm run build` -> commit & push.

### Wave 4 — Mall Map, Map Interface & Boot (3 sub-steps: 4A -> 4B -> 4C)
Depends on Waves 0–3. Every `src/maps/mall/` internal dependency has been verified to have **zero cross-edges** across the 4B shards once the 10 hubs land in 4A.
- **Wave 4A — Shared Mall Hubs (Sequential, 1 worker — 10 files, ~1,500 lines):**
  - `src/maps/mall/`: `palette.js`, `windowPrints.js`, `cinemaDecorKit.js`, `cinemaPrint.js`, `parkingDetailKit.js`, `martPrint.js`, `wardrobeShowpieces/showpiece.js`, `atriumStorefronts.js`, `promenadeStorefronts.js`, `wardrobeMachine.js`.
  - Worker tests: `tests/mall.test.js`, `tests/cinema.test.js`, `tests/atriumDetails.test.js`, `tests/parkingDetails.test.js`, `tests/arenaModes.test.js`.
- **Wave 4B — Mall Wings (Parallel, 3 strictly disjoint workers — 53 files, ~18,600 lines):**
  - **Shard `mall-west` (14 files):** `cinema.js`, `cinemaArchitecture.js`, `cinemaAuditoriumDetails.js`, `cinemaDetails.js`, `cinemaLobbyDetails.js`, `cinemaPublicFinish.js`, `cinemaServiceDetails.js`, `cinemaServiceFinish.js`, `cinemaStairs.js`, `cinemaStoryDetails.js`, `departmentStore.js`, `departmentStoreDetails.js`, `departmentStoreFixtures.js`, `seamDetails.js`.
    - Worker tests: `tests/cinema.test.js`, `tests/cinemaDetails.test.js`, `tests/departmentStore.test.js`, `tests/departmentStoreDetails.test.js`, `tests/seamDetails.test.js`.
  - **Shard `mall-east` (17 files):** `atrium.js`, `atriumDetails.js`, `atriumMurals.js`, `levelTwo.js`, `mallExterior.js`, `parkingDetails.js`, `parkingLot.js`, `parkingStreetDetails.js`, `parkingSurroundings.js`, `promenadeDetails.js`, `promenadeShop.js`, `wardrobeDisplays.js`, `wardrobeShowpieces/foodCourt.js`, `wardrobeShowpieces/groundFloor.js`, `wardrobeShowpieces/upperFloor.js`, `workshopDetails.js`, `workshopRoom.js`.
    - Worker tests: `tests/atriumDetails.test.js`, `tests/parkingLot.test.js`, `tests/parkingDetails.test.js`, `tests/levelTwo.test.js`, `tests/workshopRoom.test.js`, `tests/wardrobeShowpieces.test.js`.
  - **Shard `mall-core` (22 files):** `arenas.js`, `atmosphere.js`, `clawCabinet.js`, `concourse.js`, `foodCourtDetails.js`, `hallwayLook.js`, `kioskArt.js`, `kioskCart.js`, `kioskKevin.js`, `lookKit.js`, `martProducts.js`, `megaMartDetails.js`, `props.js`, `restockMachine.js`, `serviceDesk.js`, `serviceDetails.js`, `setPieces.js`, `stallThemes.js`, `startRoomDetails.js`, `storeFacades.js`, `stores.js`, `zoneLooks.js`.
    - Worker tests: `tests/mall.test.js`, `tests/arenaModes.test.js`, `tests/bossRush.test.js`, `tests/megaMartDetails.test.js`, `tests/setPieces.test.js`, `tests/concourse.test.js`.
- **Wave 4C — Capstone (`mall.js`, `maps/`, `boot.js`) (Sequential, 1 worker — 4 files, ~1,525 lines):**
  - `src/maps/mall/mall.js`, `src/maps/index.js`, `src/maps/areaBarriers.js`, `src/boot.js`.
  - Update `index.html:11`, `vite.config.js:26`, `tools/devServer.mjs:93,129`, `tests/fontsReady.test.js:30,33`, and all dynamic `import('../src/maps/mall/mall.js')` across `tests/`.
  - Worker tests: `tests/mall.test.js`, `tests/fontsReady.test.js`, `tests/play.test.js`, `tests/titleCamera.test.js`, `tests/coplanar.test.js`.

### Checkpoint #1 — `src/` 100% TypeScript Gate (Coordinator, Sequential)
Before touching `tests/`:
1. Verify `find src -name '*.js'` outputs **nothing** (0 `.js` files in `src/`).
2. Update `docs/folder-structure.md` and `CLAUDE.md` module paths (`.js` -> `.ts`) so `tests/docs.test.js` passes.
3. Run:
   - `npm run typecheck`
   - `npm run build`
   - `npm run build:single` (verifies offline bundle + `musicWorker.ts` Blob-URL swap + `boot.ts`!)
   - `npm test` (full 214-file suite — **first of only 2 full-suite runs in the entire migration**).
4. Commit & push (`src/` 100% TypeScript milestone) to `origin/main`.

### Wave 5 — Test Helpers (Sequential, 1 worker — 5 files, 485 lines)
- **Shard `test-helpers`:** `tests/helpers/gunMaterials.js`, `headlessGame.js`, `menuDom.js`, `padInput.js`, `weaponTrial.js`.
- Export clean, strict return types (`HeadlessGameRun`, `MenuDomHarness`, etc.) so Wave 6 test files don't fight `any` or missing fields.
- Update ALL `'./helpers/*.js'` imports across `tests/*.test.js` AND update the 5 `tools/` references (`tools/babReport.mjs:12`, `tools/closingTimeSim.mjs:42`, `tools/economyBot.js:24`, `tools/economySim.mjs:94`, `tools/perfReport.mjs:83`).
- **Wave merge gate:** `npm run typecheck` + `MALL_TEST_JOBS=3 npm test -- tests/mall.test.js tests/menus.test.js tests/weaponModels.test.js tests/controls.test.js` + `npm run balance` (verifies `tools/` still imports cleanly) -> commit & push.

### Wave 6 — All 213 Test Files (`tests/*.test.js` -> `tests/*.test.ts`, 53,644 lines)
Split into **6 strictly disjoint alphabetical shards**, run in **two parallel batches of 3 workers each** (`6A` then `6B`) to respect the 3-worker cap.

- **Wave 6A (Parallel, 3 workers — 108 files):**
  - **`tests-1`** (36 files, 8,250 lines): `aim.test.js` .. `careerStats.test.js`
  - **`tests-2`** (36 files, 10,302 lines): `cartPusher.test.js` .. `equipmentStatus.test.js`
  - **`tests-3`** (36 files, 11,687 lines): `escalatorWalk.test.js` .. `leafBlower.test.js`
- **Wave 6B (Parallel, 3 workers — 105 files):**
  - **`tests-4`** (36 files, 8,757 lines): `levelTwo.test.js` .. `receiptArt.test.js`
  - **`tests-5`** (36 files, 7,922 lines): `receiptReview.test.js` .. `testRunner.test.js`
  - **`tests-6`** (33 files, 6,726 lines): `titleCamera.test.js` .. `zoneGrading.test.js`
- **Wave 6 worker rules:**
  - Rename each assigned `*.test.js` -> `*.test.ts` (`git mv`), add proper types to test helpers/mocks/callbacks, **never weaken or delete assertions**, and **never touch `src/`** unless a genuine bug in a `src/` type signature blocks strict typing (if so, escalate to coordinator instead of editing `src/` from a parallel test shard!).
  - Worker verification: `npm run typecheck` (proves ALL 33–36 files strictly compile with 0 errors) + `MALL_TEST_JOBS=2 npm test -- <5 representative converted .test.ts files from shard>` (never `> 6` files, never full `npm test`!).
- **Wave 6A & 6B merge gates:** Merge the 3 branches -> `npm run typecheck` -> `MALL_TEST_JOBS=3 npm test -- <6 spot-check files across the 3 shards>` -> commit & push after 6A, then after 6B.

### Wave 7 — Final Docs, Interop Coverage & Sign-Off (Coordinator, Sequential)
1. Verify `find src tests -name '*.js'` returns **empty** (0 `.js` files left in `src/` and `tests/`).
2. Update `docs/tests.md` (`.test.js` -> `.test.ts`), `docs/folder-structure.md`, `CLAUDE.md`, and `README.md` (if any `.js` wording/paths remain stale).
3. Update `tests/typescript.test.ts`:
   - Keep `allowJs: true` check (for `tools/` and `vite.config.js`).
   - Add an automated test asserting `src/` and `tests/` contain **zero `.js` files** so future work never regresses back to JS.
   - Add Phase 11+ smoke imports covering newly migrated `audio`, `world`, `fx`, `zombies`, `weapons`, `maps/mall`, `tests/helpers`.
4. **Zero-shortcut audit:** Run a repo grep across newly converted files for `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, and egregious `as any` casts; clean up any stragglers.
5. **Final Verification Gate (run ONCE):**
   - `npm run typecheck` (0 errors)
   - `npm run build` (clean)
   - `npm run build:single` (clean; single-file HTML + music worker verified)
   - `npm test` (full 214-file `.test.ts` suite — **second and final full-suite run**)
   - `npm run balance` (verifies `tools/` compatibility)
6. Commit & push final clean checkpoint to `origin/main` (and ask the user whether to keep or delete `docs/ts-migration-spec.md`).

---

## 6. Worker Brief Template (Coordinator Copy-Paste)

Every `swarm({ action: "add", workspace: "share", ... })` brief MUST include:
1. **Exact owned file list / range** (and explicit off-limits list: `docs/`, `CLAUDE.md`, `tsconfig.json`, `package.json`, `tests/typescript.test.ts`, and other shards' files).
2. **Known landmines for this shard** (copied from Section 4).
3. **Strict TS & zero-cheating rules** (erasable syntax, `import type`, explicit `.ts` extensions, LF endings, no `@ts-ignore` / blanket `as any`, preserve runtime-mutable configs, minimal diff in out-of-shard callers).
4. **Exact verification command** (`npm run typecheck` + `MALL_TEST_JOBS=2 npm test -- <4–6 explicit files>`, NEVER `npm test` or `npm run test:quick` or `npm run build`).
5. **Escalation & done criteria:** Stop and report on the board if stuck twice on an out-of-scope type error. When done, commit on your worktree branch and post: (a) files migrated, (b) any out-of-shard caller files touched, (c) exact `typecheck` + targeted test pass summary, (d) any subtle type discoveries for the coordinator.
