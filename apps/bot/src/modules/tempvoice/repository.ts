import { prisma } from "@modest/db";
import { TempVoiceSettingsSchema, type TempVoiceSettings, type TempVoiceChannelRecord } from "./schemas.js";

export class TempVoiceRepository {
  async create(record: { channelId: string; guildId: string; ownerId: string }): Promise<TempVoiceChannelRecord> {
    const row = await prisma.tempVoiceChannel.create({
      data: { channelId: record.channelId, guildId: record.guildId, ownerId: record.ownerId },
    });
    return this.toRecord(row);
  }

  async get(channelId: string): Promise<TempVoiceChannelRecord | null> {
    const row = await prisma.tempVoiceChannel.findUnique({ where: { channelId } });
    return row ? this.toRecord(row) : null;
  }

  async setOwner(channelId: string, ownerId: string): Promise<void> {
    await prisma.tempVoiceChannel.update({ where: { channelId }, data: { ownerId } });
  }

  async delete(channelId: string): Promise<void> {
    await prisma.tempVoiceChannel.deleteMany({ where: { channelId } });
  }

  async listByGuild(guildId: string): Promise<TempVoiceChannelRecord[]> {
    const rows = await prisma.tempVoiceChannel.findMany({ where: { guildId } });
    return rows.map((r) => this.toRecord(r));
  }

  async getSettings(guildId: string): Promise<TempVoiceSettings> {
    const row = await prisma.guildConfig.findUnique({ where: { guildId }, select: { overrides: true } });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = TempVoiceSettingsSchema.safeParse({
      enabled: overrides["tempvoice.enabled"] !== false,
      createChannelId:
        typeof overrides["tempvoice.createChannelId"] === "string"
          ? (overrides["tempvoice.createChannelId"] as string)
          : undefined,
      defaultLimit:
        typeof overrides["tempvoice.defaultLimit"] === "number"
          ? (overrides["tempvoice.defaultLimit"] as number)
          : 0,
    });
    return parsed.success ? parsed.data : TempVoiceSettingsSchema.parse({});
  }

  private toRecord(row: {
    channelId: string;
    guildId: string;
    ownerId: string;
    createdAt: Date;
  }): TempVoiceChannelRecord {
    return {
      channelId: row.channelId,
      guildId: row.guildId,
      ownerId: row.ownerId,
      createdAt: new Date(row.createdAt),
    };
  }
}

export const tempVoiceRepository = new TempVoiceRepository();