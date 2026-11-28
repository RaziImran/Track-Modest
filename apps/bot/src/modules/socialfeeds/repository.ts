// §19.1 Social feeds repository — Prisma operations over the `Feed` model.
import { prisma } from "@modest/db";
import type { AddFeedInput, FeedRecord, FeedType } from "./schemas.js";

function toRecord(row: {
  id: number;
  guildId: string;
  type: string;
  source: string;
  channelId: string;
  message: string | null;
  pingRoleId: string | null;
  lastItemId: string | null;
  createdAt: Date;
}): FeedRecord {
  return {
    id: row.id,
    guildId: row.guildId,
    type: row.type as FeedType,
    source: row.source,
    channelId: row.channelId,
    message: row.message,
    pingRoleId: row.pingRoleId,
    lastItemId: row.lastItemId,
    createdAt: row.createdAt,
  };
}

export class SocialFeedsRepository {
  /** Create a feed. First poll records newest item without posting (lastItemId set later). */
  async create(input: AddFeedInput): Promise<FeedRecord> {
    const row = await prisma.feed.create({
      data: {
        guildId: input.guildId,
        type: input.type,
        source: input.source,
        channelId: input.channelId,
        message: input.message ?? null,
        pingRoleId: input.pingRoleId ?? null,
        lastItemId: null,
      },
    });
    return toRecord(row);
  }

  async get(id: number): Promise<FeedRecord | null> {
    const row = await prisma.feed.findUnique({ where: { id } });
    return row ? toRecord(row) : null;
  }

  async listByGuild(guildId: string): Promise<FeedRecord[]> {
    const rows = await prisma.feed.findMany({
      where: { guildId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toRecord);
  }

  /** Count feeds for a guild (used to enforce the per-guild limit). */
  async countByGuild(guildId: string): Promise<number> {
    return prisma.feed.count({ where: { guildId } });
  }

  /** Remove a feed scoped to its guild; returns false when not found/owned. */
  async remove(id: number, guildId: string): Promise<boolean> {
    const row = await prisma.feed.findUnique({ where: { id } });
    if (!row || row.guildId !== guildId) return false;
    await prisma.feed.delete({ where: { id } });
    return true;
  }

  /** Persist the newest seen item id after a poll (dedup, §19.1). */
  async setLastItemId(id: number, lastItemId: string): Promise<void> {
    await prisma.feed.update({ where: { id }, data: { lastItemId } });
  }

  /** All feeds across guilds — used by the polling worker. */
  async listAll(): Promise<FeedRecord[]> {
    const rows = await prisma.feed.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map(toRecord);
  }
}

export const socialFeedsRepository = new SocialFeedsRepository();