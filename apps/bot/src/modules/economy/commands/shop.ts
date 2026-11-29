// §25.5-25.6 Shop, /pay, inventory slash commands.
import { client } from "../../../client.js";
import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { economyRepository, EconomyRepository } from "../repository.js";
import { getInventory, payUser, purchaseItem } from "../service.js";
import { createCase, incrementCaseCounter } from "../../moderation/repository.js";

export const shopCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("shop")
      .setDescription("Browse the server shop")
      .setDescriptionLocalizations(localizationsFor("shop"))
      .setDefaultMemberPermissions(0n);
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: "This command must be run in a server." });
      return;
    }
    const items = await economyRepository.getShopItems(guild.id);
    if (items.length === 0) {
      await interaction.editReply({ content: "No shop items configured.", allowedMentions: { parse: [] } });
      return;
    }
    const lines = items.map(
      (item) =>
        `• **${item.name}** — ${item.price} coins${item.requiredLevel ? ` (level ${item.requiredLevel}+)` : ""}${
          item.stock !== null ? ` (stock: ${item.stock})` : ""
        }${item.description ? ` — ${item.description}` : ""}`,
    );
    await interaction.editReply({ content: `**Server Shop**\n${lines.join("\n")}`, allowedMentions: { parse: [] } });
  },
};

export const buyCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("buy")
      .setDescription("Buy an item from the server shop")
      .setDescriptionLocalizations(localizationsFor("buy"))
      .setDefaultMemberPermissions(0n)
      .addStringOption((opt) =>
        opt.setName("item").setDescription("Item key to buy").setRequired(true).setAutocomplete(true),
      );
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: "This command must be run in a server." });
      return;
    }
    const itemKey = interaction.options.getString("item", true);
    const userId = interaction.user.id;
    const guildId = guild.id;

    const items = await economyRepository.getShopItems(guildId);
    const item = items.find((i) => i.key === itemKey);
    if (!item) {
      await interaction.editReply({ content: "Item not found.", allowedMentions: { parse: [] } });
      return;
    }

    const deps = EconomyRepository.createServiceDeps(economyRepository);
    const wallet = await economyRepository.getWallet({ guildId, userId });
    const userCoins = wallet ? BigInt(wallet.coins) : 0n;

    // Role permission check: reject items that grant roles with permissions
    const roleHasPermissions = (roleId: string): boolean => {
      const role = guild.roles.cache.get(roleId);
      return Boolean(role && role.permissions.has("Administrator"));
    };

    const member = await guild.members.fetch(userId).catch(() => null);
    const memberRoleIds = member ? [...member.roles.cache.keys()] : [];

    const result = await purchaseItem(deps, {
      guildId,
      userId,
      item,
      userCoins,
      userLevel: 1, // TODO: get from XP module
      memberRoleIds,
      roleHasPermissions,
    });

    if (!result.success) {
      await interaction.editReply({ content: `Purchase failed: ${result.error}`, allowedMentions: { parse: [] } });
      return;
    }

    await interaction.editReply({
      content: `Purchased **${item.name}** for ${item.price} coins.`,
      allowedMentions: { parse: [] },
    });
  },
};

export const payCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("pay")
      .setDescription("Pay another user coins")
      .setDescriptionLocalizations(localizationsFor("pay"))
      .setDefaultMemberPermissions(0n)
      .addUserOption((opt) => opt.setName("user").setDescription("User to pay").setRequired(true))
      .addIntegerOption((opt) =>
        opt.setName("amount").setDescription("Amount of coins").setRequired(true).setMinValue(1),
      );
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: ctx.t("pay:guildOnly"), allowedMentions: { parse: [] } });
      return;
    }
    const target = interaction.options.getUser("user", true);
    if (target.bot) {
      await interaction.editReply({ content: ctx.t("pay:noBots"), allowedMentions: { parse: [] } });
      return;
    }
    if (target.id === interaction.user.id) {
      await interaction.editReply({ content: ctx.t("pay:self"), allowedMentions: { parse: [] } });
      return;
    }
    const amount = interaction.options.getInteger("amount", true);
    const guildId = guild.id;

    const deps = EconomyRepository.createServiceDeps(economyRepository);
    const result = await payUser(
      deps,
      { guildId, userId: interaction.user.id },
      { guildId, userId: target.id },
      BigInt(amount),
      0, // tax rate - configurable, 0 for now
      `pay:${target.id}`,
    );

    if (!result.success) {
      let errorMsg = "Payment failed.";
      if (result.error === "insufficient_balance") {
        errorMsg = ctx.t("pay:insufficientFunds");
      } else if (result.error === "account_too_young") {
        errorMsg = ctx.t("pay:accountTooYoung");
      } else if (result.error === "negative_rep") {
        errorMsg = ctx.t("pay:negativeRep");
      } else if (result.error) {
        errorMsg = ctx.t(`pay:${result.error}`);
      }
      await interaction.editReply({ content: errorMsg, allowedMentions: { parse: [] } });
      return;
    }

    // Check for alt funneling and create mod log case if flagged
    // The payUser function returns _altFunneling in the result when flagged
    const payResult = result as any; // Type assertion for _altFunneling property
    if (payResult._altFunneling?.flagged) {
      try {
        const caseNumber = await incrementCaseCounter(guildId);
        await createCase({
          guildId,
          type: "NOTE_ONLY",
          targetId: target.id,
          moderatorId: client.user!.id, // Bot's own ID for automatic actions
          reason: `Alt funneling detected: ${payResult._altFunneling.senderCount} accounts with <20 messages each sent coins to <@${target.id}>.`,
          automatic: true,
          ruleKey: "alt_funneling",
          points: 0,
          caseNumber,
        });
      } catch {
        // Mod log creation failed silently; payment still succeeds
      }
    }

    const taxText = result.tax && result.tax > 0 ? ` (${result.tax} coin tax)` : "";
    await interaction.editReply({
      content: ctx.t("pay:success", { user: target.username, amount, tax: taxText }),
      allowedMentions: { parse: [] },
    });
  },
};

export const inventoryCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("inventory")
      .setDescription("View your inventory")
      .setDescriptionLocalizations(localizationsFor("inventory"))
      .setDefaultMemberPermissions(0n);
    return b;
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: "This command must be run in a server." });
      return;
    }
    const userId = interaction.user.id;
    const guildId = guild.id;

    const deps = EconomyRepository.createServiceDeps(economyRepository);
    const items = await getInventory(deps, { guildId, userId });
    if (items.length === 0) {
      await interaction.editReply({ content: "Your inventory is empty.", allowedMentions: { parse: [] } });
      return;
    }
    const lines = items.map((item: { itemKey: string; quantity: number }) => `• ${item.itemKey} × ${item.quantity}`);
    await interaction.editReply({ content: `**Inventory**\n${lines.join("\n")}`, allowedMentions: { parse: [] } });
  },
};
