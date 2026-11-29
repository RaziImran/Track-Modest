export interface Season {
  seasonId: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
  tierCount: number;
}

export interface SeasonProgress {
  guildId: string;
  userId: string;
  seasonId: string;
  seasonXp: number;
  claimedTiers: number[];
}

export interface SeasonServiceDeps {
  getSeason: (_seasonId: string) => Promise<Season | null>;
  getActiveSeason: () => Promise<Season | null>;
  getProgress: (_guildId: string, _userId: string, _seasonId: string) => Promise<SeasonProgress | null>;
  upsertProgress: (_progress: SeasonProgress) => Promise<void>;
  claimTier: (_guildId: string, _userId: string, _seasonId: string, _tier: number) => Promise<boolean>;
}

export function xpForTier(tier: number): number {
  // 100 XP per tier base, scaling slightly
  return tier * 100;
}

export const TIERS_PER_SEASON = 50;
