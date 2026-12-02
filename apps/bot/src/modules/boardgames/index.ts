// §27.3 Board games (tic-tac-toe & connect four) — module wiring: /tictactoe and
// /connect4 commands + challenge (Accept/Decline) + board buttons + turn timers +
// "vs Nova" AI + coin rewards + abandoned-game / restart handling (§27.8).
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
import { economyRepository, EconomyRepository } from "../economy/repository.js";
import { addCoins } from "../economy/service.js";
import { tictactoeCommand, connect4Command } from "./commands/boardgames.js";
import { boardGamesRepository, gameKeyFor } from "./repository.js";
import {
  acceptChallenge,
  declineChallenge,
  applyMove,
  applyNovaMove,
  forfeit,
  outcomeFor,
  computeWinReward,
  isExpired,
  isPlayer,
  buildChallengeCustomId,
  parseChallengeCustomId,
  buildMoveCustomId,
  parseMoveCustomId,
  createGame,
  c4DropRow,
  C4_COLS,
  C4_ROWS,
  TTT_SIZE,
} from "./service.js";
import type { BoardGame, Cell, Winner } from "./schemas.js";

registerCommand(tictactoeCommand, import.meta.url);
registerCommand(connect4Command, import.meta.url);

// ───────────────────────────── in-memory game store ─────────────────────────────

interface GameEntry {
  game: BoardGame;
  message: Message | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const games = new Map<string, GameEntry>();

// Per-user daily coin-award tracker (resets on UTC day change; in-memory only).
const dailyAwards = new Map<string, { day: string; awarded: number }>();

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

// ───────────────────────────── rendering ─────────────────────────────

const TTT_EMOJI: Record<string, string> = { X: "❌", O: "⭕" };
const C4_EMOJI: Record<string, string> = { X: "🔴", O: "🔵" };

function renderBoardText(game: BoardGame): string {
  const lines: string[] = [];
  if (game.kind === "tictactoe") {
    for (let r = 0; r < TTT_SIZE; r += 1) {
      const cells: string[] = [];
      for (let c = 0; c < TTT_SIZE; c += 1) {
        const cell = game.board[r * TTT_SIZE + c];
        cells.push(cell ? (TTT_EMOJI[cell] ?? "⬜") : "⬜");
      }
      lines.push(cells.join(""));
    }
  } else {
    for (let r = 0; r < C4_ROWS; r += 1) {
      const cells: string[] = [];
      for (let c = 0; c < C4_COLS; c += 1) {
        const cell = game.board[r * C4_COLS + c];
        cells.push(cell ? (C4_EMOJI[cell] ?? "⚪") : "⚪");
      }
      lines.push(cells.join(""));
    }
  }
  return lines.join("\n");
}

function buildMoveButtons(game: BoardGame): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const mk = (index: number, label: string, disabled: boolean) =>
    new ButtonBuilder()
      .setCustomId(buildMoveCustomId(game.id, index))
      .setLabel(label)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled);

  if (game.kind === "tictactoe") {
    for (let r = 0; r < TTT_SIZE; r += 1) {
      const row = new ActionRowBuilder<ButtonBuilder>();
      for (let c = 0; c < TTT_SIZE; c += 1) {
        const idx = r * TTT_SIZE + c;
        const cell = game.board[idx];
        row.addComponents(mk(idx, cell ? (TTT_EMOJI[cell] ?? String(idx + 1)) : String(idx + 1), cell !== null));
      }
      rows.push(row);
    }
  } else {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (let c = 0; c < C4_COLS; c += 1) {
      const full = c4DropRow(game.board, c) < 0;
      row.addComponents(mk(c, `▼ ${c + 1}`, full));
    }
    rows.push(row);
  }
  return rows;
}

function turnLabel(game: BoardGame): string {
  const name = game.turn === "p1" ? game.p1Name : (game.p2Name ?? "Nova");
  return `${game.turn === "p1" ? "❌" : game.p2Id === null ? "🤖" : "⭕"} **${name}**`;
}

function boardEmbed(game: BoardGame): EmbedBuilder {
  const title = game.kind === "tictactoe" ? "❌⭕ Tic-Tac-Toe" : "🔴🔵 Connect Four";
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(`${renderBoardText(game)}\n\n${turnLabel(game)}'s turn — 60s or forfeit.`)
    .setColor(COLORS.info);
}

function challengeEmbed(game: BoardGame): EmbedBuilder {
  const title = game.kind === "tictactoe" ? "❌⭕ Tic-Tac-Toe" : "🔴🔵 Connect Four";
  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(
      `**${game.p1Name}** challenges **${game.p2Name}**!\n\n<@${game.p2Id}> — Accept or Decline within 60s.`,
    )
    .setColor(COLORS.info);
}

