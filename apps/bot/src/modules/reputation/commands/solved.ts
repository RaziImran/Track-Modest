// §20 Reputation — /solved @helper (helper earns +10).
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { reputationService } from "../index.js";

export const solvedCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("solved")
    .setDescription("Mark a thread as solved and award rep to the helper.")
    .setDescriptionLocalizations(localizationsFor("rep:solved"))
    .addUserOption((opt) =>
      opt.setName("helper").setDescription("User who helped solve the issue").setRequired(true),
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

    const helper = interaction.options.getUser("helper", true);

    if (helper.id === interaction.user.id) {
      await ctx.error(t("rep:error:cannotSolveSelf"));
      return;
    }
    if (helper.bot) {
      await ctx.error(t("rep:error:cannotSolveBot"));
      return;
    }

    const result = await reputationService.award({
      guildId,
      userId: helper.id,
      source: "helper",
      baseAmount: 10,
    });

    if (result.skipped) {
      await ctx.error(t("rep:solved:skipped", { reason: result.skipReason ?? "caps" }));
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(t("rep:solved:title"))
      .setDescription(
        t("rep:solved:body", {
          asker: `<@${interaction.user.id}>`,
          helper: `<@${helper.id}>`,
          amount: result.delta,
          newRep: result.newRep,
        }),
      )
      .setColor(COLORS.moderation.warn)
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true, allowedMentions: { parse: [] } });
  },
};
