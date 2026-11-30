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

## Verified workspace snapshot (2026-11-30, AI-07 + AI-08 committed)

- Latest commit: `bc39650 feat(ai): AI-07 file & attachment understanding + AI-08 config assistant (§23, §24.1)`
- AI-07 complete: `file-understanding.ts` (magic bytes, size/ext validation, untrusted wrapping, reply chunking), `file-understanding.test.ts` (26 tests), `commands/ask-file.ts` (`/ask-file` + context menu + modal), modified `nova/index.ts`, i18n in nova.json. Coverage: 99.61% stmts / 91.89% branch.
- AI-08 complete: `config-assistant.ts` (parse, validate, diff preview, apply), `config-assistant.test.ts` (18 tests), `commands/assistant.ts` (`/assistant` + Apply/Cancel buttons + Redis pending state), modified `config/index.ts`, i18n in config.json. Coverage: 96.77% stmts / 81.96% branch.
- Checks: typecheck clean (bot + ai), lint 0 errors on nova/config, full suite 1097 tests pass.
- PROGRESS.md: AI-07 and AI-08 ticked with commit bc39650.
- DECISIONS.md: AI-06, AI-07, AI-08 entries added (AI-06 was previously missing).
- Uncommitted: none.
- Fix-owned paths: apps/bot/src/modules/nova/ (all files), apps/bot/src/modules/config/ (all files), packages/i18n/locales/en/nova.json, packages/i18n/locales/en/config.json.
- Do not push to origin without user approval.

## Next ready cards

- AI-09 (mod copilot, §24.2) — independent of dashboard.
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.
- All other AI cards (AI-10+), VOX, GAME, HD, PLAT not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
