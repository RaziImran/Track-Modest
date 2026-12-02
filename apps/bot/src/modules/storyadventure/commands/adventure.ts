// §27.6 AI story adventure — /adventure command (discord-coupled glue).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { storyAdventureRepository } from "../repository.js";
import { startAdventure } from "../index.js";

export const adventureCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("adventure")
      .setDescription("Start an AI story adventure")
      .setDescriptionLocalizations(localizationsFor("adventure"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    b.addSubcommand((sub) =>
      sub
        .setName("start")
        .setDescription("Start a new story adventure")
        .addStringOption((o) =>
          o
            .setName("theme")
            .setDescription("Story theme (default: random)")
            .setRequired(false)
            .addChoices(
              { name: "Fantasy", value: "fantasy" },
              { name: "Sci-Fi", value: "sci_fi" },
              { name: "Mystery", value: "mystery" },
              { name: "Horror", value: "horror" },
              { name: "Post-Apocalyptic", value: "post_apocalyptic" },
              { name: "Steampunk", value: "steampunk" },
            ),
        ),
    );
    return b;
  })(),
  module: "games",
  staffLevel: "none",
  defer: "public",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply();

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("adventure:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const subcommand = interaction.options.getSubcommand();
    if (subcommand !== "start") {
      await interaction.editReply({ content: t("adventure:error:unknownSubcommand"), allowedMentions: { parse: [] } });
      return;
    }

    const theme = interaction.options.getString("theme") ?? undefined;

    // Check if there's already an active adventure in this channel
    const hasActive = await storyAdventureRepository.hasActiveAdventure(guild.id, interaction.channelId);
    if (hasActive) {
      await interaction.editReply({ content: t("adventure:error:alreadyActive"), allowedMentions: { parse: [] } });
      return;
    }

    await startAdventure({
      interaction,
      guildId: guild.id,
      channelId: interaction.channelId,
      authorId: interaction.user.id,
      authorName: interaction.user.username,
      theme,
    });
  },
};