// §27.7 Trading — Prisma repository layer.
import { prisma } from "@modest/db";
import type { TradeLogEntry, TradingSettings } from "./schemas.js";
import { getGuildConfig } from "../settings/repository.js";

export class TradingRepository {
  /** Get trading settings for a guild. */
  async getSettings(guildId: string): Promise<TradingSettings> {
    const config = await getGuildConfig(guildId);
    if (!config) return { enabled: false };
    const raw = config.overrides["games.enabled"];
    const enabled = raw === "true" || raw === true;
    return { enabled };
  }

  /** Set trading enabled state for a guild. */
  async setEnabled(guildId: string, enabled: boolean): Promise<void> {
    const config = await getGuildConfig(guildId);
    const overrides = config?.overrides ?? {};
    await prisma.guildConfig.upsert({
      where: { guildId },
      update: { overrides: { ...overrides, "games.enabled": enabled } },
      create: { guildId, overrides: { "games.enabled": enabled } },
    });
  }

  /** Create a trade log entry. */
  async createTradeLog(entry: TradeLogEntry): Promise<void> {
    await prisma.tradeLog.create({
      data: {
        guildId: entry.guildId,
        userId: entry.userId,
        partnerId: entry.partnerId,
        givenCoins: entry.givenCoins,
        receivedCoins: entry.receivedCoins,
        givenItems: entry.givenItems,
        receivedItems: entry.receivedItems,
      },
    });
  }

  /** Get trade log entries for a user. */
  async getTradeLog(
    guildId: string,
    userId: string,
    limit = 20,
  ): Promise<Array<{
    id: string;
    guildId: string;
    userId: string;
    partnerId: string;
    givenCoins: bigint;
    receivedCoins: bigint;
    givenItems: Array<{ itemKey: string; quantity: number }>;
    receivedItems: Array<{ itemKey: string; quantity: number }>;
    createdAt: Date;
  }>> {
    const rows = await prisma.tradeLog.findMany({
      where: { guildId, userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      guildId: row.guildId,
      userId: row.userId,
      partnerId: row.partnerId,
      givenCoins: row.givenCoins,
      receivedCoins: row.receivedCoins,
      givenItems: row.givenItems as Array<{ itemKey: string; quantity: number }>,
      receivedItems: row.receivedItems as Array<{ itemKey: string; quantity: number }>,
      createdAt: row.createdAt,
    }));
  }

  /** Create service deps from repository instance (reuses economy deps pattern). */
  static createServiceDeps(repo: TradingRepository) {
    return {
      getSettings: (guildId: string) => repo.getSettings(guildId),
      setEnabled: (guildId: string, enabled: boolean) => repo.setEnabled(guildId, enabled),
      createTradeLog: (entry: TradeLogEntry) => repo.createTradeLog(entry),
      getTradeLog: (guildId: string, userId: string, limit?: number) => repo.getTradeLog(guildId, userId, limit),
    };
  }
}

export const tradingRepository = new TradingRepository();
