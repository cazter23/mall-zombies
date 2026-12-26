# Murray rework: encounter specification

Status: proposed executable baseline. All durations, distances, colors, thresholds, and damage values are **prototype seeds**, stored in `src/config/`; behavioral contracts and acceptance criteria are requirements. Read [the audit](audit.md) before implementation.

## 1. Identity and player decisions

Murray is an overcommitted janitor who makes the mall slippery and cannot stop his own scrub rush. Players choose where to stand, which slick to exploit, when to leave the committed lane, and whether to spend an opening reloading, clearing nearby zombies, or attacking him.

The central loop is **spill → line up a rush through the spill → sidestep → Murray slips → punish**. A dry miss still provides an opening. Ordinary damage works throughout; there is no puzzle immunity, mandatory tank break, prescribed cycle count, or phase health gate. Powerful equipment can kill him before showing every move.

Remove passive Mop Guard and passive trail puddles. Replace automatic end-of-lunge waves and instant fountain-corner flooding. Preserve Murray's identity, uniform, mop, bucket, bleach tank, reward, schedule, Closing Time key, and normal death/payout infrastructure.

## 2. Authoritative state and scheduling

Behavior owns one `attackState`, elapsed/duration values, phase, cooldown deadlines, current committed plan, and a per-attack ID. Expose read-only presentation/debug data; rendering never changes gameplay state.

| State | Movement / targeting | Exit |
| --- | --- | --- |
| `approach` | Normal navigation; normal damage. | Choose one valid attack, pending phase shift, or safe reposition. |
| `bucketWindup` | Stand and lift bucket; fix landing point and full boundary at entry. | After preparation, launch lob. |
| `bucketFlight` | Murray remains in follow-through; landing target stays fixed. | On impact, create slick and enter short recovery. |
| `rushTrack` | Stand, brace mop, track at bounded turn rate; preview lane follows. | Validate plan and freeze at commitment. |
| `rushLocked` | Direction, length, footprint, and endpoint frozen. | Revalidate safety; launch or visibly abort. |
| `rushing` | Travel on committed segment; swept collision; one hit maximum. | Slick intersection → skid; endpoint/wall → dry recovery. |
| `skidding` | Decelerate on same marked segment, shoes flailing. | At bounded stop, enter fall/down sequence. |
| `down` | No attack or steering; whole-body vulnerability after visible fall. | End with distinct get-up animation. |
| `sweepWindup` / `sweeping` | Locked close-range arc, no pursuit during swing. | One strike check/sweep, then recovery. |
| `waveWindup` / `waveActive` | Stationary cast; one propagating phase-two wave. | Wait for wave expiration, then recovery. |
| `recovery` | No attack; distinct pose by cause. | Pending phase shift, refill if needed, otherwise approach. |
| `refill` | Stand, replace/repressurize tank; no damage resistance. | Tank ready; approach. |
| `phaseShift` | Cosmetic industrial-cleaner switch; normal incoming damage. | Phase two approach. |

Entrance, death, discard, player death, and reset override this machine. No attack begins during an entrance. Cooldowns count during active combat but being ready never bypasses a recovery or launches two attacks together. A live lob/wave blocks the next authored attack. Ambient enemies remain independent, subject to section 7.

Selection priority in approach: pending phase shift; ready close sweep if the player crowds him; available rush with a valid setup; bucket when no suitable usable slick exists or at longer range; standalone phase-two wave when valid; otherwise navigate. Re-evaluate invalid choices on a bounded retry interval, not unbounded expensive searches every tick. A ready wave must get a turn between setup cycles rather than starving behind repeated rushes. Rush can occur without a slick; never wait indefinitely for the player to solve a setup.

The first valid bucket/rush sequence gets extended preparation. Show its helpful setup during active gameplay, not inside invulnerable entrance staging. If the player moves away or shoots him down early, accept that outcome.

## 3. Bucket and slick rules

Seed values: windup 0.6 s; flight 0.8 s; follow-through 0.5 s; cooldown 5.5 s; range 3–14 m; normal radius 1.2 m, fallback minimum 0.7 m; lifetime 12 s; maximum 3 slicks; grounded speed factor 0.8. Bucket impact itself deals no damage. It requests repositioning and creates a resource.

