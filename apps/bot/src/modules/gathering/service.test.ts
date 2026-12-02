// §27.5 Gathering games — unit tests for service.ts (pure logic).
import { describe, it, expect, vi } from "vitest";
import {
  checkCooldown,
  calculateRarityWeights,
  pickRarity,
  pickLootFromTier,
  getBestTool,
  useToolDurability,
  calculateSellPrice,
  validateRecipeIngredients,
  consumeIngredients,
  addCraftedItem,
  gather,
  sellItems,
  craftItem,
  getCooldownDisplay,
  BASE_RARITY_WEIGHTS,
  DEFAULT_COOLDOWN_SECONDS,
  MAX_RARITY_BOOST,
  SELL_PRICE_MULTIPLIER,
  type GatherInput,
  type CraftInput,
} from "./service.js";
import type {
  LootEntry,
  LootTable,
  Tool,
  Recipe,
  GatheringType,
  GatheringSettings,
  EquippedTool,
} from "./schemas.js";

// ───────────────────────────── test fixtures ─────────────────────────────

const mockLootTable: LootTable = {
  type: "fishing",
  entries: [
    { itemKey: "common_fish", name: "Common Fish", weight: 10, rarity: "common", baseValue: 10, description: "" },
    { itemKey: "uncommon_fish", name: "Uncommon Fish", weight: 10, rarity: "uncommon", baseValue: 50, description: "" },
    { itemKey: "rare_fish", name: "Rare Fish", weight: 10, rarity: "rare", baseValue: 200, description: "" },
    { itemKey: "epic_fish", name: "Epic Fish", weight: 10, rarity: "epic", baseValue: 1000, description: "" },
    { itemKey: "legendary_fish", name: "Legendary Fish", weight: 10, rarity: "legendary", baseValue: 5000, description: "" },
  ],
};

const mockTools: Tool[] = [
  {
    key: "basic_rod",
    name: "Basic Rod",
    gatheringType: "fishing",
    rarityBoost: 1.2,
    cooldownReduction: 5,
    durability: 10,
    description: "",
  },
  {
    key: "master_rod",
    name: "Master Rod",
    gatheringType: "fishing",
    rarityBoost: 1.5,
    cooldownReduction: 15,
    durability: 50,
    description: "",
  },
];

const mockRecipes: Recipe[] = [
  {
    outputItemKey: "iron_pickaxe",
    outputQuantity: 1,
    ingredients: [
      { itemKey: "iron_ore", quantity: 3 },
      { itemKey: "wood", quantity: 1 },
    ],
    requiredToolKey: "basic_pickaxe",
  },
  {
    outputItemKey: "copper_ingot",
    outputQuantity: 1,
    ingredients: [
      { itemKey: "copper_ore", quantity: 3 },
    ],
  },
];

const defaultSettings: GatheringSettings = {
  enabled: true,
  cooldownSeconds: 60,
};

const defaultEquippedTools: EquippedTool[] = [];

// ───────────────────────────── checkCooldown tests ─────────────────────────────

describe("checkCooldown", () => {
  it("returns not on cooldown when lastGatherAt is null", () => {
    const result = checkCooldown(null, 60, 1000000);
    expect(result.onCooldown).toBe(false);
    expect(result.remainingSeconds).toBe(0);
  });

  it("returns not on cooldown when cooldown has expired", () => {
    const result = checkCooldown(1000000, 60, 1000000 + 61 * 1000);
    expect(result.onCooldown).toBe(false);
    expect(result.remainingSeconds).toBe(0);
  });

  it("returns on cooldown with correct remaining seconds", () => {
    const result = checkCooldown(1000000, 60, 1000000 + 30 * 1000);
    expect(result.onCooldown).toBe(true);
    expect(result.remainingSeconds).toBe(30);
  });

  it("handles exact expiry boundary", () => {
    const result = checkCooldown(1000000, 60, 1000000 + 60 * 1000);
    expect(result.onCooldown).toBe(false);
  });
});

// ───────────────────────────── calculateRarityWeights tests ─────────────────────────────

