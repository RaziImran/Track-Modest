// §16.4 XP & levels — /leaderboard type:xp|voice (+ reputation).
// Extends the existing reputation leaderboard with XP and voice leaderboards.
import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../../core/reply.js";
import { xpRepository } from "../index.js";
import { reputationService } from "../../../reputation/index.js";

export const leaderboardCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("View server leaderboards.")
    .setDescriptionLocalizations(localizationsFor("leaderboard"))
    .addStringOption((opt) =>
      opt
        .setName("type")
        .setDescription("Leaderboard type")
        .setRequired(true)
        .addChoices(
          { name: "XP", value: "xp" },
          { name: "Voice", value: "voice" },
          { name: "Reputation", value: "rep" },
        ),
    ),
  module: "xp",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId) {
      await interaction.deferReply({ ephemeral: true });
      await ctx.error(t("community:xp:error:notInServer"));
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const type = interaction.options.getString("type", true);

    if (type === "rep") {
      const topMembers = await reputationService.getLeaderboard(guildId, 10);
      if (topMembers.length === 0) {
        await interaction.editReply({
          content: t("community:xp:leaderboard:empty"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const embed = new EmbedBuilder()
        .setTitle(t("community:xp:leaderboard:title", { type: "Reputation" }))
        .setDescription(
          topMembers.map((m, i) => `**${i + 1}.** <@${m.userId}> — ${m.rep} rep`).join("\n"),
        )
        .setColor(COLORS.moderation.warn)
        .setTimestamp();
      await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (type === "xp") {
      const top = await xpRepository.getLeaderboardXp(guildId, 10);
      if (top.length === 0) {
        await interaction.editReply({
          content: t("community:xp:leaderboard:empty"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const embed = new EmbedBuilder()
        .setTitle(t("community:xp:leaderboard:title", { type: "XP" }))
        .setDescription(
          top.map((m, i) => `**${i + 1}.** <@${m.userId}> — ${m.xp} XP (level ${m.level})`).join("\n"),
        )
        .setColor(COLORS.moderation.warn)
        .setTimestamp();
      await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    if (type === "voice") {
      const top = await xpRepository.getLeaderboardVoice(guildId, 10);
      if (top.length === 0) {
        await interaction.editReply({
          content: t("community:xp:leaderboard:empty"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const embed = new EmbedBuilder()
        .setTitle(t("community:xp:leaderboard:title", { type: "Voice" }))
        .setDescription(
          top.map((m, i) => `**${i + 1}.** <@${m.userId}> — ${m.voiceMinutes} voice minutes`).join("\n"),
        )
        .setColor(COLORS.moderation.warn)
        .setTimestamp();
      await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
      return;
    }

    await interaction.editReply({
      content: t("community:xp:leaderboard:error:invalidType"),
      allowedMentions: { parse: [] },
    });
  },
};
