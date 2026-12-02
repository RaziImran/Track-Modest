// §26 Shopkeeper idle tycoon — PURE service layer.
// NO discord.js, NO Prisma. All functions are deterministic and unit-tested.
// Goods are JS numbers (Float) per §26.4 / DECISIONS.md; coins stay BigInt in
// the economy layer. This module never touches coins except to convert an
// integer sale total to a bigint for the ledger.
import type {
  Order,
  ProducerConfig,
  ServerGoalConfig,
  ShopkeeperConfig,
  ShopkeeperSave,
  Theme,
  ThemeConfig,
  UpgradeConfig,
} from "./schemas.js";

// ───────────────────────────── constants (§26) ─────────────────────────────

/** Cost growth per owned unit. */
export const COST_GROWTH = 1.15;
/** Base sell price: 1 coin per 10 goods. */
export const BASE_PRICE = 0.1;
/** Daily market multiplier bounds (same for all in a guild that day). */
export const MARKET_MIN = 0.8;
export const MARKET_MAX = 1.3;
/** Offline production cap (seconds): 8h free, 12h premium. */
export const OFFLINE_CAP_SECONDS = 8 * 60 * 60;
export const OFFLINE_CAP_PREMIUM_SECONDS = 12 * 60 * 60;
/** First 5 minutes produce at full rate; the rest at the offline factor. */
export const ONLINE_FULL_WINDOW_SECONDS = 5 * 60;
export const OFFLINE_FACTOR = 0.5;
/** Prestige (§26.7). */
export const PRESTIGE_THRESHOLD = 1_000_000;
export const PRESTIGE_PER_STAR = 0.02;
/** Orders per day (§26.5). */
export const ORDERS_PER_DAY = 3;

const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

// ───────────────────────────── deterministic RNG (pure) ─────────────────────────────

/** FNV-1a 32-bit string hash. */
export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32 PRNG — returns a deterministic float in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────────── formatting (§26.4) ─────────────────────────────

/** Format a goods amount with K/M/B/T/Qa… suffixes. */
export function formatGoods(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const neg = value < 0;
  let v = Math.abs(value);
  let out: string;
  if (v < 1000) {
    out = Number.isInteger(v) ? v.toString() : v >= 100 ? v.toFixed(0) : v.toFixed(1);
  } else {
    let tier = 0;
    while (v >= 1000 && tier < SUFFIXES.length - 1) {
      v /= 1000;
      tier++;
    }
    const str = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
    out = `${str}${SUFFIXES[tier]}`;
  }
  return neg ? `-${out}` : out;
}

// ───────────────────────────── costs (§26.3) ─────────────────────────────

/** Cost of the next single unit when `owned` are already owned: ceil(base × 1.15^owned). */
export function producerCost(baseCost: number, owned: number): number {
  return Math.ceil(baseCost * Math.pow(COST_GROWTH, owned));
}

/** Cost of buying `k` units when `owned` are already owned (§26.3 bulk formula). */
export function bulkCost(baseCost: number, owned: number, k: number): number {
  if (k <= 0) return 0;
  const raw =
    (baseCost * Math.pow(COST_GROWTH, owned) * (Math.pow(COST_GROWTH, k) - 1)) / (COST_GROWTH - 1);
  return Math.ceil(raw);
}

/** Maximum units affordable with `coins` when `owned` are already owned. */
export function maxAffordable(baseCost: number, owned: number, coins: bigint): number {
  if (coins <= 0n) return 0;
  if (BigInt(producerCost(baseCost, owned)) > coins) return 0;
  const g = COST_GROWTH;
  const firstUnit = baseCost * Math.pow(g, owned);
  const budget = Number(coins);
  const inner = (budget * (g - 1)) / firstUnit + 1;
  let k = Math.floor(Math.log(inner) / Math.log(g));
  if (!Number.isFinite(k) || k < 0) k = 0;
  // Correct any floating-point drift in either direction.
  let guard = 0;
  while (k > 0 && BigInt(bulkCost(baseCost, owned, k)) > coins && guard < 1_000_000) {
    k--;
    guard++;
  }
  guard = 0;
  while (BigInt(bulkCost(baseCost, owned, k + 1)) <= coins && guard < 1_000_000) {
    k++;
    guard++;
  }
  return k;
}

// ───────────────────────────── unlocks / requirements ─────────────────────────────

/** Whether a producer is unlocked for this save. */
export function isProducerUnlocked(producer: ProducerConfig, save: ShopkeeperSave): boolean {
  const rule = producer.unlock;
  if (rule.type === "start") return true;
  if (rule.type === "prestige") return save.prestigeStars >= (rule.prestige ?? 1);
  if (rule.type === "buildings") {
    return (save.buildings[rule.buildingKey ?? ""] ?? 0) >= (rule.count ?? 1);
  }
  return false;
}

