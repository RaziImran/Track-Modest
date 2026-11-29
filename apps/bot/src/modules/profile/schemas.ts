// §30 Profile — Zod validation schemas and shared types.
import { z } from "zod";

export const ProfileUserSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
});

export type ProfileUserInput = z.infer<typeof ProfileUserSchema>;

export const GrantBadgeSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  badgeKey: z.string(),
});

export type GrantBadgeInput = z.infer<typeof GrantBadgeSchema>;

export interface MemberRecord {
  guildId: string;
  userId: string;
  rep: number;
  xp: number;
  level: number;
  messageCount: number;
}

export interface WalletRecord {
  coins: bigint;
}

export interface CompanionBondRecord {
  bondLevel: number;
  bondXp: number;
  streakDays: number;
}

export interface ShopkeeperSaveRecord {
  prestigeStars: number;
}

export interface BadgeRecord {
  key: string;
  name: string;
  description: string;
  icon: string;
  hidden: boolean;
}

export interface MemberBadgeRecord {
  guildId: string;
  userId: string;
  badgeKey: string;
  earnedAt: Date;
}

export interface BadgeStatus extends BadgeRecord {
  earned: boolean;
  earnedAt: Date | null;
}

// Rep rank data mirrors the reputation module's rank thresholds (§20.4).
export type RepRank = "at_risk" | "newcomer" | "member" | "regular" | "trusted" | "legend";

export interface RepRankInfo {
  rank: RepRank;
  minRep: number;
  maxRep: number | null;
  label: string;
}

export const RANK_THRESHOLDS: RepRankInfo[] = [
  { rank: "at_risk", minRep: -500, maxRep: -1, label: "⚠️ At risk" },
  { rank: "newcomer", minRep: 0, maxRep: 99, label: "🌱 Newcomer" },
  { rank: "member", minRep: 100, maxRep: 499, label: "🌿 Member" },
  { rank: "regular", minRep: 500, maxRep: 1999, label: "🌳 Regular" },
  { rank: "trusted", minRep: 2000, maxRep: 4999, label: "⭐ Trusted" },
  { rank: "legend", minRep: 5000, maxRep: null, label: "💎 Legend" },
];

export function calculateRank(rep: number): RepRankInfo {
  const entry = RANK_THRESHOLDS.find((r) => rep >= r.minRep && (r.maxRep === null || rep <= r.maxRep));
  if (!entry) {
    return RANK_THRESHOLDS[1]!; // newcomer
  }
  return entry;
}

export interface ProfileData {
  userId: string;
  rep: number; // displayed rep (negative hidden for non-self viewers)
  rank: RepRank;
  rankLabel: string;
  level: number;
  xp: number;
  xpForNext: number;
  coins: bigint;
  bondLevel: number;
  bondStreak: number;
  prestigeStars: number;
  hollowdeepDepth: number;
  badges: BadgeStatus[]; // all badges with earned flag
  topBadges: BadgeRecord[]; // top 6 owned badges
  backgroundKey: string; // rank default or equipped shop background
  isSelf: boolean;
}

export interface ProfileServiceDeps {
  getMember: (_guildId: string, _userId: string) => Promise<MemberRecord | null>;
  getWallet: (_guildId: string, _userId: string) => Promise<WalletRecord | null>;
  getCompanionBond: (_guildId: string, _userId: string) => Promise<CompanionBondRecord | null>;
  getShopkeeperSave: (_guildId: string, _userId: string) => Promise<ShopkeeperSaveRecord | null>;
  getHollowdeepDepth: (_guildId: string, _userId: string) => Promise<number>;
  getBadges: () => Promise<BadgeRecord[]>;
  getMemberBadges: (_guildId: string, _userId: string) => Promise<MemberBadgeRecord[]>;
}

export interface BadgesForUser {
  guildId: string;
  userId: string;
  totalBadges: number;
  earnedCount: number;
  badges: BadgeStatus[];
}

export interface GrantBadgeResult {
  granted: boolean;
  alreadyHad: boolean;
  badge: BadgeRecord | null;
}
