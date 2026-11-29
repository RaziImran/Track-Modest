// §40.4 Streaks — Prisma repository layer.
import { prisma } from "@modest/db";
import type { StreakRecord, StreakType, StreaksServiceDeps } from "./schemas.js";

export class StreaksRepository {
  /** Fetch a single streak row, or null when none exists. */
  async getStreak(
    guildId: string,
    userId: string,
    type: StreakType,
  ): Promise<StreakRecord | null> {
    const row = await prisma.streak.findUnique({
      where: { guildId_userId_type: { guildId, userId, type } },
    });
    return row ? this.mapStreak(row) : null;
  }

  /** Upsert a full streak row. */
  async saveStreak(record: StreakRecord): Promise<StreakRecord> {
    const row = await prisma.streak.upsert({
      where: { guildId_userId_type: { guildId: record.guildId, userId: record.userId, type: record.type } },
      create: {
        guildId: record.guildId,
        userId: record.userId,
        type: record.type,
        dailyStreak: record.dailyStreak,
        novaStreak: record.novaStreak,
        questStreak: record.questStreak,
        lastClaimDate: record.lastClaimDate,
        lastNovaDate: record.lastNovaDate,
        lastQuestDate: record.lastQuestDate,
        freezes: record.freezes,
        freezeLastGranted: record.freezeLastGranted,
      },
      update: {
        dailyStreak: record.dailyStreak,
        novaStreak: record.novaStreak,
        questStreak: record.questStreak,
        lastClaimDate: record.lastClaimDate,
        lastNovaDate: record.lastNovaDate,
        lastQuestDate: record.lastQuestDate,
        freezes: record.freezes,
        freezeLastGranted: record.freezeLastGranted,
      },
    });
    return this.mapStreak(row);
  }

  /** Build service deps from this repository instance. */
  static createServiceDeps(repo: StreaksRepository): StreaksServiceDeps {
    return {
      getStreak: (guildId: string, userId: string, type: StreakType) =>
        repo.getStreak(guildId, userId, type),
      saveStreak: (record: StreakRecord) => repo.saveStreak(record),
    };
  }

  private mapStreak(row: {
    guildId: string;
    userId: string;
    type: string;
    dailyStreak: number;
    novaStreak: number;
    questStreak: number;
    lastClaimDate: Date | null;
    lastNovaDate: Date | null;
    lastQuestDate: Date | null;
    freezes: number;
    freezeLastGranted: Date | null;
  }): StreakRecord {
    return {
      guildId: row.guildId,
      userId: row.userId,
      type: row.type as StreakType,
      dailyStreak: row.dailyStreak,
      novaStreak: row.novaStreak,
      questStreak: row.questStreak,
      lastClaimDate: row.lastClaimDate,
      lastNovaDate: row.lastNovaDate,
      lastQuestDate: row.lastQuestDate,
      freezes: row.freezes,
      freezeLastGranted: row.freezeLastGranted,
    };
  }
}

export const streaksRepository = new StreaksRepository();