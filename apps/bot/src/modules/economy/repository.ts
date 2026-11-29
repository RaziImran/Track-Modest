// §25.3 Economy — Prisma repository layer.
import { prisma } from "@modest/db";
import type {
  InventoryItemRecord,
  LedgerEntryRecord,
  ShopItem,
  WalletRecord,
} from "./schemas.js";
import type { EconomyServiceDeps } from "./service.js";
import { getGuildConfig } from "../settings/repository.js";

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

  /** Get shop items from guild config overrides (key "shop.items"). */
  async getShopItems(guildId: string): Promise<ShopItem[]> {
    const config = await getGuildConfig(guildId);
    if (!config) return [];
    const raw = config.overrides["shop.items"];
    if (!raw || typeof raw !== "string") return [];
    try {
      const parsed = JSON.parse(raw) as ShopItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /** Get inventory items for a user. */
  async getInventoryItems(input: {
    guildId: string;
    userId: string;
  }): Promise<InventoryItemRecord[]> {
    const rows = await prisma.inventoryItem.findMany({
      where: { guildId: input.guildId, userId: input.userId },
      orderBy: { itemKey: "asc" },
    });
    return rows.map((row) => ({
      guildId: row.guildId,
      userId: row.userId,
      itemKey: row.itemKey,
      quantity: row.quantity,
    }));
  }

  /** Create or increment an inventory item. */
  async addInventoryItem(input: {
    guildId: string;
    userId: string;
    itemKey: string;
    quantity: number;
  }): Promise<void> {
    await prisma.inventoryItem.upsert({
      where: {
        guildId_userId_itemKey: {
          guildId: input.guildId,
          userId: input.userId,
          itemKey: input.itemKey,
        },
      },
      update: { quantity: { increment: input.quantity } },
      create: {
        guildId: input.guildId,
        userId: input.userId,
        itemKey: input.itemKey,
        quantity: input.quantity,
      },
    });
  }

  /** Decrement or remove an inventory item. Returns false if not enough quantity. */
  async removeInventoryItem(input: {
    guildId: string;
    userId: string;
    itemKey: string;
    quantity: number;
  }): Promise<boolean> {
    const row = await prisma.inventoryItem.findUnique({
      where: {
        guildId_userId_itemKey: {
          guildId: input.guildId,
          userId: input.userId,
          itemKey: input.itemKey,
        },
      },
    });
    if (!row || row.quantity < input.quantity) return false;
    if (row.quantity === input.quantity) {
      await prisma.inventoryItem.delete({
        where: {
          guildId_userId_itemKey: {
            guildId: input.guildId,
            userId: input.userId,
            itemKey: input.itemKey,
          },
        },
      });
    } else {
      await prisma.inventoryItem.update({
        where: {
          guildId_userId_itemKey: {
            guildId: input.guildId,
            userId: input.userId,
            itemKey: input.itemKey,
          },
        },
        data: { quantity: row.quantity - input.quantity },
      });
    }
    return true;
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
      getShopItems: (guildId: string) => repo.getShopItems(guildId),
      getInventoryItems: (input: { guildId: string; userId: string }) =>
        repo.getInventoryItems(input),
      addInventoryItem: (input: {
        guildId: string;
        userId: string;
        itemKey: string;
        quantity: number;
      }) => repo.addInventoryItem(input),
      removeInventoryItem: (input: {
        guildId: string;
        userId: string;
        itemKey: string;
        quantity: number;
      }) => repo.removeInventoryItem(input),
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
