// §18.6 Sticky messages — module wiring: /sticky commands + MessageCreate repost listener.
import { client } from "../../client.js";
import { Events, type Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { stickyCommand } from "./commands/sticky.js";
import { stickyMessagesRepository } from "./repository.js";
import { shouldRepostSticky, STICKY_DEBOUNCE_MS } from "./service.js";

registerCommand(stickyCommand, import.meta.url);

// Per-channel sticky repost state: tracks last repost time and message count since
const stickyState = new Map<string, { lastRepostAt: Date | null; messageCount: number }>();

function getChannelState(channelId: string): { lastRepostAt: Date | null; messageCount: number } {
  let state = stickyState.get(channelId);
  if (!state) {
    state = { lastRepostAt: null, messageCount: 0 };
    stickyState.set(channelId, state);
  }
  return state;
}

client.on(Events.MessageCreate, async (message: Message) => {
  if (message.author.bot) return;
  if (!message.guild) return;

  const settings = await stickyMessagesRepository.getSettings(message.guild.id).catch(() => false);
  if (!settings) return;

  const sticky = await stickyMessagesRepository.getSticky(message.guild.id, message.channel.id);
  if (!sticky) return;

  const state = getChannelState(message.channel.id);
  state.messageCount += 1;

  const { shouldRepost } = shouldRepostSticky(state.lastRepostAt, state.messageCount);
  if (!shouldRepost) return;

  // Delete previous sticky message if it exists
  if (sticky.lastMessageId) {
    try {
      await message.channel.messages.delete(sticky.lastMessageId).catch(() => null);
    } catch {
      // Ignore delete failures (message may already be gone)
    }
  }

  // Repost the sticky
  const content = sticky.content as { content?: string; embed?: unknown };
  if (content.content) {
    const textChannel = message.channel as { send: (args: { content: string; allowedMentions: { parse: [] } }) => Promise<unknown> };
    const sent = await textChannel.send({ content: content.content, allowedMentions: { parse: [] } }).catch(() => null);

    if (sent) {
      await stickyMessagesRepository.updateLastMessageId(message.guild.id, message.channel.id, (sent as { id: string }).id);
      state.lastRepostAt = new Date();
      state.messageCount = 0;
    }
  }
});

// Cleanup old channel states periodically to avoid memory growth
globalThis.setInterval(() => {
  const now = Date.now();
  for (const [channelId, state] of stickyState.entries()) {
    if (state.lastRepostAt && now - state.lastRepostAt.getTime() > STICKY_DEBOUNCE_MS * 10) {
      stickyState.delete(channelId);
    }
  }
}, STICKY_DEBOUNCE_MS * 2).unref?.();

export { stickyCommand };
export { stickyMessagesRepository };
