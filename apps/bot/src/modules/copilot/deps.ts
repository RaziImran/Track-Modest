// §24.2 Mod copilot — AI deps wiring. Shared by commands/copilot.ts.
// Mirrors the Nova and assistant wiring pattern.

import { createRedis, type Redis } from "@modest/shared";
import { prisma } from "@modest/db";
import {
  generate,
  createDefaultGenerateContent,
  type AIServiceDeps,
} from "@modest/ai";

export const copilotRedis: Redis = createRedis(process.env["REDIS_URL"] ?? "redis://localhost:6379");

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
    const val = await copilotRedis.incr(key);
    await copilotRedis.expire(key, ttlSec);
    return val;
  },
  redisGet: async (key: string) => copilotRedis.get(key),
  redisSet: async (key: string, value: string, ttlSec: number) => {
    await copilotRedis.set(key, value, "EX", ttlSec);
  },
  redisDel: async (key: string) => {
    await copilotRedis.del(key);
  },
  isOutputBlocked: async () => false,
  recordAIUsage: async (input: {
    guildId?: string;
    userId?: string;
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }) => {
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
  generateContent: async (input: Parameters<AIServiceDeps["generateContent"]>[0]) => {
    const gc = await getGenerateContent();
    return gc(input);
  },
  callTool: async () => {
    throw new Error("copilot does not support tool calls");
  },
};

export { generate };
