// §17.1 Starboard — /starboard command (view, channel, emoji, threshold, selfstar, nsfw).
import { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { recordConfigChange } from "../../settings/repository.js";
import { starboardRepository } from "../index.js";

export const starboardCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("starboard")
      .setDescription("Configure the starboard.")
      .setDescriptionLocalizations(localizationsFor("starboard"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((s) =>
        s.setName("view").setDescription("View starboard settings"),
      )
      .addSubcommand((s) =>
        s
          .setName("channel")
          .setDescription("Set starboard channel")
          .addChannelOption((o) =>
            o.setName("channel").setDescription("Channel").setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("emoji")
          .setDescription("Set emoji")
          .addStringOption((o) =>
            o.setName("emoji").setDescription("Emoji").setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("threshold")
          .setDescription("Set threshold (0 = use size-tier default)")
          .addIntegerOption((o) =>
            o.setName("value").setDescription("Threshold").setRequired(true).setMinValue(0),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("selfstar")
          .setDescription("Toggle self-star")
          .addBooleanOption((o) =>
            o.setName("enabled").setDescription("Enabled").setRequired(true),
          ),
      )
      .addSubcommand((s) =>
        s
          .setName("nsfw")
          .setDescription("Toggle ignore NSFW channels")
          .addBooleanOption((o) =>
            o.setName("enabled").setDescription("Enabled").setRequired(true),
          ),
      );
  })(),
  module: "starboard",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("starboard:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;
    const subcommand = interaction.options.getSubcommand();

    try {
      const settings = await starboardRepository.getStarboardSettings(guildId);

      switch (subcommand) {
        case "view": {
          const embed = new EmbedBuilder()
            .setTitle(t("starboard:config:view:title"))
            .setColor(COLORS.info)
            .addFields(
              { name: t("starboard:config:view:enabled"), value: settings.enabled ? t("common:on") : t("common:off"), inline: true },
              { name: t("starboard:config:view:channel"), value: settings.channelId ? `<#${settings.channelId}>` : t("common:unset"), inline: true },
              { name: t("starboard:config:view:emoji"), value: settings.emoji, inline: true },
              { name: t("starboard:config:view:threshold"), value: settings.threshold > 0 ? String(settings.threshold) : t("starboard:config:view:threshold:default"), inline: true },
              { name: t("starboard:config:view:selfstar"), value: settings.allowSelfStar ? t("common:on") : t("common:off"), inline: true },
              { name: t("starboard:config:view:nsfw"), value: settings.ignoreNsfw ? t("common:on") : t("common:off"), inline: true },
            );
          await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
          return;
        }
        case "channel": {
          const channel = interaction.options.getChannel("channel", true);
          if (!channel || !channel.isTextBased()) {
            await interaction.editReply({
              content: t("starboard:config:channel:invalid"),
              allowedMentions: { parse: [] },
            });
            return;
          }
          await starboardRepository.setStarboardSettings(guildId, { channelId: channel.id });
          await recordConfigChange(guildId, actorId, "settings", "starboard.channelId", settings.channelId, channel.id);
          await interaction.editReply({
            content: t("starboard:config:channel:success", { channel: `<#${channel.id}>` }),
            allowedMentions: { parse: [] },
          });
          return;
        }
        case "emoji": {
          const emoji = interaction.options.getString("emoji", true);
          await starboardRepository.setStarboardSettings(guildId, { emoji });
          await recordConfigChange(guildId, actorId, "settings", "starboard.emoji", settings.emoji, emoji);
          await interaction.editReply({
            content: t("starboard:config:emoji:success", { emoji }),
            allowedMentions: { parse: [] },
          });
          return;
        }
        case "threshold": {
          const value = interaction.options.getInteger("value", true);
          await starboardRepository.setStarboardSettings(guildId, { threshold: value });
          await recordConfigChange(guildId, actorId, "settings", "starboard.threshold", settings.threshold, value);
          await interaction.editReply({
            content: t("starboard:config:threshold:success", { threshold: value }),
            allowedMentions: { parse: [] },
          });
          return;
        }
        case "selfstar": {
          const enabled = interaction.options.getBoolean("enabled", true);
          await starboardRepository.setStarboardSettings(guildId, { allowSelfStar: enabled });
          await recordConfigChange(guildId, actorId, "settings", "starboard.allowSelfStar", settings.allowSelfStar, enabled);
          await interaction.editReply({
            content: t("starboard:config:selfstar:success", { state: enabled ? t("common:on") : t("common:off") }),
            allowedMentions: { parse: [] },
          });
          return;
        }
        case "nsfw": {
          const enabled = interaction.options.getBoolean("enabled", true);
          await starboardRepository.setStarboardSettings(guildId, { ignoreNsfw: enabled });
          await recordConfigChange(guildId, actorId, "settings", "starboard.ignoreNsfw", settings.ignoreNsfw, enabled);
          await interaction.editReply({
            content: t("starboard:config:nsfw:success", { state: enabled ? t("common:on") : t("common:off") }),
            allowedMentions: { parse: [] },
          });
          return;
        }
      }
    } catch {
      await interaction.editReply({
        content: t("starboard:error:failed"),
        allowedMentions: { parse: [] },
      });
    }
  },
};