/** Whether an upgrade's requirement is satisfied. */
export function upgradeRequirementMet(upgrade: UpgradeConfig, save: ShopkeeperSave): boolean {
  const r = upgrade.requirement;
  if (r.buildingKey && (save.buildings[r.buildingKey] ?? 0) < (r.count ?? 1)) return false;
  if (r.clicks !== undefined && save.clicks < r.clicks) return false;
  if (r.lifetime !== undefined && save.lifetimeEarned < r.lifetime) return false;
  return true;
}

// ───────────────────────────── production (§26.4) ─────────────────────────────

function findUpgrade(config: ShopkeeperConfig, key: string): UpgradeConfig | undefined {
  return config.upgrades.find((u) => u.key === key);
}

/** Current production rate in goods/second (before elapsed-time factor). */
export function productionRate(save: ShopkeeperSave, config: ShopkeeperConfig): number {
  let base = 0;
  for (const producer of config.producers) {
    const count = save.buildings[producer.key] ?? 0;
    if (count <= 0) continue;
    let mult = 1;
    for (const key of save.upgrades) {
      const up = findUpgrade(config, key);
      if (up && up.effect.type === "buildingMultiplier" && up.effect.target === producer.key) {
        mult *= up.effect.multiplier ?? 1;
      }
    }
    base += count * producer.baseRate * mult;
  }
  // Synergy upgrades add output on top of the base sum.
  for (const key of save.upgrades) {
    const up = findUpgrade(config, key);
    if (up && up.effect.type === "synergy" && up.effect.target) {
      const per = save.buildings[up.effect.perBuilding ?? ""] ?? 0;
      const target = save.buildings[up.effect.target] ?? 0;
      const targetRate = config.producers.find((p) => p.key === up.effect.target)?.baseRate ?? 0;
      base += target * targetRate * per * (up.effect.perPercent ?? 0.01);
    }
  }
  return base * config.globalMult * (1 + PRESTIGE_PER_STAR * save.prestigeStars);
}

/** Current offline factor (0.5 base, raised by night_shift). */
export function offlineFactor(save: ShopkeeperSave, config: ShopkeeperConfig): number {
  let factor = OFFLINE_FACTOR;
  for (const key of save.upgrades) {
    const up = findUpgrade(config, key);
    if (up && up.effect.type === "offlineFactor") factor = up.effect.bonus ?? factor;
  }
  return factor;
}

export interface ProductionResult {
  goods: number;
  lastTickAt: number;
  produced: number;
}

/**
 * Lazy production / offline evaluation (§26.4). Pure: caller persists the result
 * inside a transaction. `nowMs` is injected for deterministic tests.
 */
export function computeProduction(
  save: ShopkeeperSave,
  nowMs: number,
  config: ShopkeeperConfig,
  premium = false,
): ProductionResult {
  const cap = premium ? OFFLINE_CAP_PREMIUM_SECONDS : OFFLINE_CAP_SECONDS;
  const elapsedMs = Math.max(0, nowMs - save.lastTickAt);
  const elapsed = Math.min(elapsedMs / 1000, cap);
  const rate = productionRate(save, config);
  const factor = elapsed <= ONLINE_FULL_WINDOW_SECONDS ? 1.0 : offlineFactor(save, config);
  const produced = rate * elapsed * factor;
  return { goods: save.goods + produced, lastTickAt: nowMs, produced };
}

/** Manual bake click power (goods per press). */
export function clickPower(save: ShopkeeperSave, config: ShopkeeperConfig): number {
  let mult = 1;
  for (const key of save.upgrades) {
    const up = findUpgrade(config, key);
    if (up && up.effect.type === "clickMultiplier") mult *= up.effect.multiplier ?? 1;
  }
  return config.clickPowerBase * mult;
}

// ───────────────────────────── selling (§26.5) ─────────────────────────────

/** UTC day key (YYYY-MM-DD) for market/order seeding. */
export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Daily market multiplier in [0.8, 1.3], seeded by guild + day (same for all). */
export function dailyMarket(guildId: string, day: string): number {
  const rng = mulberry32(hashString(`sk-market:${guildId}:${day}`));
  return MARKET_MIN + rng() * (MARKET_MAX - MARKET_MIN);
}

/** Current sell price per good, including upgrades and the daily market. */
export function sellPrice(save: ShopkeeperSave, config: ShopkeeperConfig, marketMult: number): number {
  let bonus = 0;
  for (const key of save.upgrades) {
    const up = findUpgrade(config, key);
    if (up && up.effect.type === "sellPriceBonus") bonus += up.effect.bonus ?? 0;
  }
  return BASE_PRICE * (1 + bonus) * marketMult;
}

