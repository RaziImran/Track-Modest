import { createRedis, redisKeys } from "@modest/shared";
import type { ConversationTurn } from "./service.js";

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
}
