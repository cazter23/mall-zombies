# Murray: implementation sequence and verification contract

Read [spec.md](spec.md) for normative behavior and prototype numbers. This document defines how to execute and how to demonstrate the result. No listed check has been run as part of the planning handoff.

## 1. Establish the actual baseline

- Read repository instructions, existing local changes, and this package. Use the project's isolated worktree workflow; do not reset, stash, merge, or commit unrelated modifications.
- Recheck the audit against the execution snapshot. Record divergences, especially Murray config, shared hit processing, Boss Rush, and the power-up implementation.
- Run the current Murray test file through `npm test -- tests/janitor.test.js` to distinguish existing failures from new ones. Record the output and fix only relevant baseline blockers.
- Capture ordinary and Boss Rush spawned max HP at the intended rounds and run representative fights before tuning. A bot or scripted stationary target is a damage baseline, not a readability verdict.

## 2. Build the phase-one mechanical prototype

Primary owners: `src/config/bosses.js`, `src/zombies/bosses/janitor.js`.

Replace guard/passive puddles and unrelated attack timers with the specified scheduler. Implement fixed landing boundaries, discrete slicks, rush track/lock, collision-checked endpoint, swept slick contact, dry recovery, bounded skid, and the authored down clock. Use unmistakable temporary poses/geometry immediately; a mechanically invisible prototype cannot answer the design question.

Preserve current behavior construction and source-owned surface API. Expose a compact read-only debug snapshot for state, phase, locked plan, live slick IDs/radii, tank durability, pending phase, and reservation owner. Avoid a production HUD full of diagnostics.

Checkpoint: in an open mall room, using real movement input, deliberately create and exploit a slick. Verify that dry misses remain useful and repeated shooting still deals normal damage. Continue to the remaining stages; do not present this checkpoint as the full rework.

## 3. Complete damage, model, and readable feedback

Primary owners: `janitorModel.js`, narrow Murray hooks in `zombieModel.js` / `zombie.js` if necessary, existing hitbox/ballistics pipeline, config audio/copy.

Author silhouettes for bucket, track, lock, rush, skid, sideways fall, get-up, refill, and wave. Make the shoulder tank physically targetable from the expected escape side. Share its pose transform with the hitbox rather than maintaining independent offset guesses. Rendered geometry and collision need agreement through interpolation as well as fixed ticks.

Implement persistent optional tank damage, single-fire rupture, no slip extension, no fountain auto-rupture, and credit-preserving lethal damage. Delete Murray's automatic `powerUps.cleanSpill` call. Update the corresponding obsolete expectations deliberately.

Keep the existing damage and kill infrastructure. If a narrow metadata addition is necessary for mechanic damage or pose hitboxes, document its default behavior and cover unrelated actor compatibility. Do not change global damage semantics just to simplify Murray.

Use existing sound synthesis/SFX capabilities for cues where sufficient; no new soundtrack is required. Update notices, PA config, death tip, and guide together. Audio and visual cues must agree on the commitment moment.

## 4. Integrate fairness and mode behavior

Likely owners: `bossDirector.js`, `zombieManager.js`, `rounds.js`, and a small encounter reservation helper if useful. Additional behavior hooks in `guard.js` and `influencer.js` should be narrowly scoped to conflicting critical actions. Add shared modules only where ownership is clearer than inline bookkeeping.

- Pass actor occupancy and actual player movement capability into safety planning.
- Implement finite, owner-scoped critical-action reservations and spawn exclusions, consulted by normal, ambient, backup, and rescue placement. Explicit debug placement may bypass spawn choice but must not leak reservations.
- Preserve denied spawn quota and retry semantics. Reservation denial must not permanently stall a round.
- Revalidate before launch; fail safely with a visible abort if the sole valid escape vanishes.
- Coordinate overlapping Murray/Kettle and Murray/Skylar critical attacks. Preserve each boss's own source slow and independent disposal. Do not merely turn off the second boss.
- Recheck the complete roaming route test. Attacks may be restricted on stairs, in corridors, or near ledges; navigation must still reach the player rather than repeatedly attempting invalid setups.

## 5. Add phase two, then tune

Keep threshold transitions pending until a reward boundary. Opt Murray out of shared timing buffs and transition armor using a backwards-compatible hook/config path. Do not remove the common enrage helper's defaults for other bosses.

Implement standalone wall/floor-aware wave propagation with matching rendered and damaging crest data. If extending `groundWave.js`, default new behavior so Anchor Tenant and other callers retain their established semantics; cover those callers. Do not claim occlusion support by adding only a player line-of-sight damage check while the visible ring travels through walls.

