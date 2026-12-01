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

## Verified workspace snapshot (2026-12-01, AI-09 committed)

- Latest commit: `1320b1b feat(ai): AI-09 mod copilot (§24.2)`
- AI-07 complete: file-understanding.ts, ask-file command, i18n. Coverage: 99.61% stmts / 91.89% branch.
- AI-08 complete: config-assistant.ts, /assistant command with Apply/Cancel, i18n. Coverage: 96.77% stmts / 81.96% branch.
- AI-09 complete: copilot.ts (channel summary, user history, warning draft, case explanation), /copilot slash command (summarize/user/draft-warning/explain), deps.ts, index.ts with button handler, i18n in copilot.json. Added "copilot" to AIFeature and ModuleName types. Coverage: copilot.ts 100% stmts / 95.83% branch.
- Checks: typecheck clean (bot + ai), lint 0 errors on copilot, full suite 1113 tests pass.
- PROGRESS.md: AI-07, AI-08, AI-09 ticked.
- DECISIONS.md: AI-06, AI-07, AI-08, AI-09 entries added.
- Uncommitted: none.
- Fix-owned paths: apps/bot/src/modules/copilot/ (all files), apps/bot/src/index.ts, packages/ai/src/service.ts, packages/shared/src/types.ts, packages/i18n/locales/en/copilot.json, packages/i18n/locales/en/index.json.
- Do not push to origin without user approval.

## Next ready cards

- AI-10 (Nova character bible & persona files, §41.2) — independent of dashboard.
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.
- All other AI cards (AI-11+), VOX, GAME, HD, PLAT not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
