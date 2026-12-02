// §26 Shopkeeper idle tycoon — Zod schemas and shared domain types.
// PURE: no discord.js, no Prisma imports.
import { z } from "zod";

/** Selectable shop themes (§26.1). Themes only change names/emoji, never numbers. */
export const ThemeSchema = z.enum(["bakery", "cafe", "potion", "space", "flower"]);
export type Theme = z.infer<typeof ThemeSchema>;

/** How a producer becomes available. */
export interface UnlockRule {
  type: "start" | "buildings" | "prestige";
  /** For type "buildings": the producer key that must be owned. */
  buildingKey?: string;
  /** For type "buildings": required count of that producer. */
  count?: number;
  /** For type "prestige": required prestige stars. */
  prestige?: number;
}

/** A purchasable producer (building) definition from game-data. */
export interface ProducerConfig {
  key: string;
  name: string;
  emoji: string;
  /** Base cost in coins for the first unit. */
  baseCost: number;
  /** Base production in goods/second per unit. */
  baseRate: number;
  unlock: UnlockRule;
}

export type UpgradeEffectType =
  | "buildingMultiplier"
  | "clickMultiplier"
  | "sellPriceBonus"
  | "offlineFactor"
  | "synergy";

export interface UpgradeEffect {
  type: UpgradeEffectType;
  /** Target producer key for buildingMultiplier / synergy. */
  target?: string;
  /** Multiplier for multiplier effects. */
  multiplier?: number;
  /** Additive bonus for sellPriceBonus / absolute factor for offlineFactor. */
  bonus?: number;
  /** Producer key whose count drives a synergy effect. */
  perBuilding?: string;
  /** Fraction added per unit of the perBuilding producer. */
  perPercent?: number;
}

export interface UpgradeRequirement {
  buildingKey?: string;
  count?: number;
  clicks?: number;
  lifetime?: number;
}

/** An upgrade definition from game-data. */
export interface UpgradeConfig {
  key: string;
  name: string;
  description: string;
  cost: number;
  effect: UpgradeEffect;
  requirement: UpgradeRequirement;
}

/** Display-only theme overrides. */
export interface ThemeConfig {
  name: string;
  goodsLabel: string;
  goodsEmoji: string;
}

/** A customer-order template. */
export interface OrderTemplate {
  name: string;
  quantityBase: number;
  timeLimitSeconds: number;
  bonusMultiplier: number;
}

export interface ServerGoalConfig {
  name: string;
  targetGoods: number;
  rewardCoins: number;
}

/** Full shopkeeper game-data config shape (packages/game-data/src/shopkeeper.json). */
export interface ShopkeeperConfig {
  producers: ProducerConfig[];
  upgrades: UpgradeConfig[];
  themes: Record<string, ThemeConfig>;
  orderTemplates: OrderTemplate[];
  serverGoal: ServerGoalConfig;
  clickPowerBase: number;
  globalMult: number;
}

export type OrderStatus = "available" | "active" | "completed" | "expired";

/** A single customer order instance persisted for a player. */
export interface Order {
  id: string;
  templateName: string;
  /** Goods required / reserved for this order. */
  goods: number;
  timeLimitSeconds: number;
  bonusMultiplier: number;
  /** Epoch ms when accepted, or null while available. */
  acceptedAt: number | null;
  status: OrderStatus;
}

/**
 * Domain save for one player's shop. Coins live in the economy Wallet (BigInt);
 * goods are a JS number (Float) per §26.4 / DECISIONS.md.
 */
export interface ShopkeeperSave {
  guildId: string;
  userId: string;
  theme: Theme;
  /** Unsold goods in stock (Float). */
  goods: number;
  /** Producer key -> count owned. */
  buildings: Record<string, number>;
  /** Owned upgrade keys. */
  upgrades: string[];
  /** Lifetime coins earned from sales (never reset by prestige). */
  lifetimeEarned: number;
  prestigeStars: number;
  /** Epoch ms of the last production tick. */
  lastTickAt: number;
  /** Lifetime manual bake clicks (drives click upgrades). */
  clicks: number;
  /** Today's customer orders. */
  orders: Order[];
  /** UTC day key (YYYY-MM-DD) the current orders belong to. */
  orderDay: string;
}

export const DEFAULT_THEME: Theme = "bakery";