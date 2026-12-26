# Murray rework: execution handoff

Prepared 26 December 2026. Status: design and static audit; **not implemented or playtested**.

The user requested a substantial, readable, fair Murray rework and detailed specifications for another agent to execute. This package is the proposed implementation baseline. No runtime files were changed to prepare it.

## Read in this order

1. [Current implementation audit](audit.md): evidence, design problems, integration risks, and limits of the audit.
2. [Encounter specification](spec.md): intended behavior, state transitions, tuning seeds, presentation, and fairness contracts.
3. [Implementation and validation](implementation-validation.md): work sequence, ownership, automated cases, browser checks, and playtest acceptance.

**Core design:** Murray makes slicks, commits to a scrub rush, and falls when the player baits that rush through his own suds. Ordinary dodges earn short openings; engineered slips earn long, whole-body damage opportunities. The tank is an optional accuracy reward. Normal gunfire remains effective.

## Decisions to preserve

- Remove passive Mop Guard damage reduction and passive trail puddles.
- Use one authoritative attack state machine; bucket, rush, sweep, wave, and refill cannot run as unrelated timers.
- Freeze rush direction before launch and draw its complete dangerous footprint.
- Make the slick interaction deterministic, visible, and consumable.
- Preserve earned openings across the half-health transition.
- Use a separately telegraphed phase-two wave, never an automatic recovery punishment.
- Support the roaming mall, arena layouts, Boss Rush, Overtime partners, and existing reward/quest/save behavior.
- Separate mechanical requirements from provisional numbers. Tune numbers through measurement; do not trade away readability to hit a duration target.

## Execution scope

Implement the complete package in small stages. The phase-one prototype is a verification checkpoint, not the finished handoff. Stage six in the implementation document defines completion. If some validation cannot be performed, report it as unverified rather than passing it by inspection.

The source tree already contained extensive uncommitted work, including the earlier Murray rework and Boss Rush. The audit was against those working-tree files, with base HEAD `999ef91` on `main`; HEAD alone does not reproduce that snapshot. Re-read affected files before editing. Preserve unrelated work and follow the repository's worktree rules in [CLAUDE.md](../../CLAUDE.md). Do not roll back files to HEAD to obtain a clean starting point.

## Pasteable instruction for the execution agent

> Implement the Murray rework in `docs/murray-rework/`. Read its README, audit, specification, and implementation/validation document, plus repository instructions. Preserve unrelated working-tree changes. Build the spill → committed rush → slick slip → punish loop first, then complete presentation, phase two, mode integration, and the specified checks. Treat seed numbers as tunable; preserve the fairness contracts. Report changed files, measured results, remaining limitations, and any intentional deviations. Do not mark static inspection or headless tests as a human readability playtest.
