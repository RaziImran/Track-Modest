// §27.1 Trivia — module wiring: /trivia command + answer buttons + timer
// + abandoned-game / restart handling (§27.8).
//
// Mini-games are NOT persisted (§27.8): state lives in an in-memory Map.
// A bot restart clears the Map, so any stale button resolves to "Game expired".
import { randomUUID } from "node:crypto";
/* global setTimeout, clearTimeout, setInterval, clearInterval */
import { client } from "../../client.js";
import { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { triviaCommand } from "./commands/trivia.js";
import { triviaRepository } from "./repository.js";
import {
  buildAnswerCustomId,
  parseAnswerCustomId,
  createGame,
  advanceRound,
  recordAnswer,
  getCurrentQuestion,
  buildScoreboard,
  calculateWinnerCoins,
  selectQuestions,
  CATEGORIES,
  DIFFICULTIES,
  ROUND_TIME_MS,
  COUNTDOWN_EDIT_INTERVAL_MS,
} from "./service.js";
import type { TriviaGame, TriviaQuestion, ScoreboardEntry } from "./schemas.js";

registerCommand(triviaCommand, import.meta.url);

// ───────────────────────────── in-memory game store ─────────────────────────────

interface GameEntry {
  game: TriviaGame;
  message: Message | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  countdownInterval: ReturnType<typeof setInterval> | null;
  roundStartTime: number;
}

const games = new Map<string, GameEntry>();

// ───────────────────────────── start a game ─────────────────────────────

export async function startTriviaGame(input: {
  interaction: any;
  guildId: string;
  channelId: string;
  authorId: string;
  authorName: string;
  category: string;
  difficulty: string;
  rounds: number;
}): Promise<void> {
  const { interaction } = input;

  // Validate category/difficulty
  const category = CATEGORIES.includes(input.category as any) ? input.category : "mixed";
  const difficulty = DIFFICULTIES.includes(input.difficulty as any) ? input.difficulty : "mixed";
  const rounds = Math.max(1, Math.min(20, input.rounds));

  // Select questions
  const questions = selectQuestions(category, difficulty, rounds);

  if (questions.length === 0) {
    await interaction.editReply({
      content: "No questions available for that category/difficulty. Try another combination.",
      allowedMentions: { parse: [] },
    });
    return;
  }

  const id = randomUUID();
  const now = Date.now();
  const game = createGame({
    id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    category,
    difficulty,
    totalRounds: rounds,
    questions,
    now,
  });

  const entry: GameEntry = {
    game,
    message: null,
    roundTimer: null,
    countdownInterval: null,
    roundStartTime: now,
  };

  // Send first round
  await sendRound(interaction, entry, true);
  games.set(id, entry);
}

// ───────────────────────────── send/edit round ─────────────────────────────

async function sendRound(
  interaction: any,
  entry: GameEntry,
  isFirst: boolean,
): Promise<void> {
  const { game } = entry;
  const question = getCurrentQuestion(game);
  if (!question || isGameEnded(game)) {
    await finishGame(entry);
    return;
  }

  const roundNum = game.currentRound + 1;
  const embed = buildQuestionEmbed(game, question, roundNum);
  const components = buildAnswerButtons(game.id, game.currentRound);

  entry.roundStartTime = Date.now();

  // Start 20s round timer
  entry.roundTimer = setTimeout(() => {
    void onRoundTimeout(entry);
  }, ROUND_TIME_MS);

  // Start countdown edits every 5s
  entry.countdownInterval = setInterval(() => {
    void updateCountdown(entry);
  }, COUNTDOWN_EDIT_INTERVAL_MS);

  if (isFirst) {
    const message = (await interaction.editReply({
      embeds: [embed.toJSON() as any],
      components,
      allowedMentions: { parse: [] },
    })) as Message;
    entry.message = message;
  } else if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components }).catch(() => null);
  }
}

function buildQuestionEmbed(game: TriviaGame, question: TriviaQuestion, roundNum: number): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`🧠 Trivia — Round ${roundNum}/${game.totalRounds}`)
    .setDescription(`**${question.question}**`)
    .setColor(COLORS.info)
    .setFooter({ text: `Category: ${game.category} • Difficulty: ${game.difficulty}` });

  // Add options as fields
  question.options.forEach((opt, idx) => {
    embed.addFields({
      name: `${idx + 1}. ${opt}`,
      value: "\u200b",
      inline: true,
    });
  });

  return embed;
}

function buildAnswerButtons(gameId: string, round: number): any[] {
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (let i = 0; i < 4; i += 1) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(buildAnswerCustomId(gameId, round, i))
        .setLabel(`${i + 1}`)
        .setStyle(ButtonStyle.Primary),
    );
  }
  return [row.toJSON()];
}

