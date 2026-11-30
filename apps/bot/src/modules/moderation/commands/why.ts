import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { generate } from "@modest/ai";
import { ModerationService } from "../service.js";
import { getUserCases, getUserAutomodHits } from "../repository.js";
import { validateWhyInput } from "../schemas.js";

export const whyCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("why")
    .setDescription("Explain why a member was recently moderated.")
    .setDescriptionLocalizations(localizationsFor("why"))
    .addUserOption((opt) =>
      opt.setName("user").setDescription("Member to explain").setRequired(true),
    ),
  module: "moderation",
  staffLevel: "moderator",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await ctx.error(t("moderation:why:error.notInServer"));
      return;
    }
    const targetUser = interaction.options.getUser("user", true);
    const targetId = targetUser.id;
    const validated = validateWhyInput({ user: targetId });
    if ("error" in validated) {
      await ctx.error(validated.error);
      return;
    }

    const service = new ModerationService({
      incrementCaseCounter: async () => 0,
      createCase: async () => ({ id: 0, number: 0 }),
      applyRepPenalty: async () => 0,
      getActiveWarnPoints: async () => 0,
      getLadderCasesInWindow: async () => [],
      findCase: async () => null,
      undoCase: async () => {},
      getUserCases,
    });

    const [cases, hits] = await Promise.all([
      service.deps.getUserCases(guild.id, targetId).then((c: any[]) => c.slice(0, 10)),
      getUserAutomodHits(guild.id, targetId, 10),
    ]);

    if (cases.length === 0 && hits.length === 0) {
      await interaction.editReply({ content: t("moderation:why:none", { user: `<@${targetId}>` }) });
      return;
    }

    // AI phrasing
    try {
      const result = await generate({} as any, {
        feature: "moderation",
        guildId: guild.id,
        userId: interaction.user.id,
        model: "fast",
        system: "You are a moderation assistant. Explain in plain language why this user was recently moderated, based on the provided cases and automod hits. Be concise.",
        contents: [{ type: "text", text: JSON.stringify({ cases, hits }) }],
      });
      if (result.ok) {
        await interaction.editReply({ content: result.text });
        return;
      }
    } catch {
      // fall through
    }

    const fallback = (await import("../service.js")).templatedFallback(cases, hits);
    await interaction.editReply({ content: fallback });
  },
};
