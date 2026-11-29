// §40.5 Friends & gifts — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import { FriendsService } from "./service.js";
import type { FriendsServiceDeps, Gift, LeaderboardEntry } from "./schemas.js";

const DAILY_GIFT_LIMIT = 3;

const baseDeps = (overrides: Partial<FriendsServiceDeps> = {}): FriendsServiceDeps => ({
  getFriend: (vi.fn() as any).mockResolvedValue(null),
  createFriend: (vi.fn() as any).mockResolvedValue(undefined),
  deleteFriend: (vi.fn() as any).mockResolvedValue(true),
  listFriends: (vi.fn() as any).mockResolvedValue([]),
  createGift: (vi.fn() as any).mockResolvedValue({
    id: 1,
    guildId: "g1",
    giverId: "u1",
    receiverId: "u2",
    itemKey: "potion",
    quantity: 1,
    claimed: false,
    createdAt: new Date(),
  } as Gift),
  getGift: (vi.fn() as any).mockResolvedValue(null),
  claimGift: (vi.fn() as any).mockResolvedValue(true),
  listUnclaimedGifts: (vi.fn() as any).mockResolvedValue([]),
  getMemberXp: (vi.fn() as any).mockResolvedValue(100),
  getXpLeaderboard: (vi.fn() as any).mockResolvedValue([]),
  getGlobalGameLeaderboard: (vi.fn() as any).mockResolvedValue([]),
  isGlobalLeaderboardOptedIn: (vi.fn() as any).mockResolvedValue(false),
  setGlobalLeaderboardOptIn: (vi.fn() as any).mockResolvedValue(undefined),
  getDailyGiftCount: (vi.fn() as any).mockResolvedValue(0),
  incrementDailyGiftCount: (vi.fn() as any).mockResolvedValue(1),
  getInventoryQuantity: (vi.fn() as any).mockResolvedValue(5),
  removeInventory: (vi.fn() as any).mockResolvedValue(true),
  addInventory: (vi.fn() as any).mockResolvedValue(undefined),
  ...overrides,
});

describe("FriendsService.addFriend", () => {
  it("rejects adding yourself", async () => {
    const deps = baseDeps();
    const svc = new FriendsService(deps);
    const result = await svc.addFriend({ guildId: "g1", userId: "u1", friendUserId: "u1" });
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("cannotAddSelf");
    expect(deps.createFriend).not.toHaveBeenCalled();
  });

  it("rejects when already friends", async () => {
    const deps = baseDeps({
      getFriend: (vi.fn() as any).mockResolvedValue({
        guildId: "g1",
        userId: "u1",
        friendUserId: "u2",
        status: "accepted",
        createdAt: new Date(),
      }),
    });
    const svc = new FriendsService(deps);
    const result = await svc.addFriend({ guildId: "g1", userId: "u1", friendUserId: "u2" });
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("alreadyFriends");
    expect(deps.createFriend).not.toHaveBeenCalled();
  });

  it("creates a mutual friendship in both directions", async () => {
    const deps = baseDeps();
    const svc = new FriendsService(deps);
    const result = await svc.addFriend({ guildId: "g1", userId: "u1", friendUserId: "u2" });
    expect(result.skipped).toBe(false);
    expect(result.ok).toBe(true);
    expect(result.friend?.status).toBe("accepted");
    expect(deps.createFriend).toHaveBeenCalledTimes(2);
    expect(deps.createFriend).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u1",
      friendUserId: "u2",
      status: "accepted",
      createdAt: expect.any(Date),
    });
    expect(deps.createFriend).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u2",
      friendUserId: "u1",
      status: "accepted",
      createdAt: expect.any(Date),
    });
  });
});

describe("FriendsService.removeFriend", () => {
  it("removes both directions when the friendship exists", async () => {
    const deps = baseDeps();
    const svc = new FriendsService(deps);
    const result = await svc.removeFriend("g1", "u1", "u2");
    expect(result.ok).toBe(true);
    expect(result.removed).toBe(true);
    expect(deps.deleteFriend).toHaveBeenCalledWith("g1", "u1", "u2");
    expect(deps.deleteFriend).toHaveBeenCalledWith("g1", "u2", "u1");
  });

  it("reports removed false when neither direction exists", async () => {
    const deps = baseDeps({
      deleteFriend: (vi.fn() as any).mockResolvedValue(false),
    });
    const svc = new FriendsService(deps);
    const result = await svc.removeFriend("g1", "u1", "u2");
    expect(result.ok).toBe(true);
    expect(result.removed).toBe(false);
  });
});

