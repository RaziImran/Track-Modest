// §30 Profile — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import type {
  BadgeRecord,
  CompanionBondRecord,
  GrantBadgeInput,
  MemberRecord,
  ProfileServiceDeps,
  ShopkeeperSaveRecord,
  WalletRecord,
} from "./schemas.js";
import {
  backgroundKeyForRank,
  calculateRank,
  canShowNegativeRep,
  computeCardHash,
  getBadgesForUser,
  getProfileData,
  getTopBadges,
  grantBadge,
  xpForNextLevel,
  xpIntoLevel,
} from "./service.js";

describe("xp helpers", () => {
  it("xpForNextLevel returns the gap between levels", () => {
    // totalXpForLevel(L) = 5L² + 50L + 100
    // level 0: totalXpForLevel(0)=100, totalXpForLevel(1)=155 → gap 55
    // level 1: totalXpForLevel(1)=155, totalXpForLevel(2)=220 → gap 65
    expect(xpForNextLevel(0)).toBe(55);
    expect(xpForNextLevel(1)).toBe(65);
  });

  it("xpIntoLevel returns XP within current level", () => {
    // level 0: totalXpForLevel(0)=100, totalXpForLevel(1)=155
    expect(xpIntoLevel(120, 0)).toBe(20); // 120 - 100 = 20
    expect(xpIntoLevel(100, 0)).toBe(0);
    expect(xpIntoLevel(200, 1)).toBe(45); // 200 - 155 = 45
    expect(xpIntoLevel(0, 5)).toBe(0);
  });
});

describe("canShowNegativeRep", () => {
  it("returns true when viewer is the target", () => {
    expect(canShowNegativeRep("u1", "u1")).toBe(true);
  });
  it("returns false when viewer is not the target", () => {
    expect(canShowNegativeRep("u1", "u2")).toBe(false);
  });
});

describe("getTopBadges", () => {
  const makeBadge = (key: string, earnedAt?: Date): BadgeRecord & { earned: boolean; earnedAt: Date | null } => ({
    key,
    name: `Badge ${key}`,
    description: `desc`,
    icon: "🏅",
    hidden: false,
    earned: !!earnedAt,
    earnedAt: earnedAt ?? null,
  });

  it("returns empty array when no badges earned", () => {
    const badges = [makeBadge("a"), makeBadge("b")];
    expect(getTopBadges(badges)).toEqual([]);
  });

  it("returns up to limit badges, most recent first", () => {
    const badges = [
      makeBadge("a", new Date("2026-01-01T00:00:00Z")),
      makeBadge("b", new Date("2026-01-03T00:00:00Z")),
      makeBadge("c", new Date("2026-01-02T00:00:00Z")),
      makeBadge("d"),
      makeBadge("e"),
    ];
    const result = getTopBadges(badges, 2);
    expect(result.map((b) => b.key)).toEqual(["b", "c"]);
  });

  it("defaults to limit 6", () => {
    const badges = [
      makeBadge("a", new Date("2026-01-01T00:00:00Z")),
      makeBadge("b", new Date("2026-01-02T00:00:00Z")),
      makeBadge("c", new Date("2026-01-03T00:00:00Z")),
      makeBadge("d", new Date("2026-01-04T00:00:00Z")),
      makeBadge("e", new Date("2026-01-05T00:00:00Z")),
      makeBadge("f", new Date("2026-01-06T00:00:00Z")),
      makeBadge("g", new Date("2026-01-07T00:00:00Z")),
    ];
    const result = getTopBadges(badges);
    expect(result.length).toBe(6);
    expect(result.map((b) => b.key)).toEqual(["g", "f", "e", "d", "c", "b"]);
  });

  it("strips earned/earnedAt from returned badges", () => {
    const badges = [makeBadge("a", new Date("2026-01-01T00:00:00Z"))];
    const result = getTopBadges(badges);
    expect(result[0]).not.toHaveProperty("earned");
    expect(result[0]).not.toHaveProperty("earnedAt");
  });
});

describe("computeCardHash", () => {
  it("returns a 16-char hex string", () => {
    const hash = computeCardHash({ foo: "bar", num: 42 });
    expect(typeof hash).toBe("string");
    expect(hash.length).toBe(16);
    expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
  });

  it("is deterministic for the same input", () => {
    const a = computeCardHash({ a: 1 });
    const b = computeCardHash({ a: 1 });
    expect(a).toBe(b);
  });

  it("differs for different inputs", () => {
    const a = computeCardHash({ a: 1 });
    const b = computeCardHash({ a: 2 });
    expect(a).not.toBe(b);
  });
});

describe("backgroundKeyForRank", () => {
  it("returns the rank as the background key", () => {
    expect(backgroundKeyForRank("legend")).toBe("legend");
    expect(backgroundKeyForRank("newcomer")).toBe("newcomer");
  });
});

