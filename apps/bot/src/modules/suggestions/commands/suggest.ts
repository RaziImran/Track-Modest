// §17.5 Suggestions — /suggest command.
import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  type ChatInputCommandInteraction,
  type Guild,
  type TextChannel,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { suggestionsRepository, buildSuggestionMessage } from "../index.js";
import type { SuggestionData } from "../schemas.js";

export const suggestCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("suggest")
    .setDescription("Submit a suggestion for the server.")
    .addStringOption((option) =>
      option
        .setName("text")
        .setDescription("Your suggestion")
        .setRequired(true)
        .setMaxLength(2000),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages),
  module: "suggestions",
  staffLevel: "none",
  defaultMemberPermissions: PermissionFlagsBits.SendMessages,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild as Guild | null;
    if (!guild) {
      await ctx.error(t("suggestions:error.notInServer"));
      return;
    }

    const content = interaction.options.getString("text", true);
    const guildId = guild.id;
    const authorId = interaction.user.id;

    // Check if suggestions are enabled
    const settings = await suggestionsRepository.getSuggestionSettings(guildId);
    if (!settings.enabled) {
      await ctx.error(t("suggestions:error.disabled"));
      return;
    }

    // Check if channel is configured
    if (!settings.channelId) {
      await ctx.error(t("suggestions:error.noChannel"));
      return;
    }

    // Create the suggestion
    const suggestion = await suggestionsRepository.createSuggestion({
      guildId,
      authorId,
      content,
    });

    // Get the suggestions channel
    const channel = await guild.channels.fetch(settings.channelId).catch(() => null);
    if (!channel || channel.type !== ChannelType.GuildText) {
      await ctx.error(t("suggestions:error.invalidChannel"));
      return;
    }

    const textChannel = channel as TextChannel;

    // Build embed data
    const embedData = {
      number: suggestion.number,
      authorId: suggestion.authorId,
      content: suggestion.content,
      upCount: 0,
      downCount: 0,
      status: suggestion.status as SuggestionData["status"],
      staffNote: suggestion.staffNote,
      createdAt: suggestion.createdAt,
      guildId,
    };

    // Check if the user has staff permissions for button visibility
    const member = await guild.members.fetch(authorId).catch(() => null);
    const isStaff = member?.permissions.has(PermissionFlagsBits.ManageMessages) ?? false;

    // Build the message
    const messageData = buildSuggestionMessage(embedData, guild, isStaff);

    // Send the suggestion message
    const sentMessage = await textChannel.send({
      embeds: messageData.embeds,
      components: messageData.components.map((c) => c.toJSON()),
      allowedMentions: { parse: [] },
    } as any).catch(() => null);

    if (!sentMessage) {
      await ctx.error(t("suggestions:error.postFailed"));
      return;
    }

    // Create a discussion thread
    await sentMessage.startThread({
      name: `Suggestion #${suggestion.number}`,
      autoArchiveDuration: 10080, // 7 days
      reason: `Discussion for suggestion #${suggestion.number}`,
    }).catch(() => null);

    // Update the suggestion with the message ID
    await suggestionsRepository.updateSuggestionMessageId(guildId, suggestion.number, sentMessage.id);

    await ctx.success(t("suggestions:success.created", { number: suggestion.number, channel: `<#${textChannel.id}>` }));
  },
};