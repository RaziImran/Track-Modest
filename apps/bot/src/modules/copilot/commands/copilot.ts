// §24.2 Mod copilot — /copilot slash command (moderator).
// Summarises channel activity, user moderation history, drafts warnings,
// and explains cases. Output is ephemeral to the moderator.
// Channel summaries require `copilot.channelSummaries` to be enabled (§21.6 disclosure).

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { generate, type AIContent } from "@modest/ai";
import { prisma } from "@modest/db";
import { aiDeps } from "../deps.js";
import {
  buildChannelSummaryPrompt,
  buildUserSummaryPrompt,
  buildWarningDraftPrompt,
  buildCaseExplainPrompt,
  formatChannelSummary,
  formatUserSummary,
  formatWarningDraft,
  formatCaseExplanation,
  MAX_SUMMARY_MESSAGES,
  SUMMARY_WINDOW_MS,
  type CopilotMessage,
} from "../copilot.js";

const CHANNEL_SUMMARIES_KEY = "copilot.channelSummaries";

function channelSummariesEnabled(overrides: Record<string, unknown> | undefined): boolean {
  return Boolean(overrides?.[CHANNEL_SUMMARIES_KEY] === true);
}

const boundGenerate = async (req: {
  feature: "copilot";
  guildId: string;
  userId: string;
  system: string;
  contents: AIContent[];
}) => generate(aiDeps, { ...req, model: "fast" });

