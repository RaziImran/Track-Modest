// §27.5 Gathering games — /fish, /mine, /forage, /sell, /craft slash commands.
import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type AutocompleteInteraction,
  EmbedBuilder,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { gatheringRepository } from "../repository.js";
import {
  gather,
  sellItems,
  craftItem,
  type GatherInput,
  type GatheringType,
  type RarityTier,
  GATHERING_CUSTOM_ID_FAMILY,
} from "../service.js";
import { economyRepository, EconomyRepository } from "../../economy/repository.js";
import { addCoins } from "../../economy/service.js";
import { client } from "../../../client.js";
import { Events } from "discord.js";
import { COLORS } from "../../../core/reply.js";

// ───────────────────────────── command definitions ─────────────────────────────

const gatheringTypes: GatheringType[] = ["fishing", "mining", "foraging"];

const emojiForType: Record<GatheringType, string> = {
  fishing: "🎣",
  mining: "⛏️",
  foraging: "🌿",
};

const colorForRarity: Record<RarityTier, number> = {
  common: 0x9e9e9e,      // grey
  uncommon: 0x4caf50,    // green
  rare: 0x2196f3,        // blue
  epic: 0x9c27b0,        // purple
  legendary: 0xff9800,   // orange,
};

// ───────────────────────────── /fish, /mine, /forage (subcommands of /gather) ─────────────────────────────

export const gatherCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("gather")
      .setDescription("Gathering: fish, mine, or forage for resources")
      .setDescriptionLocalizations(localizationsFor("gather"))
      .setDefaultMemberPermissions(0n);
    for (const type of gatheringTypes) {
      b.addSubcommand((sub) =>
        sub.setName(type).setDescription(`${emojiForType[type]} Go ${type}`)
      );
    }
    return b;
  })(),
  module: "games",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const { t } = ctx;
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const sub = interaction.options.getSubcommand() as GatheringType;

    if (!gatheringTypes.includes(sub)) {
      await ctx.error(t("gather.invalidType"));
      return;
    }

    const guildId = interaction.guildId!;
    const userId = interaction.user.id;

    // Check if gathering is enabled
    const settings = await gatheringRepository.getGatheringSettings(guildId);
    if (!settings.enabled) {
      await ctx.error(t("gather.disabled"));
      return;
    }

    // Load data
    const [lootTable, tools, equippedTools, lastGatherAt] = await Promise.all([
      gatheringRepository.getLootTable(sub),
      gatheringRepository.getTools(),
      gatheringRepository.getEquippedTools(guildId, userId),
      gatheringRepository.getLastGatherAt(guildId, userId, sub),
    ]);

    if (!lootTable) {
      await ctx.error(t("gather.noLootTable", { type: sub }));
      return;
    }

    // Perform gather
    const input: GatherInput = {
      guildId,
      userId,
      gatheringType: sub,
      lootTable,
      availableTools: tools,
      equippedTools,
      settings,
      lastGatherAt,
    };

    const result = gather(input);

    if (!result.success) {
      if (result.error === "on_cooldown") {
        await ctx.error(t("gather.onCooldown", { seconds: result.cooldownRemaining }));
      } else {
        await ctx.error(t("gather.error"));
      }
      return;
    }

    // Add item to inventory
    await gatheringRepository.addInventoryItem(guildId, userId, result.item!.itemKey, 1);

    // Update cooldown
    await gatheringRepository.setLastGatherAt(guildId, userId, sub, Date.now());

    // Handle tool durability
    if (result.toolUsed && result.toolBroken) {
      const equipped = equippedTools.find((et) => et.gatheringType === sub && et.toolKey === result.toolUsed);
      if (equipped) {
        await gatheringRepository.updateToolDurability(guildId, userId, sub, 0);
      }
    } else if (result.toolUsed) {
      const equipped = equippedTools.find((et) => et.gatheringType === sub && et.toolKey === result.toolUsed);
      if (equipped && equipped.durabilityRemaining !== null) {
        await gatheringRepository.updateToolDurability(guildId, userId, sub, equipped.durabilityRemaining - 1);
      }
    }

    // Build result embed
    const rarityColor = colorForRarity[result.item!.rarity];
    const embed = new EmbedBuilder()
      .setTitle(`${emojiForType[sub]} ${t("gather.successTitle", { type: sub })}`)
      .setDescription(t("gather.youFound", { item: result.item!.name }))
      .setColor(rarityColor)
      .addFields(
        { name: t("gather.rarity"), value: t(`gather.rarity.${result.item!.rarity}`), inline: true },
        { name: t("gather.baseValue"), value: `${result.item!.baseValue} coins`, inline: true },
      );

    if (result.toolUsed) {
      const tool = tools.find((t) => t.key === result.toolUsed);
      if (tool) {
        embed.addFields({ name: t("gather.toolUsed"), value: tool.name, inline: true });
        if (result.toolBroken) {
          embed.addFields({ name: t("gather.toolBroke"), value: t("gather.toolBrokeDesc"), inline: true });
        }
      }
    }

    await interaction.editReply({
      embeds: [embed.toJSON() as any],
      allowedMentions: { parse: [] },
    });
  },
};

