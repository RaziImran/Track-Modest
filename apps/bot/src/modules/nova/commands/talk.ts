import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { prisma } from "@modest/db";
import { generate, type AIRequest } from "@modest/ai";
import { aiDeps, novaRepository } from "../deps.js";
import {
  buildSystemPrompt,
  resolvePersona,
  formatFallback,
  capReply,
  parseNovaResponse,
  NOVA_RESPONSE_SCHEMA,
  type NovaConfig,
} from "../service.js";

export const talkCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("talk")
      .setDescription("Talk to Nova.")
      .setDescriptionLocalizations(localizationsFor("nova.talk"))
      .addStringOption((o) => o.setName("message").setDescription("Message").setRequired(true))
      .addBooleanOption((o) => o.setName("ephemeral").setDescription("Ephemeral reply"));
    return b;
  })(),
  module: "nova",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("nova:error.notInServer") });
      return;
    }
    const message = interaction.options.getString("message", true);
    const ephemeralOpt = interaction.options.getBoolean("ephemeral");
    const ephemeral = ephemeralOpt ?? false;

    const row = await prisma.companionConfig.findUnique({ where: { guildId: guild.id } });
    if (!row?.enabled) {
      await interaction.editReply({ content: t("nova:error.notEnabled") });
      return;
    }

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

    const turns = await novaRepository.getContext(guild.id, interaction.channelId);
    const personaText = resolvePersona(config);
    const systemPrompt = buildSystemPrompt(personaText, config.serverKnowledge, turns);

    try {
      await interaction.channel?.sendTyping();
    } catch {
      // Typing indicator may fail in some channel types; continue without it.
    }

    const request: AIRequest = {
      feature: "chat",
      guildId: guild.id,
      userId: interaction.user.id,
      model: "chat",
      system: systemPrompt,
      contents: [{ type: "text", text: message }],
      jsonSchema: NOVA_RESPONSE_SCHEMA,
    };

    const result = await generate(aiDeps, request);

    let replyText = formatFallback();
    if (result.ok) {
      const parsed = result.json ? parseNovaResponse(result.json) : null;
      if (parsed) {
        replyText = parsed.reply;
      } else {
        replyText = capReply(result.text)[0] ?? result.text;
      }

      const chunks = capReply(replyText);
      for (const chunk of chunks) {
        await interaction.editReply({ content: chunk, ephemeral });
      }
    } else {
      await interaction.editReply({ content: formatFallback(), ephemeral });
    }
  },
};
