// §43 G13 Counting — module wiring: /counting command + counting-channel
// MessageCreate listener + save-button interactions.
//
// Counter state lives in the DB (repository); there is no per-message in-memory
// session (§27.8). A bot restart loses nothing because state is persisted.
import { client } from "../../client.js";
import { Events, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { countingCommand } from "./commands/counting.js";
import { countingRepository } from "./repository.js";
import {
  evaluateGuess,
  loadState,
  parseGuess,
  buildSaveCustomId,
  parseSaveCustomId,
  spendSaveToken,
  COUNTING_CUSTOM_ID_PREFIX,
  SAVE_ACTION,
} from "./service.js";
import { translate } from "@modest/i18n";

registerCommand(countingCommand, import.meta.url);

// ───────────────────────────── message: counting guesses ─────────────────────────────

client.on(Events.MessageCreate, async (message: Message) => {
  if (message.author.bot) return;
  if (!message.guild) return;
  const channelId = message.channelId;
  if (!channelId) return;

  const settings = await countingRepository.getSettings(message.guildId!).catch(() => null);
  if (!settings?.enabled || !settings.channelId) return;
  if (channelId !== settings.channelId) return;

  const guess = parseGuess(message.content ?? "");
  if (guess === null) return; // not a counting attempt; ignore silently

  const now = Date.now();
  const state = loadState(
    await countingRepository.getState(message.guildId!, channelId),
    now,
  );

  const result = evaluateGuess(state, guess, message.author.id, now);
  if (result.kind === "ignored") return;

  if (result.kind === "correct") {
    await countingRepository.saveState(message.guildId!, channelId, result.state);
    await countingRepository.addToken(message.guildId!, message.author.id);
    try {
      // Quiet positive feedback; non-fatal if reactions are unavailable.
      await message.react("✅");
    } catch {
      // ignore
    }
    return;
  }

  // Mistake: persist broken state (with save-pending snapshot) and announce.
  await countingRepository.saveState(message.guildId!, channelId, result.state);

  const tokens = await countingRepository.getTokens(message.guildId!, message.author.id);
  const canSave = tokens > 0 && !!result.state.savePending;

  const announcement =
    result.reason === "same-user"
      ? translate("counting:mistake:sameUser", {
          userId: message.author.id,
          guess: String(guess),
          expected: String(result.expected),
        })
      : translate("counting:mistake:wrongNumber", {
          userId: message.author.id,
          guess: String(guess),
          expected: String(result.expected),
        });

  const components: any[] = canSave
    ? [
        new ActionRowBuilder<ButtonBuilder>()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(buildSaveCustomId(channelId))
              .setLabel(translate("counting:save:button"))
              .setStyle(ButtonStyle.Secondary),
          )
          .toJSON(),
      ]
    : [];

  if (!("send" in message.channel)) return;

  await message.channel
    .send({
      content: announcement,
      components,
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
});

// ───────────────────────────── button: save count ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  if (!interaction.customId.startsWith(`${COUNTING_CUSTOM_ID_PREFIX}:${SAVE_ACTION}:`)) return;

  const parsed = parseSaveCustomId(interaction.customId);
  if (!parsed) return;
  if (!interaction.guild || interaction.channelId !== parsed.channelId) {
    await interaction.reply({
      content: translate("counting:error:wrongChannel"),
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Acknowledge within 3 s.
  await interaction.deferReply();

  const guildId = interaction.guildId!;
  const now = Date.now();
  const state = loadState(await countingRepository.getState(guildId, parsed.channelId), now);

  if (!state.savePending) {
    await interaction.editReply({
      content: translate("counting:save:error:nothingToSave"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const tokens = await countingRepository.getTokens(guildId, interaction.user.id);
  const spend = spendSaveToken(state, tokens, now);
  if (spend.kind === "cannot-save") {
    await interaction.editReply({
      content:
        spend.reason === "no-tokens"
          ? translate("counting:save:error:noTokens")
          : translate("counting:save:error:nothingToSave"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  await countingRepository.saveState(guildId, parsed.channelId, spend.state);
  await countingRepository.setTokens(guildId, interaction.user.id, spend.tokensRemaining);

  // Update the public mistake announcement so everyone sees the save.
  if (interaction.message) {
    await interaction.message
      .edit({
        content: translate("counting:save:success", {
          userId: interaction.user.id,
          count: spend.state.count,
          tokens: spend.tokensRemaining,
        }),
        components: [],
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  await interaction.editReply({
    content: translate("counting:save:confirmed"),
    allowedMentions: { parse: [] },
  });
});

export { countingRepository as countingRepo };
