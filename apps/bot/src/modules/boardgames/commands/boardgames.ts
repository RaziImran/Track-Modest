// §27.3 Board games — /tictactoe and /connect4 slash commands (discord glue).
// Omit the opponent to play against Nova (the bot).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { boardGamesRepository } from "../repository.js";
import type { BoardGameKind } from "../schemas.js";

function buildBoardGameCommand(kind: BoardGameKind, descriptionKey: string): BotCommand {
  const name = kind; // "tictactoe" | "connect4"
  return {
    data: (() => {
      const b = new SlashCommandBuilder()
        .setName(name)
        .setDescription(
          kind === "tictactoe"
            ? "Play tic-tac-toe (omit opponent to play Nova)"
            : "Play connect four (omit opponent to play Nova)",
        )
        .setDescriptionLocalizations(localizationsFor(descriptionKey))
        .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
      b.addUserOption((o) =>
        o.setName("opponent").setDescription("Opponent to challenge (omit to play Nova)").setRequired(false),
      );
      return b;
    })(),
    module: "games",
    staffLevel: "none",
    defer: "public",
    async execute(ctx: CommandContext): Promise<void> {
      const interaction = ctx.interaction as any;
      const t = ctx.t as (_key: string) => string;
      await interaction.deferReply();
      const guild = interaction.guild;
      if (!guild) {
        await interaction.editReply({ content: t("boardgames:error:notInServer"), allowedMentions: { parse: [] } });
        return;
      }

      const settings = await boardGamesRepository.getSettings(guild.id);
      if (!settings.enabled) {
        await interaction.editReply({ content: t("boardgames:error:disabled"), allowedMentions: { parse: [] } });
        return;
      }

      const invokerId = interaction.user.id;
      const opponent = interaction.options.getUser("opponent") ?? null;

      if (opponent && opponent.id === invokerId) {
        await interaction.editReply({ content: t("boardgames:error:self"), allowedMentions: { parse: [] } });
        return;
      }
      if (opponent && opponent.bot) {
        await interaction.editReply({ content: t("boardgames:error:botOpponent"), allowedMentions: { parse: [] } });
        return;
      }

      const { startBoardGame } = await import("../index.js");
      await startBoardGame({
        interaction,
        kind,
        guildId: guild.id,
        channelId: interaction.channelId,
        p1Id: invokerId,
        p1Name: interaction.user.username,
        p2Id: opponent?.id ?? null,
        p2Name: opponent?.username ?? null,
      });
    },
  };
}

export const tictactoeCommand = buildBoardGameCommand("tictactoe", "tictactoe");
export const connect4Command = buildBoardGameCommand("connect4", "connect4");