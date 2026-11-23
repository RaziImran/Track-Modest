// §18.1 Tickets — module wiring: /ticket command + panel/claim/close/add-user/rate
// button handlers and the hourly auto-close sweep. Pure decisions live in service.ts;
// all Discord API work lives here.
import { client } from "../../client.js";
import {
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  OverwriteType,
  AttachmentBuilder,
  type GuildMember,
} from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { ticketCommand } from "./commands/ticket.js";
import { TicketsRepository } from "./repository.js";
import {
  checkClaimPermission,
  computeRating,
  formatTicketChannelName,
  generateTranscriptHtml,
  shouldAutoClose,
  shouldWarn,
} from "./service.js";
import type { TicketCategory, TicketRecord, TicketSettings, TranscriptMessage } from "./schemas.js";

export const ticketsRepository = new TicketsRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(ticketCommand, import.meta.url);

const T = (key: string, _params?: Record<string, unknown>): string => key;

// ───────────────────────────── Panel ─────────────────────────────

/** Build the ticket panel embed + per-category buttons. */
export function buildTicketPanel(
  settings: TicketSettings,
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  const embed = new EmbedBuilder()
    .setTitle("🎫 Support Tickets")
    .setDescription(
      settings.categories.length > 0
        ? "Select a category below to open a private ticket with our staff."
        : "No ticket categories are configured yet.",
    )
    .setColor(COLORS.info);

  const buttons: ButtonBuilder[] = settings.categories.slice(0, 25).map((cat) => {
    const btn = new ButtonBuilder()
      .setCustomId(`ticket:create:${cat.id}`)
      .setLabel(cat.label.slice(0, 80))
      .setStyle(ButtonStyle.Primary);
    if (cat.emoji) btn.setEmoji(cat.emoji);
    return btn;
  });

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += 5) {
    components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + 5)));
  }
  return { embeds: [embed], components };
}

async function postTicketPanel(channel: unknown, guildId: string): Promise<void> {
  const settings = await ticketsRepository.getTicketSettings(guildId);
  const panel = buildTicketPanel(settings);
  const ch = channel as { send: (opts: unknown) => Promise<unknown> };
  if (typeof ch.send !== "function") return;
  await ch.send({ ...panel, allowedMentions: { parse: [] } }).catch(() => null);
}

// ───────────────────────────── Create ticket ─────────────────────────────

