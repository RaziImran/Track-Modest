// §27.7 Trading — /trade command.
import { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } from "discord.js";
import type { BotCommand } from "@modest/shared";
import { tradingRepository } from "../repository.js";
import { economyRepository } from "../../economy/repository.js";
import {
  createTrade,
  addCoins,
  addItem,
  lockOffer,
  unlockOffer,
  confirmOffer,
  executeTrade,
  cancelTrade,
  isExpired,
  isParticipant,
  buildTradeCustomId,
  parseTradeCustomId,
  type TradeGame,
  type TradeItem,
} from "../service.js";
import { randomUUID } from "node:crypto";
/* global setTimeout, clearTimeout */
import { client, logger } from "../../../client.js";
import { Events, EmbedBuilder, ButtonBuilder, ButtonStyle, ModalSubmitInteraction } from "discord.js";
import { COLORS } from "../../../core/reply.js";
import { prisma } from "@modest/db";

// ───────────────────────────── in-memory trade store ─────────────────────────────

interface TradeEntry {
  game: TradeGame;
  message: any;
  targetMessage: any;
  timer: ReturnType<typeof setTimeout> | null;
}

const trades = new Map<string, TradeEntry>();

const TRADE_TIMEOUT_MS = 5 * 60 * 1000;

// ───────────────────────────── command ─────────────────────────────

export const tradeCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("trade")
    .setDescription("Open a trade window with another user")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to trade with").setRequired(true),
    ),
  module: "games",
  defer: "ephemeral",
  async execute(ctx) {
    const { t } = ctx;
    const interaction = ctx.interaction as import("discord.js").ChatInputCommandInteraction;
    const targetUser = interaction.options.getUser("user", true);

    if (targetUser.bot) {
      await ctx.error(t("trade.noBots"));
      return;
    }
    if (targetUser.id === interaction.user.id) {
      await ctx.error(t("trade.noSelf"));
      return;
    }

    const guildId = interaction.guildId!;
    const settings = await tradingRepository.getSettings(guildId);
    if (!settings.enabled) {
      await ctx.error(t("trade.disabled"));
      return;
    }

    const tradeId = randomUUID();
    const now = Date.now();
    const game = createTrade({
      id: tradeId,
      guildId,
      channelId: interaction.channelId,
      initiatorId: interaction.user.id,
      targetId: targetUser.id,
      now,
    });

    // Build the trade embed
    const embed = buildTradeEmbed(game, interaction.user, targetUser, t);
    const rows = buildTradeActionRows(game, interaction.user.id, tradeId, t);

    // Send ephemeral message to initiator
    const initiatorMsg = (await interaction.editReply({
      embeds: [embed.toJSON() as any],
      components: rows.map((r) => r.toJSON()) as any,
      allowedMentions: { parse: [] },
    })) as any;

    // DM target user
    let targetMsg: any;
    try {
      const targetEmbed = buildTradeEmbed(game, targetUser, interaction.user, t);
      const targetRows = buildTradeActionRows(game, targetUser.id, tradeId, t);
      const dmChannel = await targetUser.createDM();
      targetMsg = await dmChannel.send({
        embeds: [targetEmbed.toJSON() as any],
        components: targetRows.map((r) => r.toJSON()) as any,
        allowedMentions: { parse: [] },
      });
    } catch {
      // DM failed - target will need to use /trade to see the trade
    }

    // Store trade
    const entry: TradeEntry = {
      game,
      message: initiatorMsg,
      targetMessage: targetMsg,
      timer: setTimeout(() => void expireTrade(tradeId), TRADE_TIMEOUT_MS),
    };
    trades.set(tradeId, entry);
  },
};

// ───────────────────────────── modal handlers ─────────────────────────────

