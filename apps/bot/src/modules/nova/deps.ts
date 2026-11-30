// §21 AI deps wiring for Nova chat. Shared by index.ts (MessageCreate listener)
// and commands/talk.ts so both use the same generate() deps and Redis client.
import { createRedis, type Redis } from "@modest/shared";
import { prisma } from "@modest/db";
import {
  generate,
  createDefaultGenerateContent,
  type AIServiceDeps,
} from "@modest/ai";
import { NovaRepository } from "./repository.js";
import { callTool } from "./tools.js";

export const redisUrl = process.env["REDIS_URL"] ?? "redis://localhost:6379";
export const novaRepository = new NovaRepository(redisUrl);
export const aiRedis: Redis = createRedis(redisUrl);

let _generateContent: AIServiceDeps["generateContent"] | null = null;
async function getGenerateContent(): Promise<AIServiceDeps["generateContent"]> {
  if (!_generateContent) {
    _generateContent = await createDefaultGenerateContent();
  }
  return _generateContent;
}

export const aiDeps: AIServiceDeps = {
  getCompanionConfig: async (guildId: string) => {
    const row = await prisma.companionConfig.findUnique({ where: { guildId } });
    if (!row) return null;
    return {
      enabled: row.enabled,
      name: row.name,
      persona: row.persona,
      customPersona: row.customPersona,
      channels: row.channels,
      serverKnowledge: row.serverKnowledge ?? "",
      proactive: row.proactive,
      dailyGuildLimit: row.dailyGuildLimit,
      perUserDailyLimit: row.perUserDailyLimit,
    };
  },
  getUserGlobal: async (userId: string) => {
    const row = await prisma.userGlobal.findUnique({ where: { userId } });
    if (!row) return null;
    return { aiDataConsent: row.aiDataConsent, blockedFromAI: row.blockedFromAI };
  },
  redisIncr: async (key: string, ttlSec: number) => {
    const val = await aiRedis.incr(key);
    await aiRedis.expire(key, ttlSec);
    return val;
  },
  redisGet: async (key: string) => aiRedis.get(key),
  redisSet: async (key: string, value: string, ttlSec: number) => {
    await aiRedis.set(key, value, "EX", ttlSec);
  },
  redisDel: async (key: string) => {
    await aiRedis.del(key);
  },
  isOutputBlocked: async () => false,
  recordAIUsage: async (input) => {
    await prisma.aIUsage.create({
      data: {
        guildId: input.guildId ?? undefined,
        userId: input.userId ?? undefined,
        feature: input.feature,
        model: input.model,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
      },
    });
  },
  generateContent: async (input) => {
    const gc = await getGenerateContent();
    return gc(input);
  },
  callTool: async (input) => callTool(input.name, input.args, { guildId: input.guildId, userId: input.userId }),
};

export { generate };