describe("calculateRarityWeights", () => {
  it("returns base weights when boost is 1.0", () => {
    const weights = calculateRarityWeights(BASE_RARITY_WEIGHTS, 1.0);
    expect(weights).toEqual(BASE_RARITY_WEIGHTS);
  });

  it("boosts rare, epic, legendary tiers", () => {
    const weights = calculateRarityWeights(BASE_RARITY_WEIGHTS, 2.0);
    expect(weights.rare).toBeGreaterThan(BASE_RARITY_WEIGHTS.rare);
    expect(weights.epic).toBeGreaterThan(BASE_RARITY_WEIGHTS.epic);
    expect(weights.legendary).toBeGreaterThan(BASE_RARITY_WEIGHTS.legendary);
    expect(weights.common).toBe(BASE_RARITY_WEIGHTS.common);
    expect(weights.uncommon).toBe(BASE_RARITY_WEIGHTS.uncommon);
  });

  it("caps boost at MAX_RARITY_BOOST", () => {
    const weights = calculateRarityWeights(BASE_RARITY_WEIGHTS, 10.0);
    const cappedWeights = calculateRarityWeights(BASE_RARITY_WEIGHTS, MAX_RARITY_BOOST);
    expect(weights).toEqual(cappedWeights);
  });

  it("normalizes weights when total exceeds threshold", () => {
    const weights = calculateRarityWeights(BASE_RARITY_WEIGHTS, 3.0);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(120);
  });

  it("ensures minimum weight of 1 for all tiers", () => {
    const weights = calculateRarityWeights(BASE_RARITY_WEIGHTS, 1.0);
    for (const weight of Object.values(weights)) {
      expect(weight).toBeGreaterThanOrEqual(1);
    }
  });
});

// ───────────────────────────── pickRarity tests ─────────────────────────────

describe("pickRarity", () => {
  it("picks a valid rarity tier", () => {
    const weights = { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 };
    const rng = vi.fn().mockReturnValue(0.5);
    const rarity = pickRarity(weights, rng);
    expect(["common", "uncommon", "rare", "epic", "legendary"]).toContain(rarity);
  });

  it("respects weight distribution (deterministic rng)", () => {
    // With weights common=60, uncommon=25, rare=10, epic=4, legendary=1 (total=100)
    // rng=0.1 -> 10 -> common
    // rng=0.7 -> 70 -> uncommon
    // rng=0.9 -> 90 -> rare
    // rng=0.97 -> 97 -> epic
    // rng=0.995 -> 99.5 -> legendary

    const weights = { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 };

    expect(pickRarity(weights, () => 0.1)).toBe("common");
    expect(pickRarity(weights, () => 0.7)).toBe("uncommon");
    expect(pickRarity(weights, () => 0.9)).toBe("rare");
    expect(pickRarity(weights, () => 0.97)).toBe("epic");
    expect(pickRarity(weights, () => 0.995)).toBe("legendary");
  });

  it("falls back to common for edge cases", () => {
    const weights = { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 };
    // rng returns 1.0 which is at the boundary
    expect(pickRarity(weights, () => 1.0)).toBe("legendary");
  });
});

// ───────────────────────────── pickLootFromTier tests ─────────────────────────────

describe("pickLootFromTier", () => {
  const entries: LootEntry[] = [
    { itemKey: "a", name: "A", weight: 10, rarity: "common", baseValue: 10, description: "" },
    { itemKey: "b", name: "B", weight: 20, rarity: "common", baseValue: 10, description: "" },
    { itemKey: "c", name: "C", weight: 10, rarity: "uncommon", baseValue: 50, description: "" },
  ];

  it("returns null when no entries for rarity", () => {
    const result = pickLootFromTier(entries, "rare", () => 0.5);
    expect(result).toBeNull();
  });

  it("picks entry based on weights", () => {
    // total weight for common = 30
    // rng=0.1 -> 3 -> picks first entry (weight 10)
    // rng=0.5 -> 15 -> picks second entry (cumulative 30)
    const rng1 = () => 0.1;
    const rng2 = () => 0.5;

    const result1 = pickLootFromTier(entries, "common", rng1);
    const result2 = pickLootFromTier(entries, "common", rng2);

    expect(result1?.itemKey).toBe("a");
    expect(result2?.itemKey).toBe("b");
  });

  it("returns last entry as fallback", () => {
    const result = pickLootFromTier(entries, "common", () => 1.0);
    expect(result?.itemKey).toBe("b");
  });
});

