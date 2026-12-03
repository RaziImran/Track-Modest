// §43 G7 Five — /five command (discord-coupled glue).
import { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { fiveRepository } from "../repository.js";
import {
  buildShareCustomId,
  createEmptyState,
  getGuildDate,
  loadState,
  getKeyboardState,
  KEYBOARD_LAYOUT,
  MAX_GUESSES,
} from "../service.js";

function buildGameEmbed(
  state: ReturnType<typeof loadState>,
  guildName: string,
  date: string,
  currentBuffer: string = "",
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`Five — ${date}`)
    .setColor(state.won ? 0x3ba55d : state.ended ? 0xed4245 : 0x7c5cff);

  const gridLines: string[] = [];
  for (let i = 0; i < MAX_GUESSES; i++) {
    if (i < state.guesses.length) {
      gridLines.push(`**${i + 1}.** ${state.guesses[i]!.toUpperCase().split("").join(" ")}`);
    } else if (i === state.guesses.length && !state.ended) {
      const display = currentBuffer.padEnd(5, "▢").split("").join(" ");
      gridLines.push(`**${i + 1}.** ${display} ← typing`);
    } else {
      gridLines.push(`**${i + 1}.** ▢ ▢ ▢ ▢ ▢`);
    }
  }

  let desc = `**${guildName}** — Daily 5-letter word game\n` +
    `Guess the word in ${MAX_GUESSES} tries. Use the keyboard below.\n\n` +
    gridLines.join("\n");

  if (state.won) {
    desc += `\n\n🎉 **You won in ${state.guesses.length}/${MAX_GUESSES}!**`;
  } else if (state.ended) {
    desc += `\n\n❌ **Game over.** The word was **${state.word.toUpperCase()}**.`;
  }

  embed.setDescription(desc);
  return embed;
}

function buildKeyboardComponents(state: ReturnType<typeof loadState>, disabled = false): any[] {
  const keyboardState = getKeyboardState(state);
  const rows: any[] = [];

  for (const rowLetters of KEYBOARD_LAYOUT) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const letter of rowLetters) {
      const keyState = keyboardState[letter];
      let style = ButtonStyle.Secondary;
      if (keyState === "correct") style = ButtonStyle.Success;
      else if (keyState === "present") style = ButtonStyle.Primary;
      else if (keyState === "absent") style = ButtonStyle.Secondary;

      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`five:key:${letter}`)
          .setLabel(letter)
          .setStyle(style)
          .setDisabled(disabled),
      );
    }
    rows.push(row.toJSON());
  }

  const actionRow = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId("five:key:ENTER")
        .setLabel("⏎ Enter")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId("five:key:BACKSPACE")
        .setLabel("⌫")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
    )
    .toJSON();
  rows.push(actionRow);

  return rows;
}

