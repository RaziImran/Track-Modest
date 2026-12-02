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

## Verified workspace snapshot (2026-12-02, GAME-08 committed)

- Latest commit: `35ff9fb docs: tick GAME-08 complete`
- GAME-08 (Trading §27.7) complete: /trade synced ephemeral window, lock+confirm, atomic execution, per-side TradeLog; 67 tests, service.ts 97.93% stmts. Commits `4f0fdbb` (feat) + `35ff9fb` (docs).
- In flight (background implementers, disjoint files): GAME-06 gathering (ses_dc82b1536ffeJs4qywzmURoJ8D), GAME-07 story adventure (ses_dc82b0b28ffeYLMtxOIMUXinEz). Lead must wire their shared files (index.ts imports, ModuleName, i18n index, game-data index) on return.
- Prior commits: GAME-02/03/04/05 (`8087c7e`,`419e60c`), PLAT-01–08, MOD-17 all complete.
- Checks (GAME-08 baseline): typecheck clean, lint 0 errors, bot tests 1474/1474.
- Do not push to origin without user approval.

## Next ready cards

- GAME-06 (Gathering §27.5) — IN FLIGHT
- GAME-07 (AI story adventure §27.6) — IN FLIGHT
- GAME-01 (Shopkeeper §26) — needs Architect step (big-number type)
- GAME-09–24 (catalogue games §43) — various prerequisites
- VOX-01–11 — blocked (needs voice spike T1.11)
- HD-01–22 — large feature, needs own project

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
