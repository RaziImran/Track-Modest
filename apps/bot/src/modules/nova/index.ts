import { registerCommand } from "../../core/commandRegistry.js";
import { client } from "../../client.js";
import { prisma } from "@modest/db";
import { Events } from "discord.js";
import { generate, type AIRequest } from "@modest/ai";
import { talkCommand } from "./commands/talk.js";
import { novaCommand } from "./commands/nova.js";
import { aiDeps, novaRepository } from "./deps.js";
import {
  buildSystemPrompt,
  resolvePersona,
  shouldRespond,
  formatFallback,
  capReply,
  type NovaConfig,
} from "./service.js";

registerCommand(talkCommand, import.meta.url);
registerCommand(novaCommand, import.meta.url);

export { talkCommand, novaCommand };

// §22.1–22.4 Nova chat triggers: mentions, replies, Nova channels.
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  const guildId = message.guildId!;
  const channelId = message.channelId;

  const row = await prisma.companionConfig.findUnique({ where: { guildId } });
  if (!row?.enabled) return;

  const config: NovaConfig = {
    enabled: row.enabled,
    name: row.name,
    persona: row.persona as NovaConfig["persona"],
    customPersona: row.customPersona,
    channels: row.channels,
    serverKnowledge: row.serverKnowledge ?? "",
    proactive: row.proactive,
    dailyGuildLimit: row.dailyGuildLimit,
    perUserDailyLimit: row.perUserDailyLimit,
  };

  const botId = client.user?.id;
  if (!botId) return;

  const hasSendMessages = message.channel.isTextBased()
    ? Boolean((message.channel as { permissionsFor: (id: string | null) => { has: (p: string) => boolean } | null }).permissionsFor(message.guild.members.me?.id ?? null)?.has("SendMessages"))
    : false;

  const repliedToBot = message.mentions.users.has(botId);

  const input = {
    message: {
      authorId: message.author.id,
      authorIsBot: message.author.bot,
      channelId,
      content: message.content,
    },
    botId,
    config,
    repliedToBot,
    hasSendMessages,
  };

  if (!shouldRespond(input)) return;

  const contextTurns = await novaRepository.getContext(guildId, channelId);
  const personaText = resolvePersona(config);
  const systemPrompt = buildSystemPrompt(personaText, config.serverKnowledge, contextTurns);

  try {
    await message.channel.sendTyping();
  } catch {
    // Typing indicator may fail in some channel types; continue without it.
  }

  const request: AIRequest = {
    feature: "chat",
    guildId,
    userId: message.author.id,
    model: "chat",
    system: systemPrompt,
    contents: [{ type: "text", text: message.content }],
  };

  const result = await generate(aiDeps, request);

  if (result.ok) {
    const chunks = capReply(result.text);
    for (const chunk of chunks) {
      await message.channel.send(chunk);
    }
    const authorName = message.author.displayName ?? message.author.username;
    await novaRepository.appendTurn(guildId, channelId, {
      name: authorName,
      userId: message.author.id,
      text: message.content,
      ts: Date.now(),
    });
    await novaRepository.appendTurn(guildId, channelId, {
      name: config.name,
      userId: botId,
      text: result.text,
      ts: Date.now(),
    });
  } else {
    await message.channel.send(formatFallback());
  }
});