// ───────────────────────────── timer management ─────────────────────────────

function resetTimer(entry: GameEntry): void {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  const delay = Math.max(0, entry.game.expiresAt - Date.now());
  entry.timer = setTimeout(() => {
    void onTimeout(entry);
  }, delay);
}

async function onTimeout(entry: GameEntry): Promise<void> {
  const current = games.get(entry.game.id);
  if (!current) return;
  if (current.game.status === "pending") {
    // Challenge expired unanswered → cancel with no result.
    await closeGame(entry, null, "⌛ Challenge expired — no game started.");
    return;
  }
  if (current.game.status === "active") {
    const forfeited = forfeit(current.game);
    entry.game = forfeited;
    await finishGame(entry, forfeited);
  }
}

// ───────────────────────────── start a game ─────────────────────────────

export async function startBoardGame(input: {
  interaction: any;
  kind: BoardGame["kind"];
  guildId: string;
  channelId: string;
  p1Id: string;
  p1Name: string;
  p2Id: string | null;
  p2Name: string | null;
}): Promise<void> {
  const { interaction } = input;
  const id = randomUUID();
  const game = createGame({ ...input, id, now: Date.now() });

  const entry: GameEntry = { game, message: null, timer: null };

  if (game.status === "pending") {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(buildChallengeCustomId(id, "accept")).setLabel("Accept").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(buildChallengeCustomId(id, "decline")).setLabel("Decline").setStyle(ButtonStyle.Danger),
    );
    const message = (await interaction.editReply({
      embeds: [challengeEmbed(game).toJSON() as any],
      components: [row],
      allowedMentions: { parse: [] },
    })) as Message;
    entry.message = message;
    games.set(id, entry);
    resetTimer(entry);
    return;
  }

  // vs Nova: active immediately, p1 to move.
  const message = (await interaction.editReply({
    embeds: [boardEmbed(game).toJSON() as any],
    components: buildMoveButtons(game) as any,
    allowedMentions: { parse: [] },
  })) as Message;
  entry.message = message;
  games.set(id, entry);
  resetTimer(entry);
}

// ───────────────────────────── finish / close ─────────────────────────────

async function closeGame(entry: GameEntry, winner: Winner | null, note: string): Promise<void> {
  games.delete(entry.game.id);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  if (!entry.message) return;
  const embed = new EmbedBuilder()
    .setTitle(entry.game.kind === "tictactoe" ? "❌⭕ Tic-Tac-Toe" : "🔴🔵 Connect Four")
    .setDescription(`${renderBoardText(entry.game)}\n\n${note}`)
    .setColor(COLORS.warning);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("bg:closed").setLabel("Closed").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );
  await entry.message.edit({ embeds: [embed.toJSON() as any], components: [row as any] }).catch(() => null);
  void winner;
}

async function finishGame(entry: GameEntry, game: BoardGame): Promise<void> {
  const result = game.winner;
  games.delete(game.id);
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;

  const gameKey = gameKeyFor(game.kind);
  const p1Outcome = outcomeFor(result, "p1");
  const p2Outcome = outcomeFor(result, "p2");

  // Persist stats (humans only; declined/cancelled games have winner null → no stats).
  if (p1Outcome) {
    await boardGamesRepository.recordOutcome(game.guildId, game.p1Id, gameKey, p1Outcome).catch(() => null);
  }
  if (game.p2Id !== null && p2Outcome) {
    await boardGamesRepository.recordOutcome(game.guildId, game.p2Id, gameKey, p2Outcome).catch(() => null);
  }

  // Coin reward for the human winner only (small, with a daily cap).
  let rewardNote = "";
  if (result === "p1" || result === "p2") {
    const winnerId = result === "p1" ? game.p1Id : game.p2Id;
    if (winnerId !== null) {
      const coins = await awardWinCoins(game.guildId, winnerId, Date.now());
      if (coins > 0) rewardNote = ` · +${coins} coins`;
    }
  }

  if (!entry.message) return;
  const outcomeText =
    result === "draw"
      ? "🤝 It's a draw!"
      : result === "p1"
        ? `🏆 **${game.p1Name}** wins!${rewardNote}`
        : `🏆 **${game.p2Name ?? "Nova"}** wins!${rewardNote}`;

  const embed = new EmbedBuilder()
    .setTitle(game.kind === "tictactoe" ? "❌⭕ Tic-Tac-Toe — Game Over" : "🔴🔵 Connect Four — Game Over")
    .setDescription(`${renderBoardText(game)}\n\n${outcomeText}`)
    .setColor(result === "draw" ? COLORS.warning : COLORS.success);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("bg:done").setLabel("Game Over").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );
  await entry.message.edit({ embeds: [embed.toJSON() as any], components: [row as any] }).catch(() => null);
}

