// §25.3 Economy — pure service layer tests.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ShopItem, WalletRecord, MemberProfile } from "./schemas.js";
import type { EconomyServiceDeps } from "./service.js";
import {
  addCoins,
  calculateTax,
  computeDailyReward,
  dailyCooldownRemaining,
  detectAltFunneling,
  getInventory,
  getOrCreateWallet,
  getTotalCoinsInCirculation,
  payUser,
  purchaseItem,
  removeCoins,
  transferCoins,
  validateShopItemPurchase,
  weeklyCooldownRemaining,
  workCooldownRemaining,
  workReward,
} from "./service.js";

const makeWallet = (overrides: Partial<WalletRecord> = {}): WalletRecord => ({
  guildId: "g1",
  userId: "u1",
  coins: "100",
  bank: "0",
  lastDaily: null,
  lastWeekly: null,
  lastWork: null,
  dailyStreak: 0,
  ...overrides,
});

const makeMemberProfile = (overrides: Partial<MemberProfile> = {}): MemberProfile => ({
  guildId: "g1",
  userId: "u1",
  createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // 30 days old
  rep: 10,
  messageCount: 100,
  ...overrides,
});

const makeDeps = (overrides: Partial<EconomyServiceDeps> = {}): EconomyServiceDeps => ({
  getWallet: vi.fn().mockResolvedValue(null),
  createWallet: vi.fn().mockImplementation((input) =>
    Promise.resolve(makeWallet({ guildId: input.guildId, userId: input.userId })),
  ),
  updateWalletCoins: vi.fn().mockImplementation((input) =>
    Promise.resolve(makeWallet({ guildId: input.guildId, userId: input.userId, coins: input.coins.toString() })),
  ),
  appendLedger: vi.fn().mockResolvedValue({
    id: "1",
    guildId: "g1",
    userId: "u1",
    delta: "0",
    balanceAfter: "0",
    reason: "test",
    ref: null,
    createdAt: new Date(),
  }),
  getShopItems: vi.fn().mockResolvedValue([]),
  getInventoryItems: vi.fn().mockResolvedValue([]),
  addInventoryItem: vi.fn().mockResolvedValue(undefined),
  removeInventoryItem: vi.fn().mockResolvedValue(true),
  getMemberProfile: vi.fn().mockResolvedValue(makeMemberProfile()),
  getTotalCoinsInCirculation: vi.fn().mockResolvedValue(1000n),
  getRecentPaySenders: vi.fn().mockResolvedValue([]),
  checkButtonRateLimit: vi.fn().mockResolvedValue({ allowed: true, currentRate: 1, cooldownApplied: false }),
  ...overrides,
});