// ───────────────────────────── /sell command ─────────────────────────────

export const sellCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("sell")
      .setDescription("Sell items from your inventory")
      .setDescriptionLocalizations(localizationsFor("sell"))
      .setDefaultMemberPermissions(0n)
      .addStringOption((opt) =>
        opt.setName("item").setDescription("Item to sell").setRequired(true).setAutocomplete(true),
      )
      .addIntegerOption((opt) =>
        opt.setName("quantity").setDescription("Quantity to sell").setRequired(true).setMinValue(1),
      );
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const { t } = ctx;
    const interaction = ctx.interaction as ChatInputCommandInteraction;

    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const itemKey = interaction.options.getString("item", true);
    const quantity = interaction.options.getInteger("quantity", true);

    // Get inventory
    const inventory = await gatheringRepository.getInventoryItems(guildId, userId);

    // We need the base value for the actual sell - do async lookup
    const baseValue = await gatheringRepository.getItemBaseValue(itemKey);
    if (baseValue === null) {
      await ctx.error(t("sell.itemNotFound"));
      return;
    }

    // Sell items
    const actualResult = sellItems({
      guildId,
      userId,
      itemKey,
      quantity,
      inventory,
      getItemBaseValue: () => baseValue,
    });

    if (!actualResult.success) {
      const errorMessages: Record<string, string> = {
        item_not_found: t("sell.itemNotFound"),
        insufficient_quantity: t("sell.insufficientQuantity"),
        invalid_quantity: t("sell.invalidQuantity"),
      };
      await ctx.error(errorMessages[actualResult.error!] ?? t("sell.error"));
      return;
    }

    // Remove from inventory
    await gatheringRepository.removeInventoryItem(guildId, userId, itemKey, quantity);

    // Add coins via economy
    const deps = EconomyRepository.createServiceDeps(economyRepository);
    await addCoins(deps, {
      guildId,
      userId,
      delta: BigInt(actualResult.coinsEarned!),
      reason: "shop_sale",
      ref: `sell:${itemKey}`,
    });

    await interaction.editReply({
      content: t("sell.success", {
        quantity: actualResult.quantitySold,
        item: itemKey,
        coins: actualResult.coinsEarned,
      }),
      allowedMentions: { parse: [] },
    });
  },
  async autocomplete(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as AutocompleteInteraction;
    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const focused = interaction.options.getFocused();

    const inventory = await gatheringRepository.getInventoryItems(guildId, userId);
    const choices = inventory
      .filter((i) => i.itemKey.toLowerCase().includes(focused.toLowerCase()))
      .slice(0, 25)
      .map((i) => ({ name: `${i.itemKey} (x${i.quantity})`, value: i.itemKey }));

    await interaction.respond(choices);
  },
};

// ───────────────────────────── /craft command ─────────────────────────────

