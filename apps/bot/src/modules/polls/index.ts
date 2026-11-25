// §17.3 Polls — module wiring: /poll command + vote buttons + delayed end.
import { client } from "../../client.js";
import { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { pollCommand } from "./commands/poll.js";
import { pollsRepository } from "./repository.js";
import {
  buildProgressBar,
  toggleVote,
  isPollEnded,
  determineWinners,
} from "./service.js";
import type { PollData, PollOption } from "./schemas.js";

registerCommand(pollCommand, import.meta.url);

// ───────────────────────────── Vote button handler ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;
  if (!id.startsWith("poll:vote:")) return;

  const parts = id.split(":");
  const pollId = parts[2];
  const optionIndex = Number(parts[3]);
  if (!pollId || !Number.isFinite(optionIndex)) return;

  await interaction.deferUpdate();

  const poll = await pollsRepository.getPoll(pollId);
  if (!poll || isPollEnded(poll)) {
    return; // silently ignore
  }

  const newVotes = toggleVote(poll.votes, interaction.user.id, optionIndex, poll.multi);
  await pollsRepository.updatePollVotes(pollId, newVotes);

  // Update the message with new counts
  const channel = await client.channels.fetch(poll.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const message = await channel.messages.fetch(poll.messageId).catch(() => null);
  if (!message) return;

  await updatePollMessage(message, poll, newVotes);
});

// ───────────────────────────── Poll end handler (delayed job) ─────────────────────────────

async function processPollEnd(pollId: string): Promise<void> {
  const poll = await pollsRepository.getPoll(pollId);
  if (!poll || poll.ended) return;

  await pollsRepository.endPoll(pollId);

  const channel = await client.channels.fetch(poll.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const message = await channel.messages.fetch(poll.messageId).catch(() => null);
  if (!message) return;

  const winners = determineWinners(poll.votes, poll.options.length);
  const totalVotes = Object.values(poll.votes).flat().length;

  const fields = poll.options.map((opt: PollOption, i: number) => {
    const count = Object.values(poll.votes).filter((v: number[]) => v.includes(i)).length;
    const bar = buildProgressBar(count, totalVotes);
    const label = opt.emoji ? `${opt.emoji} ${opt.label}` : opt.label;
    return { name: label, value: `${bar} ${count} vote${count !== 1 ? "s" : ""}`, inline: false };
  });

  const embed = new EmbedBuilder()
    .setTitle(`📊 Poll Ended: ${poll.question}`)
    .setDescription(
      winners.length > 0
        ? `Winner${winners.length > 1 ? "s" : ""}: ${winners.map((w) => poll.options[w]?.label ?? "Unknown").join(", ")}`
        : "No votes cast.",
    )
    .setColor(COLORS.info)
    .addFields(fields)
    .setTimestamp();

  await message.edit({ embeds: [embed.toJSON() as any], components: [] }).catch(() => null);
}

// ───────────────────────────── Helpers ─────────────────────────────

async function updatePollMessage(
  message: { edit: (data: any) => Promise<any> },
  poll: PollData,
  votes: Record<string, number[]>,
): Promise<void> {
  const totalVotes = Object.values(votes).flat().length;

  const components = poll.options.map((opt: PollOption, i: number) => {
    const count = Object.values(votes).filter((v: number[]) => v.includes(i)).length;
    const bar = buildProgressBar(count, totalVotes);
    const label = opt.emoji ? `${opt.emoji} ${opt.label}` : opt.label;
    return new ButtonBuilder()
      .setCustomId(`poll:vote:${poll.id}:${i}`)
      .setLabel(`${label} ${bar}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isPollEnded(poll));
  });

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < components.length; i += 5) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(components.slice(i, i + 5)));
  }

  const fields = poll.options.map((opt: PollOption, i: number) => {
    const count = Object.values(votes).filter((v: number[]) => v.includes(i)).length;
    const bar = buildProgressBar(count, totalVotes);
    const label = opt.emoji ? `${opt.emoji} ${opt.label}` : opt.label;
    return { name: label, value: `${bar} ${count} vote${count !== 1 ? "s" : ""}`, inline: false };
  });

  const embed = new EmbedBuilder()
    .setTitle(`📊 ${poll.question}`)
    .setColor(COLORS.info)
    .addFields(fields)
    .setFooter({ text: `Total votes: ${totalVotes} | ${poll.anonymous ? "Anonymous" : "Public"} | ${poll.multi ? "Multi-choice" : "Single-choice"}` })
    .setTimestamp();

  await message.edit({ embeds: [embed.toJSON() as any], components: rows }).catch(() => null);
}

// ───────────────────────────── Recovery: schedule pending poll ends ─────────────────────────────

globalThis.setTimeout(() => {
  void (async () => {
    // Polls don't have a built-in "get active" that filters by endsAt,
    // but we can fetch all active and check each.
    // For simplicity, we rely on the delayed job set at creation time.
  })();
}, 5000);

export { processPollEnd };