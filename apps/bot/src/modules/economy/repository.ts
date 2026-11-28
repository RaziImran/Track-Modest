// §25.3 Economy — Prisma repository layer.
import { prisma } from "@modest/db";
import type { LedgerEntryRecord, WalletRecord } from "./schemas.js";
import type { EconomyServiceDeps } from "./service.js";

export class EconomyRepository {
  /** Get a wallet by guild+user. Returns null if none exists. */
  async getWallet(input: { guildId: string; userId: string }): Promise<WalletRecord | null> {
    const row = await prisma.wallet.findUnique({
      where: { guildId_userId: { guildId: input.guildId, userId: input.userId } },
    });
    if (!row) return null;
    return this.mapWallet(row);
  }

  /** Create a new wallet. */
  async createWallet(input: {
    guildId: string;
    userId: string;
    coins?: bigint;
    bank?: bigint;
  }): Promise<WalletRecord> {
    const row = await prisma.wallet.create({
      data: {
        guildId: input.guildId,
        userId: input.userId,
        coins: input.coins ?? 0n,
        bank: input.bank ?? 0n,
      },
    });
    return this.mapWallet(row);
  }

  /** Update wallet coins (used after add/remove). */
  async updateWalletCoins(input: {
    guildId: string;
    userId: string;
    coins: bigint;
  }): Promise<WalletRecord> {
    const row = await prisma.wallet.update({
      where: { guildId_userId: { guildId: input.guildId, userId: input.userId } },
      data: { coins: input.coins },
    });
    return this.mapWallet(row);
  }

  /** Update wallet cooldown timestamps and streak. */
  async updateWalletTimestamps(input: {
    guildId: string;
    userId: string;
    lastDaily?: Date | null;
    lastWeekly?: Date | null;
    lastWork?: Date | null;
    dailyStreak?: number;
  }): Promise<WalletRecord> {
    const row = await prisma.wallet.update({
      where: { guildId_userId: { guildId: input.guildId, userId: input.userId } },
      data: {
        lastDaily: input.lastDaily,
        lastWeekly: input.lastWeekly,
        lastWork: input.lastWork,
        dailyStreak: input.dailyStreak,
      },
    });
    return this.mapWallet(row);
  }

  /** Append a ledger entry. */
  async appendLedger(input: {
    guildId: string;
    userId: string;
    delta: bigint;
    balanceAfter: bigint;
    reason: string;
    ref?: string | null;
  }): Promise<LedgerEntryRecord> {
    const row = await prisma.ledgerEntry.create({
      data: {
        guildId: input.guildId,
        userId: input.userId,
        delta: input.delta,
        balanceAfter: input.balanceAfter,
        reason: input.reason,
        ref: input.ref ?? null,
      },
    });
    return this.mapLedger(row);
  }

  /** Get recent ledger entries for a user (most recent first). */
  async getLedger(
    input: { guildId: string; userId: string },
    limit: number,
  ): Promise<LedgerEntryRecord[]> {
    const rows = await prisma.ledgerEntry.findMany({
      where: { guildId: input.guildId, userId: input.userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((row) => this.mapLedger(row));
  }

  /** Create service deps from repository instance. */
  static createServiceDeps(repo: EconomyRepository): EconomyServiceDeps {
    return {
      getWallet: (input: { guildId: string; userId: string }) => repo.getWallet(input),
      createWallet: (input: { guildId: string; userId: string; coins?: bigint; bank?: bigint }) =>
        repo.createWallet(input),
      updateWalletCoins: (input: { guildId: string; userId: string; coins: bigint }) =>
        repo.updateWalletCoins(input),
      appendLedger: (input: {
        guildId: string;
        userId: string;
        delta: bigint;
        balanceAfter: bigint;
        reason: string;
        ref?: string | null;
      }) => repo.appendLedger(input),
    };
  }

  private mapWallet(row: {
    guildId: string;
    userId: string;
    coins: bigint;
    bank: bigint;
    lastDaily: Date | null;
    lastWeekly: Date | null;
    lastWork: Date | null;
    dailyStreak: number;
  }): WalletRecord {
    return {
      guildId: row.guildId,
      userId: row.userId,
      coins: row.coins.toString(),
      bank: row.bank.toString(),
      lastDaily: row.lastDaily,
      lastWeekly: row.lastWeekly,
      lastWork: row.lastWork,
      dailyStreak: row.dailyStreak,
    };
  }

  private mapLedger(row: {
    id: bigint;
    guildId: string;
    userId: string;
    delta: bigint;
    balanceAfter: bigint;
    reason: string;
    ref: string | null;
    createdAt: Date;
  }): LedgerEntryRecord {
    return {
      id: row.id.toString(),
      guildId: row.guildId,
      userId: row.userId,
      delta: row.delta.toString(),
      balanceAfter: row.balanceAfter.toString(),
      reason: row.reason,
      ref: row.ref,
      createdAt: row.createdAt,
    };
  }
}

export const economyRepository = new EconomyRepository();