export const craftCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("craft")
      .setDescription("Craft items from recipes")
      .setDescriptionLocalizations(localizationsFor("craft"))
      .setDefaultMemberPermissions(0n)
      .addStringOption((opt) =>
        opt.setName("item").setDescription("Item to craft").setRequired(true).setAutocomplete(true),
      )
      .addIntegerOption((opt) =>
        opt.setName("quantity").setDescription("Quantity to craft").setRequired(false).setMinValue(1),
      );
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const { t } = ctx;
    const interaction = ctx.interaction as ChatInputCommandInteraction;

    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const recipeKey = interaction.options.getString("item", true);
    const quantity = interaction.options.getInteger("quantity") ?? 1;

    // Load data
    const [recipes, inventory, tools, equippedTools] = await Promise.all([
      gatheringRepository.getRecipes(),
      gatheringRepository.getInventoryItems(guildId, userId),
      gatheringRepository.getTools(),
      gatheringRepository.getEquippedTools(guildId, userId),
    ]);

    const recipe = recipes.find((r) => r.outputItemKey === recipeKey);
    if (!recipe) {
      await ctx.error(t("craft.recipeNotFound"));
      return;
    }

    // Craft
    const result = craftItem({
      guildId,
      userId,
      recipeKey,
      quantity,
      recipes,
      inventory,
      availableTools: tools,
      equippedTools,
    });

    if (!result.success) {
      const errorMessages: Record<string, string> = {
        recipe_not_found: t("craft.recipeNotFound"),
        insufficient_ingredients: t("craft.insufficientIngredients"),
        missing_tool: t("craft.missingTool"),
        invalid_quantity: t("craft.invalidQuantity"),
      };
      await ctx.error(errorMessages[result.error!] ?? t("craft.error"));
      return;
    }

    // Consume ingredients
    for (const ing of result.ingredientsConsumed!) {
      await gatheringRepository.removeInventoryItem(guildId, userId, ing.itemKey, ing.quantity);
    }

    // Add crafted item
    await gatheringRepository.addInventoryItem(guildId, userId, result.outputItemKey!, result.outputQuantity!);

    // Build result embed
    const embed = new EmbedBuilder()
      .setTitle(t("craft.successTitle"))
      .setDescription(t("craft.youCrafted", { quantity: result.outputQuantity, item: result.outputItemKey }))
      .setColor(COLORS.success)
      .addFields(
        { name: t("craft.recipe"), value: recipeKey, inline: true },
        { name: t("craft.quantity"), value: quantity.toString(), inline: true },
      );

    // Show ingredients consumed
    const ingredientsText = result.ingredientsConsumed!
      .map((i) => `${i.quantity}x ${i.itemKey}`)
      .join(", ");
    embed.addFields({ name: t("craft.ingredientsUsed"), value: ingredientsText });

    await interaction.editReply({
      embeds: [embed.toJSON() as any],
      allowedMentions: { parse: [] },
    });
  },
  async autocomplete(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as AutocompleteInteraction;
    const focused = interaction.options.getFocused();

    const recipes = await gatheringRepository.getRecipes();
    const choices = recipes
      .filter((r) => r.outputItemKey.toLowerCase().includes(focused.toLowerCase()))
      .slice(0, 25)
      .map((r) => ({ name: r.outputItemKey, value: r.outputItemKey }));

    await interaction.respond(choices);
  },
};

// ───────────────────────────── button handler for gathering (if any interactive elements) ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const customId = interaction.customId;

  if (!customId.startsWith(`${GATHERING_CUSTOM_ID_FAMILY}:`)) return;

  const parts = customId.split(":");
  if (parts.length < 3) return;

  const gatheringType = parts[2] as GatheringType;

  if (!gatheringTypes.includes(gatheringType)) return;

  // For future interactive gathering features (e.g., mini-game buttons)
  // Currently gathering is instant via slash command
  await interaction.reply({
    content: "This feature is not yet implemented.",
    ephemeral: true,
  });
});