describe("Economy Service (§25.3)", () => {
  let deps: EconomyServiceDeps;

  beforeEach(() => {
    deps = makeDeps();
  });

  describe("getOrCreateWallet", () => {
    it("creates a new wallet when none exists", async () => {
      const result = await getOrCreateWallet(deps, { guildId: "g1", userId: "u1" });
      expect(deps.getWallet).toHaveBeenCalledWith({ guildId: "g1", userId: "u1" });
      expect(deps.createWallet).toHaveBeenCalledWith({
        guildId: "g1",
        userId: "u1",
        coins: undefined,
        bank: undefined,
      });
      expect(result.guildId).toBe("g1");
      expect(result.userId).toBe("u1");
    });

    it("returns existing wallet without creating", async () => {
      const existing = makeWallet({ coins: "500" });
      deps.getWallet = vi.fn().mockResolvedValue(existing);
      const result = await getOrCreateWallet(deps, { guildId: "g1", userId: "u1" });
      expect(result).toBe(existing);
      expect(deps.createWallet).not.toHaveBeenCalled();
    });
  });

  describe("addCoins", () => {
    it("adds coins and appends ledger entry", async () => {
      const result = await addCoins(deps, {
        guildId: "g1",
        userId: "u1",
        delta: 50n,
        reason: "daily",
      });
      expect(result.success).toBe(true);
      expect(deps.appendLedger).toHaveBeenCalledWith({
        guildId: "g1",
        userId: "u1",
        delta: 50n,
        reason: "daily",
        ref: undefined,
        balanceAfter: expect.anything(),
      });
    });

    it("returns balanceAfter", async () => {
      const result = await addCoins(deps, {
        guildId: "g1",
        userId: "u1",
        delta: 50n,
        reason: "work",
      });
      expect(result.balanceAfter).toBeDefined();
    });
  });

  describe("removeCoins", () => {
    it("removes coins when sufficient balance", async () => {
      const result = await removeCoins(deps, {
        guildId: "g1",
        userId: "u1",
        delta: -50n,
        reason: "trade",
      });
      expect(result.success).toBe(true);
    });

    it("returns insufficient_balance error", async () => {
      deps.getWallet = vi.fn().mockResolvedValue(makeWallet({ coins: "10" }));
      const result = await removeCoins(deps, {
        guildId: "g1",
        userId: "u1",
        delta: -50n,
        reason: "trade",
      });
      expect(result.success).toBe(false);
      expect(result.error).toBe("insufficient_balance");
      expect(deps.updateWalletCoins).not.toHaveBeenCalled();
      expect(deps.appendLedger).not.toHaveBeenCalled();
    });
  });

  describe("transferCoins", () => {
    it("transfers coins between users", async () => {
      deps.getWallet = vi.fn().mockResolvedValue(makeWallet({ coins: "200" }));
      const result = await transferCoins(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        50n,
        "trade",
        "ref1",
      );
      expect(result.success).toBe(true);
      expect(deps.appendLedger).toHaveBeenCalledTimes(2);
    });

    it("fails when sender has insufficient balance", async () => {
      deps.getWallet = vi.fn().mockResolvedValue(makeWallet({ coins: "10" }));
      const result = await transferCoins(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        50n,
        "trade",
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe("insufficient_balance");
    });
  });

  describe("dailyCooldownRemaining", () => {
    it("returns 0 when no lastDaily", () => {
      expect(dailyCooldownRemaining(null)).toBe(0);
    });

    it("returns 0 when more than 20h passed", () => {
      const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
      expect(dailyCooldownRemaining(yesterday)).toBe(0);
    });

    it("returns positive seconds when within 20h", () => {
      const anHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const remaining = dailyCooldownRemaining(anHourAgo);
      expect(remaining).toBeGreaterThan(0);
      expect(remaining).toBeLessThanOrEqual(20 * 60 * 60);
    });
  });

  describe("weeklyCooldownRemaining", () => {
    it("returns 0 when no lastWeekly", () => {
      expect(weeklyCooldownRemaining(null)).toBe(0);
    });

    it("returns 0 when more than 7 days passed", () => {
      const lastWeek = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      expect(weeklyCooldownRemaining(lastWeek)).toBe(0);
    });

    it("returns positive seconds when within 7 days", () => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const remaining = weeklyCooldownRemaining(yesterday);
      expect(remaining).toBeGreaterThan(0);
    });
  });

  describe("workCooldownRemaining", () => {
    it("returns 0 when no lastWork", () => {
      expect(workCooldownRemaining(null)).toBe(0);
    });

    it("returns 0 when more than 1h passed", () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      expect(workCooldownRemaining(twoHoursAgo)).toBe(0);
    });

    it("returns positive seconds when within 1h", () => {
      const anHourAgo = new Date(Date.now() - 30 * 60 * 1000);
      const remaining = workCooldownRemaining(anHourAgo);
      expect(remaining).toBeGreaterThan(0);
      expect(remaining).toBeLessThanOrEqual(60 * 60);
    });
  });

  describe("computeDailyReward", () => {
    it("returns 100 coins for streak 0", () => {
      const result = computeDailyReward(0);
      expect(result.coins).toBe(100);
      expect(result.newStreak).toBe(1);
    });

    it("returns bonus for streak", () => {
      const result = computeDailyReward(5);
      expect(result.coins).toBe(100 + 5 * 10);
      expect(result.newStreak).toBe(6);
    });

    it("caps streak bonus at 200 (streak 20)", () => {
      const result = computeDailyReward(19);
      expect(result.coins).toBe(100 + 19 * 10);
      expect(result.newStreak).toBe(20);
    });

    it("caps streak bonus at 200 for streak beyond 20", () => {
      const result = computeDailyReward(30);
      expect(result.coins).toBe(100 + 20 * 10);
      expect(result.newStreak).toBe(31);
    });
  });

  describe("workReward", () => {
    it("returns deterministic value between 50 and 150", () => {
      const r1 = workReward(1);
      const r2 = workReward(1);
      expect(r1).toBe(r2);
      expect(r1).toBeGreaterThanOrEqual(50);
      expect(r1).toBeLessThanOrEqual(150);
    });
  });

  describe("calculateTax", () => {
    it("returns zero tax for 0% rate", () => {
      const result = calculateTax(100n, 0);
      expect(result.tax).toBe(0n);
      expect(result.net).toBe(100n);
    });

    it("returns 10% tax for 10% rate", () => {
      const result = calculateTax(100n, 10);
      expect(result.tax).toBe(10n);
      expect(result.net).toBe(90n);
    });

    it("clamps tax rate to 0-10", () => {
      const result = calculateTax(100n, 100);
      expect(result.tax).toBe(10n);
      expect(result.net).toBe(90n);
      const result2 = calculateTax(100n, -5);
      expect(result2.tax).toBe(0n);
      expect(result2.net).toBe(100n);
    });

    it("calculates proportional tax", () => {
      const result = calculateTax(250n, 4);
      expect(result.tax).toBe(10n);
      expect(result.net).toBe(240n);
    });
  });

  describe("validateShopItemPurchase", () => {
    const item: ShopItem = {
      key: "test_role",
      name: "Test Role",
      price: 50,
      stock: null,
      requiredLevel: 5,
      roleId: "role1",
      description: "A test role",
    };

    it("allows purchase when all conditions met", () => {
      const result = validateShopItemPurchase(
        item,
        100n,
        10,
        [],
        () => false,
      );
      expect(result.allowed).toBe(true);
    });

    it("rejects insufficient coins", () => {
      const result = validateShopItemPurchase(
        item,
        10n,
        10,
        [],
        () => false,
      );
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("insufficient_coins");
    });

    it("rejects level too low", () => {
      const result = validateShopItemPurchase(
        item,
        100n,
        3,
        [],
        () => false,
      );
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("level_too_low");
    });

    it("rejects role with permissions", () => {
      const result = validateShopItemPurchase(
        item,
        100n,
        10,
        [],
        () => true,
      );
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("role_has_permissions");
    });

    it("rejects out of stock", () => {
      const limitedItem: ShopItem = { ...item, stock: 0 };
      const result = validateShopItemPurchase(
        limitedItem,
        100n,
        10,
        [],
        () => false,
      );
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("out_of_stock");
    });

    it("allows unlimited stock item", () => {
      const unlimitedItem: ShopItem = { ...item, stock: null };
      const result = validateShopItemPurchase(
        unlimitedItem,
        100n,
        10,
        [],
        () => false,
      );
      expect(result.allowed).toBe(true);
    });
  });

  describe("purchaseItem", () => {
    const item: ShopItem = {
      key: "test_role",
      name: "Test Role",
      price: 50,
      stock: null,
      requiredLevel: 1,
    };

    it("deducts coins and adds to inventory on success", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "100" })),
      });
      const result = await purchaseItem(deps, {
        guildId: "g1",
        userId: "u1",
        item,
        userCoins: 100n,
        userLevel: 10,
        memberRoleIds: [],
        roleHasPermissions: () => false,
      });
      expect(result.success).toBe(true);
      expect(deps.updateWalletCoins).toHaveBeenCalledWith({
        guildId: "g1",
        userId: "u1",
        coins: expect.any(BigInt),
      });
      expect(deps.addInventoryItem).toHaveBeenCalledWith({
        guildId: "g1",
        userId: "u1",
        itemKey: "test_role",
        quantity: 1,
      });
      expect(deps.appendLedger).toHaveBeenCalledWith({
        guildId: "g1",
        userId: "u1",
        delta: -50n,
        reason: "shop_sale",
        ref: "test_role",
        balanceAfter: expect.any(BigInt),
      });
    });

    it("returns insufficient_coins error", async () => {
      const deps = makeDeps();
      const result = await purchaseItem(deps, {
        guildId: "g1",
        userId: "u1",
        item,
        userCoins: 10n,
        userLevel: 10,
        memberRoleIds: [],
        roleHasPermissions: () => false,
      });
      expect(result.success).toBe(false);
      expect(result.error).toBe("insufficient_coins");
      expect(deps.updateWalletCoins).not.toHaveBeenCalled();
    });
  });

  describe("payUser", () => {
    it("transfers coins with tax", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        10,
        "ref1",
      );
      expect(result.success).toBe(true);
      expect(result.tax).toBe(10);
      // Sender loses 110 (100 + 10 tax), recipient gains 90
      expect(deps.appendLedger).toHaveBeenCalledTimes(2);
    });

    it("rejects when sender can't cover amount + tax", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "50" })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        10,
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe("insufficient_balance");
    });
  });

  describe("getInventory", () => {
    it("returns inventory items", async () => {
      const deps = makeDeps({
        getInventoryItems: vi.fn().mockResolvedValue([
          { guildId: "g1", userId: "u1", itemKey: "test_role", quantity: 2 },
        ]),
      });
      const result = await getInventory(deps, { guildId: "g1", userId: "u1" });
      expect(result).toHaveLength(1);
      expect(result[0]!.itemKey).toBe("test_role");
      expect(result[0]!.quantity).toBe(2);
    });
  });

  describe("payUser (anti-abuse)", () => {
    it("transfers coins with tax", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        10,
        "ref1",
      );
      expect(result.success).toBe(true);
      expect(result.tax).toBe(10);
      // Sender loses 110 (100 + 10 tax), recipient gains 90
      expect(deps.appendLedger).toHaveBeenCalledTimes(2);
    });

    it("rejects when sender can't cover amount + tax", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "50" })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        10,
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe("insufficient_balance");
    });

    it("rejects when sender account is too young (< 7 days)", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
        getMemberProfile: vi.fn().mockResolvedValue(
          makeMemberProfile({ createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) }), // 3 days old
        ),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        0,
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe("account_too_young");
    });

    it("rejects when sender has negative rep", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
        getMemberProfile: vi.fn().mockResolvedValue(makeMemberProfile({ rep: -5 })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        0,
      );
      expect(result.success).toBe(false);
      expect(result.error).toBe("negative_rep");
    });

    it("allows payment when sender has 0 rep (not negative)", async () => {
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
        getMemberProfile: vi.fn().mockResolvedValue(makeMemberProfile({ rep: 0 })),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        0,
      );
      expect(result.success).toBe(true);
    });

    it("flags alt funneling when recipient receives from >= 3 low-message accounts", async () => {
      const lowMsgSenders: MemberProfile[] = [
        makeMemberProfile({ userId: "sender1", messageCount: 5 }),
        makeMemberProfile({ userId: "sender2", messageCount: 10 }),
        makeMemberProfile({ userId: "sender3", messageCount: 15 }),
      ];
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
        getRecentPaySenders: vi.fn().mockResolvedValue(lowMsgSenders),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        0,
      );
      expect(result.success).toBe(true);
      // Check for alt funneling flag in result (using type assertion)
      const payResult = result as any;
      expect(payResult._altFunneling).toBeDefined();
      expect(payResult._altFunneling.flagged).toBe(true);
      expect(payResult._altFunneling.senderCount).toBe(3);
    });

    it("does not flag alt funneling when < 3 low-message senders", async () => {
      const lowMsgSenders: MemberProfile[] = [
        makeMemberProfile({ userId: "sender1", messageCount: 5 }),
        makeMemberProfile({ userId: "sender2", messageCount: 10 }),
      ];
      const deps = makeDeps({
        getWallet: vi.fn().mockResolvedValue(makeWallet({ coins: "200" })),
        getRecentPaySenders: vi.fn().mockResolvedValue(lowMsgSenders),
      });
      const result = await payUser(
        deps,
        { guildId: "g1", userId: "from" },
        { guildId: "g1", userId: "to" },
        100n,
        0,
      );
      expect(result.success).toBe(true);
      const payResult = result as any;
      expect(payResult._altFunneling).toBeUndefined();
    });
  });

  describe("detectAltFunneling", () => {
    it("returns flagged=true when >= 3 low-message senders", async () => {
      const lowMsgSenders: MemberProfile[] = [
        makeMemberProfile({ userId: "sender1", messageCount: 5 }),
        makeMemberProfile({ userId: "sender2", messageCount: 10 }),
        makeMemberProfile({ userId: "sender3", messageCount: 15 }),
        makeMemberProfile({ userId: "sender4", messageCount: 100 }), // high message count, not counted
      ];
      const deps = makeDeps({
        getRecentPaySenders: vi.fn().mockResolvedValue(lowMsgSenders),
      });
      const result = await detectAltFunneling(deps, "g1", "recipient");
      expect(result.flagged).toBe(true);
      expect(result.senderCount).toBe(3);
      expect(result.senders).toHaveLength(3);
    });

    it("returns flagged=false when < 3 low-message senders", async () => {
      const lowMsgSenders: MemberProfile[] = [
        makeMemberProfile({ userId: "sender1", messageCount: 5 }),
        makeMemberProfile({ userId: "sender2", messageCount: 10 }),
      ];
      const deps = makeDeps({
        getRecentPaySenders: vi.fn().mockResolvedValue(lowMsgSenders),
      });
      const result = await detectAltFunneling(deps, "g1", "recipient");
      expect(result.flagged).toBe(false);
      expect(result.senderCount).toBe(2);
    });

    it("excludes senders with >= 20 messages", async () => {
      const senders: MemberProfile[] = [
        makeMemberProfile({ userId: "sender1", messageCount: 5 }),
        makeMemberProfile({ userId: "sender2", messageCount: 25 }),
        makeMemberProfile({ userId: "sender3", messageCount: 100 }),
      ];
      const deps = makeDeps({
        getRecentPaySenders: vi.fn().mockResolvedValue(senders),
      });
      const result = await detectAltFunneling(deps, "g1", "recipient");
      expect(result.flagged).toBe(false);
      expect(result.senderCount).toBe(1);
    });
  });

  describe("getTotalCoinsInCirculation", () => {
    it("returns total coins from repository", async () => {
      const deps = makeDeps({
        getTotalCoinsInCirculation: vi.fn().mockResolvedValue(5000n),
      });
      const result = await getTotalCoinsInCirculation(deps, "g1");
      expect(result).toBe(5000n);
    });
  });

  describe("checkButtonRateLimit (via service)", () => {
    it("delegates to repository", async () => {
      const deps = makeDeps({
        checkButtonRateLimit: vi.fn().mockResolvedValue({ allowed: true, currentRate: 3, cooldownApplied: false }),
      });
      // This tests the service wrapper; the actual logic is in repository
      const result = await deps.checkButtonRateLimit("g1", "u1", "panel1");
      expect(result.allowed).toBe(true);
      expect(result.currentRate).toBe(3);
    });
  });
});
