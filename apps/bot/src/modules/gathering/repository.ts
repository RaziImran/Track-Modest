// §27.5 Gathering games — Prisma repository layer.
import { prisma } from "@modest/db";
import { fishingLoot, miningLoot, foragingLoot, craftingRecipes } from "@modest/game-data";
import type {
  GatheringType,
  GatheringSettings,
  EquippedTool,
  LootTable,
  Tool,
  Recipe,
} from "./schemas.js";
import { DEFAULT_GATHERING_SETTINGS } from "./schemas.js";

// ───────────────────────────── loot tables (loaded from game-data) ─────────────────────────────

/** In-memory cache of loot tables loaded from JSON. */
let lootTablesCache: Map<GatheringType, LootTable> | null = null;
let toolsCache: Tool[] | null = null;
let recipesCache: Recipe[] | null = null;

/** Load loot tables from game-data package. */
export async function loadLootTables(): Promise<Map<GatheringType, LootTable>> {
  if (lootTablesCache) return lootTablesCache;

  const map = new Map<GatheringType, LootTable>();
  map.set("fishing", fishingLoot as unknown as LootTable);
  map.set("mining", miningLoot as unknown as LootTable);
  map.set("foraging", foragingLoot as unknown as LootTable);

  lootTablesCache = map;
  return map;
}

/** Get a specific loot table. */
export async function getLootTable(type: GatheringType): Promise<LootTable | null> {
  const tables = await loadLootTables();
  return tables.get(type) ?? null;
}

/** Load tools from game-data (or guild config overrides). */
export async function loadTools(): Promise<Tool[]> {
  if (toolsCache) return toolsCache;

  // For now, return built-in tools. Later can be extended from guild config.
  toolsCache = [
    // Fishing tools
    {
      key: "basic_fishing_rod",
      name: "Basic Fishing Rod",
      gatheringType: "fishing",
      rarityBoost: 1.1,
      cooldownReduction: 5,
      durability: 50,
      description: "A simple rod. Slightly better chances.",
    },
    {
      key: "good_fishing_rod",
      name: "Good Fishing Rod",
      gatheringType: "fishing",
      rarityBoost: 1.25,
      cooldownReduction: 10,
      durability: 100,
      description: "A quality rod. Better rare chances.",
    },
    {
      key: "master_fishing_rod",
      name: "Master Fishing Rod",
      gatheringType: "fishing",
      rarityBoost: 1.5,
      cooldownReduction: 15,
      durability: 200,
      description: "A masterwork rod. Significantly better rare chances.",
    },
    // Mining tools
    {
      key: "basic_pickaxe",
      name: "Basic Pickaxe",
      gatheringType: "mining",
      rarityBoost: 1.1,
      cooldownReduction: 5,
      durability: 50,
      description: "A simple pickaxe. Slightly better chances.",
    },
    {
      key: "iron_pickaxe",
      name: "Iron Pickaxe",
      gatheringType: "mining",
      rarityBoost: 1.25,
      cooldownReduction: 10,
      durability: 100,
      description: "A sturdy iron pickaxe. Better rare chances.",
    },
    {
      key: "diamond_pickaxe",
      name: "Diamond Pickaxe",
      gatheringType: "mining",
      rarityBoost: 1.5,
      cooldownReduction: 15,
      durability: 200,
      description: "A masterwork diamond pickaxe. Significantly better rare chances.",
    },
    // Foraging tools
    {
      key: "basic_basket",
      name: "Basic Basket",
      gatheringType: "foraging",
      rarityBoost: 1.1,
      cooldownReduction: 5,
      durability: 50,
      description: "A simple basket. Slightly better chances.",
    },
    {
      key: "reinforced_basket",
      name: "Reinforced Basket",
      gatheringType: "foraging",
      rarityBoost: 1.25,
      cooldownReduction: 10,
      durability: 100,
      description: "A sturdy basket. Better rare chances.",
    },
    {
      key: "enchanted_basket",
      name: "Enchanted Basket",
      gatheringType: "foraging",
      rarityBoost: 1.5,
      cooldownReduction: 15,
      durability: 200,
      description: "A magical basket. Significantly better rare chances.",
    },
  ];

  return toolsCache;
}

