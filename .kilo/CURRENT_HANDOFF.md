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

## Verified workspace snapshot (2026-12-03, reconciled with git)

- Latest commit: `880271f fix: pre-existing working-tree fixes (type-only export, log level, cmd registration, locale fallback)`
- GAME-21 (Counting §43 G13) complete: commit `4d2bc4b` — 23/23 tests, service.ts 100% stmts / 96.96% branch
- GAME-01 (Shopkeeper §26) complete: commit `2f0b3fb` — 34/34 tests, service.ts 97.57% stmts / 85.29% branch
- GAME-06 (Gathering §27.5) + GAME-07 (Story adventure §27.6) complete: commits `1fd6a21` + `b7e3801`
- GAME-08 (Trading §27.7) complete: commits `4f0fdbb` + `35ff9fb`
- **GAME-15 (Five §43 G7) complete** — 40/40 tests, typecheck clean, lint 0 errors, 1683/1683 bot tests green
- All core, moderation, automod, security, logging, support, community, reputation, AI, economy, and platform Phases 0–3 complete per PROGRESS.md
- Checks: typecheck clean (13/13 packages), lint 0 errors (625 warnings only), bot tests pass except 2 pre-existing i18n test failures (commandDescriptions: unknown command returns "Run this command." not "", supportedLocales has "en-US" not "en")
- Do not push to origin without user approval.

## Next ready cards

- GAME-14 (Chess & Checkers §43 G6, Phase 4) — needs `chess.js` dep
- GAME-09 (Pet Pals §43 G1, Phase 4)
- GAME-10 (Farmstead §43 G2, Phase 4)
- GAME-20 (Server Pet §43 G12, Phase 4)
- GAME-18 (Last Standing §43 G10, Phase 4)
- GAME-22 (Typing Race §43 G14, Phase 4)
- GAME-24 (Nova's Arcade §43 G16, Phase 3) — AI done, needs UI
- GAME-11/12/13/16/17/19 (Phase 7) — later
- GAME-23 (Melody Guess) — blocked (needs voice)
- VOX-01–11 — blocked (needs voice spike T1.11)
- HD-01–22 — large feature, needs own project

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
