// §30.2-30.3 /badges [user] — lists earned and unearned badges.
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { getBadgesForUser } from "../service.js";
import { profileRepository, ProfileRepository } from "../repository.js";

// Cap the rendered list so a single reply stays within message limits.
const MAX_BADGE_LINES = 40;

export const badgesCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("badges")
      .setDescription("View a member's earned badges")
      .setDescriptionLocalizations(localizationsFor("badges"))
      .setDefaultMemberPermissions(0n)
      .addUserOption((opt) =>
        opt.setName("user").setDescription("User whose badges to view").setRequired(false),
      );
    return b;
  })(),
  module: "profile",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: ctx.t("profile:noGuild"), allowedMentions: { parse: [] } });
      return;
    }
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guildId = guild.id;
    const target = interaction.options.getUser("user") ?? interaction.user;
    const userId = target.id;

    let displayName = target.username;
    try {
      const member = await guild.members.fetch(userId).catch(() => null);
      if (member) displayName = member.displayName;
    } catch {
      // fall back to the user object default
    }

    const deps = ProfileRepository.createServiceDeps(profileRepository);
    const view = await getBadgesForUser(deps, guildId, userId);

    const earned = view.badges.filter((b) => b.earned);
    const locked = view.badges.filter((b) => !b.earned);
    const hiddenUnearned = locked.filter((b) => b.hidden).length;
    const visibleLocked = locked.filter((b) => !b.hidden);

    const lines: string[] = [];
    lines.push(`**${t("profile:badges:title", { user: displayName })} — ${earned.length}/${view.totalBadges} earned**`);
    lines.push("");

    if (earned.length > 0) {
      lines.push(`**${t("profile:badges:earned")}**`);
      for (const badge of earned.slice(0, MAX_BADGE_LINES)) {
        lines.push(`${badge.icon} ${badge.name}`);
      }
      lines.push("");
    }

    const lockedShown = visibleLocked.slice(0, MAX_BADGE_LINES - earned.length);
    if (lockedShown.length > 0) {
      lines.push(`**${t("profile:badges:locked")}**`);
      for (const badge of lockedShown) {
        lines.push(`• ${badge.name}`);
      }
      lines.push("");
    }

    if (hiddenUnearned > 0) {
      lines.push(`${t("profile:badges:hidden")} × ${hiddenUnearned}`);
    }

    if (earned.length === 0 && visibleLocked.length === 0 && hiddenUnearned === 0) {
      lines.push(t("profile:badges:none"));
    }

    await interaction.editReply({ content: lines.join("\n"), allowedMentions: { parse: [] } });
  },
};
