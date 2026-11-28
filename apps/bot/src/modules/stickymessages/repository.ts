// §18.6 Sticky messages repository — Prisma (StickyMessage model).
import { prisma } from "@modest/db";
import { setOverride, getOverrides, removeOverride } from "../settings/repository.js";
import type { StickyMessageRecord } from "./schemas.js";

const STICKY_SETTINGS_KEY = "stickymessages.enabled";

export class StickyMessagesRepository {
  async setSticky(data: {
    guildId: string;
    channelId: string;
    content: unknown;
  }): Promise<StickyMessageRecord> {
    const row = await prisma.stickyMessage.upsert({
      where: { guildId_channelId: { guildId: data.guildId, channelId: data.channelId } },
      update: { content: data.content as any },
      create: {
        guildId: data.guildId,
        channelId: data.channelId,
        content: data.content as any,
      },
    });
    return this.toRecord(row);
  }

  async getSticky(guildId: string, channelId: string): Promise<StickyMessageRecord | null> {
    const row = await prisma.stickyMessage.findUnique({
      where: { guildId_channelId: { guildId, channelId } },
    });
    return row ? this.toRecord(row) : null;
  }

  async removeSticky(guildId: string, channelId: string): Promise<boolean> {
    const row = await prisma.stickyMessage.findUnique({
      where: { guildId_channelId: { guildId, channelId } },
    });
    if (!row) return false;
    await prisma.stickyMessage.delete({
      where: { guildId_channelId: { guildId, channelId } },
    });
    return true;
  }

  async listStickies(guildId: string): Promise<StickyMessageRecord[]> {
    const rows = await prisma.stickyMessage.findMany({
      where: { guildId },
      orderBy: { channelId: "asc" },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async updateLastMessageId(
    guildId: string,
    channelId: string,
    messageId: string,
  ): Promise<void> {
    await prisma.stickyMessage.update({
      where: { guildId_channelId: { guildId, channelId } },
      data: { lastMessageId: messageId },
    });
  }

  // ───────────────────────────── Settings (GuildConfig overrides) ─────────────────────────────

  async getSettings(guildId: string): Promise<boolean> {
    const overrides = await getOverrides(guildId);
    return overrides[STICKY_SETTINGS_KEY] !== false;
  }

  async setSettings(guildId: string, enabled: boolean): Promise<void> {
    if (enabled) {
      await setOverride(guildId, STICKY_SETTINGS_KEY, true);
    } else {
      await removeOverride(guildId, STICKY_SETTINGS_KEY);
    }
  }

  private toRecord(row: {
    guildId: string;
    channelId: string;
    content: unknown;
    lastMessageId: string | null;
  }): StickyMessageRecord {
    return {
      guildId: row.guildId,
      channelId: row.channelId,
      content: row.content as StickyMessageRecord["content"],
      lastMessageId: row.lastMessageId,
    };
  }
}

export const stickyMessagesRepository = new StickyMessagesRepository();