describe("FriendsService.listFriends", () => {
  it("delegates to the repository", async () => {
    const deps = baseDeps({
      listFriends: (vi.fn() as any).mockResolvedValue([
        { guildId: "g1", userId: "u1", friendUserId: "u2", status: "accepted", createdAt: new Date() },
      ]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.listFriends("g1", "u1");
    expect(result).toHaveLength(1);
    expect(deps.listFriends).toHaveBeenCalledWith("g1", "u1");
  });
});

describe("FriendsService.sendGift", () => {
  const input = {
    guildId: "g1",
    giverId: "u1",
    receiverId: "u2",
    itemKey: "potion",
    quantity: 1,
  };

  it("rejects gifting yourself", async () => {
    const deps = baseDeps();
    const svc = new FriendsService(deps);
    const result = await svc.sendGift({ ...input, giverId: "u1", receiverId: "u1" });
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("cannotGiftSelf");
    expect(deps.createGift).not.toHaveBeenCalled();
  });

  it("rejects when not friends", async () => {
    const deps = baseDeps({ getFriend: (vi.fn() as any).mockResolvedValue(null) });
    const svc = new FriendsService(deps);
    const result = await svc.sendGift(input);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("notFriends");
    expect(deps.createGift).not.toHaveBeenCalled();
  });

  it("rejects when the daily gift limit is reached", async () => {
    const deps = baseDeps({
      getFriend: (vi.fn() as any).mockResolvedValue({
        guildId: "g1",
        userId: "u1",
        friendUserId: "u2",
        status: "accepted",
        createdAt: new Date(),
      }),
      getDailyGiftCount: (vi.fn() as any).mockResolvedValue(DAILY_GIFT_LIMIT),
    });
    const svc = new FriendsService(deps);
    const result = await svc.sendGift(input);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("dailyGiftLimit");
    expect(deps.createGift).not.toHaveBeenCalled();
    expect(deps.incrementDailyGiftCount).not.toHaveBeenCalled();
  });

  it("rejects when the giver lacks the item", async () => {
    const deps = baseDeps({
      getFriend: (vi.fn() as any).mockResolvedValue({
        guildId: "g1",
        userId: "u1",
        friendUserId: "u2",
        status: "accepted",
        createdAt: new Date(),
      }),
      getInventoryQuantity: (vi.fn() as any).mockResolvedValue(0),
    });
    const svc = new FriendsService(deps);
    const result = await svc.sendGift(input);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("insufficientInventory");
    expect(deps.createGift).not.toHaveBeenCalled();
  });

  it("creates the gift, consumes a daily action, and deducts inventory on success", async () => {
    const deps = baseDeps({
      getFriend: (vi.fn() as any).mockResolvedValue({
        guildId: "g1",
        userId: "u1",
        friendUserId: "u2",
        status: "accepted",
        createdAt: new Date(),
      }),
    });
    const svc = new FriendsService(deps);
    const result = await svc.sendGift(input);
    expect(result.skipped).toBe(false);
    expect(result.ok).toBe(true);
    expect(result.gift?.itemKey).toBe("potion");
    expect(deps.createGift).toHaveBeenCalledWith({
      guildId: "g1",
      giverId: "u1",
      receiverId: "u2",
      itemKey: "potion",
      quantity: 1,
    });
    expect(deps.incrementDailyGiftCount).toHaveBeenCalledWith("u1", expect.any(String), 1);
    expect(deps.removeInventory).toHaveBeenCalledWith("g1", "u1", "potion", 1);
  });
});

describe("FriendsService.claimGift", () => {
  it("rejects when the gift does not exist", async () => {
    const deps = baseDeps();
    const svc = new FriendsService(deps);
    const result = await svc.claimGift("g1", 999, "u2");
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("giftNotFound");
    expect(deps.claimGift).not.toHaveBeenCalled();
  });

  it("rejects when the gift is addressed to another user", async () => {
    const deps = baseDeps({
      getGift: (vi.fn() as any).mockResolvedValue({
        id: 1,
        guildId: "g1",
        giverId: "u1",
        receiverId: "u3",
        itemKey: "potion",
        quantity: 1,
        claimed: false,
        createdAt: new Date(),
      } as Gift),
    });
    const svc = new FriendsService(deps);
    const result = await svc.claimGift("g1", 1, "u2");
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("giftNotForYou");
  });

  it("rejects when the gift is already claimed", async () => {
    const deps = baseDeps({
      getGift: (vi.fn() as any).mockResolvedValue({
        id: 1,
        receiverId: "u2",
        claimed: true,
      } as Gift),
    });
    const svc = new FriendsService(deps);
    const result = await svc.claimGift("g1", 1, "u2");
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("alreadyClaimed");
    expect(deps.claimGift).not.toHaveBeenCalled();
  });

  it("claims the gift and adds it to the receiver's inventory", async () => {
    const deps = baseDeps({
      getGift: (vi.fn() as any).mockResolvedValue({
        id: 1,
        guildId: "g1",
        giverId: "u1",
        receiverId: "u2",
        itemKey: "potion",
        quantity: 2,
        claimed: false,
        createdAt: new Date(),
      } as Gift),
    });
    const svc = new FriendsService(deps);
    const result = await svc.claimGift("g1", 1, "u2");
    expect(result.skipped).toBe(false);
    expect(result.ok).toBe(true);
    expect(deps.claimGift).toHaveBeenCalledWith(1, "u2");
    expect(deps.addInventory).toHaveBeenCalledWith("g1", "u2", "potion", 2);
  });

  it("rejects when the repository reports the gift already claimed", async () => {
    const deps = baseDeps({
      getGift: (vi.fn() as any).mockResolvedValue({
        id: 1,
        receiverId: "u2",
        claimed: false,
      } as Gift),
      claimGift: (vi.fn() as any).mockResolvedValue(false),
    });
    const svc = new FriendsService(deps);
    const result = await svc.claimGift("g1", 1, "u2");
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("alreadyClaimed");
  });
});

describe("FriendsService.listUnclaimedGifts", () => {
  it("delegates to the repository", async () => {
    const deps = baseDeps({
      listUnclaimedGifts: (vi.fn() as any).mockResolvedValue([
        { id: 1, guildId: "g1", receiverId: "u2", claimed: false } as Gift,
      ]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.listUnclaimedGifts("g1", "u2");
    expect(result).toHaveLength(1);
    expect(deps.listUnclaimedGifts).toHaveBeenCalledWith("g1", "u2");
  });
});

describe("FriendsService.computeRival", () => {
  it("returns null when the user is not on the leaderboard", async () => {
    const deps = baseDeps({
      getMemberXp: (vi.fn() as any).mockResolvedValue(50),
      getXpLeaderboard: (vi.fn() as any).mockResolvedValue([
        { userId: "a", score: 200 },
        { userId: "b", score: 150 },
      ] as LeaderboardEntry[]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.computeRival("g1", "u1");
    expect(result).toBeNull();
  });

  it("returns null when the user is the top entrant", async () => {
    const deps = baseDeps({
      getMemberXp: (vi.fn() as any).mockResolvedValue(200),
      getXpLeaderboard: (vi.fn() as any).mockResolvedValue([
        { userId: "u1", score: 200 },
        { userId: "b", score: 150 },
      ] as LeaderboardEntry[]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.computeRival("g1", "u1");
    expect(result).toBeNull();
  });

  it("returns the closest competitor above the user with the XP gap", async () => {
    const deps = baseDeps({
      getMemberXp: (vi.fn() as any).mockResolvedValue(100),
      getXpLeaderboard: (vi.fn() as any).mockResolvedValue([
        { userId: "alex", score: 220 },
        { userId: "u1", score: 100 },
        { userId: "c", score: 80 },
      ] as LeaderboardEntry[]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.computeRival("g1", "u1");
    expect(result).toEqual({ userId: "alex", xp: 220, xpGap: 120 });
  });
});

describe("FriendsService global leaderboards", () => {
  it("delegates global game leaderboard to the dep", async () => {
    const deps = baseDeps({
      getGlobalGameLeaderboard: (vi.fn() as any).mockResolvedValue([
        { userId: "u1", score: 500 },
      ] as LeaderboardEntry[]),
    });
    const svc = new FriendsService(deps);
    const result = await svc.getGlobalGameLeaderboard("trivia", 10);
    expect(result).toEqual([{ userId: "u1", score: 500 }]);
    expect(deps.getGlobalGameLeaderboard).toHaveBeenCalledWith("trivia", 10);
  });

  it("delegates opt-in checks to the dep", async () => {
    const deps = baseDeps({
      isGlobalLeaderboardOptedIn: (vi.fn() as any).mockResolvedValue(true),
    });
    const svc = new FriendsService(deps);
    expect(await svc.isGlobalLeaderboardOptedIn("u1")).toBe(true);
    expect(deps.isGlobalLeaderboardOptedIn).toHaveBeenCalledWith("u1");

    await svc.setGlobalLeaderboardOptIn("u1", false);
    expect(deps.setGlobalLeaderboardOptIn).toHaveBeenCalledWith("u1", false);
  });
});
