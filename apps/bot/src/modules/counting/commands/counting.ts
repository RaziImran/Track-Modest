// §43 G13 Counting — /counting command (discord-coupled glue).
import { SlashCommandBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { countingRepository } from "../repository.js";

export const countingCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("counting")
      .setDescription("Counting game: set the channel, high score, and save tokens")
      .setDescriptionLocalizations(localizationsFor("counting"))
      .addSubcommand((sub) =>
        sub
          .setName("set-channel")
          .setDescription("Set this server's counting channel (numbers-only ascending count)")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Counting channel").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("highscore").setDescription("Show the counting channel count and high score"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("tokens")
          .setDescription("Show save tokens (yours or another user's)")
          .addUserOption((opt) =>
            opt.setName("user").setDescription("User (defaults to you)").setRequired(false),
          ),
      );
    return b;
  })(),
  module: "counting" as any,
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    await interaction.deferReply();

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("counting:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const subcommand = interaction.options.getSubcommand();
    if (!subcommand) {
      await interaction.editReply({
        content: t("counting:error:unknownSubcommand"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "set-channel") {
      if (!interaction.memberPermissions?.has("ManageGuild")) {
        await interaction.editReply({
          content: t("counting:setChannel:error:noPermission"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const channel = interaction.options.getChannel("channel", true);
      if (!channel?.isText()) {
        await interaction.editReply({
          content: t("counting:setChannel:error:notText"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      await countingRepository.setChannel(guild.id, channel.id);
      await interaction.editReply({
        content: t("counting:setChannel:success", { channelId: channel.id }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "highscore") {
      const settings = await countingRepository.getSettings(guild.id);
      if (!settings.channelId) {
        await interaction.editReply({
          content: t("counting:error:noChannel"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const state = await countingRepository.getState(guild.id, settings.channelId);
      const count = state?.count ?? 0;
      const highScore = state?.highScore ?? 0;
      await interaction.editReply({
        content: t("counting:highscore", { count: String(count), highScore: String(highScore) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "tokens") {
      const target = interaction.options.getUser("user") ?? interaction.user;
      const tokens = await countingRepository.getTokens(guild.id, target.id);
      await interaction.editReply({
        content: t("counting:tokens", { user: `<@${target.id}>`, tokens: String(tokens) }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    await interaction.editReply({
      content: t("counting:error:unknownSubcommand"),
      allowedMentions: { parse: [] },
    });
  },
};