/** Coins from selling all goods: floor(goods × price) as a bigint. */
export function computeSale(goods: number, price: number): bigint {
  if (goods <= 0 || price <= 0) return 0n;
  const coins = Math.floor(goods * price);
  if (!Number.isFinite(coins) || coins <= 0) return 0n;
  return BigInt(coins);
}

// ───────────────────────────── orders (§26.5) ─────────────────────────────

/** Generate the 3 daily orders, deterministic per guild + day. */
export function generateOrders(guildId: string, day: string, config: ShopkeeperConfig): Order[] {
  const templates = config.orderTemplates;
  if (templates.length === 0) return [];
  const rng = mulberry32(hashString(`sk-orders:${guildId}:${day}`));
  const orders: Order[] = [];
  const used = new Set<number>();
  for (let i = 0; i < ORDERS_PER_DAY; i++) {
    let idx = Math.floor(rng() * templates.length);
    let guard = 0;
    while (used.has(idx) && guard < templates.length * 4) {
      idx = (idx + 1) % templates.length;
      guard++;
    }
    used.add(idx);
    const tpl = templates[idx];
    if (!tpl) continue;
    const qty = Math.max(1, Math.floor(tpl.quantityBase * (0.5 + rng())));
    orders.push({
      id: `${day}-${i}`,
      templateName: tpl.name,
      goods: qty,
      timeLimitSeconds: tpl.timeLimitSeconds,
      bonusMultiplier: tpl.bonusMultiplier,
      acceptedAt: null,
      status: "available",
    });
  }
  return orders;
}

/** Whether an order has run past its delivery window. */
export function orderExpired(order: Order, nowMs: number): boolean {
  return (
    order.status === "active" &&
    order.acceptedAt !== null &&
    nowMs - order.acceptedAt > order.timeLimitSeconds * 1000
  );
}

export interface OrderCheck {
  ok: boolean;
  reason?: "not_active" | "expired";
}

/** Validate that an active order can be completed now. */
export function canCompleteOrder(order: Order, nowMs: number): OrderCheck {
  if (order.status !== "active") return { ok: false, reason: "not_active" };
  if (orderExpired(order, nowMs)) return { ok: false, reason: "expired" };
  return { ok: true };
}

/** Coins paid for completing an order (goods reserved at accept already). */
export function orderPayout(order: Order, price: number): bigint {
  const coins = Math.floor(order.goods * price * order.bonusMultiplier);
  if (!Number.isFinite(coins) || coins <= 0) return 0n;
  return BigInt(coins);
}

// ───────────────────────────── prestige (§26.7) ─────────────────────────────

/** Total stars earned from lifetime coins: floor(sqrt(lifetime / 1e6)). */
export function prestigeStarsFor(lifetime: number): number {
  if (lifetime < PRESTIGE_THRESHOLD) return 0;
  return Math.floor(Math.sqrt(lifetime / PRESTIGE_THRESHOLD));
}

/** Whether the player can prestige at all. */
export function canPrestige(lifetime: number): boolean {
  return prestigeStarsFor(lifetime) > 0;
}

/** Stars that would be gained by prestiging now. */
export function prestigeGain(lifetime: number, currentStars: number): number {
  return Math.max(0, prestigeStarsFor(lifetime) - currentStars);
}

/** Apply prestige: reset goods/buildings/upgrades, keep coins/stars/lifetime. */
export function applyPrestige(save: ShopkeeperSave, nowMs: number): ShopkeeperSave {
  const gain = prestigeGain(save.lifetimeEarned, save.prestigeStars);
  return {
    ...save,
    goods: 0,
    buildings: {},
    upgrades: [],
    prestigeStars: save.prestigeStars + gain,
    lastTickAt: nowMs,
    orders: [],
  };
}

// ───────────────────────────── server goal (§26.8) ─────────────────────────────

export interface ServerGoalProgress {
  progress: number;
  reached: boolean;
  rewardCoins: number;
}

/** Weekly community goal progress and reward. */
export function serverGoalProgress(totalGoods: number, goal: ServerGoalConfig): ServerGoalProgress {
  const progress = goal.targetGoods > 0 ? Math.min(1, totalGoods / goal.targetGoods) : 0;
  const reached = totalGoods >= goal.targetGoods;
  return { progress, reached, rewardCoins: reached ? goal.rewardCoins : 0 };
}

// ───────────────────────────── theme ─────────────────────────────

/** Resolve display strings for a theme (falls back to bakery). */
export function themeInfo(theme: Theme, config: ShopkeeperConfig): ThemeConfig {
  return config.themes[theme] ?? config.themes["bakery"] ?? { name: "Shop", goodsLabel: "goods", goodsEmoji: "📦" };
}