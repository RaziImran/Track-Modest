// §26 Shopkeeper idle tycoon — unit tests for the PURE service layer.
import { describe, it, expect } from "vitest";
import {
  BASE_PRICE,
  COST_GROWTH,
  MARKET_MAX,
  MARKET_MIN,
  OFFLINE_CAP_SECONDS,
  OFFLINE_CAP_PREMIUM_SECONDS,
  OFFLINE_FACTOR,
  ONLINE_FULL_WINDOW_SECONDS,
  PRESTIGE_PER_STAR,
  PRESTIGE_THRESHOLD,
  applyPrestige,
  bulkCost,
  canCompleteOrder,
  canPrestige,
  clickPower,
  computeProduction,
  computeSale,
  dailyMarket,
  dayKey,
  formatGoods,
  generateOrders,
  hashString,
  isProducerUnlocked,
  maxAffordable,
  mulberry32,
  offlineFactor,
  orderExpired,
  orderPayout,
  prestigeGain,
  prestigeStarsFor,
  producerCost,
  productionRate,
  sellPrice,
  serverGoalProgress,
  themeInfo,
  upgradeRequirementMet,
} from "./service.js";
import type { Order, ShopkeeperConfig, ShopkeeperSave } from "./schemas.js";

const CONFIG: ShopkeeperConfig = {
  clickPowerBase: 1,
  globalMult: 1,
  producers: [
    { key: "mixer", name: "Mixer", emoji: "🥣", baseCost: 15, baseRate: 0.1, unlock: { type: "start" } },
    { key: "oven", name: "Oven", emoji: "🔥", baseCost: 100, baseRate: 1, unlock: { type: "start" } },
    { key: "baker", name: "Baker", emoji: "👨‍🍳", baseCost: 1100, baseRate: 8, unlock: { type: "buildings", buildingKey: "oven", count: 5 } },
    { key: "galactic", name: "Galactic", emoji: "🛰️", baseCost: 330000000, baseRate: 44000, unlock: { type: "prestige", prestige: 1 } },
  ],
  upgrades: [
    { key: "better_flour", name: "Flour", description: "", cost: 1000, effect: { type: "buildingMultiplier", target: "oven", multiplier: 2 }, requirement: { buildingKey: "oven", count: 1 } },
    { key: "sharp_knives", name: "Knives", description: "", cost: 500, effect: { type: "clickMultiplier", multiplier: 2 }, requirement: { clicks: 100 } },
    { key: "marketing_1", name: "Mkt", description: "", cost: 5000, effect: { type: "sellPriceBonus", bonus: 0.1 }, requirement: { lifetime: 10000 } },
    { key: "night_shift", name: "Night", description: "", cost: 50000, effect: { type: "offlineFactor", bonus: 0.65 }, requirement: { buildingKey: "baker", count: 1 } },
    { key: "synergy", name: "Syn", description: "", cost: 100000, effect: { type: "synergy", target: "baker", perBuilding: "oven", perPercent: 0.01 }, requirement: { buildingKey: "baker", count: 15 } },
  ],
  themes: { bakery: { name: "Bakery", goodsLabel: "goods", goodsEmoji: "🥐" } },
  orderTemplates: [
    { name: "A", quantityBase: 1000, timeLimitSeconds: 3600, bonusMultiplier: 2 },
    { name: "B", quantityBase: 2000, timeLimitSeconds: 7200, bonusMultiplier: 1.5 },
    { name: "C", quantityBase: 3000, timeLimitSeconds: 14400, bonusMultiplier: 2.5 },
  ],
  serverGoal: { name: "Goal", targetGoods: 1000, rewardCoins: 500 },
};

function makeSave(overrides: Partial<ShopkeeperSave> = {}): ShopkeeperSave {
  return {
    guildId: "guild",
    userId: "user",
    theme: "bakery",
    goods: 0,
    buildings: {},
    upgrades: [],
    lifetimeEarned: 0,
    prestigeStars: 0,
    lastTickAt: 0,
    clicks: 0,
    orders: [],
    orderDay: "",
    ...overrides,
  };
}