/** Load recipes from game-data. */
export async function loadRecipes(): Promise<Recipe[]> {
  if (recipesCache) return recipesCache;

  recipesCache = ((craftingRecipes as { recipes?: Recipe[] }).recipes ?? []) as Recipe[];

  return recipesCache;
}

// ───────────────────────────── cooldown persistence ─────────────────────────────

/** Get user's last gather timestamp for a gathering type. */
export async function getLastGatherAt(
  guildId: string,
  userId: string,
  gatheringType: GatheringType,
): Promise<number | null> {
  const row = await prisma.gatherCooldown.findUnique({
    where: {
      guildId_userId_gatheringType: { guildId, userId, gatheringType },
    },
    select: { lastGatherAt: true },
  });
  return row ? Number(row.lastGatherAt) : null;
}

/** Update user's last gather timestamp. */
export async function setLastGatherAt(
  guildId: string,
  userId: string,
  gatheringType: GatheringType,
  timestamp: number,
): Promise<void> {
  await prisma.gatherCooldown.upsert({
    where: {
      guildId_userId_gatheringType: { guildId, userId, gatheringType },
    },
    update: { lastGatherAt: BigInt(timestamp) },
    create: { guildId, userId, gatheringType, lastGatherAt: BigInt(timestamp) },
  });
}

// ───────────────────────────── equipped tools persistence ─────────────────────────────

/** Get user's equipped tools. */
export async function getEquippedTools(guildId: string, userId: string): Promise<EquippedTool[]> {
  const rows = await prisma.equippedTool.findMany({
    where: { guildId, userId },
  });
  return rows.map((row) => ({
    gatheringType: row.gatheringType as GatheringType,
    toolKey: row.toolKey,
    durabilityRemaining: row.durabilityRemaining,
  }));
}

/** Equip a tool for a gathering type. */
export async function equipTool(
  guildId: string,
  userId: string,
  gatheringType: GatheringType,
  toolKey: string,
  durability: number | null,
): Promise<void> {
  await prisma.equippedTool.upsert({
    where: {
      guildId_userId_gatheringType: { guildId, userId, gatheringType },
    },
    update: { toolKey, durabilityRemaining: durability },
    create: { guildId, userId, gatheringType, toolKey, durabilityRemaining: durability },
  });
}

/** Update tool durability after use. */
export async function updateToolDurability(
  guildId: string,
  userId: string,
  gatheringType: GatheringType,
  newDurability: number | null,
): Promise<void> {
  if (newDurability === null) return; // infinite durability

  if (newDurability <= 0) {
    // Tool broke - unequip
    await prisma.equippedTool.delete({
      where: { guildId_userId_gatheringType: { guildId, userId, gatheringType } },
    }).catch(() => null);
  } else {
    await prisma.equippedTool.update({
      where: { guildId_userId_gatheringType: { guildId, userId, gatheringType } },
      data: { durabilityRemaining: newDurability },
    });
  }
}

// ───────────────────────────── guild settings ─────────────────────────────

/** Get gathering settings for a guild. */
export async function getGatheringSettings(guildId: string): Promise<GatheringSettings> {
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });
  if (!config?.overrides) return DEFAULT_GATHERING_SETTINGS;

  const raw = (config.overrides as Record<string, unknown>)["gathering.settings"];
  if (!raw || typeof raw !== "string") return DEFAULT_GATHERING_SETTINGS;

  try {
    const parsed = JSON.parse(raw) as Partial<GatheringSettings>;
    return { ...DEFAULT_GATHERING_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_GATHERING_SETTINGS;
  }
}

