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

## Verified workspace snapshot (2026-11-29, ECO-09 complete)

- Latest commit: `61e3b8b feat(ai): AI-01 shared AI layer with consent, budgets, circuit breaker`
- ECO-01 committed as `23e7ef1` + spec fix `886fb65`; COM-14 as `41b94d3`; COM-13 as `a281b58`; COM-12 as `2e0ce61`; COM-11/SUP-08 as `7f8d899`; SUP-06 as `47ddf2d`; ECO-03 as `30194b1`; ECO-04 as `004e584`; ECO-04 docs as `130802b`; COM-15 as `39c7efa`; ECO-05 as `bcd3d9c`; ECO-06 as `96d4d51`; ECO-07 as `b0d82c8`; ECO-08 as `3968526`; ECO-09 as `4840379`; ECO-10 as `74da021`; AI-01 as `61e3b8b`.
- ECO-01: economy module with /eco balance|daily|weekly|work, wallet/ledger per (guild,user), daily/weekly/work cooldowns, daily streak bonus, service.ts 92.06% coverage (22 tests), typecheck clean, lint 0 errors. Values aligned to spec §25.4 (daily 20h, weekly 1000, work 50-150, 1h work cooldown, streak cap 200).
- ECO-02: chat earnings MessageCreate event awards 1-3 coins per eligible XP message, sharing XP cooldown via xpRepository cooldown methods. Reuses addCoins from ECO-01 service layer.
- ECO-03: server shop (/eco shop|buy), /pay with tax, /inventory. purchaseItem validates coins/level/role, deducts coins, appends ledger, adds inventory item, optional role grant. service.ts 95.68% coverage (37 tests), typecheck clean, lint 0 errors. eslint config updated with `argsIgnorePattern: "^_"`.
- ECO-04: /pay blocked for accounts < 7 days old or rep < 0. Alt funneling: recipient from ≥3 senders each with <20 messages → mod-log case. Button press rate limit: max 5/s per user per panel (Redis sorted set), automation ≥10/s for 30s → 10-min cooldown + mod-log note. `getTotalCoinsInCirculation` for dashboard inflation monitoring. service.ts 93.68% coverage (49 tests), typecheck clean, lint 0 errors.
- COM-15: /friend add|list|remove|gift commands. Friend/Gift Prisma models + migration. Daily gift limit 3 per giver via Redis. computeRival returns closest competitor above user on XP leaderboard. Cross-server global game leaderboards opt-in. friends/service.ts 97.91% coverage (22 tests), typecheck clean, lint 0 errors.
- ECO-05: /seasonpass command to view progress and claim tier rewards. Season/SeasonProgress Prisma models + migration. 50 tiers per 6-week season. Season XP from quests/challenges/wins/helping/voice. seasonpass/service.ts 85.93% coverage (4 tests), typecheck clean, lint 0 errors.
- ECO-06: /collections badges|items commands. Badge collection with completion %. Item collections per game (fishing, cards, hollowdeep) with completion % and rewards at 25/50/75/100%. Badge grant API `badges.grant(g,u,idempotent)`. 20 badges in game-data/badges.json. collections/service.ts 97.22% coverage (21 tests), typecheck clean, lint 0 errors.
- ECO-07: /streaks view|claim commands. Daily/Nova/Quest streaks per (guild,user,type). Streak freeze: 1 auto per 7 days, cap 3 stored. Streak repair within 24h via 3 quests. Streak Prisma model + migration. streaks/service.ts 100% stmts/97.61% branch coverage (25 tests), typecheck clean, lint 0 errors.
- ECO-08: /reminders command. Opt-in DM reminders for daily reward ready, streak ending in 3h, crops ready. Max 1 reminder DM per day per user. Quiet hours default 22:00–08:00, configurable. Reminder Prisma model + migration. reminders/service.ts 100% stmts/branch/funcs/lines coverage (14 tests), typecheck clean, lint 0 errors.
- ECO-09: /guardrails command with subcommands view/dropodds/breakreminder/leaderboards/privacy. Drop odds shown on mystery crates (earned only), no fake scarcity, break reminder after 2 continuous hours of game interactions (user-disableable), leaderboard opt-out, all engagement DMs opt-in. GuardrailSettings Prisma model + migration. guardrails/service.ts 100% stmts/branch/funcs/lines coverage (21 tests), typecheck clean, lint 0 errors.
- Completed feature cards: COM-01–15, ECO-01–10, SUP-01–08, SUP-07, AI-01.
- Remaining: SUP-09 (/why explanations & Nova server knowledge — NOW UNBLOCKED by AI-01), MOD-17 (blocked: @modest/dashboard exports {}), AI-02–16, all VOX/GAME/HD/PLAT cards.
- Fix-owned paths: apps/bot/src/modules/economy/ (9 files), apps/bot/src/modules/friends/ (6 files), apps/bot/src/modules/seasonpass/ (6 files), apps/bot/src/modules/collections/ (6 files), apps/bot/src/modules/streaks/ (6 files), apps/bot/src/modules/reminders/ (6 files), apps/bot/src/modules/guardrails/ (6 files), packages/i18n/locales/en/{economy,friends,seasonpass,collections,streaks,reminders,guardrails}.json, packages/game-data/badges.json, eslint.config.cjs, apps/bot/src/index.ts, apps/bot/src/modules/settings/schemas.ts, apps/bot/src/modules/settings/service.ts, packages/shared/src/types.ts, packages/i18n/src/commandDescriptions.ts, packages/db/prisma/schema.prisma + 5 migrations.
- Do not push to origin without user approval.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
