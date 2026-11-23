// §16.4 XP & levels repository — Prisma + Redis operations.
import { prisma } from "@modest/db";
import { createRedis, redisKeys, type Redis } from "@modest/shared";
import { levelFromTotalXp } from "./service.js";

export interface XpRepositoryDeps {
  redisUrl: string;
}

export class XpRepository {
  private redis: Redis;

  constructor(_deps: XpRepositoryDeps) {
    this.redis = createRedis(_deps.redisUrl);
  }

  // ───────────────────────────── Prisma: Member.xp / level ─────────────────────────────

  async getMemberXp(guildId: string, userId: string): Promise<{
    xp: number;
    level: number;
  }> {
    const member = await prisma.member.findUnique({
      where: { guildId_userId: { guildId, userId } },
      select: { xp: true, level: true },
    });
    return { xp: member?.xp ?? 0, level: member?.level ?? 0 };
  }

  async addXp(guildId: string, userId: string, amount: number): Promise<{
    totalXp: number;
    level: number;
  }> {
    const current = await this.getMemberXp(guildId, userId);
    const totalXp = current.xp + Math.max(0, Math.trunc(amount));
    const level = levelFromTotalXp(totalXp);
    await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { xp: totalXp, level },
      create: { guildId, userId, xp: totalXp, level },
      select: { xp: true },
    });
    return { totalXp, level };
  }

  async setXp(guildId: string, userId: string, totalXp: number): Promise<{
    level: number;
  }> {
    const xp = Math.max(0, Math.trunc(totalXp));
    const level = levelFromTotalXp(xp);
    await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { xp, level },
      create: { guildId, userId, xp, level },
      select: { xp: true },
    });
    return { level };
  }

  async resetXp(guildId: string, userId: string): Promise<void> {
    await prisma.member.upsert({
      where: { guildId_userId: { guildId, userId } },
      update: { xp: 0, level: 0 },
      create: { guildId, userId, xp: 0, level: 0 },
      select: { xp: true },
    });
  }

  // ───────────────────────────── Prisma: leaderboards ─────────────────────────────

  async getLeaderboardXp(
    guildId: string,
    limit: number,
  ): Promise<Array<{ userId: string; xp: number; level: number }>> {
    const members = await prisma.member.findMany({
      where: { guildId, xp: { gt: 0 } },
      orderBy: { xp: "desc" },
      take: limit,
      select: { userId: true, xp: true, level: true },
    });
    return members.map((m) => ({
      userId: m.userId,
      xp: Number(m.xp),
      level: Number(m.level),
    }));
  }

  async getLeaderboardVoice(
    guildId: string,
    limit: number,
  ): Promise<Array<{ userId: string; voiceMinutes: number }>> {
    const members = await prisma.member.findMany({
      where: { guildId, voiceMinutes: { gt: 0 } },
      orderBy: { voiceMinutes: "desc" },
      take: limit,
      select: { userId: true, voiceMinutes: true },
    });
    return members.map((m) => ({
      userId: m.userId,
      voiceMinutes: Number(m.voiceMinutes),
    }));
  }

  // ───────────────────────────── Prisma: level roles ─────────────────────────────

  async getLevelRoles(guildId: string): Promise<Array<{ level: number; roleId: string }>> {
    const rows = await prisma.levelRole.findMany({ where: { guildId } });
    return rows.map((r) => ({ level: Number(r.level), roleId: r.roleId }));
  }

  async setLevelRole(guildId: string, level: number, roleId: string): Promise<void> {
    await prisma.levelRole.upsert({
      where: { guildId_level: { guildId, level: Math.trunc(level) } },
      update: { roleId },
      create: { guildId, level: Math.trunc(level), roleId },
    });
  }

  // ───────────────────────────── Guild config: XP settings ─────────────────────────────

  async getXpSettings(guildId: string): Promise<Record<string, unknown>> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    return (row?.overrides as Record<string, unknown> | undefined) ?? {};
  }

  // ───────────────────────────── Redis: XP cooldown ─────────────────────────────

  async getXpCooldown(guildId: string, userId: string): Promise<number> {
    try {
      const ttl = await this.redis.ttl(redisKeys.xpCd(guildId, userId));
      return ttl > 0 ? ttl : 0;
    } catch {
      return 0;
    }
  }

  async setXpCooldown(guildId: string, userId: string): Promise<void> {
    const key = redisKeys.xpCd(guildId, userId);
    await this.redis.set(key, "1");
    await this.redis.expire(key, 60);
  }

  // ───────────────────────────── Redis: voice session tracking ─────────────────────────────

  async getVoiceSessionStart(guildId: string, userId: string): Promise<number | null> {
    try {
      const raw = await this.redis.hget(redisKeys.voiceSession(guildId), userId);
      if (raw === null) return null;
      const ms = Number(raw);
      return Number.isFinite(ms) ? ms : null;
    } catch {
      return null;
    }
  }

  async setVoiceSessionStart(guildId: string, userId: string, startedAt: number): Promise<void> {
    await this.redis.hset(redisKeys.voiceSession(guildId), userId, String(startedAt));
  }

  async deleteVoiceSessionStart(guildId: string, userId: string): Promise<void> {
    await this.redis.hdel(redisKeys.voiceSession(guildId), userId);
  }
}
