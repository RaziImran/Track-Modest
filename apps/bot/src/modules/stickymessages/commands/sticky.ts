// §18.6 Sticky messages — /sticky set|remove|list commands.
import {
  SlashCommandBuilder,
  ChannelType,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { stickyMessagesRepository } from "../index.js";
import { validateStickyContent } from "../service.js";
import type { StickyMessageContent } from "../schemas.js";

export const stickyCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("sticky")
      .setDescription("Manage sticky messages in channels")
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("set")
          .setDescription("Set a sticky message in a channel")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Channel for the sticky message").addChannelTypes(ChannelType.GuildText).setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("message").setDescription("Sticky message content").setRequired(true).setMaxLength(2000),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove the sticky message from a channel")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Channel to remove sticky from").addChannelTypes(ChannelType.GuildText).setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List sticky messages for this server"),
      );
  })(),
  module: "stickymessages",
  staffLevel: "moderator",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("stickymessages:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "set":
        await handleSet(interaction, t, guild.id);
        break;
      case "remove":
        await handleRemove(interaction, t, guild.id);
        break;
      case "list":
        await handleList(interaction, t, guild.id);
        break;
    }
  },
};

async function handleSet(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const channel = interaction.options.getChannel("channel", true);
  const message = interaction.options.getString("message", true);

  const content: StickyMessageContent = { content: message };
  const validation = validateStickyContent(content);
  if (!validation.valid) {
    await interaction.editReply({ content: t("stickymessages:error:invalid", { error: validation.error }), allowedMentions: { parse: [] } });
    return;
  }

  await stickyMessagesRepository.setSticky({ guildId, channelId: channel.id, content });

  await interaction.editReply({
    content: t("stickymessages:success:set", { channel: `<#${channel.id}>` }),
    allowedMentions: { parse: [] },
  });
}

async function handleRemove(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const channel = interaction.options.getChannel("channel", true);

  const removed = await stickyMessagesRepository.removeSticky(guildId, channel.id);
  if (!removed) {
    await interaction.editReply({ content: t("stickymessages:error:none"), allowedMentions: { parse: [] } });
    return;
  }

  await interaction.editReply({
    content: t("stickymessages:success:removed", { channel: `<#${channel.id}>` }),
    allowedMentions: { parse: [] },
  });
}

async function handleList(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const stickies = await stickyMessagesRepository.listStickies(guildId);
  if (stickies.length === 0) {
    await interaction.editReply({ content: t("stickymessages:list:none"), allowedMentions: { parse: [] } });
    return;
  }
  const lines = stickies.map((s) => `• <#${s.channelId}> — ${(s.content as { content?: string }).content ?? "(embed)"}`);
  await interaction.editReply({ content: t("stickymessages:list:header", { count: stickies.length }) + "\n" + lines.join("\n"), allowedMentions: { parse: [] } });
}
