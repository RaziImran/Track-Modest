import { prisma } from "@modest/db";
import type { GiveawayRecord, GiveawayRequirements, GiveawaySettings } from "./schemas.js";

export class GiveawaysRepository {
  async createGiveaway(data: { guildId: string; channelId: string; messageId: string; hostId: string; prize: string; winnerCount: number; requirements: GiveawayRequirements; endsAt: Date }): Promise<GiveawayRecord> {
    const row = await prisma.giveaway.create({ data: { guildId: data.guildId, channelId: data.channelId, messageId: data.messageId, hostId: data.hostId, prize: data.prize, winnerCount: data.winnerCount, requirements: data.requirements as any, entrants: [], winners: [], endsAt: data.endsAt, ended: false } });
    return this.toRecord(row);
  }
  async getGiveaway(id: string): Promise<GiveawayRecord | null> {
    const row = await prisma.giveaway.findUnique({ where: { id: Number(id) } });
    return row ? this.toRecord(row) : null;
  }
  async getGiveawayByMessageId(guildId: string, messageId: string): Promise<GiveawayRecord | null> {
    const row = await prisma.giveaway.findFirst({ where: { guildId, messageId } });
    return row ? this.toRecord(row) : null;
  }
  async addEntrant(giveawayId: string, userId: string): Promise<boolean> {
    const row = await prisma.giveaway.findUnique({ where: { id: Number(giveawayId) } });
    if (!row) return false;
    const entrants = (row.entrants as string[]) ?? [];
    if (entrants.includes(userId)) return false;
    await prisma.giveaway.update({ where: { id: Number(giveawayId) }, data: { entrants: [...entrants, userId] } });
    return true;
  }
  async endGiveaway(id: string, winners: string[]): Promise<void> {
    await prisma.giveaway.update({ where: { id: Number(id) }, data: { ended: true, winners } });
  }
  async cancelGiveaway(id: string): Promise<void> {
    await prisma.giveaway.update({ where: { id: Number(id) }, data: { ended: true } });
  }
  async getActiveGiveaways(guildId: string): Promise<GiveawayRecord[]> {
    const rows = await prisma.giveaway.findMany({ where: { guildId, ended: false } });
    return rows.map((r) => this.toRecord(r));
  }
  async getEndedUnprocessedGiveaways(): Promise<GiveawayRecord[]> {
    const rows = await prisma.giveaway.findMany({ where: { ended: false, endsAt: { lt: new Date() } } });
    return rows.map((r) => this.toRecord(r));
  }
  async getGiveawaySettings(guildId: string): Promise<GiveawaySettings> {
    const row = await prisma.guildConfig.findUnique({ where: { guildId }, select: { overrides: true } });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    return { enabled: overrides["giveaways.enabled"] !== false, antiAltMinAge: typeof overrides["giveaways.antiAltMinAge"] === "number" ? (overrides["giveaways.antiAltMinAge"] as number) : 7 };
  }
  private toRecord(row: any): GiveawayRecord {
    return { id: String(row.id), guildId: row.guildId, channelId: row.channelId, messageId: row.messageId, hostId: row.hostId, prize: row.prize, winnerCount: row.winnerCount, requirements: (row.requirements as GiveawayRequirements) ?? {}, entrants: (row.entrants as string[]) ?? [], winners: (row.winners as string[]) ?? [], endsAt: new Date(row.endsAt), ended: row.ended, createdAt: new Date(row.createdAt) };
  }
}

export const giveawaysRepository = new GiveawaysRepository();
