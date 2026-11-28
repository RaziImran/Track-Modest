// §18.2 Modmail — module wiring: DM handling, thread relay, guild select, commands.
import { client } from "../../client.js";
import {
  Events,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  EmbedBuilder,
  ChannelType,
  ThreadAutoArchiveDuration,
  type Message,
  type ThreadChannel,
} from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { modmailCommand } from "./commands/modmail.js";
import { ModmailRepository } from "./repository.js";
import {
  shouldRelayMessage,
  stripMentions,
  parseModmailContent,
  formatUserInfo,
  canCreateThread,
} from "./service.js";

export const modmailRepository = new ModmailRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(modmailCommand, import.meta.url);

const T = (key: string, _params?: Record<string, unknown>): string => key;

const GUILD_SELECT_CUSTOM_ID = "modmail:guildSelect";

// ───────────────────────────── DM Handling ─────────────────────────────

client.on(Events.MessageCreate, async (message: Message) => {
  // Only handle DMs from users (not bots, not in guilds)
  if (message.guild !== null || message.author.bot || message.webhookId) return;

  const userId = message.author.id;
  const content = message.content.trim();

  if (!content) return; // Ignore empty messages (attachments only not supported yet)

  // Find shared guilds with modmail enabled
  const sharedGuilds = await getSharedGuildsWithModmail(userId);

  if (sharedGuilds.length === 0) {
    await message.reply({ content: T("modmail:dm:noServers"), allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  let targetGuildId: string | undefined;

  if (sharedGuilds.length === 1) {
    targetGuildId = sharedGuilds[0];
  } else {
    // Multiple guilds — ask user to pick via select menu
    const firstGuildId = sharedGuilds[0];
    if (!firstGuildId) return;
    const guild = client.guilds.cache.get(firstGuildId);
    if (!guild) return;

    // Fetch all guild names
    const options: StringSelectMenuOptionBuilder[] = [];
    for (const gid of sharedGuilds) {
      const g = client.guilds.cache.get(gid);
      if (g) {
        options.push(
          new StringSelectMenuOptionBuilder()
            .setLabel(g.name.slice(0, 100))
            .setValue(gid)
            .setDescription(`Server: ${g.name}`),
        );
      }
    }

    if (options.length === 0) return;

    const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`${GUILD_SELECT_CUSTOM_ID}:${userId}`)
        .setPlaceholder(T("modmail:dm:selectServer"))
        .addOptions(options),
    );

    // Store the pending message content for after selection
    await modmailRepository.setPendingDm(userId, content);

    await message.reply({
      content: T("modmail:dm:chooseServer"),
      components: [row as any],
      allowedMentions: { parse: [] },
    }).catch(() => null);
    return;
  }

  // Single guild or already selected — process the message
  if (targetGuildId) {
    await processModmailMessage(message, targetGuildId);
  }
});

async function getSharedGuildsWithModmail(userId: string): Promise<string[]> {
  const result: string[] = [];
  for (const guild of client.guilds.cache.values()) {
    const member = guild.members.cache.get(userId);
    if (!member) continue;
    const settings = await modmailRepository.getModmailSettings(guild.id);
    if (settings.enabled && settings.channelId) {
      result.push(guild.id);
    }
  }
  return result;
}

async function processModmailMessage(message: Message, guildId: string): Promise<void> {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) {
    await message.reply({ content: T("modmail:error:guildNotFound"), allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  const settings = await modmailRepository.getModmailSettings(guildId);
  if (!settings.enabled || !settings.channelId) {
    await message.reply({ content: T("modmail:error:disabled"), allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  const channelId = settings.channelId;
  const userId = message.author.id;

  // Check if user is blocked
  if (await modmailRepository.isBlocked(guildId, userId)) {
    await message.reply({ content: T("modmail:dm:blocked"), allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  // Check for existing open thread
  let threadData = await modmailRepository.getThreadByUser(guildId, userId);

  if (!threadData || !canCreateThread(threadData, false)) {
    // Create new thread
    const modmailChannel = await guild.channels.fetch(channelId).catch(() => null);
    if (!modmailChannel || !modmailChannel.isTextBased() || modmailChannel.type !== ChannelType.GuildText) {
      await message.reply({ content: T("modmail:error:invalidChannel"), allowedMentions: { parse: [] } }).catch(() => null);
      return;
    }

    const member = await guild.members.fetch(userId).catch(() => null);
    const cases = await getMemberCasesCount(guildId, userId);

    const thread = await modmailChannel.threads.create({
      name: `modmail-${message.author.username}`.slice(0, 100),
      type: ChannelType.PrivateThread,
      invitable: false,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
      reason: `Modmail thread for ${message.author.tag}`,
    });

    threadData = await modmailRepository.createThread({
      guildId,
      userId,
      threadId: thread.id,
      anonymousReplies: settings.anonymousReplies,
    });

    // Post user info embed
    const userInfo = formatUserInfo(
      { id: userId, createdAt: message.author.createdAt, username: message.author.username },
      member ? { joinedAt: member.joinedAt } : null,
      cases,
    );

    const embed = new EmbedBuilder()
      .setTitle(T("modmail:thread:title", { user: message.author.username }))
      .setDescription(userInfo)
      .setColor(COLORS.info)
      .setFooter({ text: `User ID: ${userId}` });

await thread.send({ embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } }).catch(() => null);
  }

  // Relay user message to thread
  const thread = await guild.channels.fetch(threadData.threadId).catch(() => null);
  if (!thread || !thread.isThread()) {
    await message.reply({ content: T("modmail:error:threadNotFound"), allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  const cleanContent = stripMentions(message.content);
  const files = message.attachments.map((a) => a.url);

  const embed = new EmbedBuilder()
    .setAuthor({ name: message.author.username, iconURL: message.author.displayAvatarURL() })
    .setDescription(cleanContent)
    .setColor(COLORS.info)
    .setTimestamp();

  if (files.length > 0) {
    embed.setDescription(cleanContent + "\n\n" + files.map((f) => `<${f}>`).join("\n"));
  }

await thread.send({ embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } }).catch(() => null);

  // React to confirm delivery
  await message.react("✅").catch(() => null);
}

// ───────────────────────────── Thread Message Handling (Staff → User) ─────────────────────────────

client.on(Events.MessageCreate, async (message: Message) => {
  // Only handle messages in threads (not DMs, not regular channels)
  if (!message.inGuild() || !message.channel.isThread() || message.author.bot || message.webhookId) return;

  const thread = message.channel as ThreadChannel;
  const threadData = await modmailRepository.getThreadByThreadId(thread.id);
  if (!threadData || threadData.status !== "open") return;

  // Check if this is a staff message that should be relayed
  const settings = await modmailRepository.getModmailSettings(threadData.guildId);
  const member = thread.guild.members.cache.get(message.author.id);
  if (!member) return; // Not a guild member (shouldn't happen in a thread)

  // Check if user has staff permissions (manage messages or specific mod role)
  const isStaff = member.permissions.has("ManageMessages");
  if (!isStaff) return; // Only staff messages are relayed back

  // Check reply mode
  if (!shouldRelayMessage(message.content, settings.replyMode)) return;

  // Parse content (strip prefix if in prefix mode)
  const { clean } = parseModmailContent(message.content);

  // Strip mentions
  const safeContent = stripMentions(clean);

  // DM the user
  const user = await client.users.fetch(threadData.userId).catch(() => null);
  if (!user) return;

  const authorName = settings.anonymousReplies ? T("modmail:thread:anonymous") : message.author.username;

  const embed = new EmbedBuilder()
    .setAuthor({ name: authorName, iconURL: settings.anonymousReplies ? undefined : message.author.displayAvatarURL() })
    .setDescription(safeContent)
    .setColor(COLORS.info)
    .setTimestamp();

  // Add attachments
  if (message.attachments.size > 0) {
    const files = message.attachments.map((a) => a.url);
    embed.setDescription(safeContent + "\n\n" + files.map((f) => `<${f}>`).join("\n"));
  }

  await user.send({ embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } }).catch(() => {
    // User has DMs disabled — could log this
  });
});

// ───────────────────────────── Guild Select Menu Handler ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  if (!interaction.customId.startsWith(GUILD_SELECT_CUSTOM_ID)) return;

  const parts = interaction.customId.split(":");
  const targetUserId = parts[1];
  const selectedGuildId = interaction.values[0];

  if (!selectedGuildId) {
    await interaction.reply({ content: T("modmail:error:invalidSelection"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  // Only the target user can use this menu
  if (interaction.user.id !== targetUserId) {
    await interaction.reply({ content: T("modmail:error:notYourMenu"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  // Get the pending message content
  const pendingContent = await modmailRepository.getPendingDm(targetUserId);
  if (!pendingContent) {
    await interaction.reply({ content: T("modmail:error:noPendingMessage"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  await interaction.deferUpdate().catch(() => null);

  // Create a fake message object to process
  // We'll reuse the processModmailMessage logic
  const guild = client.guilds.cache.get(selectedGuildId);
  if (!guild) {
    await interaction.followUp({ content: T("modmail:error:guildNotFound"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  // Create a minimal message-like object
  const fakeMessage = {
    author: interaction.user,
    content: pendingContent,
    guild: null,
    channel: interaction.channel,
    attachments: new Map(),
    react: async () => {},
    reply: async () => {},
  } as unknown as Message;

  await modmailRepository.clearPendingDm(targetUserId);
  await processModmailMessage(fakeMessage, selectedGuildId);

  await interaction.editReply({ content: T("modmail:dm:sent"), components: [], allowedMentions: { parse: [] } }).catch(() => null);
});

// ───────────────────────────── Thread Close Handler (when thread is archived/deleted) ─────────────────────────────

client.on(Events.ThreadDelete, async (thread) => {
  if (!thread.guild) return;
  const threadData = await modmailRepository.getThreadByThreadId(thread.id);
  if (threadData && threadData.status === "open") {
    await modmailRepository.closeThread(thread.id);
    const user = await client.users.fetch(threadData.userId).catch(() => null);
    if (user) {
      await user.send({ content: T("modmail:thread:closedByStaff"), allowedMentions: { parse: [] } }).catch(() => null);
    }
  }
});

// ───────────────────────────── Helper functions ─────────────────────────────

async function getMemberCasesCount(guildId: string, userId: string): Promise<number> {
  // Use the Case model to count cases for this user in this guild
  const { prisma } = await import("@modest/db");
  return prisma.case.count({
    where: { guildId, targetId: userId, undone: false },
  });
}