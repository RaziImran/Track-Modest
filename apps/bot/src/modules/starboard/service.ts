// §17.1 Starboard — pure service layer (no discord.js imports).
export interface MessageData {
  id: string;
  authorId: string;
  content: string;
  channelId: string;
  jumpLink: string;
  imageUrl?: string;
}

export interface EmbedData {
  title?: string;
  description: string;
  url?: string;
  fields: Array<{ name: string; value: string; inline?: boolean }>;
  image?: string;
  footer?: string;
}

export function getDefaultThreshold(sizeTier: string): number {
  const map: Record<string, number> = {
    TINY: 2,
    SMALL: 3,
    MEDIUM: 5,
    LARGE: 8,
    MASSIVE: 12,
  };
  return map[sizeTier.toUpperCase()] ?? 3;
}

export function shouldTrackReaction(emoji: string, configuredEmoji: string): boolean {
  return emoji === configuredEmoji;
}

export function shouldIgnoreChannel(channel: { nsfw?: boolean }, ignoreNsfw: boolean): boolean {
  if (!ignoreNsfw) return false;
  return Boolean(channel.nsfw);
}

export function computeStarCount(
  reactions: { emoji: string; count: number; me: boolean }[],
  emoji: string,
  selfStar: boolean,
  authorId?: string,
  reactorIds?: string[],
): number {
  const matching = reactions.find((r) => r.emoji === emoji);
  if (!matching) return 0;
  if (selfStar) return matching.count;
  if (authorId && reactorIds && reactorIds.includes(authorId)) {
    return Math.max(0, matching.count - 1);
  }
  return matching.count;
}

export function shouldPostToStarboard(starCount: number, threshold: number): boolean {
  return starCount >= threshold;
}

export function shouldRemoveFromStarboard(starCount: number, threshold: number): boolean {
  return starCount < threshold - 1;
}

export function buildStarboardEmbed(originalMessage: MessageData, starCount: number, emoji: string): EmbedData {
  const description = originalMessage.content || "*no content*";
  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    { name: "Author", value: `<@${originalMessage.authorId}>`, inline: true },
    { name: "Source", value: `[Jump to message](${originalMessage.jumpLink})`, inline: true },
  ];
  const embed: EmbedData = {
    description,
    fields,
    footer: `${emoji} ${starCount}`,
  };
  if (originalMessage.imageUrl) embed.image = originalMessage.imageUrl;
  return embed;
}