describe("calculateRank", () => {
  it("classifies rep thresholds correctly", () => {
    expect(calculateRank(-500).rank).toBe("at_risk");
    expect(calculateRank(-1).rank).toBe("at_risk");
    expect(calculateRank(0).rank).toBe("newcomer");
    expect(calculateRank(99).rank).toBe("newcomer");
    expect(calculateRank(100).rank).toBe("member");
    expect(calculateRank(499).rank).toBe("member");
    expect(calculateRank(500).rank).toBe("regular");
    expect(calculateRank(1999).rank).toBe("regular");
    expect(calculateRank(2000).rank).toBe("trusted");
    expect(calculateRank(4999).rank).toBe("trusted");
    expect(calculateRank(5000).rank).toBe("legend");
    expect(calculateRank(99999).rank).toBe("legend");
  });
});

describe("getProfileData", () => {
  const makeMember = (overrides: Partial<MemberRecord> = {}): MemberRecord => ({
    guildId: "g1",
    userId: "u1",
    rep: 100,
    xp: 200,
    level: 2,
    messageCount: 50,
    ...overrides,
  });

  const makeWallet = (coins: bigint = 1000n): WalletRecord => ({ coins });
  const makeBond = (bondLevel: number = 3, streakDays: number = 5): CompanionBondRecord => ({ bondLevel, bondXp: 0, streakDays });
  const makeShopkeeper = (prestigeStars: number = 2): ShopkeeperSaveRecord => ({ prestigeStars });

  const makeDeps = (overrides: Partial<ProfileServiceDeps> = {}): ProfileServiceDeps => ({
    getMember: vi.fn().mockResolvedValue(makeMember()),
    getWallet: vi.fn().mockResolvedValue(makeWallet()),
    getCompanionBond: vi.fn().mockResolvedValue(makeBond()),
    getShopkeeperSave: vi.fn().mockResolvedValue(makeShopkeeper()),
    getHollowdeepDepth: vi.fn().mockResolvedValue(5),
    getBadges: vi.fn().mockResolvedValue([]),
    getMemberBadges: vi.fn().mockResolvedValue([]),
    ...overrides,
  });

  it("returns profile data with defaults", async () => {
    const deps = makeDeps();
    const result = await getProfileData(deps, "g1", "u1", "u1");
    expect(result.userId).toBe("u1");
    expect(result.rep).toBe(100);
    expect(result.rank).toBe("member");
    expect(result.level).toBe(2);
    expect(result.coins).toBe(1000n);
    expect(result.bondLevel).toBe(3);
    expect(result.bondStreak).toBe(5);
    expect(result.prestigeStars).toBe(2);
    expect(result.hollowdeepDepth).toBe(5);
    expect(result.isSelf).toBe(true);
  });

  it("hides negative rep for non-self viewers", async () => {
    const deps = makeDeps({ getMember: vi.fn().mockResolvedValue(makeMember({ rep: -100 })) });
    const result = await getProfileData(deps, "g1", "u1", "viewer2");
    expect(result.rep).toBe(0);
    expect(result.isSelf).toBe(false);
  });

  it("shows negative rep for self viewers", async () => {
    const deps = makeDeps({ getMember: vi.fn().mockResolvedValue(makeMember({ rep: -100 })) });
    const result = await getProfileData(deps, "g1", "u1", "u1");
    expect(result.rep).toBe(-100);
  });

  it("returns top badges limited to 6", async () => {
    const badges = [
      { key: "a", name: "A", description: "d", icon: "🏅", hidden: false },
      { key: "b", name: "B", description: "d", icon: "🏅", hidden: false },
      { key: "c", name: "C", description: "d", icon: "🏅", hidden: false },
    ];
    const memberBadges = [
      { guildId: "g1", userId: "u1", badgeKey: "a", earnedAt: new Date("2026-01-01T00:00:00Z") },
      { guildId: "g1", userId: "u1", badgeKey: "b", earnedAt: new Date("2026-01-02T00:00:00Z") },
      { guildId: "g1", userId: "u1", badgeKey: "c", earnedAt: new Date("2026-01-03T00:00:00Z") },
    ];
    const deps = makeDeps({
      getBadges: vi.fn().mockResolvedValue(badges),
      getMemberBadges: vi.fn().mockResolvedValue(memberBadges),
    });
    const result = await getProfileData(deps, "g1", "u1", "u1");
    expect(result.topBadges.map((b) => b.key)).toEqual(["c", "b", "a"]);
  });

  it("handles null member/wallet/bond/shopkeeper", async () => {
    const deps = makeDeps({
      getMember: vi.fn().mockResolvedValue(null),
      getWallet: vi.fn().mockResolvedValue(null),
      getCompanionBond: vi.fn().mockResolvedValue(null),
      getShopkeeperSave: vi.fn().mockResolvedValue(null),
      getHollowdeepDepth: vi.fn().mockResolvedValue(0),
    });
    const result = await getProfileData(deps, "g1", "u1", "u1");
    expect(result.rep).toBe(0);
    expect(result.level).toBe(0);
    expect(result.coins).toBe(0n);
    expect(result.bondLevel).toBe(0);
    expect(result.prestigeStars).toBe(0);
    expect(result.hollowdeepDepth).toBe(0);
  });
});

