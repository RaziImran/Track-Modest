// §22.7 Nova proactive behaviour — pure logic (NO discord.js imports).
// Dead-chat revival, member milestones, and heated-conversation de-escalation
// decisions. Discord/Redis/AI glue lives in index.ts + repository.ts.
//
// startProactive() below is the orchestration entrypoint. It is kept free of
// discord.js imports by typing the Discord objects structurally (the concrete
// Client/Guild/Channel from index.ts satisfy these shapes).

// Default idle threshold before a dead-chat revival post (spec default 180).
export const DEFAULT_REVIVE_AFTER_MINUTES = 180;
// Default active-hours window (09:00–17:00) used until analytics supply real data.
export const DEFAULT_ACTIVE_HOURS: number[] = [9, 10, 11, 12, 13, 14, 15, 16];
// Member-count milestones (spec: 100, 500, 1000…).
export const MILESTONES: number[] = [100, 500, 1000, 5000];
// De-escalation thresholds (§22.7).
export const DEESCALATE_HIT_THRESHOLD = 3;
export const DEESCALATE_WINDOW_MS = 5 * 60 * 1000;
export const DEESCALATE_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * Dead-chat revival: true only when the channel has been idle longer than the
 * threshold AND the current hour is within the guild's active hours.
 */
export function shouldPostRevival(
  lastMessageAt: number,
  now: number,
  reviveAfterMinutes: number,
  activeHours: number[],
  currentHour: number,
): boolean {
  if (!activeHours.includes(currentHour)) return false;
  const idleMs = now - lastMessageAt;
  return idleMs > reviveAfterMinutes * 60 * 1000;
}

/**
 * Member-count milestone: returns the milestone number reached (and not yet
 * posted) or null. A milestone counts as "reached" when memberCount is at or
 * above it and it is greater than the last milestone already posted.
 */
export function shouldPostMilestone(
  memberCount: number,
  lastMilestonePosted: number | null,
): number | null {
  const floor = lastMilestonePosted ?? 0;
  let reached: number | null = null;
  for (const milestone of MILESTONES) {
    if (milestone > floor && memberCount >= milestone) {
      reached = milestone;
    }
  }
  return reached;
}

/**
 * Heated-conversation de-escalation: true when there have been at least the
 * threshold number of AutoMod hits within the 5-minute window AND at least the
 * cooldown (30 min) has elapsed since the last de-escalation post.
 */
export function shouldDeescalate(
  automodHits: number,
  lastDeescalationAt: number | null,
  now: number,
): boolean {
  if (automodHits < DEESCALATE_HIT_THRESHOLD) return false;
  if (lastDeescalationAt !== null && now - lastDeescalationAt < DEESCALATE_COOLDOWN_MS) {
    return false;
  }
  return true;
}

/**
 * Active hours for revival gating. Defaults to 09:00–17:00 until analytics
 * provide the top-8 active hours for the guild.
 */
export function getActiveHours(): number[] {
  return [...DEFAULT_ACTIVE_HOURS];
}

// Deterministic pick so a given persona always maps to one revival flavour
// (keeps the function pure and testable; variety comes from the AI rewrite).
function revivalSeed(persona: string): number {
  let hash = 0;
  for (let i = 0; i < persona.length; i++) {
    hash = (hash * 31 + persona.charCodeAt(i)) >>> 0;
  }
  return hash % 3;
}

/**
 * A revival prompt (question / fun fact / mini-game invite) tuned to the
 * persona. The actual user-facing text is produced by generate() using this as
 * a seed instruction; this pure helper exists for tests and offline fallback.
 */
export function formatRevivalMessage(persona: string): string {
  switch (revivalSeed(persona)) {
    case 0:
      return "Hey everyone — quick question to spark some chat: what's one game you could play forever and never get bored of?";
    case 1:
      return "Fun fact: the first video game convention was held in 1981. Drop a fun fact of your own below!";
    default:
      return "Mini-game invite: let's play 'two truths and a lie' — reply with three statements and see who can spot the lie!";
  }
}

/**
 * A gentle cool-down message for a heated channel. The actual user-facing text
 * is produced by generate(); this pure helper exists for tests and fallback.
 */
export function formatDeescalationMessage(persona: string): string {
  void persona; // persona reserved for future flavouring; message stays gentle
  return "Things are heating up in here — let's all take a quick breather and keep it friendly. Thanks for keeping this a welcoming space!";
}

// ───────────────────────────── Orchestration (§22.7) ─────────────────────────────
// startProactive wires the pure decisions above to Discord + Redis + the AI
// service. Discord objects are typed structurally so this file stays free of
// discord.js imports (the real Client/Guild/Channel satisfy these shapes).

import { generate, type AIServiceDeps } from "@modest/ai";
import type { NovaRepository } from "./repository.js";

