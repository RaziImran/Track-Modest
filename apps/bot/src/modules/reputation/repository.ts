// §20 Reputation repository — Prisma + Redis operations.
import { prisma } from "@modest/db";
import type { ReputationServiceDeps, RepRank } from "./schemas.js";
import { createRedis, redisKeys, type Redis } from "@modest/shared";

export interface ReputationRepositoryDeps {
  redisUrl: string;
  /** Fetch a Discord user's account creation timestamp (ms). */
  getUserCreatedAt: (userId: string) => Promise<number | null>;
  /** Fetch a guild member's join timestamp (ms). */
  getMemberJoinedAt: (guildId: string, userId: string) => Promise<number | null>;
}

export class ReputationRepository {
  private redis: Redis;

  constructor(private deps: ReputationRepositoryDeps) {
    this.redis = createRedis(deps.redisUrl);
  }

  // ───────────────────────────── Prisma: Member.rep ─────────────────────────────

  async getMemberRep(guildId: string, userId: string): Promise<number> {
    const member = await prisma.member.findUnique({
      where: { guildId_userId: { guildId, userId } },
      select: { rep: true, repFrozen: true },
    });
    return member?.rep ?? 0;
  }

  async setMemberRep(
    guildId: string,
    userId: string,
    rep: number,
    cleanSince: Date,
  ): Promise<number> {
    const updated = await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { rep, cleanSince },
      create: { guildId, userId, rep, cleanSince },
      select: { rep: true },
    });
    return updated.rep;
  }

  async isRepFrozen(guildId: string, userId: string): Promise<boolean> {
    const member = await prisma.member.findUnique({
      where: { guildId_userId: { guildId, userId } },
      select: { repFrozen: true },
    });
    return member?.repFrozen ?? false;
  }

  // ───────────────────────────── Prisma: RepEvent ─────────────────────────────

  async createRepEvent(input: {
    guildId: string;
    userId: string;
    delta: number;
    source: string;
    sourceRef?: string;
  }): Promise<void> {
    await prisma.repEvent.create({
      data: {
        guildId: input.guildId,
        userId: input.userId,
        delta: input.delta,
        source: input.source,
        sourceRef: input.sourceRef ?? null,
      },
    });
  }

  async getRepEvents(
    guildId: string,
    userId: string,
    limit: number,
  ): Promise<Array<{ delta: number; source: string; sourceRef: string | null; createdAt: Date }>> {
    const rows = await prisma.repEvent.findMany({
      where: { guildId, userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((r) => ({
      delta: Number(r.delta),
      source: r.source as string,
      sourceRef: r.sourceRef,
      createdAt: r.createdAt,
    }));
  }

  async getThanksPairCount(
    giverId: string,
    receiverId: string,
    windowDays: number,
  ): Promise<number> {
    const cutoff = new Date(Date.now() - windowDays * 86400000);
    return prisma.repEvent.count({
      where: {
        userId: receiverId,
        source: "thanks",
        sourceRef: giverId,
        createdAt: { gte: cutoff },
      },
    });
  }

  async recordThanksPair(_giverId: string, _receiverId: string): Promise<void> {
    // Thanks pairs are tracked implicitly via RepEvent rows with sourceRef = giverId.
    // No separate table needed; getThanksPairCount queries RepEvent directly.
  }

  async getRecentThanksBetween(
    giverId: string,
    receiverId: string,
    windowDays: number,
  ): Promise<{ aToB: number; bToA: number }> {
    const cutoff = new Date(Date.now() - windowDays * 86400000);
    const [aToB, bToA] = await Promise.all([
      prisma.repEvent.count({
        where: {
          userId: receiverId,
          source: "thanks",
          sourceRef: giverId,
          createdAt: { gte: cutoff },
        },
      }),
      prisma.repEvent.count({
        where: {
          userId: giverId,
          source: "thanks",
          sourceRef: receiverId,
          createdAt: { gte: cutoff },
        },
      }),
    ]);
    return { aToB, bToA };
  }

  // ───────────────────────────── Redis: daily caps ─────────────────────────────

  async getDailyCap(
    guildId: string,
    userId: string,
    date: string,
    source: string,
  ): Promise<number> {
    const key = redisKeys.repDaily(guildId, userId, date);
    const raw = await this.redis.hget(key, source);
    return raw ? parseInt(raw, 10) : 0;
  }

  async setDailyCap(
    guildId: string,
    userId: string,
    date: string,
    source: string,
    amount: number,
  ): Promise<void> {
    const key = redisKeys.repDaily(guildId, userId, date);
    await this.redis.hset(key, source, String(amount));
    // TTL: keep for 2 days to handle timezone edge cases
    await this.redis.expire(key, 172800);
  }

  async incrementDailyCap(
    guildId: string,
    userId: string,
    date: string,
    source: string,
    amount: number,
  ): Promise<number> {
    const key = redisKeys.repDaily(guildId, userId, date);
    const newVal = await this.redis.hincrby(key, source, amount);
    await this.redis.expire(key, 172800);
    return newVal;
  }

  // ───────────────────────────── Discord data ─────────────────────────────

  async getAccountAgeDays(userId: string): Promise<number> {
    const createdAt = await this.deps.getUserCreatedAt(userId);
    if (createdAt === null) return 999; // Unknown → treat as old
    return Math.floor((Date.now() - createdAt) / 86400000);
  }

  async getGuildJoinDays(guildId: string, userId: string): Promise<number> {
    const joinedAt = await this.deps.getMemberJoinedAt(guildId, userId);
    if (joinedAt === null) return 999; // Unknown → treat as old
    return Math.floor((Date.now() - joinedAt) / 86400000);
  }

  // ───────────────────────────── Rank roles ─────────────────────────────

  async getRankRoles(_guildId: string): Promise<Record<string, string>> {
    // Rank roles are stored in guild config overrides as rep.rankRoles.<rank> = roleId
    // For now, read from a JSON setting. Returns empty map until config engine is wired.
    return {};
  }

  async updateRankRole(
    _guildId: string,
    _userId: string,
    _rank: RepRank,
  ): Promise<void> {
    // Rank role updates are handled by the command layer (Discord API).
    // Repository records the intent; command applies the role change.
  }

  // §20.7 Leaderboard — top N members by rep (positive only)
  async getLeaderboard(guildId: string, limit: number): Promise<Array<{ userId: string; rep: number }>> {
    const members = await prisma.member.findMany({
      where: { guildId, rep: { gt: 0 } },
      orderBy: { rep: "desc" },
      take: limit,
      select: { userId: true, rep: true },
    });
    return members;
  }

  // ───────────────────────────── Service deps wiring ─────────────────────────────

  static createServiceDeps(repo: ReputationRepository): ReputationServiceDeps {
    return {
      getMemberRep: (g, u) => repo.getMemberRep(g, u),
      setMemberRep: (g, u, r, c) => repo.setMemberRep(g, u, r, c),
      createRepEvent: (input) => repo.createRepEvent(input),
      getDailyCap: (g, u, d, s) => repo.getDailyCap(g, u, d, s),
      setDailyCap: (g, u, d, s, a) => repo.setDailyCap(g, u, d, s, a),
      incrementDailyCap: (g, u, d, s, a) => repo.incrementDailyCap(g, u, d, s, a),
      getAccountAgeDays: (u) => repo.getAccountAgeDays(u),
      getGuildJoinDays: (g, u) => repo.getGuildJoinDays(g, u),
      getThanksPairCount: (g, r, w) => repo.getThanksPairCount(g, r, w),
      recordThanksPair: (g, r) => repo.recordThanksPair(g, r),
      getRecentThanksBetween: (g, r, w) => repo.getRecentThanksBetween(g, r, w),
      isRepFrozen: (g, u) => repo.isRepFrozen(g, u),
      getRankRoles: (g) => repo.getRankRoles(g),
      updateRankRole: (g, u, r) => repo.updateRankRole(g, u, r),
      getRecentMessages: async () => [],
      isAutoModRemovedRecently: async () => false,
      getRepEvents: (g, u, l) => repo.getRepEvents(g, u, l),
      getLeaderboard: (g, l) => repo.getLeaderboard(g, l),
    };
  }
}
