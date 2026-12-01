// PLAT-07 Premium tier (§37) — /premium command.
//   /premium status    → show the guild's tier, unlocked features and limits.
//   /premium subscribe → how to subscribe (Discord app subscription / SKU).
//
// The entitlement source is not wired to a live SKU resolver yet (later phase,
// §34.5); this command uses a free-default resolver and mirrors the result into
// the shared premium registry so the rest of the bot gates consistently.
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import { setPremiumGuilds } from "@modest/shared";
import type { BotCommand, CommandContext } from "@modest/shared";
import { getPremiumStatus } from "../service.js";
import type { PremiumServiceDeps } from "../schemas.js";

/**
 * Default entitlement resolver. No live SKU source exists yet, so every guild is
 * treated as free. The repository layer (later phase) will replace this with a
 * Discord app-subscription / external-provider lookup (§34.5).
 */
const defaultDeps: PremiumServiceDeps = {
  isGuildPremium: async () => false,
};

export const premiumCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("premium")
      .setDescription("View your server's premium status and how to subscribe")
      .setDescriptionLocalizations(localizationsFor("premium"))
      .setDefaultMemberPermissions(0n)
      .addSubcommand((sub) =>
        sub.setName("status").setDescription("Show this server's premium tier and limits"),
      )
      .addSubcommand((sub) =>
        sub.setName("subscribe").setDescription("How to subscribe to premium"),
      );
    return b;
  })(),
  module: "premium",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("premium:noGuild"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === "subscribe") {
      await interaction.editReply({
        content: t("premium:subscribe:info"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    try {
      const status = await getPremiumStatus(defaultDeps, guild.id);
      // Mirror entitlement into the shared registry so feature gating elsewhere
      // (canUseFeature / isPremium) reflects this guild's tier.
      setPremiumGuilds(status.premium ? [guild.id] : []);

      if (!status.premium) {
        await interaction.editReply({
          content: t("premium:status:free", {
            feeds: status.limits.socialFeeds,
            backups: status.limits.backupRetention,
            novaText: status.limits.novaTextDaily,
          }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      await interaction.editReply({
        content: t("premium:status:premium", {
          features: status.features.length,
          feeds: status.limits.socialFeeds,
          backups: status.limits.backupRetention,
          novaText: status.limits.novaTextDaily,
        }),
        allowedMentions: { parse: [] },
      });
    } catch {
      await interaction.editReply({
        content: t("premium:status:error"),
        allowedMentions: { parse: [] },
      });
    }
  },
};