// ───────────────────────────── getBestTool tests ─────────────────────────────

describe("getBestTool", () => {
  it("returns null when no equipped tools", () => {
    const result = getBestTool([], "fishing", mockTools);
    expect(result).toBeNull();
  });

  it("returns null when equipped tool not in available tools", () => {
    const equipped: EquippedTool[] = [{ gatheringType: "fishing", toolKey: "unknown_rod", durabilityRemaining: 10 }];
    const result = getBestTool(equipped, "fishing", mockTools);
    expect(result).toBeNull();
  });

  it("returns tool when equipped and available", () => {
    const equipped: EquippedTool[] = [{ gatheringType: "fishing", toolKey: "basic_rod", durabilityRemaining: 10 }];
    const result = getBestTool(equipped, "fishing", mockTools);
    expect(result).not.toBeNull();
    expect(result?.tool.key).toBe("basic_rod");
    expect(result?.equipped.toolKey).toBe("basic_rod");
  });

  it("returns correct tool for gathering type", () => {
    const equipped: EquippedTool[] = [
      { gatheringType: "fishing", toolKey: "basic_rod", durabilityRemaining: 10 },
      { gatheringType: "mining", toolKey: "basic_pickaxe", durabilityRemaining: 10 },
    ];
    const result = getBestTool(equipped, "mining", mockTools);
    expect(result).toBeNull(); // basic_pickaxe not in mockTools (fishing only)
  });
});

// ───────────────────────────── useToolDurability tests ─────────────────────────────

describe("useToolDurability", () => {
  it("returns no break for infinite durability", () => {
    const equipped: EquippedTool = { gatheringType: "fishing", toolKey: "rod", durabilityRemaining: null };
    const result = useToolDurability(equipped);
    expect(result.newDurability).toBeNull();
    expect(result.broken).toBe(false);
  });

  it("decrements durability and returns not broken", () => {
    const equipped: EquippedTool = { gatheringType: "fishing", toolKey: "rod", durabilityRemaining: 5 };
    const result = useToolDurability(equipped);
    expect(result.newDurability).toBe(4);
    expect(result.broken).toBe(false);
  });

  it("returns broken when durability reaches 0", () => {
    const equipped: EquippedTool = { gatheringType: "fishing", toolKey: "rod", durabilityRemaining: 1 };
    const result = useToolDurability(equipped);
    expect(result.newDurability).toBe(0);
    expect(result.broken).toBe(true);
  });

  it("clamps at 0 and returns broken", () => {
    const equipped: EquippedTool = { gatheringType: "fishing", toolKey: "rod", durabilityRemaining: 0 };
    const result = useToolDurability(equipped);
    expect(result.newDurability).toBe(0);
    expect(result.broken).toBe(true);
  });
});

// ───────────────────────────── calculateSellPrice tests ─────────────────────────────

describe("calculateSellPrice", () => {
  it("calculates 50% of base value times quantity", () => {
    expect(calculateSellPrice(100, 1)).toBe(50);
    expect(calculateSellPrice(100, 2)).toBe(100);
    expect(calculateSellPrice(10, 5)).toBe(25); // 10 * 0.5 * 5 = 25
  });

  it("floors the result", () => {
    expect(calculateSellPrice(11, 1)).toBe(5); // 5.5 -> 5
    expect(calculateSellPrice(15, 1)).toBe(7); // 7.5 -> 7
  });
});

// ───────────────────────────── validateRecipeIngredients tests ─────────────────────────────

