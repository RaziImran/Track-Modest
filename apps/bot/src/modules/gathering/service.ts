// §27.5 Gathering games — pure service layer (NO discord.js imports).
// All decision logic: cooldown check, weighted roll, rarity, tool bonus, craft recipe match, sell price.
import {
  type LootEntry,
  type LootTable,
  type Tool,
  type Recipe,
  type GatherResult,
  type SellResult,
  type CraftResult,
  type GatheringType,
  type RarityTier,
  type GatheringSettings,
  type EquippedTool,
} from "./schemas.js";

export const GATHERING_CUSTOM_ID_FAMILY = "gathering";
export const GATHER_ACTION_GATHER = "gather";

// ───────────────────────────── constants ─────────────────────────────

/** Base rarity weights (percentages): Common 60%, Uncommon 25%, Rare 10%, Epic 4%, Legendary 1%. */
export const BASE_RARITY_WEIGHTS: Record<RarityTier, number> = {
  common: 60,
  uncommon: 25,
  rare: 10,
  epic: 4,
  legendary: 1,
};

/** Default cooldown in seconds. */
export const DEFAULT_COOLDOWN_SECONDS = 60;

/** Maximum tool bonus multiplier cap. */
export const MAX_RARITY_BOOST = 3.0;

/** Sell price multiplier (fraction of base value). */
export const SELL_PRICE_MULTIPLIER = 0.5;

// ───────────────────────────── helpers ─────────────────────────────

/** Check if user is on cooldown for a gathering type. */
export function checkCooldown(
  lastGatherAt: number | null,
  cooldownSeconds: number,
  now: number = Date.now(),
): { onCooldown: boolean; remainingSeconds: number } {
  if (!lastGatherAt) return { onCooldown: false, remainingSeconds: 0 };
  const nextAvailable = lastGatherAt + cooldownSeconds * 1000;
  const remaining = Math.ceil((nextAvailable - now) / 1000);
  if (remaining > 0) return { onCooldown: true, remainingSeconds: remaining };
  return { onCooldown: false, remainingSeconds: 0 };
}

/** Calculate effective rarity weights with tool bonus applied. */
export function calculateRarityWeights(
  baseWeights: Record<RarityTier, number>,
  toolBoost: number,
): Record<RarityTier, number> {
  const boost = Math.min(Math.max(1.0, toolBoost), MAX_RARITY_BOOST);
  const weights: Record<RarityTier, number> = { ...baseWeights };

  // Boost applies to rare, epic, legendary tiers
  weights.rare = Math.round(weights.rare * boost);
  weights.epic = Math.round(weights.epic * boost);
  weights.legendary = Math.round(weights.legendary * boost);

  // Normalize so total doesn't exceed reasonable bounds
  // Reduce common/uncommon proportionally to keep total around 100
  const totalBoosted = weights.common + weights.uncommon + weights.rare + weights.epic + weights.legendary;
  if (totalBoosted > 120) {
    const factor = 100 / totalBoosted;
    for (const key of Object.keys(weights) as RarityTier[]) {
      weights[key] = Math.max(1, Math.round(weights[key] * factor));
    }
  }

  return weights;
}

/** Pick a rarity tier based on weights. */
export function pickRarity(
  weights: Record<RarityTier, number>,
  rng: () => number = Math.random,
): RarityTier {
  const tiers: RarityTier[] = ["common", "uncommon", "rare", "epic", "legendary"];
  const totalWeight = tiers.reduce((sum, t) => sum + weights[t], 0);
  const roll = rng() * totalWeight;

  let cumulative = 0;
  for (const tier of tiers) {
    cumulative += weights[tier];
    if (roll <= cumulative) return tier;
  }
  return "common"; // fallback
}

/** Pick a specific loot entry from a rarity tier using entry weights. */
export function pickLootFromTier(
  entries: LootEntry[],
  targetRarity: RarityTier,
  rng: () => number = Math.random,
): LootEntry | null {
  const tierEntries = entries.filter((e) => e.rarity === targetRarity);
  if (tierEntries.length === 0) return null;

  const totalWeight = tierEntries.reduce((sum, e) => sum + e.weight, 0);
  const roll = rng() * totalWeight;

  let cumulative = 0;
  for (const entry of tierEntries) {
    cumulative += entry.weight;
    if (roll <= cumulative) return entry;
  }
  return tierEntries[tierEntries.length - 1]!;
}

/** Get the best tool for a gathering type from user's equipped tools. */
export function getBestTool(
  equippedTools: EquippedTool[],
  gatheringType: GatheringType,
  availableTools: Tool[],
): { tool: Tool; equipped: EquippedTool } | null {
  const equipped = equippedTools.find((et) => et.gatheringType === gatheringType);
  if (!equipped) return null;

  const tool = availableTools.find((t) => t.key === equipped.toolKey && t.gatheringType === gatheringType);
  if (!tool) return null;

  return { tool, equipped };
}