async function handleCreateTicket(
  interaction: import("discord.js").ButtonInteraction,
  categoryId: string,
): Promise<void> {
  const guild = interaction.guild;
  const member = interaction.member as GuildMember | null;
  if (!guild || !member) {
    await interaction.reply({ content: T("tickets:error:notInServer"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  const settings = await ticketsRepository.getTicketSettings(guild.id);
  if (!settings.enabled) {
    await interaction.reply({ content: T("tickets:error:disabled"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  const category = settings.categories.find((c) => c.id === categoryId);
  if (!category) {
    await interaction.reply({ content: T("tickets:error:categoryNotFound"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  // Cooldown (anti-spam).
  const cooldown = await ticketsRepository.getTicketCooldown(guild.id, member.id);
  if (cooldown > 0) {
    await interaction.reply({
      content: T("tickets:error:cooldown", { seconds: cooldown }),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Max open per user.
  const open = await ticketsRepository.getOpenTicketsByUser(guild.id, member.id);
  if (open.length >= settings.maxOpenPerUser) {
    await interaction.reply({ content: T("tickets:error:maxOpen"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const overwrites = buildPermissionOverwrites(member, category);
    let channel: any;

    if (settings.mode === "thread") {
      const parent: any = settings.channelId
        ? await guild.channels.fetch(settings.channelId).catch(() => null)
        : interaction.channel;
      if (!parent || !("threads" in parent)) {
        await interaction.editReply({ content: T("tickets:error:noThreadParent"), allowedMentions: { parse: [] } });
        return;
      }
      const thread = await parent.threads.create({
        name: "ticket",
        type: ChannelType.PrivateThread,
        invitable: false,
        autoArchiveDuration: 10080,
        reason: `Ticket opened by ${member.user.tag}`,
      });
      await thread.members.add(member.id).catch(() => null);
      channel = thread;
    } else {
      const created = await guild.channels.create({
        name: "ticket",
        type: ChannelType.GuildText,
        parent: settings.channelId ?? undefined,
        permissionOverwrites: overwrites as any,
        reason: `Ticket opened by ${member.user.tag}`,
      });
      channel = created;
    }

    const ticket = await ticketsRepository.createTicket({
      guildId: guild.id,
      userId: member.id,
      categoryId,
      channelId: channel.id,
    });

    // Rename the channel/thread to ticket-0042.
    await channel.setName(formatTicketChannelName(ticket.number)).catch(() => null);

    const welcome = new EmbedBuilder()
      .setTitle(T("tickets:welcome:title", { number: ticket.number }))
      .setDescription(T("tickets:welcome:body", { category: category.label, user: `<@${member.id}>` }))
      .setColor(COLORS.info);

    const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ticket:claim:${ticket.id}`).setLabel(T("tickets:button:claim")).setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ticket:close:${ticket.id}`).setLabel(T("tickets:button:close")).setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`ticket:adduser:${ticket.id}`).setLabel(T("tickets:button:addUser")).setStyle(ButtonStyle.Secondary),
    );

    await channel.send({ embeds: [welcome as any], components: [controls as any], allowedMentions: { parse: [] } });
    await ticketsRepository.setTicketCooldown(guild.id, member.id);
    await interaction.editReply({ content: T("tickets:created", { channel: `<#${channel.id}>` }), allowedMentions: { parse: [] } });
  } catch {
    await interaction.editReply({ content: T("tickets:error:createFailed"), allowedMentions: { parse: [] } }).catch(() => null);
  }
}

function buildPermissionOverwrites(
  opener: GuildMember,
  category: TicketCategory,
): Array<{ id: string; type: OverwriteType; allow: bigint[]; deny: bigint[] }> {
  const allow = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AttachFiles,
  ];
  const overwrites: Array<{ id: string; type: OverwriteType; allow: bigint[]; deny: bigint[] }> = [
    {
      id: opener.guild.id, // @everyone
      type: OverwriteType.Role,
      allow: [],
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: opener.id,
      type: OverwriteType.Member,
      allow,
      deny: [],
    },
  ];
  for (const roleId of category.staffRoleIds) {
    overwrites.push({ id: roleId, type: OverwriteType.Role, allow, deny: [] });
  }
  return overwrites;
}

// ───────────────────────────── Claim ─────────────────────────────

async function handleClaim(
  interaction: import("discord.js").ButtonInteraction,
  ticketId: number,
): Promise<void> {
  const guild = interaction.guild;
  const member = interaction.member as GuildMember | null;
  if (!guild || !member) return;
  const ticket = await ticketsRepository.getTicket(ticketId);
  if (!ticket || ticket.status === "closed") {
    await interaction.reply({ content: T("tickets:error:notFound"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }
  const settings = await ticketsRepository.getTicketSettings(guild.id);
  const category = settings.categories.find((c) => c.id === ticket.category);
  const staffRoleIds = category?.staffRoleIds ?? [];
  const memberRoleIds = [...member.roles.cache.keys()];

  if (!checkClaimPermission(member.id, ticket.claimedBy, staffRoleIds, memberRoleIds)) {
    await interaction.reply({ content: T("tickets:error:cannotClaim"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  await ticketsRepository.claimTicket(ticketId, member.id);
  await interaction.reply({ content: T("tickets:claimed", { staff: `<@${member.id}>` }), allowedMentions: { parse: [] } });
}

// ───────────────────────────── Add user ─────────────────────────────

async function handleAddUserButton(
  interaction: import("discord.js").ButtonInteraction,
  ticketId: number,
): Promise<void> {
  const modal = new ModalBuilder()
    .setCustomId(`ticket:adduser-modal:${ticketId}`)
    .setTitle(T("tickets:adduser:title"));
  const input = new TextInputBuilder()
    .setCustomId("user")
    .setLabel(T("tickets:adduser:label"))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(100)
    .setPlaceholder("User ID or @mention");
  modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input) as any);
  await interaction.showModal(modal as any);
}

async function handleAddUserSubmit(
  interaction: import("discord.js").ModalSubmitInteraction,
  _ticketId: number,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) return;
  const raw = interaction.fields.getTextInputValue("user").trim();
  const idMatch = raw.match(/\d{15,20}/);
  const targetId = idMatch?.[0];
  if (!targetId) {
    await interaction.reply({ content: T("tickets:adduser:invalid"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }
  const channel = interaction.channel as unknown as {
    type: ChannelType;
    threads?: { members?: { add: (id: string) => Promise<unknown> } };
  } | null;
  if (!channel) return;

  try {
    if (channel.type === ChannelType.PrivateThread || channel.type === ChannelType.PublicThread || channel.type === ChannelType.AnnouncementThread) {
      const thread = interaction.channel as unknown as { members: { add: (id: string) => Promise<unknown> } };
      await thread.members.add(targetId);
    } else {
      const textChannel = interaction.channel as unknown as {
        permissionOverwrites: { edit: (id: string, opts: unknown) => Promise<unknown> };
      };
      await textChannel.permissionOverwrites.edit(targetId, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
      });
    }
    await interaction.reply({ content: T("tickets:adduser:added", { user: `<@${targetId}>` }), allowedMentions: { parse: [] } });
  } catch {
    await interaction.reply({ content: T("tickets:adduser:failed"), ephemeral: true, allowedMentions: { parse: [] } });
  }
}

// ───────────────────────────── Close ─────────────────────────────

async function handleCloseRequest(
  interaction: import("discord.js").ButtonInteraction,
  ticketId: number,
): Promise<void> {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`ticket:confirmclose:${ticketId}`).setLabel(T("tickets:button:confirmClose")).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`ticket:cancelclose:${ticketId}`).setLabel(T("tickets:button:cancel")).setStyle(ButtonStyle.Secondary),
  );
  await interaction.reply({
    content: T("tickets:close:confirmPrompt"),
    components: [row as any],
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
}

async function collectTranscript(channelId: string): Promise<TranscriptMessage[]> {
  const guild = client.guilds.cache;
  // Find the channel across cached guilds (channel may be a thread).
  for (const g of guild.values()) {
    const ch = await g.channels.fetch(channelId).catch(() => null);
    if (ch && "messages" in ch && typeof ch.messages?.fetch === "function") {
      const messages = await (ch.messages.fetch({ limit: 100 }) as Promise<Map<string, import("discord.js").Message>>);
      const list = [...messages.values()]
        .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
        .map((m) => ({
          authorId: m.author.id,
          authorName: m.author.tag ?? m.author.username,
          content: m.content ?? "",
          timestamp: m.createdAt.toISOString(),
          attachments: m.attachments.map((a) => a.url),
        }));
      return list;
    }
  }
  return [];
}

async function handleConfirmClose(
  interaction: import("discord.js").ButtonInteraction,
  ticketId: number,
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild;
  if (!guild) return;

  const ticket = await ticketsRepository.getTicket(ticketId);
  if (!ticket || ticket.status === "closed") {
    await interaction.editReply({ content: T("tickets:error:notFound"), allowedMentions: { parse: [] } });
    return;
  }

  const channelId = interaction.channel?.id ?? ticket.channelId;
  const settings = await ticketsRepository.getTicketSettings(guild.id);
  const transcript = await collectTranscript(channelId);
  const html = generateTranscriptHtml(transcript);
  const file = new AttachmentBuilder(Buffer.from(html, "utf-8"), {
    name: `ticket-${ticket.number}-transcript.html`,
  });

  // Upload to the transcript log channel.
  let transcriptUrl: string | null = null;
  if (settings.transcriptChannelId) {
    const logChannel = await guild.channels.fetch(settings.transcriptChannelId).catch(() => null);
    if (logChannel && "send" in logChannel && typeof logChannel.send === "function") {
      const sent = await (logChannel.send as unknown as (opts: unknown) => Promise<{ url: string }>)({
        content: T("tickets:transcript:log", { number: ticket.number, user: `<@${ticket.openerId}>` }),
        files: [file],
        allowedMentions: { parse: [] },
      }).catch(() => null);
      transcriptUrl = sent?.url ?? null;
    }
  }

  // DM the opener a copy of the transcript.
  const opener = await guild.members.fetch(ticket.openerId).catch(() => null);
  if (opener) {
    await opener
      .send({
        content: T("tickets:transcript:dm", { number: ticket.number }),
        files: [file],
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  await ticketsRepository.closeTicket(ticketId, transcriptUrl);
  await interaction.editReply({ content: T("tickets:closed"), allowedMentions: { parse: [] } });

  // Ask the opener for a 1–5 rating (the ticket channel is about to be deleted).
  await askRating(guild.id, ticket, opener);

  // Delete the channel (or archive the thread) after 10s.
  globalThis.setTimeout(() => {
    void deleteOrArchive(interaction);
  }, 10000);
}

async function askRating(
  _guildId: string,
  ticket: TicketRecord,
  opener: GuildMember | null,
): Promise<void> {
  if (!opener) return;
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...[1, 2, 3, 4, 5].map((n) =>
      new ButtonBuilder()
        .setCustomId(`ticket:rate:${ticket.id}:${n}`)
        .setLabel(`${n}⭐`)
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  await opener
    .send({ content: T("tickets:rating:prompt", { number: ticket.number }), components: [row as any], allowedMentions: { parse: [] } })
    .catch(() => null);
}

async function deleteOrArchive(interaction: import("discord.js").ButtonInteraction): Promise<void> {
  const channel = interaction.channel as unknown as {
    type: ChannelType;
    delete: () => Promise<unknown>;
    setArchived: (v: boolean) => Promise<unknown>;
  } | null;
  if (!channel) return;
  try {
    if (
      channel.type === ChannelType.PrivateThread ||
      channel.type === ChannelType.PublicThread ||
      channel.type === ChannelType.AnnouncementThread
    ) {
      await channel.setArchived(true);
    } else {
      await channel.delete();
    }
  } catch {
    // Channel may already be gone; nothing else to do.
  }
}

// ───────────────────────────── Rate ─────────────────────────────

async function handleRate(
  interaction: import("discord.js").ButtonInteraction,
  ticketId: number,
  rating: number,
): Promise<void> {
  if (!computeRating(rating)) {
    await interaction.reply({ content: T("tickets:rating:invalid"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }
  await ticketsRepository.setTicketRating(ticketId, rating);
  await interaction.reply({ content: T("tickets:rating:thanks", { rating }), ephemeral: true, allowedMentions: { parse: [] } });
}

// ───────────────────────────── Auto-close sweep (§18.1) ─────────────────────────────

async function runAutoCloseSweep(): Promise<void> {
  // Sweep each guild we have settings for. In practice iterate cached guilds.
  for (const guild of client.guilds.cache.values()) {
    const settings = await ticketsRepository.getTicketSettings(guild.id).catch(() => null);
    if (!settings || !settings.enabled || settings.autoCloseHours <= 0) continue;
    const tickets = await ticketsRepository
      .getTicketsForAutoClose(guild.id, settings.autoCloseHours)
      .catch(() => []);
    for (const ticket of tickets) {
      const hours = (Date.now() - ticket.createdAt.getTime()) / 3600000;
      if (shouldWarn(hours, settings.autoCloseHours)) {
        const ch = await guild.channels.fetch(ticket.channelId).catch(() => null);
        if (ch && "send" in ch && typeof ch.send === "function") {
          await (ch.send as unknown as (opts: unknown) => Promise<unknown>)({
            content: T("tickets:autoClose:warning", { hours: Math.ceil(settings.autoCloseHours - hours) }),
            allowedMentions: { parse: [] },
          }).catch(() => null);
        }
      }
      if (shouldAutoClose(hours, settings.autoCloseHours)) {
        await sweepCloseTicket(guild.id, ticket);
      }
    }
  }
}

async function sweepCloseTicket(guildId: string, ticket: TicketRecord): Promise<void> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  const settings = await ticketsRepository.getTicketSettings(guildId).catch(() => null);
  const ch = await guild.channels.fetch(ticket.channelId).catch(() => null);
  if (ch && "messages" in ch && typeof ch.messages?.fetch === "function") {
    const messages = await (ch.messages.fetch({ limit: 100 }) as Promise<Map<string, import("discord.js").Message>>);
    const transcript = [...messages.values()]
      .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
      .map((m) => ({
        authorId: m.author.id,
        authorName: m.author.tag ?? m.author.username,
        content: m.content ?? "",
        timestamp: m.createdAt.toISOString(),
        attachments: m.attachments.map((a) => a.url),
      }));
    const html = generateTranscriptHtml(transcript);
    const file = new AttachmentBuilder(Buffer.from(html, "utf-8"), {
      name: `ticket-${ticket.number}-transcript.html`,
    });
    let transcriptUrl: string | null = null;
    if (settings?.transcriptChannelId) {
      const logChannel = await guild.channels.fetch(settings.transcriptChannelId).catch(() => null);
      if (logChannel && "send" in logChannel) {
        const sent = await (logChannel.send as unknown as (opts: unknown) => Promise<{ url: string }>)({
          content: T("tickets:autoClose:log", { number: ticket.number, user: `<@${ticket.openerId}>` }),
          files: [file],
          allowedMentions: { parse: [] },
        }).catch(() => null);
        transcriptUrl = sent?.url ?? null;
      }
    }
    await ticketsRepository.closeTicket(ticket.id, transcriptUrl);
  } else {
    await ticketsRepository.closeTicket(ticket.id, ticket.transcriptUrl);
  }
  if (ch && "delete" in ch && typeof ch.delete === "function") {
    await (ch.delete as unknown as () => Promise<unknown>)().catch(() => null);
  }
}

// ───────────────────────────── Interaction router ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  // Buttons
  if (interaction.isButton()) {
    const id = interaction.customId;
    if (!id || !id.startsWith("ticket:")) return;

    if (id === "ticket:panel") {
      if (interaction.guildId) await postTicketPanel(interaction.channel, interaction.guildId).catch(() => null);
      await interaction.reply({ content: T("tickets:panel:posted"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
      return;
    }

    const parts = id.split(":");
    const action = parts[1];

    switch (action) {
      case "create": {
        const categoryId = parts.slice(2).join(":");
        if (categoryId) await handleCreateTicket(interaction, categoryId);
        return;
      }
      case "claim": {
        const ticketId = Number.parseInt(parts[2] ?? "", 10);
        if (ticketId) await handleClaim(interaction, ticketId);
        return;
      }
      case "close": {
        const ticketId = Number.parseInt(parts[2] ?? "", 10);
        if (ticketId) await handleCloseRequest(interaction, ticketId);
        return;
      }
      case "confirmclose": {
        const ticketId = Number.parseInt(parts[2] ?? "", 10);
        if (ticketId) await handleConfirmClose(interaction, ticketId);
        return;
      }
      case "cancelclose": {
        await interaction.reply({ content: T("tickets:close:cancelled"), ephemeral: true, allowedMentions: { parse: [] } });
        return;
      }
      case "adduser": {
        const ticketId = Number.parseInt(parts[2] ?? "", 10);
        if (ticketId) await handleAddUserButton(interaction, ticketId);
        return;
      }
      case "rate": {
        const ticketId = Number.parseInt(parts[2] ?? "", 10);
        const rating = Number.parseInt(parts[3] ?? "", 10);
        if (ticketId) await handleRate(interaction, ticketId, rating);
        return;
      }
      default:
        return;
    }
  }

  // Modals
  if (interaction.isModalSubmit()) {
    const id = interaction.customId;
    if (!id || !id.startsWith("ticket:adduser-modal:")) return;
    const ticketId = Number.parseInt(id.split(":")[2] ?? "", 10);
    if (ticketId) await handleAddUserSubmit(interaction, ticketId);
    return;
  }
});

// Hourly auto-close sweep (setInterval; unref so it never blocks process exit).
const autoCloseTimer = globalThis.setInterval(() => {
  void runAutoCloseSweep();
}, 60 * 60 * 1000);
autoCloseTimer.unref?.();

export { ticketCommand };
export {
  checkClaimPermission,
  computeRating,
  formatTicketChannelName,
  generateTranscriptHtml,
  shouldAutoClose,
  shouldWarn,
} from "./service.js";
export type { TicketCategory, TicketRecord, TicketSettings, TranscriptMessage } from "./schemas.js";