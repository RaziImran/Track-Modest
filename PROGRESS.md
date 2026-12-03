# Track Modest — Master Feature Checklist (PROGRESS.md)

Copy of spec §45. Tick each ID when done, with date & commit hash.

### Core platform (CORE)
- [x] CORE-01 Monorepo, TypeScript strict, lint, CI (4, 35) — 74bfff1
- [x] CORE-02 Env validation, logging, Sentry (5.4, 6.11, 36.4) — 4cdd5f2
- [x] CORE-03 Command registry, interaction router, middleware, error codes (6.2–6.3) — 3638e07
- [x] CORE-04 Staff levels & hierarchy checks (6.4) — 49daee1
- [x] CORE-05 Component ID encoding & ownership checks (6.5) — 2b0bba0
- [x] CORE-06 Standard replies, confirm pattern, cooldowns (6.6–6.8) — 79b202a
- [x] CORE-07 Module enable/disable (6.9) — eb38632
- [x] CORE-08 Database schema & migrations (7) — 5c59423
- [x] CORE-09 Redis keys & caching (7.3) — 5c59423
- [x] CORE-10 Worker app with BullMQ & recovery sweeps (3, 10.7) — 4e9d91d
- [x] CORE-11 UI helpers: panels, progress bars, numbers, timestamps, Components V2 (39) — e8f0c59
- [x] CORE-12 Hub `/menu` with tabs and red-dot indicators (39.5) — 34a1fa4
- [x] CORE-13 i18n with localized command descriptions (31) — f1c2e48
- [x] CORE-14 Health checks, graceful shutdown, metrics (36.3—36.4) — 041524e

### Configuration (CFG)
- [x] CFG-01 Size tiers auto-detect + override (8.2) — db88825
- [x] CFG-02 Strictness levels (8.2) — db88825
- [x] CFG-03 Resolver with full base table + size scaling + overrides + channel overrides + trust shift (8.3–8.6) — db88825
- [x] CFG-04 Config history & undo (8.7) — 2832b76
- [x] CFG-05 Adaptive size suggestions (8.8) — 0837e22
- [x] CFG-06 Strictness recommendations (8.9) — 0bad439
- [x] CFG-07 Temporary boost (8.10) — 31c14f4
- [x] CFG-08 Setup wizard with presets & preview (9.1–9.4) — 821e23d
- [x] CFG-09 `/settings` panel with categories, custom badges, reset (9.5) — ad98727

### Moderation (MOD)
- [x] MOD-01 `/warn` with points & reason templates (10.1–10.2) — 37180e7
- [x] MOD-02 `/timeout` & `/untimeout` with duration parsing (10.1) — c60919f
- [x] MOD-03 `/kick` (10.1) — feeb154
- [x] MOD-04 `/ban` incl. by ID, message deletion, tempban (10.1, 10.7) — 0a8dfc3
- [x] MOD-05 `/softban`, `/unban` with autocomplete (10.1) — f53ecea
- [x] MOD-06 `/massban` with confirmation (10.1) — c2eb839
- [x] MOD-07 `/purge` (any/user/bots/links/attachments/contains/regex), 14-day handling (10.1) — 5b4e0bc
- [x] MOD-08 `/lock`, `/unlock`, `/lockdown`, `/slowmode`, `/nick` (10.1) — 011583c
- [x] MOD-09 Moderate user & Moderate message context menus with quick panels (10.1) — 7bbd5df
- [x] MOD-10 Case system: numbering, view, edit, delete, history (10.1, 10.3) — 44c5832
- [x] MOD-11 DM before removal with appeal link (10.3) — 8209871
- [x] MOD-12 Undo for all action types (10.4) — 45b03a3
- [x] MOD-13 Warning points with expiry & escalation ladder (10.5–10.6) — 0abbaf9
- [x] MOD-14 `/modstats` (10.1, 14.4) — 4943436
- [x] MOD-15 Mod notes (14.1) — 334a4d5
- [x] MOD-16 Reports with queue, claim, escalation, reporter feedback (14.2) — 6cc01ed
- [x] MOD-17 Appeals via dashboard (14.3) — 8d2c98a
- [x] MOD-18 Staff activity in weekly report (14.5) — 7c823db
- [x] MOD-19 Permission Doctor with one-click fixes (14.6) — 47a56bf
- [x] MOD-20 Rule simulator (14.7) — f891dc5

