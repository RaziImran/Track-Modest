// §25.3 Economy — pure service layer tests.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { WalletRecord } from "./schemas.js";
import type { EconomyServiceDeps } from "./service.js";
import {
  addCoins,
  computeDailyReward,
  dailyCooldownRemaining,
  getOrCreateWallet,
  removeCoins,
  transferCoins,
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
});
