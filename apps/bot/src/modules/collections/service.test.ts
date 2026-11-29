// §40.3 Collections — pure service layer tests.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type {
  BadgeRecord,
  CollectionsServiceDeps,
  GrantBadgeInput,
} from "./schemas.js";
import {
  getBadgeCollection,
  getCollectionCompletion,
  getItemCollection,
  getMilestoneRewards,
  grantBadge,
} from "./service.js";

const makeBadge = (key: string): BadgeRecord => ({
  key,
  name: `Badge ${key}`,
  description: `A badge named ${key}`,
  icon: "🏅",
  hidden: false,
});

const makeDeps = (overrides: Partial<CollectionsServiceDeps> = {}): CollectionsServiceDeps => ({
  getBadges: vi.fn().mockResolvedValue([]),
  getMemberBadges: vi.fn().mockResolvedValue([]),
  grantMemberBadge: vi.fn().mockResolvedValue(undefined),
  hasMemberBadge: vi.fn().mockResolvedValue(false),
  getInventoryItems: vi.fn().mockResolvedValue([]),
  ...overrides,
});

describe("Collections Service (§40.3)", () => {
  let deps: CollectionsServiceDeps;

  beforeEach(() => {
    deps = makeDeps();
  });

  describe("getCollectionCompletion", () => {
    it("returns 0 when there are no items", () => {
      expect(getCollectionCompletion(0, 0)).toBe(0);
      expect(getCollectionCompletion(3, 0)).toBe(0);
    });

    it("computes the percentage floored", () => {
      expect(getCollectionCompletion(1, 4)).toBe(25);
      expect(getCollectionCompletion(2, 4)).toBe(50);
      expect(getCollectionCompletion(3, 4)).toBe(75);
      expect(getCollectionCompletion(4, 4)).toBe(100);
    });

    it("caps at 100 when owned exceeds total", () => {
      expect(getCollectionCompletion(10, 5)).toBe(100);
      expect(getCollectionCompletion(100, 1)).toBe(100);
    });

    it("handles single-item collections", () => {
      expect(getCollectionCompletion(0, 1)).toBe(0);
      expect(getCollectionCompletion(1, 1)).toBe(100);
    });
  });

  describe("getMilestoneRewards", () => {
    it("returns none below 25%", () => {
      expect(getMilestoneRewards(0)).toEqual([]);
      expect(getMilestoneRewards(24)).toEqual([]);
    });

    it("returns milestones reached at exact thresholds", () => {
      expect(getMilestoneRewards(25)).toHaveLength(1);
      expect(getMilestoneRewards(25)[0]!.percent).toBe(25);
      expect(getMilestoneRewards(50)).toHaveLength(2);
      expect(getMilestoneRewards(100)).toHaveLength(4);
    });

    it("returns all milestones at 100%", () => {
      const rewards = getMilestoneRewards(100);
      expect(rewards.map((m) => m.percent)).toEqual([25, 50, 75, 100]);
      expect(rewards.map((m) => m.badgeKey)).toEqual([
        "collector_bronze",
        "collector_silver",
        "collector_gold",
        "collector_platinum",
      ]);
    });

    it("returns milestones in ascending order", () => {
      const rewards = getMilestoneRewards(75);
      expect(rewards.map((m) => m.percent)).toEqual([25, 50, 75]);
    });
  });

  describe("getBadgeCollection", () => {
    it("returns an empty collection when no badges exist", async () => {
      deps.getBadges = vi.fn().mockResolvedValue([]);
      const result = await getBadgeCollection(deps, "g1", "u1");
      expect(result.totalBadges).toBe(0);
      expect(result.ownedCount).toBe(0);
      expect(result.completion).toBe(0);
      expect(result.ownedBadges).toEqual([]);
      expect(result.ownedKeys).toEqual([]);
    });

    it("tracks owned badges and completion", async () => {
      const badges = [makeBadge("a"), makeBadge("b"), makeBadge("c")];
      deps.getBadges = vi.fn().mockResolvedValue(badges);
      deps.getMemberBadges = vi.fn().mockResolvedValue([
        { guildId: "g1", userId: "u1", badgeKey: "a", earnedAt: new Date() },
        { guildId: "g1", userId: "u1", badgeKey: "c", earnedAt: new Date() },
      ]);
      const result = await getBadgeCollection(deps, "g1", "u1");
      expect(result.totalBadges).toBe(3);
      expect(result.ownedCount).toBe(2);
      expect(result.completion).toBe(66);
      expect(result.ownedBadges.map((b) => b.key)).toEqual(["a", "c"]);
      expect(result.ownedKeys).toEqual(["a", "c"]);
    });

    it("returns 100% when all badges are owned", async () => {
      const badges = [makeBadge("x"), makeBadge("y")];
      deps.getBadges = vi.fn().mockResolvedValue(badges);
      deps.getMemberBadges = vi.fn().mockResolvedValue([
        { guildId: "g1", userId: "u1", badgeKey: "x", earnedAt: new Date() },
        { guildId: "g1", userId: "u1", badgeKey: "y", earnedAt: new Date() },
      ]);
      const result = await getBadgeCollection(deps, "g1", "u1");
      expect(result.completion).toBe(100);
    });

    it("ignores member badges not in the badge definitions", async () => {
      deps.getBadges = vi.fn().mockResolvedValue([makeBadge("real")]);
      deps.getMemberBadges = vi.fn().mockResolvedValue([
        { guildId: "g1", userId: "u1", badgeKey: "real", earnedAt: new Date() },
        { guildId: "g1", userId: "u1", badgeKey: "unknown", earnedAt: new Date() },
      ]);
      const result = await getBadgeCollection(deps, "g1", "u1");
      expect(result.ownedCount).toBe(1);
      expect(result.completion).toBe(100);
    });
  });

  describe("grantBadge", () => {
    const input: GrantBadgeInput = { guildId: "g1", userId: "u1", badgeKey: "collector_bronze" };

    it("rejects unknown badge keys", async () => {
      deps.getBadges = vi.fn().mockResolvedValue([makeBadge("other")]);
      const result = await grantBadge(deps, input);
      expect(result.granted).toBe(false);
      expect(result.alreadyHad).toBe(false);
      expect(result.badge).toBeNull();
      expect(deps.grantMemberBadge).not.toHaveBeenCalled();
      expect(deps.hasMemberBadge).not.toHaveBeenCalled();
    });

    it("returns alreadyHad when the member already owns the badge", async () => {
      const badge = makeBadge("collector_bronze");
      deps.getBadges = vi.fn().mockResolvedValue([badge]);
      deps.hasMemberBadge = vi.fn().mockResolvedValue(true);
      const result = await grantBadge(deps, input);
      expect(result.granted).toBe(false);
      expect(result.alreadyHad).toBe(true);
      expect(result.badge).toEqual(badge);
      expect(deps.grantMemberBadge).not.toHaveBeenCalled();
    });

    it("grants a new badge and returns granted", async () => {
      const badge = makeBadge("collector_bronze");
      deps.getBadges = vi.fn().mockResolvedValue([badge]);
      deps.hasMemberBadge = vi.fn().mockResolvedValue(false);
      deps.grantMemberBadge = vi.fn().mockResolvedValue(undefined);
      const result = await grantBadge(deps, input);
      expect(result.granted).toBe(true);
      expect(result.alreadyHad).toBe(false);
      expect(result.badge).toEqual(badge);
      expect(deps.grantMemberBadge).toHaveBeenCalledWith("g1", "u1", "collector_bronze");
    });

    it("is idempotent: re-granting does not call grantMemberBadge again", async () => {
      const badge = makeBadge("collector_bronze");
      deps.getBadges = vi.fn().mockResolvedValue([badge]);
      deps.hasMemberBadge = vi.fn().mockResolvedValue(true);
      await grantBadge(deps, input);
      await grantBadge(deps, input);
      expect(deps.grantMemberBadge).not.toHaveBeenCalled();
    });
  });

  describe("getItemCollection", () => {
    it("returns null for an unknown game", async () => {
      const result = await getItemCollection(deps, "g1", "u1", "nonexistent");
      expect(result).toBeNull();
    });

    it("returns an empty collection when the member has no inventory", async () => {
      deps.getInventoryItems = vi.fn().mockResolvedValue([]);
      const result = await getItemCollection(deps, "g1", "u1", "fishing");
      expect(result).not.toBeNull();
      expect(result!.game).toBe("fishing");
      expect(result!.label).toBe("Fish Encyclopedia");
      expect(result!.ownedCount).toBe(0);
      expect(result!.completion).toBe(0);
      expect(result!.items.every((i) => !i.owned)).toBe(true);
    });

    it("counts owned items and computes completion", async () => {
      deps.getInventoryItems = vi.fn().mockResolvedValue([
        { itemKey: "fish_cod", quantity: 1 },
        { itemKey: "fish_salmon", quantity: 2 },
      ]);
      const result = await getItemCollection(deps, "g1", "u1", "fishing");
      expect(result).not.toBeNull();
      expect(result!.total).toBe(8);
      expect(result!.ownedCount).toBe(2);
      expect(result!.completion).toBe(25);
      expect(result!.items[0]!.owned).toBe(true);
      expect(result!.items[0]!.quantity).toBe(1);
      expect(result!.items[1]!.owned).toBe(true);
      expect(result!.items[1]!.quantity).toBe(2);
      expect(result!.items[2]!.owned).toBe(false);
    });

    it("marks an item owned regardless of quantity", async () => {
      deps.getInventoryItems = vi.fn().mockResolvedValue([
        { itemKey: "fish_cod", quantity: 5 },
      ]);
      const result = await getItemCollection(deps, "g1", "u1", "fishing");
      expect(result).not.toBeNull();
      expect(result!.ownedCount).toBe(1);
      expect(result!.completion).toBe(12);
    });

    it("supports the card and hollowdeep collections", async () => {
      deps.getInventoryItems = vi.fn().mockResolvedValue([
        { itemKey: "card_fool", quantity: 1 },
      ]);
      const cards = await getItemCollection(deps, "g1", "u1", "cards");
      expect(cards).not.toBeNull();
      expect(cards!.label).toBe("Card Collection");
      expect(cards!.total).toBe(8);

      deps.getInventoryItems = vi.fn().mockResolvedValue([
        { itemKey: "hc_goblin", quantity: 1 },
        { itemKey: "hc_shade", quantity: 1 },
        { itemKey: "hc_stone_golem", quantity: 1 },
        { itemKey: "hc_shade", quantity: 1 },
        { itemKey: "hc_cave_spider", quantity: 1 },
        { itemKey: "hc_hollow_knight", quantity: 1 },
        { itemKey: "hc_abyssal_watcher", quantity: 1 },
        { itemKey: "hc_echo_wyrm", quantity: 1 },
        { itemKey: "hc_void_lich", quantity: 1 },
      ]);
      const bestiary = await getItemCollection(deps, "g1", "u1", "hollowdeep");
      expect(bestiary).not.toBeNull();
      expect(bestiary!.label).toBe("Hollowdeep Bestiary");
      expect(bestiary!.completion).toBe(100);
    });
  });
});
