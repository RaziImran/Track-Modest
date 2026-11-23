// §18.1 Tickets — /ticket command (panel | close | add | claim).
// Operates on the ticket bound to the current channel (except `panel`).
import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  type GuildMember,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { ticketsRepository, buildTicketPanel } from "../index.js";
import { checkClaimPermission } from "../service.js";

export const ticketCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("ticket")
      .setDescription("Open and manage support tickets.")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels);
    return b
      .addSubcommand((sub) =>
        sub.setName("panel").setDescription("Post the ticket panel in this channel."),
      )
      .addSubcommand((sub) =>
        sub
          .setName("close")
          .setDescription("Close the ticket in this channel.")
          .addStringOption((opt) =>
            opt.setName("reason").setDescription("Reason for closing").setRequired(false).setMaxLength(400),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Add a user to this ticket.")
          .addUserOption((opt) => opt.setName("user").setDescription("User to add").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub.setName("claim").setDescription("Claim this ticket."),
      );
  })(),
  module: "tickets",
  staffLevel: "helper",
  defaultMemberPermissions: PermissionFlagsBits.ManageChannels,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as import("discord.js").ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    const channel = interaction.channel;
    if (!guild || !channel) {
      await interaction.editReply({ content: t("tickets:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }
    const guildId = guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === "panel") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.editReply({ content: t("tickets:error:noPermission"), allowedMentions: { parse: [] } });
        return;
      }
      const settings = await ticketsRepository.getTicketSettings(guildId);
      const panel = buildTicketPanel(settings);
      const sent = await (channel as any).send({
        ...panel,
        allowedMentions: { parse: [] },
      });
      await interaction.editReply({ content: t("tickets:panel:posted"), allowedMentions: { parse: [] } });
      return void sent;
    }

    // The remaining subcommands operate on the ticket bound to this channel.
    const ticket = await ticketsRepository.getTicketByChannelId(channel.id);
    if (!ticket || ticket.status === "closed") {
      await interaction.editReply({ content: t("tickets:error:notATicket"), allowedMentions: { parse: [] } });
      return;
    }

    if (sub === "claim") {
      const member = interaction.member as GuildMember;
      const settings = await ticketsRepository.getTicketSettings(guildId);
      const category = settings.categories.find((c) => c.id === ticket.category);
      const memberRoleIds = [...member.roles.cache.keys()];
      if (!checkClaimPermission(member.id, ticket.claimedBy, category?.staffRoleIds ?? [], memberRoleIds)) {
        await interaction.editReply({ content: t("tickets:error:cannotClaim"), allowedMentions: { parse: [] } });
        return;
      }
      await ticketsRepository.claimTicket(ticket.id, member.id);
      await interaction.editReply({ content: t("tickets:claimed", { staff: `<@${member.id}>` }), allowedMentions: { parse: [] } });
      return;
    }

    if (sub === "add") {
      const user = interaction.options.getUser("user", true);
      try {
        if (
          channel.type === ChannelType.PrivateThread ||
          channel.type === ChannelType.PublicThread ||
          channel.type === ChannelType.AnnouncementThread
        ) {
          await (channel as import("discord.js").ThreadChannel).members.add(user.id);
        } else {
          await (channel as import("discord.js").TextChannel).permissionOverwrites.edit(user.id, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
            AttachFiles: true,
          });
        }
        await interaction.editReply({ content: t("tickets:adduser:added", { user: `<@${user.id}>` }), allowedMentions: { parse: [] } });
      } catch {
        await interaction.editReply({ content: t("tickets:adduser:failed"), allowedMentions: { parse: [] } });
      }
      return;
    }

    if (sub === "close") {
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`ticket:confirmclose:${ticket.id}`).setLabel(t("tickets:button:confirmClose")).setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`ticket:cancelclose:${ticket.id}`).setLabel(t("tickets:button:cancel")).setStyle(ButtonStyle.Secondary),
      );
      await interaction.editReply({
        content: t("tickets:close:confirmPrompt"),
        components: [row as any],
        allowedMentions: { parse: [] },
      });
    }
  },
};