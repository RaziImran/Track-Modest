// §19.1 Social feeds — /feed add|remove|list commands.
import {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { localizationsFor } from "@modest/i18n";
import { socialFeedsRepository } from "../repository.js";
import { checkFeedLimit, pollIntervalMinutes, validateSource } from "../service.js";
import { FEED_TYPES, type FeedType } from "../schemas.js";

export const feedCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("feed")
      .setDescription("Manage social feeds (YouTube, Twitch, RSS, Reddit).")
      .setDescriptionLocalizations(localizationsFor("feed"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Add a social feed to a channel.")
          .addStringOption((opt) =>
            opt
              .setName("type")
              .setDescription("Feed type")
              .setRequired(true)
              .addChoices(...FEED_TYPES.map((t) => ({ name: t, value: t }))),
          )
          .addStringOption((opt) =>
            opt
              .setName("source")
              .setDescription("Channel URL/ID, Twitch login, RSS URL, or subreddit")
              .setRequired(true)
              .setMaxLength(500),
          )
          .addChannelOption((opt) =>
            opt
              .setName("channel")
              .setDescription("Channel to post new items in")
              .addChannelTypes(ChannelType.GuildText)
              .setRequired(true),
          )
          .addStringOption((opt) =>
            opt
              .setName("template")
              .setDescription("Template: {title}, {url}, {author}")
              .setMaxLength(1024),
          )
          .addRoleOption((opt) =>
            opt.setName("ping").setDescription("Optional role to ping on new items"),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove a feed by its ID.")
          .addIntegerOption((opt) =>
            opt.setName("id").setDescription("Feed ID").setRequired(true).setMinValue(1),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List social feeds for this server."),
      );
  })(),
  module: "socialfeeds",
  staffLevel: "admin",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("socialfeeds:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    switch (sub) {
      case "add":
        await handleAdd(interaction, guild.id, t);
        return;
      case "remove":
        await handleRemove(interaction, guild.id, t);
        return;
      case "list":
        await handleList(interaction, guild.id, t);
        return;
      default:
        await interaction.editReply({
          content: t("socialfeeds:error:failed"),
          allowedMentions: { parse: [] },
        });
    }
  },
};

async function handleAdd(
  interaction: ChatInputCommandInteraction,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const type = interaction.options.getString("type", true) as FeedType;
  const source = interaction.options.getString("source", true);
  const channel = interaction.options.getChannel("channel", true);
  const template = interaction.options.getString("template");
  const pingRole = interaction.options.getRole("ping");

  const validation = validateSource(type, source);
  if (!validation.valid) {
    await interaction.editReply({
      content: t(`socialfeeds:error:${validation.error ?? "invalidSource"}`),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const count = await socialFeedsRepository.countByGuild(guildId);
  const limit = checkFeedLimit(count);
  if (!limit.allowed) {
    await interaction.editReply({
      content: t("socialfeeds:error:limit", { limit: limit.limit }),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const feed = await socialFeedsRepository.create({
    guildId,
    type,
    source: validation.normalized ?? source,
    channelId: channel.id,
    message: template ?? null,
    pingRoleId: pingRole?.id ?? null,
  });

  await interaction.editReply({
    content: t("socialfeeds:success:added", {
      id: feed.id,
      type,
      minutes: pollIntervalMinutes(type),
    }),
    allowedMentions: { parse: [] },
  });
}

async function handleRemove(
  interaction: ChatInputCommandInteraction,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const id = interaction.options.getInteger("id", true);
  const removed = await socialFeedsRepository.remove(id, guildId);
  if (!removed) {
    await interaction.editReply({
      content: t("socialfeeds:error:notFound"),
      allowedMentions: { parse: [] },
    });
    return;
  }
  await interaction.editReply({
    content: t("socialfeeds:success:removed", { id }),
    allowedMentions: { parse: [] },
  });
}

async function handleList(
  interaction: ChatInputCommandInteraction,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const feeds = await socialFeedsRepository.listByGuild(guildId);
  if (feeds.length === 0) {
    await interaction.editReply({
      content: t("socialfeeds:list:none"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(t("socialfeeds:list:title"))
    .setColor(COLORS.info)
    .setDescription(
      feeds
        .map(
          (f) =>
            `\`#${f.id}\` **${f.type}** → <#${f.channelId}> · \`${f.source}\` · ${t("socialfeeds:list:interval", { minutes: pollIntervalMinutes(f.type) })}`,
        )
        .join("\n"),
    );

  await interaction.editReply({ embeds: [embed as any], allowedMentions: { parse: [] } });
}