export const copilotCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("copilot")
    .setDescription("Moderator AI assistant: summarize channel activity, user history, draft warnings, explain cases.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((sub) =>
      sub
        .setName("summarize")
        .setDescription("Summarise recent channel activity (requires copilot.channelSummaries enabled).")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel to summarise")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("period")
            .setDescription("Time period (e.g. 'last 24 hours', 'last hour')")
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("user")
        .setDescription("Summarise a user's moderation history (cases, notes, reports, automod hits).")
        .addUserOption((opt) => opt.setName("user").setDescription("User to summarise").setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName("draft-warning")
        .setDescription("Draft a polite warning DM for a user (review before sending).")
        .addUserOption((opt) => opt.setName("user").setDescription("User to warn").setRequired(true))
        .addStringOption((opt) =>
          opt.setName("reason").setDescription("Reason for the warning").setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("explain")
        .setDescription("Explain a moderation case in plain language for appeals.")
        .addIntegerOption((opt) =>
          opt.setName("case").setDescription("Case number").setRequired(true).setMinValue(1),
        ),
    ),
  module: "copilot",
  staffLevel: "moderator",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({
        content: t("copilot:error.notInServer"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const guildId = interaction.guildId ?? "";
    const actorId = interaction.user.id;
    const subcommand = interaction.options.getSubcommand();

    // ── Summarize channel ──────────────────────────────────────────────
    if (subcommand === "summarize") {
      const channel = interaction.options.getChannel("channel", true);
      const period = interaction.options.getString("period") ?? "last 24 hours";

      // §24.2: channel summaries require `copilot.channelSummaries` enabled.
      const row = await prisma.guildConfig.findUnique({
        where: { guildId },
        select: { overrides: true },
      });
      const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
      if (!channelSummariesEnabled(overrides)) {
        await interaction.editReply({
          content: t("copilot:error.channelSummariesDisabled"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      if (!channel.isTextBased()) {
        await interaction.editReply({
          content: t("copilot:error.notTextChannel"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      // Fetch recent messages (max 300 per spec §24.2).
      let messages: any[] = [];
      try {
        messages = await channel.messages.fetch({ limit: MAX_SUMMARY_MESSAGES });
      } catch {
        await interaction.editReply({
          content: t("copilot:error.fetchFailed"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const cutoff = Date.now() - SUMMARY_WINDOW_MS;
      const copilotMessages: CopilotMessage[] = messages
        .filter((m) => !m.author.bot && m.createdTimestamp > cutoff)
        .map((m) => ({
          authorId: m.author.id,
          authorName: m.author.displayName ?? m.author.username,
          content: m.content,
          ts: m.createdTimestamp,
        }))
        .slice(0, MAX_SUMMARY_MESSAGES);

      if (copilotMessages.length === 0) {
        await interaction.editReply({
          content: t("copilot:summarize.noMessages"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const prompt = buildChannelSummaryPrompt(copilotMessages, period);
      const result = await boundGenerate({
        feature: "copilot",
        guildId,
        userId: actorId,
        system: prompt.system,
        contents: prompt.contents,
      });

      if (!result.ok) {
        await interaction.editReply({
          content: t("copilot:error.aiFailed"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      await interaction.editReply({
        content: formatChannelSummary(result.text),
        allowedMentions: { parse: [] },
      });
      return;
    }

    // ── Summarize user ─────────────────────────────────────────────────
    if (subcommand === "user") {
      const targetUser = interaction.options.getUser("user", true);
      const targetId = targetUser.id;

      const [cases, notes, reports, automodHits] = await Promise.all([
        prisma.case.findMany({
          where: { guildId, targetId },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.modNote.findMany({
          where: { guildId, targetId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
        prisma.report.findMany({
          where: { guildId, targetId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
        (prisma as any).automodHit.findMany({
          where: { guildId, userId: targetId },
          orderBy: { createdAt: "desc" },
          take: 20,
          select: { ruleKey: true, action: true, createdAt: true },
        }),
      ]);

      const prompt = buildUserSummaryPrompt(
        cases.map((c) => ({
          number: c.number,
          type: c.type,
          reason: c.reason,
          points: c.points,
          undone: c.undone,
          createdAt: c.createdAt,
        })),
        notes.map((n) => ({
          content: n.content,
          authorId: n.authorId,
          createdAt: n.createdAt,
        })),
        reports.map((r) => ({
          id: r.id,
          status: r.status,
          reason: r.reason,
          createdAt: r.createdAt,
        })),
        automodHits.map((h: any) => ({
          ruleKey: h.ruleKey,
          action: h.action,
          createdAt: h.createdAt,
        })),
      );

      const result = await boundGenerate({
        feature: "copilot",
        guildId,
        userId: actorId,
        system: prompt.system,
        contents: prompt.contents,
      });

      if (!result.ok) {
        await interaction.editReply({
          content: t("copilot:error.aiFailed"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      await interaction.editReply({
        content: formatUserSummary(result.text),
        allowedMentions: { parse: [] },
      });
      return;
    }

    // ── Draft warning ──────────────────────────────────────────────────
    if (subcommand === "draft-warning") {
      const targetUser = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("reason", true);

      const prompt = buildWarningDraftPrompt(targetUser.id, reason);
      const result = await boundGenerate({
        feature: "copilot",
        guildId,
        userId: actorId,
        system: prompt.system,
        contents: prompt.contents,
      });

      if (!result.ok) {
        await interaction.editReply({
          content: t("copilot:error.aiFailed"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const draftText = formatWarningDraft(result.text);

      const row_ = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`copilot:draft-warning:copy:${targetUser.id}`)
          .setLabel(t("copilot:draft-warning.copyButton"))
          .setStyle(ButtonStyle.Secondary),
      );

      await interaction.editReply({
        content: draftText,
        components: [row_],
        allowedMentions: { parse: [] },
      });
      return;
    }

    // ── Explain case ───────────────────────────────────────────────────
    if (subcommand === "explain") {
      const caseNumber = interaction.options.getInteger("case", true);

      const found = await prisma.case.findUnique({
        where: { guildId_number: { guildId, number: caseNumber } },
      });
      if (!found) {
        await interaction.editReply({
          content: t("copilot:explain.caseNotFound", { case: String(caseNumber) }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const prompt = buildCaseExplainPrompt({
        number: found.number,
        type: found.type,
        targetId: found.targetId,
        moderatorId: found.moderatorId,
        reason: found.reason,
        durationSec: found.durationSec,
        points: found.points,
        undone: found.undone,
        createdAt: found.createdAt,
      });

      const result = await boundGenerate({
        feature: "copilot",
        guildId,
        userId: actorId,
        system: prompt.system,
        contents: prompt.contents,
      });

      if (!result.ok) {
        await interaction.editReply({
          content: t("copilot:error.aiFailed"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      await interaction.editReply({
        content: formatCaseExplanation(result.text),
        allowedMentions: { parse: [] },
      });
      return;
    }
  },
};