const ADD_COINS_MODAL_PREFIX = "trade:addcoins:";
const ADD_ITEM_MODAL_PREFIX = "trade:additem:";

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;

  if (interaction.customId.startsWith(ADD_COINS_MODAL_PREFIX)) {
    await handleAddCoinsModal(interaction);
  } else if (interaction.customId.startsWith(ADD_ITEM_MODAL_PREFIX)) {
    await handleAddItemModal(interaction);
  }
});

async function handleAddCoinsModal(interaction: ModalSubmitInteraction): Promise<void> {
  const tradeId = interaction.customId.slice(ADD_COINS_MODAL_PREFIX.length);
  const entry = trades.get(tradeId);
  if (!entry) {
    await interaction.reply({ content: "⌛ This trade expired (or the bot restarted). Start a new `/trade`.", ephemeral: true });
    return;
  }

  const { game } = entry;
  if (isExpired(game, Date.now()) || isParticipant(game, interaction.user.id) === false) {
    await interaction.reply({ content: "This trade is no longer available.", ephemeral: true });
    return;
  }

  const isInitiator = game.initiatorId === interaction.user.id;
  const myLock = isInitiator ? game.initiatorLock : game.targetLock;
  if (myLock !== "unlocked") {
    await interaction.reply({ content: "Cannot add coins while locked.", ephemeral: true });
    return;
  }

  const amountStr = interaction.fields.getTextInputValue("amount");
  const amount = BigInt(amountStr);
  if (amount <= 0n) {
    await interaction.reply({ content: "Amount must be positive.", ephemeral: true });
    return;
  }

  // Get user's wallet
  const wallet = await economyRepository.getWallet({ guildId: game.guildId, userId: interaction.user.id });
  const userCoins = wallet ? BigInt(wallet.coins) : 0n;

  const result = addCoins(game, interaction.user.id, amount, userCoins);
  if (!result.ok) {
    const messages: Record<string, string> = {
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
      "locked": "Cannot modify while locked.",
      "insufficient_coins": "Insufficient coins.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Failed to add coins.", ephemeral: true });
    return;
  }

  entry.game = result.game;
  await updateTradeMessages(entry, interaction);
  await interaction.deferUpdate();
}

async function handleAddItemModal(interaction: ModalSubmitInteraction): Promise<void> {
  const tradeId = interaction.customId.slice(ADD_ITEM_MODAL_PREFIX.length);
  const entry = trades.get(tradeId);
  if (!entry) {
    await interaction.reply({ content: "⌛ This trade expired (or the bot restarted). Start a new `/trade`.", ephemeral: true });
    return;
  }

  const { game } = entry;
  if (isExpired(game, Date.now()) || isParticipant(game, interaction.user.id) === false) {
    await interaction.reply({ content: "This trade is no longer available.", ephemeral: true });
    return;
  }

  const isInitiator = game.initiatorId === interaction.user.id;
  const myLock = isInitiator ? game.initiatorLock : game.targetLock;
  if (myLock !== "unlocked") {
    await interaction.reply({ content: "Cannot add items while locked.", ephemeral: true });
    return;
  }

  const itemKey = interaction.fields.getTextInputValue("itemKey");
  const quantity = parseInt(interaction.fields.getTextInputValue("quantity"), 10);

  if (!itemKey || quantity <= 0) {
    await interaction.reply({ content: "Invalid item or quantity.", ephemeral: true });
    return;
  }

  // Get user's inventory
  const inventory = await economyRepository.getInventoryItems({ guildId: game.guildId, userId: interaction.user.id });

  const item: TradeItem = { itemKey, quantity };
  const result = addItem(game, interaction.user.id, item, inventory);
  if (!result.ok) {
    const messages: Record<string, string> = {
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
      "locked": "Cannot modify while locked.",
      "insufficient_items": "Insufficient items in inventory.",
      "invalid_item": "Item not found in inventory.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Failed to add item.", ephemeral: true });
    return;
  }

  entry.game = result.game;
  await updateTradeMessages(entry, interaction);
  await interaction.deferUpdate();
}

