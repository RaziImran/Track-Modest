// §25.3 Economy — /eco balance|daily|weekly|work slash commands.
import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { economyRepository, EconomyRepository } from "../repository.js";
import {
  addCoins,
  computeDailyReward,
  dailyCooldownRemaining,
  getOrCreateWallet,
  weeklyCooldownRemaining,
  workCooldownRemaining,
  workReward,
  WEEKLY_REWARD,
} from "../service.js";

export const ecoCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("eco")
      .setDescription("Economy: balance, daily, weekly, work")
      .setDescriptionLocalizations(localizationsFor("eco"))
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) => sub.setName("balance").setDescription("Check your coin balance"))
      .addSubcommand((sub) => sub.setName("daily").setDescription("Claim your daily reward"))
      .addSubcommand((sub) => sub.setName("weekly").setDescription("Claim your weekly reward"))
      .addSubcommand((sub) => sub.setName("work").setDescription("Work for coins"));
  })(),
  module: "economy",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: "This command must be run in a server." });
      return;
    }
    const userId = interaction.user.id;
    const guildId = guild.id;
    const deps = EconomyRepository.createServiceDeps(economyRepository);
    const now = new Date();

    if (sub === "balance") {
      const wallet = await economyRepository.getWallet({ guildId, userId });
      const coins = wallet ? wallet.coins : "0";
      const bank = wallet ? wallet.bank : "0";
      await interaction.editReply({
        content: `💰 Balance: ${coins} coins\n🏦 Bank: ${bank} coins`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const wallet = await getOrCreateWallet(deps, { guildId, userId });

    if (sub === "daily") {
      const remaining = dailyCooldownRemaining(wallet.lastDaily, now);
      if (remaining > 0) {
        await interaction.editReply({
          content: `Daily reward available in ${remaining}s.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
      const { coins: reward, newStreak } = computeDailyReward(wallet.dailyStreak);
      await addCoins(deps, {
        guildId,
        userId,
        delta: BigInt(reward),
        reason: "daily",
      });
      await interaction.editReply({
        content: `🎁 Daily reward: ${reward} coins (streak: ${newStreak})!`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "weekly") {
      const remaining = weeklyCooldownRemaining(wallet.lastWeekly, now);
      if (remaining > 0) {
        await interaction.editReply({
          content: `Weekly reward available in ${remaining}s.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
      await addCoins(deps, {
        guildId,
        userId,
        delta: WEEKLY_REWARD,
        reason: "weekly",
      });
      await interaction.editReply({
        content: `🎁 Weekly reward: ${WEEKLY_REWARD} coins!`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "work") {
      const remaining = workCooldownRemaining(wallet.lastWork, now);
      if (remaining > 0) {
        await interaction.editReply({
          content: `Work available again in ${remaining}s.`,
          allowedMentions: { parse: [] },
        });
        return;
      }
      const reward = workReward(Date.now());
      await addCoins(deps, {
        guildId,
        userId,
        delta: BigInt(reward),
        reason: "work",
      });
      await interaction.editReply({
        content: `💼 You worked and earned ${reward} coins!`,
        allowedMentions: { parse: [] },
      });
      return;
    }
  },
};
