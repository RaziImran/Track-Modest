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

## Verified workspace snapshot (2026-12-01, AI-12 committed)

- Latest commit: `a944e80 feat(ai): AI-12 Nova Hub (§41.4)`
- AI-12 complete: /nova hub subcommand renders panel with Nova portrait thumbnail, bond level progress bar, streak, greeting, and action buttons (Chat, Play, Quests, Gift, Memories, Outfits, Diary). Pure service buildNovaHubData() returns hub data. buildPanel splits action buttons into rows of 5. i18n nova:hub.* keys added.
- Checks: typecheck clean (bot + shared), lint 0 errors on affected paths, full suite 1128 bot tests + 194 shared tests pass.
- PROGRESS.md: AI-10, AI-11, AI-12 ticked with commit hashes.
- DECISIONS.md: AI-10, AI-11, AI-12 entries added.
- Uncommitted: PROGRESS.md (AI-12 tick) and DECISIONS.md/CURRENT_HANDOFF.md (AI-12 entries).
- Fix-owned paths: apps/bot/src/modules/nova/service.ts, apps/bot/src/modules/nova/service.test.ts, apps/bot/src/modules/nova/commands/nova.ts, packages/shared/src/ui/panels.ts, packages/i18n/locales/en/nova.json.
- Do not push to origin without user approval.

## Next ready cards

- AI-12 committed — now ready: AI-13 (Rich replies, §41.5), AI-14 (§41.6), AI-15 (§41.8), AI-16 (§22.11).
- MOD-17 (dashboard appeals) remains BLOCKED: @modest/dashboard exports {}.
- All other AI cards (AI-13+), VOX, GAME, HD, PLAT not started.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