describe("hashString / mulberry32", () => {
  it("is deterministic and seed-sensitive", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = [a(), a(), a()];
    const seqB = [b(), b(), b()];
    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("formatGoods", () => {
  it("formats sub-thousand values", () => {
    expect(formatGoods(0)).toBe("0");
    expect(formatGoods(12)).toBe("12");
    expect(formatGoods(12.4)).toBe("12.4");
    expect(formatGoods(123.6)).toBe("124");
  });
  it("formats suffixes", () => {
    expect(formatGoods(1500)).toBe("1.50K");
    expect(formatGoods(15000)).toBe("15.0K");
    expect(formatGoods(150000)).toBe("150K");
    expect(formatGoods(2_000_000)).toBe("2.00M");
    expect(formatGoods(1e12)).toBe("1.00T");
    expect(formatGoods(1e15)).toBe("1.00Qa");
  });
  it("handles negatives and non-finite", () => {
    expect(formatGoods(-1500)).toBe("-1.50K");
    expect(formatGoods(Number.NaN)).toBe("0");
    expect(formatGoods(Number.POSITIVE_INFINITY)).toBe("0");
  });
  it("caps at the largest suffix", () => {
    expect(formatGoods(1e40)).toContain("Dc");
  });
});

describe("costs", () => {
  it("producerCost grows at 1.15^n and rounds up", () => {
    expect(producerCost(15, 0)).toBe(15);
    expect(producerCost(100, 0)).toBe(100);
    expect(producerCost(100, 1)).toBe(Math.ceil(100 * COST_GROWTH));
  });
  it("bulkCost sums the geometric series", () => {
    expect(bulkCost(100, 0, 0)).toBe(0);
    expect(bulkCost(100, 0, 1)).toBe(producerCost(100, 0));
    const manual = Math.ceil(100 * (Math.pow(1.15, 3) - 1) / 0.15);
    expect(bulkCost(100, 0, 3)).toBe(manual);
  });
  it("maxAffordable returns 0 with no coins", () => {
    expect(maxAffordable(15, 0, 0n)).toBe(0);
    expect(maxAffordable(15, 0, 14n)).toBe(0);
  });
  it("maxAffordable buys exactly what is affordable", () => {
    const coins = BigInt(bulkCost(100, 0, 5));
    const k = maxAffordable(100, 0, coins);
    expect(BigInt(bulkCost(100, 0, k)) <= coins).toBe(true);
    expect(BigInt(bulkCost(100, 0, k + 1)) > coins).toBe(true);
  });
  it("maxAffordable handles a single affordable unit", () => {
    expect(maxAffordable(15, 0, 15n)).toBe(1);
  });
});

describe("unlocks / requirements", () => {
  it("isProducerUnlocked covers all rule types", () => {
    const save = makeSave({ buildings: { oven: 5 }, prestigeStars: 1 });
    expect(isProducerUnlocked(CONFIG.producers[0]!, save)).toBe(true);
    expect(isProducerUnlocked(CONFIG.producers[2]!, save)).toBe(true);
    expect(isProducerUnlocked(CONFIG.producers[3]!, save)).toBe(true);
    expect(isProducerUnlocked(CONFIG.producers[2]!, makeSave())).toBe(false);
    expect(isProducerUnlocked({ ...CONFIG.producers[0]!, unlock: { type: "weird" as any } }, save)).toBe(false);
  });
  it("upgradeRequirementMet checks building/clicks/lifetime", () => {
    expect(upgradeRequirementMet(CONFIG.upgrades[0]!, makeSave({ buildings: { oven: 1 } }))).toBe(true);
    expect(upgradeRequirementMet(CONFIG.upgrades[0]!, makeSave())).toBe(false);
    expect(upgradeRequirementMet(CONFIG.upgrades[1]!, makeSave({ clicks: 100 }))).toBe(true);
    expect(upgradeRequirementMet(CONFIG.upgrades[1]!, makeSave({ clicks: 5 }))).toBe(false);
    expect(upgradeRequirementMet(CONFIG.upgrades[2]!, makeSave({ lifetimeEarned: 10000 }))).toBe(true);
    expect(upgradeRequirementMet(CONFIG.upgrades[2]!, makeSave())).toBe(false);
  });
});

describe("production", () => {
  it("productionRate sums producers, multipliers, synergy and prestige", () => {
    const base = makeSave({ buildings: { oven: 2 } });
    expect(productionRate(base, CONFIG)).toBeCloseTo(2);
    const withMult = makeSave({ buildings: { oven: 2 }, upgrades: ["better_flour"] });
    expect(productionRate(withMult, CONFIG)).toBeCloseTo(4);
    const prestige = makeSave({ buildings: { oven: 2 }, prestigeStars: 5 });
    expect(productionRate(prestige, CONFIG)).toBeCloseTo(2 * (1 + PRESTIGE_PER_STAR * 5));
    const syn = makeSave({ buildings: { baker: 10, oven: 10 }, upgrades: ["synergy"] });
    // bakers 10*8=80 + ovens 10*1=10 + synergy 10*8*10*0.01=8 => 98
    expect(productionRate(syn, CONFIG)).toBeCloseTo(98);
  });
  it("offlineFactor defaults and upgrades", () => {
    expect(offlineFactor(makeSave(), CONFIG)).toBe(OFFLINE_FACTOR);
    expect(offlineFactor(makeSave({ upgrades: ["night_shift"] }), CONFIG)).toBe(0.65);
  });
  it("computeProduction applies full rate within 5 minutes", () => {
    const save = makeSave({ buildings: { oven: 1 }, lastTickAt: 1_000_000 });
    const now = save.lastTickAt + 60_000; // 1 min
    const res = computeProduction(save, now, CONFIG);
    expect(res.produced).toBeCloseTo(60);
    expect(res.goods).toBeCloseTo(60);
    expect(res.lastTickAt).toBe(now);
  });
  it("computeProduction applies offline factor past 5 minutes", () => {
    const save = makeSave({ buildings: { oven: 1 }, lastTickAt: 1_000_000 });
    const now = save.lastTickAt + 10 * 60_000; // 10 min
    const res = computeProduction(save, now, CONFIG);
    expect(res.produced).toBeCloseTo(600 * OFFLINE_FACTOR);
  });
  it("computeProduction caps elapsed at the offline cap", () => {
    const save = makeSave({ buildings: { oven: 1 }, lastTickAt: 0 });
    const now = 100 * 60 * 60 * 1000; // 100h
    const res = computeProduction(save, now, CONFIG);
    expect(res.produced).toBeCloseTo(OFFLINE_CAP_SECONDS * OFFLINE_FACTOR);
    const prem = computeProduction(save, now, CONFIG, true);
    expect(prem.produced).toBeCloseTo(OFFLINE_CAP_PREMIUM_SECONDS * OFFLINE_FACTOR);
  });
  it("computeProduction never produces negative elapsed", () => {
    const save = makeSave({ buildings: { oven: 1 }, lastTickAt: 5_000 });
    const res = computeProduction(save, 1_000, CONFIG);
    expect(res.produced).toBe(0);
  });
  it("clickPower applies click multipliers", () => {
    expect(clickPower(makeSave(), CONFIG)).toBe(1);
    expect(clickPower(makeSave({ upgrades: ["sharp_knives"] }), CONFIG)).toBe(2);
  });
  it("exposes the 5-minute window constant", () => {
    expect(ONLINE_FULL_WINDOW_SECONDS).toBe(300);
  });
});

describe("selling", () => {
  it("dayKey formats YYYY-MM-DD", () => {
    expect(dayKey(new Date("2026-01-02T23:00:00Z"))).toBe("2026-01-02");
  });
  it("dailyMarket is deterministic and within bounds", () => {
    const m = dailyMarket("guild", "2026-01-02");
    expect(m).toBe(dailyMarket("guild", "2026-01-02"));
    expect(m).toBeGreaterThanOrEqual(MARKET_MIN);
    expect(m).toBeLessThanOrEqual(MARKET_MAX);
    expect(dailyMarket("guild", "2026-01-03")).not.toBe(m);
  });
  it("sellPrice applies bonuses and market", () => {
    const save = makeSave({ upgrades: ["marketing_1"] });
    expect(sellPrice(makeSave(), CONFIG, 1)).toBeCloseTo(BASE_PRICE);
    expect(sellPrice(save, CONFIG, 1)).toBeCloseTo(BASE_PRICE * 1.1);
    expect(sellPrice(makeSave(), CONFIG, 1.3)).toBeCloseTo(BASE_PRICE * 1.3);
  });
  it("computeSale floors goods*price to a bigint", () => {
    expect(computeSale(0, 0.1)).toBe(0n);
    expect(computeSale(100, 0.1)).toBe(10n);
    expect(computeSale(105, 0.1)).toBe(10n);
    expect(computeSale(100, 0)).toBe(0n);
    expect(computeSale(Number.POSITIVE_INFINITY, 0.1)).toBe(0n);
  });
});

describe("orders", () => {
  it("generateOrders produces 3 deterministic distinct orders", () => {
    const a = generateOrders("guild", "2026-01-02", CONFIG);
    const b = generateOrders("guild", "2026-01-02", CONFIG);
    expect(a).toHaveLength(3);
    expect(a).toEqual(b);
    expect(new Set(a.map((o) => o.templateName)).size).toBe(3);
    expect(a[0]!.status).toBe("available");
    expect(a[0]!.acceptedAt).toBeNull();
  });
  it("generateOrders handles empty templates", () => {
    expect(generateOrders("guild", "day", { ...CONFIG, orderTemplates: [] })).toEqual([]);
  });
  it("orderExpired only applies to active orders past the window", () => {
    const order: Order = { id: "x", templateName: "A", goods: 10, timeLimitSeconds: 100, bonusMultiplier: 2, acceptedAt: 1_000, status: "active" };
    expect(orderExpired(order, 1_000 + 50_000)).toBe(false);
    expect(orderExpired(order, 1_000 + 200_000)).toBe(true);
    expect(orderExpired({ ...order, status: "available" }, 10_000_000)).toBe(false);
  });
  it("canCompleteOrder validates state", () => {
    const order: Order = { id: "x", templateName: "A", goods: 10, timeLimitSeconds: 100, bonusMultiplier: 2, acceptedAt: 1_000, status: "active" };
    expect(canCompleteOrder(order, 2_000).ok).toBe(true);
    expect(canCompleteOrder({ ...order, status: "available" }, 2_000)).toEqual({ ok: false, reason: "not_active" });
    expect(canCompleteOrder(order, 1_000 + 200_000)).toEqual({ ok: false, reason: "expired" });
  });
  it("orderPayout multiplies goods*price*bonus", () => {
    const order: Order = { id: "x", templateName: "A", goods: 100, timeLimitSeconds: 100, bonusMultiplier: 2, acceptedAt: 1_000, status: "active" };
    expect(orderPayout(order, 0.1)).toBe(20n);
    expect(orderPayout({ ...order, goods: 0 }, 0.1)).toBe(0n);
  });
});

describe("prestige", () => {
  it("prestigeStarsFor follows floor(sqrt(lifetime/1e6))", () => {
    expect(prestigeStarsFor(0)).toBe(0);
    expect(prestigeStarsFor(PRESTIGE_THRESHOLD - 1)).toBe(0);
    expect(prestigeStarsFor(PRESTIGE_THRESHOLD)).toBe(1);
    expect(prestigeStarsFor(PRESTIGE_THRESHOLD * 4)).toBe(2);
    expect(prestigeStarsFor(PRESTIGE_THRESHOLD * 100)).toBe(10);
  });
  it("canPrestige / prestigeGain", () => {
    expect(canPrestige(0)).toBe(false);
    expect(canPrestige(PRESTIGE_THRESHOLD)).toBe(true);
    expect(prestigeGain(PRESTIGE_THRESHOLD * 4, 1)).toBe(1);
    expect(prestigeGain(PRESTIGE_THRESHOLD, 5)).toBe(0);
  });
  it("applyPrestige resets goods/buildings/upgrades and keeps stars", () => {
    const save = makeSave({ goods: 500, buildings: { oven: 3 }, upgrades: ["sharp_knives"], lifetimeEarned: PRESTIGE_THRESHOLD * 4, prestigeStars: 1, clicks: 50 });
    const next = applyPrestige(save, 999);
    expect(next.goods).toBe(0);
    expect(next.buildings).toEqual({});
    expect(next.upgrades).toEqual([]);
    expect(next.prestigeStars).toBe(2);
    expect(next.lastTickAt).toBe(999);
    expect(next.clicks).toBe(50);
    expect(next.lifetimeEarned).toBe(PRESTIGE_THRESHOLD * 4);
  });
});

describe("server goal / theme", () => {
  it("serverGoalProgress reports progress and reward", () => {
    expect(serverGoalProgress(500, CONFIG.serverGoal)).toEqual({ progress: 0.5, reached: false, rewardCoins: 0 });
    expect(serverGoalProgress(2000, CONFIG.serverGoal)).toEqual({ progress: 1, reached: true, rewardCoins: 500 });
  });
  it("themeInfo resolves and falls back", () => {
    expect(themeInfo("bakery", CONFIG).goodsEmoji).toBe("🥐");
    expect(themeInfo("unknown" as any, CONFIG).name).toBe("Bakery");
    expect(themeInfo("x" as any, { ...CONFIG, themes: {} }).goodsLabel).toBe("goods");
  });
});