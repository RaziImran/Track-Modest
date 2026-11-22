// §20 Reputation — /thanks @user [reason]
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { reputationService } from "../index.js";

export const thanksCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("thanks")
    .setDescription("Give reputation to a helpful user.")
    .setDescriptionLocalizations(localizationsFor("rep:thanks"))
    .addUserOption((opt) =>
      opt.setName("user").setDescription("User to thank").setRequired(true),
    )
    .addStringOption((opt) =>
      opt.setName("reason").setDescription("Reason for thanking them").setRequired(false),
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

    const targetUser = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? undefined;

    if (targetUser.id === interaction.user.id) {
      await ctx.error(t("rep:error:cannotThankSelf"));
      return;
    }
    if (targetUser.bot) {
      await ctx.error(t("rep:error:cannotThankBot"));
      return;
    }

    const result = await reputationService.award({
      guildId,
      userId: targetUser.id,
      source: "thanks",
      baseAmount: 5,
      ref: interaction.user.id,
    });

    if (result.skipped) {
      await ctx.error(t("rep:thanks:skipped", { reason: result.skipReason ?? "caps" }));
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(t("rep:thanks:title"))
      .setDescription(
        t("rep:thanks:body", {
          giver: `<@${interaction.user.id}>`,
          receiver: `<@${targetUser.id}>`,
          amount: result.delta,
          reason: reason ?? "",
          newRep: result.newRep,
        }),
      )
      .setColor(COLORS.moderation.warn)
      .setTimestamp();

    await interaction.reply({ embeds: [embed], ephemeral: true, allowedMentions: { parse: [] } });
  },
};