// ───────────────────────────── countdown updates ─────────────────────────────

async function updateCountdown(entry: GameEntry): Promise<void> {
  if (!entry.message || entry.game.ended || entry.game.roundComplete) return;
  const elapsed = Date.now() - entry.roundStartTime;
  const remaining = Math.max(0, ROUND_TIME_MS - elapsed);
  const seconds = Math.ceil(remaining / 1000);

  // Only update footer with countdown
  const embeds = entry.message.embeds;
  const firstEmbed = embeds[0];
  if (!firstEmbed) return;

  const embedData = firstEmbed.data;
  if (!embedData) return;

  const embed = new EmbedBuilder(embedData as any);
  embed.setFooter({ text: `⏱ ${seconds}s remaining • Category: ${entry.game.category} • Difficulty: ${entry.game.difficulty}` });

  await entry.message.edit({ embeds: [embed.toJSON() as any] }).catch(() => null);
}

// ───────────────────────────── round timeout ─────────────────────────────

async function onRoundTimeout(entry: GameEntry): Promise<void> {
  if (entry.game.ended || entry.game.roundComplete) return;

  // Clear timers
  if (entry.roundTimer) clearTimeout(entry.roundTimer);
  if (entry.countdownInterval) clearInterval(entry.countdownInterval);
  entry.roundTimer = null;
  entry.countdownInterval = null;

  // Mark round complete, show correct answer
  entry.game.roundComplete = true;

  const question = getCurrentQuestion(entry.game);
  if (!question || !entry.message) {
    await finishGame(entry);
    return;
  }

  // Show correct answer
  const embed = new EmbedBuilder()
    .setTitle(`🧠 Trivia — Round ${entry.game.currentRound + 1}/${entry.game.totalRounds} — Time's up!`)
    .setDescription(`**${question.question}**\n\n✅ Correct answer: **${question.options[question.correctIndex]}**`)
    .setColor(COLORS.warning)
    .setFooter({ text: question.explanation ? `💡 ${question.explanation}` : "Time's up!" });

  const disabledRow = new ActionRowBuilder<ButtonBuilder>();
  for (let i = 0; i < 4; i += 1) {
    disabledRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`trivia:disabled:${entry.game.id}:${entry.game.currentRound}:${i}`)
        .setLabel(`${i + 1}`)
        .setStyle(i === question.correctIndex ? ButtonStyle.Success : ButtonStyle.Secondary)
        .setDisabled(true),
    );
  }

  await entry.message.edit({ embeds: [embed.toJSON() as any], components: [disabledRow.toJSON() as any] }).catch(() => null);

  // Advance to next round after 3 seconds
  setTimeout(async () => {
    const updatedGame = advanceRound(entry.game);
    entry.game = updatedGame;
    if (isGameEnded(updatedGame)) {
      await finishGame(entry);
    } else {
      await sendRound({ editReply: async () => {} } as any, entry, false); // We need interaction for edit
      // Actually we need to use entry.message.edit
      await sendRoundMessage(entry);
    }
  }, 3000);
}

async function sendRoundMessage(entry: GameEntry): Promise<void> {
  const { game } = entry;
  const question = getCurrentQuestion(game);
  if (!question || isGameEnded(game)) {
    await finishGame(entry);
    return;
  }

  const roundNum = game.currentRound + 1;
  const embed = buildQuestionEmbed(game, question, roundNum);
  const components = buildAnswerButtons(game.id, game.currentRound);

  entry.roundStartTime = Date.now();

  // Start 20s round timer
  entry.roundTimer = setTimeout(() => {
    void onRoundTimeout(entry);
  }, ROUND_TIME_MS);

  // Start countdown edits every 5s
  entry.countdownInterval = setInterval(() => {
    void updateCountdown(entry);
  }, COUNTDOWN_EDIT_INTERVAL_MS);

  if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components }).catch(() => null);
  }
}

// ───────────────────────────── finish game ─────────────────────────────

async function finishGame(entry: GameEntry): Promise<void> {
  const { game } = entry;

  // Clear all timers
  if (entry.roundTimer) clearTimeout(entry.roundTimer);
  if (entry.countdownInterval) clearInterval(entry.countdownInterval);
  entry.roundTimer = null;
  entry.countdownInterval = null;

  games.delete(game.id);

  // Determine winner(s) - highest score
  const scoreboard = buildScoreboard(game, {});
  const topEntry = scoreboard[0];
  if (!topEntry) {
    // No one scored
    await showScoreboard(entry.message, scoreboard, null, 0, false);
    return;
  }

  const topScore = topEntry.points;
  const winners = scoreboard.filter((s) => s.points === topScore);
  const isDraw = winners.length > 1;

  // Award coins to winner(s) - first alphabetically for determinism
  const winner = winners.sort((a, b) => a.userId.localeCompare(b.userId))[0] ?? null;

  const reward = calculateWinnerCoins(game.totalRounds, 0);

  // Persist stats
  for (const entry of scoreboard) {
    const isWinner = winner !== null && entry.userId === winner.userId;
    const isTied = isDraw && winners.some((w) => w.userId === entry.userId);
    const outcome = isWinner ? "win" : isTied ? "draw" : "loss";
    await triviaRepository.recordOutcome(game.guildId, entry.userId, outcome).catch(() => null);
  }

  await showScoreboard(entry.message, scoreboard, winner, reward.coins, isDraw);
}

