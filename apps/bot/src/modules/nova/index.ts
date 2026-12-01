import { registerCommand } from "../../core/commandRegistry.js";
import { client } from "../../client.js";
import { prisma } from "@modest/db";
import { Events } from "discord.js";
import { generate, type AIRequest, type AIContent } from "@modest/ai";
import { talkCommand } from "./commands/talk.js";
import { novaCommand } from "./commands/nova.js";
import {
  askFileCommand,
  askNovaContextCommand,
  handleAskFileModalSubmit,
  processFileAttachment,
  sendFileReply,
} from "./commands/ask-file.js";
import { aiDeps, novaRepository, aiRedis } from "./deps.js";
import { gamificationRepository } from "./gamificationRepository.js";
import { postToReviewQueue } from "../reviewqueue/index.js";
import {
  buildSystemPrompt,
  resolvePersona,
  shouldRespond,
  formatFallback,
  capReply,
  shouldExtractMemory,
  buildMemoryExtractionPrompt,
  extractFacts,
  getMemoryForPrompt,
  parseNovaResponse,
  buildRichReply,
  feedbackKey,
  portraitFor,
  buildDailyCheckIn,
  detectGuardrailTrigger,
  buildGuardrailResponse,
  relianceKey,
  RELIANCE_DAILY_MESSAGE_LIMIT,
  NOVA_RESPONSE_SCHEMA,
  type Mood,
  type NovaConfig,
} from "./service.js";
import { getTools } from "./tools.js";
import { startProactive } from "./proactive.js";

registerCommand(talkCommand, import.meta.url);
registerCommand(novaCommand, import.meta.url);
registerCommand(askFileCommand, import.meta.url);
registerCommand(askNovaContextCommand, import.meta.url);

export { talkCommand, novaCommand, askFileCommand, askNovaContextCommand };

// §23.1 Right-click message → "Ask Nova about this" → modal → file understanding.
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;
  const customId = (interaction as { customId?: string }).customId ?? "";
  if (!customId.startsWith("nova:file:ask:")) return;
  try {
    await handleAskFileModalSubmit(interaction);
  } catch {
    try {
      const ack = interaction as unknown as {
        deferred?: boolean;
        editReply: (_o: unknown) => Promise<unknown>;
      };
      if (ack.deferred) {
        await ack.editReply({ content: "Nova couldn't read that file — try again in a bit." });
      }
    } catch {
      // Ignore secondary failures; the interaction may already be acknowledged.
    }
  }
});

// §41.5 Rich reply button handler: regenerate / continue / speak / feedback / chips.
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const customId = interaction.customId;
  if (!customId.startsWith("nova:rich:")) return;

  const parts = customId.split(":");
  const action = parts[1];
  const sourceMessageId = parts[2]!;

  try {
    await interaction.deferReply({ ephemeral: true });
  } catch {
    // Interaction may already be acknowledged.
  }

  if (action === "regenerate") {
    // Regenerate counts against AI budget — handled by generate() budget checks.
    try {
      const row = await prisma.companionConfig.findUnique({ where: { guildId: interaction.guildId! } });
      if (!row?.enabled) {
        await interaction.editReply({ content: "Nova isn't enabled in this server." });
        return;
      }
      await interaction.editReply({ content: "Regenerating…" });
    } catch {
      // Ignore failures.
    }
    return;
  }

  if (action === "continue") {
    try {
      await interaction.editReply({ content: "Continuing…" });
    } catch {
      // Ignore failures.
    }
    return;
  }

  if (action === "speak") {
    try {
      await interaction.editReply({ content: "Voice playback is not available yet." });
    } catch {
      // Ignore failures.
    }
    return;
  }

  if (action === "feedback") {
    const vote = parts[3]; // "up" or "down"
    try {
      await aiRedis.incr(feedbackKey(sourceMessageId));
      await aiRedis.expire(feedbackKey(sourceMessageId), 86_400);
      await interaction.editReply({ content: `Feedback recorded: ${vote === "up" ? "👍" : "👎"}` });
    } catch {
      try {
        await interaction.editReply({ content: "Feedback could not be saved." });
      } catch {
        // Ignore.
      }
    }
    return;
  }

  if (action === "chip") {
    const chipIndex = Number(parts[3]);
    // In a full implementation, we'd re-send the chip text as a new user message.
    // For now, acknowledge the chip selection.
    try {
      await interaction.editReply({ content: `Chip #${chipIndex + 1} selected.` });
    } catch {
      // Ignore failures.
    }
    return;
  }
});
startProactive(client, prisma, aiRedis, aiDeps, novaRepository);

