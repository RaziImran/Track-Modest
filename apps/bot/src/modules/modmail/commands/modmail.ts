// §18.2 Modmail — slash commands: /modmail close, block, unblock, settings
import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { modmailRepository } from "../index.js";
import { validateModmailSettings, MODMAIL_PREFIX } from "../service.js";
import type { ModmailSettings } from "../schemas.js";

export const modmailCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("modmail")
      .setDescription("Manage modmail settings and threads")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("close")
          .setDescription("Close the current modmail thread")
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for closing").setMaxLength(500).setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("block")
          .setDescription("Block a user from using modmail")
          .addUserOption((opt) => opt.setName("user").setDescription("User to block").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("unblock")
          .setDescription("Unblock a user from modmail")
          .addUserOption((opt) => opt.setName("user").setDescription("User to unblock").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("settings")
          .setDescription("View or configure modmail settings")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Modmail channel (where threads are created)").addChannelTypes(ChannelType.GuildText).setRequired(false),
          )
          .addStringOption((opt) =>
            opt
              .setName("reply_mode")
              .setDescription("Reply mode: 'all' relays all staff messages, 'prefix' only relays messages starting with !r")
              .addChoices({ name: "All staff messages", value: "all" }, { name: "Prefix only (!r)", value: "prefix" })
              .setRequired(false),
          )
          .addBooleanOption((opt) =>
            opt.setName("anonymous").setDescription("Make staff replies anonymous (show as 'Staff')").setRequired(false),
          )
          .addBooleanOption((opt) =>
            opt.setName("enabled").setDescription("Enable or disable modmail").setRequired(false),
          ),
      );
  })(),
  module: "modmail",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("modmail:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "close":
        await handleClose(interaction, t);
        break;
      case "block":
        await handleBlock(interaction, t);
        break;
      case "unblock":
        await handleUnblock(interaction, t);
        break;
      case "settings":
        await handleSettings(interaction, t);
        break;
    }
  },
};

async function handleClose(interaction: ChatInputCommandInteraction, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const channel = interaction.channel;
  if (!channel || !channel.isThread()) {
    await interaction.editReply({ content: t("modmail:close:notInThread"), allowedMentions: { parse: [] } });
    return;
  }

  const threadData = await modmailRepository.getThreadByThreadId(channel.id);
  if (!threadData || threadData.status !== "open") {
    await interaction.editReply({ content: t("modmail:close:notModmailThread"), allowedMentions: { parse: [] } });
    return;
  }

  const reason = interaction.options.getString("reason") ?? t("modmail:close:noReason");

  // Close in database
  await modmailRepository.closeThread(channel.id);

  // Notify user via DM
  const user = await interaction.client.users.fetch(threadData.userId).catch(() => null);
  if (user) {
    const embed = new EmbedBuilder()
      .setTitle(t("modmail:close:dmTitle"))
      .setDescription(t("modmail:close:dmBody", { reason }))
      .setColor(0xffaa00); // warning color
    await user.send({ embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } }).catch(() => null);
  }

  // Archive the thread
  await channel.setArchived(true).catch(() => null);

  await interaction.editReply({
    content: t("modmail:close:success", { reason }),
    allowedMentions: { parse: [] },
  });
}

async function handleBlock(interaction: ChatInputCommandInteraction, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const guild = interaction.guild!;
  const targetUser = interaction.options.getUser("user", true);

  const member = await guild.members.fetch(targetUser.id).catch(() => null);
  if (!member) {
    await interaction.editReply({ content: t("modmail:block:notInServer"), allowedMentions: { parse: [] } });
    return;
  }

  // Check if target is staff (has ManageMessages)
  if (member.permissions.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.editReply({ content: t("modmail:block:cannotBlockStaff"), allowedMentions: { parse: [] } });
    return;
  }

  await modmailRepository.blockUser(guild.id, targetUser.id);

  await interaction.editReply({
    content: t("modmail:block:success", { user: targetUser.tag }),
    allowedMentions: { parse: [] },
  });
}

async function handleUnblock(interaction: ChatInputCommandInteraction, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const guild = interaction.guild!;
  const targetUser = interaction.options.getUser("user", true);

  await modmailRepository.unblockUser(guild.id, targetUser.id);

  await interaction.editReply({
    content: t("modmail:unblock:success", { user: targetUser.tag }),
    allowedMentions: { parse: [] },
  });
}

async function handleSettings(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const guild = interaction.guild!;
  const channel = interaction.options.getChannel("channel");
  const replyMode = interaction.options.getString("reply_mode") as "all" | "prefix" | null;
  const anonymous = interaction.options.getBoolean("anonymous");
  const enabled = interaction.options.getBoolean("enabled");

  const currentSettings = await modmailRepository.getModmailSettings(guild.id);

  // If no options provided, show current settings
  if (!channel && !replyMode && anonymous === null && enabled === null) {
    await showSettings(interaction, currentSettings, t);
    return;
  }

  // Validate new settings
  const newSettings: Partial<ModmailSettings> = {
    ...currentSettings,
    ...(channel !== null ? { channelId: channel?.id } : {}),
    ...(replyMode !== null ? { replyMode } : {}),
    ...(anonymous !== null ? { anonymousReplies: anonymous } : {}),
    ...(enabled !== null ? { enabled } : {}),
  };

  const errors = validateModmailSettings(newSettings);
  if (errors.length > 0) {
    await interaction.editReply({ content: errors.map((e) => t(e)).join("\n"), allowedMentions: { parse: [] } });
    return;
  }

  // Apply settings
  await modmailRepository.setModmailSettings(guild.id, newSettings);

  const updated = await modmailRepository.getModmailSettings(guild.id);
  await showSettings(interaction, updated, t, t("modmail:settings:updated"));
}

async function showSettings(
  interaction: ChatInputCommandInteraction,
  settings: ModmailSettings,
  t: (key: string, params?: Record<string, unknown>) => string,
  extraMessage?: string,
): Promise<void> {
  const channel = settings.channelId ? `<#${settings.channelId}>` : t("modmail:settings:noChannel");
  const replyModeLabel = settings.replyMode === "all" ? t("modmail:settings:replyModeAll") : t("modmail:settings:replyModePrefix");

  const embed = new EmbedBuilder()
    .setTitle(t("modmail:settings:title"))
    .setColor(0x5865f2) // info color
    .addFields(
      { name: t("modmail:settings:fieldEnabled"), value: settings.enabled ? t("common:yes") : t("common:no"), inline: true },
      { name: t("modmail:settings:fieldChannel"), value: channel, inline: true },
      { name: t("modmail:settings:fieldReplyMode"), value: replyModeLabel, inline: true },
      { name: t("modmail:settings:fieldAnonymous"), value: settings.anonymousReplies ? t("common:yes") : t("common:no"), inline: true },
    )
    .setFooter({ text: `Prefix: ${MODMAIL_PREFIX}` });

  const content = extraMessage ?? "";
  await interaction.editReply({ content, embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } });
}