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
}
