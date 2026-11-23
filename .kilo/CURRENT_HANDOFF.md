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

## Verified workspace snapshot (2026-11-24, COM-03 complete)

- Latest commits: COM-03 pending commit; COM-02 = `c3215a1`/`8565f22`; SUP-07 = `e256b08`/`2c184e1`; COM-01 = `23d3d7c`/`34c607d`; REP-01–06 = `4b9f8fe`/`3707546`; MOD-20 = `f891dc5`/`e496983`.
- COM-03 COMPLETE (role menus, §16.3): pure `rolemenu.ts` (checkRoleSafety, validateRoleMenu, computeRoleTransition, checkRequirements, encode/decodeCustomId) 100% covered with 46 tests; `RoleMenu` Prisma model exists (schema.prisma:317-327); repository methods (createRoleMenu, getRoleMenu, getRoleMenusByGuild, updateRoleMenuMessageId, deleteRoleMenu); `/rolemenu create|list|remove` command with modal builder; button/select interaction handlers in `community/index.ts` with `rm:<menuId>:<roleId>` customId; dangerous-permission check at creation time; toggle/unique/add-only modes; per-option requirements (min level/rep/role) enforced; persistent buttons via messageId+DB lookup.
- COM-02 COMPLETE (auto-roles, §16.2): pure `autoroles.ts` (100% covered), dedicated GuildMemberAdd listener covering bots, verification-gate re-grant on GuildMemberUpdate, `/autoroles` command, `autoroles.*` overrides.
- Gates verified this session: workspace `pnpm typecheck` 13/13 (exit 0); `pnpm --filter @modest/bot lint` exit 0 (warnings only); 394 bot tests pass (46 new rolemenu tests); rolemenu.ts coverage 96.47% stmts / 93.33% branches / 100% functions.
- Next: COM-04 (XP & levels, voice XP, multipliers, level roles, `/rank`, leaderboards, §16.4) or SUP-01 (Tickets, §18.1) per Phase 2 dependency order.
- Working tree has COM-03 changes staged for commit; do not push to `origin` without user approval.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
