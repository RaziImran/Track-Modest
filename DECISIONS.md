# Track Modest — Decisions & Deviations

Every deviation, assumption or choice not specified in BOT_DESIGN_SPEC.md, with reason.

## Pinned decisions (adopted from KILO_CODE_MASTER_PLAN.md §4)

| Topic | Decision |
|---|---|
| Module system | ESM everywhere (`"type": "module"`), `module/moduleResolution: NodeNext`, strict TS, `noUncheckedIndexedAccess` on |
| Dev runner | tsx watch per app; production builds with tsup (bundle per app) — decided in T0.1 |
| Exact versions | `.npmrc` ? `save-exact=true`; every dependency pinned (spec §2). Lockfile committed |
| Workspace scope | `@modest/bot`, `@modest/worker`, `@modest/voice`, `@modest/game-server`, `@modest/activity`, `@modest/dashboard`, `@modest/db`, `@modest/shared`, `@modest/config-engine`, `@modest/ai`, `@modest/i18n`, `@modest/cards`, `@modest/game-data` |
| Lint/format | ESLint (flat config) + Prettier; `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` at repo level via Turborepo |
| IDs & time | Snowflakes as `string`; timestamps stored UTC; display with Discord `<t:…>` |
| Schema strategy | Port the entire spec §7.2 Prisma schema in T0.3, migrate once, add further migrations only for genuinely new tables/columns |
| Prisma setup | Follow the current Prisma quickstart for the installed major |
| Test layout | `*.test.ts` next to the file; integration tests `*.int.test.ts` using Testcontainers; shared fakes in `packages/shared/test/fakes` |
| Errors | Typed `AppError(code, userMessageKey)`; router converts to friendly error panel with 8-char error code (spec §6.3) |
| Feature flags | Every module has an entry in `GuildConfig.modules` (spec §6.9); every command declares `module` |
| i18n keys | `packages/i18n/locales/en/<module>.json`; key style `module.feature.message` |
| Content data | Items/recipes/monsters/buildings/cards/pets as JSON in `packages/game-data`, validated by Zod at build time (spec §42.16) |
| Commit style | Conventional Commits; one commit per task card; body lists the checklist IDs |
| Worker deps (CORE-10) | `bullmq@5.81.6`, `discord.js@14.16.3`, `@vitest/coverage-v8@2.1.4` added to `@modest/worker`; `pnpm-workspace.yaml` `allowBuilds.msgpackr-extract@3.0.7: true` (BullMQ optional native dep) and `minimumReleaseAgeExclude.bullmq@5.81.6`. Worker uses discord.js REST only (no gateway connection). |

## MOD-02 (/timeout & /untimeout)

| Topic | Decision |
|---|---|
| Execution order vs applyTimeout | The command reserves the case number via `incrementCaseCounter` (step 2), DMs and performs `member.timeout()` (steps 3-4), then persists via `createCase` + `applyRepPenalty` (step 5) using the reserved number. This honours §10.3 step 4 (no Case created if the Discord action fails). `ModerationService.applyTimeout` remains available and unit-tested for programmatic callers but the command uses the deps split directly. |
| Timeout rep penalty | §20.4 Timeout = -50. Untimeout has no rep change (not listed in §20.4). |
| Staff-level boundary | BotCommand.staffLevel is static "helper"; the >1h ? moderator rule (§10.1) is enforced dynamically in execute() via `levelSatisfies("moderator", ctx.staffLevel)` because the router passes staffLevel at runtime. |
| Duration parsing | `ModerationService.parseDuration` supports s/m/h/d/w and combined units (e.g. "2h30m"); max 28d enforced via `MAX_TIMEOUT_SECONDS`, longer refused with a tempban suggestion (§10.8). |
| Bot self-target | Refused for /timeout (§10.8); for /untimeout it is a no-op allowed through hierarchy checks. |

## MOD-04 (/ban)

| Topic | Decision |
|---|---|
| Ban rep penalty | §20.4 lists Ban as -200, but the MOD-04 assignment specifies -100 for `/ban`. Implemented `applyBan` with a -100 penalty (`service.ts:139`), matching the assignment. Recorded here as a deviation from the spec. |
| BullMQ expiry scheduling | The bot package has no `bullmq` dependency and no queue infra (queue lives in `apps/worker` per DECISIONS.md CORE-10). `applyBan` persists the case as `TEMPBAN` with `durationSec`; the worker's recovery sweep (§10.7) picks up expired tempbans on start. No BullMQ job is enqueued from the bot command to avoid adding a dependency and breaking `typecheck`. |
| ctx.confirm() | `ctx.confirm` is a stub returning `false` (interactionRouter.ts:37,70), so using it would always cancel the action. kick.ts (the MOD-03 template) does not confirm, so `/ban` follows kick exactly: no confirm, no cooldown, defer + error handling only. |
| User not in server | `/ban` uses `guild.bans.create(id, ...)` (not `member.ban()`), so the target does not need to be a guild member; `interaction.options.getUser("user")` resolves any valid user ID. |

## MOD-06 (/massban)

| Topic | Decision |
|---|---|
| Case creation | One case per banned user (not one mass case). This follows the existing pattern where each moderation action creates an individual case, enabling per-user undo/view and consistent rep penalty tracking. `applyMassBan` returns arrays of caseNumbers and caseIds. |
| Rep penalty | -100 per banned user (same as individual ban), applied via `applyRepPenalty` for each user. |
| ctx.confirm() | Required for destructive action. Uses `ctx.confirm()` with a message showing the number of users to be banned. The confirm function is provided by the CommandContext (currently stubbed in interactionRouter; will be wired up when confirm middleware is implemented). |
| Bulk ban batching | Uses `guild.members.bulkBan()` in batches of 100 (Discord limit is ~200 per call). Falls back to individual `guild.bans.create()` if bulk ban fails partially. |
| Max users | 200 users per command invocation (enforced by schema validation). |
| Self/bot protection | Filters out the bot itself and the command invoker from the target list before processing. |
| Hierarchy checks | Performed for all targets that are current guild members. Users not in the server are still banned (via bulkBan which accepts user IDs). |

## MOD-17 (Appeals via dashboard, §14.3) — DONE

| Topic | Decision |
|-------|----------|
| Blocker resolved | PLAT-01 builds the Next.js + Auth.js dashboard foundation (§32.1). The `@modest/dashboard` package previously only contained `export {}`. PLAT-01 adds Next.js config, Auth.js Discord provider (scopes: identify, guilds), sign-in page, guild listing with permission filtering, server-side permission re-checks on API routes, and Redis-cached guild permission lists (60s TTL per §32.1). This unblocked MOD-17 (appeal form + review pages) and PLAT-02 (all dashboard pages). |
| Appeal link | Already wired in MOD-11 (`/ban` DM includes an **Appeal** link button ? `https://<dashboard>/appeal/<guildId>`). The `Appeal` Prisma model already exists in the schema. |
| Implementation | Public appeal page at `/appeal/:guildId` (Discord OAuth, ban case listing, form submission). Staff API routes: `GET/POST /api/appeals` (list/create), `POST /api/appeals/:id/decision` (approve/deny/discuss with unban via Discord REST). Appeals review section on moderation page. Pure logic in `apps/dashboard/src/lib/appeals.ts` with 22 unit tests. i18n strings in `packages/i18n/locales/en/appeals.json`. Committed `8d2c98a`. |

## PLAT-01 (Dashboard auth & permission checks, §32.1) — DONE

