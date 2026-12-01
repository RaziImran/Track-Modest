// PLAT-04 Privacy (§34.3) — /my-data command.
// Generates a JSON export of the user's data, DMs it, rate-limited to 1 per
// 7 days via Redis.
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { decideExportRateLimit, exportUserData } from "../service.js";
import { PrivacyRepository } from "../repository.js";

export const myDataCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("my-data")
      .setDescription("Get a JSON export of your Track Modest data (once every 7 days)")
      .setDescriptionLocalizations(localizationsFor("my-data"))
      .setDefaultMemberPermissions(0n);
    return b;
  })(),
  module: "privacy" as never,
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("privacy:myData:noGuild"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const userId = interaction.user.id;
    const repo = new PrivacyRepository(process.env["REDIS_URL"]);
    const deps = repo.createServiceDeps();

    try {
      const now = new Date();
      const last = await deps.getLastExportAt(userId);
      const decision = decideExportRateLimit(last, now);
      if (!decision.allowed && decision.nextAllowedAt) {
        const date = decision.nextAllowedAt.toISOString().slice(0, 10);
        await interaction.editReply({
          content: t("privacy:myData:rateLimited", { date }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const data = await exportUserData(deps, userId, now);
      const json = JSON.stringify(data, null, 2);
      const attachment = Buffer.from(json, "utf8");

      try {
        await interaction.user.send({
          content: t("privacy:myData:dmSuccess"),
          files: [{ attachment, name: `track-modest-data-${userId}.json` }],
          allowedMentions: { parse: [] },
        });
        // Only record the cooldown once the DM actually succeeded.
        await deps.setLastExportAt(userId, now);
        await interaction.editReply({
          content: t("privacy:myData:done"),
          allowedMentions: { parse: [] },
        });
      } catch {
        await interaction.editReply({
          content: t("privacy:myData:dmFailed"),
          allowedMentions: { parse: [] },
        });
      }
    } catch {
      await interaction.editReply({
        content: t("privacy:myData:error"),
        allowedMentions: { parse: [] },
      });
    }
  },
};