/** Update gathering settings for a guild. */
export async function setGatheringSettings(
  guildId: string,
  settings: Partial<GatheringSettings>,
): Promise<void> {
  const current = await getGatheringSettings(guildId);
  const merged = { ...current, ...settings };

  const existingConfig = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });
  const existingOverrides = (existingConfig?.overrides as Record<string, unknown>) ?? {};

  await prisma.guildConfig.upsert({
    where: { guildId },
    update: {
      overrides: {
        ...existingOverrides,
        "gathering.settings": JSON.stringify(merged),
      },
    },
    create: {
      guildId,
      overrides: { "gathering.settings": JSON.stringify(merged) },
    },
  });
}

// ───────────────────────────── inventory (delegate to economy) ─────────────────────────────

/** Get user's inventory items. */
export async function getInventoryItems(guildId: string, userId: string): Promise<Array<{ itemKey: string; quantity: number }>> {
  const rows = await prisma.inventoryItem.findMany({
    where: { guildId, userId },
    select: { itemKey: true, quantity: true },
  });
  return rows.map((r) => ({ itemKey: r.itemKey, quantity: r.quantity }));
}

/** Add item to inventory. */
export async function addInventoryItem(
  guildId: string,
  userId: string,
  itemKey: string,
  quantity: number,
): Promise<void> {
  await prisma.inventoryItem.upsert({
    where: { guildId_userId_itemKey: { guildId, userId, itemKey } },
    update: { quantity: { increment: quantity } },
    create: { guildId, userId, itemKey, quantity },
  });
}

/** Remove item from inventory. Returns false if not enough quantity. */
export async function removeInventoryItem(
  guildId: string,
  userId: string,
  itemKey: string,
  quantity: number,
): Promise<boolean> {
  const row = await prisma.inventoryItem.findUnique({
    where: { guildId_userId_itemKey: { guildId, userId, itemKey } },
  });
  if (!row || row.quantity < quantity) return false;

  if (row.quantity === quantity) {
    await prisma.inventoryItem.delete({
      where: { guildId_userId_itemKey: { guildId, userId, itemKey } },
    });
  } else {
    await prisma.inventoryItem.update({
      where: { guildId_userId_itemKey: { guildId, userId, itemKey } },
      data: { quantity: row.quantity - quantity },
    });
  }
  return true;
}

// ───────────────────────────── item base value lookup ─────────────────────────────

/** Get base value for an item key by searching all loot tables. */
export async function getItemBaseValue(itemKey: string): Promise<number | null> {
  const tables = await loadLootTables();
  for (const table of tables.values()) {
    const entry = table.entries.find((e) => e.itemKey === itemKey);
    if (entry) return entry.baseValue;
  }
  return null;
}

// ───────────────────────────── repository class for service deps ─────────────────────────────

export interface GatheringRepositoryDeps {
  getLastGatherAt: (guildId: string, userId: string, gatheringType: GatheringType) => Promise<number | null>;
  setLastGatherAt: (guildId: string, userId: string, gatheringType: GatheringType, timestamp: number) => Promise<void>;
  getEquippedTools: (guildId: string, userId: string) => Promise<EquippedTool[]>;
  equipTool: (guildId: string, userId: string, gatheringType: GatheringType, toolKey: string, durability: number | null) => Promise<void>;
  updateToolDurability: (guildId: string, userId: string, gatheringType: GatheringType, newDurability: number | null) => Promise<void>;
  getGatheringSettings: (guildId: string) => Promise<GatheringSettings>;
  setGatheringSettings: (guildId: string, settings: Partial<GatheringSettings>) => Promise<void>;
  getInventoryItems: (guildId: string, userId: string) => Promise<Array<{ itemKey: string; quantity: number }>>;
  addInventoryItem: (guildId: string, userId: string, itemKey: string, quantity: number) => Promise<void>;
  removeInventoryItem: (guildId: string, userId: string, itemKey: string, quantity: number) => Promise<boolean>;
  getItemBaseValue: (itemKey: string) => Promise<number | null>;
  getLootTable: (type: GatheringType) => Promise<LootTable | null>;
  getTools: () => Promise<Tool[]>;
  getRecipes: () => Promise<Recipe[]>;
}

