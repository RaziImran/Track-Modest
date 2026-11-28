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

## Verified workspace snapshot (2026-11-28, COM-11 + SUP-08 complete)

- Latest commit: `7f8d899 feat(socialfeeds,onboarding): implement COM-11 Social Feeds and SUP-08 Onboarding Tour`
- SUP-06 previously committed as `47ddf2d`; SUP-04/SUP-05 as `4e7b8ed`.
- COM-11: social feed module with /feed add|remove|list, BullMQ poll jobs (YouTube 10m, Twitch 3m, RSS 15m, Reddit 15m), lastItemId dedup, 5-feed guild limit, service.ts 99.13% coverage (27 tests).
- SUP-08: onboarding tour with /tour show|reset|skip, per-(guild,user) progress, 4-step tour (Hub→Profile→Nova→Games), Explorer badge + 100 coins, service.ts 100% coverage (9 tests).
- Prisma schema: OnboardingTour model added with composite @@id([guildId,userId]); client regenerated.
- ModuleName updated: added "socialfeeds" and "onboarding". Settings categories/labels added for both.
- Completed feature cards: COM-01–11, SUP-01–08, SUP-07. Remaining Phase 2: COM-12 (webhooks, subagent hit 429 — retry later), COM-13 (backups, Backup model exists), COM-14 (analytics, DailyGuildStat exists), MOD-17 (blocked: dashboard exports {}), SUP-09 (needs AI layer).
- Fix-owned paths: apps/bot/src/modules/socialfeeds/ (7 files), apps/bot/src/modules/onboarding/ (7 files), packages/i18n/locales/en/{onboarding,socialfeeds}.json, apps/bot/src/index.ts, packages/shared/src/types.ts, apps/bot/src/modules/settings/{schemas,service}.ts, packages/db/prisma/schema.prisma (committed as 7f8d899).
- Do not push to origin without user approval.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
