// Nova read-only tools (function calling) — pure service logic (no discord.js imports).
// §22.6 Read-only tools: getServerInfo, getMyProfile, getLeaderboard, findChannel, getUpcomingEvents, getMyCase

import { z } from "zod";
import type { ReadOnlyTool } from "@modest/ai";
import { prisma } from "@modest/db";

export interface ToolContext {
  guildId: string;
  userId: string;
  // No discord.js client — primitives only per architecture rules
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: z.ZodSchema;
  execute: (_args: unknown, _context: ToolContext) => Promise<unknown>;
}

const toolRegistry = new Map<string, ToolDefinition>();

export function registerTool(def: ToolDefinition): void {
  toolRegistry.set(def.name, def);
}

export function getTools(): ReadOnlyTool[] {
  return Array.from(toolRegistry.values()).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}

export async function callTool(name: string, args: unknown, context: ToolContext): Promise<unknown> {
  const tool = toolRegistry.get(name);
  if (!tool) {
    throw new Error(`Tool not found: ${name}`);
  }
  // Validate args against schema
  const parsed = tool.parameters.safeParse(args);
  if (!parsed.success) {
    throw new Error(`Invalid arguments for ${name}: ${parsed.error.message}`);
  }
  return tool.execute(parsed.data, context);
}

// ───────────────────────────── Tool Handlers ─────────────────────────────

// getServerInfo: returns { name, memberCount, createdAt, rulesSummary } — anyone
registerTool({
  name: "getServerInfo",
  description: "Get basic server information including name, member count, creation date, and rules summary.",
  parameters: z.object({}),
  execute: async (_args, context) => {
    const guild = await prisma.guild.findUnique({
      where: { id: context.guildId },
      select: { name: true, memberCount: true, createdAt: true },
    });
    if (!guild) {
      throw new Error("SERVER_NOT_FOUND");
    }
    const config = await prisma.guildConfig.findUnique({
      where: { guildId: context.guildId },
      select: { overrides: true },
    });
    // Extract rules summary from overrides if present
    const rulesSummary = (config?.overrides as Record<string, unknown> | null)?.["rulesSummary"] as string | undefined;
    return {
      name: guild.name,
      memberCount: guild.memberCount,
      createdAt: guild.createdAt.toISOString(),
      rulesSummary: rulesSummary ?? "No rules summary configured.",
    };
  },
});

// getMyProfile: returns asker's own rep, rank, level, coins, badges — asker only
registerTool({
  name: "getMyProfile",
  description: "Get your own profile: reputation, rank, level, coins, and badges.",
  parameters: z.object({
    userId: z.string().optional(),
  }),
  execute: async (args, context) => {
    const { userId } = args as { userId?: string };
    const requestedUserId = userId ?? context.userId;
    if (requestedUserId !== context.userId) {
      throw new Error("PERMISSION_DENIED");
    }
    const [member, wallet, badges] = await Promise.all([
      prisma.member.findUnique({
        where: { guildId_userId: { guildId: context.guildId, userId: context.userId } },
        select: { rep: true, xp: true, level: true },
      }),
      prisma.wallet.findUnique({
        where: { guildId_userId: { guildId: context.guildId, userId: context.userId } },
        select: { coins: true },
      }),
      prisma.memberBadge.findMany({
        where: { guildId: context.guildId, userId: context.userId },
        select: { badgeKey: true },
      }),
    ]);
    if (!member) {
      throw new Error("PROFILE_NOT_FOUND");
    }
    // Compute rank based on rep (1-based)
    const higherRepCount = await prisma.member.count({
      where: { guildId: context.guildId, rep: { gt: member.rep } },
    });
    const rank = higherRepCount + 1;
    return {
      rep: member.rep,
      rank,
      level: member.level,
      coins: wallet?.coins?.toString() ?? "0",
      badges: badges.map((b) => b.badgeKey),
    };
  },
});

// getLeaderboard: returns top 5 names + values — anyone
registerTool({
  name: "getLeaderboard",
  description: "Get the top 5 leaderboard for a given type (rep, level, coins).",
  parameters: z.object({
    type: z.enum(["rep", "level", "coins"]),
  }),
  execute: async (args, context) => {
    const { type } = args as { type: "rep" | "level" | "coins" };
    let results: Array<{ userId: string; value: string | number }> = [];
    if (type === "rep") {
      const members = await prisma.member.findMany({
        where: { guildId: context.guildId },
        orderBy: { rep: "desc" },
        take: 5,
        select: { userId: true, rep: true },
      });
      results = members.map((m) => ({ userId: m.userId, value: m.rep }));
    } else if (type === "level") {
      const members = await prisma.member.findMany({
        where: { guildId: context.guildId },
        orderBy: { level: "desc" },
        take: 5,
        select: { userId: true, level: true },
      });
      results = members.map((m) => ({ userId: m.userId, value: m.level }));
    } else if (type === "coins") {
      const wallets = await prisma.wallet.findMany({
        where: { guildId: context.guildId },
        orderBy: { coins: "desc" },
        take: 5,
        select: { userId: true, coins: true },
      });
      results = wallets.map((w) => ({ userId: w.userId, value: w.coins.toString() }));
    }
    return { type, entries: results };
  },
});