### AutoMod (AM)
- [x] AM-01 Exemptions (11.2) — b1c225d
- [x] AM-02 Phishing/scam link detection + hourly list refresh + report-domain (11.2, 11.9) — b1c225d
- [x] AM-03 Invite filtering (own-server invites allowed) (11.2) — b1c225d
- [x] AM-04 Link policy allow/allowlist/block (11.2) — b1c225d
- [x] AM-05 Mention spam (11.2) — b1c225d
- [x] AM-06 Message rate spam (11.2) — b1c225d
- [x] AM-07 Duplicate & cross-channel spam (11.2) — b1c225d
- [x] AM-08 Bad-word filter with normalization, leetspeak, Scunthorpe allowlist, per-language lists (11.3) — b1c225d
- [x] AM-09 Caps/emoji/newlines/zalgo (11.2) — b1c225d
- [x] AM-10 Custom rules with re2 regex & shadow flag (11.5) — b1c225d
- [x] AM-11 Actions, public notice, DM explanation, log with Undo/False positive, repeat escalation (11.4) — b1c225d
- [x] AM-12 AI context review ? review queue (11.6) — aa1ea61
- [x] AM-13 Media scan ? review queue (11.7) — aa1ea61
- [x] AM-14 Native Discord AutoMod sync (11.8) — b1c225d
- [x] AM-15 Dangerous file warnings (23.4) — b1c225d

### Protection (SEC)
- [x] SEC-01 Join-spike detection with baseline (12.1) — 198d850
- [x] SEC-02 Suspicion scoring & raid actions with alert buttons (12.1) — 7f71c6a
- [x] SEC-03 Verification: button, captcha, quiz, account-age, kick-after (12.2) — 322df00
- [x] SEC-04 Anti-nuke via audit log with trusted users & bot-add protection (12.3) — c30453a
- [x] SEC-05 Compromised account detection (20.6) — 66124ed
- [x] SEC-06 Risk score (15.1) — 6803fc0
- [x] SEC-07 Mod Review Queue with claim (15.2) — 9c33d2b
- [x] SEC-08 Raid prediction (15.3) — 67e2bfc
- [x] SEC-09 Shadow mode for rules & profiles (15.4) — 0f19891
- [x] SEC-10 Shared ban network (2-guild confirmation, appeals) (15.5) — f272156

### Logging (LOG)
- [x] LOG-01 Message edit/delete/bulk delete (13.1) — 9cab6d8
- [x] LOG-02 Member join/leave/nick/avatar with invite tracking (13.1–13.2) — 70f067e
- [x] LOG-03 Roles, channels, voice, invites, server, emoji logs (13.1) — 06b91cc
- [x] LOG-04 Per-category channels, ignore lists, size-based verbosity, batching via webhooks (13.1–13.2) — 42283e6
- [x] LOG-05 Ghost ping detection (13.2) — a3f3317

### Member support (SUP)
- [x] SUP-01 Tickets: panel, categories, questions, claim, transcripts, ratings, auto-close (18.1) — 937d453
- [x] SUP-02 Modmail with multi-server picker, anonymous replies, block (18.2) — 9472e3b
- [x] SUP-03 Custom commands & auto-responders (18.3) — a7ee422
- [x] SUP-04 Embed builder (18.4) — 4e7b8ed
- [x] SUP-05 Scheduled & recurring messages (18.5) — 4e7b8ed
- [x] SUP-06 Sticky messages (18.6) — 47ddf2d
- [x] SUP-07 Help channels with ✅ Solved flow (20.2) — e256b08
- [x] SUP-08 New member onboarding tour (39.7) — 7f8d899
- [x] SUP-09 `/why` explanations & Nova server knowledge answers (24.3, 22.4) — 614fb14

### Community (COM)
- [x] COM-01 Welcome/goodbye with image cards (16.1) — 23d3d7c
- [x] COM-02 Auto-roles (16.2) — c3215a1
- [x] COM-03 Role menus (buttons/select/reactions, modes, requirements) (16.3) — 259c614
- [x] COM-04 XP & levels, voice XP, multipliers, level roles, `/rank`, leaderboards (16.4) — 74eccc5
- [x] COM-05 Starboard (17.1) — b5a10f0
- [x] COM-06 Birthdays (17.2) — e09e078
- [x] COM-07 Polls (17.3) — d12ebea
- [x] COM-08 Giveaways (17.4) — d12ebea
- [x] COM-09 Suggestions (17.5) — 9472e3b
- [x] COM-10 Temp voice channels (18.7) — a7ee422
- [x] COM-11 Social feeds (19.1) — 7f8d899
- [x] COM-12 Outgoing webhooks (19.2) — 2e0ce61
- [x] COM-13 Backups & restore (19.3) — a281b58
- [x] COM-14 Analytics & weekly report (19.4–19.5) — 41b94d3
- [x] COM-15 Friends, rivals, gifting (40.5) — 39c7efa

