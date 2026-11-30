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

## Verified workspace snapshot (2026-11-30, AI-05 + AI-06 committed)

- Latest commit: `454077a feat(ai): AI-05 Nova proactive behaviour + AI-06 bond/quests gamification (§22.7–22.8)`
- AI-05 complete: proactive.ts, proactive.test.ts committed. startProactive() ticks every 60s over proactive guilds, handling revival/milestone/de-escalation, gated by proactiveMaxPerDay. Returns { stop, tick }. Requires `pnpm --filter @modest/ai build` before bot tests that exercise generate() (dist/ is gitignored; turbo test has no build dependOn).
- AI-06 complete: gamification.ts, gamificationRepository.ts, gamification.test.ts committed; /bond, /quests in commands/nova.ts; i18n in nova.json.
- Checks: typecheck clean (bot + ai), lint 0 errors on nova, full suite 1053 tests pass, proactive.ts 97.64% stmts / 82.6% branch, gamification.ts 100% coverage.
- PROGRESS.md: AI-05 and AI-06 ticked with commit 454077a.
- DECISIONS.md: AI-05 entry added (build dependency, return type, globalThis.clearInterval, no new i18n).
- Uncommitted: none (CURRENT_HANDOFF.md and PROGRESS.md updated below).
- Fix-owned paths: apps/bot/src/modules/nova/ (all files), packages/ai/src/service.ts, packages/i18n/locales/en/nova.json, packages/shared/src/types.ts, apps/bot/src/index.ts.
- Do not push to origin without user approval.

## Next ready cards

- AI-07 (file & attachment understanding, §23), AI-08 (config assistant, §24.1) — independent of dashboard.
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
