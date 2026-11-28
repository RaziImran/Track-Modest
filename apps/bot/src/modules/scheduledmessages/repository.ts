// §18.5 Scheduled & recurring messages repository — Prisma (ScheduledMessage model).
import { prisma } from "@modest/db";
import { setOverride, getOverrides, removeOverride } from "../settings/repository.js";
import type { ScheduledMessageRecord } from "./schemas.js";

const SCHEDULED_SETTINGS_KEY = "scheduledmessages.enabled";

export class ScheduledMessagesRepository {
  async create(data: {
    guildId: string;
    channelId: string;
    content: unknown;
    cron?: string | null;
    runAt?: Date | null;
    timezone: string;
    createdBy: string;
  }): Promise<ScheduledMessageRecord> {
    const row = await prisma.scheduledMessage.create({
      data: {
        guildId: data.guildId,
        channelId: data.channelId,
        content: data.content as any,
        cron: data.cron ?? null,
        runAt: data.runAt ?? null,
        timezone: data.timezone,
        createdBy: data.createdBy,
      },
    });
    return this.toRecord(row);
  }

  async get(id: number): Promise<ScheduledMessageRecord | null> {
    const row = await prisma.scheduledMessage.findUnique({ where: { id } });
    return row ? this.toRecord(row) : null;
  }

  async listByGuild(guildId: string, enabled?: boolean): Promise<ScheduledMessageRecord[]> {
    const rows = await prisma.scheduledMessage.findMany({
      where: { guildId, ...(enabled !== undefined ? { enabled } : {}) },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async remove(id: number, guildId: string): Promise<boolean> {
    const row = await prisma.scheduledMessage.findUnique({ where: { id } });
    if (!row || row.guildId !== guildId) return false;
    await prisma.scheduledMessage.delete({ where: { id } });
    return true;
  }

  async getDue(runBefore: Date = new Date()): Promise<ScheduledMessageRecord[]> {
    const rows = await prisma.scheduledMessage.findMany({
      where: {
        enabled: true,
        runAt: { lt: runBefore },
        cron: null,
      },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async getRecurringDue(): Promise<ScheduledMessageRecord[]> {
    const rows = await prisma.scheduledMessage.findMany({
      where: { enabled: true, cron: { not: null } },
    });
    return rows.map((r) => this.toRecord(r));
  }

  async markSent(id: number): Promise<void> {
    await prisma.scheduledMessage.delete({ where: { id } });
  }

  async toggle(id: number, guildId: string, enabled: boolean): Promise<boolean> {
    const row = await prisma.scheduledMessage.findUnique({ where: { id } });
    if (!row || row.guildId !== guildId) return false;
    await prisma.scheduledMessage.update({ where: { id }, data: { enabled } });
    return true;
  }

  // ───────────────────────────── Settings (GuildConfig overrides) ─────────────────────────────

  async getSettings(guildId: string): Promise<boolean> {
    const overrides = await getOverrides(guildId);
    return overrides[SCHEDULED_SETTINGS_KEY] !== false;
  }

  async setSettings(guildId: string, enabled: boolean): Promise<void> {
    if (enabled) {
      await setOverride(guildId, SCHEDULED_SETTINGS_KEY, true);
    } else {
      await removeOverride(guildId, SCHEDULED_SETTINGS_KEY);
    }
  }

  private toRecord(row: {
    id: number;
    guildId: string;
    channelId: string;
    content: unknown;
    cron: string | null;
    runAt: Date | null;
    timezone: string;
    enabled: boolean;
    createdBy: string;
    createdAt: Date;
  }): ScheduledMessageRecord {
    return {
      id: row.id,
      guildId: row.guildId,
      channelId: row.channelId,
      content: row.content as ScheduledMessageRecord["content"],
      cron: row.cron ?? undefined,
      runAt: row.runAt ?? undefined,
      timezone: row.timezone,
      enabled: row.enabled,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }
}

export const scheduledMessagesRepository = new ScheduledMessagesRepository();