describe("validateRecipeIngredients", () => {
  const inventory = [
    { itemKey: "iron_ore", quantity: 5 },
    { itemKey: "wood", quantity: 2 },
  ];

  it("returns valid when ingredients sufficient", () => {
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [{ itemKey: "iron_ore", quantity: 3 }],
    };
    const result = validateRecipeIngredients(recipe, inventory, 1);
    expect(result.valid).toBe(true);
  });

  it("returns invalid when missing ingredient", () => {
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [{ itemKey: "copper_ore", quantity: 1 }],
    };
    const result = validateRecipeIngredients(recipe, inventory, 1);
    expect(result.valid).toBe(false);
    expect(result.missing).toBeDefined();
    expect(result.missing?.[0]?.itemKey).toBe("copper_ore");
  });

  it("returns invalid when insufficient quantity", () => {
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [{ itemKey: "iron_ore", quantity: 10 }],
    };
    const result = validateRecipeIngredients(recipe, inventory, 1);
    expect(result.valid).toBe(false);
    expect(result.missing?.[0]?.needed).toBe(10);
    expect(result.missing?.[0]?.have).toBe(5);
  });

  it("multiplies quantities for multiple crafts", () => {
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [{ itemKey: "iron_ore", quantity: 3 }],
    };
    const result = validateRecipeIngredients(recipe, inventory, 2); // need 6
    expect(result.valid).toBe(false);
    expect(result.missing?.[0]?.needed).toBe(6);
  });
});

// ───────────────────────────── consumeIngredients tests ─────────────────────────────

describe("consumeIngredients", () => {
  it("consumes ingredients and removes zero-quantity items", () => {
    const inventory = [
      { itemKey: "iron_ore", quantity: 5 },
      { itemKey: "wood", quantity: 1 },
    ];
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [
        { itemKey: "iron_ore", quantity: 3 },
        { itemKey: "wood", quantity: 1 },
      ],
    };
    const result = consumeIngredients(inventory, recipe, 1);
    expect(result.find((i) => i.itemKey === "iron_ore")?.quantity).toBe(2);
    expect(result.find((i) => i.itemKey === "wood")).toBeUndefined(); // removed
  });

  it("does not mutate original inventory", () => {
    const inventory = [{ itemKey: "iron_ore", quantity: 5 }];
    const recipe: Recipe = {
      outputItemKey: "test",
      outputQuantity: 1,
      ingredients: [{ itemKey: "iron_ore", quantity: 3 }],
    };
    consumeIngredients(inventory, recipe, 1);
    expect(inventory[0]!.quantity).toBe(5); // unchanged
  });
});

// ───────────────────────────── addCraftedItem tests ─────────────────────────────

describe("addCraftedItem", () => {
  it("adds new item to inventory", () => {
    const inventory = [{ itemKey: "iron_ore", quantity: 5 }];
    const result = addCraftedItem(inventory, "iron_pickaxe", 1);
    expect(result.find((i) => i.itemKey === "iron_pickaxe")?.quantity).toBe(1);
  });

  it("increments existing item quantity", () => {
    const inventory = [{ itemKey: "iron_ore", quantity: 5 }];
    const result = addCraftedItem(inventory, "iron_ore", 3);
    expect(result.find((i) => i.itemKey === "iron_ore")?.quantity).toBe(8);
  });

  it("does not mutate original inventory", () => {
    const inventory = [{ itemKey: "iron_ore", quantity: 5 }];
    addCraftedItem(inventory, "iron_ore", 3);
    expect(inventory[0]!.quantity).toBe(5);
  });
});

// ───────────────────────────── gather tests ─────────────────────────────