Replace the instantaneous fountain flood with normal safe placement; update Murray-only expectations in Boss Rush tests. Measure health across standard, arena, Boss Rush, and Overtime; add a per-boss mode coefficient only if measurement supports it. Preserve payouts, schedules, and all other bosses' health values.

## 6. Required automated scenarios

Prefer behavioral tests in the existing Murray/integration test files. Small pure geometry tests are appropriate for the safety contracts. Avoid tests that only assert a function was called or restate config literals.

| ID | Scenario and required assertion |
| --- | --- |
| T01 | Frontal/rear/body/head hits: no Mop Guard reduction; weapon headshot semantics preserved; normal fire can kill without a slick or tank. |
| T02 | Move laterally during tracking, then after lock: direction and endpoint update only before lock. Locked geometry cannot rotate after launch. |
| T03 | Test min/max range and cornered endpoints: a permitted rush reaches its promised endpoint; invalid floor/overshoot rejects safely. |
| T04 | Drive real input through a dry sidestep with no sprint. Repeat under Murray slow, composed partner slow, empty stamina, and a movement-reducing loadout. It dodges or the planner lengthens/rejects safely. |
| T05 | Sweep player positions along warning boundaries and travel ticks. No damaging contact outside the drawn conservative envelope; no tunneling or hits through thin walls; one hit maximum across rush and skid. |
| T06 | Cross a slick between ticks: consume exactly one correct owner/floor slick, remove its slow, transition through bounded skid/down, and obtain the full configured stable opening. Ordinary walking and another-floor overlap do not trigger. |
| T07 | Pin a nearly expired slick at commitment; it survives the attempt. Abort, miss, owner death, and reset release the pin. Cap eviction cannot remove a pinned slick. |
| T08 | Lob target/outer boundary stay fixed from windup through impact. No early slow; no radius growth surprise; placement/cap/expiration/fallback obey real collision and floor support. |
| T09 | During down/get-up no Murray contact attack occurs. Recovery cannot be interrupted by another Murray ability, a tank break, or threshold transition. |
| T10 | Tank hits persist, map to actual rendered pose in upright/fallen states, and do not double count a pellet or blast. Tank local and down multipliers do not multiply. Rupture has no recursive tank damage or repeat stun. |
| T11 | Lethal tank shot, lethal rupture chunk, lethal ordinary shot, equipment, and environmental kill: each emits one kill/defeat, correct payout, voucher/key, and attribution under existing conventions. Killing inside a callback cannot mutate disposed state. |
| T12 | Cross half HP during rush, skid, down, and refill: queue phase once, finish earned opening, retain normal transition damage, and allow immediate death. Other bosses retain their configured enrage and armor. |
| T13 | Wave: real timed jump succeeds; grounded contact hurts once; revive grace works; closest eligible range has enough time; low ceiling rejects; wall/ledge/different-floor sectors neither render nor damage beyond blockers. |
| T14 | Sweep: back out with normal input during locked backswing and take no damage; staying inside takes exactly one hit; no pursuit through the windup. |
| T15 | Place existing bodies in one/both escape routes. Planner chooses a clear side or rejects. Insert a blocker before launch: visible safe abort. Spawn/backup/rescue placement never appears inside active reservations. |
| T16 | Murray/Kettle and Murray/Skylar critical abilities: conflict queues fairly; safe compatible actions proceed; releasing/killing either owner unblocks the queue; no global freeze or starvation. |
| T17 | Multi-boss slow aggregation: Murray slick plus Kettle/Scoops source takes the minimum. Murray death clears only his factor. Keep the existing integration assertion but create a deliberate slick for setup. |
| T18 | Spill Cleanup retains its benefits when Murray enters its area. Fountain still deals ordinary damage/slow and supports Closing Time; it no longer secretly forces a tank rupture. |
| T19 | Defeat, player death, Play again, debug discard, round skip, vanished actor, and mode switch from every busy state: no remaining hazards, pins, materials, callbacks, hooks, HUD notice, or reservations; cleanup is idempotent. |
| T20 | Save/load round replay retains boss booking/encore and run rules, resets transient encounter state and surface factors, and creates no stale attack/reservation. No save version bump without a real format change. |

Use real input/controller ticking for T04/T13/T14, not repeated teleports or manual Y overrides. Use controlled setup for geometry/lifecycle tests where it isolates the contract. Seed randomness only after map construction per repository guidance.

## 7. Required browser and human audits after implementation