interface ProactiveChannel {
  isTextBased(): boolean;
  send?(content: string): Promise<unknown>;
}
interface ProactiveGuild {
  id: string;
  memberCount: number;
  channels: { cache: Map<string, ProactiveChannel> };
}
interface ProactiveClient {
  guilds: { cache: Map<string, ProactiveGuild> };
}
interface ProactivePrisma {
  companionConfig: {
    findMany(args: {
      where: { proactive: boolean };
    }): Promise<
      Array<{
        guildId: string;
        name: string;
        persona: string;
        customPersona: string | null;
        channels: string[];
        proactive: boolean;
        proactiveMaxPerDay: number;
        serverKnowledge: string | null;
      }>
    >;
  };
}
interface ProactiveRedis {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
  incr(key: string): Promise<number>;
  expire(key: string, ttl: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

const REVIVAL_SYSTEM =
  "You are Nova posting a short, friendly proactive message to revive a quiet channel. " +
  "Ask a question, share a fun fact, or invite a mini-game in 1-2 sentences. Never ping anyone. Never repeat verbatim.";
const DEESCALATION_SYSTEM =
  "You are Nova posting a gentle de-escalation message to a heated channel. " +
  "Stay calm, warm, and non-judgemental in 1-2 sentences. Never take sides, never ping anyone, never moderate.";

function personaOf(cfg: { persona: string; customPersona: string | null }): string {
  return cfg.persona === "custom" ? cfg.customPersona ?? "friendly" : cfg.persona;
}

/**
 * Start the proactive loop. Ticks every 60s over guilds with
 * companionConfig.proactive === true, handling dead-chat revival, member
 * milestones, and heated-conversation de-escalation. Returns a stop() handle
 * (used by tests) and unrefs the timer so it never blocks process exit.
 */
export function startProactive(
  client: ProactiveClient,
  prisma: ProactivePrisma,
  _redis: ProactiveRedis,
  aiDeps: AIServiceDeps,
  novaRepository: NovaRepository,
): { stop: () => void; tick: () => Promise<void> } {
  async function tick(): Promise<void> {
    let configs;
    try {
      configs = await prisma.companionConfig.findMany({ where: { proactive: true } });
    } catch {
      return;
    }
    const now = Date.now();
    const currentHour = new Date(now).getUTCHours();
    const activeHours = getActiveHours();

    for (const cfg of configs) {
      const guild = client.guilds.cache.get(cfg.guildId);
      if (!guild) continue;

      // (a) Dead-chat revival — gated by proactiveMaxPerDay.
      try {
        const postsToday = await novaRepository.getProactivePostsToday(cfg.guildId);
        if (postsToday < cfg.proactiveMaxPerDay) {
          const channelId = cfg.channels[0];
          if (channelId) {
            const lastMessageAt = await novaRepository.getLastMessageAt(cfg.guildId, channelId);
            if (
              lastMessageAt > 0 &&
              shouldPostRevival(lastMessageAt, now, DEFAULT_REVIVE_AFTER_MINUTES, activeHours, currentHour)
            ) {
              const lastPost = await novaRepository.getLastProactivePost(cfg.guildId, channelId);
              // Avoid double-posting on the same tick window.
              if (lastPost === null || now - lastPost > DEFAULT_REVIVE_AFTER_MINUTES * 60 * 1000) {
                const persona = personaOf(cfg);
                const result = await generate(aiDeps, {
                  feature: "chat",
                  guildId: cfg.guildId,
                  model: "chat",
                  system: REVIVAL_SYSTEM + `\nPersona: ${persona}`,
                  contents: [{ type: "text", text: formatRevivalMessage(persona) }],
                });
                const text = result.ok ? result.text : formatRevivalMessage(persona);
                const channel = guild.channels.cache.get(channelId);
                if (channel?.isTextBased() && channel.send) {
                  await channel.send(text);
                  await novaRepository.setLastProactivePost(cfg.guildId, channelId, now);
                  await novaRepository.incrProactivePostsToday(cfg.guildId);
                }
              }
            }
          }
        }
      } catch {
        // Ignore revival errors; continue to milestones/de-escalation.
      }

      // (b) Member-count milestones.
      try {
        const lastMilestone = await novaRepository.getLastMilestonePosted(cfg.guildId);
        const reached = shouldPostMilestone(guild.memberCount, lastMilestone);
        if (reached !== null) {
          const channelId = cfg.channels[0];
          const channel = channelId ? guild.channels.cache.get(channelId) : undefined;
          if (channel?.isTextBased() && channel.send) {
            await channel.send(`We just hit ${reached.toLocaleString()} members!`);
            await novaRepository.setLastMilestonePosted(cfg.guildId, reached);
          }
        }
      } catch {
        // Ignore milestone errors.
      }

      // (c) Heated-conversation de-escalation.
      try {
        for (const channelId of cfg.channels) {
          const hits = await novaRepository.getChannelAutomodHits(cfg.guildId, channelId);
          if (hits === 0) continue;
          const lastDeesc = await novaRepository.getLastDeescalationAt(cfg.guildId, channelId);
          if (shouldDeescalate(hits, lastDeesc, now)) {
            const persona = personaOf(cfg);
            const result = await generate(aiDeps, {
              feature: "chat",
              guildId: cfg.guildId,
              model: "chat",
              system: DEESCALATION_SYSTEM + `\nPersona: ${persona}`,
              contents: [{ type: "text", text: formatDeescalationMessage(persona) }],
            });
            const text = result.ok ? result.text : formatDeescalationMessage(persona);
            const channel = guild.channels.cache.get(channelId);
            if (channel?.isTextBased() && channel.send) {
              await channel.send(text);
              await novaRepository.setLastDeescalationAt(cfg.guildId, channelId, now);
            }
          }
        }
      } catch {
        // Ignore de-escalation errors.
      }
    }
  }

  const timer = globalThis.setInterval(() => {
    void tick();
  }, 60 * 1000);
  timer.unref?.();
  return { stop: () => globalThis.clearInterval(timer), tick };
}