- Fix a valid landing point at windup entry using modest prediction. It never chases the player after the boundary appears. Show the full outer boundary throughout preparation and flight; animate a separate filling disk and visible projectile arc.
- Require supported same-floor placement with physical clearance. Try a bounded smaller radius and a bounded set of nearby alternatives when blocked. Do not paint through a wall, over an edge, across floors, or cover the only usable exit. If none are valid, skip the lob and navigate.
- Deliberately place setup slicks within practical rush distance. Do not aim every spill at the player's distant future position if that makes the central loop unavailable.
- A slick is slippery for the grounded player, not damaging and not a forced player knockdown. Preserve normal jumping. Other zombies receive no new slip effect.
- A rush crossing a Murray-owned same-floor slick triggers once using swept segment/disk intersection, expanded for Murray's footprint. Walking across it does not knock him down. Player-created Popcorn Butter has its existing boss immunity; it does not become an undocumented unlimited substitute.
- At rush commitment, identify the first intersected slick and pin its lifetime through the planned encounter plus a short allowance. While pinned it cannot be evicted by the patch cap. On actual contact, consume it, remove its slow immediately, and begin skid. Release a pin on abort or miss.
- Consumed slicks visibly break into a harmless splash. Unconsumed slicks fade at expiration and remain functional until the actual slow boundary disappears. Show the true active radius throughout.
- Do not remove the player's Spill Cleanup incentive when Murray walks near it. This spec does not add automatic removal of Murray's slicks by that incentive. Preserve its existing benefit semantics. Environmental effects that remove a slick must also invalidate its pin and retain the dry-rush fallback.

## 4. Rush, skid, and openings

Seed values: tracking 0.6 s plus locked preparation 0.6 s; first teaching rush locked preparation 0.85 s; speed 9 m/s; eligible range 3–8 m; overshoot 1.5 m; travel cap 10 m; damage 30; maximum skid 0.45 s / 1.5 m; dry recovery 2 s; down sequence 4 s including fall/get-up. Cooldown 4.5 s after recovery; ordinary strafing must suffice.

At commitment, construct a collision-checked segment from Murray toward the player's committed position plus overshoot. Predict the first slick contact and resulting skid stop as well as the dry endpoint; validate supported body space and reachable shooting access from at least one escape side at the actual predicted stop. Reject a slick setup that would fall behind inaccessible clutter. The end marker covers the final skid as well as initial travel. Direction and maximum extent never change after commitment. Unexpected obstacles can shorten the motion, never extend it or steer it toward the player.

Draw the physical swept footprint, including mop reach and actor radius. A distinct outlined safe-exit area can supplement the lane during initial teaching. The solid lane border and a bucket clack mean “locked.” No dependence on differentiating two similar hues.

Test collision along movement between ticks, with walls clipping the segment before player damage. Never hit someone on the far side of a wall. The player can be hit at most once across rush and skid combined. The skid is still dangerous until the fall visibly begins. Stop active damage before showing `Slipped · attack`.

Dry miss: Murray remains overextended and cannot rotate toward the player during the useful opening. A wall stop receives the same dry recovery, no free long stun. Slick contact: consume the slick, decelerate inside the premarked envelope, fall sideways with the shoulder tank accessible, then struggle and get up. No contact damage during the down/get-up sequence. Do not teleport, auto-rotate, or reposition him during the opening to repair a bad prevalidated endpoint.

The 4 s down sequence seeds 0.25 s fall, 3.3 s stable exposure, 0.45 s get-up. Apply 2× whole-body damage only during stable exposure; communicate its end through get-up motion. Preserve enough total sequence time for turning back and firing, or reloading/clearing an add by choice. Do not extend it through repeat tank breaks.

## 5. Damage, tank, and health

Upright body hits receive 1× damage, with existing weapon headshot behavior preserved. No passive angular guard. Dry recovery uses normal damage; its benefit is safety and optional tank access. Stable down exposure uses 2× whole-body damage.

The tank is optional and physically attached to an upper shoulder/back mounting visible from the escape-side view during a dry recovery or sideways fall. Its shape should be appreciably larger than the current small canister. It cannot be shot through Murray's torso or walls. Use the same authored transform for render and hitbox; tank pose follows fall, get-up, and bone animation. Avoid a generous invisible hitbox extending beyond the prop.

Seed tank durability: 3% of spawned max HP; precision multiplier 1.25×; rupture damage nominally 8% of max HP. Tank damage persists through missed opportunities until it ruptures, then it needs a visible refill. It can be shot whenever physically visible and ready, including before a fall. A rupture does **not** independently create or extend a down state; the big knockdown belongs to the slick interaction.

