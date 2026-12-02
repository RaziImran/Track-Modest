// §27.4 Rock-paper-scissors — module wiring: /rps command + secret-pick buttons
// + public reveal + abandoned-game / restart handling (§27.8).
//
// Mini-games are NOT persisted (§27.8): state lives in an in-memory Map. A bot
// restart clears the Map, so any stale button resolves to "Game expired".
import { randomUUID } from "node:crypto";
/* global setTimeout, clearTimeout */
import { client } from "../../client.js";
import { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { rpsCommand } from "./commands/rps.js";
import { rpsRepository } from "./repository.js";
import {
  buildPickCustomId,
  parsePickCustomId,
  createGame,
  chooseBotMove,
  recordPick,
  computeResult,
  isExpired,
  isPlayer,
  MOVE_EMOJI,
  MOVES,
} from "./service.js";
import type { Move, RpsGame } from "./schemas.js";

registerCommand(rpsCommand, import.meta.url);

// ───────────────────────────── in-memory game store ─────────────────────────────

interface GameEntry {
  game: RpsGame;
  message: Message | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const games = new Map<string, GameEntry>();

const CHOOSE_PREFIX = "rps:choose:";

// ───────────────────────────── start a game ─────────────────────────────

export async function startRpsGame(input: {
  interaction: any;
  guildId: string;
  channelId: string;
  p1Id: string;
  p1Name: string;
  p2Id: string | null;
  p2Name: string | null;
}): Promise<void> {
  const { interaction } = input;

  const id = randomUUID();
  const game = createGame({
    id,
    guildId: input.guildId,
    channelId: input.channelId,
    p1Id: input.p1Id,
    p2Id: input.p2Id,
    now: Date.now(),
    presetP2Move: input.p2Id === null ? chooseBotMove() : undefined,
  });

  const opponentLabel = input.p2Name ?? "the bot";
  const embed = new EmbedBuilder()
    .setTitle("🪨 Rock · Paper · Scissors")
    .setDescription(
      `**${input.p1Name}** vs **${opponentLabel}** — both players click **Choose your move** and pick in secret. Moves reveal together!`,
    )
    .setColor(COLORS.info);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${CHOOSE_PREFIX}${id}`).setLabel("Choose your move").setStyle(ButtonStyle.Primary),
  );

  const message = (await interaction.editReply({
    embeds: [embed.toJSON() as any],
    components: [row],
    allowedMentions: { parse: [] },
  })) as Message;

  const entry: GameEntry = { game, message, timer: null };
  entry.timer = setTimeout(() => {
    void expireGame(id);
  }, game.expiresAt - Date.now());
  games.set(id, entry);
}

// ───────────────────────────── expiry / cleanup ─────────────────────────────

async function expireGame(id: string): Promise<void> {
  const entry = games.get(id);
  if (!entry) return;
  games.delete(id);
  if (entry.timer) clearTimeout(entry.timer);
  if (entry.message) {
    const embed = new EmbedBuilder()
      .setTitle("🪨 Rock · Paper · Scissors")
      .setDescription("⌛ Game expired — no result. Start a new `/rps` to play again.")
      .setColor(COLORS.warning);
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("rps:expired").setLabel("Expired").setStyle(ButtonStyle.Secondary).setDisabled(true),
    );
    await entry.message.edit({ embeds: [embed.toJSON() as any], components: [row as any] }).catch(() => null);
  }
}

async function finishGame(id: string): Promise<void> {
  const entry = games.get(id);
  if (!entry) return;
  const { game } = entry;
  const result = computeResult(game);
  if (!result) return;

  games.delete(id);
  if (entry.timer) clearTimeout(entry.timer);

  // Persist stats (only humans).
  await rpsRepository.recordOutcome(game.guildId, game.p1Id, result.p1Outcome).catch(() => null);
  if (game.p2Id !== null) {
    await rpsRepository.recordOutcome(game.guildId, game.p2Id, result.p2Outcome).catch(() => null);
  }

  const p1Label = result.winner === "p1" ? "🏆 winner" : result.winner === "draw" ? "draw" : "lost";
  const p2Label = result.winner === "p2" ? "🏆 winner" : result.winner === "draw" ? "draw" : "lost";

  const embed = new EmbedBuilder()
    .setTitle("🪨 Rock · Paper · Scissors — Reveal!")
    .setColor(result.winner === "draw" ? COLORS.warning : COLORS.success)
    .addFields(
      { name: "Player 1", value: `${MOVE_EMOJI[result.p1Move]} ${result.p1Move} — ${p1Label}`, inline: true },
      { name: game.p2Id === null ? "Bot" : "Player 2", value: `${MOVE_EMOJI[result.p2Move]} ${result.p2Move} — ${p2Label}`, inline: true },
    );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("rps:done").setLabel("Game over").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );

  if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components: [row as any] }).catch(() => null);
  }
}

// ───────────────────────────── button: choose (participant gate) ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;

  if (id.startsWith(CHOOSE_PREFIX)) {
    const gameId = id.slice(CHOOSE_PREFIX.length);
    const entry = games.get(gameId);
    if (!entry || isExpired(entry.game, Date.now())) {
      await interaction.reply({ content: "⌛ This game expired (or the bot restarted). Start a new `/rps`.", ephemeral: true });
      return;
    }
    if (!isPlayer(entry.game, interaction.user.id)) {
      await interaction.reply({ content: "This isn't your game — only the two players can pick.", ephemeral: true });
      return;
    }
    // Already picked? Send the picker again is harmless, but inform.
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      ...MOVES.map((move) =>
        new ButtonBuilder().setCustomId(buildPickCustomId(gameId, move)).setLabel(`${MOVE_EMOJI[move]} ${move}`).setStyle(ButtonStyle.Secondary),
      ),
    );
    await interaction.reply({ content: "Pick your move in secret:", components: [row as any], ephemeral: true });
    return;
  }

  if (id.startsWith("rps:pick:")) {
    const parsed = parsePickCustomId(id);
    if (!parsed) return;
    const entry = games.get(parsed.gameId);
    if (!entry) {
      await interaction.reply({ content: "⌛ This game expired (or the bot restarted). Start a new `/rps`.", ephemeral: true });
      return;
    }
    const res = recordPick(entry.game, interaction.user.id, parsed.move as Move, Date.now());
    if (!res.ok) {
      const msg =
        res.reason === "not-player"
          ? "This isn't your game."
          : res.reason === "expired"
            ? "⌛ Game expired."
            : res.reason === "complete"
              ? "Both moves are already locked in."
              : "You already picked.";
      await interaction.reply({ content: msg, ephemeral: true });
      return;
    }
    entry.game = res.game;
    await interaction.update({ content: `${MOVE_EMOJI[parsed.move]} Locked in! Waiting for the other player…`, components: [] });

    if (computeResult(entry.game)) {
      await finishGame(parsed.gameId);
    }
    return;
  }
});

export { games as rpsGames };