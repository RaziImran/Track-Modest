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

## Verified workspace snapshot (2026-12-01, AI-14 committed)

- Latest commit: `56025b6 feat(ai): AI-14 Nova interaction features (§41.6)`
- AI-14 complete: pure service functions for gifts (max 3/day via Redis), milestones (levels 3/5/7/9 with badges), outfits (default/winter/gold star), daily check-in (memory-aware + quests), fun commands (riddle/fortune/rate/story/would-you-rather/20q/roast via generate()); discord.js glue in nova.ts (/nova subcommands) and index.ts (MessageCreate daily check-in); i18n keys nova:fun.*, nova:gift.*, nova:daily.*, nova:milestone.*, nova:outfit.*.
- Checks: typecheck clean (bot), lint 0 errors on affected paths, 154 nova module tests pass, service.ts coverage 96.81% stmts / 85.84% branches / 100% funcs (≥80%).
- PROGRESS.md: AI-10–AI-14 ticked with commit hashes.
- DECISIONS.md: AI-10–AI-14 entries added.
- Uncommitted: none.
- Fix-owned paths: apps/bot/src/modules/nova/service.ts, apps/bot/src/modules/nova/service.test.ts, apps/bot/src/modules/nova/commands/nova.ts, apps/bot/src/modules/nova/index.ts, packages/i18n/locales/en/nova.json.
- Do not push to origin without user approval.

## Next ready cards

- AI-14 committed — now ready: AI-15 (Wellbeing & safety guardrails, §41.8), AI-16 (Prompt-injection test suite, §22.11).
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.
- All other AI cards (AI-15+), VOX, GAME, HD, PLAT not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