// ───────────────────────────── button handlers ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const parsed = parseTradeCustomId(interaction.customId);
  if (!parsed) return;

  const { action, tradeId } = parsed;
  const entry = trades.get(tradeId);
  if (!entry) {
    await interaction.reply({ content: "⌛ This trade expired (or the bot restarted). Start a new `/trade`.", ephemeral: true });
    return;
  }

  const { game } = entry;
  if (isExpired(game, Date.now())) {
    await expireTrade(tradeId);
    await interaction.reply({ content: "⌛ Trade expired.", ephemeral: true });
    return;
  }

  if (!isParticipant(game, interaction.user.id)) {
    await interaction.reply({ content: "You are not a participant in this trade.", ephemeral: true });
    return;
  }

  try {
    switch (action) {
      case "addcoins": {
        await showAddCoinsModal(interaction, tradeId);
        break;
      }
      case "additem": {
        await showAddItemModal(interaction, tradeId);
        break;
      }
      case "lock": {
        await handleLock(interaction, entry, game);
        break;
      }
      case "unlock": {
        await handleUnlock(interaction, entry, game);
        break;
      }
      case "confirm": {
        await handleConfirm(interaction, entry, game);
        break;
      }
      case "cancel": {
        await handleCancel(interaction, entry, game);
        break;
      }
    }
  } catch (error) {
    logger.error({ module: "trading" }, "Trade button error", error instanceof Error ? error : undefined);
    await interaction.reply({ content: "An error occurred.", ephemeral: true });
  }
});

async function showAddCoinsModal(interaction: any, tradeId: string): Promise<void> {
  const modal = new ModalBuilder()
    .setCustomId(`${ADD_COINS_MODAL_PREFIX}${tradeId}`)
    .setTitle("Add Coins to Trade")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("amount")
          .setLabel("Amount of coins")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder("e.g., 1000")
          .setRequired(true),
      ),
    );
  await interaction.showModal(modal);
}

async function showAddItemModal(interaction: any, tradeId: string): Promise<void> {
  const modal = new ModalBuilder()
    .setCustomId(`${ADD_ITEM_MODAL_PREFIX}${tradeId}`)
    .setTitle("Add Item to Trade")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("itemKey")
          .setLabel("Item Key (from your inventory)")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder("e.g., iron_sword")
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("quantity")
          .setLabel("Quantity")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder("1")
          .setRequired(true),
      ),
    );
  await interaction.showModal(modal);
}