// findChannel: returns best matching channel mention from names/topics — anyone
// Accepts optional channels array (provided by caller with discord.js access)
registerTool({
  name: "findChannel",
  description: "Find the best matching channel by name or topic. Provide channels array if available.",
  parameters: z.object({
    topic: z.string().min(1).max(100),
    channels: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          topic: z.string().nullable().optional(),
          type: z.number().optional(),
        })
      )
      .optional(),
  }),
  execute: async (args, _context) => {
    const { topic, channels } = args as { topic: string; channels?: Array<{ id: string; name: string; topic?: string | null; type?: number }> };
    const lowerTopic = topic.toLowerCase();

    // If channels provided by caller, use them
    if (channels && channels.length > 0) {
      // Filter to text-based channels (type 0 = GuildText, 5 = Announcement, 11 = Thread, 12 = PrivateThread, 13 = PublicThread)
      const textChannels = channels.filter(
        (c) => c.type === undefined || c.type === 0 || c.type === 5 || c.type === 11 || c.type === 12 || c.type === 13
      );

      // Score matches: exact name > name contains > topic contains
      let bestMatch: (typeof textChannels)[0] | null = null;
      let bestScore = -1;

      for (const ch of textChannels) {
        const nameLower = ch.name.toLowerCase();
        const topicLower = (ch.topic ?? "").toLowerCase();

        let score = 0;
        if (nameLower === lowerTopic) score = 100;
        else if (nameLower.includes(lowerTopic)) score = 50;
        else if (topicLower.includes(lowerTopic)) score = 25;

        if (score > bestScore) {
          bestScore = score;
          bestMatch = ch;
        }
      }

      if (bestMatch && bestScore > 0) {
        return { channelId: bestMatch.id, mention: `<#${bestMatch.id}>` };
      }
    }

    // Fallback: no channels provided or no match
    throw new Error("CHANNEL_NOT_FOUND");
  },
});

// getUpcomingEvents: returns Discord scheduled events — anyone
// Accepts optional events array (provided by caller with discord.js access)
// Falls back to ScheduledMessage (bot-scheduled messages) from Prisma
registerTool({
  name: "getUpcomingEvents",
  description: "Get upcoming scheduled events for the server. Provide events array for Discord scheduled events.",
  parameters: z.object({
    events: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          description: z.string().nullable().optional(),
          scheduledStartTimestamp: z.number(),
          channelId: z.string().nullable().optional(),
          entityType: z.number().optional(),
          status: z.number().optional(),
        })
      )
      .optional(),
  }),
  execute: async (args, context) => {
    const { events } = args as { events?: Array<{ id: string; name: string; description?: string | null; scheduledStartTimestamp: number; channelId?: string | null; entityType?: number; status?: number }> };
    const now = Date.now();

    // If Discord scheduled events provided by caller, use them
    if (events && events.length > 0) {
      // Filter to upcoming (scheduledStartTimestamp >= now) and active status (1 = SCHEDULED, 2 = ACTIVE)
      const upcoming = events
        .filter((e) => e.scheduledStartTimestamp >= now && (e.status === undefined || e.status === 1 || e.status === 2))
        .sort((a, b) => a.scheduledStartTimestamp - b.scheduledStartTimestamp)
        .slice(0, 10);

      if (upcoming.length > 0) {
        return {
          events: upcoming.map((e) => ({
            id: e.id,
            name: e.name,
            description: e.description ?? undefined,
            scheduledStart: new Date(e.scheduledStartTimestamp).toISOString(),
            channelId: e.channelId ?? undefined,
          })),
        };
      }
    }

    // Fallback: use ScheduledMessage from Prisma (bot-scheduled messages)
    const scheduledMessages = await prisma.scheduledMessage.findMany({
      where: {
        guildId: context.guildId,
        runAt: { gte: new Date() },
        enabled: true,
      },
      orderBy: { runAt: "asc" },
      take: 10,
      select: { id: true, channelId: true, content: true, runAt: true },
    });

    return {
      events: scheduledMessages.map((e) => ({
        id: e.id.toString(),
        channelId: e.channelId,
        title: (e.content as Record<string, unknown> | null)?.["title"] as string | undefined,
        description: (e.content as Record<string, unknown> | null)?.["description"] as string | undefined,
        scheduledStart: e.runAt?.toISOString() ?? new Date().toISOString(),
      })),
    };
  },
});

// getMyCase: returns asker's own case reason — asker only
registerTool({
  name: "getMyCase",
  description: "Get the reason for one of your own moderation cases by case number.",
  parameters: z.object({
    number: z.number().int().positive(),
    userId: z.string().optional(),
  }),
  execute: async (args, context) => {
    const { number, userId } = args as { number: number; userId?: string };
    const requestedUserId = userId ?? context.userId;
    if (requestedUserId !== context.userId) {
      throw new Error("PERMISSION_DENIED");
    }
    const found = await prisma.case.findUnique({
      where: { guildId_number: { guildId: context.guildId, number } },
      select: { targetId: true, reason: true, type: true, createdAt: true, undone: true },
    });
    if (!found) {
      throw new Error("CASE_NOT_FOUND");
    }
    if (found.targetId !== context.userId) {
      throw new Error("PERMISSION_DENIED");
    }
    return {
      number,
      type: found.type,
      reason: found.reason,
      createdAt: found.createdAt.toISOString(),
      undone: found.undone,
    };
  },
});