Use the greater of tank precision and authored down exposure for Murray's local damage multiplier, not their product. Tank durability consumes direct precision-hit damage before the local down multiplier, so global weapon/exposure combinations do not instantly replenish/deplete it through feedback. Area effects damage Murray normally but do not count as precise tank hits merely because their blast overlaps the prop. The same projectile/pellet must not hit body and tank twice.

Mark tank ruptured before applying its damage chunk. Route that chunk through the established damage/death pathway, tagged so it does not count as another tank hit or amplify itself through Murray's own down multiplier. Existing external damage modifiers may still apply; record actual values in tuning. Preserve attribution from the triggering hit, including weapon where applicable. One rupture per refill. Refill is 1.2 s, occurs after the earned opening/phase shift at the next safe boundary, and does not reset unruptured durability. Never refill invisibly during attacks.

Keep fountain damage and slow working, but remove the special two-shock tank rupture shortcut. It would bypass the newly authored setup with little visual explanation. Closing Time still needs normal fountain kills and Murray's key; changing this shortcut does not change quest counting.

Start standard-mode health at 7× underlying zombie health. Aim for approximately 3–4 successful slick setups with an appropriate ordinary loadout and opportunistic fire. Duration hypotheses: roughly 30–50 s for a prepared standard encounter, 45–75 s for Boss Rush round one. These are targets to measure, not gates or certified outcomes. Poor equipment and the horde can extend them; overpowered equipment may shorten them substantially.

Boss Rush currently adds 2.8× and effective health rounds. Measure its result separately. If it misses the target, use a Murray-specific mode health coefficient with default 1 for other bosses; do not silently change all bosses or compensate by inflating tank bonuses. Report final spawned HP, rounds, loadout, clear time, rounds fired, and reloads. Do not change weapon stats to make this boss work.

## 6. Close sweep, phase two, and wave

Close sweep: seed windup 0.85 s, locked arc 100 degrees, reach 2 m including mop, damage 25, active sweep 0.25 s, recovery 1 s, cooldown 2.5 s. Show the arc early; freeze orientation for at least the final 0.45 s. No chasing during windup/strike. Backing out at normal movement speed must work. One hit per sweep. It protects his personal space without making proximity a surprise lethal event.

Crossing half health queues phase two. Finish any bucket flight, committed attack, dry recovery, or down/get-up reward already earned. The transition begins at an attack boundary, lasts 1 s, switches to industrial cleaner, and keeps normal incoming damage. Death cancels it; it never clamps health. Remove Murray's shared speed/windup enrage buffs and automatic phase armor while preserving those defaults for other bosses. Ensure the HUD still labels the transition accurately.

Phase two preserves rush lock time, down duration, damage values, and movement safety checks. It reduces bucket cooldown to 4.5 s, permits a fourth slick only where safe, and introduces a standalone Suds Wave. No untelegraphed fountain flood.

Wave seeds: 1.2 s preparation; start radius 0.75 m; max radius 7 m; speed 5 m/s; damaging crest width 0.45 m; clearance 0.4 m above local floor; damage 20; 1.2 s recovery after expiration; cooldown 10 s. Murray raises the mop **vertically**, foam gathers around his feet, and the wave launches on the audible slam. No wave while a lob is flying, a rush/down is active, or another overlapping critical partner attack is reserved.

Require enough room and headroom for a real jump; otherwise choose another move. From minimum permitted range, the moving player must have the configured reaction budget plus enough time to rise above clearance. Do not spawn a crest on a nearby player's feet. Check this with the real controller, including low ceilings and vault interference, not a forced Y position.

The wave propagates only over supported floor at its source height. Walls and nontraversable breaks stop radial sectors; a sector does not reappear beyond a blocker. Build the rendered clipped crest and collision from the same sampled propagation data. Keep crest width in world units, not a percentage of growing radius. Refine samples conservatively near narrow obstructions. No radial distance-only damage behind a wall. A player can leave its range or jump; a crouch/prone response is not required. A wave hits once and respects revive grace.

## 7. Fairness, crowds, and concurrent bosses

Fairness is evaluated using actual runtime movement stats, surface slow, body radius, headroom, nearby living bodies, and world collision. The expected response assumes standing hip-fire movement with no sprint; aiming/prone may require the player to release aim or stand. Do not assume the player has stamina, a movement perk, a particular gun, or access to a purchased room.

Require at least one traversable dodge corridor from the player's committed position out of the dangerous envelope, with a reaction allowance seeded at 0.2 s plus collision/acceleration margin. Simulate or conservatively bound the real controller's travel through slows; straight-line distance divided by nominal speed is insufficient. If the slow makes 0.6 s inadequate, lengthen the announced locked window before commitment, up to a configured limit, or reject the attack. Phase two cannot shorten this floor.