async function handleLock(interaction: any, entry: TradeEntry, game: TradeGame): Promise<void> {
  const result = lockOffer(game, interaction.user.id);
  if (!result.ok) {
    const messages: Record<string, string> = {
      "already_locked": "Already locked.",
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Failed to lock.", ephemeral: true });
    return;
  }

  entry.game = result.game;
  await updateTradeMessages(entry, interaction);
  await interaction.deferUpdate();
}

async function handleUnlock(interaction: any, entry: TradeEntry, game: TradeGame): Promise<void> {
  const result = unlockOffer(game, interaction.user.id);
  if (!result.ok) {
    const messages: Record<string, string> = {
      "not_locked": "Not locked.",
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Failed to unlock.", ephemeral: true });
    return;
  }

  entry.game = result.game;
  await updateTradeMessages(entry, interaction);
  await interaction.deferUpdate();
}

async function handleConfirm(interaction: any, entry: TradeEntry, game: TradeGame): Promise<void> {
  const result = confirmOffer(game, interaction.user.id);
  if (!result.ok) {
    const messages: Record<string, string> = {
      "not_locked": "You must lock first.",
      "other_not_locked": "Other user must lock first.",
      "already_confirmed": "Already confirmed.",
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Failed to confirm.", ephemeral: true });
    return;
  }

  entry.game = result.game;

  if (result.completed) {
    await executeTradeAndFinish(entry, interaction);
  } else {
    await updateTradeMessages(entry, interaction);
    await interaction.deferUpdate();
  }
}

async function handleCancel(interaction: any, entry: TradeEntry, game: TradeGame): Promise<void> {
  const cancelledGame = cancelTrade(game);
  entry.game = cancelledGame;
  await updateTradeMessages(entry, interaction);
  await interaction.deferUpdate();
}

async function executeTradeAndFinish(entry: TradeEntry, interaction: any): Promise<void> {
  const { game } = entry;
  const guildId = game.guildId;

  // Get inventory and coins for both users
  const [initiatorInv, targetInv, initiatorWallet, targetWallet] = await Promise.all([
    economyRepository.getInventoryItems({ guildId, userId: game.initiatorId }),
    economyRepository.getInventoryItems({ guildId, userId: game.targetId }),
    economyRepository.getWallet({ guildId, userId: game.initiatorId }),
    economyRepository.getWallet({ guildId, userId: game.targetId }),
  ]);

  const initiatorCoins = initiatorWallet ? BigInt(initiatorWallet.coins) : 0n;
  const targetCoins = targetWallet ? BigInt(targetWallet.coins) : 0n;

  // Execute atomically using Prisma transaction
  const result = executeTrade(
    game,
    initiatorInv,
    targetInv,
    initiatorCoins,
    targetCoins,
  );

  if (!result.ok) {
    const messages: Record<string, string> = {
      "insufficient_items": "You don't have enough items.",
      "insufficient_coins": "You don't have enough coins.",
      "partner_insufficient_items": "Other user doesn't have enough items.",
      "partner_insufficient_coins": "Other user doesn't have enough coins.",
      "not_both_confirmed": "Both users must confirm.",
      "not-participant": "Not a participant.",
      "expired": "Trade expired.",
      "executed": "Trade already executed.",
      "cancelled": "Trade cancelled.",
    };
    await interaction.reply({ content: messages[result.reason] ?? "Trade failed.", ephemeral: true });
    return;
  }

  // Perform the actual transfer in a transaction
  await prisma.$transaction(async (tx) => {
    // Transfer coins
    if (game.initiatorOffer.coins > 0n || game.targetOffer.coins > 0n) {
      // Deduct from initiator
      if (game.initiatorOffer.coins > 0n) {
        await tx.wallet.update({
          where: { guildId_userId: { guildId, userId: game.initiatorId } },
          data: { coins: { decrement: game.initiatorOffer.coins } },
        });
        await tx.ledgerEntry.create({
          data: {
            guildId,
            userId: game.initiatorId,
            delta: -game.initiatorOffer.coins,
            balanceAfter: initiatorCoins - game.initiatorOffer.coins,
            reason: "trade",
            ref: `trade:${game.id}:${game.targetId}`,
          },
        });
      }
      // Add to target
      if (game.initiatorOffer.coins > 0n) {
        await tx.wallet.update({
          where: { guildId_userId: { guildId, userId: game.targetId } },
          data: { coins: { increment: game.initiatorOffer.coins } },
        });
        await tx.ledgerEntry.create({
          data: {
            guildId,
            userId: game.targetId,
            delta: game.initiatorOffer.coins,
            balanceAfter: targetCoins + game.initiatorOffer.coins,
            reason: "trade",
            ref: `trade:${game.id}:${game.initiatorId}`,
          },
        });
      }
      // Deduct from target
      if (game.targetOffer.coins > 0n) {
        await tx.wallet.update({
          where: { guildId_userId: { guildId, userId: game.targetId } },
          data: { coins: { decrement: game.targetOffer.coins } },
        });
        await tx.ledgerEntry.create({
          data: {
            guildId,
            userId: game.targetId,
            delta: -game.targetOffer.coins,
            balanceAfter: targetCoins - game.targetOffer.coins,
            reason: "trade",
            ref: `trade:${game.id}:${game.initiatorId}`,
          },
        });
      }
      // Add to initiator
      if (game.targetOffer.coins > 0n) {
        await tx.wallet.update({
          where: { guildId_userId: { guildId, userId: game.initiatorId } },
          data: { coins: { increment: game.targetOffer.coins } },
        });
        await tx.ledgerEntry.create({
          data: {
            guildId,
            userId: game.initiatorId,
            delta: game.targetOffer.coins,
            balanceAfter: initiatorCoins - game.initiatorOffer.coins + game.targetOffer.coins,
            reason: "trade",
            ref: `trade:${game.id}:${game.targetId}`,
          },
        });
      }
    }

    // Transfer items
    for (const item of game.initiatorOffer.items) {
      await tx.inventoryItem.update({
        where: { guildId_userId_itemKey: { guildId, userId: game.initiatorId, itemKey: item.itemKey } },
        data: { quantity: { decrement: item.quantity } },
      });
      await tx.inventoryItem.upsert({
        where: { guildId_userId_itemKey: { guildId, userId: game.targetId, itemKey: item.itemKey } },
        update: { quantity: { increment: item.quantity } },
        create: { guildId, userId: game.targetId, itemKey: item.itemKey, quantity: item.quantity },
      });
    }
    for (const item of game.targetOffer.items) {
      await tx.inventoryItem.update({
        where: { guildId_userId_itemKey: { guildId, userId: game.targetId, itemKey: item.itemKey } },
        data: { quantity: { decrement: item.quantity } },
      });
      await tx.inventoryItem.upsert({
        where: { guildId_userId_itemKey: { guildId, userId: game.initiatorId, itemKey: item.itemKey } },
        update: { quantity: { increment: item.quantity } },
        create: { guildId, userId: game.initiatorId, itemKey: item.itemKey, quantity: item.quantity },
      });
    }

    // Create trade log entries
    await tx.tradeLog.create({
      data: {
        guildId: result.initiatorLog.guildId,
        userId: result.initiatorLog.userId,
        partnerId: result.initiatorLog.partnerId,
        givenCoins: result.initiatorLog.givenCoins,
        receivedCoins: result.initiatorLog.receivedCoins,
        givenItems: result.initiatorLog.givenItems,
        receivedItems: result.initiatorLog.receivedItems,
      },
    });
    await tx.tradeLog.create({
      data: {
        guildId: result.targetLog.guildId,
        userId: result.targetLog.userId,
        partnerId: result.targetLog.partnerId,
        givenCoins: result.targetLog.givenCoins,
        receivedCoins: result.targetLog.receivedCoins,
        givenItems: result.targetLog.givenItems,
        receivedItems: result.targetLog.receivedItems,
      },
    });
  });

  // Mark as executed
  entry.game = { ...game, executed: true };
  if (entry.timer) clearTimeout(entry.timer);
  trades.delete(game.id);

  // Update messages to show completion
  const embed = new EmbedBuilder()
    .setTitle("✅ Trade Completed")
    .setDescription(`Trade with <@${game.targetId}> completed successfully!`)
    .setColor(COLORS.success)
    .addFields(
      { name: "You gave", value: formatLogOffer(result.initiatorLog.givenCoins, result.initiatorLog.givenItems), inline: true },
      { name: "You received", value: formatLogOffer(result.initiatorLog.receivedCoins, result.initiatorLog.receivedItems), inline: true },
    );

  const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("trade:done").setLabel("Done").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );

  await entry.message.edit({ embeds: [embed.toJSON() as any], components: [disabledRow] }).catch(() => null);
  if (entry.targetMessage) {
    const targetEmbed = new EmbedBuilder()
      .setTitle("✅ Trade Completed")
      .setDescription(`Trade with <@${game.initiatorId}> completed successfully!`)
      .setColor(COLORS.success)
      .addFields(
        { name: "You gave", value: formatLogOffer(result.targetLog.givenCoins, result.targetLog.givenItems), inline: true },
        { name: "You received", value: formatLogOffer(result.targetLog.receivedCoins, result.targetLog.receivedItems), inline: true },
      );
    await entry.targetMessage.edit({ embeds: [targetEmbed.toJSON() as any], components: [disabledRow] }).catch(() => null);
  }
}

function formatLogOffer(coins: bigint, items: Array<{ itemKey: string; quantity: number }>): string {
  let text = "";
  if (coins > 0n) text += `${coins.toLocaleString()} coins\n`;
  for (const item of items) {
    text += `${item.quantity}x ${item.itemKey}\n`;
  }
  return text || "Nothing";
}

// ───────────────────────────── embed & components ─────────────────────────────

function buildTradeEmbed(
  game: TradeGame,
  currentUser: { id: string; username: string; displayAvatarURL: () => string },
  otherUser: { id: string; username: string; displayAvatarURL: () => string },
  t: (key: string, params?: Record<string, unknown>) => string,
): EmbedBuilder {
  const isInitiator = game.initiatorId === currentUser.id;
  const myOffer = isInitiator ? game.initiatorOffer : game.targetOffer;
  const theirOffer = isInitiator ? game.targetOffer : game.initiatorOffer;
  const myLock = isInitiator ? game.initiatorLock : game.targetLock;
  const theirLock = isInitiator ? game.targetLock : game.initiatorLock;

  const embed = new EmbedBuilder()
    .setTitle(t("trade.title"))
    .setDescription(t("trade.description", { user: `<@${otherUser.id}>` }))
    .setColor(COLORS.info)
    .setThumbnail(currentUser.displayAvatarURL())
    .addFields(
      { name: t("trade.yourOffer"), value: formatOffer(myOffer, myLock, t), inline: true },
      { name: t("trade.theirOffer"), value: formatOffer(theirOffer, theirLock, t), inline: true },
    );

  if (game.expiresAt) {
    const remaining = Math.max(0, Math.ceil((game.expiresAt - Date.now()) / 1000));
    embed.setFooter({ text: t("trade.expiresIn", { seconds: remaining }) });
  }

  return embed;
}

function formatOffer(offer: { coins: bigint; items: Array<{ itemKey: string; quantity: number }> }, lock: string, t: (key: string, params?: Record<string, unknown>) => string): string {
  let text = "";
  if (offer.coins > 0n) {
    text += `${t("trade.coins")}: ${offer.coins.toLocaleString()}\n`;
  }
  if (offer.items.length > 0) {
    for (const item of offer.items) {
      text += `${t("trade.item", { key: item.itemKey, quantity: item.quantity })}\n`;
    }
  }
  if (!text) text = t("trade.empty");
  const lockLabel = lock === "confirmed" ? t("trade.lockedConfirmed") : lock === "locked" ? t("trade.locked") : t("trade.unlocked");
  return `${text}\n**${lockLabel}**`;
}

function buildTradeActionRows(
  game: TradeGame,
  userId: string,
  tradeId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): ActionRowBuilder<ButtonBuilder>[] {
  const isInitiator = game.initiatorId === userId;
  const myLock = isInitiator ? game.initiatorLock : game.targetLock;
  const theirLock = isInitiator ? game.targetLock : game.initiatorLock;
  const disabled = myLock !== "unlocked" || game.executed || game.cancelled;

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];

  // Row 1: Add coins, Add item, Lock/Unlock
  const row1 = new ActionRowBuilder<ButtonBuilder>();
  row1.addComponents(
    new ButtonBuilder()
      .setCustomId(buildTradeCustomId("addcoins", tradeId))
      .setLabel(t("trade.addCoins"))
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(buildTradeCustomId("additem", tradeId))
      .setLabel(t("trade.addItem"))
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled),
  );

  if (myLock === "unlocked") {
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(buildTradeCustomId("lock", tradeId))
        .setLabel(t("trade.lock"))
        .setStyle(ButtonStyle.Success)
        .setDisabled(game.executed || game.cancelled),
    );
  } else if (myLock === "locked") {
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId(buildTradeCustomId("unlock", tradeId))
        .setLabel(t("trade.unlock"))
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(game.executed || game.cancelled),
    );
  } else if (myLock === "confirmed") {
    row1.addComponents(
      new ButtonBuilder()
        .setCustomId("trade:confirmed")
        .setLabel(t("trade.confirmed"))
        .setStyle(ButtonStyle.Success)
        .setDisabled(true),
    );
  }
  rows.push(row1);

  // Row 2: Confirm (if both locked), Cancel
  const row2 = new ActionRowBuilder<ButtonBuilder>();
  if (myLock === "locked" && theirLock === "locked") {
    row2.addComponents(
      new ButtonBuilder()
        .setCustomId(buildTradeCustomId("confirm", tradeId))
        .setLabel(t("trade.confirm"))
        .setStyle(ButtonStyle.Danger)
        .setDisabled(game.executed || game.cancelled),
    );
  }
  row2.addComponents(
    new ButtonBuilder()
      .setCustomId(buildTradeCustomId("cancel", tradeId))
      .setLabel(t("trade.cancel"))
      .setStyle(ButtonStyle.Danger)
      .setDisabled(game.executed || game.cancelled),
  );
  rows.push(row2);

  return rows;
}

