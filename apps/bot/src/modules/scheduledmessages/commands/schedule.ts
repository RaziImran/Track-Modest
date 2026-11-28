// §18.5 Scheduled & recurring messages — /schedule add|list|remove commands.
import {
  SlashCommandBuilder,
  ChannelType,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { scheduledMessagesRepository } from "../index.js";
import { parseSchedule } from "../service.js";
import type { ScheduledMessageContent } from "../schemas.js";

export const scheduleCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("schedule")
      .setDescription("Schedule or recurring messages")
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Schedule a message to send later or recur")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Channel to send the message in").addChannelTypes(ChannelType.GuildText).setRequired(true),
          )
          .addStringOption((opt) =>
            opt
              .setName("when")
              .setDescription('When to send: "in 2h", "tomorrow 18:00", "every monday 9:00"')
              .setRequired(true),
          )
          .addStringOption((opt) =>
            opt.setName("message").setDescription("Message content").setRequired(true).setMaxLength(2000),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List scheduled messages for this server"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove a scheduled message by ID")
          .addStringOption((opt) => opt.setName("id").setDescription("Scheduled message ID").setRequired(true)),
      );
  })(),
  module: "scheduledmessages",
  staffLevel: "moderator",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("scheduledmessages:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "add":
        await handleAdd(interaction, t, guild);
        break;
      case "list":
        await handleList(interaction, t, guild.id);
        break;
      case "remove":
        await handleRemove(interaction, t, guild.id);
        break;
    }
  },
};

async function handleAdd(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guild: { id: string; channels: { fetch: (id: string) => Promise<any> } },
): Promise<void> {
  const channel = interaction.options.getChannel("channel", true);
  const when = interaction.options.getString("when", true);
  const message = interaction.options.getString("message", true);

  const parsed = parseSchedule({ when, timezone: "UTC" });
  if (parsed.error) {
    await interaction.editReply({ content: t("scheduledmessages:error:parseFailed", { error: parsed.error }), allowedMentions: { parse: [] } });
    return;
  }

  const content: ScheduledMessageContent = { content: message };
  const scheduled = await scheduledMessagesRepository.create({
    guildId: guild.id,
    channelId: channel.id,
    content,
    cron: parsed.cron ?? null,
    runAt: parsed.runAt ?? null,
    timezone: parsed.timezone,
    createdBy: interaction.user.id,
  });

  await interaction.editReply({
    content: t("scheduledmessages:success:created", { id: scheduled.id, when: parsed.cron ? `recurring (${parsed.cron})` : parsed.runAt?.toISOString() ?? "now" }),
    allowedMentions: { parse: [] },
  });
}

async function handleList(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const scheduled = await scheduledMessagesRepository.listByGuild(guildId, true);
  if (scheduled.length === 0) {
    await interaction.editReply({ content: t("scheduledmessages:list:none"), allowedMentions: { parse: [] } });
    return;
  }
  const lines = scheduled.map((s) => `• #${s.id} — <#${s.channelId}> — ${s.cron ? `recurring (${s.cron})` : s.runAt?.toISOString() ?? "one-off"}`);
  await interaction.editReply({ content: t("scheduledmessages:list:header", { count: scheduled.length }) + "\n" + lines.join("\n"), allowedMentions: { parse: [] } });
}

async function handleRemove(
  interaction: ChatInputCommandInteraction,
  t: (key: string, params?: Record<string, unknown>) => string,
  guildId: string,
): Promise<void> {
  const idStr = interaction.options.getString("id", true);
  const id = Number.parseInt(idStr, 10);
  if (Number.isNaN(id)) {
    await interaction.editReply({ content: t("scheduledmessages:error:invalidId"), allowedMentions: { parse: [] } });
    return;
  }

  const removed = await scheduledMessagesRepository.remove(id, guildId);
  if (!removed) {
    await interaction.editReply({ content: t("scheduledmessages:error:notFound"), allowedMentions: { parse: [] } });
    return;
  }

  await interaction.editReply({ content: t("scheduledmessages:success:removed", { id }), allowedMentions: { parse: [] } });
}
