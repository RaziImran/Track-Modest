// §20 Reputation — /leaderboard type:rep
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { reputationService } from "../index.js";

export const leaderboardCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("View server leaderboards.")
    .setDescriptionLocalizations(localizationsFor("rep:leaderboard"))
    .addStringOption((opt) =>
      opt
        .setName("type")
        .setDescription("Leaderboard type")
        .setRequired(true)
        .addChoices({ name: "Reputation", value: "rep" }),
    ),
  module: "rep",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId) {
      await ctx.error(t("rep:error:notInServer"));
      return;
    }

    const type = interaction.options.getString("type", true);
    if (type !== "rep") {
      await ctx.error(t("rep:leaderboard:error:invalidType"));
      return;
    }

    const topMembers = await reputationService.getLeaderboard(guildId, 10);

    if (topMembers.length === 0) {
      await interaction.editReply({
        content: t("rep:leaderboard:empty"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(t("rep:leaderboard:title"))
      .setDescription(
        topMembers
          .map((m, i) => `**${i + 1}.** <@${m.userId}> — ${m.rep} rep (${m.rankLabel})`)
          .join("\n"),
      )
      .setColor(COLORS.moderation.warn)
      .setTimestamp();

    await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
  },
};