export class GatheringRepository {
  async getLastGatherAt(guildId: string, userId: string, gatheringType: GatheringType): Promise<number | null> {
    return getLastGatherAt(guildId, userId, gatheringType);
  }

  async setLastGatherAt(guildId: string, userId: string, gatheringType: GatheringType, timestamp: number): Promise<void> {
    return setLastGatherAt(guildId, userId, gatheringType, timestamp);
  }

  async getEquippedTools(guildId: string, userId: string): Promise<EquippedTool[]> {
    return getEquippedTools(guildId, userId);
  }

  async equipTool(
    guildId: string,
    userId: string,
    gatheringType: GatheringType,
    toolKey: string,
    durability: number | null,
  ): Promise<void> {
    return equipTool(guildId, userId, gatheringType, toolKey, durability);
  }

  async updateToolDurability(
    guildId: string,
    userId: string,
    gatheringType: GatheringType,
    newDurability: number | null,
  ): Promise<void> {
    return updateToolDurability(guildId, userId, gatheringType, newDurability);
  }

  async getGatheringSettings(guildId: string): Promise<GatheringSettings> {
    return getGatheringSettings(guildId);
  }

  async setGatheringSettings(guildId: string, settings: Partial<GatheringSettings>): Promise<void> {
    return setGatheringSettings(guildId, settings);
  }

  async getInventoryItems(guildId: string, userId: string): Promise<Array<{ itemKey: string; quantity: number }>> {
    return getInventoryItems(guildId, userId);
  }

  async addInventoryItem(guildId: string, userId: string, itemKey: string, quantity: number): Promise<void> {
    return addInventoryItem(guildId, userId, itemKey, quantity);
  }

  async removeInventoryItem(guildId: string, userId: string, itemKey: string, quantity: number): Promise<boolean> {
    return removeInventoryItem(guildId, userId, itemKey, quantity);
  }

  async getItemBaseValue(itemKey: string): Promise<number | null> {
    return getItemBaseValue(itemKey);
  }

  async getLootTable(type: GatheringType): Promise<LootTable | null> {
    return getLootTable(type);
  }

  async getTools(): Promise<Tool[]> {
    return loadTools();
  }

  async getRecipes(): Promise<Recipe[]> {
    return loadRecipes();
  }

  /** Create service deps from repository instance. */
  static createServiceDeps(repo: GatheringRepository): GatheringRepositoryDeps {
    return {
      getLastGatherAt: (guildId, userId, gatheringType) => repo.getLastGatherAt(guildId, userId, gatheringType),
      setLastGatherAt: (guildId, userId, gatheringType, timestamp) => repo.setLastGatherAt(guildId, userId, gatheringType, timestamp),
      getEquippedTools: (guildId, userId) => repo.getEquippedTools(guildId, userId),
      equipTool: (guildId, userId, gatheringType, toolKey, durability) => repo.equipTool(guildId, userId, gatheringType, toolKey, durability),
      updateToolDurability: (guildId, userId, gatheringType, newDurability) => repo.updateToolDurability(guildId, userId, gatheringType, newDurability),
      getGatheringSettings: (guildId) => repo.getGatheringSettings(guildId),
      setGatheringSettings: (guildId, settings) => repo.setGatheringSettings(guildId, settings),
      getInventoryItems: (guildId, userId) => repo.getInventoryItems(guildId, userId),
      addInventoryItem: (guildId, userId, itemKey, quantity) => repo.addInventoryItem(guildId, userId, itemKey, quantity),
      removeInventoryItem: (guildId, userId, itemKey, quantity) => repo.removeInventoryItem(guildId, userId, itemKey, quantity),
      getItemBaseValue: (itemKey) => repo.getItemBaseValue(itemKey),
      getLootTable: (type) => repo.getLootTable(type),
      getTools: () => repo.getTools(),
      getRecipes: () => repo.getRecipes(),
    };
  }
}

export const gatheringRepository = new GatheringRepository();
