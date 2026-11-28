// §18.4 Embed builder — /embed send|quick commands.
import {
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { embedBuilderRepository } from "../index.js";
import { buildEmbedPreview, normalizeEmbed, validateEmbed } from "../service.js";
import type { EmbedData } from "../schemas.js";

export const embedCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("embed")
      .setDescription("Send or build embeds")
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("send")
          .setDescription("Send a saved embed to a channel")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Channel to send the embed in").addChannelTypes(ChannelType.GuildText).setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("name").setDescription("Name of the saved embed to send").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("quick")
          .setDescription("Quickly build and send an embed (title, description, colour)")
          .addStringOption((opt) =>
            opt.setName("title").setDescription("Embed title").setRequired(true).setMaxLength(256),
          )
          .addStringOption((opt) =>
            opt.setName("description").setDescription("Embed description").setRequired(true).setMaxLength(4096),
          )
          .addStringOption((opt) =>
            opt.setName("color").setDescription("Hex colour (e.g. 5865f2)").setRequired(false).setMaxLength(6),
          ),
      );
  })(),
  module: "embedbuilder",
  staffLevel: "moderator",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("embedbuilder:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "send":
        await handleSend(interaction, t, guild.id);
        break;
      case "quick":
        await handleQuick(interaction, t);
        break;
    }
  },
};

async function handleSend(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const channel = interaction.options.getChannel("channel", true);
  const name = interaction.options.getString("name", true);

  const saved = await embedBuilderRepository.getSaved(guildId, name);
  if (!saved) {
    await interaction.editReply({ content: t("embedbuilder:error:notFound", { name }), allowedMentions: { parse: [] } });
    return;
  }

  const embedData = normalizeEmbed(saved.embed);
  const validation = validateEmbed(embedData);
  if (!validation.valid) {
    await interaction.editReply({ content: t("embedbuilder:error:invalid", { error: validation.error }), allowedMentions: { parse: [] } });
    return;
  }

  const embed = buildEmbed(embedData);
  const textChannel = channel as { send: (args: { embeds: unknown[]; allowedMentions: { parse: [] } }) => Promise<unknown> };
  await textChannel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null);

  await interaction.editReply({ content: t("embedbuilder:success:sent", { name, channel: `<#${channel.id}>` }), allowedMentions: { parse: [] } });
}

async function handleQuick(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const title = interaction.options.getString("title", true);
  const description = interaction.options.getString("description", true);
  const colorStr = interaction.options.getString("color");

  let color: number | undefined;
  if (colorStr) {
    const parsed = parseInt(colorStr, 16);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 0xffffff) {
      await interaction.editReply({ content: t("embedbuilder:error:invalidColor"), allowedMentions: { parse: [] } });
      return;
    }
    color = parsed;
  }

  const embedData: EmbedData = { title, description, color };
  const validation = validateEmbed(embedData);
  if (!validation.valid) {
    await interaction.editReply({ content: t("embedbuilder:error:invalid", { error: validation.error }), allowedMentions: { parse: [] } });
    return;
  }

  const embed = buildEmbed(normalizeEmbed(embedData));
  await interaction.editReply({ content: "", embeds: [embed as any], allowedMentions: { parse: [] } });
}

function buildEmbed(data: EmbedData): EmbedBuilder {
  const embed = new EmbedBuilder();
  if (data.title) embed.setTitle(data.title);
  if (data.description) embed.setDescription(data.description);
  if (data.color !== undefined && data.color !== null) embed.setColor(data.color);
  if (data.author) {
    embed.setAuthor({ name: data.author.name, url: data.author.url ?? undefined, iconURL: data.author.icon_url ?? undefined });
  }
  if (data.fields) {
    for (const field of data.fields) {
      embed.addFields({ name: field.name, value: field.value, inline: field.inline });
    }
  }
  if (data.footer) {
    embed.setFooter({ text: data.footer.text, iconURL: data.footer.icon_url ?? undefined });
  }
  if (data.image) {
    embed.setImage(data.image.url);
  }
  if (data.thumbnail) {
    embed.setThumbnail(data.thumbnail.url);
  }
  if (data.timestamp) {
    embed.setTimestamp();
  }
  return embed;
}

export { buildEmbedPreview, validateEmbed, normalizeEmbed };
