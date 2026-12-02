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

## Verified workspace snapshot (2026-12-01, GAME-05 & GAME-02 committed)

- Latest commit: `8087c7e feat(games): GAME-05 Rock-paper-scissors & GAME-02 Trivia (§27.4, §27.1)`
- GAME-05 (RPS) complete: /rps @opponent or vs bot; secret ephemeral picks + joint reveal; 60s expiry; 30 tests, 100% coverage. Commit `8087c7e`.
- GAME-02 (Trivia) complete: /trivia [category] [difficulty] [rounds]; 6-category question bank (120 questions); 20s timer; first correct=3pts, others=1pt; winner coins + event rep; 51 tests. Commit `8087c7e`.
- PLAT-06 complete: ShardingManager entry point. Commit `57cfba9`.
- PLAT-08 complete: Accessibility & reduced motion. Commit `da1fac3`.
- PLAT-05 complete: Docker, CI, health endpoints, metrics. Commit `7fc96d7`.
- PLAT-07 complete: premium tier foundation. Commit `791f3cc` + `1ddee73`.
- PLAT-04 complete: /forget-me, /my-data, retention jobs, privacy/terms pages. Commit `eb020a8`.
- PLAT-03 complete: SSRF protection, CDN validation, rate limiting, security headers. Commit `65a6954`.
- PLAT-02 complete: 13 guild settings pages. Commit `18bb372`.
- PLAT-01 complete: Next.js 16 + Auth.js v4. Commit `52d573b`.
- MOD-17 complete: Dashboard appeals. Commit `8d2c98a`.
- Checks: typecheck clean, lint 0 errors, all tests pass (bot 1290/1290, shared 248/248, dashboard 37/37, worker 18/18).
- PROGRESS.md: PLAT-01–08, GAME-02, GAME-05 ticked.
- DECISIONS.md: PLAT-01–08, GAME-02, GAME-05 entries added.
- Uncommitted: PROGRESS.md, DECISIONS.md, CURRENT_HANDOFF.md tracking updates pending commit.
- Do not push to origin without user approval.

## Next ready cards

- GAME-01 (Shopkeeper, §26) — needs Architect step (big-number type decision)
- GAME-03 (Hangman, word chain, anagram, §27.2) — ready
- GAME-04 (Tic-tac-toe & connect four, §27.3) — ready
- GAME-06 (Fishing, mining, foraging, crafting, §27.5) — ready
- GAME-07 (AI story adventure, §27.6) — ready (AI done)
- GAME-08 (Trading, §27.7) — ready
- VOX-01–11 — blocked (needs voice spike T1.11)
- HD-01–22 — large feature, needs own project

## New-chat resume checklist

1. Read this handoff, `AGENTS.md`, `PROGRESS.md`, `DECISIONS.md`, the master plan, and the current task card. Inspect git status and recent commits before editing.
2. Identify active goal/child sessions and changed-file ownership. Preserve any in-flight work; update the handoff with the verified current state.
3. Continue from the next dependency-ready task and keep the lead responsible for integration, checklist, gates, decisions, and commits.
4. Do not push to `origin` without user approval.