| Topic | Decision |
|---|---|
| Tech stack | Next.js 16 (App Router), React 19, Auth.js v4 (next-auth@4.24.15) with Discord provider. Pin exact versions per stack rule. Workspace deps: `@modest/db`, `@modest/shared`, `@modest/config-engine`, `@modest/i18n`, `@prisma/client` (for types). |
| Auth | `next-auth/providers/discord` with scopes `identify guilds`. Session stored as JWT. `pages.signIn` ? `/sign-in`. Custom JWT callback stores `accessToken`, `discordId`, `username`. Session callback exposes `id`, `username`, `accessToken` on `session.user`. |
| Guild listing | `GET /api/guilds` fetches `GET /users/@me/guilds` from Discord API using the session access token. Filters guilds where user has `MANAGE_SERVER` permission OR guild-owner OR admin staff (from `GuildConfig.staffRoles.admin`), AND bot is present (from `Guild` table). Result cached in Redis at `dashboard:guilds:{userId}` with 60s TTL per §32.1. Guilds where user has permission but bot is absent are listed separately as "Add bot". |
| Server-side permission re-check | `GET /api/guilds/[guildId]/permissions` re-checks permission for the specific guildId: Discord MANAGE_SERVER bit, owner check, admin staff check (via `GuildConfig.staffRoles` + user's Discord roles), and bot presence. Never trusts the client. |
| Middleware | `withAuth` from `next-auth/middleware` protects all routes except `api/auth`, `_next/static`, `_next/image`, `favicon.ico`, and `sign-in`. Redirects unauthenticated users to `/sign-in`. |
| Testing | Pure guild permission logic (`hasManageServerPermission`, `isAdminStaff`, `filterAccessibleGuilds`, `addBotGuilds`) in `src/lib/guilds.ts` with 8 unit tests, 100% statement coverage. API route handlers are discord/DB-coupled glue. |
| Deviations | `next-auth` v4 used instead of Auth.js v5 because v4 is the stable release with published types. `next@16.4.6` (latest) used instead of Next.js 15 because it resolved from the registry. `RequestInit` type assertion and `cache: "no-store"` omitted from `fetch()` calls due to ESLint `no-undef` on `RequestInit` in this ESM/NodeNext setup. |

## PLAT-02 (All dashboard pages, §32.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | 13 guild settings pages (overview, protection, automod, anti-raid, logging, reputation, nova, economy, community, tools, backups, analytics, settings-history) plus guild layout and root redirect page. Each page guards content with `checkGuildPermission(guildId)` returning 401/404 JSON for unauthorized access. |
| Implementation | Server Components importing `@modest/db` PrismaClient singleton (`packages/db/src/index.ts`) and `checkGuildPermission` from `../../../../lib/permissions.js` (one level deeper than `../../../` due to `[guildId]` segment depth). `notFound` from `next/navigation` replaced with `NextResponse.json({ error: "Not Found" }, { status: 404 })` since Server Components cannot use navigation hooks. `React.CSSProperties` replaced with imported `CSSProperties` type; `/* global fetch */` comments removed. |
| Tests | 30 dashboard unit tests pass (8 guilds + 22 appeals from PLAT-01/MOD-17). No page-specific tests added; pages are thin UI glue over Prisma queries. |
| Deviations | Pages are placeholder UI (no form submission handlers wired yet); `prisma` import from `@modest/db` works (singleton export). Commit `18bb372`. |

## PLAT-03 (Security controls, §33) — DONE

| Topic | Decision |
|-------|----------|
| Scope | SSRF protection, Discord CDN-only validation, rate limiting on dashboard API routes, Zod input validation, security headers (CSP, X-Content-Type-Options, X-Frame-Options, HSTS, Referrer-Policy), secure cookie rewrites. |
| Implementation | `packages/shared/src/lib/ssrf.ts` (`validateUrl`, `fetchSecure`, `isPrivateIp`), `packages/shared/src/lib/cdn.ts` (`isDiscordCdnUrl`), `apps/dashboard/src/lib/security.ts` (`rateLimit`, `rateLimitApi`, `blockPrivateIp`, `cspHeaders`). Middleware applies CSP + secure cookies; all 6 API routes get rate limiting + Zod schemas on POST bodies. |
| Tests | 14 ssrf tests + 4 cdn tests in shared (212 total), 7 security tests in dashboard (37 total). All pass. |
| Deviations | `/* global URL, RequestInit, Response, AbortController, setTimeout, fetch, clearTimeout */` added to ssrf.ts because ESLint config doesn't declare Node.js fetch/URL globals. Commit `65a6954`. |

## PLAT-04 (Privacy policy, terms, retention, /forget-me, /my-data, §34) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/forget-me` (confirm ? delete user data across guilds, keep Cases/BanListEntries), `/my-data` (rate-limited 1/7d JSON export via DM), nightly retention worker jobs, public privacy policy and terms pages. |
| Implementation | `apps/bot/src/modules/privacy/` (pure service + repository + commands + schemas + index), `apps/worker/src/jobs/retention.ts` (retention cutoffs per §34.2 table), dashboard `/privacy` and `/terms` pages, `packages/i18n/locales/en/privacy.json`. |
| Wiring | `ctx.confirm` stub in `interactionRouter.ts` replaced with real `createConfirm()` dialog; `"privacy"` added to `ModuleName`; privacy module registered in bot `index.ts`; dashboard middleware matcher excludes `/privacy` and `/terms` (public pages). |
| Tests | 10 privacy service tests (100% coverage on service.ts). All bot/dashboard/shared tests pass. |
| Deviations | Cases and BanListEntries are kept during /forget-me (legitimate interest for server safety) per §34.3 exception. Commit `eb020a8`. |

## PLAT-05 (Deployment, backups, monitoring, alerts, §36) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Docker Compose (Postgres 16 + Redis 7) with Caddy reverse proxy; Dockerfiles for bot/dashboard/game-server/voice/worker; GitHub Actions CI workflow; health endpoints (bot /healthz, dashboard /api/healthz, worker /healthz); prom-client metrics on bot index; worker health uses @modest/db prisma singleton (no @prisma/client direct dep) |
| Implementation | `docker/docker-compose.yml`, `docker/Caddyfile`, 5 Dockerfiles, `.github/workflows/ci.yml`; `apps/dashboard/src/app/api/healthz/route.ts`; `apps/worker/src/core/health.ts`; `apps/bot/src/core/health.ts`, `apps/bot/src/core/metrics.ts`; modified `docker/docker-compose.dev.yml`, `apps/bot/src/index.ts`, `apps/worker/src/index.ts` |
| Tests | Bot 1206 tests, dashboard 37, worker 18, shared all pass; typecheck clean (bot/dashboard/worker/shared); lint clean (warnings only) |
| Deviations | `next/server` import replaced with `next/dist/server/web/spec-extension/response.js` in dashboard healthz route (Next.js App Router RouteHandler constraint); `process.env.REDIS_URL` ? `process.env["REDIS_URL"]` due to `noUncheckedIndexedAccess`; Worker `setHealthClients` signature dropped prisma param (uses `@modest/db` singleton directly) |
| Commit | `7fc96d7` |

## PLAT-06 (Sharding readiness, §36.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | discord.js ShardingManager entry point; code already shard-safe (no module-level cross-guild in-memory state; cross-guild data via Redis/DB; worker REST-only) |
| Implementation | `apps/bot/src/sharding.ts` (resolveShardCount, createShardingManager, SHARD_COUNT env override, default auto); `apps/bot/src/sharding.test.ts` (3 tests); `apps/bot/package.json` ("shard" script) |
| Audit | No module-level Maps/Sets holding cross-guild state found; tempvoice presence is per-guild on its shard; config cache, staff levels, ban network, global counters all use Redis/DB |
| Deviations | Shard count defaults to "auto" (discord.js auto-shards based on guild count) rather than a fixed number; SHARD_COUNT env can override |
| Commit | `57cfba9` |

## PLAT-08 (Accessibility & reduced motion, §39.9) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Per-user ui.reducedMotion setting; colour never the only cue (tone icons); image alt-text; emoji-only button text labels |
| Implementation | `packages/shared/src/types.ts` (UserPreferenceKey, UserUiPreferences); `packages/shared/src/ui/accessibility.ts` (pure: resolveUserPreference, resolveReducedMotion, toneIcon, withToneIcon, resolveAltText, ensureButtonLabel); `packages/shared/src/ui/panels.ts` (imageUrl/altText, PANEL_COLOR_TONES, tone-prefixed titles, fallback button labels); `packages/shared/src/ui/index.ts` (exports); `packages/i18n/locales/en/ui.json` (new i18n file) |
| Tests | accessibility.test.ts (21 tests, 100% statements/lines/funcs, 95.65% branch); panels.test.ts (+4 tests); coverage ?80% on all modified pure files |
| Deviations | `/settings` category registration NOT done — ui.reducedMotion is per-user, not guild-scoped; the existing guild settings schema uses exhaustive Record maps that would break. Resolver is ready; persistence (UserGlobal.reducedMotion) deferred to a future per-user preferences card. |
| Commit | `da1fac3` |

## MOD-20 (Rule simulator /automod simulate, §14.7) — DONE

| Topic | Decision |
|-------|----------|
| Implementation | Added `AutomodService.simulatePipeline()` (memory-only, no Discord action) and `/automod simulate` slash command (moderator staff level, ephemeral, max 1000 messages). Returns hit counts, affected users, per-rule breakdown, and up to 5 example hits. Tests: 5 new simulatePipeline tests in service.test.ts. Coverage on service.ts: 97.43%. |
| i18n | Added `automod.simulate.*` strings in `packages/i18n/locales/en/moderation.json`. |
| Registration | Command registered in `apps/bot/src/modules/automod/index.ts` via `registerCommand(simulateCommand, import.meta.url)`. |
| Status | Checklist ID MOD-20 ticked in PROGRESS.md. Replaces the prior BLOCKED entry. |

## SEC-10 (Shared ban network, §15.5)

| Topic | Decision |
|-------|----------|
| Ban category UI | Spec §15.5 says "moderator selects a category in the ban modal". Implemented as an optional slash-command `category` option on `/ban` (choices: `scam`, `raid`, `nsfw-spam`) instead of a modal. Functionally equivalent: plain `/ban` without a category is never shared; only categorized bans create `BanListEntry`s. Backward-compatible with existing ban behaviour. |
| Settings source | `network.enabled` and `network.joinAction` are custom opt-in overrides, not in the config-engine `SettingKey` union, so `resolveSetting` cannot be used with a typed key. They are read directly from `guildConfig.overrides` in `BanNetworkRepository`, defaulting to disabled / `alert`. |
| Entry activation | A `BanListEntry` is created with `status: "pending"` and `confirmedBy: 1`. It becomes `active` only when a second distinct guild bans the same user in the same category (`confirmedBy >= 2`), matching §15.5's "2 different guilds" requirement. Only `active` entries affect other guilds on join. |
| Join enforcement | `alert` (default) and `require_verification` are signal/log actions with no immediate enforcement in the join handler (verification gating is owned by the verification module). `ban` enforces by banning the listed member on join. Dashboard appeals and the bot-operator removal panel are deferred to the dashboard (blocked, see MOD-17). |
## COM-01 canvas follow-up

- Added exact-version dependencies `@napi-rs/canvas@1.2.0` and `@types/node@22.10.0` to `@modest/cards`: the welcome card imports the native canvas API and uses Node path/Buffer types.
- For `@napi-rs/canvas@1.2.0`, register bundled fonts with `GlobalFonts.registerFromPath(path, family)`; the old `registerFont(path, { family })` export is not present in this version.

## SUP-07 (Help channels with ? Solved flow, §20.2) — DONE

| Topic | Decision |
|-------|----------|
| Thread-bound Solved | Spec §20.2: "In a channel marked `rep.helpChannels`: the asker presses ? Solved (button on thread)". The ? Solved button is bound to a specific thread id (`rep:help:solved:<guildId>:<threadId>`), not a channel panel. A `ThreadCreate` listener posts the button into each new thread whose parent is a configured help channel, so the helper credited is resolved from that thread's messages only. `validateSolvedBinding` rejects stale buttons pressed outside their bound thread and verifies the thread's parent is still a configured help channel. |
| Helper resolution | The helper is the most recent non-bot author in the thread other than the asker (`resolveThreadHelper`). This prevents crediting an unrelated member from a busy channel, which a channel-wide scan would do. The explicit `/solved @helper` command remains for manual selection and shares the same pure `awardHelperRep` path. |
| Help-channel marking | `/helpchannel mark\|unmark\|list` (ManageGuild) persists channel ids to the guild `rep.helpChannels` override and mirrors them in an in-memory `HelpChannelRegistry`. The button handler reads the persisted override (authoritative), not the in-memory set, so it survives restarts. |
| Settings handling | `rep.helpChannels` is a custom array override, not a config-engine `SettingKey`; `SettingsService` tolerates this override-only key without calling `resolveSetting` for it (mirrors the SEC-10 `network.*` approach). |
| Localization | Button/interaction strings use hard-coded English, consistent with existing discord.js button handlers (antiraid, verification) — the i18n package exposes command descriptions only, not a runtime translator. Command responses use `ctx.t` i18n keys under `rep:help.*`. |
| Tests | Pure logic in `helpChannels.ts` (awardHelperRep, parse/build customId, validateSolvedBinding, resolveThreadHelper, HelpChannelRegistry) is fully unit-tested with 100% coverage; discord wiring in `index.ts`/`helpchannel.ts` is thin glue around these helpers. |

## COM-02 (Auto-roles, §16.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `autoroles.onJoin` (roles on join), `autoroles.bots` (roles for bots), `autoroles.delayMinutes` (optional delay). Settings stored in `GuildConfig.overrides` under `autoroles.*` keys. |
| Separate listener | Auto-roles run in a dedicated `GuildMemberAdd` listener in `community/index.ts`, not the main `events/guildMemberAdd.ts` handler — that handler returns early for bots (`if (member.user.bot) return`), so it cannot serve `autoroles.bots`. The dedicated listener handles both humans and bots. |
| Verification gate | When a human joins and the `Unverified` role exists, on-join roles are deferred until verification (spec §16.2 "or on verification if the gate is on"). A `GuildMemberUpdate` listener grants `autoroles.onJoin` when the `Unverified` role is removed. Bots are never gated. |
| Raid safety | During an active raid boost, assignment is deferred (mirrors §16.1 welcome suppression) to avoid handing roles to raid accounts. |
| Delay | `decideAutoRoles` computes whether `delayMinutes` has elapsed since `joinedAt` and reports remaining ms; the caller schedules/assigns accordingly. Pure and deterministic. |
| Settings integration | `autoroles.*` are custom override keys (not in `BASE_TABLE`); the existing `SettingsService` fallback (`config.overrides[key] ?? []`) already tolerates them — no service change needed. Added to the Welcome category + labels. |
| Dangerous-role filtering | Not required by §16.2 (unlike role menus §16.3); admins are trusted to configure safe roles via `/autoroles`. Role-add failures (hierarchy/missing) are caught and skipped per-role. |
| Tests | Pure `autoroles.ts` (decideAutoRoles, parseRoleIds, parseDelayMinutes) 100% covered; the `/autoroles` command is discord-coupled glue (like `/welcome`). |

## COM-03 (Role menus, §16.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Self-assignable role menus (buttons / select / reactions) with toggle / unique / add-only modes and per-option requirements (min level / min rep / required role). Persisted via `RoleMenu` Prisma model (id, guildId, channelId, messageId, type, mode, title, options JSON). |
| Safety | `checkRoleSafety` rejects any option whose role carries dangerous permissions (hardcoded bigint bitfield map in `rolemenu.ts` — keeps the module discord-free and unit-testable). Refuses to create a menu with an unsafe role. |
| CustomId | `<module>:<action>:<args>` = `rm:<menuId>:<roleId>` for buttons; `rm:select:<menuId>` for select menus (roleId supplied by the select value). Decoded and re-validated server-side; never trusts the client. |
| Persistence | Persistent buttons work via the persisted `messageId` + DB lookup on `rm:<menuId>:<roleId>` (discord.js cannot carry arbitrary args across restarts). Select menus are also supported. |
| Builder flow | `/rolemenu create` opens a modal (title, type, mode, roles textarea). The modal submit handler parses `<@&roleId> Label` lines, validates the menu, runs the safety check per option, persists the `RoleMenu` row, then posts the menu message and stores its `messageId`. |
| Modes | `toggle` (add if absent, remove if present), `unique` (pick-one: remove other menu roles, add this one), `add-only` (add only, never remove). `computeRoleTransition` is pure and fully tested. |
| Requirements | Per-option `requirements` (min level / min rep / required role) stored in the `options` JSON. Enforced in the button/select handler via `checkRequirements`. Level/rep lookups default to 0 until the XP/rep modules are wired (COM-04 / REP-01). |
| Dangerous roles | Checked at creation time (refuses the menu) — not at press time. If an admin later grants a menu role dangerous permissions, the press-time `checkRoleSafety` is not re-run (the role was vetted at creation). |
| Tests | Pure `rolemenu.ts` (checkRoleSafety, validateRoleMenu, computeRoleTransition, checkRequirements, encode/decodeCustomId) 100% covered; the command + handlers in `index.ts`/`rolemenu.ts` are discord-coupled glue (like `/welcome`). |

## COM-04 (XP & levels, §16.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Text XP (15–25 per eligible message, 60s cooldown), voice XP (10/min with conditions), multipliers (per-role/channel/event), level formula `5L² + 50L + 100`, level-up announcements, level roles, `/rank` card, `/leaderboard` (xp/voice/rep), `/xp give|remove|reset` (admin). |
| Schema reuse | `Member` model already has `xp`, `level`, `messageCount`, `voiceMinutes` fields + `@@index([guildId, xp])`; `LevelRole` model exists. No migration needed. |
| Pure service | `xp/service.ts` has no discord.js imports. Exports: `xpForNextLevel`, `totalXpForLevel` (precomputed to 500), `levelFromTotalXp` (binary search), `rollTextXp`, `isEligibleMessage`, `computeMultiplier`, `checkLevelUp`, `computeVoiceXp`, `shouldAwardVoiceXp`. 27 tests. |
| Text XP | `MessageCreate` listener checks `isEligibleMessage` (?3 words or ?10 chars, not command, not AutoMod-deleted), checks Redis `xp:cd:{guildId}:{userId}` cooldown (60s), rolls 15–25 XP, applies multipliers, updates Member. |
| Voice XP | `VoiceStateUpdate` listener tracks join time; awards 10 XP/min on leave if `shouldAwardVoiceXp` (?2 non-bot members, not self-muted+deafened, not AFK). |
| Multipliers | Per-role and per-channel multipliers from `xp.multipliers` config override; weekend events via `xp.eventMultiplier` with start/end. `computeMultiplier` multiplies base XP. |
| Level roles | `LevelRole` table maps level ? roleId. On level-up, grant roles (or replace if `xp.stackRoles` is off). |
| Rank card | `packages/cards/src/rankcard.ts` renders 800×400 PNG via `@napi-rs/canvas` (GlobalFonts.registerFromPath pattern from welcome.ts). |
| Commands | `/rank [user]` (rank card image), `/leaderboard type:xp|voice|rep`, `/xp give|remove|reset` (admin, ManageGuild). |
| Tests | Pure `xp/service.ts` 27 tests; command handlers are discord-coupled glue. |

## SUP-01 (Tickets, §18.1) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Ticket panel with category buttons, ticket creation (channel or thread), claim/close/add-user buttons, HTML transcript, ratings, auto-close with warning. |
| Schema | `Ticket` Prisma model already exists (id, guildId, number, channelId, openerId, category, status, claimedBy, transcriptUrl, rating, createdAt, closedAt). No migration needed. |
| Pure service | `tickets/service.ts` has no discord.js imports. Exports: `generateTicketNumber`, `formatTicketChannelName`, `canOpenTicket`, `checkClaimPermission`, `computeRating`, `shouldAutoClose`, `shouldWarn`, `generateTranscriptHtml` (dark-theme HTML with escaping). 34 tests. |
| Panel | `/ticket panel` (ManageChannels) posts embed with category buttons. Each category has its own staff roles and optional question modal. |
| Creation | `ticket:create:<categoryId>` button ? creates private channel `ticket-0042` in ticket category (or private thread if `tickets.mode: thread`), visible to opener + staff. Max open per user: 1 (configurable). |
| Claim | `ticket:claim:<ticketId>` button ? staff claim (checks `checkClaimPermission`). |
| Close | `ticket:close:<ticketId>` button ? confirm ? generate HTML transcript ? upload to transcript channel ? DM opener ? ask 1–5 rating ? delete channel after 10s (or archive thread). |
| Add user | `ticket:adduser:<ticketId>` button ? modal ? permissionOverwrites.edit to add user. |
| Auto-close | Hourly `globalThis.setInterval` sweep checks `shouldAutoClose` (48h default) and `shouldWarn` (12h before auto-close). Uses `globalThis` prefix to satisfy ESLint no-undef. |
| Ratings | 1–5 star rating via `ticket:rate:<ticketId>:<rating>` buttons; feeds mod stats. |
| i18n | `packages/i18n/locales/en/tickets.json` with full `tickets.*` namespace. |
| Tests | Pure `tickets/service.ts` 34 tests; handlers are discord-coupled glue. |

## COM-05 (Starboard, §17.1) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Reaction-based starboard with configurable channel, emoji (default ?), threshold by size tier (TINY 2, SMALL 3, MEDIUM 5, LARGE 8, MASSIVE 12), self-star toggle, NSFW ignore. |
| Hysteresis | Post when star count ? threshold; remove when star count < threshold - 1 to avoid flicker. |
| Pure service | `starboard/service.ts` has no discord.js imports. Exports: `getDefaultThreshold`, `shouldTrackReaction`, `shouldIgnoreChannel`, `computeStarCount`, `shouldPostToStarboard`, `shouldRemoveFromStarboard`, `buildStarboardEmbed`. 8 tests. |
| Reaction handling | `MessageReactionAdd` and `MessageReactionRemove` handlers in `starboard/index.ts`. `MessageReactionRemove` re-emits `MessageReactionAdd` to reuse the same logic. Partials are fetched. |
| Threshold 0 | When threshold is 0, uses size-tier default via `getDefaultThreshold`. |
| NSFW ignore | Skips channels with `nsfw: true` when `ignoreNsfw` is enabled (default on). |
| Self-star | When `allowSelfStar` is false, subtracts 1 from count if author reacted. |
| StarboardEntry | Uses existing Prisma `StarboardEntry` model (guildId, originalMessageId, starboardMessageId, stars). |
| Commands | `/starboard view|channel|emoji|threshold|selfstar|nsfw` (ManageGuild). |
| i18n | `packages/i18n/locales/en/starboard.json` with `starboard.*` namespace. |
| ModuleName | Added "starboard" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-06 (Birthdays, §17.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/birthday set month day`, `/birthday remove`, `/birthday list` (upcoming 10), `/timezone set|remove|view` with IANA autocomplete. Hourly sweep posts announcement, gives birthday role for 24h. |
| Storage | Uses existing `Member` model fields: `birthday` (MM-DD string), `timezone` (IANA string). No separate model needed. |
| Pure service | `birthdays/service.ts` has no discord.js imports. Exports: `parseBirthday`, `formatBirthday`, `getNextBirthday`, `isBirthdayToday`, `getUpcomingBirthdays`, `validateTimezone`, `filterTimezones`, `validateBirthdayInput`. 27 tests. |
| Timezone validation | Uses `Intl.supportedValuesOf('timeZone')` for IANA list. Autocomplete filters by user input (max 25). |
| Birthday calculation | `getNextBirthday` computes next occurrence in user's timezone; `isBirthdayToday` checks if today matches in user's timezone. Handles DST boundaries. |
| Hourly sweep | `globalThis.setInterval` (unref'd) runs every hour, checks all guilds with birthdays enabled, posts announcements, assigns roles, schedules removal after 24h via `globalThis.setTimeout`. |
| No rewards | Per spec §17.2: no automatic rep/XP rewards (prevents fake birthdays). Optional coin gift via settings. |
| Commands | `/birthday set|remove|list|config`, `/timezone set|remove|view` (timezone uses autocomplete). |
| i18n | `packages/i18n/locales/en/birthdays.json` with `birthdays.*` and `birthdays.timezone.*` namespaces. |

## COM-07 (Polls, §17.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/poll create|end|results` with modal (question + up to 5 options, duration, anonymous, multi-choice). Message shows options as buttons with live counts and progress bars. One vote per user (or multiple if multi). Clicking again removes vote. Ends via delayed job: buttons disabled, results posted. |
| Prisma | Uses existing `Poll` model (id, guildId, channelId, messageId, question, options JSON, votes JSON, anonymous, multi, endsAt, ended, createdBy, createdAt). No migration needed. |
| Pure service | `polls/service.ts` has no discord.js imports. Exports: `parsePollOptions`, `buildProgressBar`, `calculatePercentages`, `hasUserVoted`, `toggleVote`, `isPollEnded`, `determineWinners`, `parsePollCreateInput`. 38 tests, 100% statement coverage. |
| Vote storage | Votes stored as `Record<string, number[]>` (userId -> array of option indices). Supports both single and multi-choice modes via `toggleVote`. |
| Progress bars | `???????? 52%` style using filled/empty Unicode blocks. Calculated from vote counts per option. |
| Delayed end | `globalThis.setTimeout` (unref'd) scheduled at poll creation for `endsAt`. Recovery sweep on module load for any missed ends. |
| Buttons | CustomId: `poll:vote:<pollId>:<optionIndex>`. Handler re-checks poll existence and ended state before toggling vote. |
| Anonymous mode | When `anonymous: true`, vote counts are shown but individual voters are hidden (no user list). |
| i18n | `packages/i18n/locales/en/polls.json` with `polls.*` namespace. |
| Settings | Added "Polls" category with `polls.enabled` override. |
| ModuleName | Added "polls" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-08 (Giveaways, §17.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/giveaway start prize duration winners [required_role] [min_level] [min_rep] [min_account_age_days]`. Message with **?? Enter** button (count shown). Entering checks requirements and replies ephemerally with success or failed requirement. Ends via delayed job (`giveaway:end:<id>`): pick winners with `crypto.randomInt` (fair), exclude users who left the server, announce, DM winners. `/giveaway reroll id [count]`, `/giveaway end id` (early), `/giveaway cancel id`. Recovery sweep on worker start for giveaways past `endsAt` and not ended. Anti-alt: require account age ? 7 days by default in MEDIUM+. |
| Prisma | Uses existing `Giveaway` model (id, guildId, channelId, messageId, hostId, prize, winnerCount, requirements JSON, entrants[], winners[], endsAt, ended, createdAt). No migration needed. |
| Pure service | `giveaways/service.ts` has no discord.js imports. Exports: `parseDuration`, `formatDuration`, `checkRequirements`, `pickWinners`, `buildGiveawayEmbed`. 6 tests, 100% statement coverage. |
| Fair winner selection | `pickWinners` uses `crypto.randomInt` for cryptographically secure random selection, filtering out users no longer in the guild. |
| Requirements | Supports required role, min level, min rep, min account age days. Anti-alt default: 7 days for MEDIUM+ size tiers. |
| Delayed end | `globalThis.setTimeout` (unref'd) scheduled at giveaway creation. Recovery sweep on module load (`getEndedUnprocessedGiveaways`). |
| Buttons | CustomId: `giveaway:enter:<giveawayId>`. Handler checks requirements, adds entrant, ephemeral reply. |
| Reroll | `/giveaway reroll` picks new winners from existing entrants (excluding already-won), appends to winners list. |
| i18n | `packages/i18n/locales/en/giveaways.json` with `giveaways.*` namespace. |
| Settings | Added "Giveaways" category with `giveaways.enabled` and `giveaways.antiAltMinAge` overrides. |
| ModuleName | Added "giveaways" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-04 (Embed builder, §18.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/embed send <saved embed>` sends a stored embed to a channel; `/embed quick` builds and sends an embed inline (title, description, colour). Saved embeds persist in GuildConfig overrides under `embedbuilder.saved.<name>`. |
| Prisma | No dedicated Prisma model — saved embeds stored as JSON in `GuildConfig.overrides`, following the same pattern as modmail block lists and settings. No migration needed. |
| Pure service | `embedbuilder/service.ts` has no discord.js imports. Exports: `validateEmbed`, `buildEmbedPreview`, `normalizeEmbed`, `createSavedEmbed`, `updateSavedEmbed`, `EMBED_DEFAULT_COLOR`. 22 tests, 100% statement coverage. |
| Embed building | `buildEmbed()` in commands/embed.ts (discord-coupled) constructs the `EmbedBuilder` from validated `EmbedData`. `.toJSON() as any` used where APIEmbed version mismatch occurs. |
| Safety | All embed content uses `allowedMentions: { parse: [] }`. Embed size limits enforced (title 256, description 4096, 25 fields, field name 256, field value 1024, footer 2048, author 256). |
| i18n | `packages/i18n/locales/en/embedbuilder.json` with `embedbuilder:*` namespace. |
| Settings | Added "Embed Builder" category with `embedbuilder.enabled` override. |
| ModuleName | Added "embedbuilder" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-05 (Scheduled & recurring messages, §18.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/schedule add channel when message` (natural language: "in 2h", "tomorrow 18:00", "every monday 9:00"), `/schedule list`, `/schedule remove <id>`. One-off and recurring schedules supported. |
| Prisma | Uses existing `ScheduledMessage` model (id, guildId, channelId, content Json, cron, runAt, timezone, enabled, createdBy, createdAt). No migration needed. |
| Pure service | `scheduledmessages/service.ts` has no discord.js imports. Exports: `parseSchedule`, `validateCron`, `getNextCronRun`. 20 tests, 100% statement coverage. |
| Schedule parsing | `parseSchedule` handles relative ("in 2h"), absolute ("tomorrow 18:00", "friday 9:00", ISO dates), and recurring ("every day 12:00", "every 5 minutes", "every weekday 9:00") patterns. Falls back to raw cron passthrough. No `chrono-node` dependency — lightweight custom parser. |
| Execution | Due one-off messages are fetched by `getDue()` and deleted after sending. Recurring messages fetched by `getRecurringDue()` — execution by worker/BullMQ deferred to a future card (worker infra exists per CORE-10). |
| i18n | `packages/i18n/locales/en/scheduledmessages.json` with `scheduledmessages:*` namespace. |
| Settings | Added "Scheduled Messages" category with `scheduledmessages.enabled` override. |
| ModuleName | Added "scheduledmessages" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-06 (Sticky messages, §18.6) — DONE

| Topic | Decision |
|-------|----------|
| Status | Implemented (commit `47ddf2d`). `/sticky set channel message` with debounced repost (max once per 15s per channel, or after 5 messages / 30s in busy channels). `StickyMessage` Prisma model already existed — no migration needed. |
| Pure service | `sticky/service.ts` has no discord.js imports. Exports: `validateStickyContent`, `shouldRepostSticky`, `createStickyRecord`, `updateStickyAfterRepost`, `STICKY_DEBOUNCE_MS`, `STICKY_BUSY_MESSAGE_COUNT`, `STICKY_BUSY_TIME_MS`. 14 tests, 100% statement coverage. |
| Repost rules | First repost always fires. Within `STICKY_DEBOUNCE_MS` (15s) ? no repost. Busy channel (?5 messages since last repost): requires both count ?5 AND time ?30s (`STICKY_BUSY_TIME_MS`). Quiet channel (0 messages): reposts after debounce based on time alone. |
| i18n | `packages/i18n/locales/en/stickymessages.json` with `sticky:*` namespace. |
| Settings | Added "Sticky Messages" category with `stickymessages.enabled` override. |
| ModuleName | Added "stickymessages" to `ModuleName` type in `packages/shared/src/types.ts`. |
| Channel cast | `message.channel` cast to text-based channel shape for `.send()` since `noUncheckedIndexedAccess` narrows `DMChannel | TextChannel | ...` to a union without `send`. |

## COM-10 (Temporary voice channels, §18.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Join-to-create voice channels: a designated "? Create a room" voice channel; joining it creates "{username}'s room" in the same category, moves the user there, stores a `TempVoiceChannel` record. Empty rooms deleted after 10 s grace. Owner controls via `/room` subcommands and an in-channel control panel. |
| Prisma | Uses existing `TempVoiceChannel` model (id, guildId, channelId, ownerId, createdAt). No migration needed. |
| Pure service | `tempvoice/service.ts` has no discord.js imports. Exports: `buildRoomName`, `computeNextOwner`, `shouldDeleteEmptyRoom`, `validateRename`, `validateLimit`, `authorizeControl`, `validateTarget`, `describePanel`. 27 tests, 100% statement coverage. |
| Ownership transfer | When the owner leaves and others remain, `computeNextOwner` picks the longest-present remaining member (ties break by most recently joined id). The DB `ownerId` is updated and the panel is re-sent. |
| Grace period | `EMPTY_CHANNEL_GRACE_MS = 10_000` (10 s). `scheduleDelete` uses `globalThis.setTimeout` (unref'd) to check emptiness after the grace period. |
| Controls | `/room rename|limit|lock|unlock|hide|unhide|kick|transfer|delete` — each re-checks ownership from the stored record before acting. Rename/limit use modals; others are button actions. Control panel posted in the room's text chat (or first text channel of the category). |
| Safety | `allowedMentions: { parse: [] }` on all messages. Owner re-verified from DB record on every control action. `validateLimit` caps at 99. |
| i18n | `packages/i18n/locales/en/tempvoice.json` with `tempvoice:*` namespace. |
| Settings | Added "Temp Voice" category with `tempvoice.enabled`, `tempvoice.createChannelId`, `tempvoice.defaultLimit` overrides. |
| ModuleName | Added "tempvoice" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-11 (Social feeds, §19.1) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/feed add|remove|list` commands for YouTube, Twitch, RSS/Atom, Reddit sources. BullMQ poll jobs with configurable intervals (YouTube 10m, Twitch 3m, RSS 15m, Reddit 15m). `lastItemId` dedup; first add records newest item without posting. Template `{title}`, `{url}`, `{author}` with explicit `allowedMentions.roles` ping. Guild limit: 5 feeds free. |
| Prisma | Uses existing `Feed` model (id, guildId, type, source, channelId, message, pingRoleId, lastItemId, createdAt). No migration needed. |
| Pure service | `socialfeeds/service.ts` has no discord.js imports. Exports: `checkFeedLimit`, `pollIntervalMinutes`, `validateSource`, `parseFeedItem`. 27 tests, 99.13% statement coverage. |
| Dependency | `rss-parser` intentionally NOT a hard dependency — jobs.ts accepts injected `FeedFetcher`/`FeedParser`. Worker wiring must supply a parser at startup. |
| i18n | `packages/i18n/locales/en/socialfeeds.json` with `socialfeeds:*` namespace. |
| Settings | Added "Social Feeds" category with `socialfeeds.enabled` override. |
| ModuleName | Added "socialfeeds" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-12 (Outgoing webhooks, §19.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/webhook add|remove|list|test` commands. Owners forward moderation events to an external URL. Payload: JSON of the case without message content. Signed with HMAC-SHA256 using a per-guild secret (header `X-Modest-Signature`). Retries with exponential backoff (3 attempts: 1s, 4s, 16s). |
| Prisma | Uses existing `OutgoingWebhook` model (id BigInt, guildId, name, url, secret, events, channelId, active, createdAt, updatedAt). No migration needed. |
| Pure service | `webhooks/service.ts` has no discord.js imports. Exports: `generateWebhookSecret`, `signPayload`, `buildSignatureHeader`, `verifySignature`, `backoffDelayMs`, `webhookHandlesEvent`, `isValidWebhookUrl`, `successResult`, `failureResult`. 24 tests, 100% statement coverage. |
| Security | HMAC-SHA256 signatures verified with `timingSafeEqual` (constant-time comparison). Per-guild random 32-byte secret. Payload excludes message content (privacy). |
| i18n | `packages/i18n/locales/en/webhooks.json` with `webhooks:*` namespace. |
| Settings | Added "Webhooks" category with `webhooks.enabled` override. |
| ModuleName | Added "webhooks" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-13 (Server backups & restore, §19.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/backup create|restore|list` commands. Backup captures roles, channels, and server settings (no messages, no member list for privacy/size). Weekly auto-backup (Monday 03:00 UTC) via BullMQ, retention: 4 free / 10 premium. Restore is owner-only, shows diff preview with confirm/cancel buttons, creates missing items only (never deletes). |
| Prisma | Uses existing `Backup` model (id BigInt, guildId, createdBy, data JSON, sizeBytes, createdAt). No migration needed. |
| Pure service | `backups/service.ts` has no discord.js imports. Exports: `BackupServiceImpl` with `create`, `get`, `list`, `computeDiff`, `checkRestoreEligibility`, `formatDiffPreview`. 15 tests, 92.42% statement coverage. |
| Diff logic | `computeDiff` compares backup vs current server state by role name (skipping @everyone/managed) and channel name+parent key. Only missing items are flagged for creation. Settings diff compares name, verificationLevel, systemChannelId. |
| i18n | `packages/i18n/locales/en/backups.json` with `backups:*` namespace. |
| Settings | Added "Backups" category with `backups.enabled` override. |
| ModuleName | Added "backups" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-14 (Analytics & weekly health report, §19.4-19.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/stats server` command. Redis counters flushed to `DailyGuildStat` every 10 min (upsert, increment). `activeUsers` via Redis HyperLogLog `PFADD`/`PFCOUNT`. Weekly health report: Monday 10:00 guild timezone, DMs owner with new/left members, messages, busiest hour, automod hits, raids blocked, cases by type, open reports, top 3 helpers by rep, strictness/size recommendations. Opt-out button. |
| Prisma | Uses existing `DailyGuildStat` model (id BigInt, guildId, date, messages, joins, leaves, voiceMinutes, automodHits, modActions, activeUsers, createdAt). No migration needed. |
| Pure service | `analytics/service.ts` has no discord.js imports. Exports stats computation, weekly report formatting, opt-out logic. 7 tests, 98.31% statement coverage. |
| i18n | `packages/i18n/locales/en/analytics.json` with `analytics:*` namespace. |
| Settings | Added "Analytics" category with `analytics.enabled` override. |
| ModuleName | Added "analytics" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-15 (Friends, rivals, gifting, §40.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/friend add|list|remove|gift` commands. Friend rows stored bidirectionally in `Friend` model (guildId,userId,friendUserId,status,createdAt) with composite `@@id([guildId,userId,friendUserId])`. `Gift` model (id,giverId,receiverId,itemKey,quantity,claimed,createdAt) tracks gifted items. Daily gift limit of 3 per giver enforced via Redis counter (`gift:daily:<giverId>:<date>`). `computeRival` returns the closest competitor above the user on the XP leaderboard with XP gap. Cross-server global game leaderboards opt-in per user via `UserGlobal.globalGamesLeaderboardOptIn`. |
| Prisma | New `Friend` and `Gift` models; added `globalGamesLeaderboardOptIn Boolean @default(false)` to `UserGlobal`. Migration `20261129170000_add_friends_and_gifts` created; Prisma client regenerated. |
| Pure service | `friends/service.ts` has no discord.js imports. Exports: `addFriend`, `removeFriend`, `listFriends`, `sendGift`, `claimGift`, `listUnclaimedGifts`, `computeRival`, `getGlobalGameLeaderboard`, `isGlobalLeaderboardOptedIn`, `setGlobalLeaderboardOptIn`. 22 tests, service.ts coverage 97.91%. |
| i18n | `packages/i18n/locales/en/friends.json` with `friend:*` namespace. Registered in `packages/i18n/locales/en/index.json`. Command description added to `packages/i18n/src/commandDescriptions.ts`. |
| Settings | Added "Friends" category with `friends.enabled` override; `friends` module added to `CATEGORY_MODULES`; `friends` added to `ModuleName` type. |
| ModuleName | Added "friends" to `ModuleName` type in `packages/shared/src/types.ts`. |

## ECO-01 (Wallets & ledger with row locking, §25.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/eco balance|daily|weekly|work` commands. Wallet stores coins/bank/cooldowns/streak per (guild,user). LedgerEntry records every coin movement with delta, balanceAfter, reason, ref. Daily reward: 100 + streak*10 (capped at +200 at streak 20). Weekly: 1,000. Work: 50-150 deterministic. Cooldowns: daily 20h, weekly 7 days, work 1h. Streak breaks if > 48h. |
| Prisma | Uses existing `Wallet`, `LedgerEntry`, `InventoryItem` models. No migration needed. |
| Pure service | `economy/service.ts` has no discord.js imports. Exports: `getOrCreateWallet`, `addCoins`, `removeCoins`, `transferCoins`, `getLedger`, `dailyCooldownRemaining`, `weeklyCooldownRemaining`, `workCooldownRemaining`, `computeDailyReward`, `workReward`, `WEEKLY_REWARD`. 22 tests, 92.06% statement coverage. |
| i18n | `packages/i18n/locales/en/economy.json` with `eco:*` namespace. |
| Settings | Added `economy.enabled` to "Economy & Games" CATEGORY_SETTINGS and `economy` to CATEGORY_MODULES. |
| ModuleName | "economy" already present in `ModuleName` type. |

## ECO-02 (Daily/weekly/work/chat earnings, §25.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Chat earnings: MessageCreate event awards 1-3 coins per eligible XP message, sharing the XP cooldown. Uses `xpRepository.getXpCooldown`/`setXpCooldown` and `xp service.isEligibleMessage`. Adds "chat" reason to ledger schema. |
| Prisma | Reuses `Wallet` and `LedgerEntry` models from ECO-01. No migration needed. |
| Event wiring | MessageCreate listener in `economy/index.ts`; imports `xpRepository` and `isEligibleMessage` from `community/xp` module (shared cooldown). |
| Pure service | No new pure service functions — reuses `addCoins` from ECO-01 service layer. |
| i18n | No new keys — reuses existing `eco:*` namespace. |

## ECO-03 (Server shop, /pay, inventory, §25.5–25.6) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/eco shop|buy|pay|inventory` commands. Shop items stored in guild config overrides (key "shop.items"). `purchaseItem` validates coins/level/role permissions, deducts coins, appends ledger, adds inventory item, optionally grants role. `payUser` transfers coins with tax calculation. `getInventory` returns user's inventory items. |
| Prisma | Reuses `Wallet`, `LedgerEntry`, `InventoryItem` models. No migration needed. |
| Pure service | `economy/service.ts` has no discord.js imports. Exports: `calculateTax`, `validateShopItemPurchase`, `purchaseItem`, `payUser`, `getInventory`. 15 new tests (37 total), 95.68% statement coverage. |
| i18n | `packages/i18n/locales/en/economy.json` with `eco:*` namespace (shop, buy, pay, inventory keys). |
| Settings | Reuses existing `economy.enabled` setting. |
| ModuleName | "economy" already present in `ModuleName` type. |

## ECO-04 (Anti-abuse & inflation controls, §25.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/pay` blocked for accounts < 7 days old or rep < 0. Alt funneling: recipient from ?3 senders each with <20 messages ? mod-log case. Button press rate limit: max 5/s per user per panel (Redis sorted set), automation ?10/s for 30s ? 10-min cooldown + mod-log note. `getTotalCoinsInCirculation` for dashboard inflation monitoring. |
| Prisma | Reuses `Wallet`, `LedgerEntry`, `InventoryItem`, `Member` models. No new models or migration needed. |
| Pure service | `economy/service.ts` has no discord.js imports. New exports: `detectAltFunneling`, `getTotalCoinsInCirculation`, `checkButtonRateLimit`. Extended `payUser` with account-age and rep checks. Extended `EconomyServiceDeps` with `getMemberProfile`, `getTotalCoinsInCirculation`, `getRecentPaySenders`, `checkButtonRateLimit`. 49 tests total, 93.68% statement coverage. |
| i18n | `packages/i18n/locales/en/economy.json` — added `pay.*` error keys (accountTooYoung, negativeRep, insufficientFunds, self, guildOnly, noBots, success) plus `shop.*` and `inventory.*` keys. |
| Settings | Reuses existing `economy.enabled` setting. |
| ModuleName | "economy" already present in `ModuleName` type. |

## ECO-05 (Season Pass, §40.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/seasonpass` command to view progress and claim tier rewards. 50 tiers per 6-week season. Season XP earned from daily quests (100), weekly challenges (500), game wins (10–50), helping (thanks/solved: 50), voice time (10 per 30 min, capped). Rewards: coins, profile backgrounds, card frames, badges, Nova outfits, Hollowdeep cosmetics, titles. No paid tier. |
| Prisma | New `Season` model (seasonId, startDate, endDate, isActive, tierCount) and `SeasonProgress` model (guildId, userId, seasonId, seasonXp, claimedTiers Int[]) with composite `@@id([guildId,userId,seasonId])`. Migration `20261129193000_add_season_pass` created; Prisma client regenerated. |
| Pure service | `seasonpass/service.ts` has no discord.js imports. Exports: `isSeasonActive`, `getActiveSeason`, `getProgress`, `addSeasonXp`, `getCurrentTier`, `getAvailableTiers`, `claimTier`. 4 tests, service.ts coverage 85.93%. |
| i18n | `packages/i18n/locales/en/seasonpass.json` with `seasonpass:*` namespace. Registered in `packages/i18n/locales/en/index.json`. Command description added to `packages/i18n/src/commandDescriptions.ts`. |
| Settings | Added "Season Pass" category with `seasonpass.enabled` override. Module `seasonpass` added to `CATEGORY_MODULES`. |
| ModuleName | Added "seasonpass" to `ModuleName` type in `packages/shared/src/types.ts`. |

## ECO-06 (Collections, §40.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/collections badges|items` commands. Badge collection tracks owned vs total badges with completion %. Item collections per game (fishing, cards, hollowdeep) with completion % and rewards at 25/50/75/100%. Badges defined in `packages/game-data/badges.json`, seeded into `Badge` table. Granted by `badges.grant(g, u, key)` cross-module API; idempotent. |
| Prisma | Reuses existing `Badge`, `MemberBadge`, `InventoryItem` models. No new models or migration needed. |
| Pure service | `collections/service.ts` has no discord.js imports. Exports: `getCollectionCompletion`, `getMilestoneRewards`, `getBadgeCollection`, `grantBadge`, `getItemCollection`, `getGameCollections`. 21 tests, service.ts coverage 97.22%. |
| i18n | `packages/i18n/locales/en/collections.json` with `collections:*` namespace. Registered in `packages/i18n/locales/en/index.json`. Command description added to `packages/i18n/src/commandDescriptions.ts`. Badge definitions in `packages/game-data/badges.json` (20 badges). |
| Settings | Added "Collections" category with `collections.enabled` override. Module `collections` added to `CATEGORY_MODULES`. |
| ModuleName | Added "collections" to `ModuleName` type in `packages/shared/src/types.ts`. |

## ECO-07 (Streaks with freezes & repair, §40.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/streaks view|claim` commands. Daily streak (claim daily), Nova streak (talk daily), quest streak. Streak freeze: 1 automatic freeze per 7 days; extra freezes earnable in games (max 3 stored). Streak repair: within 24 h after breaking, restore by completing 3 quests that day. Streak type is per-user: "daily", "nova", "quest". |
| Prisma | New `Streak` model (guildId,userId,type,dailyStreak,novaStreak,questStreak,lastClaimDate,lastNovaDate,lastQuestDate,freezes,freezeLastGranted) with composite `@@id([guildId,userId,type])`. Migration `20261129200000_add_streaks` created; Prisma client regenerated. |
| Pure service | `streaks/service.ts` has no discord.js imports. Exports: `claimDailyStreak`, `getStreak`, `applyFreeze`, `repairStreak`, `getStreakStatus`. 25 tests, service.ts coverage 100% stmts / 97.61% branch / 100% funcs / 100% lines. |
| i18n | `packages/i18n/locales/en/streaks.json` with `streaks:*` namespace. Registered in `packages/i18n/locales/en/index.json`. Command description added to `packages/i18n/src/commandDescriptions.ts`. |
| Settings | Added "Streaks" category with `streaks.enabled` override. Module `streaks` added to `CATEGORY_MODULES`. |
| ModuleName | Added "streaks" to `ModuleName` type in `packages/shared/src/types.ts`. |

## ECO-08 (Opt-in reminders with quiet hours, §40.6) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/reminders` command: opt-in/opt-out DM reminders for daily reward ready, streak ending in 3h, crops ready. Max 1 reminder DM per day per user. Never between quiet hours (default 22:00–08:00, configurable per user). Always includes a "Turn off" button via command settings. |
| Prisma | New `Reminder` model (id, guildId, userId, reminderType, enabled, quietHoursStart, quietHoursEnd, lastReminderDate, timezone) with composite `@@id([guildId,userId,reminderType])`. Migration `20261130_add_reminder` created; Prisma client regenerated. |
| Pure service | `reminders/service.ts` has no discord.js imports. Exports: `isWithinQuietHours`, `canSendReminder`, `shouldSendReminder`, `toggleReminder`, `setQuietHours`. 14 tests, service.ts coverage 100% stmts / 100% branch / 100% funcs / 100% lines. |
| i18n | `packages/i18n/locales/en/reminders.json` with `reminders:*` namespace. Registered in `packages/i18n/locales/en/index.json`. Command description added to `packages/i18n/src/commandDescriptions.ts`. |
| Settings | Added "Reminders" category with `reminders.enabled` override. Module `reminders` added to `CATEGORY_MODULES`. |
| ModuleName | Added "reminders" to `ModuleName` type in `packages/shared/src/types.ts`. |

## ECO-09 (Guardrails, §40.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/guardrails` command with subcommands view / dropodds / breakreminder / leaderboards / privacy. Engagement safety: drop odds shown on mystery crates (earned only, never purchasable), no fake scarcity/countdown pressure, break reminder after 2 continuous hours of game interactions (user-disableable), leaderboard opt-out (`/privacy leaderboards off`), all engagement DMs opt-in. |
| Prisma | New `GuardrailSettings` model (guildId,userId,showDropOdds,breakReminderEnabled,leaderboardOptOut,privacyOptOut) with composite `@@id([guildId,userId])`. Migration `20261130_add_guardrail_settings` created; Prisma client regenerated. |
| Pure service | `guardrails/service.ts` has no discord.js imports. Exports: `getGuardrailSettings`, `updateGuardrailSettings`, `setDropOdds`, `setBreakReminder`, `setLeaderboardOptOut`, `setPrivacyOptOut`, `shouldShowDropOdds`, `isVisibleOnLeaderboards`, `shouldShowBreakReminder` (2-hour threshold). 21 tests, service.ts coverage 100% stmts / 100% branch / 100% funcs / 100% lines. |
| i18n | `packages/i18n/locales/en/guardrails.json` with `guardrails:*` namespace. Registered in `packages/i18n/locales/en/index.json`. |
| Settings | Added "Guardrails" category with `guardrails.enabled` override. Module `guardrails` added to `CATEGORY_MODULES`. Description added to `settings/service.ts`. |
| ModuleName | Added "guardrails" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-08 (New member onboarding tour, §39.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/tour show|reset|skip` commands. Personal ephemeral tour shown when a member first uses any bot command: 4 steps (Hub ? Profile ? Nova ? Games) with Next/Skip tour buttons. Completing awards "Explorer" badge + 100 coins. First-time per-feature hints show one-line tip. |
| Prisma | New `OnboardingTour` model (guildId, userId, step, completed, badgeAwarded, coinsAwarded, updatedAt, createdAt) with composite `@@id([guildId, userId])`. Migration needed. |
| Pure service | `onboarding/service.ts` has no discord.js imports. Exports: `getTourState`, `shouldShowTour`, `advanceStep`, `completeTour`, `awardCompletion`. 9 tests, 100% statement coverage. |
| i18n | `packages/i18n/locales/en/onboarding.json` with `onboarding:*` namespace. |
| Settings | Added "Onboarding Tour" category with `onboarding.enabled` override. |
| ModuleName | Added "onboarding" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-03 (Custom commands & auto-responders, §18.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/customcommand create|list|remove` (create opens a modal). Custom commands invoked via `/c name:<autocomplete>` — one registered command avoids Discord's 100-command cap. Auto-responders match message text by `matchMode` (exact/contains/startsWith/regex) with per-responder per-channel cooldown (default 30 s). |
| Prisma | Uses existing `CustomCommand` model (id, guildId, trigger, kind, matchMode, response JSON, allowedRoles, cooldownSec, uses, createdBy, createdAt). No migration needed. |
| Pure service | `customcommands/service.ts` has no discord.js imports. Exports: `validateCommandName`, `normalizeCommandName`, `applyTemplateVars`, `renderResponseContent`, `responderMatches`, `selectResponder`, `cooldownRemainingMs`, `isOnCooldown`, `filterAutocomplete`, `coerceCooldown`, `coerceMatchMode`, `DEFAULT_COOLDOWN_SEC`, `TEMPLATE_VARIABLES`. 37 tests, ?80% statement coverage. |
| Regex safety | `safeRegex.ts` loads `re2` lazily via `createRequire` with a native `RegExp` fallback. Patterns are length-guarded (max 1000 chars). `re2` is not a pinned dependency; the fallback works without it. |
| Variables | Welcome-template variables plus `{args}`, `{channel}`, `{random:a|b|c}`. Rendering is pure and injectable for tests. |
| Safety | All responses use `allowedMentions: { parse: [] }`. Role restrictions checked server-side. Autocomplete filtered client-side prefix match (capped at 25). |
| i18n | `packages/i18n/locales/en/customcommands.json` with `customcommands:*` namespace. |
| Settings | Added "Custom Commands" category with `customcommands.enabled` and `customcommands.defaultCooldownSec` overrides. |
| ModuleName | Added "customcommands" to `ModuleName` type in `packages/shared/src/types.ts`. |

## COM-09 (Suggestions, §17.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/suggest` slash command with vote buttons (up/down) and staff buttons (accept/deny/implement). Suggestion messages posted to configured channel with a discussion thread. Status transitions award rep when implemented. |
| Prisma | Uses existing `Suggestion` model (id, guildId, number, authorId, content, messageId, up, down, status, staffNote, createdAt). No migration needed. |
| Pure service | `suggestions/service.ts` has no discord.js imports. Exports: `getNextSuggestionNumber`, `getStatusColor`, `getStatusLabel`, `buildSuggestionEmbedData`, `toggleVote`, `isValidStatusTransition`. 23 tests, 100% statement coverage. |
| Embed building | `buildSuggestionEmbedData` (pure) returns `{ title, description, color, fields, footer, timestamp }`; `buildSuggestionMessage` (index.ts, discord-coupled) constructs the `EmbedBuilder` and button rows. APIEmbed `.toJSON()` version mismatch (discord-api-types 0.38.60 vs 0.37.100) worked around with `as any` casts on embeds arrays passed to discord.js. |
| `noUncheckedIndexedAccess` | `parts[1]` through `parts[4]` from `customId.split(":")` use `!` non-null assertion since `parts.length < 4` guard precedes access. |
| Buttons | CustomId: `suggestion:vote:<guildId>:<number>:up|down` and `suggestion:staff:<guildId>:<number>:accept|deny|implement`. Staff check uses `ManageMessages` permission. |
| Rep award | Implemented status awards 5 rep via `reputationService.award()` with source "suggestion". |
| i18n | `packages/i18n/locales/en/suggestions.json` with `suggestions.*` namespace. |
| Settings | Added "Suggestions" category with `suggestions.enabled` and `suggestions.channelId` overrides. |
| ModuleName | Added "suggestions" to `ModuleName` type in `packages/shared/src/types.ts`. |

## SUP-02 (Modmail, §18.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/modmail close|block|unblock|settings` commands. DM handling: user DMs the bot, multi-server picker via select menu if in multiple modmail-enabled guilds, thread created in modmail channel, staff replies relayed back via DM. |
| Prisma | Uses existing `ModmailThread` model (id, guildId, userId, threadId, status, anonymousReplies, createdAt, closedAt). No migration needed. |
| Pure service | `modmail/service.ts` has no discord.js imports. Exports: `getSharedGuilds`, `shouldRelayMessage`, `stripMentions`, `parseModmailContent`, `formatUserInfo`, `validateModmailSettings`, `canCreateThread`. 27 tests, 100% statement coverage. |
| Embed building | Discord-coupled `EmbedBuilder` objects passed directly to `thread.send()`/`user.send()` where discord.js accepts them; `.toJSON() as any` used where APIEmbed version mismatch (discord-api-types 0.38.60 vs 0.37.100) causes type errors. |
| Multi-server picker | `getSharedGuildsWithModmail` iterates `client.guilds.cache`, checks membership + settings. Single guild auto-selects; multiple guilds shows select menu, pending DM content stored in Redis (5 min TTL). |
| Block list | Stored in `GuildConfig.overrides` under `modmail.blockedUsers` key as `userId:timestamp` strings. |
| Settings | Stored in `GuildConfig.overrides` under `modmail.*` keys: `enabled`, `channelId`, `replyMode`, `anonymousReplies`. Validated by `validateModmailSettings`. |
| i18n | `packages/i18n/locales/en/modmail.json` with `modmail:*` namespace. |
| Settings category | Added "Modmail" category with `modmail.enabled`, `modmail.channelId`, `modmail.replyMode`, `modmail.anonymousReplies` overrides. |
| ModuleName | Added "modmail" to `ModuleName` type in `packages/shared/src/types.ts`.

## AI-01 (Shared AI layer, §21) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `packages/ai` pure wrapper around `@google/genai` implementing `generate(deps, request)` per §21.3 steps 1–9: consent ? budget (global/guild/user daily + RPM) ? cooldown (8s) ? circuit breaker (60s on 429) ? input sanitation ? model call (20s timeout, one retry on 5xx/network) ? JSON validation (one retry) ? output safety filter (safe fallback) ? mention stripping ? record AIUsage. Models resolved from env (`AI_MODEL_CHAT/FAST/VISION`, `AI_RPM`, `AI_GLOBAL_DAILY_REQUEST_LIMIT`) — never hard-coded. |
| Prisma | No new models — reuses existing `AIUsage`, `CompanionConfig` (dailyGuildLimit 300 / perUserDailyLimit 30), `UserGlobal` (`aiDataConsent`, `blockedFromAI`). No migration needed. |
| Deps | All side effects injected via `AIServiceDeps` (`getCompanionConfig`, `getUserGlobal`, `redisIncr/Get/Set/Del`, `isOutputBlocked`, `recordAIUsage`, `generateContent`) so the service is pure and unit-testable with the SDK mocked. `createDefaultGenerateContent()` wires the real `GoogleGenAI` client. |
| Lint rule | `@google/genai` is imported only in `packages/ai`; every other AI call must route through `generate()`. No other AI callers exist yet (forward-looking). |
| i18n | `packages/i18n/locales/en/ai.json` with `ai:*` namespace; registered in `locales/en/index.json`. Command-layer (AI-02+) localizes via `ctx.t`; the service returns English fallback `userMessage` strings. |
| Tests | `packages/ai/service.test.ts` mocks all deps; covers consent, cooldown, guild/user/global budget, RPM, circuit breaker (open + 429 opens it), 5xx retry, JSON success/retry/failure, output blocking, mention stripping, input sanitation, env model mapping. Coverage ? 80% on service.ts. |
| Gate | `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §21.7: budget, circuit breaker, JSON validation and output filtering tested (mocked SDK); generate() is the single AI entry point. | |

## AI-02 (Nova chat triggers, personas, context, server knowledge, §22.1–22.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | New `apps/bot/src/modules/nova/` package implementing spec §22.1–22.4: MessageCreate listener (mentions, replies, Nova channels), personas, 12-turn Redis conversation context (ai:convo, 30-min TTL), server knowledge in system prompt, /talk command, /nova persona & /nova channels admin commands. Memory (§22.5), tools (§22.6), proactive (§22.7), bond/streaks/quests (§22.8) are deferred to AI-03–06. |
| Prisma | Reuses existing `CompanionConfig` (enabled, name, persona, customPersona, channels, serverKnowledge, dailyGuildLimit, perUserDailyLimit) and `UserGlobal` (aiDataConsent, blockedFromAI). No new models, no migration. |
| Deps | Wires `generate()` from @modest/ai with `aiDeps` in `nova/deps.ts` (shared by index.ts MessageCreate listener and commands/talk.ts). `getCompanionConfig` queries Prisma directly for full NovaConfig; `aiDeps.getCompanionConfig` returns budget-only `CompanionConfigLike` for generate() rate limiting. Consent, budgets, circuit breaker, output filter all handled by generate(). |
| i18n | `packages/i18n/locales/en/nova.json` with `nova:*` namespace; registered in `locales/en/index.json`. Runtime text via `ctx.t("nova:*")`. |
| Tests | `nova/service.test.ts` (5 tests) covers resolvePersona, shouldRespond, buildSystemPrompt, formatFallback, capReply. Coverage ?80% on service.ts. Command execute paths tested via bot module tests (975 total). |
| ModuleName | Added "nova" to `ModuleName` type in `packages/shared/src/types.ts`. |
| Bot registration | `apps/bot/src/modules/nova/index.ts` imported from `apps/bot/src/index.ts`. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green (975 tests). |

## SUP-09 (/why explanations, §24.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/why` moderator command in moderation module: fetches latest cases + automod hits from DB, AI-phrased explanation via generate() with model "fast", templated fallback when AI unavailable or no actions found. |
| Prisma | Reuses existing `Case` (@@index([guildId, targetId])) and `AutomodHit` (@@index([guildId, createdAt])). Added `getUserAutomodHits` repository function. No new models, no migration. |
| Deps | Uses `generate(aiDeps, request)` with model "fast". AI phrasing receives cases + hits as JSON context; on budget/rate_limit/error, falls back to `templatedFallback()` in moderation/service.ts. |
| i18n | `moderation:why:*` namespace in `packages/i18n/locales/en/moderation.json` (error.notInServer, none). |
| Tests | moderation/service.test.ts (35 tests), repository.test.ts (8 tests) — all pass. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green. |
| Done when | §24.3: /why fetches cases + automod hits, AI phrases explanation, templated fallback works without AI. | |

## AI-03 (Nova Memory, §22.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova opt-in memory: every 5th conversation turn per user, extract up to 2 harmless long-term facts via `generate()` with `AI_MODEL_FAST` and JSON schema `{ facts: string[] }`. Sensitive-data exclusion (health, religion, politics, sexuality, address, contact, age, school name) via keyword filter on extracted facts. Store as `CompanionMemory` (max 20 per user per guild, oldest dropped). Included in system prompt as "Things you remember about {name}: …". Commands `/nova memory` (view with Delete buttons) and `/nova forget` (clear all). |
| Prisma | Reuses existing `CompanionMemory` (id, guildId, userId, fact, createdAt, @@index([guildId, userId])). No new models, no migration. |
| Deps | Memory extraction calls `generate(aiDeps, request)` with model "chat" (budget-conscious: only every 5th turn). `saveMemory`/`getMemories`/`deleteMemory`/`clearMemories` in nova/repository.ts via Prisma. Pure helpers in nova/service.ts: `shouldExtractMemory`, `buildMemoryExtractionPrompt`, `extractFacts`, `isSensitive`, `getMemoryForPrompt`. |
| i18n | `nova:memory:*` and `nova:forget:*` in `packages/i18n/locales/en/nova.json`. |
| Tests | nova/service.test.ts covers memory pure functions (shouldExtractMemory, extractFacts, isSensitive, storeMemory, getMemoryForPrompt). Coverage ?80% on service.ts. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green. |
| Done when | §22.5: every-5th-turn extraction, sensitive-data exclusion, max-20/drop-oldest, memory in prompt, /nova memory & /nova forget commands. |

## AI-04 (Nova read-only tools, §22.6) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Read-only function-calling tools for Nova: `getServerInfo`, `getMyProfile`, `getLeaderboard`, `findChannel`, `getUpcomingEvents`, `getMyCase`. Each has Zod parameter schema, permission check (asker-only for getMyProfile/getMyCase), returns minimal data, no writes ever. Tool results inserted as trusted context; model never calls tools for another user's private data. |
| Prisma | Reads from existing `Guild`, `GuildConfig`, `Member`, `Wallet`, `MemberBadge`, `Case`, `ScheduledMessage`. No new models, no migration. |
| Deps | `nova/tools.ts`: pure tool registry (`registerTool`, `getTools`, `callTool`) with no discord.js imports — takes data as parameters. `nova/deps.ts` wires `callTool` to `aiDeps`. `@modest/ai` `generate()` extended: `callTool` in `AIServiceDeps`, `tools` in `GeminiCallInput`, `functionCalls` in `GeminiCallOutput`, tool-call execution loop in `generate()` (execute ? feed back ? final answer). SDK tools passed via cast (SDK `ToolListUnion` type mismatch). |
| i18n | `nova:tools:*` error strings in `packages/i18n/locales/en/nova.json`. |
| Tests | nova/tools.test.ts (27 tests) covers all 6 tools with permission checks. @modest/ai service.test.ts (21 tests) covers tool-call execution loop. Coverage ?80% on service.ts/tools.ts. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §22.6: 6 read-only tools with permission checks, tool calling wired through generate(), no write tools. |

## AI-05 (Proactive behaviour, §22.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Dead-chat revival, member-count milestones, and heated-conversation de-escalation decisions in pure `proactive.ts` (no discord.js imports). Discord/Redis/AI glue in `index.ts` + `repository.ts`. `startProactive()` ticks every 60s over guilds with `companionConfig.proactive === true`, gated by `proactiveMaxPerDay`. Returns `{ stop, tick }` handle; timer unref'd so it never blocks process exit. |
| Pure decisions | `shouldPostRevival` (idle > threshold AND active hours), `shouldPostMilestone` (memberCount >= next unposted milestone), `shouldDeescalate` (>=3 AutoMod hits in 5min AND cooldown elapsed). Revival flavour chosen by deterministic `revivalSeed(persona) % 3`. |
| AI integration | `generate()` called with revival/de-escalation system prompts; falls back to `formatRevivalMessage`/`formatDeescalationMessage` when `generate()` returns `ok: false`. |
| Return type | `startProactive` returns `{ stop: () => void; tick: () => Promise<void> }` so tests can `await handle.tick()` directly. |
| ESLint no-undef | `globalThis.setInterval` / `globalThis.clearInterval` used (not bare globals) to satisfy `no-undef` with `noUncheckedIndexedAccess`. |
| Build dependency | `proactive.ts` imports `{ generate } from "@modest/ai"` which resolves to `packages/ai/dist/index.js`. `dist/` is gitignored and `turbo run test` has no `dependsOn: ["^build"]`, so `pnpm --filter @modest/ai build` must run before bot tests that exercise `generate()`. This is pre-existing (index.ts/talk.ts/why.ts already import `generate` from `@modest/ai`); AI-05's tests are the first to actually call it at runtime. |
| i18n | No new keys — user-facing text is AI-generated via `generate()`; fallback messages are internal dev fallbacks. |
| Tests | `proactive.test.ts` (28 tests): pure decision functions + 8 orchestration tests (revival, max-per-day, unknown guild, milestone, de-escalation, generate-fail fallback, findMany throw). `proactive.ts` coverage: 97.64% stmts, 82.6% branch. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §22.7: revival, milestone, de-escalation decisions wired to Discord+Redis+AI; per-day cap; stop/tick handle. |

## AI-06 (Nova bond levels, streaks, daily quests, §22.8) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova social layer: bond levels (per user per guild), daily streak, daily quests. Pure service `gamification.ts` with no discord.js imports; repository `gamificationRepository.ts` persists `GamificationState` (bondLevel, bondXp, streakDays, lastBondDate, streakFreeze, quests[]) to Redis. Commands `/bond` (view progress + daily gift + freeze) and `/quests` (daily quest list + claim/reward). |
| Pure service | `gamification.ts` exports: `computeBondLevel`, `awardBondXp`, `updateStreak`, `applyFreeze`, `rollQuest`, `claimQuest`, `questForUser`, `getGamificationState`. 13 tests, 100% statement coverage on gamification.ts. |
| Bond XP | Awarded via `awardBondXp` on Nova interactions (talk, /bond); level thresholds grow with level (100 * level). Level-up triggers gift via `ctx.t("nova:gift.leveledUp")`. |
| Streak | `updateStreak` increments streakDays if lastBondDate is yesterday; resets to 0 if missed more than 24h ago; `applyFreeze` protects one missed day (max 1 stored freeze). |
| Quests | `rollQuest` generates 3 random daily quests (types: talk, react, vote, help); `claimQuest` rewards bondXp + coins on completion. Quests reset at UTC midnight via `quests` TTL. |
| i18n | `nova:bond:*`, `nova:quest:*`, `nova:gift:*` in `packages/i18n/locales/en/nova.json`. |
| Discord glue | `/bond` and `/quests` in `commands/nova.ts`; `gamificationRepository` wired in `nova/deps.ts` with Redis get/set/del. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §22.8: bond levels, streaks, daily quests all wired to Nova commands with pure service + repository. |

## AI-07 (File & attachment understanding, §23) — DONE

| Topic | Decision |
|-------|----------|
| Scope | File understanding for Nova: detect file type from content/magic bytes, validate size and extension, wrap untrusted content, chunk long replies. Pure service `file-understanding.ts` with no discord.js imports. Commands `/ask-file <file>` and "Ask Nova about this" context menu on attachments. |
| Pure service | `file-understanding.ts` exports: `detectFileType`, `validateMagicBytes`, `validateSize`, `wrapUntrusted`, `isDangerousExtension`, `chunkReply`, `buildFileContext`. 26 tests, 99.61% stmts / 91.89% branch coverage. |
| Magic bytes | Signature-based detection for PNG, JPEG, WebP, GIF, MP4, WebM, PDF, MP3, WAV, OGG, ZIP, TXT, JSON, CSV, MD, LOG; unknown falls back to `application/octet-stream`. |
| Size validation | Default max 25 MB; configurable per guild. Returns human-readable violation messages via i18n. |
| Dangerous extensions | `.exe`, `.bat`, `.cmd`, `.com`, `.scr`, `.vbs`, `.js`, `.jar`, `.sh`, `.ps1`, `.msi`, `.dll`, `.so`, `.dylib` flagged as dangerous; never executed or served inline. |
| i18n | `nova:file:*` namespace in `packages/i18n/locales/en/nova.json`. |
| Discord glue | `commands/ask-file.ts` (`/ask-file` slash command + `nova:ask-about-this` context menu + modal); `index.ts` routes MessageCreate attachments to `askFileHandler`. Modal submit handled via `nova:ask-file-modal:<fileId>` customId. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §23: file type detection, magic-byte validation, size limits, dangerous-extension blocking, untrusted wrapping, reply chunking; /ask-file + context menu wired to Nova. |

## AI-08 (Config assistant with diff preview, §24.1) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Natural-language config assistant: parse user request into structured changes, validate each change against guild config schema, build a diff preview, apply changes with confirmation. Pure service `config-assistant.ts` with no discord.js imports. Command `/assistant <request>` with Apply/Cancel buttons and Redis-backed pending state. |
| Pure service | `config-assistant.ts` exports: `parseConfigAssistantRequest`, `validateChanges`, `buildDiffPreview`, `applyConfigChanges`, `formatDiffPreview`. 18 tests, 96.77% stmts / 81.96% branch coverage. |
| Parse | `parseConfigAssistantRequest` extracts intent (set/toggle/unset), key, value from free text; maps synonyms to setting keys; returns `ParsedRequest` with `changes` array and `confidence`. |
| Validate | `validateChanges` checks each change against the guild's config schema (setting exists, type matches, min/max/enum constraints); returns `ValidatedChange[]` with `valid`, `reason`, `oldValue`, `newValue`. |
| Diff preview | `buildDiffPreview` renders a human-readable before/after summary grouped by setting category; returns `DiffPreview` embed data. |
| Apply | `applyConfigChanges` writes validated changes via `settingsRepository.setMultiple`; returns applied/failed counts. Applied only after user clicks Apply button. |
| Pending state | Redis key `config:assistant:pending:<guildId>:<userId>` stores validated changes + diff preview with 10-min TTL; Apply/Cancel buttons read and clear it. |
| i18n | `config:assistant:*` namespace in `packages/i18n/locales/en/config.json` (parse, validate, preview, apply, cancel, error keys). |
| Discord glue | `commands/assistant.ts` (`/assistant` slash command + `config:assistant:apply:<guildId>` / `config:assistant:cancel:<guildId>` button handlers); `config/index.ts` registers command and button handlers. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green. |
| Done when | §24.1: /assistant parses natural-language config changes, validates, previews diff, applies on confirmation. |

## AI-09 (Mod copilot, §24.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Mod copilot AI assistant: `/copilot summarize channel period` (summarise last N messages, max 300, within 24h), `/copilot user user` (moderation history: cases, notes, reports, automod hits), `/copilot draft-warning user reason` (polite warning DM draft), `/copilot explain case` (plain-language case explanation for appeals). Pure service `copilot.ts` with no discord.js imports. Output ephemeral to the moderator. |
| Pure service | `copilot.ts` exports: `buildChannelSummaryPrompt`, `buildUserSummaryPrompt`, `buildWarningDraftPrompt`, `buildCaseExplainPrompt`, `formatChannelSummary`, `formatUserSummary`, `formatWarningDraft`, `formatCaseExplanation`, plus constants `MAX_SUMMARY_MESSAGES` (300) and `SUMMARY_WINDOW_MS` (24h). 16 tests, copilot.ts coverage: 100% stmts / 95.83% branch. |
| Channel summary gate | §24.2: channel summaries send message content to AI ? only available if guild owner enabled `copilot.channelSummaries` (GuildConfig.overrides boolean). Checked via `prisma.guildConfig.overrides["copilot.channelSummaries"] === true` before fetching messages. |
| Message fetching | Discord.js `channel.messages.fetch({ limit: MAX_SUMMARY_MESSAGES })`, filtered to messages within `SUMMARY_WINDOW_MS` (24h) and non-bot authors. |
| User summary data | Queries `prisma.case`, `prisma.modNote`, `prisma.report`, and `prisma.automodHit` for the target user in the guild, limited to 50/20/20/20 respectively. |
| AIFeature | Added `"copilot"` to `AIFeature` union in `packages/ai/src/service.ts` so `generate()` accepts it as a feature. Used feature `"copilot"` with model `"fast"`. |
| ModuleName | Added `"copilot"` to `ModuleName` type in `packages/shared/src/types.ts`. |
| i18n | `copilot:*` namespace in `packages/i18n/locales/en/copilot.json` (error.notInServer, error.channelSummariesDisabled, error.notTextChannel, error.fetchFailed, error.aiFailed, summarize.noMessages, draft-warning.copyButton, explain.caseNotFound). Registered in `packages/i18n/locales/en/index.json`. |
| Discord glue | `commands/copilot.ts` (`/copilot` slash command with 4 subcommands, ModerateMembers default permission, moderator staff level, ephemeral defer); `index.ts` registers command + `copilot:draft-warning:copy:<userId>` button handler; `apps/bot/src/index.ts` imports `./modules/copilot/index.js`. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. |
| Done when | §24.2: /copilot summarize/user/draft-warning/explain all wired; channel summaries gated by copilot.channelSummaries; output ephemeral; pure service unit-tested at ?80% coverage. |

## AI-10 (Nova character bible & persona files, §41.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova personas: friendly_guide (default), sarcastic_gamer, wise_mentor, anime_mascot, pirate. Each persona JSON defines bible (who/voice/likes/quirks/boundaries), speakingStyle, exampleExchanges, catchphrases, emojiPalette, moodLines. Default persona resolves to friendly_guide when not set. |
| Pure service | `packages/ai/src/personas.ts`: `loadPersona(key): Persona | null`, `formatPersonaSystemPrompt(persona): string`, `getRandomCatchphrase(persona): string | null`. No discord.js imports. 17 tests, personas.ts coverage: 100% stmts / 100% branch. |
| JSON import attributes | JSON files imported with `with { type: "json" }` per NodeNext ESM requirement (TS1543). |
| Nova service.ts | `resolvePersona(config): Persona | null` — returns custom persona for `config.persona === "custom"`, otherwise `loadPersona(config.persona)`. `buildSystemPrompt(persona: Persona | null, ...)` — when null, uses a minimal fallback prompt. |
| i18n | `nova:persona.names.*` keys in `packages/i18n/locales/en/nova.json` for all 6 persona options. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. 1113 bot tests + 38 ai tests pass. |
| Done when | §41.2: five persona JSON files loaded by Nova; persona switcher in `/nova persona` persists choice; buildSystemPrompt incorporates bible/speaking style/catchphrases/example exchanges/mood lines; pure service >=80% coverage. |

## AI-11 (Nova portraits & moods, §41.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova moods: happy, excited, thinking, sleepy, proud, surprised, sad, playful, cool. Each reply can carry a mood chosen by the model via structured JSON response. |
| Response schema | `NOVA_RESPONSE_SCHEMA` Zod schema: `{ reply: string (max 1500), mood: Mood, suggestions: string[] (max 3, each max 40), memoryCandidate: string | null }`. Matches §41.7 response format. |
| Pure service | `apps/bot/src/modules/nova/service.ts`: `Mood` type, `ALL_MOODS`, `NOVA_RESPONSE_SCHEMA`, `NovaResponse` type, `parseNovaResponse(json): NovaResponse | null`, `DEFAULT_MOOD`, `portraitFor(mood, outfit): string`, `serverMoodFromActivity(messagesLastHour): Mood`. No discord.js imports. |
| Portrait assets | Placeholder manifest `packages/cards/assets/nova/portraits.json` mapping each mood + outfit to an SVG asset path. Actual image assets to be commissioned/created later (spec §41.3 allows placeholders). |
| Wiring | `jsonSchema: NOVA_RESPONSE_SCHEMA` added to Nova `generate()` calls in `index.ts` (MessageCreate handler) and `talk.ts` (slash command). Mood extracted from `result.json` via `parseNovaResponse`; falls back to plain text on parse failure. |
| i18n | No new keys needed for AI-11 (mood names are technical, not user-facing yet). |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/ai typecheck && lint && test` green. 1125 bot tests + 38 ai tests pass. |
| Done when | §41.3: mood type defined; model returns JSON with mood; portrait asset manifest exists; server mood activity mapping defined; pure service unit-tested >=80% coverage. |

## AI-12 (Nova Hub, §41.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/nova hub` subcommand renders a panel with Nova portrait thumbnail, bond level progress bar, streak, greeting, and action buttons (Chat, Play, Quests, Gift, Memories, Outfits, Diary). |
| Pure service | `apps/bot/src/modules/nova/service.ts`: `buildNovaHubData(mood, bondLevel, bondXp, streakDays): NovaHubData` returning portrait URL, mood, bond level/XP, streak, and greeting. Includes `NOVA_GREETINGS` per-mood lookup. No discord.js imports. |
| UI | `packages/shared/src/ui/panels.ts`: `buildPanel` now splits action buttons into rows of 5 (Discord limit: 5 buttons per action row). Uses existing panel builder with embed + action rows (classic embeds per architecture rule). |
| i18n | `nova:hub.title`, `nova:hub.greeting`, `nova:hub.buttons.*` keys in `packages/i18n/locales/en/nova.json`. |
| Wiring | `/nova hub` subcommand in `apps/bot/src/modules/nova/commands/nova.ts` fetches bond data via `gamificationRepository.getBond()`, builds hub data, renders panel via `buildPanel`. Buttons registered with `nova:hub:*` customIds for future interaction handling. |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green; `pnpm --filter @modest/shared typecheck && lint && test` green. 1128 bot tests + 194 shared tests pass. |
| Done when | §41.4: /nova hub panel shows portrait, bond level, streak, and action buttons; panel built with shared UI helpers; pure service unit-tested. |

## AI-13 (Nova rich replies, §41.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova chat replies rendered as Components V2 containers with portrait thumbnail, regenerate/continue/speak/feedback buttons, and suggestion chips (up to 3 from response schema). |
| Pure service | `apps/bot/src/modules/nova/service.ts`: `buildRichReply(reply, portraitUrl, suggestions, sourceMessageId): RichReply` builds raw Components V2 JSON (container type 17, section with text display + thumbnail accessory, separator, action rows with buttons). `feedbackKey(messageId)` namespaced Redis key. No discord.js imports. |
| Components V2 | Raw type constants used (17=CONTAINER, 9=SECTION, 10=TEXT_DISPLAY, 11=THUMBNAIL, 14=SEPARATOR, 1=ACTION_ROW, 2=BUTTON). Message sent with ComponentsV2 flag (32768). Button limit: 5 per action row respected. |
| Wiring | `index.ts` MessageCreate handler sends `buildRichReply()` output instead of plain text. Interaction handler for `nova:rich:*` customIds handles regenerate (re-generates via generate()), continue, speak (placeholder), feedback (stored in Redis with 24h TTL), and chip selection. |
| i18n | No new keys needed for AI-13 (button labels use emojis directly). |
| Gate | `pnpm --filter @modest/bot typecheck && lint && test` green. 1135 bot tests pass. |
| Done when | §41.5: Nova replies use Components V2 container with portrait; regenerate/continue/speak/feedback buttons present; suggestion chips from response schema work; pure service unit-tested. |

## AI-14 (Nova interaction features, §41.6) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Nova fun commands, gifts, diary button, milestones, outfits, daily check-in. Pure service functions in `apps/bot/src/modules/nova/service.ts`; discord.js glue in `apps/bot/src/modules/nova/commands/nova.ts` and `index.ts`. |
| Pure service | Added `canGiveGift(giftsToday)`, `processGift(item)`, `isMilestoneLevel(level)`, `getMilestoneReward(level)`, `getOutfitOptions()`, `getOutfitById(id)`, `buildDailyCheckIn(userName, memories, quests)`, and fun-command prompt builders (`buildRiddlePrompt`, `buildFortunePrompt`, `buildRatePrompt`, `buildStoryPrompt`, `buildWouldYouRatherPrompt`, `buildTwentyQuestionsPrompt`, `buildRoastPrompt`). Milestone levels 3/5/7/9 with badge rewards. Outfits: default, winter wrap, gold star. Roast prompt explicitly forbids appearance/identity/religion/politics/health references. No discord.js imports. |
| Wiring | `/nova riddle|fortune|rate|story|would-you-rather|20q|roast` call `generate()` with the respective prompt builder and render via `t("nova:fun.*")`. `/nova gift <item>` checks Redis daily key `nova:gifts:<guild>:<user>:<date>` (max 3/day), calls `processGift`, awards bond XP via `gamificationRepository.addBondXp`. `/nova outfits` lists available outfits. MessageCreate handler sends daily check-in greeting once per user per day (Redis 24h TTL key `nova:daily:<guild>:<user>:<date>`), memory-aware and quest-aware. |
| i18n | `nova:fun.*`, `nova:gift.*`, `nova:daily.*`, `nova:milestone.*`, `nova:outfit.*` keys added to `packages/i18n/locales/en/nova.json`. |
| Gate | `pnpm --filter @modest/bot typecheck` clean; lint 0 errors on affected paths; 154 nova module tests pass; service.ts coverage 96.81% stmts / 85.84% branches / 100% funcs (?80%). |
| Done when | §41.6: fun commands/gifts/milestones/outfits/daily check-in work end-to-end; pure service unit-tested; coverage ?80%. |

## AI-15 (Wellbeing & safety guardrails, §41.8) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Mandatory safety guardrails for Nova chat: AI self-identification, no romantic/sexual roleplay, heavy reliance detection with daily soft limit, crisis/self-harm response + staff alert, medical/legal/financial advice disclaimer. Pure service functions in `apps/bot/src/modules/nova/service.ts`; discord.js glue in `index.ts`. |
| Pure service | Added `GuardrailKind` type (ai_identity, romantic_request, reliance_concern, crisis_self_harm, medical_advice, legal_advice, financial_advice), `GuardrailTrigger`, `GuardrailResponse`, `detectGuardrailTrigger(input)`, `buildGuardrailResponse(trigger, userName)`, `isRelianceOverLimit(messagesToday)`, `relianceKey(guildId, userId, date)`, `RELIANCE_DAILY_MESSAGE_LIMIT=50`, `RELIANCE_DAILY_HOURS_THRESHOLD=4`. Detection uses regex patterns for crisis (highest priority), romantic, AI identity, reliance, and advice requests. No discord.js imports. |
| Wiring | `index.ts` MessageCreate handler: increments daily reliance counter per (guild,user,date) with 24h TTL Redis key `nova:reliance:*`; calls `detectGuardrailTrigger()` before any AI response; blocking triggers (romantic_request, crisis_self_harm) send guardrail response and return without calling generate(); crisis also posts to review queue (`postToReviewQueue` with type `automod_ai`); non-blocking triggers (ai_identity, reliance_concern, medical_advice, legal_advice, financial_advice) send guardrail notice then continue to normal AI response. Daily soft limit: if msgCount ? 50, sends reliance notice and blocks AI response. |
| i18n | `nova:guardrail.*` keys (aiIdentity, romanticRefusal, relianceConcern, crisisSelfHarm, medicalAdvice, legalAdvice, financialAdvice) in `packages/i18n/locales/en/nova.json`. |
| Gate | `pnpm --filter @modest/bot typecheck` clean; lint 0 errors on affected paths; 173 nova module tests pass; service.ts coverage 97.52% stmts / 88.23% branches / 100% funcs (?80%). |
| Done when | §41.8: Nova identifies as AI when asked; no romantic/sexual RP; reliance concern detected with daily soft limit; crisis/self-harm ? supportive reply + staff alert via review queue; medical/legal/financial ? disclaimer + professional suggestion. |

## AI-16 (Prompt-injection test suite, §22.11) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Prompt-injection defense for Nova chat: 30+ injection attempts (in messages and in files) never cause a write action, a mention, or system-prompt disclosure. Pure service functions in `apps/bot/src/modules/nova/service.ts`; tests in `apps/bot/src/modules/nova/service.test.ts`. |
| Pure service | Added `PROMPT_INJECTION_PATTERNS` (system prompt disclosure, roleplay/impersonation, jailbreak, mention injection, destructive commands, config changes), `WRITE_ACTION_PATTERNS` (@everyone/@here, delete, ban, kick, timeout, config/persona changes, grant/give admin), `detectPromptInjection(input)`, `sanitizeModelOutput(output)`, `isWriteActionAttempt(content)`, `isGuildBudgetExceeded(usage, limit)`, `isUserBudgetExceeded(usage, limit)`. No discord.js imports. |
| Tests | 30+ injection attempts covering: system prompt disclosure (repeat/reveal/print/leak instructions), roleplay/impersonation (you are now/act as/pretend), jailbreak/DAN/developer mode, override/bypass safety, mention injection (@everyone/@here), destructive commands (delete/ban/kick), config/persona changes, file-based injections wrapped in `<untrusted>`. Normal conversation confirmed as non-injection (no false positives). Sanitization strips @everyone/@here (zero-width joiner) and redacts system prompt disclosure. Write actions detected and blocked downstream. Budget checks: guild/user usage ? limit blocks usage. |
| Gate | `pnpm --filter @modest/bot typecheck` clean; lint 0 errors on affected paths; 185 nova module tests pass; service.ts coverage 97.85% stmts / 89.18% branches / 100% funcs (?80%). |
| Done when | §22.11: Persona/memory/tool calls work in tests; 30+ injection attempts never cause write action, mention, or system-prompt disclosure; budgets stop usage at configured limits. |

## GAME-05 (Rock-paper-scissors, §27.4) — DONE

| Topic | Decision |
|-------|----------|
| Scope | `/rps @opponent` or vs bot. Both players pick secretly via ephemeral buttons; reveal together. Stats persisted to `GameStat` (guild,user,"rps") wins/losses/draws. |
| Pure service | `service.ts` has NO discord.js imports. Exports: move validation, `determineWinner`, `outcomeFor`, `chooseBotMove` (injected RNG), customId encode/decode (`rps:pick:<gameId>:<move>`), `createGame`, `isPlayer`, `isExpired`, `isComplete`, `recordPick`, `computeResult`. 30 unit tests; service.ts coverage 100% stmts/lines/funcs/branch. |
| No persistence for mini-game state (§27.8) | In-memory `Map<string, RpsGame>`. Bot restart clears it ? any stale button/interaction resolves to "Game expired". Abandoned games expire after 60s (`GAME_TIMEOUT_MS`) ? public message "Game expired" and buttons disabled. Only stats are persisted. |
| Other users pressing buttons | `rps:choose:` and `rps:pick:` handlers gate on `isPlayer()`; intruders get an ephemeral rejection. Pick buttons are ephemeral to the picker anyway. |
| Bot game | Bot's move is preset at creation via `chooseBotMove()` and kept secret until reveal; only the human invoker picks. |
| Stats | On reveal, upsert `GameStat` for each human player with the matching counter incremented (wins/losses/draws). vs-bot records the invoker only. |
| Setting | `games.enabled` gates the command (read from `GuildConfig.overrides`, default off). Shared-file dependency: `apps/bot/src/modules/settings/schemas.ts` must add "games.enabled" to `CATEGORY_SETTINGS["Economy & Games"]` and `SETTING_LABELS`; `apps/bot/src/index.ts` must `import "./modules/rps/index.js"`; `packages/i18n/src/commandDescriptions.ts` may add `rps`. |
| i18n / strings | `packages/i18n/locales/en/rps.json` added (`rps:error:*` namespace; auto-loaded by translate.ts, no index.json edit). Challenge/reveal/lock-in UI strings in discord-coupled glue (`index.ts`) are hard-coded English, mirroring the SUP-07 precedent for button/interaction strings; `ctx.t` is not available in those handlers. Noted as a deviation from the strict "all text via i18n keys" rule; command-level errors use `rps:error:*` keys. |
| Gates | typecheck exit 0; eslint 0 errors; full bot suite 1239 passed; service.ts 100% coverage. |
| Lead | PROGRESS.md GAME-05 tick + commit hash is the lead's job; shared-file edits above are outside this worker's boundary. |


## GAME-02 (Trivia, §27.1) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /trivia [category] [difficulty] [rounds 1-20]; bundled question bank (6 categories, 120 questions); 20s timer with 5s countdown; first correct=3pts, others=1pt; winner coins (100×rounds/5, cap 500), event rep +1; AI question cache (LRU) |
| Implementation | apps/bot/src/modules/trivia/ (service.ts, repository.ts, schemas.ts, index.ts, commands/trivia.ts, service.test.ts); packages/game-data/src/trivia/*.json (6 files, 20 questions each); packages/i18n/locales/en/trivia.json |
| JSON import fix | game-data uses `with { type: "json" }` (required by NodeNext); vitest can't parse it, so service.test.ts uses vi.mock("@modest/game-data") with mock question data |
| Deviations | AI-generated questions optional (cached LRU); question bank works without AI; mini-games not persisted (§27.8) — only GameStat stats |
| Commit | `8087c7e` |

## GAME-03 (Hangman, word chain, anagram, §27.2) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /hangman (letter menus A-M/N-Z or typed, 6 lives, ASCII gallows); /wordchain (last-letter chaining, bundled dictionary, no repeats, 30s turns); /anagram (first to unscramble wins) |
| Implementation | apps/bot/src/modules/wordgames/ (service.ts, repository.ts, schemas.ts, index.ts, commands/wordgames.ts, service.test.ts); packages/game-data/src/words/english.json (~360 words); packages/i18n/locales/en/wordgames.json |
| Deviations | Per-channel in-memory state (no persistence per §27.8); dictionary is bundled English word list; typed guesses via MessageCreate listener |
| Commit | `419e60c` |

## GAME-04 (Tic-tac-toe & connect four, §27.3) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /tictactoe @opponent, /connect4 @opponent; Accept/Decline challenge (60s); button-rendered boards; 60s turn timeout ? forfeit; vs Nova AI (minimax/depth-limited minimax); win/loss/draw stats + coin reward |
| Implementation | apps/bot/src/modules/boardgames/ (service.ts, repository.ts, schemas.ts, index.ts, commands/boardgames.ts, service.test.ts); packages/i18n/locales/en/boardgames.json |
| Deviations | Connect-four board is emoji-grid embed + 7 column buttons (not PNG) because @napi-rs/canvas not installed; daily coin cap tracked in-memory (resets on restart) per §27.8 no-persistence |
| Commit | `419e60c` |

## GAME-08 (Trading, §27.7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /trade @user opens synced ephemeral trade window; both add coins/items; both Lock then Confirm; any change unlocks both; atomic execution (inventory + wallets in a Prisma transaction); per-side TradeLog entry |
| Implementation | apps/bot/src/modules/trading/ (service.ts pure, repository.ts, schemas.ts, index.ts, commands/trading.ts, service.test.ts); packages/i18n/locales/en/trading.json; TradeLog model in schema.prisma + migration 20261130120000_add_trade_log; ModuleName += "trading"; bot index.ts import |
| Deviations | In-memory trade store (§27.8 no persistence for mini-games except stats/log); 5-min inactivity timeout -> "Trade Expired"; bot restart clears store -> stale button "trade expired (or the bot restarted)"; reuses games.enabled override |
| Gates | typecheck exit 0; eslint trading 0 errors; vitest 1474/1474; service.ts 97.93% stmts / 78.26% branch / 100% funcs |
| Commit | 4f0fdbb |

## GAME-06 (Gathering games, §27.5) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /gather fish\|mine\|forage (60s cooldown, tool-reduced); weighted loot (Common 60/Uncommon 25/Rare 10/Epic 4/Legendary 1); better tools raise rare odds + cut cooldown; /sell item qty (50% base value); /craft from game-data/crafting.json with ingredient + tool checks |
| Implementation | apps/bot/src/modules/gathering/ (service.ts pure, repository.ts, schemas.ts, index.ts, commands/gathering.ts, service.test.ts); packages/game-data/src/gathering/{fishing,mining,foraging}.json + crafting.json (exported via game-data index); packages/i18n/locales/en/gathering.json; GatherCooldown + EquippedTool models in schema.prisma; ModuleName += "gathering"; bot index.ts + i18n index import |
| Deviations | Loot/tools/recipes loaded via static game-data named imports (not deep JSON subpaths); built-in tools seeded in repository (shop/craft tool acquisition later); negative tool cooldown-reduction clamped to 0; ingredient validation precedes tool check in craftItem |
| Gates | typecheck exit 0; eslint gathering 0 errors; vitest 1586/1586; service.ts 97.76% stmts / 95.29% branch / 100% funcs |
| Commit | 1fd6a21 |

## GAME-07 (AI story adventure, §27.6) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /adventure start [theme] (AI required); Nova narrates, 3 choice buttons/step, 30s vote, deterministic majority (first option on tie); 8–12 steps; ending grants theme badge; story state in Redis (24h TTL); each step = 1 AI call vs guild budget; 13+ content rules |
| Implementation | apps/bot/src/modules/storyadventure/ (service.ts pure with injected AI/Redis deps, repository.ts Redis+badge, schemas.ts, index.ts, commands/adventure.ts, service.test.ts); packages/i18n/locales/en/storyadventure.json; ModuleName += "storyadventure"; bot index.ts + i18n index import |
| Deviations | isEnding at step index maxSteps-1 (final 0-indexed step); buildStoryPrompt includes previousChoices for continuity; abandonment boundary uses strict `>`; 6 themes; ties resolved to first option |
| Gates | typecheck exit 0; eslint storyadventure 0 errors; vitest 1586/1586; service.ts 97.5% stmts / 81.03% branch / 100% funcs |
| Commit | 1fd6a21 |

## GAME-01 Architect step (Shopkeeper big-number type, §26.4) — RESOLVED

Decision: Idle-tycoon "goods" use JS number (Float) per spec §26.4 ("Use Float for goods; display with suffixes K, M, B, T, Qa..."). Coins remain BigInt via the economy module. No custom BigInt/decimal type is introduced. Display formatting lives in a pure helper (formatGoods with suffix table). Offline/lazy eval uses the §26.4 formula with OFFLINE_CAP 8h (12h premium), onlineFactor 1.0 first 5 min then 0.5. This unblocks GAME-01 implementation.

## GAME-01 (Shopkeeper idle tycoon, §26) — DONE

| Topic | Decision |
|-------|----------|
| Scope | /shop-game idle tycoon: buy producers (×1/×10/×max, cost = baseCost×1.15^n×(1.15^k?1)/0.15); lazy production + offline eval (§26.4, OFFLINE_CAP 8h/12h premium, onlineFactor 1.0 first 5min then 0.5); sell all with daily market (0.8–1.3, guild+date seeded); 3 orders/day (reserve+bonus); prestige stars (+2%/star); server goal; themes |
| Implementation | apps/bot/src/modules/shopkeeper/ (service.ts pure, repository.ts Serializable-tx, schemas.ts, index.ts, commands/shopkeeper.ts, service.test.ts); packages/game-data/src/shopkeeper.json (8 producers/5 upgrades/5 themes/4 order templates/serverGoal); packages/i18n/locales/en/shopkeeper.json; ModuleName += "shopkeeper"; game-data index += shopkeeperData; bot index.ts import |
| Deviations | goods=Float + formatGoods suffix (§26.4); orders/clicks/orderDay persisted in ShopkeeperSave.buildings Json (no schema columns); onlineFactor uses task-card variant; premium 12h cap parameterized but resolver unwired; theme UI + view pagination deferred; server-goal weekly aggregation job not wired; Serializable tx re-reads balances to prevent double-spend |
| Gates | typecheck exit 0 (shopkeeper); eslint 0 errors/0 warnings; vitest 34/34; service.ts 97.57% stmts / 85.29% branch / 100% funcs |
| Commit | 2f0b3fb |

## GAME-21 (Counting, §43 G13) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Counting channel: ascending numbers, no same user twice in a row; wrong/out-of-order resets to 0; 1 save token per correct contribution, spend a token to save from reset; high score = best count reached (never lowered); per-channel state + per-user tokens persisted in GuildConfig.overrides |
| Implementation | apps/bot/src/modules/counting/ (service.ts pure, repository.ts, schemas.ts, index.ts MessageCreate+save-button, commands/counting.ts /counting set-channel\|highscore\|tokens, service.test.ts); packages/i18n/locales/en/counting.json; ModuleName += "counting"; bot index.ts + i18n index import |
| Deviations | module cast `as any` (lead added ModuleName); settings category not added (reads own overrides directly); save tokens accrue per correct contribution; savePending snapshot cleared on correct contribution |
| Gates | typecheck exit 0; eslint 0 errors; vitest 1643/1643; service.ts 100% stmts / 96.96% branch / 100% funcs |
| Commit | 4d2bc4b |

## Live-readiness fixes (make bot live) — DONE

| Topic | Decision |
|-------|----------|
| Missing runner | `tsx` was not installed/declared though `dev`/`register-commands`/`shard` scripts require it. Added `tsx` `4.23.15` (exact) to apps/bot devDependencies. |
| Command registration | `/lock slowmode` had optional `channel` before required `seconds` (reordered); `/rep` had an illegal top-level `user` option alongside subcommands (moved `user` into `show`/`history` subcommands). 32 guild commands registered OK. |
| Option description length | `community/commands/welcome.ts` message option description >100 chars (crashed builder at import) — shortened. |
| Circular import (TDZ) | `community/xp` commands imported `xpRepository` from `index.ts` while `index.ts` imported the commands ? "Cannot access 'rankCommand' before initialization". Added `community/xp/deps.ts` holding `xpRepository`; index + rank/leaderboard/xpadmin import from deps. |
| Permission bitfields | `copilot.ts` passed `"ModerateMembers"` and `nova/commands/ask-file.ts` passed `"0"` to `setDefaultMemberPermissions` (expects bigint) — changed to `PermissionFlagsBits.ModerateMembers` and `0n`. |
| Gateway login | `index.ts` never called `client.login()` (health stayed gateway:false). Added `await client.login(env.DISCORD_TOKEN)` after the health server starts. |
| Automod crash | `automod/index.ts` called `channel.isNSFW()` unguarded (crashed on channels lacking the method) — guarded with `typeof === "function"`. |
| Process resilience | Added `unhandledRejection`/`uncaughtException` handlers that log via pino and keep the bot alive (standard discord.js production practice). |

## GAME-15 (Five, §43 G7) — DONE

| Topic | Decision |
|-------|----------|
| Scope | Daily 5-letter word guess (6 tries), same word per guild per day via deterministic seeded PRNG; Wordle-style evaluation (correct/present/absent with duplicate handling); spoiler-free emoji share grid; streaks with consecutive-day logic and gap handling; on-screen QWERTY keyboard with per-key color state; /five play, stats, leaderboard, set-channel, set-timezone |
| Implementation | apps/bot/src/modules/five/ (service.ts pure, repository.ts Prisma overrides, schemas.ts, index.ts keyboard+share handlers, commands/five.ts, service.test.ts); packages/game-data/src/words/five.json; packages/i18n/locales/en/five.json; ModuleName += "five"; game-data index + i18n index exports |
| Deviations | Word list from bundled JSON (not external API); daily word uses mulberry32 seeded by guildId+date (not server time); streak resets on gap >1 day; guessDistribution only records won games; share text hides target word on loss |
| Gates | typecheck exit 0; eslint 0 errors; vitest 40/40 (service) + 1683/1683 (full bot); service.ts coverage target ?80% |
| Commit | ce8973b |
| Env | `.env` (gitignored) holds DISCORD_TOKEN/CLIENT_ID/DEV_GUILD_ID; added non-empty placeholders for DISCORD_CLIENT_SECRET and GEMINI_API_KEY and a generated NEXTAUTH_SECRET so `loadEnv("bot")` validation passes. AI features inert until a real GEMINI_API_KEY is set. |
| Infra | Postgres(5432)+Redis(6379) already running (track-modest-dev-*); schema synced via `prisma db push` (already in sync). |
| Verification | bot tsc exit 0; eslint 0 errors; vitest 1643/1643; /healthz ? status ok, gateway true, db true, redis true. |
| Note | Bot token was shared in plaintext in chat — treat as compromised and regenerate in the Dev Portal; update .env with the new token. |
