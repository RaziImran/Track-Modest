import { type Season, type SeasonProgress, type SeasonServiceDeps, xpForTier, TIERS_PER_SEASON } from "./schemas.js";

export class SeasonPassService {
  constructor(public readonly _deps: SeasonServiceDeps) {}

  isSeasonActive(season: Season | null, now: Date = new Date()): boolean {
    if (!season) return false;
    if (!season.isActive) return false;
    return now >= season.startDate && now <= season.endDate;
  }

  async getActiveSeason(): Promise<Season | null> {
    const s = await this._deps.getActiveSeason();
    if (!this.isSeasonActive(s)) return null;
    return s;
  }

  async getProgress(guildId: string, userId: string, seasonId: string): Promise<SeasonProgress> {
    const existing = await this._deps.getProgress(guildId, userId, seasonId);
    if (existing) return existing;
    return { guildId, userId, seasonId, seasonXp: 0, claimedTiers: [] };
  }

  async addSeasonXp(guildId: string, userId: string, seasonId: string, amount: number): Promise<SeasonProgress> {
    const progress = await this.getProgress(guildId, userId, seasonId);
    progress.seasonXp = Math.max(0, progress.seasonXp + amount);
    await this._deps.upsertProgress(progress);
    return progress;
  }

  getCurrentTier(progress: SeasonProgress, tierCount: number = TIERS_PER_SEASON): number {
    let tier = 0;
    for (let t = 1; t <= tierCount; t++) {
      if (progress.seasonXp >= xpForTier(t)) tier = t;
      else break;
    }
    return tier;
  }

  getAvailableTiers(progress: SeasonProgress, tierCount: number = TIERS_PER_SEASON): number[] {
    const current = this.getCurrentTier(progress, tierCount);
    const available: number[] = [];
    for (let t = 1; t <= current; t++) {
      if (!progress.claimedTiers.includes(t)) available.push(t);
    }
    return available;
  }

  async claimTier(guildId: string, userId: string, seasonId: string, tier: number): Promise<{ ok: boolean; skipped: boolean; reason?: string }> {
    const season = await this._deps.getSeason(seasonId);
    if (!season) return { ok: false, skipped: true, reason: "seasonNotFound" };
    if (!this.isSeasonActive(season)) return { ok: false, skipped: true, reason: "seasonInactive" };

    const progress = await this.getProgress(guildId, userId, seasonId);
    const current = this.getCurrentTier(progress, season.tierCount);
    if (tier < 1 || tier > current) {
      return { ok: false, skipped: true, reason: "tierNotReached" };
    }
    if (progress.claimedTiers.includes(tier)) {
      return { ok: false, skipped: true, reason: "alreadyClaimed" };
    }

    const ok = await this._deps.claimTier(guildId, userId, seasonId, tier);
    if (!ok) return { ok: false, skipped: true, reason: "alreadyClaimed" };
    progress.claimedTiers = [...progress.claimedTiers, tier].sort((a, b) => a - b);
    await this._deps.upsertProgress(progress);
    return { ok: true, skipped: false };
  }
}

export let seasonPassService: SeasonPassService | null = null;
export function initSeasonPassService(deps: SeasonServiceDeps): SeasonPassService {
  seasonPassService = new SeasonPassService(deps);
  return seasonPassService;
}