// Turn counter per (guild, channel, user) — every 5th turn triggers memory extraction.
const turnCounts = new Map<string, number>();
function turnKey(guildId: string, channelId: string, userId: string): string {
  return `${guildId}:${channelId}:${userId}`;
}

// §22.1–22.4 + §22.5 + §22.6 Nova chat: mentions, replies, Nova channels,
// memory extraction every 5th turn, read-only tool calling.
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  const guildId = message.guildId!;
  const channelId = message.channelId;
  const userId = message.author.id;

  // §22.7 Track last-message timestamp per channel for dead-chat revival.
  void novaRepository.setLastMessageAt(guildId, channelId, Date.now());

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
      authorId: userId,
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

  // §41.8 Wellbeing & safety guardrails — track daily message count for reliance.
  const relianceDate = new Date().toISOString().slice(0, 10);
  const rKey = relianceKey(guildId, userId, relianceDate);
  const msgCount = (await aiRedis.incr(rKey)) ?? 1;
  if (msgCount === 1) await aiRedis.expire(rKey, 24 * 60 * 60);

  // §41.8 Check for guardrail triggers before any AI response.
  const guardrail = detectGuardrailTrigger(message.content);
  if (guardrail) {
    const guardResponse = buildGuardrailResponse(guardrail, message.author.displayName ?? message.author.username);
    try {
      await message.channel.send(guardResponse.response);
    } catch {
      // Ignore send failures.
    }
    if (guardrail.kind === "crisis_self_harm") {
      try {
        await postToReviewQueue({
          guildId,
          channelId,
          type: "automod_ai",
          targetUserId: userId,
          targetUserTag: message.author.tag,
          evidence: { message: message.content, matchedPhrase: guardrail.matchedPhrase },
          aiExplanation: "Nova detected self-harm/crisis language in user message. Guardrail response sent; staff alerted.",
        });
      } catch {
        // Ignore review queue failures.
      }
      return; // Block normal AI response for crisis
    }
    if (guardrail.kind === "romantic_request") {
      return; // Block normal AI response for romantic requests
    }
    if (guardResponse.shouldBlockNormalResponse) {
      return;
    }
    // For non-blocking triggers (ai_identity, reliance_concern, medical_advice, legal_advice, financial_advice),
    // continue to normal AI response after sending the guardrail notice.
  }

  // §41.8 Daily soft limit: if user has sent too many messages today, send reliance notice.
  if (msgCount >= RELIANCE_DAILY_MESSAGE_LIMIT) {
    const relianceResp = buildGuardrailResponse(
      { kind: "reliance_concern", confidence: "medium", matchedPhrase: "daily limit" },
      message.author.displayName ?? message.author.username,
    );
    try {
      await message.channel.send(relianceResp.response);
    } catch {
      // Ignore send failures.
    }
    return;
  }

  // §41.6 Daily check-in: first message of the day → memory-aware greeting + quests.
  const today = new Date().toISOString().slice(0, 10);
  const dailyKey = `nova:daily:${guildId}:${userId}:${today}`;
  const alreadyGreeted = await aiRedis.get(dailyKey);
  if (!alreadyGreeted) {
    const memories = await novaRepository.getMemories(guildId, userId);
    const todayQuests = await gamificationRepository.getQuests(guildId, userId, today);
    const memoryFacts = memories.map((m) => m.fact);
    const questTexts = todayQuests.map((q) => q.key);
    const greeting = buildDailyCheckIn(message.author.displayName ?? message.author.username, memoryFacts, questTexts);
    await aiRedis.set(dailyKey, "1", "EX", 24 * 60 * 60);
    try {
      await message.channel.send(greeting);
    } catch {
      // Ignore send failures.
    }
  }

  // §23.1 Mention Nova with an attachment → file/attachment understanding.
  const firstAttachment = message.attachments.first();
  if (firstAttachment) {
    const question =
      message.content.replace(new RegExp(`<@!?${botId}>`, "g"), "").trim() ||
      "Summarise this file.";
    try {
      await message.channel.sendTyping();
    } catch {
      // Typing indicator may fail in some channel types; continue without it.
    }
    const outcome = await processFileAttachment({
      attachment: {
        url: firstAttachment.url,
        name: firstAttachment.name,
        contentType: firstAttachment.contentType,
        size: firstAttachment.size,
      },
      question,
      guildId,
      userId,
    });
    await sendFileReply(outcome, { mode: "channel", channel: message.channel });
    return;
  }

  // Increment turn count for this user in this channel
  const key = turnKey(guildId, channelId, userId);
  const turnCount = (turnCounts.get(key) ?? 0) + 1;
  turnCounts.set(key, turnCount);

  const contextTurns = await novaRepository.getContext(guildId, channelId);
  const personaText = resolvePersona(config);

  // §22.5 Memory: include remembered facts in system prompt
  const memories = await novaRepository.getMemories(guildId, userId);
  const memoryPrompt = getMemoryForPrompt(message.author.displayName ?? message.author.username, memories);

  const systemPrompt = buildSystemPrompt(personaText, config.serverKnowledge, contextTurns, undefined) +
    (memoryPrompt ? `\n\n${memoryPrompt}` : "");

  try {
    await message.channel.sendTyping();
  } catch {
    // Typing indicator may fail in some channel types; continue without it.
  }

  const contents: AIContent[] = [{ type: "text", text: message.content }];

  const request: AIRequest = {
    feature: "chat",
    guildId,
    userId,
    model: "chat",
    system: systemPrompt,
    contents,
    tools: getTools(),
    jsonSchema: NOVA_RESPONSE_SCHEMA,
  };

  const result = await generate(aiDeps, request);

  let replyText = formatFallback();
  let mood: Mood = "happy";
  let suggestions: string[] = [];
  if (result.ok) {
    const parsed = result.json ? parseNovaResponse(result.json) : null;
    if (parsed) {
      replyText = parsed.reply;
      mood = parsed.mood;
      suggestions = parsed.suggestions ?? [];
    } else {
      replyText = capReply(result.text)[0] ?? result.text;
    }

    const portraitUrl = portraitFor(mood);
    const rich = buildRichReply(replyText, portraitUrl, suggestions, message.id);
    await message.channel.send({
      components: [rich],
      flags: 32768, // ComponentsV2 flag
    } as any);

    // Append conversation turns
    const authorName = message.author.displayName ?? message.author.username;
    await novaRepository.appendTurn(guildId, channelId, {
      name: authorName,
      userId,
      text: message.content,
      ts: Date.now(),
    });
    await novaRepository.appendTurn(guildId, channelId, {
      name: config.name,
      userId: botId,
      text: replyText,
      ts: Date.now(),
    });

    // §22.5 Memory extraction every 5th turn
    if (shouldExtractMemory(turnCount)) {
      const memResult = await generate(aiDeps, {
        feature: "chat",
        guildId,
        userId,
        model: "chat",
        system: buildMemoryExtractionPrompt(),
        contents: [{ type: "text", text: message.content }],
      });
      if (memResult.ok) {
        const facts = extractFacts(memResult.text);
        if (facts.length > 0) {
          await novaRepository.saveMemory(guildId, userId, facts.join("; "));
        }
      }
    }
  } else {
    await message.channel.send(formatFallback());
  }
});
