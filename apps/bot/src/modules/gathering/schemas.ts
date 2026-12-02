// §27.5 Gathering games — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** Gathering type enum. */
export const GatheringTypeSchema = z.enum(["fishing", "mining", "foraging"]);
export type GatheringType = z.infer<typeof GatheringTypeSchema>;

/** Rarity tiers with weights. */
export const RarityTierSchema = z.enum(["common", "uncommon", "rare", "epic", "legendary"]);
export type RarityTier = z.infer<typeof RarityTierSchema>;

/** Loot table entry for weighted random selection. */
export const LootEntrySchema = z.object({
  itemKey: z.string().min(1),
  name: z.string().min(1),
  weight: z.number().int().positive(), // relative weight for random selection
  rarity: RarityTierSchema,
  baseValue: z.number().int().nonnegative(), // base sell value in coins
  description: z.string().optional(),
});
export type LootEntry = z.infer<typeof LootEntrySchema>;

/** Full loot table for a gathering type. */
export const LootTableSchema = z.object({
  type: GatheringTypeSchema,
  entries: z.array(LootEntrySchema),
});
export type LootTable = z.infer<typeof LootTableSchema>;

/** Tool that provides bonuses to gathering. */
export const ToolSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  gatheringType: GatheringTypeSchema,
  /** Multiplier for rare+ tier chances (1.0 = no bonus, 1.5 = 50% boost). */
  rarityBoost: z.number().positive(),
  /** Cooldown reduction in seconds (can be 0). */
  cooldownReduction: z.number().int().nonnegative(),
  /** Tool durability: uses per gather (null = infinite). */
  durability: z.number().int().positive().nullable(),
  description: z.string().optional(),
});
export type Tool = z.infer<typeof ToolSchema>;

/** Crafting recipe. */
export const RecipeSchema = z.object({
  outputItemKey: z.string().min(1),
  outputQuantity: z.number().int().positive().default(1),
  ingredients: z.array(
    z.object({
      itemKey: z.string().min(1),
      quantity: z.number().int().positive(),
    }),
  ),
  /** Optional: required tool to craft. */
  requiredToolKey: z.string().optional(),
});
export type Recipe = z.infer<typeof RecipeSchema>;

/** Gathering result. */
export interface GatherResult {
  success: boolean;
  error?: "on_cooldown" | "no_loot_table" | "invalid_type";
  item?: {
    itemKey: string;
    name: string;
    rarity: RarityTier;
    baseValue: number;
  };
  cooldownRemaining?: number;
  toolUsed?: string;
  toolBroken?: boolean;
}

/** Sell result. */
export interface SellResult {
  success: boolean;
  error?: "item_not_found" | "insufficient_quantity" | "invalid_quantity";
  coinsEarned?: number;
  itemKey?: string;
  quantitySold?: number;
}

/** Craft result. */
export interface CraftResult {
  success: boolean;
  error?: "recipe_not_found" | "insufficient_ingredients" | "missing_tool" | "invalid_quantity";
  outputItemKey?: string;
  outputQuantity?: number;
  ingredientsConsumed?: Array<{ itemKey: string; quantity: number }>;
}

/** User's equipped tool for a gathering type (stored in settings/inventory). */
export interface EquippedTool {
  gatheringType: GatheringType;
  toolKey: string;
  durabilityRemaining: number | null; // null = infinite
}

/** Gathering settings per guild. */
export const GatheringSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  cooldownSeconds: z.number().int().positive().default(60),
});
export type GatheringSettings = z.infer<typeof GatheringSettingsSchema>;

export const DEFAULT_GATHERING_SETTINGS: GatheringSettings = {
  enabled: true,
  cooldownSeconds: 60,
};

/** Cooldown tracking (in-memory for active sessions, persisted in DB for users). */
export interface GatherCooldown {
  guildId: string;
  userId: string;
  gatheringType: GatheringType;
  lastGatherAt: number; // epoch ms
}

/** CustomId family for gathering buttons (if any interactive elements). */
export const GATHERING_CUSTOM_ID_FAMILY = "gathering";
export const GATHER_ACTION_GATHER = "gather";
export const GATHER_ACTION_SELL = "sell";
export const GATHER_ACTION_CRAFT = "craft";
