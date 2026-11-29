// §40.2 Season Pass — /seasonpass command.
import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { seasonPassService } from "../service.js";

export const seasonpassCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("seasonpass")
      .setDescription("View your season pass progress")
      .setDescriptionLocalizations(localizationsFor("seasonpass"));
    return b;
  })(),
  module: "seasonpass",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guildId = interaction.guildId ?? "";

    const season = await seasonPassService?.getActiveSeason();
    if (!season) {
      await ctx.error(t("seasonpass:error:noActiveSeason"));
      return;
    }

    const progress = await seasonPassService!.getProgress(guildId, interaction.user.id, season.seasonId);
    const tier = seasonPassService!.getCurrentTier(progress, season.tierCount);
    const available = seasonPassService!.getAvailableTiers(progress, season.tierCount);

    await interaction.editReply({
      content: t("seasonpass:view:progress", {
        season: season.seasonId,
        tier: String(tier),
        total: String(season.tierCount),
        xp: String(progress.seasonXp),
        available: String(available.length),
      }),
      allowedMentions: { parse: [] },
    });
  },
};
