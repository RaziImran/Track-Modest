// §40.3 Collections — /collections command.
import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { BotCommand, CommandContext } from "@modest/shared";
import { localizationsFor } from "@modest/i18n";
import { getBadgeCollection, getItemCollection, getMilestoneRewards } from "../service.js";
import { collectionsRepository, CollectionsRepository } from "../repository.js";

export const collectionsCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("collections")
      .setDescription("View your badge and item collections")
      .setDescriptionLocalizations(localizationsFor("collections"))
      .setDefaultMemberPermissions(0n);
    return b
      .addSubcommand((sub) =>
        sub.setName("badges").setDescription("View your badge collection progress"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("items")
          .setDescription("View an item collection for a game")
          .addStringOption((opt) =>
            opt
              .setName("game")
              .setDescription("Game collection to view")
              .setRequired(true)
              .addChoices(
                { name: "Fish Encyclopedia", value: "fishing" },
                { name: "Card Collection", value: "cards" },
                { name: "Hollowdeep Bestiary", value: "hollowdeep" },
              ),
          ),
      );
  })(),
  module: "collections",
  staffLevel: "none",
  defaultMemberPermissions: 0n,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as ChatInputCommandInteraction;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("collections:noGuild"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = guild.id;
    const userId = interaction.user.id;
    const sub = interaction.options.getSubcommand();
    if (!sub) {
      await interaction.editReply({
        content: t("collections:badges:title"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const deps = CollectionsRepository.createServiceDeps(collectionsRepository);

    if (sub === "badges") {
      const collection = await getBadgeCollection(deps, guildId, userId);
      const milestones = getMilestoneRewards(collection.completion);
      const milestoneText =
        milestones.length > 0
          ? `\n${t("collections:milestone:reached", { percent: String(collection.completion) })}`
          : "";
      await interaction.editReply({
        content:
          t("collections:badges:progress", {
            owned: String(collection.ownedCount),
            total: String(collection.totalBadges),
            completion: String(collection.completion),
          }) + milestoneText,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "items") {
      const game = interaction.options.getString("game", true);
      const itemCollection = await getItemCollection(deps, guildId, userId, game);
      if (!itemCollection) {
        await interaction.editReply({
          content: t("collections:items:gameNotFound", { game }),
          allowedMentions: { parse: [] },
        });
        return;
      }
      await interaction.editReply({
        content:
          t("collections:items:progress", {
            game: itemCollection.label,
            owned: String(itemCollection.ownedCount),
            total: String(itemCollection.total),
            completion: String(itemCollection.completion),
          }),
        allowedMentions: { parse: [] },
      });
      return;
    }
  },
};