async function updateTradeMessages(entry: TradeEntry, interaction: any): Promise<void> {
  const { game } = entry;
  const isInitiator = game.initiatorId === interaction.user.id;

  let currentUser: any;
  let otherUser: any;

  if (isInitiator) {
    currentUser = interaction.user;
    otherUser = await client.users.fetch(game.targetId).catch(() => interaction.user);
  } else {
    currentUser = await client.users.fetch(game.initiatorId).catch(() => interaction.user);
    otherUser = interaction.user;
  }

  const embed = buildTradeEmbed(game, currentUser, otherUser, interaction.t ?? ((k: string) => k));
  const rows = buildTradeActionRows(game, currentUser.id, game.id, interaction.t ?? ((k: string) => k));

  if (isInitiator) {
    await interaction.update({ embeds: [embed.toJSON() as any], components: rows }).catch(() => null);
    if (entry.targetMessage) {
      const targetEmbed = buildTradeEmbed(game, otherUser, currentUser, interaction.t ?? ((k: string) => k));
      const targetRows = buildTradeActionRows(game, otherUser.id, game.id, interaction.t ?? ((k: string) => k));
      await entry.targetMessage.edit({ embeds: [targetEmbed.toJSON() as any], components: targetRows }).catch(() => null);
    }
  } else {
    await interaction.update({ embeds: [embed.toJSON() as any], components: rows }).catch(() => null);
    const targetEmbed = buildTradeEmbed(game, currentUser, otherUser, interaction.t ?? ((k: string) => k));
    const targetRows = buildTradeActionRows(game, currentUser.id, game.id, interaction.t ?? ((k: string) => k));
    await entry.message.edit({ embeds: [targetEmbed.toJSON() as any], components: targetRows }).catch(() => null);
  }
}

async function expireTrade(tradeId: string): Promise<void> {
  const entry = trades.get(tradeId);
  if (!entry) return;
  trades.delete(tradeId);
  if (entry.timer) clearTimeout(entry.timer);

  const embed = new EmbedBuilder()
    .setTitle("⌛ Trade Expired")
    .setDescription("This trade has expired due to inactivity.")
    .setColor(COLORS.warning);

  const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("trade:expired").setLabel("Expired").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );

  await entry.message.edit({ embeds: [embed.toJSON() as any], components: [disabledRow] }).catch(() => null);
  if (entry.targetMessage) {
    await entry.targetMessage.edit({ embeds: [embed.toJSON() as any], components: [disabledRow] }).catch(() => null);
  }
}