/** Check and decrement tool durability. Returns whether tool broke. */
export function useToolDurability(equipped: EquippedTool): { newDurability: number | null; broken: boolean } {
  if (equipped.durabilityRemaining === null) return { newDurability: null, broken: false };
  const newDurability = equipped.durabilityRemaining - 1;
  return { newDurability: Math.max(0, newDurability), broken: newDurability <= 0 };
}

/** Calculate sell price for an item. */
export function calculateSellPrice(baseValue: number, quantity: number): number {
  return Math.floor(baseValue * SELL_PRICE_MULTIPLIER * quantity);
}

/** Validate craft recipe ingredients against inventory. */
export function validateRecipeIngredients(
  recipe: Recipe,
  inventory: Array<{ itemKey: string; quantity: number }>,
  quantity: number = 1,
): { valid: boolean; missing?: Array<{ itemKey: string; needed: number; have: number }> } {
  const missing: Array<{ itemKey: string; needed: number; have: number }> = [];

  for (const ingredient of recipe.ingredients) {
    const needed = ingredient.quantity * quantity;
    const invItem = inventory.find((i) => i.itemKey === ingredient.itemKey);
    const have = invItem?.quantity ?? 0;
    if (have < needed) {
      missing.push({ itemKey: ingredient.itemKey, needed, have });
    }
  }

  return { valid: missing.length === 0, missing: missing.length > 0 ? missing : undefined };
}

/** Consume ingredients from inventory (pure calculation, returns new inventory state). */
export function consumeIngredients(
  inventory: Array<{ itemKey: string; quantity: number }>,
  recipe: Recipe,
  quantity: number = 1,
): Array<{ itemKey: string; quantity: number }> {
  const newInventory = [...inventory];
  for (const ingredient of recipe.ingredients) {
    const needed = ingredient.quantity * quantity;
    const idx = newInventory.findIndex((i) => i.itemKey === ingredient.itemKey);
    if (idx >= 0) {
      const item = newInventory[idx]!;
      const newQty = item.quantity - needed;
      if (newQty <= 0) {
        newInventory.splice(idx, 1);
      } else {
        newInventory[idx] = { ...item, quantity: newQty };
      }
    }
  }
  return newInventory;
}

/** Add crafted item to inventory (pure calculation). */
export function addCraftedItem(
  inventory: Array<{ itemKey: string; quantity: number }>,
  itemKey: string,
  quantity: number,
): Array<{ itemKey: string; quantity: number }> {
  const newInventory = [...inventory];
  const idx = newInventory.findIndex((i) => i.itemKey === itemKey);
  if (idx >= 0) {
    const item = newInventory[idx]!;
    newInventory[idx] = { ...item, quantity: item.quantity + quantity };
  } else {
    newInventory.push({ itemKey, quantity });
  }
  return newInventory;
}

// ───────────────────────────── main gathering logic ─────────────────────────────

/** Input for gather action. */
export interface GatherInput {
  guildId: string;
  userId: string;
  gatheringType: GatheringType;
  lootTable: LootTable;
  availableTools: Tool[];
  equippedTools: EquippedTool[];
  settings: GatheringSettings;
  lastGatherAt: number | null;
  now?: number;
  rng?: () => number;
}

/** Perform a gathering action (fish/mine/forage). Pure function. */
export function gather(input: GatherInput): GatherResult {
  const {
    gatheringType,
    lootTable,
    availableTools,
    equippedTools,
    settings,
    lastGatherAt,
    now = Date.now(),
    rng = Math.random,
  } = input;

  // Check cooldown (with tool reduction)
  const toolInfo = getBestTool(equippedTools, gatheringType, availableTools);
  const cooldownReduction = toolInfo?.tool.cooldownReduction ?? 0;
  const effectiveCooldown = Math.max(0, settings.cooldownSeconds - cooldownReduction);

  const cooldownCheck = checkCooldown(lastGatherAt, effectiveCooldown, now);
  if (cooldownCheck.onCooldown) {
    return {
      success: false,
      error: "on_cooldown",
      cooldownRemaining: cooldownCheck.remainingSeconds,
    };
  }

  // Calculate rarity weights with tool bonus
  const toolBoost = toolInfo?.tool.rarityBoost ?? 1.0;
  const rarityWeights = calculateRarityWeights(BASE_RARITY_WEIGHTS, toolBoost);

  // Pick rarity
  const rarity = pickRarity(rarityWeights, rng);

  // Pick loot from that rarity tier
  const loot = pickLootFromTier(lootTable.entries, rarity, rng);
  if (!loot) {
    // Fallback: pick from common
    const commonLoot = pickLootFromTier(lootTable.entries, "common", rng);
    if (!commonLoot) {
      return { success: false, error: "no_loot_table" };
    }
    return {
      success: true,
      item: {
        itemKey: commonLoot.itemKey,
        name: commonLoot.name,
        rarity: "common",
        baseValue: commonLoot.baseValue,
      },
      toolUsed: toolInfo?.tool.key,
      toolBroken: false,
    };
  }

  // Use tool durability
  let toolBroken = false;
  if (toolInfo) {
    const durabilityResult = useToolDurability(toolInfo.equipped);
    toolBroken = durabilityResult.broken;
  }

  return {
    success: true,
    item: {
      itemKey: loot.itemKey,
      name: loot.name,
      rarity: loot.rarity,
      baseValue: loot.baseValue,
    },
    toolUsed: toolInfo?.tool.key,
    toolBroken,
  }
}

