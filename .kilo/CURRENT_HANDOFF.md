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

## Verified workspace snapshot (2026-12-01, PLAT-02 committed)

- Latest commit: `18bb372 feat(dashboard): PLAT-02 dashboard guild settings pages (§32.2)`
- PLAT-02 complete: 13 guild settings pages (overview, protection, automod, anti-raid, logging, reputation, nova, economy, community, tools, backups, analytics, settings-history) + guild layout + root redirect + `src/lib/permissions.ts` `checkGuildPermission()` util. Every page server-side permission checks via `checkGuildPermission(guildId)` returning 401/404 JSON.
- PLAT-01 complete: Next.js 16 App Router + Auth.js v4 Discord provider, sign-in page, guild listing with permission filtering, server-side permission re-checks on API routes, Redis-cached guild permissions (60s TTL). Pure guild logic in apps/dashboard/src/lib/guilds.ts with 8 unit tests (100% coverage).
- MOD-17 complete: Public appeal page (`/appeal/:guildId`) for banned users to submit appeals via Discord OAuth; staff appeals API routes (GET/POST /api/appeals, POST /api/appeals/:id/decision with unban); appeals review section on moderation page. Pure appeal logic with 22 unit tests (100% coverage on appeals.ts). i18n strings added.
- Checks: typecheck clean (all packages), lint clean on dashboard pages, dashboard tests 30/30 pass.
- PROGRESS.md: PLAT-02 ticked with commit hash `18bb372`. PLAT-01 ticked with `52d573b`. AI-10–AI-16 ALL ticked — ALL AI cards complete. MOD-17 ticked with `8d2c98a`.
- DECISIONS.md: PLAT-01 entry added; PLAT-02 entry added; MOD-17 updated from UNBLOCKED to DONE.
- Uncommitted: none (tracking updates to PROGRESS.md/DECISIONS.md pending commit).
- Fix-owned paths: apps/dashboard/src/app/guilds/[guildId]/* (15 new files), apps/dashboard/src/lib/permissions.ts.
- Do not push to origin without user approval.

## Next ready cards

- PLAT-03 Security controls (§33) — ready now (platform lane, any time)
- PLAT-04 Privacy policy, terms, retention jobs, `/forget-me`, `/my-data` (§34) — ready now (platform lane, any time)
- VOX, GAME, HD not started (need Phase 5/4/6 prerequisites)

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
