// §25.3 Economy — Prisma repository layer.
import { createRedis, type Redis } from "@modest/shared";
import { prisma } from "@modest/db";
import type {
  InventoryItemRecord,
  LedgerEntryRecord,
  MemberProfile,
  ShopItem,
  WalletRecord,
} from "./schemas.js";
import type { EconomyServiceDeps, ButtonRateLimitResult } from "./service.js";
import { getGuildConfig } from "../settings/repository.js";

export class EconomyRepository {
  private redisUrl: string | undefined;
  private redis: Redis | null = null;

  constructor(deps?: { redisUrl?: string }) {
    this.redisUrl = deps?.redisUrl;
  }

  private async getRedis(): Promise<Redis | null> {
    if (!this.redisUrl) return null;
    if (!this.redis) {
      this.redis = createRedis(this.redisUrl);
      await this.redis.connect().catch(() => {
        this.redis = null;
      });
    }
    return this.redis;
  }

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

  /** Get member profile for anti-abuse checks. */
  async getMemberProfile(guildId: string, userId: string): Promise<MemberProfile | null> {
    const row = await prisma.member.findUnique({
      where: { guildId_userId: { guildId, userId } },
      select: { userId: true, guildId: true, createdAt: true, rep: true, messageCount: true },
    });
    if (!row) return null;
    return {
      userId: row.userId,
      guildId: row.guildId,
      createdAt: row.createdAt,
      rep: row.rep,
      messageCount: row.messageCount,
    };
  }

  /** Get total coins in circulation for a guild. */
  async getTotalCoinsInCirculation(guildId: string): Promise<bigint> {
    const result = await prisma.wallet.aggregate({
      where: { guildId },
      _sum: { coins: true },
    });
    return result._sum.coins ?? 0n;
  }

  /** Get recent pay senders to a recipient (for alt funneling detection). */
  async getRecentPaySenders(
    guildId: string,
    recipientId: string,
    limit: number,
  ): Promise<MemberProfile[]> {
    // Find recent "trade" ledger entries where the recipient received coins
    const entries = await prisma.ledgerEntry.findMany({
      where: {
        guildId,
        userId: recipientId,
        reason: "trade",
        delta: { gt: 0 },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { ref: true, createdAt: true },
    });

    // Extract sender IDs from refs (format: "pay:<targetId>" or similar)
    const senderIds = new Set<string>();
    for (const entry of entries) {
      if (entry.ref && entry.ref.startsWith("pay:")) {
        const senderId = entry.ref.slice(4); // Remove "pay:" prefix
        if (senderId && senderId !== recipientId) {
          senderIds.add(senderId);
        }
      }
    }

    // Fetch member profiles for senders
    if (senderIds.size === 0) return [];
    const members = await prisma.member.findMany({
      where: {
        guildId,
        userId: { in: Array.from(senderIds) },
      },
      select: { userId: true, guildId: true, createdAt: true, rep: true, messageCount: true },
    });

    return members.map((m) => ({
      userId: m.userId,
      guildId: m.guildId,
      createdAt: m.createdAt,
      rep: m.rep,
      messageCount: m.messageCount,
    }));
  }

  /** Check button press rate limit for game panels. */
  async checkButtonRateLimit(
    guildId: string,
    userId: string,
    panelId: string,
  ): Promise<ButtonRateLimitResult> {
    const redis = await this.getRedis();
    if (!redis) {
      // Redis unavailable - allow but log
      return { allowed: true, currentRate: 0, cooldownApplied: false };
    }

    const now = Date.now();
    const windowStart = now - 1000; // 1 second window
    const key = `economy:button:${guildId}:${userId}:${panelId}`;

    // Add current press to sorted set
    await redis.zadd(key, now.toString(), `${now}-${Math.random()}`);
    // Remove old entries
    await redis.zremrangebyscore(key, 0, windowStart);
    // Set expiry
    await redis.expire(key, 2);

    const currentCount = await redis.zcard(key);

    // Check for automation: >= 10/s for 30 seconds
    const automationKey = `economy:button:auto:${guildId}:${userId}:${panelId}`;
    if (currentCount >= 10) {
      const autoCount = await redis.incr(automationKey);
      if (autoCount === 1) {
        await redis.expire(automationKey, 30);
      }
      if (autoCount >= 30) {
        // 30 seconds of >= 10/s = automation detected
        await redis.setex(`economy:button:cooldown:${guildId}:${userId}:${panelId}`, 600, "1"); // 10 min cooldown
        return { allowed: false, currentRate: currentCount, cooldownApplied: true };
      }
    } else {
      // Reset automation counter if rate drops below 10
      await redis.del(automationKey);
    }

    // Check existing cooldown
    const cooldownKey = `economy:button:cooldown:${guildId}:${userId}:${panelId}`;
    const hasCooldown = await redis.exists(cooldownKey);
    if (hasCooldown) {
      return { allowed: false, currentRate: currentCount, cooldownApplied: true };
    }

    // Rate limit: max 5 per second
    if (currentCount > 5) {
      return { allowed: false, currentRate: currentCount, cooldownApplied: false };
    }

    return { allowed: true, currentRate: currentCount, cooldownApplied: false };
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
      getMemberProfile: (guildId: string, userId: string) => repo.getMemberProfile(guildId, userId),
      getTotalCoinsInCirculation: (guildId: string) => repo.getTotalCoinsInCirculation(guildId),
      getRecentPaySenders: (guildId: string, recipientId: string, limit: number) =>
        repo.getRecentPaySenders(guildId, recipientId, limit),
      checkButtonRateLimit: (guildId: string, userId: string, panelId: string) =>
        repo.checkButtonRateLimit(guildId, userId, panelId),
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

export const economyRepository = new EconomyRepository({ redisUrl: process.env["REDIS_URL"] });