// ───────────────────────────── sell logic ─────────────────────────────

/** Input for sell action. */
export interface SellInput {
  guildId: string;
  userId: string;
  itemKey: string;
  quantity: number;
  inventory: Array<{ itemKey: string; quantity: number }>;
  /** Function to look up item base value from loot tables or item registry. */
  getItemBaseValue: (itemKey: string) => number | null;
}

/** Sell items from inventory. Pure function. */
export function sellItems(input: SellInput): SellResult {
  const { itemKey, quantity, inventory, getItemBaseValue } = input;

  if (quantity <= 0) {
    return { success: false, error: "invalid_quantity" };
  }

  const invItem = inventory.find((i) => i.itemKey === itemKey);
  if (!invItem) {
    return { success: false, error: "item_not_found" };
  }

  if (invItem.quantity < quantity) {
    return { success: false, error: "insufficient_quantity" };
  }

  const baseValue = getItemBaseValue(itemKey);
  if (baseValue === null) {
    // Item not in any loot table - can't determine value
    return { success: false, error: "item_not_found" };
  }

  const coinsEarned = calculateSellPrice(baseValue, quantity);

  return {
    success: true,
    coinsEarned,
    itemKey,
    quantitySold: quantity,
  };
}

// ───────────────────────────── craft logic ─────────────────────────────

/** Input for craft action. */
export interface CraftInput {
  guildId: string;
  userId: string;
  recipeKey: string; // output item key
  quantity: number;
  recipes: Recipe[];
  inventory: Array<{ itemKey: string; quantity: number }>;
  availableTools: Tool[];
  equippedTools: EquippedTool[];
}

/** Craft an item from recipe. Pure function. */
export function craftItem(input: CraftInput): CraftResult {
  const { recipeKey, quantity, recipes, inventory, availableTools, equippedTools } = input;

  if (quantity <= 0) {
    return { success: false, error: "invalid_quantity" };
  }

  const recipe = recipes.find((r) => r.outputItemKey === recipeKey);
  if (!recipe) {
    return { success: false, error: "recipe_not_found" };
  }

  // Validate ingredients first
  const validation = validateRecipeIngredients(recipe, inventory, quantity);
  if (!validation.valid) {
    return { success: false, error: "insufficient_ingredients" };
  }

  // Check required tool
  if (recipe.requiredToolKey) {
    const hasTool = equippedTools.some(
      (et) => et.toolKey === recipe.requiredToolKey && availableTools.some((t) => t.key === et.toolKey),
    );
    if (!hasTool) {
      return { success: false, error: "missing_tool" };
    }
  }

  // Calculate consumed ingredients
  const ingredientsConsumed = recipe.ingredients.map((ing) => ({
    itemKey: ing.itemKey,
    quantity: ing.quantity * quantity,
  }));

  return {
    success: true,
    outputItemKey: recipe.outputItemKey,
    outputQuantity: recipe.outputQuantity * quantity,
    ingredientsConsumed,
  };
}

// ───────────────────────────── cooldown helpers ─────────────────────────────

/** Get cooldown remaining for display. */
export function getCooldownDisplay(
  lastGatherAt: number | null,
  cooldownSeconds: number,
  toolReduction: number = 0,
  now: number = Date.now(),
): number {
  const reduction = Math.max(0, toolReduction);
  const effectiveCooldown = Math.max(0, cooldownSeconds - reduction);
  const check = checkCooldown(lastGatherAt, effectiveCooldown, now);
  return check.remainingSeconds;
}

// Re-export types for consumers
export type {
  LootEntry,
  LootTable,
  Tool,
  Recipe,
  GatherResult,
  SellResult,
  CraftResult,
  GatheringType,
  RarityTier,
  GatheringSettings,
  EquippedTool,
} from "./schemas.js";
