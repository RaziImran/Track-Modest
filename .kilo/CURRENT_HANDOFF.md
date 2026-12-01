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

## Verified workspace snapshot (2026-12-01, MOD-17 committed)

- Latest commit: `8d2c98a feat(dashboard): MOD-17 dashboard appeals (§14.3)`
- MOD-17 complete: Public appeal page (`/appeal/:guildId`) for banned users to submit appeals via Discord OAuth; staff appeals API routes (GET/POST /api/appeals, POST /api/appeals/:id/decision with unban); appeals review section on moderation page. Pure appeal logic with 22 unit tests (100% coverage on appeals.ts). i18n strings added.
- PLAT-01 complete: Next.js 16 App Router + Auth.js v4 Discord provider, sign-in page, guild listing with permission filtering, server-side permission re-checks on API routes, Redis-cached guild permissions (60s TTL). Pure guild logic in apps/dashboard/src/lib/guilds.ts with 8 unit tests (100% coverage).
- Checks: typecheck clean (all 13 packages), lint 0 errors on affected paths, dashboard tests 8/8 pass, i18n tests 9/9 pass.
- PROGRESS.md: MOD-17 ticked with commit hash `8d2c98a`. AI-10–AI-16 ALL ticked — ALL AI cards complete. PLAT-01 ticked with commit hash `52d573b`.
- DECISIONS.md: PLAT-01 entry added; MOD-17 updated from UNBLOCKED to DONE.
- Uncommitted: none.
- Fix-owned paths: apps/dashboard/src/lib/appeals.ts, apps/dashboard/src/lib/appeals.test.ts, apps/dashboard/src/app/api/appeals/*, apps/dashboard/src/app/api/cases/*, apps/dashboard/src/app/appeal/*, apps/dashboard/src/app/moderation/page.tsx, apps/dashboard/vitest.config.ts, packages/i18n/locales/en/appeals.json, packages/i18n/locales/en/index.json.
- Do not push to origin without user approval.

## Next ready cards

- ALL AI cards (AI-10–AI-16) complete.
- PLAT-01 complete — MOD-17 complete (dashboard appeals).
- PLAT-02 (all dashboard pages) ready to start.
- VOX, GAME, HD not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