describe("getBadgesForUser", () => {
  const makeBadge = (key: string): BadgeRecord => ({
    key,
    name: `Badge ${key}`,
    description: "desc",
    icon: "🏅",
    hidden: false,
  });

  it("returns earned/unearned status", async () => {
    const deps: ProfileServiceDeps = {
      getBadges: vi.fn().mockResolvedValue([makeBadge("a"), makeBadge("b")]),
      getMemberBadges: vi.fn().mockResolvedValue([
        { guildId: "g1", userId: "u1", badgeKey: "a", earnedAt: new Date() },
      ]),
      getMember: vi.fn().mockResolvedValue(null!),
      getWallet: vi.fn().mockResolvedValue(null!),
      getCompanionBond: vi.fn().mockResolvedValue(null!),
      getShopkeeperSave: vi.fn().mockResolvedValue(null!),
      getHollowdeepDepth: vi.fn().mockResolvedValue(0),
    };
    const result = await getBadgesForUser(deps, "g1", "u1");
    expect(result.totalBadges).toBe(2);
    expect(result.earnedCount).toBe(1);
    expect(result.badges[0]!.earned).toBe(true);
    expect(result.badges[1]!.earned).toBe(false);
  });
});

describe("grantBadge", () => {
  const input: GrantBadgeInput = { guildId: "g1", userId: "u1", badgeKey: "helper_10" };

  const makeBadge = (key: string): BadgeRecord => ({
    key,
    name: `Badge ${key}`,
    description: "desc",
    icon: "🏅",
    hidden: false,
  });

  it("rejects unknown badge keys", async () => {
    const deps: ProfileServiceDeps & {
      hasMemberBadge: (_g: string, _u: string, _k: string) => Promise<boolean>;
      grantMemberBadge: (_g: string, _u: string, _k: string) => Promise<void>;
    } = {
      getBadges: vi.fn().mockResolvedValue([makeBadge("other")]),
      getMember: vi.fn().mockResolvedValue(null!),
      getWallet: vi.fn().mockResolvedValue(null!),
      getCompanionBond: vi.fn().mockResolvedValue(null!),
      getShopkeeperSave: vi.fn().mockResolvedValue(null!),
      getHollowdeepDepth: vi.fn().mockResolvedValue(0),
      getMemberBadges: vi.fn().mockResolvedValue([]),
      hasMemberBadge: vi.fn().mockResolvedValue(false),
      grantMemberBadge: vi.fn().mockResolvedValue(undefined),
    };
    const result = await grantBadge(deps, input);
    expect(result.granted).toBe(false);
    expect(result.alreadyHad).toBe(false);
    expect(result.badge).toBeNull();
  });

  it("returns alreadyHad when member owns the badge", async () => {
    const badge = makeBadge("helper_10");
    const deps: ProfileServiceDeps & {
      hasMemberBadge: (_g: string, _u: string, _k: string) => Promise<boolean>;
      grantMemberBadge: (_g: string, _u: string, _k: string) => Promise<void>;
    } = {
      getBadges: vi.fn().mockResolvedValue([badge]),
      getMember: vi.fn().mockResolvedValue(null!),
      getWallet: vi.fn().mockResolvedValue(null!),
      getCompanionBond: vi.fn().mockResolvedValue(null!),
      getShopkeeperSave: vi.fn().mockResolvedValue(null!),
      getHollowdeepDepth: vi.fn().mockResolvedValue(0),
      getMemberBadges: vi.fn().mockResolvedValue([]),
      hasMemberBadge: vi.fn().mockResolvedValue(true),
      grantMemberBadge: vi.fn().mockResolvedValue(undefined),
    };
    const result = await grantBadge(deps, input);
    expect(result.granted).toBe(false);
    expect(result.alreadyHad).toBe(true);
    expect(result.badge).toEqual(badge);
  });

  it("grants a new badge", async () => {
    const badge = makeBadge("helper_10");
    const deps: ProfileServiceDeps & {
      hasMemberBadge: (_g: string, _u: string, _k: string) => Promise<boolean>;
      grantMemberBadge: (_g: string, _u: string, _k: string) => Promise<void>;
    } = {
      getBadges: vi.fn().mockResolvedValue([badge]),
      getMember: vi.fn().mockResolvedValue(null!),
      getWallet: vi.fn().mockResolvedValue(null!),
      getCompanionBond: vi.fn().mockResolvedValue(null!),
      getShopkeeperSave: vi.fn().mockResolvedValue(null!),
      getHollowdeepDepth: vi.fn().mockResolvedValue(0),
      getMemberBadges: vi.fn().mockResolvedValue([]),
      hasMemberBadge: vi.fn().mockResolvedValue(false),
      grantMemberBadge: vi.fn().mockResolvedValue(undefined),
    };
    const result = await grantBadge(deps, input);
    expect(result.granted).toBe(true);
    expect(result.alreadyHad).toBe(false);
    expect(result.badge).toEqual(badge);
    expect(deps.grantMemberBadge).toHaveBeenCalledWith("g1", "u1", "helper_10");
  });
});