### Reputation (REP)
- [x] REP-01 Earning sources with caps (20.2) — 4b9f8fe
- [x] REP-02 Multipliers & anti-farming (20.3) — 4b9f8fe
- [x] REP-03 Penalties & undo restore (20.4) — 4b9f8fe
- [x] REP-04 Ranks, rank roles, perks (20.5) — 4b9f8fe
- [x] REP-05 Trust shift into config resolver (20.6) — 4b9f8fe
- [x] REP-06 /rep commands, transparency, hidden negatives (20.7–20.8) — 4b9f8fe

### AI & Nova (AI)
- [x] AI-01 Shared AI layer: consent, budgets, circuit breaker, output filter, usage records (21) — 61e3b8b
- [x] AI-02 Nova chat triggers, personas, context, server knowledge (22.1–22.4) — 614fb14
- [x] AI-03 Memory with sensitive-data exclusion & user controls (22.5) — 9355f2f
- [x] AI-04 Read-only tools (22.6) — 9355f2f
- [x] AI-05 Proactive behaviour (22.7) — 454077a
- [x] AI-06 Bond levels, streaks, daily quests (22.8) — 454077a
- [x] AI-07 File & attachment understanding (23) — bc39650
- [x] AI-08 Config assistant with diff preview (24.1) — bc39650
- [x] AI-09 Mod copilot (24.2) — 1320b1b
- [x] AI-10 Nova character bible & persona files (41.2) — 6df96be
- [x] AI-11 Nova portraits & moods (41.3) — 6ce7d99
- [x] AI-12 Nova Hub (41.4) — a944e80
- [x] AI-13 Rich replies: regenerate, continue, speak, feedback, suggestion chips (41.5) — 1449e57
- [x] AI-14 Nova fun commands, gifts, diary, milestones, outfits (41.6) — 56025b6
- [x] AI-15 Wellbeing & safety guardrails (41.8) — 44de464
- [x] AI-16 Prompt-injection test suite (22.11) — b1d0602

### Voice (VOX)
- [ ] VOX-01 Separate voice service with Redis commands (29.3)
- [ ] VOX-02 Consent model & indicators (29.2)
- [ ] VOX-03 Audio pipeline & Gemini Live (29.4–29.5)
- [ ] VOX-04 Push-to-talk & conversation modes, floor control, barge-in (29.5)
- [ ] VOX-05 Voice personas & transcripts (29.1)
- [ ] VOX-06 Fallback STT→LLM→TTS pipeline (29.6)
- [ ] VOX-07 Live translation (29.7)
- [ ] VOX-08 Call summaries (29.7)
- [ ] VOX-09 Voice moderation in monitored channels (29.7)
- [ ] VOX-10 Voice games & game narration (29.7, 28.10)
- [ ] VOX-11 Voice mod commands with confirmation (29.7)

### Economy & engagement (ECO)
- [x] ECO-01 Wallets & ledger with row locking (25.3) — 23e7ef1
- [x] ECO-02 Daily/weekly/work/chat earnings (25.4) — 71d8229
- [x] ECO-03 Server shop, `/pay`, inventory (25.5–25.6) — 30194b1
- [x] ECO-04 Anti-abuse & inflation controls (25.7) — 004e584
- [x] ECO-05 Season Pass (40.2) — bcd3d9c
- [x] ECO-06 Collections (40.3) — 96d4d51
- [x] ECO-07 Streaks with freezes & repair (40.4) — b0d82c8
- [x] ECO-08 Opt-in reminders with quiet hours (40.6) — 3968526
- [x] ECO-09 Guardrails: odds shown, break reminders, leaderboard opt-out (40.7) — 4840379
- [x] ECO-10 Profile card, badges (150+), achievements (30) — 74da021