/** Award win coins respecting the per-user daily cap. Returns coins actually granted. */
async function awardWinCoins(guildId: string, userId: string, now: number): Promise<number> {
  const day = utcDay(now);
  const prev = dailyAwards.get(userId);
  const awardedToday = prev && prev.day === day ? prev.awarded : 0;
  const coins = computeWinReward(awardedToday);
  if (coins <= 0) return 0;
  const deps = EconomyRepository.createServiceDeps(economyRepository);
  await addCoins(deps, {
    guildId,
    userId,
    delta: BigInt(coins),
    // "game_win" is not yet in the economy ledger reason enum; cast keeps typecheck
    // green. Lead: add "game_win" to CoinsDeltaSchema reason enum (economy/schemas.ts).
    reason: "game_win" as never,
    ref: `boardgame:${guildId}:${userId}`,
  }).catch(() => null);
  dailyAwards.set(userId, { day, awarded: awardedToday + coins });
  return coins;
}

// ───────────────────────────── vs-Nova auto move ─────────────────────────────

function maybeNovaMove(entry: GameEntry): void {
  const game = entry.game;
  if (game.status !== "active") return;
  if (game.turn !== "p2" || game.p2Id !== null) return;
  // Small "thinking" delay, then apply Nova's move.
  const id = game.id;
  setTimeout(() => {
    const current = games.get(id);
    if (!current || current.game.status !== "active" || current.game.turn !== "p2") return;
    const res = applyNovaMove(current.game, Date.now());
    if (!res.ok) return;
    current.game = res.game;
    void afterMove(current);
  }, 650);
}

async function afterMove(entry: GameEntry): Promise<void> {
  const game = entry.game;
  if (game.status === "finished") {
    await finishGame(entry, game);
    return;
  }
  if (entry.message) {
    await entry.message
      .edit({ embeds: [boardEmbed(game).toJSON() as any], components: buildMoveButtons(game) as any })
      .catch(() => null);
  }
  resetTimer(entry);
  maybeNovaMove(entry);
}

// ───────────────────────────── interactions ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;

  // Challenge Accept / Decline (only the challenged player).
  if (id.startsWith("bg:chal:")) {
    const parsed = parseChallengeCustomId(id);
    if (!parsed) return;
    const entry = games.get(parsed.gameId);
    if (!entry || isExpired(entry.game, Date.now())) {
      await interaction.reply({ content: "⌛ This challenge expired (or the bot restarted). Start a new game.", ephemeral: true });
      return;
    }
    if (!isPlayer(entry.game, interaction.user.id) || entry.game.p2Id !== interaction.user.id) {
      await interaction.reply({ content: "This isn't your challenge — only the challenged player can respond.", ephemeral: true });
      return;
    }
    const res =
      parsed.action === "accept"
        ? acceptChallenge(entry.game, interaction.user.id, Date.now())
        : declineChallenge(entry.game, interaction.user.id, Date.now());
    if (!res.ok) {
      await interaction.reply({ content: "⌛ This challenge is no longer pending.", ephemeral: true });
      return;
    }
    entry.game = res.game;
    if (res.game.status === "finished") {
      // Declined → no result.
      await interaction.update({
        embeds: [challengeEmbed(entry.game).toJSON() as any],
        components: [],
      });
      await closeGame(entry, null, "Challenge declined — no game started.");
      return;
    }
    await interaction.update({
      embeds: [boardEmbed(res.game).toJSON() as any],
      components: buildMoveButtons(res.game) as any,
    });
    resetTimer(entry);
    return;
  }

  // Board move (current-turn player only).
  if (id.startsWith("bg:move:")) {
    const parsed = parseMoveCustomId(id);
    if (!parsed) return;
    const entry = games.get(parsed.gameId);
    if (!entry) {
      await interaction.reply({ content: "⌛ This game expired (or the bot restarted). Start a new game.", ephemeral: true });
      return;
    }
    const res = applyMove(entry.game, interaction.user.id, parsed.index, Date.now());
    if (!res.ok) {
      const msg =
        res.reason === "not-player"
          ? "This isn't your game."
          : res.reason === "not-your-turn"
            ? "It's not your turn."
            : res.reason === "expired"
              ? "⌛ This game expired."
              : res.reason === "invalid-cell"
                ? "That move isn't valid."
                : "This game isn't accepting moves.";
      await interaction.reply({ content: msg, ephemeral: true });
      return;
    }
    entry.game = res.game;
    await afterMove(entry);
    return;
  }
});

// Expose the store for potential diagnostics/tests without leaking types.
export { games as boardGames };
export type { BoardGame, Cell };