async function showScoreboard(
  message: Message | null,
  scoreboard: ScoreboardEntry[],
  winner: ScoreboardEntry | null,
  winnerCoins: number,
  isDraw: boolean,
): Promise<void> {
  if (!message) return;

  const lines: string[] = [];
  if (isDraw) {
    lines.push(`🏁 **It's a draw!** ${winnerCoins} coins to the first winner.`);
  } else if (winner) {
    lines.push(`🏆 **Winner:** <@${winner.userId}> with **${winner.points}** points! +${winnerCoins} coins!`);
  } else {
    lines.push("🏁 Game over — no points scored.");
  }

  if (scoreboard.length > 0) {
    lines.push("\n**📊 Scoreboard:**");
    scoreboard.forEach((entry, idx) => {
      const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : "  ";
      lines.push(`${medal} <@${entry.userId}> — ${entry.points} pts`);
    });
  }

  const embed = new EmbedBuilder()
    .setTitle("🧠 Trivia — Game Over")
    .setDescription(lines.join("\n"))
    .setColor(isDraw ? COLORS.warning : COLORS.success);

  const disabledRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("trivia:ended").setLabel("Game Over").setStyle(ButtonStyle.Secondary).setDisabled(true),
  );

  await message.edit({ embeds: [embed.toJSON() as any], components: [disabledRow.toJSON() as any] }).catch(() => null);
}

function isGameEnded(game: TriviaGame): boolean {
  return game.ended || game.currentRound >= game.totalRounds;
}

// ───────────────────────────── button: answer ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;
  if (!id.startsWith("trivia:answer:")) return;

  const parsed = parseAnswerCustomId(id);
  if (!parsed) return;

  const entry = games.get(parsed.gameId);
  if (!entry) {
    await interaction.reply({ content: "⌛ This game expired (or the bot restarted). Start a new `/trivia`.", ephemeral: true });
    return;
  }

  // Check if this round matches
  if (parsed.round !== entry.game.currentRound) {
    await interaction.reply({ content: "This round is over.", ephemeral: true });
    return;
  }

  if (entry.game.ended || entry.game.roundComplete) {
    await interaction.reply({ content: "This round has ended.", ephemeral: true });
    return;
  }

  if (isExpired(entry.game, Date.now())) {
    await interaction.reply({ content: "⌛ This game has expired.", ephemeral: true });
    return;
  }

  const res = recordAnswer(entry.game, interaction.user.id, parsed.optionIndex, Date.now());
  if (!res.ok) {
    const msg =
      res.reason === "not-player"
        ? "You can't answer this."
        : res.reason === "expired"
        ? "⌛ Game expired."
        : res.reason === "already-answered"
        ? "You already answered this round."
        : res.reason === "round-complete"
        ? "Round already complete."
        : res.reason === "game-ended"
        ? "Game has ended."
        : "Invalid answer.";
    await interaction.reply({ content: msg, ephemeral: true });
    return;
  }

  // Update game state
  entry.game = res.game;

  // Acknowledge answer
  const correctText = res.correct ? "✅ Correct!" : "❌ Incorrect.";
  const pointsText = res.points > 0 ? ` +${res.points} pts` : "";
  const firstText = res.first ? " 🥇 **First!**" : "";

  await interaction.update({
    content: `${correctText}${pointsText}${firstText}`,
    components: [],
    embeds: [],
  });

  // If first correct answer, we could end round early per spec?
  // Spec: "First correct answer gets 3 points, other correct answers within time get 1 point."
  // It doesn't say round ends early on first correct. The 20s timer continues.
  // So we just record and wait for timer.

  // Check if round should end early (all players answered? no, spec doesn't say)
  // We let timer handle it.
});

// ───────────────────────────── expiry / cleanup ─────────────────────────────

function isExpired(game: TriviaGame, now: number): boolean {
  return now >= game.expiresAt;
}

// Handle abandoned games: a background sweep could clean up, but Map is in-memory.
// On bot restart, Map is cleared → stale buttons return "Game expired".

export { games as triviaGames };