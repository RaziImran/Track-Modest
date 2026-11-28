// §17.5 Suggestions — module wiring: /suggest command + vote/staff button handlers.
import { client } from "../../client.js";
import {
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  type Guild,
} from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { suggestCommand } from "./commands/suggest.js";
import { SuggestionsRepository } from "./repository.js";
import {
  buildSuggestionEmbedData,
  toggleVote,
  getStatusColor,
  getStatusLabel,
} from "./service.js";
import type { SuggestionEmbedData } from "./schemas.js";
import { reputationService } from "../reputation/index.js";

export const suggestionsRepository = new SuggestionsRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(suggestCommand, import.meta.url);

const T = (key: string, _params?: Record<string, unknown>): string => key;

// ───────────────────────────── Embed builder ─────────────────────────────

/** Build the suggestion embed + button components (vote + staff). */
export function buildSuggestionMessage(
  suggestion: SuggestionEmbedData,
  guild: { iconURL: () => string | null },
  isStaff: boolean,
): { embeds: ReturnType<EmbedBuilder["toJSON"]>[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  const embedData = buildSuggestionEmbedData(suggestion, guild.iconURL());

  const embed = new EmbedBuilder()
    .setTitle(embedData.title)
    .setDescription(embedData.description)
    .setColor(embedData.color)
    .setTimestamp(embedData.timestamp);

  for (const field of embedData.fields) {
    embed.addFields(field as any);
  }

  if (embedData.footer.iconURL) {
    embed.setFooter({ text: embedData.footer.text, iconURL: embedData.footer.iconURL });
  } else {
    embed.setFooter({ text: embedData.footer.text });
  }

  // Vote buttons (always visible)
  const voteRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`suggestion:vote:${suggestion.guildId}:${suggestion.number}:up`)
      .setLabel(`👍 ${suggestion.upCount}`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`suggestion:vote:${suggestion.guildId}:${suggestion.number}:down`)
      .setLabel(`👎 ${suggestion.downCount}`)
      .setStyle(ButtonStyle.Secondary),
  );

  const rows: ActionRowBuilder<ButtonBuilder>[] = [voteRow];

  // Staff buttons (only added if user is staff - logic checked on interaction)
  if (isStaff) {
    const staffRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`suggestion:staff:${suggestion.guildId}:${suggestion.number}:accept`)
        .setLabel("Accept")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`suggestion:staff:${suggestion.guildId}:${suggestion.number}:deny`)
        .setLabel("Deny")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`suggestion:staff:${suggestion.guildId}:${suggestion.number}:implement`)
        .setLabel("Implemented")
        .setStyle(ButtonStyle.Primary),
    );
    rows.push(staffRow);
  }

  return { embeds: [embed.toJSON() as any], components: rows };
}

// ───────────────────────────── Helpers ─────────────────────────────

async function isStaffMember(
  guild: Guild,
  userId: string,
): Promise<boolean> {
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return false;
  // Check for Administrator permission or moderator role
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  // TODO: Check against configured staff roles from settings
  return member.permissions.has(PermissionFlagsBits.ManageMessages);
}

async function dmUser(userId: string, content: string, embed?: EmbedBuilder): Promise<void> {
  const user = await client.users.fetch(userId).catch(() => null);
  if (!user) return;
  await user.send({ content, embeds: embed ? [embed.toJSON() as any] : [], allowedMentions: { parse: [] } }).catch(() => null);
}

// ───────────────────────────── Vote handler ─────────────────────────────

