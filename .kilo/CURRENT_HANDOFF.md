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

## Verified workspace snapshot (2026-12-01, PLAT-04 committed)

- Latest commit: `eb020a8 feat(privacy): PLAT-04 privacy controls (§34)`
- PLAT-04 complete: `/forget-me` (confirm → delete user data across guilds, keep Cases/BanListEntries), `/my-data` (rate-limited 1/7d JSON export via DM), nightly retention worker jobs per §34.2 table, public privacy policy (`/privacy`) and terms (`/terms`) pages. `ctx.confirm` wired via `createConfirm()` in interactionRouter. `"privacy"` added to ModuleName. Commit `eb020a8`.
- PLAT-03 complete: SSRF protection (validateUrl, fetchSecure with 5s timeout + 2MB cap), Discord CDN-only validation, rate limiting (60 req/min/user) on all dashboard API routes, Zod input validation on POST bodies, security headers (CSP, X-Content-Type-Options, X-Frame-Options, HSTS, Referrer-Policy) + secure cookie rewrites in middleware. Commit `65a6954`.
- PLAT-02 complete: 13 guild settings pages + layout + permissions util. Commit `18bb372`.
- PLAT-01 complete: Next.js 16 App Router + Auth.js v4 Discord provider. Commit `52d573b`.
- MOD-17 complete: Dashboard appeals. Commit `8d2c98a`.
- Checks: typecheck clean (bot, dashboard, shared), lint clean (warnings only), all tests pass (bot 10/10 privacy, dashboard 37/37, shared 212/212).
- PROGRESS.md: PLAT-02 (`18bb372`), PLAT-03 (`65a6954`), PLAT-04 (`eb020a8`) ticked. PLAT-01 (`52d573b`), MOD-17 (`8d2c98a`), AI-10–AI-16 ALL ticked.
- DECISIONS.md: PLAT-01, PLAT-02, PLAT-03, PLAT-04 entries added.
- Uncommitted: tracking updates (PROGRESS.md, DECISIONS.md, CURRENT_HANDOFF.md) pending commit.
- Fix-owned paths: apps/dashboard/src/middleware.ts, apps/dashboard/src/app/api/*/route.ts, packages/shared/src/lib/{ssrf,cdn}.ts, apps/dashboard/src/lib/security.ts, apps/bot/src/modules/privacy/*, apps/worker/src/jobs/retention.ts, apps/dashboard/src/app/{privacy,terms}/page.tsx, packages/i18n/locales/en/privacy.json, packages/shared/src/types.ts, apps/bot/src/index.ts, apps/bot/src/core/interactionRouter.ts.
- Do not push to origin without user approval.

## Next ready cards

- PLAT-05 Deployment, backups, monitoring, alerts (§36) — ready now (platform lane, any time)
- PLAT-06 Sharding readiness (§36.5) — ready now
- PLAT-07 Premium tier (§37) — ready now
- PLAT-08 Accessibility & reduced motion (§39.9) — ready now
- VOX, GAME, HD not started (need Phase 5/4/6 prerequisites)

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
