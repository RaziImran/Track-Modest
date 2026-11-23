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

## Last observed workspace snapshot (2026-11-23)

- Latest commit observed: `3707546` (`docs: tick REP-01–06 complete with commit 4b9f8fe`).
- Reputation module REP-01–06 fully implemented and committed: `4b9f8fe` (`feat(rep): reputation system (§20, REP-01–06)`). PROGRESS.md REP-01–06 ticked with hash `4b9f8fe`.
- Kilo project config `.kilo/kilo.jsonc` fixed: added top-level `"model": "kilo/kilo-auto/free"` (was missing, causing "No autocomplete model configured" + agent restart crashes). Config validated successfully.
- `.kilo/agents/team-lead.md` and `AGENTS.md` are modified (uncommitted). `.kilo/CURRENT_HANDOFF.md` is untracked.
- Remaining checklist: MOD-17 (blocked, dashboard exports `{}`). All SUP, COM, AI, VOX, ECO, GAME, HD, PLAT cards are unchecked.
- Next ready card per master plan Phase 2: COM-01 Welcome/goodbye with image cards (§16.1), COM-02 Auto-roles (§16.2), COM-03 Role menus (§16.3), COM-04 XP & levels (§16.4). SUP-07 Help channels with Solved flow (§20.2) connects to just-completed reputation `/solved`.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
