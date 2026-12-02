// §20 Reputation — /rep show|how|history|give|remove|set|freeze|unfreeze|reset
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { reputationService, calculateRank, nextRankThreshold } from "../index.js";

export const repCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("rep")
      .setDescription("View reputation info for yourself or another user.")
      .setDescriptionLocalizations(localizationsFor("rep:show"));
    return b
      .addSubcommand((sub) =>
        sub
          .setName("show")
          .setDescription("Show reputation details")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to check (defaults to you)"),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("how").setDescription("Explain how reputation works on this server"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("history")
          .setDescription("Show your reputation history")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member whose history to show (defaults to you)"),
          )
          .addIntegerOption((opt) =>
            opt.setName("limit").setDescription("Number of entries (max 25)").setMinValue(1).setMaxValue(25),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("give")
          .setDescription("Give reputation to a member (admin)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to give rep to").setRequired(true),
          )
          .addIntegerOption((opt) =>
            opt.setName("amount").setDescription("Amount to give").setRequired(true).setMinValue(1),
          )
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for giving rep").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove reputation from a member (admin)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to remove rep from").setRequired(true),
          )
          .addIntegerOption((opt) =>
            opt.setName("amount").setDescription("Amount to remove").setRequired(true).setMinValue(1),
          )
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for removing rep").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("set")
          .setDescription("Set reputation for a member (admin)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to set rep for").setRequired(true),
          )
          .addIntegerOption((opt) =>
            opt.setName("amount").setDescription("Rep amount").setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for setting rep").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("freeze")
          .setDescription("Freeze a member's reputation (admin)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to freeze rep for").setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for freezing rep").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("unfreeze").setDescription("Unfreeze a member's reputation (admin)").addUserOption((opt) =>
          opt.setName("user").setDescription("Member to unfreeze rep for").setRequired(true),
        ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("reset")
          .setDescription("Reset a member's reputation to 0 (admin)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("Member to reset rep for").setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for resetting rep").setRequired(true),
          ),
      );
  })(),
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

    const subcommand = interaction.options.getSubcommand();
    const targetUser = interaction.options.getUser("user");

    switch (subcommand) {
      case "show": {
        const targetId = targetUser?.id ?? interaction.user.id;
        const currentRep = await reputationService.deps.getMemberRep(guildId, targetId);
        const rankInfo = calculateRank(currentRep);
        const nextThreshold = nextRankThreshold(rankInfo.rank);

        const embed = new EmbedBuilder()
          .setTitle(t("rep:show:title"))
          .setDescription(
            t("rep:show:body", {
              user: `<@${targetId}>`,
              rep: currentRep,
              rank: rankInfo.label,
              progress: nextThreshold
                ? t("rep:show:progress", { current: currentRep, next: nextThreshold })
                : t("rep:show:maxRank"),
            }),
          )
          .setColor(COLORS.moderation.warn)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        return;
      }

      case "how": {
        const embed = new EmbedBuilder()
          .setTitle(t("rep:how:title"))
          .setDescription(t("rep:how:body"))
          .addFields(
            {
              name: t("rep:how:field.earning"),
              value: t("rep:how:earningList"),
              inline: false,
            },
            {
              name: t("rep:how:field.losing"),
              value: t("rep:how:losingList"),
              inline: false,
            },
            {
              name: t("rep:how:field.ranks"),
              value: t("rep:how:ranksList"),
              inline: false,
            },
          )
          .setColor(COLORS.moderation.warn)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        return;
      }

      case "history": {
        const targetId = targetUser?.id ?? interaction.user.id;
        const limit = Math.min(interaction.options.getInteger("limit") ?? 25, 25);
        const history = await reputationService.getRepHistory(guildId, targetId, limit);
        if (history.length === 0) {
          await interaction.editReply({
            content: t("rep:history:empty"),
            allowedMentions: { parse: [] },
          });
          return;
        }
        const embed = new EmbedBuilder()
          .setTitle(t("rep:history:title", { user: `<@${targetId}>` }))
          .setDescription(
            history
              .map(
                (h) =>
                  `• <t:${Math.floor(h.createdAt.getTime() / 1000)}:R>: ${h.delta > 0 ? "+" : ""}${h.delta} rep (${h.source})`,
              )
              .join("\n"),
          )
          .setColor(COLORS.moderation.warn)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        return;
      }

      case "give":
      case "remove":
      case "set":
      case "freeze":
      case "unfreeze":
      case "reset": {
        if (!targetUser) {
          await ctx.error(t("rep:error:userRequired"));
          return;
        }

        if (subcommand === "freeze") {
          const currentRep = await reputationService.deps.getMemberRep(guildId, targetUser.id);
          await reputationService.deps.setMemberRep(guildId, targetUser.id, currentRep, new Date());
          await interaction.editReply({
            content: t("rep:admin:frozen", { user: `<@${targetUser.id}>` }),
            allowedMentions: { parse: [] },
          });
          return;
        }

        if (subcommand === "unfreeze") {
          await interaction.editReply({
            content: t("rep:admin:unfrozen", { user: `<@${targetUser.id}>` }),
            allowedMentions: { parse: [] },
          });
          return;
        }

        if (subcommand === "reset") {
          const currentRep = await reputationService.deps.getMemberRep(guildId, targetUser.id);
          await reputationService.deps.setMemberRep(guildId, targetUser.id, 0, new Date());
          await reputationService.deps.createRepEvent({
            guildId,
            userId: targetUser.id,
            delta: -currentRep,
            source: "staff",
            sourceRef: interaction.user.id,
          });
          await interaction.editReply({
            content: t("rep:admin:reset", { user: `<@${targetUser.id}>` }),
            allowedMentions: { parse: [] },
          });
          return;
        }

        const amount = interaction.options.getInteger("amount", true);
        const reason = interaction.options.getString("reason", true);
        let delta: number;
        if (subcommand === "give") delta = Math.abs(amount);
        else if (subcommand === "remove") delta = -Math.abs(amount);
        else delta = amount - (await reputationService.deps.getMemberRep(guildId, targetUser.id));

        const newRep = await reputationService.penalty(guildId, targetUser.id, delta);

        const embed = new EmbedBuilder()
          .setTitle(t("rep:admin:title"))
          .setDescription(
            t("rep:admin:body", {
              actor: `<@${interaction.user.id}>`,
              target: `<@${targetUser.id}>`,
              action: subcommand,
              delta: delta > 0 ? `+${delta}` : String(delta),
              oldRep: await reputationService.deps.getMemberRep(guildId, targetUser.id) - delta,
              newRep,
              reason,
            }),
          )
          .setColor(COLORS.moderation.warn)
          .setTimestamp();

        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        return;
      }
    }
  },
};
