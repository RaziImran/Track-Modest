import { createRedis, redisKeys } from "@modest/shared";
import { prisma } from "@modest/db";
import type { ConversationTurn, MemoryFact } from "./service.js";

export class NovaRepository {
  private redis: ReturnType<typeof createRedis>;
  constructor(redisUrl: string) {
    this.redis = createRedis(redisUrl);
  }
  async getContext(guildId: string, channelId: string): Promise<ConversationTurn[]> {
    const key = redisKeys.aiConvo(guildId, channelId);
    const raw = await this.redis.lrange(key, 0, 11);
    const out: ConversationTurn[] = [];
    for (const r of raw) {
      try {
        out.push(JSON.parse(r) as ConversationTurn);
      } catch {
        /* skip */
      }
    }
    return out.reverse();
  }
  async appendTurn(guildId: string, channelId: string, turn: ConversationTurn): Promise<void> {
    const key = redisKeys.aiConvo(guildId, channelId);
    await this.redis.lpush(key, JSON.stringify(turn));
    await this.redis.ltrim(key, 0, 11);
    await this.redis.expire(key, 30 * 60);
  }

  // ───────────────────────────── Memory (§22.5) ─────────────────────────────

  async saveMemory(guildId: string, userId: string, fact: string): Promise<void> {
    // Enforce max 20 memories per user per guild, drop oldest
    const existing = await prisma.companionMemory.findMany({
      where: { guildId, userId },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (existing.length >= 20 && existing[0]) {
      // Delete oldest (first in ascending order)
      await prisma.companionMemory.delete({
        where: { id: existing[0].id },
      });
    }
    await prisma.companionMemory.create({
      data: { guildId, userId, fact },
    });
  }

  async getMemories(guildId: string, userId: string): Promise<MemoryFact[]> {
    const rows = await prisma.companionMemory.findMany({
      where: { guildId, userId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({ id: r.id, fact: r.fact, createdAt: r.createdAt }));
  }

  async deleteMemory(guildId: string, userId: string, memoryId: number): Promise<boolean> {
    const result = await prisma.companionMemory.deleteMany({
      where: { id: memoryId, guildId, userId },
    });
    return result.count > 0;
  }

  async clearMemories(guildId: string, userId: string): Promise<number> {
    const result = await prisma.companionMemory.deleteMany({
      where: { guildId, userId },
    });
    return result.count;
  }

  // ───────────────────────── Proactive tracking (§22.7) ─────────────────────────
  // Redis-only bookkeeping for Nova's proactive loop. Keys are kept local to
  // this module (np:*) rather than the shared redisKeys map.

  private lastProactiveKey(guildId: string, channelId: string): string {
    return `np:last:${guildId}:${channelId}`;
  }
  private lastMessageKey(guildId: string, channelId: string): string {
    return `np:msg:${guildId}:${channelId}`;
  }
  private proactiveCountKey(guildId: string, today: string): string {
    return `np:count:${guildId}:${today}`;
  }
  private deescalateKey(guildId: string, channelId: string): string {
    return `np:deesc:${guildId}:${channelId}`;
  }
  private milestoneKey(guildId: string): string {
    return `np:milestone:${guildId}`;
  }

  async getLastProactivePost(guildId: string, channelId: string): Promise<number | null> {
    const raw = await this.redis.get(this.lastProactiveKey(guildId, channelId));
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async setLastProactivePost(guildId: string, channelId: string, ts: number): Promise<void> {
    await this.redis.set(this.lastProactiveKey(guildId, channelId), String(ts), "EX", 24 * 60 * 60);
  }

  async getLastMessageAt(guildId: string, channelId: string): Promise<number> {
    const raw = await this.redis.get(this.lastMessageKey(guildId, channelId));
    if (raw === null) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  async setLastMessageAt(guildId: string, channelId: string, ts: number): Promise<void> {
    await this.redis.set(this.lastMessageKey(guildId, channelId), String(ts), "EX", 24 * 60 * 60);
  }

  async getProactivePostsToday(guildId: string): Promise<number> {
    const today = new Date().toISOString().slice(0, 10);
    const raw = await this.redis.get(this.proactiveCountKey(guildId, today));
    if (raw === null) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  async incrProactivePostsToday(guildId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const key = this.proactiveCountKey(guildId, today);
    const val = await this.redis.incr(key);
    // Keep the counter for 48h so a stale key never leaks; reset is per-UTC-day.
    if (val === 1) await this.redis.expire(key, 48 * 60 * 60);
  }

  async resetProactivePostsToday(guildId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    await this.redis.del(this.proactiveCountKey(guildId, today));
  }

  async getLastDeescalationAt(guildId: string, channelId: string): Promise<number | null> {
    const raw = await this.redis.get(this.deescalateKey(guildId, channelId));
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async setLastDeescalationAt(guildId: string, channelId: string, ts: number): Promise<void> {
    await this.redis.set(this.deescalateKey(guildId, channelId), String(ts), "EX", 24 * 60 * 60);
  }

  async getLastMilestonePosted(guildId: string): Promise<number | null> {
    const raw = await this.redis.get(this.milestoneKey(guildId));
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  async setLastMilestonePosted(guildId: string, milestone: number): Promise<void> {
    await this.redis.set(this.milestoneKey(guildId), String(milestone));
  }

  private automodHitsKey(guildId: string, channelId: string): string {
    return `np:automod:${guildId}:${channelId}`;
  }

  /** Rolling count of AutoMod hits in a channel (5-min window via TTL). */
  async incrChannelAutomodHit(guildId: string, channelId: string): Promise<number> {
    const key = this.automodHitsKey(guildId, channelId);
    const val = await this.redis.incr(key);
    if (val === 1) await this.redis.expire(key, 5 * 60);
    return val;
  }

  async getChannelAutomodHits(guildId: string, channelId: string): Promise<number> {
    const raw = await this.redis.get(this.automodHitsKey(guildId, channelId));
    if (raw === null) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
}
