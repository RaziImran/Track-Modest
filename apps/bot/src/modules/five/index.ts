// §43 G7 Five — module wiring: /five command + keyboard interactions + share button.
import { client } from "../../client.js";
import { Events, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { fiveCommand } from "./commands/five.js";
import { fiveRepository } from "./repository.js";
import {
  buildShareCustomId,
  parseShareCustomId,
  createEmptyState,
  getGuildDate,
  loadState,
  isValidGuess,
  applyGuess,
  getKeyboardState,
  buildFullShareText,
  KEYBOARD_LAYOUT,
  MAX_GUESSES,
  FIVE_CUSTOM_ID_PREFIX,
} from "./service.js";
import { translate } from "@modest/i18n";

registerCommand(fiveCommand, import.meta.url);

// ───────────────────────────── helpers ─────────────────────────────

function buildGameEmbed(
  state: ReturnType<typeof loadState>,
  guildName: string,
  date: string,
  currentBuffer: string = "",
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`Five — ${date}`)
    .setColor(state.won ? COLORS.success : state.ended ? COLORS.error : COLORS.info);

  const gridLines: string[] = [];
  for (let i = 0; i < MAX_GUESSES; i++) {
    if (i < state.guesses.length) {
      gridLines.push(`**${i + 1}.** ${state.guesses[i]!.toUpperCase().split("").join(" ")}`);
    } else if (i === state.guesses.length && !state.ended) {
      // Show current buffer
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
          .setCustomId(`${FIVE_CUSTOM_ID_PREFIX}:key:${letter}`)
          .setLabel(letter)
          .setStyle(style)
          .setDisabled(disabled),
      );
    }
    rows.push(row.toJSON());
  }

  // Enter/Backspace row
  const actionRow = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(`${FIVE_CUSTOM_ID_PREFIX}:key:ENTER`)
        .setLabel("⏎ Enter")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId(`${FIVE_CUSTOM_ID_PREFIX}:key:BACKSPACE`)
        .setLabel("⌫")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
    )
    .toJSON();
  rows.push(actionRow);

  return rows;
}

// ───────────────────────────── in-memory current guess buffer ─────────────────────────────

// Track the current guess being typed per user per guild
interface GuessBuffer {
  userId: string;
  guildId: string;
  buffer: string;
  messageId: string | null;
  channelId: string;
}

const guessBuffers = new Map<string, GuessBuffer>(); // key: ${guildId}:${userId}

function getBufferKey(guildId: string, userId: string): string {
  return `${guildId}:${userId}`;
}

function getBuffer(guildId: string, userId: string): GuessBuffer | undefined {
  return guessBuffers.get(getBufferKey(guildId, userId));
}

function setBuffer(buffer: GuessBuffer): void {
  guessBuffers.set(getBufferKey(buffer.guildId, buffer.userId), buffer);
}

function clearBuffer(guildId: string, userId: string): void {
  guessBuffers.delete(getBufferKey(guildId, userId));
}