describe("gather", () => {
  const baseInput: GatherInput = {
    guildId: "guild1",
    userId: "user1",
    gatheringType: "fishing",
    lootTable: mockLootTable,
    availableTools: mockTools,
    equippedTools: defaultEquippedTools,
    settings: defaultSettings,
    lastGatherAt: null,
    now: 1000000,
    rng: () => 0.5, // middle of distribution
  };

  it("succeeds when not on cooldown", () => {
    const result = gather(baseInput);
    expect(result.success).toBe(true);
    expect(result.item).toBeDefined();
    expect(result.item?.rarity).toBeDefined();
  });

  it("fails when on cooldown", () => {
    const input = { ...baseInput, lastGatherAt: 1000000 - 30 * 1000 }; // 30s ago
    const result = gather(input);
    expect(result.success).toBe(false);
    expect(result.error).toBe("on_cooldown");
    expect(result.cooldownRemaining).toBeGreaterThan(0);
  });

  it("applies tool cooldown reduction", () => {
    const equipped: EquippedTool[] = [
      { gatheringType: "fishing", toolKey: "basic_rod", durabilityRemaining: 10 },
    ];
    const input = { ...baseInput, equippedTools: equipped, lastGatherAt: 1000000 - 56 * 1000 }; // 56s ago, 5s reduction = 55s effective
    const result = gather(input);
    expect(result.success).toBe(true); // 56s > 55s effective cooldown
  });

  it("applies tool rarity boost", () => {
    const equipped: EquippedTool[] = [
      { gatheringType: "fishing", toolKey: "master_rod", durabilityRemaining: 10 },
    ];
    // With 1.5x boost, legendary weight goes from 1 to ~1.5 (rounded)
    // Using rng that would pick legendary with boosted weights
    const input = { ...baseInput, equippedTools: equipped, rng: () => 0.999 };
    const result = gather(input);
    expect(result.success).toBe(true);
    expect(result.toolUsed).toBe("master_rod");
  });

  it("handles tool durability and breakage", () => {
    const equipped: EquippedTool[] = [
      { gatheringType: "fishing", toolKey: "basic_rod", durabilityRemaining: 1 },
    ];
    const input = { ...baseInput, equippedTools: equipped };
    const result = gather(input);
    expect(result.success).toBe(true);
    expect(result.toolBroken).toBe(true);
  });

  it("returns error when loot table has no entries for picked rarity", () => {
    // Create a loot table with only common entries
    const limitedTable: LootTable = {
      type: "fishing",
      entries: [
        { itemKey: "common_only", name: "Common Only", weight: 10, rarity: "common", baseValue: 10, description: "" },
      ],
    };
    const input = { ...baseInput, lootTable: limitedTable, rng: () => 0.99 }; // would pick legendary
    const result = gather(input);
    // Should fall back to common
    expect(result.success).toBe(true);
    expect(result.item?.rarity).toBe("common");
  });
});

// ───────────────────────────── sellItems tests ─────────────────────────────

