// §30 Profile — Prisma + Redis repository layer.
import { prisma } from "@modest/db";
import { createRedis, redisKeys, type Redis } from "@modest/shared";
import type {
  BadgeRecord,
  CompanionBondRecord,
  MemberBadgeRecord,
  MemberRecord,
  ProfileServiceDeps,
  ShopkeeperSaveRecord,
  WalletRecord,
} from "./schemas.js";

function getRedisUrl(): string | undefined {
  return process.env["REDIS_URL"];
}

export class ProfileRepository {
  private redisUrl: string | undefined;

  constructor() {
    this.redisUrl = getRedisUrl();
  }

  /** Member profile (rep, xp, level, ...). */
  async getMember(guildId: string, userId: string): Promise<MemberRecord | null> {
    const row = await prisma.member.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    if (!row) return null;
    return {
      guildId: row.guildId,
      userId: row.userId,
      rep: row.rep,
      xp: row.xp,
      level: row.level,
      messageCount: row.messageCount,
    };
  }

  /** Wallet coins. */
  async getWallet(guildId: string, userId: string): Promise<WalletRecord | null> {
    const row = await prisma.wallet.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    if (!row) return null;
    return { coins: row.coins };
  }

  /** Nova companion bond level & streak. */
  async getCompanionBond(guildId: string, userId: string): Promise<CompanionBondRecord | null> {
    const row = await prisma.companionBond.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    if (!row) return null;
    return { bondLevel: row.bondLevel, bondXp: row.bondXp, streakDays: row.streakDays };
  }

  /** Shopkeeper prestige stars. */
  async getShopkeeperSave(guildId: string, userId: string): Promise<ShopkeeperSaveRecord | null> {
    const row = await prisma.shopkeeperSave.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    if (!row) return null;
    return { prestigeStars: row.prestigeStars };
  }

  /** Hollowdeep deepest depth reached by the player. */
  async getHollowdeepDepth(_guildId: string, _userId: string): Promise<number> {
    // Hollowdeep depth tracking is owned by the Hollowdeep module (HD). Not yet wired;
    // return 0 so the profile card renders without failing until depth data exists.
    return 0;
  }

  /** All badge definitions from the Badge table. */
  async getBadges(): Promise<BadgeRecord[]> {
    const rows = await prisma.badge.findMany({ orderBy: { key: "asc" } });
    return rows.map((row) => ({
      key: row.key,
      name: row.name,
      description: row.description,
      icon: row.icon,
      hidden: row.hidden,
    }));
  }

  /** Badges earned by a member in a guild. */
  async getMemberBadges(guildId: string, userId: string): Promise<MemberBadgeRecord[]> {
    const rows = await prisma.memberBadge.findMany({
      where: { guildId, userId },
      orderBy: { earnedAt: "asc" },
    });
    return rows.map((row) => ({
      guildId: row.guildId,
      userId: row.userId,
      badgeKey: row.badgeKey,
      earnedAt: row.earnedAt,
    }));
  }

  // ───────────────────────────── Redis card cache (§30.1) ─────────────────────────────

  private async withRedis<T>(fn: (_redis: Redis) => Promise<T>): Promise<T | null> {
    if (!this.redisUrl) return null;
    const redis = createRedis(this.redisUrl);
    try {
      return await fn(redis);
    } finally {
      await redis.disconnect();
    }
  }

  async getCachedCard(guildId: string, userId: string, hash: string): Promise<Buffer | null> {
    return this.withRedis(async (redis) => {
      return redis.getBuffer(redisKeys.profileCard(guildId, userId, hash));
    });
  }

  async setCachedCard(
    guildId: string,
    userId: string,
    hash: string,
    buffer: Buffer,
    ttlSec: number,
  ): Promise<void> {
    await this.withRedis(async (redis) => {
      await redis.set(redisKeys.profileCard(guildId, userId, hash), buffer, "EX", ttlSec);
    });
  }

  /** Build service deps from this repository instance. */
  static createServiceDeps(repo: ProfileRepository): ProfileServiceDeps {
    return {
      getMember: (guildId: string, userId: string) => repo.getMember(guildId, userId),
      getWallet: (guildId: string, userId: string) => repo.getWallet(guildId, userId),
      getCompanionBond: (guildId: string, userId: string) =>
        repo.getCompanionBond(guildId, userId),
      getShopkeeperSave: (guildId: string, userId: string) =>
        repo.getShopkeeperSave(guildId, userId),
      getHollowdeepDepth: (guildId: string, userId: string) =>
        repo.getHollowdeepDepth(guildId, userId),
      getBadges: () => repo.getBadges(),
      getMemberBadges: (guildId: string, userId: string) =>
        repo.getMemberBadges(guildId, userId),
    };
  }
}

export const profileRepository = new ProfileRepository();
