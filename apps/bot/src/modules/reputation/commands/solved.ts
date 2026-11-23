// §20 Reputation — /solved @helper (helper earns +10).
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { reputationService } from "../index.js";
import { awardHelperRep } from "../helpChannels.js";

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
    const askerId = interaction.user.id;

    const outcome = await awardHelperRep(
      {
        award: (input) => reputationService.award(input),
        isBot: (userId) => {
          if (userId === helper.id) return helper.bot === true;
          return interaction.client.users.cache.get(userId)?.bot ?? false;
        },
      },
      { guildId, askerId, helperId: helper.id },
    );

    if (!outcome.ok) {
      const key =
        outcome.reason === "self"
          ? "rep:error:cannotSolveSelf"
          : outcome.reason === "bot"
            ? "rep:error:cannotSolveBot"
            : "rep:error:notInServer";
      await ctx.error(t(key));
      return;
    }

    const result = outcome.result;
    if (result.skipped) {
      await ctx.error(t("rep:solved:skipped", { reason: result.skipReason ?? "caps" }));
      return;
    }

    const embed = new EmbedBuilder()
      .setTitle(t("rep:solved:title"))
      .setDescription(
        t("rep:solved:body", {
          asker: `<@${askerId}>`,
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
