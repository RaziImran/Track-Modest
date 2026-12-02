// §27.1 Trivia — /trivia command (discord-coupled glue).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { triviaRepository } from "../repository.js";
import { startTriviaGame } from "../index.js";

export const triviaCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("trivia")
      .setDescription("Start a trivia game")
      .setDescriptionLocalizations(localizationsFor("trivia"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    b.addStringOption((o) =>
      o
        .setName("category")
        .setDescription("Question category (default: mixed)")
        .setRequired(false)
        .addChoices(
          { name: "Mixed", value: "mixed" },
          { name: "General", value: "general" },
          { name: "Science", value: "science" },
          { name: "History", value: "history" },
          { name: "Geography", value: "geography" },
          { name: "Entertainment", value: "entertainment" },
          { name: "Sports", value: "sports" },
        ),
    );
    b.addStringOption((o) =>
      o
        .setName("difficulty")
        .setDescription("Question difficulty (default: mixed)")
        .setRequired(false)
        .addChoices(
          { name: "Mixed", value: "mixed" },
          { name: "Easy", value: "easy" },
          { name: "Medium", value: "medium" },
          { name: "Hard", value: "hard" },
        ),
    );
    b.addIntegerOption((o) =>
      o
        .setName("rounds")
        .setDescription("Number of rounds (1–20, default: 5)")
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(20),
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
      await interaction.editReply({ content: t("trivia:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const settings = await triviaRepository.getSettings(guild.id);
    if (!settings.enabled) {
      await interaction.editReply({ content: t("trivia:error:disabled"), allowedMentions: { parse: [] } });
      return;
    }

    const category = interaction.options.getString("category") ?? "mixed";
    const difficulty = interaction.options.getString("difficulty") ?? "mixed";
    const rounds = interaction.options.getInteger("rounds") ?? 5;

    await startTriviaGame({
      interaction,
      guildId: guild.id,
      channelId: interaction.channelId,
      authorId: interaction.user.id,
      authorName: interaction.user.username,
      category,
      difficulty,
      rounds,
    });
  },
};