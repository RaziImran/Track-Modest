// §30 Profile — pure service layer (NO discord.js imports).
import { createHash } from "node:crypto";
import type {
  BadgeRecord,
  BadgesForUser,
  GrantBadgeInput,
  GrantBadgeResult,
  ProfileData,
  ProfileServiceDeps,
  RepRank,
} from "./schemas.js";
import { calculateRank } from "./schemas.js";

// Cumulative XP required to reach a given level (§16.4 level formula: 5L² + 50L + 100).
function totalXpForLevel(level: number): number {
  return 5 * level * level + 50 * level + 100;
}

/** XP required to advance from `level` to the next level. */
function xpForNextLevel(level: number): number {
  return totalXpForLevel(level + 1) - totalXpForLevel(level);
}

/** XP earned within the current level. */
function xpIntoLevel(totalXp: number, level: number): number {
  return Math.max(0, totalXp - totalXpForLevel(level));
}

/** Whether the viewer may see the target's negative reputation (§30.1). */
function canShowNegativeRep(viewerId: string, targetUserId: string): boolean {
  return viewerId === targetUserId;
}

/** Top N owned badges, most recently earned first. */
function getTopBadges(
  badges: Array<BadgeRecord & { earned: boolean; earnedAt: Date | null }>,
  limit = 6,
): BadgeRecord[] {
  const owned = badges.filter((b) => b.earned && b.earnedAt);
  const sorted = [...owned].sort((a, b) => {
    const aTime = a.earnedAt!.getTime();
    const bTime = b.earnedAt!.getTime();
    return bTime - aTime;
  });
  return sorted.slice(0, limit).map(({ earned: _earned, earnedAt: _earnedAt, ...rest }) => rest);
}

/** SHA-256 hash of the displayed values, truncated for the Redis cache key (§30.1). */
function computeCardHash(values: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 16);
}

/** Resolve the background key for a rank (default background per rank, §30.1). */
function backgroundKeyForRank(rank: RepRank): string {
  return rank;
}

/** Build the displayed profile data for a member. */
async function getProfileData(
  deps: ProfileServiceDeps,
  guildId: string,
  userId: string,
  viewerId: string,
): Promise<ProfileData> {
  const [member, wallet, bond, shopkeeper, hollowdeepDepth, allBadges, memberBadges] =
    await Promise.all([
      deps.getMember(guildId, userId),
      deps.getWallet(guildId, userId),
      deps.getCompanionBond(guildId, userId),
      deps.getShopkeeperSave(guildId, userId),
      deps.getHollowdeepDepth(guildId, userId),
      deps.getBadges(),
      deps.getMemberBadges(guildId, userId),
    ]);

  const earnedKeys = new Set(memberBadges.map((b) => b.badgeKey));
  const earnedByKey = new Map(memberBadges.map((b) => [b.badgeKey, b.earnedAt]));

  const badges: Array<BadgeRecord & { earned: boolean; earnedAt: Date | null }> = allBadges.map((badge) => {
    const earned = earnedKeys.has(badge.key);
    return { ...badge, earned, earnedAt: earned ? (earnedByKey.get(badge.key) ?? null) : null };
  });

  const isSelf = viewerId === userId;
  const actualRep = member?.rep ?? 0;
  const displayedRep = isSelf || actualRep >= 0 ? actualRep : 0;
  const rankInfo = calculateRank(isSelf ? actualRep : Math.max(0, actualRep));

  const level = member?.level ?? 0;
  const totalXp = member?.xp ?? 0;
  const nextXp = xpForNextLevel(level);
  const xpInto = xpIntoLevel(totalXp, level);

  const topBadges = getTopBadges(badges, 6);

  return {
    userId,
    rep: displayedRep,
    rank: rankInfo.rank,
    rankLabel: rankInfo.label,
    level,
    xp: xpInto,
    xpForNext: nextXp,
    coins: wallet?.coins ?? 0n,
    bondLevel: bond?.bondLevel ?? 0,
    bondStreak: bond?.streakDays ?? 0,
    prestigeStars: shopkeeper?.prestigeStars ?? 0,
    hollowdeepDepth,
    badges,
    topBadges,
    backgroundKey: backgroundKeyForRank(rankInfo.rank),
    isSelf,
  };
}

/** View of every badge with earned/unearned status for a user (§30.3). */
async function getBadgesForUser(
  deps: ProfileServiceDeps,
  guildId: string,
  userId: string,
): Promise<BadgesForUser> {
  const [allBadges, memberBadges] = await Promise.all([deps.getBadges(), deps.getMemberBadges(guildId, userId)]);
  const earnedKeys = new Set(memberBadges.map((b) => b.badgeKey));
  const earnedByKey = new Map(memberBadges.map((b) => [b.badgeKey, b.earnedAt]));
  const badges = allBadges.map((badge) => {
    const earned = earnedKeys.has(badge.key);
    return { ...badge, earned, earnedAt: earned ? (earnedByKey.get(badge.key) ?? null) : null };
  });
  return {
    guildId,
    userId,
    totalBadges: allBadges.length,
    earnedCount: badges.filter((b) => b.earned).length,
    badges,
  };
}

/** Grant a badge to a member. Idempotent: re-granting an owned badge is a no-op. */
async function grantBadge(
  deps: ProfileServiceDeps & {
    hasMemberBadge: (_guildId: string, _userId: string, _badgeKey: string) => Promise<boolean>;
    grantMemberBadge: (_guildId: string, _userId: string, _badgeKey: string) => Promise<void>;
  },
  input: GrantBadgeInput,
): Promise<GrantBadgeResult> {
  const badges = await deps.getBadges();
  const badge = badges.find((b) => b.key === input.badgeKey);
  if (!badge) {
    return { granted: false, alreadyHad: false, badge: null };
  }
  const alreadyHad = await deps.hasMemberBadge(input.guildId, input.userId, input.badgeKey);
  if (alreadyHad) {
    return { granted: false, alreadyHad: true, badge };
  }
  await deps.grantMemberBadge(input.guildId, input.userId, input.badgeKey);
  return { granted: true, alreadyHad: false, badge };
}

export type { BadgeRecord, ProfileData, RepRank };
export { calculateRank, xpForNextLevel, xpIntoLevel, canShowNegativeRep, getTopBadges, computeCardHash, backgroundKeyForRank, getProfileData, getBadgesForUser, grantBadge };
