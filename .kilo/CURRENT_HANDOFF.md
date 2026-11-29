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

## Verified workspace snapshot (2026-11-29, ECO-03 complete)

- Latest commit: `30194b1 feat(economy): ECO-03 server shop, /pay, inventory`
- ECO-01 committed as `23e7ef1` + spec fix `886fb65`; COM-14 as `41b94d3`; COM-13 as `a281b58`; COM-12 as `2e0ce61`; COM-11/SUP-08 as `7f8d899`; SUP-06 as `47ddf2d`; ECO-03 as `30194b1`.
- ECO-01: economy module with /eco balance|daily|weekly|work, wallet/ledger per (guild,user), daily/weekly/work cooldowns, daily streak bonus, service.ts 92.06% coverage (22 tests), typecheck clean, lint 0 errors. Values aligned to spec §25.4 (daily 20h, weekly 1000, work 50-150, 1h work cooldown, streak cap 200).
- ECO-02: chat earnings MessageCreate event awards 1-3 coins per eligible XP message, sharing XP cooldown via xpRepository cooldown methods. Reuses addCoins from ECO-01 service layer.
- ECO-03: server shop (/eco shop|buy), /pay with tax, /inventory. purchaseItem validates coins/level/role, deducts coins, appends ledger, adds inventory item, optional role grant. service.ts 95.68% coverage (37 tests), typecheck clean, lint 0 errors. eslint config updated with `argsIgnorePattern: "^_"`.
- Completed feature cards: COM-01–14, ECO-01–03, SUP-01–08, SUP-07.
- Remaining: ECO-04–10 (anti-abuse, season pass, collections, streaks, reminders, guardrails, profile/badges), COM-15 (depends on ECO-03), SUP-09 (needs AI layer), MOD-17 (blocked: @modest/dashboard exports {}), all VOX/GAME/HD/PLAT/AI cards.
- Fix-owned paths: apps/bot/src/modules/economy/ (9 files), packages/i18n/locales/en/economy.json, eslint.config.cjs, apps/bot/src/index.ts, apps/bot/src/modules/settings/schemas.ts (ECO-01: 23e7ef1, fix: 886fb65; ECO-02: 71d8229; ECO-03: 30194b1).
- Do not push to origin without user approval.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