async function handleVote(
  guild: Guild,
  interaction: import("discord.js").ButtonInteraction,
  suggestionNumber: number,
  voteType: "up" | "down",
): Promise<void> {
  const guildId = guild.id;
  const userId = interaction.user.id;

  const suggestion = await suggestionsRepository.getSuggestion(guildId, suggestionNumber);
  if (!suggestion) {
    await interaction.reply({ content: T("suggestions:error.notFound"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  const { up, down } = toggleVote(suggestion.up, suggestion.down, userId, voteType);
  const updated = await suggestionsRepository.updateVotes(guildId, suggestionNumber, up, down);
  if (!updated) {
    await interaction.reply({ content: T("suggestions:error.updateFailed"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  // Update the message with new counts
  const isStaff = await isStaffMember(guild, userId);
  const message = buildSuggestionMessage({
    guildId,
    number: updated.number,
    authorId: updated.authorId,
    content: updated.content,
    upCount: updated.up.length,
    downCount: updated.down.length,
    status: updated.status,
    staffNote: updated.staffNote,
    createdAt: updated.createdAt,
  } satisfies SuggestionEmbedData, guild, isStaff);
  await interaction.update({
    embeds: message.embeds,
    components: message.components.map((c) => c.toJSON()),
    allowedMentions: { parse: [] },
  } as any);
}

// ───────────────────────────── Staff handler ─────────────────────────────

async function handleStaffAction(
  guild: Guild,
  interaction: import("discord.js").ButtonInteraction,
  suggestionNumber: number,
  action: "accept" | "deny" | "implement",
): Promise<void> {
  const guildId = guild.id;
  const userId = interaction.user.id;

  // Check staff permission
  const isStaff = await isStaffMember(guild, userId);
  if (!isStaff) {
    await interaction.reply({ content: T("suggestions:error.noPermission"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  const suggestion = await suggestionsRepository.getSuggestion(guildId, suggestionNumber);
  if (!suggestion) {
    await interaction.reply({ content: T("suggestions:error.notFound"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  // Map action to status
  const statusMap: Record<string, "accepted" | "denied" | "implemented"> = {
    accept: "accepted",
    deny: "denied",
    implement: "implemented",
  };
  const newStatus = statusMap[action] ?? "pending";

  // Update status
  const updated = await suggestionsRepository.updateSuggestionStatus(guildId, suggestionNumber, newStatus, null);
  if (!updated) {
    await interaction.reply({ content: T("suggestions:error.updateFailed"), ephemeral: true, allowedMentions: { parse: [] } });
    return;
  }

  // Award rep if implemented
  let repResult: { delta: number; newRep: number } | null = null;
  if (newStatus === "implemented" && reputationService) {
    try {
      const result = await reputationService.award({
        guildId,
        userId: suggestion.authorId,
        source: "suggestion",
        baseAmount: 5,
        ref: `suggestion-${suggestionNumber}`,
      });
      repResult = { delta: result.delta, newRep: result.newRep };
    } catch {
      // Rep award failed, continue without it
    }
  }

  // DM the author
  const statusLabel = getStatusLabel(newStatus);
  const dmEmbed = new EmbedBuilder()
    .setTitle(`Your suggestion #${suggestionNumber} was updated`)
    .setDescription(`Status: **${statusLabel}**`)
    .setColor(getStatusColor(newStatus))
    .setTimestamp(new Date());

  if (repResult) {
    dmEmbed.addFields({ name: "Rep Awarded", value: `+${repResult.delta} rep (Total: ${repResult.newRep})`, inline: false });
  }

  await dmUser(suggestion.authorId, `Your suggestion **#${suggestionNumber}** has been marked as **${statusLabel}**.`, dmEmbed);

  // Update the message
  const isStaffViewer = await isStaffMember(guild, interaction.user.id);
  const message = buildSuggestionMessage({
    guildId,
    number: updated.number,
    authorId: updated.authorId,
    content: updated.content,
    upCount: updated.up.length,
    downCount: updated.down.length,
    status: updated.status,
    staffNote: updated.staffNote,
    createdAt: updated.createdAt,
  } satisfies SuggestionEmbedData, guild, isStaffViewer);
  await interaction.update({
    embeds: message.embeds,
    components: message.components.map((c) => c.toJSON()),
    allowedMentions: { parse: [] },
  } as any);
}

// ───────────────────────────── Interaction router ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;

  const customId = interaction.customId;
  if (!customId || !customId.startsWith("suggestion:")) return;

  const parts = customId.split(":");
  if (parts.length < 4) return;

  const type = parts[1]!;
  const guildId = parts[2]!;
  const suggestionNumber = Number.parseInt(parts[3]!, 10);
  const action = parts[4]!;

  if (Number.isNaN(suggestionNumber)) return;

  const guild = interaction.guild;
  if (!guild || guild.id !== guildId) return;

  if (type === "vote") {
    if (action === "up" || action === "down") {
      await handleVote(guild, interaction, suggestionNumber, action);
    }
    return;
  }

  if (type === "staff") {
    if (action === "accept" || action === "deny" || action === "implement") {
      await handleStaffAction(guild, interaction, suggestionNumber, action);
    }
    return;
  }
});

export { suggestCommand };
export {
  getNextSuggestionNumber,
  buildSuggestionEmbedData,
  toggleVote,
  getStatusColor,
  getStatusLabel,
} from "./service.js";
export type { SuggestionEmbedData } from "./schemas.js";