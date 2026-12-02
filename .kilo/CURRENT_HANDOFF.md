# Kilo Project Handoff

This file carries concise project state into a new Kilo chat. Update it at task boundaries; verify every status against the active session and workspace before acting.

## Persistent user preferences

- Continue the Track Modest project autonomously from `PROGRESS.md`; do not require the user to repeat the project brief after each task.
- Keep chat output concise: show the current task/status and report material results or blockers, not narrated reasoning.
- Use practical parallelism with the lead and independent child tasks, but enforce disjoint file ownership. Do not create busywork or leave workers idle. Stop dispatch on free-route rate limits; do not switch to a paid model or billable API key without user approval.
- Follow the task-card workflow, stack, safety requirements, checks, decisions, and commit rules in `AGENTS.md` and `docs/KILO_CODE_MASTER_PLAN.md`.

## Durable project sources

- Instructions: `AGENTS.md`
- Feature status: `PROGRESS.md`
- Decisions/blockers: `DECISIONS.md`
- Sequencing: `docs/KILO_CODE_MASTER_PLAN.md`
- Technical spec: `docs/BOT_DESIGN_SPEC.md` (read only the task card's specified line range)
- Lead orchestration: `.kilo/agents/team-lead.md`

## Verified workspace snapshot (2026-12-02, GAME-06 & GAME-07 committed)

- Latest commit: `3b1fae7 docs: GAME-01 architect step` (tree clean before new dispatch)
- GAME-06 (Gathering §27.5) + GAME-07 (story adventure §27.6) complete: gathering 59 tests service.ts 97.76% stmts; storyadventure 53 tests service.ts 97.5% stmts. Commit `1fd6a21` (feat) + `b7e3801` (docs).
- GAME-08 (Trading §27.7) complete: commits `4f0fdbb`+`35ff9fb`.
- GAME-01 architect step RESOLVED: goods=Float+suffix (§26.4), coins=BigInt. Commit `3b1fae7`.
- In flight (background implementers, disjoint files): GAME-21 counting (ses_dc7f89bb3ffemDqafL61n52jNz), GAME-01 shopkeeper (ses_dc7f89063ffe6jvKN5mdN72zTX). Lead wires their shared files on return.
- Checks (latest): typecheck clean, lint 0 errors, bot tests 1586/1586; game-data/shared/i18n typecheck clean.
- Do not push to origin without user approval.

## Next ready cards

- GAME-21 (Counting §43 G13) — IN FLIGHT
- GAME-01 (Shopkeeper §26) — IN FLIGHT (architect step done)
- GAME-24 (Nova's Arcade §43 G16, Phase 3) — likely ready (AI done)
- GAME-09–20, 22 (catalogue §43) — later phases (4/6/7); check prereqs per master plan
- GAME-23 (Melody Guess) — blocked (needs voice)
- VOX-01–11 — blocked (needs voice spike T1.11)
- HD-01–22 — large feature, needs own project

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
