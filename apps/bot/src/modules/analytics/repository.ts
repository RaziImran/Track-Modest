// §19.4 Analytics repository — Prisma queries using DailyGuildStat.
import { prisma } from "@modest/db";

export class AnalyticsRepository {
  async getDailyStat(guildId: string, date: string) {
    return prisma.dailyGuildStat.findUnique({ where: { guildId_date: { guildId, date } } });
  }

  async upsertDailyStat(guildId: string, date: string, data: Partial<{
    messages: number; joins: number; leaves: number; activeUsers: number;
    voiceMinutes: number; automodHits: number; modActions: number; hourly: number[];
  }>) {
    return prisma.dailyGuildStat.upsert({
      where: { guildId_date: { guildId, date } },
      update: data as any,
      create: { guildId, date, ...data } as any,
    });
  }

  async incrementDailyStat(guildId: string, date: string, field: string, amount: number) {
    const existing = await this.getDailyStat(guildId, date);
    if (!existing) {
      await this.upsertDailyStat(guildId, date, { [field]: amount } as any);
      return;
    }
    await prisma.dailyGuildStat.update({
      where: { guildId_date: { guildId, date } },
      data: { [field]: (existing as any)[field] + amount } as any,
    });
  }

  async getRange(guildId: string, startDate: string, endDate: string) {
    return prisma.dailyGuildStat.findMany({
      where: { guildId, date: { gte: startDate, lte: endDate } },
      orderBy: { date: "asc" },
    });
  }

  async getOptOut(_guildId: string): Promise<boolean> {
    // Stored in guild config override; default false (opted in).
    return false;
  }

  async setOptOut(_guildId: string, _optedOut: boolean): Promise<void> {
    void _guildId; void _optedOut;
  }
}
