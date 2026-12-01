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

## Verified workspace snapshot (2026-12-01, PLAT-05 committed)

- Latest commit: `7fc96d7 feat(platform): PLAT-05 deployment, monitoring, backups (§36)`
- PLAT-05 complete: Docker Compose (Postgres 16 + Redis 7) with Caddy reverse proxy; Dockerfiles for bot/dashboard/game-server/voice/worker; GitHub Actions CI workflow; health endpoints (bot /healthz, dashboard /api/healthz, worker /healthz); prom-client metrics on bot index. Commit `7fc96d7`.
- PLAT-07 complete: premium tier foundation committed `791f3cc` + `1ddee73` (PROGRESS.md now ticked).
- PLAT-04 complete: `/forget-me`, `/my-data`, retention jobs, privacy/terms pages. Commit `eb020a8`.
- PLAT-03 complete: SSRF protection, Discord CDN-only validation, rate limiting, Zod validation, security headers. Commit `65a6954`.
- PLAT-02 complete: 13 guild settings pages + layout + permissions util. Commit `18bb372`.
- PLAT-01 complete: Next.js 16 App Router + Auth.js v4 Discord provider. Commit `52d573b`.
- MOD-17 complete: Dashboard appeals. Commit `8d2c98a`.
- Checks: typecheck clean (bot, dashboard, worker, shared), lint clean (warnings only), all tests pass (bot 1206/1206, dashboard 37/37, worker 18/18, shared all pass).
- PROGRESS.md: PLAT-01–PLAT-05, PLAT-07 ticked; PLAT-06, PLAT-08 unticked.
- DECISIONS.md: PLAT-01–PLAT-05 entries added; PLAT-05 entry added.
- Uncommitted: none — PROGRESS.md, DECISIONS.md updated but not yet committed.
- Fix-owned paths: apps/dashboard/src/app/api/healthz/route.ts, apps/worker/src/core/health.ts, apps/bot/src/core/health.ts, apps/bot/src/core/metrics.ts, apps/bot/src/index.ts, apps/worker/src/index.ts, docker/docker-compose.dev.yml, docker/docker-compose.yml, docker/Caddyfile, 5 Dockerfiles, .github/workflows/ci.yml.
- Do not push to origin without user approval.

## Next ready cards

- PLAT-06 Sharding readiness (§36.5) — ready now (platform lane, any time)
- PLAT-08 Accessibility & reduced motion (§39.9) — ready now (platform lane, any time)
- VOX, GAME, HD not started (need Phase 5/4/6 prerequisites)

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
