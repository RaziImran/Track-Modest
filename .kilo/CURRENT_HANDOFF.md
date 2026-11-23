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

## Verified workspace snapshot (2026-11-24, SUP-07 complete)

- Latest commits: `c3215a1` implements COM-02 (auto-roles); `8565f22` ticks it. `e256b08` implemented SUP-07 + cards fix; `2c184e1` ticks it. COM-01 = `23d3d7c`/`34c607d`. REP-01–06 = `4b9f8fe`/`3707546`. MOD-20 = `f891dc5`/`e496983`.
- SUP-07 COMPLETE (thread-bound ✅ Solved flow). COM-02 COMPLETE (auto-roles on join/verification, §16.2): pure `autoroles.ts` (100% covered), dedicated GuildMemberAdd listener in community/index.ts covering bots, verification-gate re-grant on GuildMemberUpdate, `/autoroles` command, `autoroles.*` overrides.
- Gates verified this session: workspace `pnpm typecheck` 13/13 (exit 0); `pnpm --filter @modest/bot lint` exit 0 (warnings only); 348 bot tests pass; new pure modules (helpChannels.ts, autoroles.ts) 100% covered. Use `pnpm.cmd ...; $LASTEXITCODE` — PowerShell shows pnpm's stderr banner as a `RemoteException`, but the real exit code is what matters.
- Root-caused the earlier "Vitest/package-script failure": it was NOT tests — it was `pnpm typecheck` failing on `@modest/cards` (COM-01 used `@napi-rs/canvas` without declaring it). Fixed by pinning `@napi-rs/canvas@1.2.0` + `@types/node@22.10.0` and migrating `registerFont` → `GlobalFonts.registerFromPath`.
- Agent-restart note: the "five failed agent restarts" alert is the separate Gemini Code Assist extension's missing-license error (FatalAuthenticationError #3501), NOT a Kilo crash. Kilo board shows dead task-subagents as `state: unknown`; Agent Manager has no worktrees and one idle local session. No Kilo provider failure is active; `.kilo/kilo.jsonc` uses Auto Free (chat + subagents) + shared board; no paid model or billable key was added. Do not spend retries on the Gemini issue.
- Next: continue Phase 2 dependency-ready cards. In the T2.5 community bundle, COM-03 (Role menus, §16.3) is next but larger (button/select/reaction menus, modes, requirements, persistence). Alternatively SUP-01 (Tickets, §18.1). Reconcile dependencies before dispatching. Reserve a reviewer per ready change set; keep disjoint file ownership; stop dispatch on free-route 429s. Lead has been working directly (no subagents) to avoid free-route rate limits — continue that approach for tightly-coupled community-module cards.
- Working tree: clean after `2c184e1` except any new edits.

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
