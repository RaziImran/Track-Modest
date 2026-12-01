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

## Verified workspace snapshot (2026-12-01, PLAT-01 committed)

- Latest commit: `52d573b feat(dashboard): PLAT-01 dashboard auth & permission checks (§32.1)`
- PLAT-01 complete: Next.js 16 App Router + Auth.js v4 Discord provider, sign-in page, guild listing with permission filtering, server-side permission re-checks on API routes, Redis-cached guild permissions (60s TTL). Pure guild logic in apps/dashboard/src/lib/guilds.ts with 8 unit tests (100% coverage).
- Checks: typecheck clean (all 13 packages), lint 0 errors on affected paths, dashboard tests 8/8 pass.
- PROGRESS.md: PLAT-01 ticked with commit hash `52d573b`. AI-10–AI-16 ALL ticked — ALL AI cards complete.
- DECISIONS.md: PLAT-01 entry added; MOD-17 updated from BLOCKED to UNBLOCKED by PLAT-01.
- Uncommitted: none (DECISIONS.md and PROGRESS.md updates pending docs commit).
- Fix-owned paths: apps/dashboard/package.json, apps/dashboard/tsconfig.json, apps/dashboard/next.config.ts, apps/dashboard/src/app/**/*, apps/dashboard/src/middleware.ts, apps/dashboard/src/lib/auth.ts, apps/dashboard/src/lib/guilds.ts, apps/dashboard/src/lib/guilds.test.ts.
- Do not push to origin without user approval.

## Next ready cards

- ALL AI cards (AI-10–AI-16) complete.
- PLAT-01 complete — unblocks MOD-17 (dashboard appeals) and PLAT-02 (all dashboard pages).
- PLAT-02 (all dashboard pages), MOD-17 (dashboard appeals) ready to start.
- VOX, GAME, HD not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
