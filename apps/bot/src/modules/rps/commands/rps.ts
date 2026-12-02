// §27.4 Rock-paper-scissors — /rps command (discord-coupled glue).
import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { rpsRepository } from "../repository.js";

export const rpsCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("rps")
      .setDescription("Play rock-paper-scissors (omit opponent to play the bot)")
      .setDescriptionLocalizations(localizationsFor("rps"))
      .setDefaultMemberPermissions(PermissionFlagsBits.SendMessages);
    b.addUserOption((o) =>
      o.setName("opponent").setDescription("Opponent to challenge (omit to play the bot)").setRequired(false),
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
      await interaction.editReply({ content: t("rps:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }

    const settings = await rpsRepository.getSettings(guild.id);
    if (!settings.enabled) {
      await interaction.editReply({ content: t("rps:error:disabled"), allowedMentions: { parse: [] } });
      return;
    }

    const invokerId = interaction.user.id;
    const opponent = interaction.options.getUser("opponent") ?? null;

    if (opponent && opponent.id === invokerId) {
      await interaction.editReply({ content: t("rps:error:self"), allowedMentions: { parse: [] } });
      return;
    }
    if (opponent && opponent.bot) {
      await interaction.editReply({ content: t("rps:error:botOpponent"), allowedMentions: { parse: [] } });
      return;
    }

    const { startRpsGame } = await import("../index.js");
    await startRpsGame({
      interaction,
      guildId: guild.id,
      channelId: interaction.channelId,
      p1Id: invokerId,
      p1Name: interaction.user.username,
      p2Id: opponent?.id ?? null,
      p2Name: opponent?.username ?? null,
    });
  },
};