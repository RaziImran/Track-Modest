// §18.2 Modmail repository — Prisma (ModmailThread model, GuildConfig overrides).
import { prisma } from "@modest/db";
import { createRedis, type Redis } from "@modest/shared";
import { setOverride, getOverride } from "../settings/repository.js";
import {
  DEFAULT_MODMAIL_SETTINGS,
  ModmailSettingsSchema,
  type ModmailSettings,
  type ModmailThreadData,
  mapThreadRow,
} from "./schemas.js";

export interface ModmailRepositoryDeps {
  redisUrl: string;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  return [];
}

const BLOCKED_KEY = "modmail.blockedUsers";
const PENDING_DM_KEY = "modmail:pendingDm:";

export class ModmailRepository {
  private redis: Redis;

  constructor(deps: ModmailRepositoryDeps) {
    this.redis = createRedis(deps.redisUrl);
  }

  // ───────────────────────────── Prisma: ModmailThread ─────────────────────────────

  async createThread(data: {
    guildId: string;
    userId: string;
    threadId: string;
    anonymousReplies: boolean;
  }): Promise<ModmailThreadData> {
    const row = await prisma.modmailThread.create({
      data: {
        guildId: data.guildId,
        userId: data.userId,
        threadId: data.threadId,
        status: "open",
        anonymousReplies: data.anonymousReplies,
      },
    });
    return mapThreadRow(row);
  }

  async getThreadByUser(guildId: string, userId: string): Promise<ModmailThreadData | null> {
    const row = await prisma.modmailThread.findFirst({
      where: { guildId, userId, status: "open" },
      orderBy: { createdAt: "desc" },
    });
    return row ? mapThreadRow(row) : null;
  }

  async getThreadByThreadId(threadId: string): Promise<ModmailThreadData | null> {
    const row = await prisma.modmailThread.findUnique({
      where: { threadId },
    });
    return row ? mapThreadRow(row) : null;
  }

  async closeThread(threadId: string): Promise<void> {
    await prisma.modmailThread.update({
      where: { threadId },
      data: {
        status: "closed",
        closedAt: new Date(),
      },
    });
  }

  async reopenThread(threadId: string): Promise<void> {
    await prisma.modmailThread.update({
      where: { threadId },
      data: {
        status: "open",
        closedAt: null,
      },
    });
  }

  async getOpenThreadsByGuild(guildId: string): Promise<ModmailThreadData[]> {
    const rows = await prisma.modmailThread.findMany({
      where: { guildId, status: "open" },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(mapThreadRow);
  }

  // ───────────────────────────── Pending DM (Redis) ─────────────────────────────

  async setPendingDm(userId: string, content: string): Promise<void> {
    try {
      await this.redis.set(`${PENDING_DM_KEY}${userId}`, content, "EX", 300); // 5 min TTL
    } catch {
      // Best effort
    }
  }

  async getPendingDm(userId: string): Promise<string | null> {
    try {
      return await this.redis.get(`${PENDING_DM_KEY}${userId}`);
    } catch {
      return null;
    }
  }

  async clearPendingDm(userId: string): Promise<void> {
    try {
      await this.redis.del(`${PENDING_DM_KEY}${userId}`);
    } catch {
      // Best effort
    }
  }

  // ───────────────────────────── Block list (stored in GuildConfig overrides) ─────────────────────────────

  async blockUser(guildId: string, userId: string): Promise<void> {
    const blocked = await this.getBlockedUsers(guildId);
    if (!blocked.some((b) => b.userId === userId)) {
      blocked.push({ userId, blockedAt: new Date() });
      await setOverride(guildId, BLOCKED_KEY, blocked);
    }
  }

  async unblockUser(guildId: string, userId: string): Promise<void> {
    const blocked = await this.getBlockedUsers(guildId);
    const filtered = blocked.filter((b) => b.userId !== userId);
    await setOverride(guildId, BLOCKED_KEY, filtered);
  }

  async isBlocked(guildId: string, userId: string): Promise<boolean> {
    const blocked = await this.getBlockedUsers(guildId);
    return blocked.some((b) => b.userId === userId);
  }

  async getBlockedUsers(guildId: string): Promise<{ userId: string; blockedAt: Date }[]> {
    const raw = await getOverride(guildId, BLOCKED_KEY);
    if (!raw) return [];
    const arr = asStringArray(raw);
    // Stored as "userId:timestamp" strings
    return arr
      .map((s) => {
        const [userId, ts] = s.split(":");
        return userId && ts ? { userId, blockedAt: new Date(parseInt(ts, 10)) } : null;
      })
      .filter((v): v is { userId: string; blockedAt: Date } => v !== null)
      .sort((a, b) => b.blockedAt.getTime() - a.blockedAt.getTime());
  }

  // ───────────────────────────── Settings (GuildConfig overrides) ─────────────────────────────

  private async getOverrides(guildId: string): Promise<Record<string, unknown>> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    return (row?.overrides as Record<string, unknown> | undefined) ?? {};
  }

  async getModmailSettings(guildId: string): Promise<ModmailSettings> {
    const overrides = await this.getOverrides(guildId);
    const parsed = ModmailSettingsSchema.safeParse({
      enabled: asBool(overrides["modmail.enabled"], DEFAULT_MODMAIL_SETTINGS.enabled),
      channelId: asString(overrides["modmail.channelId"]),
      replyMode: overrides["modmail.replyMode"] ?? DEFAULT_MODMAIL_SETTINGS.replyMode,
      anonymousReplies: asBool(overrides["modmail.anonymousReplies"], DEFAULT_MODMAIL_SETTINGS.anonymousReplies),
    });
    return parsed.success ? parsed.data : DEFAULT_MODMAIL_SETTINGS;
  }

  async setModmailSettings(guildId: string, settings: Partial<ModmailSettings>): Promise<void> {
    if (settings.enabled !== undefined) {
      await setOverride(guildId, "modmail.enabled", settings.enabled);
    }
    if (settings.channelId !== undefined) {
      await setOverride(guildId, "modmail.channelId", settings.channelId);
    }
    if (settings.replyMode !== undefined) {
      await setOverride(guildId, "modmail.replyMode", settings.replyMode);
    }
    if (settings.anonymousReplies !== undefined) {
      await setOverride(guildId, "modmail.anonymousReplies", settings.anonymousReplies);
    }
  }
}