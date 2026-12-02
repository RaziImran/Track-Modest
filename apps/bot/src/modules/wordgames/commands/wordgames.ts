// §27.2 Word games — /hangman, /wordchain, /anagram commands (discord-coupled glue).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { wordGamesRepository } from "../repository.js";

/** Shared guard: returns the guild id when the game may start, else replies & returns null. */
async function guard(ctx: CommandContext): Promise<string | null> {
  const interaction = ctx.interaction as any;
  const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
  await interaction.deferReply();
  const guild = interaction.guild;
  if (!guild) {
    await interaction.editReply({ content: t("wordgames:error:notInServer"), allowedMentions: { parse: [] } });
    return null;
  }
  const settings = await wordGamesRepository.getSettings(guild.id);
  if (!settings.enabled) {
    await interaction.editReply({ content: t("wordgames:error:disabled"), allowedMentions: { parse: [] } });
    return null;
  }
  return guild.id;
}

export const hangmanCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("hangman")
      .setDescription("Start a game of Hangman (6 lives)")
      .setDescriptionLocalizations(localizationsFor("hangman"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    return b;
  })(),
  module: "games",
  staffLevel: "none",
  defer: "public",
  async execute(ctx: CommandContext): Promise<void> {
    const guildId = await guard(ctx);
    if (!guildId) return;
    const interaction = ctx.interaction as any;
    const { startHangmanGame } = await import("../index.js");
    await startHangmanGame({
      interaction,
      guildId,
      channelId: interaction.channelId,
      authorId: interaction.user.id,
      authorName: interaction.user.username,
    });
  },
};

export const wordchainCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("wordchain")
      .setDescription("Start a game of Word Chain (last letter → next word)")
      .setDescriptionLocalizations(localizationsFor("wordchain"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    b.addUserOption((o) =>
      o.setName("opponent").setDescription("Another player to join (optional)").setRequired(false),
    );
    return b;
  })(),
  module: "games",
  staffLevel: "none",
  defer: "public",
  async execute(ctx: CommandContext): Promise<void> {
    const guildId = await guard(ctx);
    if (!guildId) return;
    const interaction = ctx.interaction as any;
    const opponent = interaction.options.getUser("opponent") ?? null;
    const { startWordChainGame } = await import("../index.js");
    await startWordChainGame({
      interaction,
      guildId,
      channelId: interaction.channelId,
      authorId: interaction.user.id,
      authorName: interaction.user.username,
      opponentId: opponent?.id ?? null,
      opponentName: opponent?.username ?? null,
    });
  },
};

export const anagramCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("anagram")
      .setDescription("Start an anagram race (unscramble the word)")
      .setDescriptionLocalizations(localizationsFor("anagram"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    return b;
  })(),
  module: "games",
  staffLevel: "none",
  defer: "public",
  async execute(ctx: CommandContext): Promise<void> {
    const guildId = await guard(ctx);
    if (!guildId) return;
    const interaction = ctx.interaction as any;
    const { startAnagramGame } = await import("../index.js");
    await startAnagramGame({
      interaction,
      guildId,
      channelId: interaction.channelId,
      authorId: interaction.user.id,
      authorName: interaction.user.username,
    });
  },
};