### Games (GAME)
- [x] GAME-01 Shopkeeper idle tycoon incl. prestige, orders, server goal, themes (26) — 2f0b3fb
- [x] GAME-02 Trivia (27.1) — 8087c7e
- [x] GAME-03 Hangman, word chain, anagram (27.2) — 419e60c
- [x] GAME-04 Tic-tac-toe & connect four incl. vs Nova (27.3) — 419e60c
- [x] GAME-05 Rock-paper-scissors (27.4) — 8087c7e
- [x] GAME-06 Fishing, mining, foraging, crafting (27.5) — 1fd6a21
- [x] GAME-07 AI story adventure (27.6) — 1fd6a21
- [x] GAME-08 Trading (27.7) — 4f0fdbb
- [ ] GAME-09 Pet Pals (43 G1)
- [ ] GAME-10 Farmstead (43 G2)
- [ ] GAME-11 Dungeon Delve (43 G3)
- [ ] GAME-12 Card Clash (43 G4)
- [ ] GAME-13 Moonlit Village (43 G5)
- [ ] GAME-14 Chess & checkers (43 G6)
- [x] GAME-15 Five daily word game (43 G7) — ce8973b
- [ ] GAME-16 Doodle Dash Activity (43 G8)
- [ ] GAME-17 Sky Racers Activity (43 G9)
- [ ] GAME-18 Last Standing (43 G10)
- [ ] GAME-19 Heist Crew (43 G11)
- [ ] GAME-20 Server Pet (43 G12)
- [x] GAME-21 Counting (43 G13) — 4d2bc4b
- [ ] GAME-22 Typing Race (43 G14)
- [ ] GAME-23 Melody Guess (43 G15)
- [ ] GAME-24 Nova's Arcade (43 G16)

### Hollowdeep (HD)
- [ ] HD-01 Activity auth & launch flow (28.2)
- [ ] HD-02 Server-authoritative Colyseus rooms, prediction, interpolation (28.3)
- [ ] HD-03 World generation, sizes, biomes, underground variants, structures (28.4, 42.3)
- [ ] HD-04 Chunk streaming & persistence (28.3–28.4)
- [ ] HD-05 Player systems: health/mana upgrades, movement, hooks, mounts, wings, inventory, equipment, buffs, death modes, difficulty modes, character creation (42.4)
- [ ] HD-06 Combat classes & Tempering prefixes (42.5)
- [ ] HD-07 Building: blocks, walls, furniture, slopes, paint, lighting items (42.6)
- [ ] HD-08 Wiring & mechanisms (42.6, 42.11)
- [ ] HD-09 Housing, NPCs, happiness, shops (42.9)
- [ ] HD-10 Crafting stations, recipe browser, accessory combining (42.7)
- [ ] HD-11 Mining, trees, herbs, farming, fishing, critters, bestiary (42.8)
- [ ] HD-12 Enemies: AI archetypes, spawn rules, banners (42.10)
- [ ] HD-13 Bosses 1–4, Emberheart, Act III bosses, Hollow King (42.2)
- [ ] HD-14 World awakening & spreading biomes (42.3, 42.11)
- [ ] HD-15 Liquids, falling blocks, lighting, weather, moon phases (42.3, 42.11)
- [ ] HD-16 Events: Blood Tide, Raider Warband, Ashfall, seasonal nights, Starfall Siege (42.3)
- [ ] HD-17 Multiplayer: teams, PvP toggle, map & minimap, claims, world moderation, chat bridge (42.12)
- [ ] HD-18 Client UI & controls: keyboard, gamepad, touch (42.13)
- [ ] HD-19 Audio (42.14)
- [ ] HD-20 Discord integration: panel, announcements, weekly boss, bank, badges (42.15, 28.10)
- [ ] HD-21 Chat mode (28.11)
- [ ] HD-22 Content pipeline with Zod validation & 100-seed soft-lock test (42.16, 42.18)

### Dashboard & platform (PLAT)
- [x] PLAT-01 Dashboard auth & permission checks (32.1) — 52d573b
- [x] PLAT-02 All dashboard pages (32.2) — 18bb372
- [x] PLAT-03 Security controls (33) — 65a6954
- [x] PLAT-04 Privacy policy, terms, retention jobs, `/forget-me`, `/my-data` (34) — eb020a8
- [x] PLAT-05 Deployment, backups, monitoring, alerts (36) — 7fc96d7
- [x] PLAT-06 Sharding readiness (36.5) — 57cfba9
- [x] PLAT-07 Premium tier (37) — 791f3cc
- [x] PLAT-08 Accessibility & reduced motion (39.9) — da1fac3



