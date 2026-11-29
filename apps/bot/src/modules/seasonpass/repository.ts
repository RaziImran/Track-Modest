import { prisma } from "@modest/db";
import type { Season, SeasonProgress } from "./schemas.js";

export class SeasonPassRepository {
  async getSeason(seasonId: string): Promise<Season | null> {
    const r = await prisma.season.findUnique({ where: { seasonId } });
    if (!r) return null;
    return { seasonId: r.seasonId, startDate: r.startDate, endDate: r.endDate, isActive: r.isActive, tierCount: r.tierCount };
  }
  async getActiveSeason(): Promise<Season | null> {
    const r = await prisma.season.findFirst({ where: { isActive: true } });
    if (!r) return null;
    return { seasonId: r.seasonId, startDate: r.startDate, endDate: r.endDate, isActive: r.isActive, tierCount: r.tierCount };
  }
  async getProgress(guildId: string, userId: string, seasonId: string): Promise<SeasonProgress | null> {
    const r = await prisma.seasonProgress.findUnique({ where: { guildId_userId_seasonId: { guildId, userId, seasonId } } });
    if (!r) return null;
    return { guildId: r.guildId, userId: r.userId, seasonId: r.seasonId, seasonXp: r.seasonXp, claimedTiers: r.claimedTiers };
  }
  async upsertProgress(p: SeasonProgress): Promise<void> {
    await prisma.seasonProgress.upsert({
      where: { guildId_userId_seasonId: { guildId: p.guildId, userId: p.userId, seasonId: p.seasonId } },
      create: { guildId: p.guildId, userId: p.userId, seasonId: p.seasonId, seasonXp: p.seasonXp, claimedTiers: p.claimedTiers },
      update: { seasonXp: p.seasonXp, claimedTiers: p.claimedTiers },
    });
  }
  async claimTier(guildId: string, userId: string, seasonId: string, tier: number): Promise<boolean> {
    const p = await this.getProgress(guildId, userId, seasonId);
    if (!p || p.claimedTiers.includes(tier)) return false;
    p.claimedTiers = [...p.claimedTiers, tier];
    await this.upsertProgress(p);
    return true;
  }
}
