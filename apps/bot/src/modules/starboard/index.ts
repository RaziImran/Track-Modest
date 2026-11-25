import { client } from "../../client.js";
import { Events } from "discord.js";
import { starboardRepository } from "./repository.js";
import {
  computeStarCount,
  shouldIgnoreChannel,
  shouldPostToStarboard,
  shouldRemoveFromStarboard,
  buildStarboardEmbed,
  getDefaultThreshold,
} from "./service.js";

client.on(Events.MessageReactionAdd, async (reaction: any) => {
  try {
    if (reaction.partial) await reaction.fetch();
    const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
    const guild = message.guild;
    if (!guild) return;
    const settings = await starboardRepository.getStarboardSettings(guild.id);
    if (!settings.enabled || !settings.channelId) return;
    const channel = message.channel as { nsfw?: boolean };
    if (shouldIgnoreChannel(channel, settings.ignoreNsfw)) return;

    const threshold = settings.threshold > 0 ? settings.threshold : getDefaultThreshold((guild as any).sizeTier ?? "MEDIUM");
    const emoji = settings.emoji;
    const reactions = (message.reactions?.cache ?? []).map((r: any) => ({
      emoji: r.emoji?.name ?? "",
      count: r.count ?? 0,
      me: Boolean(r.me),
    }));
    const starCount = computeStarCount(reactions, emoji, settings.allowSelfStar);
    const entry = await starboardRepository.getStarboardEntry(guild.id, message.id);

    if (shouldPostToStarboard(starCount, threshold)) {
      const embed = buildStarboardEmbed(
        {
          id: message.id,
          authorId: message.author?.id ?? "",
          content: message.content ?? "",
          channelId: message.channelId,
          jumpLink: message.url ?? "",
          imageUrl: message.attachments?.first?.()?.url,
        },
        starCount,
        emoji,
      );
      const starboardChannel = await (guild as any).channels.fetch(settings.channelId).catch(() => null);
      if (!starboardChannel) return;
      if (entry) {
        const msg = await starboardChannel.messages.fetch(entry.starboardMessageId).catch(() => null);
        if (msg) await msg.edit({ embeds: [embed as any] }).catch(() => undefined);
        await starboardRepository.upsertStarboardEntry(guild.id, message.id, entry.starboardMessageId, starCount);
      } else {
        const sent = await starboardChannel.send({ embeds: [embed as any], allowedMentions: { parse: [] } }).catch(() => null);
        if (sent) await starboardRepository.upsertStarboardEntry(guild.id, message.id, sent.id, starCount);
      }
    } else if (entry && shouldRemoveFromStarboard(starCount, threshold)) {
      const starboardChannel = await (guild as any).channels.fetch(settings.channelId).catch(() => null);
      if (starboardChannel) {
        await starboardChannel.messages.delete(entry.starboardMessageId).catch(() => undefined);
      }
      await starboardRepository.deleteStarboardEntry(guild.id, message.id);
    }
  } catch {
    // ignore
  }
});

client.on(Events.MessageReactionRemove, async (reaction: any) => {
  try {
    if (reaction.partial) await reaction.fetch();
    (client as any).emit(Events.MessageReactionAdd, reaction);
  } catch {
    // ignore
  }
});

export { starboardRepository };
