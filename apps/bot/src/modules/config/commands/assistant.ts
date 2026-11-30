import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import {
  generate,
  createDefaultGenerateContent,
  type AIServiceDeps,
  type AIContent,
} from "@modest/ai";
import { createRedis } from "@modest/shared";
import { prisma } from "@modest/db";
import type { SettingKey } from "@modest/config-engine";
import { BASE_TABLE, AllowedSettingValues } from "@modest/config-engine";
import {
  parseConfigAssistantRequest,
  validateChanges,
  buildDiffPreview,
  type CurrentValue,
} from "../config-assistant.js";
import { encodeId } from "../../../core/componentIds.js";
import { COLORS } from "../../../core/reply.js";

const assistantRedis = createRedis(process.env["REDIS_URL"] ?? "redis://localhost:6379");
const PENDING_TTL_SEC = 300;

let _generateContent: AIServiceDeps["generateContent"] | null = null;
async function getGenerateContent(): Promise<AIServiceDeps["generateContent"]> {
  if (!_generateContent) {
    _generateContent = await createDefaultGenerateContent();
  }
  return _generateContent;
}

/** Real AI service deps for the assistant command, mirroring the Nova wiring. */
const aiDeps: AIServiceDeps = {
  getCompanionConfig: async (guildId: string) => {
    const row = await prisma.companionConfig.findUnique({ where: { guildId } });
    if (!row) return null;
    return { dailyGuildLimit: row.dailyGuildLimit, perUserDailyLimit: row.perUserDailyLimit };
  },
  getUserGlobal: async (userId: string) => {
    const row = await prisma.userGlobal.findUnique({ where: { userId } });
    if (!row) return null;
    return { aiDataConsent: row.aiDataConsent, blockedFromAI: row.blockedFromAI };
  },
  redisIncr: async (key: string, ttlSec: number) => {
    const val = await assistantRedis.incr(key);
    await assistantRedis.expire(key, ttlSec);
    return val;
  },
  redisGet: async (key: string) => assistantRedis.get(key),
  redisSet: async (key: string, value: string, ttlSec: number) => {
    await assistantRedis.set(key, value, "EX", ttlSec);
  },
  redisDel: async (key: string) => {
    await assistantRedis.del(key);
  },
  isOutputBlocked: async () => false,
  recordAIUsage: async (input: {
    guildId?: string;
    userId?: string;
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }) => {
    await prisma.aIUsage.create({
      data: {
        guildId: input.guildId ?? undefined,
        userId: input.userId ?? undefined,
        feature: input.feature,
        model: input.model,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
      },
    });
  },
  generateContent: async (input: Parameters<AIServiceDeps["generateContent"]>[0]) => {
    const gc = await getGenerateContent();
    return gc(input);
  },
  callTool: async () => {
    throw new Error("assistant does not support tool calls");
  },
};

const boundGenerate = async (req: {
  feature: "assistant";
  guildId: string;
  userId: string;
  system: string;
  contents: AIContent[];
  jsonSchema?: z.ZodSchema<unknown>;
}) => generate(aiDeps, { ...req, model: "fast", jsonSchema: req.jsonSchema as z.ZodSchema<unknown> | undefined });

export const assistantCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("assistant")
    .setDescription("Turn plain-language config change requests into applied settings (admin only).")
    .addStringOption((opt) =>
      opt
        .setName("request")
        .setDescription("What would you like to change, in plain language?")
        .setRequired(true),
    ),
  module: "config",
  staffLevel: "admin",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    // `any` matches the rest of the codebase's command-style glue layer.
    const interaction = ctx.interaction as any;
    const t = ctx.t;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({
        content: t("config:assistant:error.notInServer"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;
    const request = interaction.options.getString("request", true);

    const settingKeys = Object.keys(BASE_TABLE) as SettingKey[];
    const guildAny = guild as any;
    const channelNames: Record<string, string> = {};
    for (const [id, ch] of guildAny.channels.cache) {
      if (ch?.isTextBased?.()) channelNames[id] = ch.name;
    }
    const roleNames: Record<string, string> = {};
    for (const [id, role] of guildAny.roles.cache) {
      roleNames[id] = role.name;
    }

    const parsed = await parseConfigAssistantRequest(
      { generate: boundGenerate },
      guildId,
      actorId,
      request,
      settingKeys,
      AllowedSettingValues,
      channelNames,
      roleNames,
    );

    if (parsed.errors.length > 0) {
      await interaction.editReply({
        content: parsed.errors[0] ?? t("config:assistant:error.aiFailed"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (parsed.changes.length === 0) {
      await interaction.editReply({
        content: t("config:assistant:noChanges"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const validation = validateChanges(parsed.changes);

    // Load current values so the preview shows old → new.
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true, channelOverrides: true },
    });
    const overrides = ((row?.overrides as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
    const channelOverrides = ((row?.channelOverrides as Record<string, unknown> | undefined) ?? {}) as Record<
      string,
      unknown
    >;
    const currentValues: Record<string, CurrentValue> = {};
    for (const change of validation.valid) {
      if (change.scope === "channel" && change.channelId) {
        const ch = (channelOverrides[change.channelId] as Record<string, unknown> | undefined) ?? {};
        const settings = ((ch as Record<string, unknown> & { settings?: Record<string, unknown> }).settings ??
          {}) as Record<string, unknown>;
        currentValues[change.path] = {
          current: settings[change.path],
          channelId: change.channelId,
          channelName: channelNames[change.channelId] ?? change.channelId,
        };
      } else {
        currentValues[change.path] = { current: overrides[change.path] };
      }
    }

    const diffLines = buildDiffPreview(validation.valid, currentValues);
    const invalidNote =
      validation.invalid.length > 0
        ? `\n\n*Could not apply: ${validation.invalid
            .map((i) => `${i.change.path} — ${i.error}`)
            .join("; ")}*`
        : "";

    const description = [...diffLines, "", parsed.explanation, invalidNote].filter(Boolean).join("\n");

    const token = randomUUID();
    await assistantRedis.set(
      `assistant:pending:${token}`,
      JSON.stringify({ guildId, actorId, changes: validation.valid }),
      "EX",
      PENDING_TTL_SEC,
    );

    const applyId = encodeId("config", "assistant:apply", token);
    const cancelId = encodeId("config", "assistant:cancel", token);

    const embed = new EmbedBuilder()
      .setTitle(t("config:assistant:preview.title"))
      .setDescription(description.slice(0, 4000))
      .setColor(COLORS.warning)
      .setTimestamp();

    const row_ = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(applyId).setLabel(t("config:assistant:preview.apply")).setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(cancelId).setLabel(t("config:assistant:preview.cancel")).setStyle(ButtonStyle.Secondary),
    );

    await interaction.editReply({ embeds: [embed], components: [row_], allowedMentions: { parse: [] } });
  },
};