// ───────────────────────────── keyboard interactions ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;

  // Keyboard key press
  if (id.startsWith(`${FIVE_CUSTOM_ID_PREFIX}:key:`)) {
    const key = id.split(":")[3];
    if (!key) return;

    if (!interaction.guild || !interaction.member) {
      await interaction.reply({
        content: translate("five:error:notInServer"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const guildId = interaction.guildId!;
    const userId = interaction.user.id;
    const channelId = interaction.channelId!;

    const settings = await fiveRepository.getSettings(guildId);
    const now = Date.now();
    const date = getGuildDate(settings.timezone, now);

    // Check channel restriction
    const designatedChannelId = settings.channelId ?? "";
    if (designatedChannelId && channelId !== designatedChannelId) {
      await interaction.reply({
        content: translate("five:play:error:wrongChannel", { channelId: designatedChannelId }),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Load current game state for this user
    let state = await fiveRepository.getGameState(guildId, userId, date);
    if (!state) {
      state = createEmptyState(guildId, userId, date);
      await fiveRepository.saveGameState(guildId, userId, date, state);
    }

    if (state.ended) {
      await interaction.reply({
        content: translate("five:play:error:alreadyEnded"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Get or create buffer
    let buffer = getBuffer(guildId, userId);
    if (!buffer) {
      buffer = { userId, guildId, buffer: "", messageId: null, channelId };
    }

    // Handle key press
    if (key === "BACKSPACE") {
      buffer.buffer = buffer.buffer.slice(0, -1);
    } else if (key === "ENTER") {
      // Submit guess
      if (buffer.buffer.length !== 5) {
        await interaction.reply({
          content: translate("five:play:error:notFiveLetters"),
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }
      if (!isValidGuess(buffer.buffer)) {
        await interaction.reply({
          content: translate("five:play:error:notInDictionary"),
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }

      // Apply guess
      const { newState } = applyGuess(state, buffer.buffer, now);
      state = newState;
      await fiveRepository.saveGameState(guildId, userId, date, state);

      // Check if game ended
      if (state.ended) {
        // Update stats
        await fiveRepository.updateStatsAfterGame(
          guildId,
          userId,
          state.won,
          state.guesses.length,
          date,
        );
        clearBuffer(guildId, userId);
      } else {
        // Clear buffer for next guess
        buffer.buffer = "";
        setBuffer(buffer);
      }

      // Update the game message
      const embed = buildGameEmbed(state, interaction.guild?.name ?? "Unknown Guild", date);
      const components = state.ended
        ? [
            new ActionRowBuilder<ButtonBuilder>()
              .addComponents(
                new ButtonBuilder()
                  .setCustomId(buildShareCustomId(guildId, userId, date))
                  .setLabel(translate("five:share:button"))
                  .setStyle(ButtonStyle.Primary),
              )
              .toJSON(),
          ]
        : buildKeyboardComponents(state);

      // Edit the original interaction message (which has the keyboard)
      if (buffer.messageId) {
        try {
          const msg = await interaction.channel?.messages.fetch(buffer.messageId);
          if (msg) {
            await msg.edit({ embeds: [embed.toJSON() as any], components, allowedMentions: { parse: [] } });
          }
        } catch {
          // Message not found, send new one
          const newMsg = await interaction.followUp({
            embeds: [embed.toJSON() as any],
            components,
            allowedMentions: { parse: [] },
          });
          buffer.messageId = newMsg.id;
          setBuffer(buffer);
        }
      } else {
        const newMsg = await interaction.followUp({
          embeds: [embed.toJSON() as any],
          components,
          allowedMentions: { parse: [] },
        });
        buffer.messageId = newMsg.id;
        setBuffer(buffer);
      }

      await interaction.deferUpdate().catch(() => null);
      return;
    } else {
      // Letter key
      if (buffer.buffer.length < 5) {
        buffer.buffer += key;
      }
    }

    // Update the keyboard display with current buffer
    buffer.channelId = channelId;
    setBuffer(buffer);

    // Update the message with current buffer preview
    const embed = buildGameEmbed(state, interaction.guild?.name ?? "Unknown Guild", date, buffer.buffer);
    const components = buildKeyboardComponents(state);

    if (buffer.messageId) {
      try {
        const msg = await interaction.channel?.messages.fetch(buffer.messageId);
        if (msg) {
          await msg.edit({ embeds: [embed.toJSON() as any], components, allowedMentions: { parse: [] } });
        }
      } catch {
        const newMsg = await interaction.followUp({
          embeds: [embed.toJSON() as any],
          components,
          allowedMentions: { parse: [] },
        });
        buffer.messageId = newMsg.id;
        setBuffer(buffer);
      }
    } else {
      const newMsg = await interaction.followUp({
        embeds: [embed.toJSON() as any],
        components,
        allowedMentions: { parse: [] },
      });
      buffer.messageId = newMsg.id;
      setBuffer(buffer);
    }

    await interaction.deferUpdate().catch(() => null);
    return;
  }

  // Share button
  if (id.startsWith("five:share:")) {
    const parsed = parseShareCustomId(id);
    if (!parsed) return;

    if (!interaction.guild || interaction.guildId !== parsed.guildId) {
      await interaction.reply({
        content: translate("five:share:error:wrongGuild"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Load the specific user's game state
    const state = await fiveRepository.getGameState(parsed.guildId, parsed.userId, parsed.date);
    if (!state) {
      await interaction.reply({
        content: translate("five:share:error:noGame"),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    const shareText = buildFullShareText(state, parsed.date);
    await interaction.reply({
      content: shareText,
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }
});

export { fiveRepository as fiveRepo };