Headless tests do not certify these. Build before previewing; one preview/browser at a time; stop it afterward. Use the existing debug tools in a debug-enabled preview and mark runs assisted as usual.

| Audit | Procedure | Acceptance evidence |
| --- | --- | --- |
| Readability | Record/view a full fight at normal camera/FOV, default and enlarged UI, dark Atrium, bright floor, and overlapping splatter. Repeat muted and with music. | Every move identifiable before its response deadline. Full boundaries visible; lock/skid/down distinguishable without color or text alone. Document ambiguous frames. |
| First encounter | At least five unfamiliar players if available, first fight without verbal coaching; ask what caused the fall and what they would do next. | Target at least four can explain the interaction by the second suitable setup and intentionally produce a slip by the third. Small sample is directional evidence, not statistical proof. |
| Input fairness | Keyboard and controller, no sprint, partial/empty stamina, hip-fire and release-from-ADS, jump near vaultable props. | Intended responses work consistently with the real controller. No auto-vault or camera effect invalidates a required jump. |
| Map safety | Hallway, start room, Food Court, Atrium fountain/benches, 3 m Service Corridor, parking, upstairs, escalators, ledges, door thresholds. | No unsupported rush, blocked obligatory flank, wall-crossing crest, unavoidable doorway pattern, or navigation deadlock. |
| Horde pressure | Standard first appearance with normal wave, Boss Rush round one with ambient crowd, Murray/Kettle and Murray/Skylar Overtime. | Players can identify and take a valid response. Failures explainable from visible threats; no surprise spawn seals the promised exit. |
| Reward quality | Observe dry miss, engineered slip, tank break, missed tank break, and using down time to reload/clear an add. | Slick bait visibly and materially improves opportunity. Small weakpoint aim is optional. Reward is not consumed mostly by turning or searching. |
| Performance | Compare representative encounter before/after using existing perf/debug tools. Repeat several fights/reset cycles. | No progressive object/material growth, unbounded sampling, per-frame geometry rebuild, or material draw-call regression without justification. Record measurements rather than inventing a budget. |

Human-readability acceptance cannot be silently replaced by the implementing agent declaring the design intuitive. If participants or controller hardware are unavailable, mark those audits unperformed and supply a reproducible scenario checklist.

## 8. Balance measurement sheet

For each row record actual max HP, mode/round, weapon and warranty/mods, points spent before fight, starting ammo, health, clear time, rounds fired, reloads, attempted/landed slick setups, dry misses, tank breaks, damage events, and abort frequency.

- Standard at first appearance: starter Staple Gun; an affordable hallway weapon; prepared upgraded weapon. The starter run is an underprepared stress case, not necessarily the duration target.
- Arena encounter: best available ordinary loadout within that arena's actual economy/access.
- Boss Rush round one: a loadout purchasable from the real 3,000-point start; an alternative affordable weapon; compare final spawned HP with the standard row.
- Overtime: Murray/Kettle and Murray/Skylar at their actual effective health rounds, with mode-appropriate equipment.
- High-damage control: a strong build can end the fight early. Do not insert a gate to force three cycles.

Run paired dry-dodge and deliberate-slick encounters with the same ordinary loadout. Slick use should cut ammunition expenditure or fight duration materially (seed target at least 25%), without making ordinary shots appear ineffective. Compare equal opportunities and include failed/aborted setups; do not report only a successful highlight. If results miss targets, adjust health, safe downtime, and placement usefulness before shortening reaction windows.

## 9. Commands and documentation

Run targeted files while iterating through the npm runner, including affected Janitor, Boss Rush, Closing Time, save, UI, and shared-wave tests. After shared actor/spawn/game-wiring changes, run the full suite once at completion, plus `npm run build`. Follow `CLAUDE.md` memory/concurrency rules; do not launch a bare broad `node --test`. Re-run only failing files while fixing failures. Run additional reports only where relevant; no economy/Closing Time simulation without the repository-required approval.

Update `docs/tests.md` for meaningful test coverage, `docs/folder-structure.md` for changed/new modules, and `docs/history.md` for the completed behavior. Update this plan's entry in `docs/open-ideas.md`; archive or label it implemented once the change actually ships. Preserve concurrent edits and line endings. Documentation-only handoff preparation itself requires no gameplay test run or build.

Final execution report must include changed files, implemented behavior, checks actually run and results, balance measurements, human/browser audits actually performed, and deviations/remaining risks. If a safety dependency or audit is incomplete, label the implementation partial; do not call a phase-one demo a completed rework.
