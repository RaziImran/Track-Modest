// §40.4 Streaks — /streaks command (view status + claim daily).
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { claimDailyStreak, getStreakStatus } from "../service.js";
import { streaksRepository, StreaksRepository } from "../repository.js";

export const streaksCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("streaks")
      .setDescription("View your streaks and claim your daily streak")
      .setDescriptionLocalizations(localizationsFor("streaks"))
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub.setName("view").setDescription("View your streak status"),
      )
      .addSubcommand((sub) =>
        sub.setName("claim").setDescription("Claim your daily streak"),
      );
  })(),
  module: "streaks",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("streaks:noGuild"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = guild.id;
    const userId = interaction.user.id;
    const sub = interaction.options.getSubcommand();
    const deps = StreaksRepository.createServiceDeps(streaksRepository);

    if (sub === "claim") {
      const result = await claimDailyStreak(deps, guildId, userId);
      const key =
        result.status === "already"
          ? "streaks:claim:already"
          : result.status === "frozen"
            ? "streaks:claim:frozen"
            : "streaks:claim:success";
      let message = t(key, {
        streak: String(result.streak),
        freezes: String(result.freezes),
      });
      if (result.freezeGranted) {
        message += ` ${t("streaks:freeze:granted", { freezes: String(result.freezes) })}`;
      }
      await interaction.editReply({ content: message, allowedMentions: { parse: [] } });
      return;
    }

    // default / "view"
    const status = await getStreakStatus(deps, guildId, userId);
    const lines = status.entries.map((entry) =>
      t(`streaks:status:${entry.type}`, {
        streak: String(entry.streak),
        active: entry.active ? t("streaks:status:active") : t("streaks:status:inactive"),
      }),
    );
    lines.push(t("streaks:status:freezes", { freezes: String(status.freezes) }));
    await interaction.editReply({
      content: t("streaks:status:title") + "\n" + lines.join("\n"),
      allowedMentions: { parse: [] },
    });
  },
};