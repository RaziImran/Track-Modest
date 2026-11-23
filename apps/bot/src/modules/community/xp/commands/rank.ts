// §16.4 XP & levels — /rank command (rank card image via @napi-rs/canvas).
import { AttachmentBuilder, SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { xpRepository } from "../index.js";
import { xpForNextLevel } from "../service.js";
import { renderRankCard } from "@modest/cards";

export const rankCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName("rank")
    .setDescription("View your or another member's rank card.")
    .setDescriptionLocalizations(localizationsFor("rank"))
    .addUserOption((opt) =>
      opt.setName("user").setDescription("Member to check (defaults to you)"),
    ),
  module: "xp",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId) {
      await interaction.deferReply({ ephemeral: true });
      await ctx.error(t("community:xp:error:notInServer"));
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const targetUser = interaction.options.getUser("user") ?? interaction.user;
    const targetId = targetUser.id;

    const { xp, level } = await xpRepository.getMemberXp(guildId, targetId);
    const xpForNext = xpForNextLevel(level);
    const leaderboard = await xpRepository.getLeaderboardXp(guildId, 100);
    const rankPosition = leaderboard.findIndex((e) => e.userId === targetId);
    const rank = rankPosition >= 0 ? rankPosition + 1 : leaderboard.length + 1;

    const card = await renderRankCard({
      username: targetUser.username,
      level,
      xp,
      xpForNext,
      rank,
      avatarUrl: targetUser.displayAvatarURL({ size: 256, extension: "png" }),
    });

    await interaction.editReply({
      files: [new AttachmentBuilder(card).setName("rank.png")],
      allowedMentions: { parse: [] },
    });
  },
};