export const fiveCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("five")
      .setDescription("Play Five — daily 5-letter word guess (6 tries)")
      .setDescriptionLocalizations(localizationsFor("five"))
      .addSubcommand((sub) =>
        sub.setName("play").setDescription("Play today's Five game"),
      )
      .addSubcommand((sub) =>
        sub.setName("stats").setDescription("Show your Five stats"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("leaderboard")
          .setDescription("Show Five leaderboards")
          .addStringOption((opt) =>
            opt.setName("type").setDescription("Leaderboard type").setRequired(false)
              .addChoices({ name: "Streak", value: "streak" }, { name: "Wins", value: "wins" }),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("set-channel")
          .setDescription("Set this server's Five channel (admin)")
          .addChannelOption((opt) =>
            opt.setName("channel").setDescription("Five channel").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("set-timezone")
          .setDescription("Set the timezone for daily reset (admin)")
          .addStringOption((opt) =>
            opt.setName("timezone").setDescription("IANA timezone (e.g., America/New_York)").setRequired(true),
          ),
      );
    return b;
  })(),
  module: "five" as any,
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("five:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const subcommand = interaction.options.getSubcommand();
    if (!subcommand) {
      await interaction.editReply({
        content: t("five:error:unknownSubcommand"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    const settings = await fiveRepository.getSettings(guild.id);
    const now = Date.now();
    const date = getGuildDate(settings.timezone, now);
    const userId = interaction.user.id;

    if (subcommand === "play") {
      // Check if a channel is designated and we're not in it
      const channelId = settings.channelId ?? "";
      if (channelId && interaction.channelId !== channelId) {
        await interaction.editReply({
          content: t("five:play:error:wrongChannel", { channelId }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      // Load or create today's game state for this user
      let state = await fiveRepository.getGameState(guild.id, userId, date);
      if (!state) {
        state = createEmptyState(guild.id, userId, date);
        await fiveRepository.saveGameState(guild.id, userId, date, state);
      }

      // If game already ended, show final state with share button
      if (state.ended) {
        const embed = buildGameEmbed(state, guild.name ?? "Unknown Guild", date);
        const shareButton = new ActionRowBuilder<ButtonBuilder>()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(buildShareCustomId(guild.id, userId, date))
              .setLabel(t("five:share:button"))
              .setStyle(ButtonStyle.Primary),
          )
          .toJSON();

        await interaction.editReply({
          embeds: [embed.toJSON()],
          components: [shareButton],
          allowedMentions: { parse: [] },
        });
        return;
      }

      // Show current game state with keyboard
      const embed = buildGameEmbed(state, guild.name ?? "Unknown Guild", date);
      const components = buildKeyboardComponents(state);

      // Send the game message (ephemeral followup since we deferred ephemeral)
      await interaction.editReply({
        embeds: [embed.toJSON()],
        components,
        allowedMentions: { parse: [] },
      });

      return;
    }

    if (subcommand === "stats") {
      const target = interaction.options.getUser("user") ?? interaction.user;
      const stats = await fiveRepository.getStats(guild.id, target.id);

      const winRate = stats.gamesPlayed > 0
        ? Math.round((stats.gamesWon / stats.gamesPlayed) * 100)
        : 0;

      let distText = "";
      for (let i = 1; i <= MAX_GUESSES; i++) {
        const count = stats.guessDistribution[String(i)] ?? 0;
        const bar = "█".repeat(Math.min(count, 20));
        distText += `\n${i}: ${bar} ${count}`;
      }
      if (!distText) distText = "\nNo wins yet.";

      await interaction.editReply({
        content: t("five:stats", {
          user: `<@${target.id}>`,
          played: String(stats.gamesPlayed),
          won: String(stats.gamesWon),
          winRate: String(winRate),
          streak: String(stats.currentStreak),
          maxStreak: String(stats.maxStreak),
          distribution: distText,
        }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "leaderboard") {
      const type = interaction.options.getString("type") ?? "streak";
      let top: Array<{ userId: string; stats: { currentStreak: number; gamesWon: number } }> = [];

      if (type === "streak") {
        top = await fiveRepository.getTopStreaks(guild.id, 10);
      } else {
        top = await fiveRepository.getTopWins(guild.id, 10);
      }

      if (top.length === 0) {
        await interaction.editReply({
          content: t("five:leaderboard:empty"),
          allowedMentions: { parse: [] },
        });
        return;
      }

      const lines = top.map((entry, i) => {
        const val = type === "streak" ? entry.stats.currentStreak : entry.stats.gamesWon;
        return `${i + 1}. <@${entry.userId}> — ${val}`;
      });

      await interaction.editReply({
        content: t("five:leaderboard:title", { type: type === "streak" ? "Streak" : "Wins" }) + "\n" + lines.join("\n"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "set-channel") {
      if (!interaction.memberPermissions?.has("ManageGuild")) {
        await interaction.editReply({
          content: t("five:setChannel:error:noPermission"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const channel = interaction.options.getChannel("channel", true);
      if (!channel?.isText()) {
        await interaction.editReply({
          content: t("five:setChannel:error:notText"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      await fiveRepository.setChannel(guild.id, channel.id);
      await interaction.editReply({
        content: t("five:setChannel:success", { channelId: channel.id }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === "set-timezone") {
      if (!interaction.memberPermissions?.has("ManageGuild")) {
        await interaction.editReply({
          content: t("five:setTimezone:error:noPermission"),
          allowedMentions: { parse: [] },
        });
        return;
      }
      const tz = interaction.options.getString("timezone", true);
      try {
        Intl.DateTimeFormat(undefined, { timeZone: tz });
      } catch {
        await interaction.editReply({
          content: t("five:setTimezone:error:invalid", { timezone: tz }),
          allowedMentions: { parse: [] },
        });
        return;
      }
      await fiveRepository.setSettings(guild.id, { timezone: tz });
      await interaction.editReply({
        content: t("five:setTimezone:success", { timezone: tz }),
        allowedMentions: { parse: [] },
      });
      return;
    }

    await interaction.editReply({
      content: t("five:error:unknownSubcommand"),
      allowedMentions: { parse: [] },
    });
  },
};