Check safety at commitment and again before launch. If a new actor blocks the sole escape route, Murray visibly loses his grip, cancels damage, and enters a short dry recovery. Do not remove/teleport the blocker or secretly home the attack. Once launched, ordinary enemies can still move; a reservation cannot promise absolute future freedom. Predict near-term body occupancy conservatively and reject marginal plans. Report remaining crowd limitations honestly.

Use short-lived, owner-scoped encounter reservations for the attack envelope, one validated escape corridor, and immediate exit space. Spawn selection, backup arrivals, and rescue relocations must not materialize bodies inside them. Expire them after the dangerous motion ends; killing/resetting the owner clears them immediately. Existing enemies are not frozen or made harmless. Blocked spawn attempts remain queued without spending quota or breaking rewards.

In Overtime, reserve critical movement demands before visibly committing a rush or wave. Evaluate conflicts with the partner's already committed charges, taser, flash, holds, or other area attacks. Two plans may coexist only if one real response path satisfies both; when uncertain, serialize the critical actions. Denied attacks wait in approach and retry, without restarting visible tells. Give pending owners bounded/fair ordering so neither boss can starve the other. Existing ordinary melee stays active but counts in safety prediction. The larger opening remains a tactical opportunity in the horde, not guaranteed global invulnerability.

This small coordination API is an integration requirement, not permission to rewrite every boss. Give existing behaviors opt-in request/release hooks with unchanged defaults when no Murray reservation exists. Cover Murray/Kettle and Murray/Skylar explicitly. If an existing forced-movement/vision attack cannot be coordinated reliably, postpone Murray's critical action until it ends.

## 8. Presentation and copy

Gameplay tells take priority over stage spotlights, splatter, and cosmetic particles. Keep boundary outlines legible over puddles and dark floors. Use geometry/animation in addition to color; avoid rapid flashing as the primary signal. Down exposure uses a steady warm rim and struggling pose. The tank has a steady ready glint, a visibly cracked rupture state, and a refill animation; it does not compete with a movement warning by pulsing faster.

Drive one boss-bar instruction from authoritative state. Suggested copy, all stored in config:

| Condition | Instruction |
| --- | --- |
| Approach / useful slick available | Lead his rush through suds |
| Tracking | Rush lining up |
| Locked | Rush committed · step aside |
| Dangerous skid | Skidding · keep clear |
| Stable down | Slipped · attack |
| Wave preparation / active | Suds wave · jump |
| Tank refill | Replacing bleach tank |

Use full-volume outer landing outlines, solid locked lanes, directional skid motion, and a visibly flattened body to communicate cause and result without text. Bucket, commitment, skid, fall, and wave sounds are distinct and spatially attributable. Test with music/effects competing and with audio muted. PA is supplementary, not required reaction information.

Proposed introductory PA: “Maintenance advisory” / “Murray's floor treatment also affects Murray. Lead his rush through the suds.” Phase two: “Industrial cleaning” / “Murray has changed detergents. Jump the approaching foam.” Defeat may retain existing copy. Follow `docs/voice.md`; no on-screen numeric multipliers or stat units in combat instructions. Death tip must describe the implemented loop. Update guide copy after final tuning using config-derived values where appropriate.

## 9. Lifecycle and implementation invariants

- Fixed 60 Hz gameplay owns timers and collision. Interpolated rendering reads state snapshots; no gameplay decisions on render time.
- Maintain one down-state clock. If reusing generic slip posing, explicitly synchronize its timers without accidentally invoking weapon slip immunity or a second generic recovery. Do not globally weaken boss slip resistance.
- Clear hooks, geometry/material ownership, live lob/wave, slicks, pinned references, pending damage callbacks, and reservations on defeat, player death, discard/debug skip, reset, mode change, or vanished actor. Disposal is idempotent and safe inside a damage callback.
- Keep `bossSpawn`, `bossPhase`, `bossDefeated`, kill credit, vouchers, stockroom reward queue, Closing Time keys, and dual boss HUD behavior working. Events announce facts once; presentation listeners never apply damage.
- Keep attack state transient. Existing round-replay saves retain schedule/encore behavior; no schema bump unless persistent shape actually changes.
- Bound slick count, wave samples, placement candidates, and collision queries. Reuse geometries/materials. Do not add moving puddles to nav/collider grids. Mark animated scene objects dynamic under the existing batching conventions.