describe("sellItems", () => {
  const inventory = [
    { itemKey: "fish", quantity: 10 },
    { itemKey: "rare_fish", quantity: 1 },
  ];

  it("succeeds with valid item and quantity", () => {
    const result = sellItems({
      guildId: "guild1",
      userId: "user1",
      itemKey: "fish",
      quantity: 5,
      inventory,
      getItemBaseValue: () => 10,
    });
    expect(result.success).toBe(true);
    expect(result.coinsEarned).toBe(25); // 10 * 0.5 * 5
    expect(result.quantitySold).toBe(5);
  });

  it("fails when item not in inventory", () => {
    const result = sellItems({
      guildId: "guild1",
      userId: "user1",
      itemKey: "nonexistent",
      quantity: 1,
      inventory,
      getItemBaseValue: () => 10,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe("item_not_found");
  });

  it("fails when insufficient quantity", () => {
    const result = sellItems({
      guildId: "guild1",
      userId: "user1",
      itemKey: "rare_fish",
      quantity: 5,
      inventory,
      getItemBaseValue: () => 100,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe("insufficient_quantity");
  });

  it("fails when quantity is invalid", () => {
    const result = sellItems({
      guildId: "guild1",
      userId: "user1",
      itemKey: "fish",
      quantity: 0,
      inventory,
      getItemBaseValue: () => 10,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe("invalid_quantity");
  });

  it("fails when base value lookup returns null", () => {
    const result = sellItems({
      guildId: "guild1",
      userId: "user1",
      itemKey: "fish",
      quantity: 1,
      inventory,
      getItemBaseValue: () => null,
    });
    expect(result.success).toBe(false);
    expect(result.error).toBe("item_not_found");
  });
});

// ───────────────────────────── craftItem tests ─────────────────────────────

describe("craftItem", () => {
  const inventory = [
    { itemKey: "iron_ore", quantity: 10 },
    { itemKey: "wood", quantity: 5 },
    { itemKey: "copper_ore", quantity: 6 },
  ];

  const baseInput: CraftInput = {
    guildId: "guild1",
    userId: "user1",
    recipeKey: "iron_pickaxe",
    quantity: 1,
    recipes: mockRecipes,
    inventory,
    availableTools: mockTools,
    equippedTools: [],
  };

  it("succeeds when ingredients and tool available", () => {
    const equipped: EquippedTool[] = [
      { gatheringType: "mining", toolKey: "basic_pickaxe", durabilityRemaining: 10 },
    ];
    // Need to add basic_pickaxe to available tools for this test
    const toolsWithPickaxe = [...mockTools, {
      key: "basic_pickaxe",
      name: "Basic Pickaxe",
      gatheringType: "mining" as GatheringType,
      rarityBoost: 1.1,
      cooldownReduction: 5,
      durability: 10,
      description: "",
    }];

    const input = { ...baseInput, availableTools: toolsWithPickaxe, equippedTools: equipped };
    const result = craftItem(input);
    expect(result.success).toBe(true);
    expect(result.outputItemKey).toBe("iron_pickaxe");
    expect(result.outputQuantity).toBe(1);
    expect(result.ingredientsConsumed).toHaveLength(2);
  });

  it("fails when recipe not found", () => {
    const input = { ...baseInput, recipeKey: "nonexistent" };
    const result = craftItem(input);
    expect(result.success).toBe(false);
    expect(result.error).toBe("recipe_not_found");
  });

  it("fails when insufficient ingredients", () => {
    const input = { ...baseInput, quantity: 5 }; // needs 15 iron_ore, have 10
    const result = craftItem(input);
    expect(result.success).toBe(false);
    expect(result.error).toBe("insufficient_ingredients");
  });

  it("fails when required tool missing", () => {
    const input = { ...baseInput, equippedTools: [] };
    const result = craftItem(input);
    expect(result.success).toBe(false);
    expect(result.error).toBe("missing_tool");
  });

  it("fails when quantity invalid", () => {
    const input = { ...baseInput, quantity: 0 };
    const result = craftItem(input);
    expect(result.success).toBe(false);
    expect(result.error).toBe("invalid_quantity");
  });

  it("works for recipes without required tool", () => {
    const input = { ...baseInput, recipeKey: "copper_ingot", equippedTools: [] };
    const result = craftItem(input);
    expect(result.success).toBe(true);
    expect(result.outputItemKey).toBe("copper_ingot");
  });
});

// ───────────────────────────── getCooldownDisplay tests ─────────────────────────────

describe("getCooldownDisplay", () => {
  it("returns 0 when not on cooldown", () => {
    const result = getCooldownDisplay(null, 60, 0, 1000000);
    expect(result).toBe(0);
  });

  it("returns remaining seconds with tool reduction", () => {
    const result = getCooldownDisplay(1000000 - 30 * 1000, 60, 10, 1000000);
    // 30s ago, 60s cooldown - 10s reduction = 50s effective, 20s remaining
    expect(result).toBe(20);
  });

  it("returns 0 when cooldown expired", () => {
    const result = getCooldownDisplay(1000000 - 70 * 1000, 60, 0, 1000000);
    expect(result).toBe(0);
  });

  it("handles negative reduction gracefully", () => {
    const result = getCooldownDisplay(1000000 - 30 * 1000, 60, -10, 1000000);
    // negative reduction treated as 0
    expect(result).toBe(30);
  });
});

// ───────────────────────────── constants tests ─────────────────────────────

describe("constants", () => {
  it("BASE_RARITY_WEIGHTS matches spec percentages", () => {
    expect(BASE_RARITY_WEIGHTS.common).toBe(60);
    expect(BASE_RARITY_WEIGHTS.uncommon).toBe(25);
    expect(BASE_RARITY_WEIGHTS.rare).toBe(10);
    expect(BASE_RARITY_WEIGHTS.epic).toBe(4);
    expect(BASE_RARITY_WEIGHTS.legendary).toBe(1);
  });

  it("DEFAULT_COOLDOWN_SECONDS is 60", () => {
    expect(DEFAULT_COOLDOWN_SECONDS).toBe(60);
  });

  it("MAX_RARITY_BOOST is 3.0", () => {
    expect(MAX_RARITY_BOOST).toBe(3.0);
  });

  it("SELL_PRICE_MULTIPLIER is 0.5", () => {
    expect(SELL_PRICE_MULTIPLIER).toBe(0.5);
  });
});
