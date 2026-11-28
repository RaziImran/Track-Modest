// §19.2 Outgoing webhooks — /webhook add|remove|list|test commands.
import {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { outgoingWebhookRepository } from "../repository.js";
import { generateWebhookSecret, isValidWebhookUrl } from "../service.js";

export const webhookCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("webhook")
      .setDescription("Manage outgoing webhooks for moderation events.")
      .setDescriptionLocalizations(localizationsFor("webhook"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Add an outgoing webhook URL")
          .addStringOption((opt) =>
            opt.setName("url").setDescription("HTTPS URL to receive events").setRequired(true).setMaxLength(500),
          )
          .addStringOption((opt) =>
            opt
              .setName("name")
              .setDescription("Friendly label for this webhook")
              .setRequired(false)
              .setMaxLength(100),
          )
          .addChannelOption((opt) =>
            opt
              .setName("channel")
              .setDescription("Discord channel where events originate")
              .addChannelTypes(ChannelType.GuildText),
          )
          .addStringOption((opt) =>
            opt
              .setName("events")
              .setDescription("Event types (comma-separated): mod_action, mod_notice, mod_undo, automod_hit, report_escalated")
              .setRequired(false)
              .setMaxLength(200),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove an outgoing webhook by ID")
          .addStringOption((opt) => opt.setName("id").setDescription("Webhook ID").setRequired(true)),
      )
      .addSubcommand((sub) => sub.setName("list").setDescription("List outgoing webhooks for this server."))
      .addSubcommand((sub) =>
        sub
          .setName("test")
          .setDescription("Send a test event to a webhook")
          .addStringOption((opt) => opt.setName("id").setDescription("Webhook ID").setRequired(true)),
      );
  })(),
  module: "webhooks",
  staffLevel: "admin",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: "This command must be run in a server." });
      return;
    }

    if (sub === "add") {
      const url = interaction.options.getString("url", true);
      if (!isValidWebhookUrl(url)) {
        await interaction.editReply({ content: "Invalid webhook URL. Must be http or https." });
        return;
      }
      const name = interaction.options.getString("name") ?? undefined;
      const channelId = interaction.options.getChannel("channel")?.id ?? undefined;
      const eventsRaw = interaction.options.getString("events") ?? "mod_action,mod_notice";
      const events = eventsRaw.split(",").map((e) => e.trim()).filter(Boolean) as ("mod_action" | "mod_notice" | "mod_undo" | "automod_hit" | "report_escalated")[];
      const secret = generateWebhookSecret();
      await outgoingWebhookRepository.create({ guildId: guild.id, name, url, secret, events, channelId });
      await interaction.editReply({ content: `Webhook added (secret generated). Events: ${events.join(", ")}` });
      return;
    }

    if (sub === "remove") {
      const id = interaction.options.getString("id", true);
      const removed = await outgoingWebhookRepository.remove(id, guild.id);
      if (removed) {
        await interaction.editReply({ content: "Webhook removed." });
      } else {
        await interaction.editReply({ content: "Webhook not found or already inactive." });
      }
      return;
    }

    if (sub === "list") {
      const hooks = await outgoingWebhookRepository.listByGuild(guild.id);
      if (hooks.length === 0) {
        await interaction.editReply({ content: "No outgoing webhooks configured." });
        return;
      }
      const lines = hooks.map((h) => `• ${h.name ?? h.id.slice(-8)} — ${h.url} (${h.events})`);
      await interaction.editReply({ content: `Outgoing webhooks:\n${lines.join("\n")}` });
      return;
    }

    if (sub === "test") {
      const id = interaction.options.getString("id", true);
      const hook = await outgoingWebhookRepository.get(id);
      if (!hook || !hook.active) {
        await interaction.editReply({ content: "Webhook not found or inactive." });
        return;
      }
      await interaction.editReply({ content: "Test webhook delivery not yet wired to HTTP client. Webhook is configured and active." });
      return;
    }
  },
};
