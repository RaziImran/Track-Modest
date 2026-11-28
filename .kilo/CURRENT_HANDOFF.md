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

## Verified workspace snapshot (2026-11-28, COM-11 + SUP-08 + COM-12 complete)

- Latest commit: `2e0ce61 feat(webhooks): implement COM-12 Outgoing Webhooks`
- COM-11 previously committed as `7f8d899`; SUP-08 as `7f8d899`; SUP-06 as `47ddf2d`.
- COM-12: outgoing webhook module with /webhook add|remove|list|test, HMAC-SHA256 signing, 3-attempt exponential backoff retry (1s/4s/16s), OutgoingWebhook Prisma model, service.ts 100% coverage (24 tests), typecheck clean, lint 0 errors.
- Completed feature cards: COM-01–12, SUP-01–08, SUP-07.
- Remaining: COM-13 (backups, Backup model exists), COM-14 (analytics, DailyGuildStat exists), MOD-17 (blocked: @modest/dashboard exports {}), SUP-09 (needs AI layer).
- Fix-owned paths: apps/bot/src/modules/webhooks/ (7 files), packages/i18n/locales/en/webhooks.json, apps/bot/src/index.ts, packages/shared/src/types.ts, apps/bot/src/modules/settings/{schemas,service}.ts (committed as 2e0ce61).
- Do not push to origin without user approval.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
