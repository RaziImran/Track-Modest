// §30.1 /profile [user] — renders the 934×400 profile card PNG.
import { AttachmentBuilder, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { renderProfileCard, resolveBackground } from "@modest/cards";
import { getProfileData, computeCardHash } from "../service.js";
import { profileRepository, ProfileRepository } from "../repository.js";

// Profile card cache TTL: 60 seconds (§30.1).
const CARD_CACHE_TTL_SEC = 60;

export const profileCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("profile")
      .setDescription("View your profile card")
      .setDescriptionLocalizations(localizationsFor("profile"))
      .setDefaultMemberPermissions(0n)
      .addUserOption((opt) =>
        opt.setName("user").setDescription("User whose profile to view").setRequired(false),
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
    const guildId = guild.id;
    const viewerId = interaction.user.id;
    const target = interaction.options.getUser("user") ?? interaction.user;
    const userId = target.id;

    const deps = ProfileRepository.createServiceDeps(profileRepository);
    const data = await getProfileData(deps, guildId, userId, viewerId);

    // Display name and avatar come from Discord (not stored in the pure service).
    let displayName = target.username;
    let avatarUrl = target.displayAvatarURL({ size: 256 });
    try {
      const member = await guild.members.fetch(userId).catch(() => null);
      if (member) {
        displayName = member.displayName;
        avatarUrl = member.user.displayAvatarURL({ size: 256 });
      }
    } catch {
      // fall back to the user object defaults
    }

    // Cache key includes a hash of the displayed values (§30.1).
    const hash = computeCardHash({
      rep: data.rep,
      rank: data.rank,
      level: data.level,
      xp: data.xp,
      xpForNext: data.xpForNext,
      coins: data.coins.toString(),
      bondLevel: data.bondLevel,
      bondStreak: data.bondStreak,
      prestigeStars: data.prestigeStars,
      hollowdeepDepth: data.hollowdeepDepth,
      badgeKeys: data.topBadges.map((b) => b.key),
    });

    let card: Buffer | null = null;
    try {
      card = await profileRepository.getCachedCard(guildId, userId, hash);
    } catch {
      // cache miss / redis unavailable: render fresh
    }

    if (!card) {
      card = await renderProfileCard({
        avatarUrl,
        displayName,
        rankLabel: data.rankLabel,
        level: data.level,
        xp: data.xp,
        xpForNext: data.xpForNext,
        coins: data.coins.toLocaleString("en-US"),
        bondLevel: data.bondLevel,
        bondStreak: data.bondStreak,
        prestigeStars: data.prestigeStars,
        hollowdeepDepth: data.hollowdeepDepth,
        badges: data.topBadges.map((b) => b.icon),
        background: resolveBackground(data.backgroundKey),
        isLegend: data.rank === "legend",
      });
      try {
        await profileRepository.setCachedCard(guildId, userId, hash, card, CARD_CACHE_TTL_SEC);
      } catch {
        // cache write failure is non-fatal
      }
    }

    await interaction.editReply({
      files: [new AttachmentBuilder(card, { name: "profile.png" })],
      allowedMentions: { parse: [] },
    });
  },
};
