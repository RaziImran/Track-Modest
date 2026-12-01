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

## Verified workspace snapshot (2026-12-01, AI-10 committed)

- Latest commit: `6df96be feat(ai): AI-10 Nova character bible & persona files (§41.2)`
- AI-10 complete: five persona JSON files (friendly_guide default, sarcastic_gamer, wise_mentor, anime_mascot, pirate), pure service packages/ai/src/personas.ts (loadPersona/formatPersonaSystemPrompt/getRandomCatchphrase), Nova service.ts resolvePersona returns Persona | null, buildSystemPrompt accepts Persona | null, i18n nova:persona.names.*. Coverage: personas.ts 100% stmts / 100% branch.
- Checks: typecheck clean (bot + ai), lint 0 errors on affected paths, full suite 1113 bot tests + 38 ai tests pass.
- PROGRESS.md: AI-10 ticked with hash 6df96be.
- DECISIONS.md: AI-10 entry added.
- Uncommitted: none.
- Fix-owned paths: apps/bot/src/modules/nova/service.ts, apps/bot/src/modules/nova/service.test.ts, packages/ai/src/index.ts, packages/ai/src/personas.ts, packages/ai/src/personas.test.ts, packages/ai/src/personas/*.json, packages/i18n/locales/en/nova.json.
- Do not push to origin without user approval.

## Next ready cards

- AI-11 (Nova portraits & moods, §41.3) — independent of dashboard.
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.
- All other AI cards (AI-12+), VOX, GAME, HD, PLAT not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
