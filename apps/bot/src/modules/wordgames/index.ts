// §27.2 Word games — module wiring: /hangman, /wordchain, /anagram.
// Typed guesses arrive via MessageCreate in the game channel; Hangman also
// exposes A–M / N–Z letter select menus (buttons).
//
// Mini-games are NOT persisted (§27.8): state lives in per-channel in-memory
// Maps. A bot restart clears the Maps, so stale buttons / messages resolve to
// "Game expired" and typed guesses are ignored. Abandoned games end via
// inactivity / turn timers. Only aggregate GameStat stats are persisted.
import { randomUUID } from "node:crypto";
/* global setTimeout, clearTimeout */
import { client } from "../../client.js";
import { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { hangmanCommand, wordchainCommand, anagramCommand } from "./commands/wordgames.js";
import {
  wordGamesRepository,
  HANGMAN_GAME_KEY,
  WORDCHAIN_GAME_KEY,
  ANAGRAM_GAME_KEY,
} from "./repository.js";
import {
  ABANDONED_GAME_TIMEOUT_MS,
  HANGMAN_LETTER_SETS,
  createHangman,
  isHangmanExpired,
  maskWord,
  renderGallows,
  guessLetter,
  buildHangmanLetterCustomId,
  decodeHangmanLetterCustomId,
  createWordChain,
  isWordChainTurnExpired,
  currentWordChainPlayer,
  playWord,
  applyWordChainTimeout,
  countAlive,
  createAnagram,
  guessAnagram,
  pickRandomWord,
  pickAnagramWord,
} from "./service.js";
import { WORDCHAIN_TURN_MS, HANGMAN_MAX_LIVES } from "./schemas.js";
import type { HangmanGame, WordChainGame, AnagramGame } from "./schemas.js";

registerCommand(hangmanCommand, import.meta.url);
registerCommand(wordchainCommand, import.meta.url);
registerCommand(anagramCommand, import.meta.url);

// ───────────────────────────── in-memory stores (per channel) ─────────────────────────────

interface HangmanEntry {
  game: HangmanGame;
  message: Message | null;
  timer: ReturnType<typeof setTimeout> | null;
  lastGuesserId: string | null;
}

interface WordChainEntry {
  game: WordChainGame;
  message: Message | null;
  timer: ReturnType<typeof setTimeout> | null;
  names: Record<string, string>;
}

interface AnagramEntry {
  game: AnagramGame;
  message: Message | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const hangmanGames = new Map<string, HangmanEntry>(); // channelId -> entry
const wordChainGames = new Map<string, WordChainEntry>();
const anagramGames = new Map<string, AnagramEntry>();

// ───────────────────────────── hangman ─────────────────────────────

export async function startHangmanGame(input: {
  interaction: any;
  guildId: string;
  channelId: string;
  authorId: string;
  authorName: string;
}): Promise<void> {
  const { interaction } = input;
  if (hangmanGames.has(input.channelId)) {
    await interaction.editReply({ content: "A Hangman game is already running in this channel.", allowedMentions: { parse: [] } });
    return;
  }
  const now = Date.now();
  const game = createHangman({
    id: randomUUID(),
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    word: pickRandomWord(4),
    now,
  });
  const entry: HangmanEntry = { game, message: null, timer: null, lastGuesserId: null };
  hangmanGames.set(input.channelId, entry);

  const message = (await interaction.editReply({
    embeds: [hangmanEmbed(entry, now)],
    components: hangmanButtons(game.id),
    allowedMentions: { parse: [] },
  })) as Message;
  entry.message = message;
  armHangmanTimeout(entry);
}

function hangmanEmbed(entry: HangmanEntry, now: number): any {
  const g = entry.game;
  const guessed = g.guessed.length > 0 ? g.guessed.join(", ") : "none yet";
  return new EmbedBuilder()
    .setTitle(`🔤 Hangman — ${g.lives}/${HANGMAN_MAX_LIVES} lives`)
    .setDescription(
      "```\n" + renderGallows(g.lives) + "\n```\n" +
        `**Word:** ${maskWord(g)}\n` +
        `**Guessed:** ${guessed}\n\n` +
        "Guess a letter with the buttons below or type a single letter in chat.",
    )
    .setColor(COLORS.info)
    .setFooter({ text: `Started by ${entry.game.authorId}` })
    .setTimestamp(now);
}

function hangmanButtons(gameId: string): any[] {
  return HANGMAN_LETTER_SETS.map((set) => {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const letter of set) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(buildHangmanLetterCustomId(gameId, letter))
          .setLabel(letter)
          .setStyle(ButtonStyle.Secondary),
      );
    }
    return row.toJSON();
  });
}

function armHangmanTimeout(entry: HangmanEntry): void {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    void endHangman(entry, "expired");
  }, ABANDONED_GAME_TIMEOUT_MS);
}

async function applyHangmanGuess(entry: HangmanEntry, letter: string, guesserId: string): Promise<void> {
  const now = Date.now();
  const res = guessLetter(entry.game, letter, now);
  if (!res.ok) return; // invalid / duplicate / expired — silently ignore typed input
  entry.game = res.game;
  entry.lastGuesserId = guesserId;

  if (res.status === "playing") {
    armHangmanTimeout(entry);
    if (entry.message) {
      await entry.message
        .edit({ embeds: [hangmanEmbed(entry, now)], components: hangmanButtons(entry.game.id) })
        .catch(() => null);
    }
    return;
  }
  await endHangman(entry, res.status === "won" ? "won" : "lost");
}

async function endHangman(entry: HangmanEntry, reason: "won" | "lost" | "expired"): Promise<void> {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  hangmanGames.delete(entry.game.channelId);
  entry.game = { ...entry.game, ended: true, won: reason === "won" };

  const g = entry.game;
  let desc: string;
  if (reason === "won") {
    desc = `🎉 **You got it!** The word was **${g.word.toUpperCase()}**.`;
    if (entry.lastGuesserId) {
      await wordGamesRepository.recordOutcome(g.guildId, entry.lastGuesserId, HANGMAN_GAME_KEY, "win").catch(() => null);
    }
  } else if (reason === "lost") {
    desc = `💀 **Out of lives!** The word was **${g.word.toUpperCase()}**.`;
    await wordGamesRepository.recordOutcome(g.guildId, g.authorId, HANGMAN_GAME_KEY, "loss").catch(() => null);
  } else {
    desc = `⌛ **Game expired.** The word was **${g.word.toUpperCase()}**.`;
  }

  const embed = new EmbedBuilder()
    .setTitle("🔤 Hangman — Game Over")
    .setDescription("```\n" + renderGallows(g.lives) + "\n```\n" + desc)
    .setColor(reason === "won" ? COLORS.success : COLORS.warning);

  if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components: [] }).catch(() => null);
  }
}

// ───────────────────────────── word chain ─────────────────────────────

export async function startWordChainGame(input: {
  interaction: any;
  guildId: string;
  channelId: string;
  authorId: string;
  authorName: string;
  opponentId: string | null;
  opponentName: string | null;
}): Promise<void> {
  const { interaction } = input;
  if (wordChainGames.has(input.channelId)) {
    await interaction.editReply({ content: "A Word Chain game is already running in this channel.", allowedMentions: { parse: [] } });
    return;
  }
  const playerIds = [input.authorId];
  const names: Record<string, string> = { [input.authorId]: input.authorName };
  if (input.opponentId && input.opponentId !== input.authorId) {
    playerIds.push(input.opponentId);
    names[input.opponentId] = input.opponentName ?? input.opponentId;
  }
  const now = Date.now();
  const game = createWordChain({
    id: randomUUID(),
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    playerIds,
    now,
  });
  const entry: WordChainEntry = { game, message: null, timer: null, names };
  wordChainGames.set(input.channelId, entry);

  const message = (await interaction.editReply({
    embeds: [wordChainEmbed(entry, now)],
    allowedMentions: { parse: [] },
  })) as Message;
  entry.message = message;
  armWordChainTimer(entry);
}

function wordChainEmbed(entry: WordChainEntry, now: number): any {
  const g = entry.game;
  const current = currentWordChainPlayer(g);
  const roster = g.players
    .map((p) => `${p.alive ? "🟢" : "🔴"} <@${p.userId}>`)
    .join("  ");
  const lastLine = g.lastWord ? `**Last word:** ${g.lastWord}` : "No word played yet — start with any word.";
  const reqLine = g.requiredLetter ? `Next word must start with **${g.requiredLetter}**.` : "";
  return new EmbedBuilder()
    .setTitle("🔗 Word Chain")
    .setDescription(
      `${lastLine}\n${reqLine}\n\n` +
        (current ? `▶️ **Turn:** <@${current.userId}>` : "Game over.") +
        `\n\n${roster}\n\nType a word in chat within ${WORDCHAIN_TURN_MS / 1000}s.`,
    )
    .setColor(COLORS.info)
    .setTimestamp(now);
}

function armWordChainTimer(entry: WordChainEntry): void {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    void onWordChainTimeout(entry);
  }, WORDCHAIN_TURN_MS);
}

async function onWordChainTimeout(entry: WordChainEntry): Promise<void> {
  const now = Date.now();
  if (!isWordChainTurnExpired(entry.game, now)) return;
  const eliminated = currentWordChainPlayer(entry.game);
  const next = applyWordChainTimeout(entry.game, now);
  entry.game = next;
  if (eliminated) {
    await wordGamesRepository.recordOutcome(next.guildId, eliminated.userId, WORDCHAIN_GAME_KEY, "loss").catch(() => null);
  }
  if (next.ended) {
    await endWordChain(entry, eliminated ? `${eliminated.userId} ran out of time` : "timeout");
    return;
  }
  if (entry.message) {
    await entry.message.edit({ embeds: [wordChainEmbed(entry, now)] }).catch(() => null);
  }
  armWordChainTimer(entry);
}

async function applyWordChainPlay(entry: WordChainEntry, userId: string, word: string): Promise<void> {
  const now = Date.now();
  const res = playWord(entry.game, userId, word, now);
  if (!res.ok) return; // not your turn / ended — ignore
  entry.game = res.game;

  if (!res.accepted) {
    // Player eliminated; record loss.
    await wordGamesRepository.recordOutcome(res.game.guildId, userId, WORDCHAIN_GAME_KEY, "loss").catch(() => null);
    if (res.game.ended) {
      await endWordChain(entry, `${userId} played an invalid word (${res.reason})`);
      return;
    }
    if (entry.message) {
      await entry.message.edit({ embeds: [wordChainEmbed(entry, now)] }).catch(() => null);
    }
    armWordChainTimer(entry);
    return;
  }

  if (res.game.ended) {
    await endWordChain(entry, "last player standing");
    return;
  }
  if (entry.message) {
    await entry.message.edit({ embeds: [wordChainEmbed(entry, now)] }).catch(() => null);
  }
  armWordChainTimer(entry);
}

async function endWordChain(entry: WordChainEntry, _reason: string): Promise<void> {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  wordChainGames.delete(entry.game.channelId);
  const g = entry.game;
  const winnerId = g.winnerId;
  if (winnerId) {
    await wordGamesRepository.recordOutcome(g.guildId, winnerId, WORDCHAIN_GAME_KEY, "win").catch(() => null);
  }
  const alive = countAlive(g.players);
  const desc = winnerId
    ? `🏆 **Winner:** <@${winnerId}> — last player standing!`
    : alive === 0
    ? "🏁 Everyone was eliminated — it's a draw."
    : "🏁 Game over.";
  const embed = new EmbedBuilder().setTitle("🔗 Word Chain — Game Over").setDescription(desc).setColor(winnerId ? COLORS.success : COLORS.warning);
  if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components: [] }).catch(() => null);
  }
}

// ───────────────────────────── anagram ─────────────────────────────

export async function startAnagramGame(input: {
  interaction: any;
  guildId: string;
  channelId: string;
  authorId: string;
  authorName: string;
}): Promise<void> {
  const { interaction } = input;
  if (anagramGames.has(input.channelId)) {
    await interaction.editReply({ content: "An Anagram game is already running in this channel.", allowedMentions: { parse: [] } });
    return;
  }
  const now = Date.now();
  const game = createAnagram({
    id: randomUUID(),
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    word: pickAnagramWord(),
    now,
  });
  const entry: AnagramEntry = { game, message: null, timer: null };
  anagramGames.set(input.channelId, entry);

  const message = (await interaction.editReply({
    embeds: [anagramEmbed(entry)],
    allowedMentions: { parse: [] },
  })) as Message;
  entry.message = message;
  armAnagramTimeout(entry);
}

function anagramEmbed(entry: AnagramEntry): any {
  const g = entry.game;
  return new EmbedBuilder()
    .setTitle("🔀 Anagram")
    .setDescription(
      `Unscramble this word:\n\n**${g.scrambled.toUpperCase()}**\n\n` +
        `Be the first to type the correct word in chat! (${g.word.length} letters)`,
    )
    .setColor(COLORS.info);
}

function armAnagramTimeout(entry: AnagramEntry): void {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    void endAnagram(entry, "expired");
  }, ABANDONED_GAME_TIMEOUT_MS);
}

async function applyAnagramGuess(entry: AnagramEntry, userId: string, guess: string): Promise<void> {
  const now = Date.now();
  const res = guessAnagram(entry.game, userId, guess, now);
  if (!res.ok) return;
  entry.game = res.game;
  if (!res.solved) {
    armAnagramTimeout(entry);
    return;
  }
  await endAnagram(entry, "solved");
}

async function endAnagram(entry: AnagramEntry, reason: "solved" | "expired"): Promise<void> {
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  anagramGames.delete(entry.game.channelId);
  const g = entry.game;
  g.ended = true;
  let desc: string;
  if (reason === "solved" && g.winnerId) {
    desc = `🎉 <@${g.winnerId}> solved it! The word was **${g.word.toUpperCase()}**.`;
    await wordGamesRepository.recordOutcome(g.guildId, g.winnerId, ANAGRAM_GAME_KEY, "win").catch(() => null);
  } else {
    desc = `⌛ **Game expired.** The word was **${g.word.toUpperCase()}**.`;
  }
  const embed = new EmbedBuilder()
    .setTitle("🔀 Anagram — Game Over")
    .setDescription(desc)
    .setColor(reason === "solved" ? COLORS.success : COLORS.warning);
  if (entry.message) {
    await entry.message.edit({ embeds: [embed.toJSON() as any], components: [] }).catch(() => null);
  }
}

// ───────────────────────────── typed guesses (MessageCreate) ─────────────────────────────

client.on(Events.MessageCreate, async (message: Message) => {
  if (message.author.bot) return;
  if (!message.guild) return;
  const channelId = message.channelId;
  if (!channelId) return;
  const content = (message.content ?? "").trim();
  if (!content) return;

  // Anagram: any message is a guess.
  const anagram = anagramGames.get(channelId);
  if (anagram) {
    await applyAnagramGuess(anagram, message.author.id, content).catch(() => null);
    return;
  }

  // Word chain: any message is a word attempt.
  const chain = wordChainGames.get(channelId);
  if (chain) {
    await applyWordChainPlay(chain, message.author.id, content).catch(() => null);
    return;
  }

  // Hangman: only single-letter messages are guesses.
  const hangman = hangmanGames.get(channelId);
  if (hangman && /^[a-zA-Z]$/.test(content)) {
    await applyHangmanGuess(hangman, content, message.author.id).catch(() => null);
    return;
  }
});

// ───────────────────────────── hangman letter buttons ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;
  if (!id.startsWith("wg:hangman:letter:")) return;

  const parsed = decodeHangmanLetterCustomId(id);
  if (!parsed) return;
  const entry = hangmanGames.get(interaction.channelId ?? "");
  if (!entry || entry.game.id !== parsed.gameId || entry.game.ended) {
    await interaction.reply({ content: "⌛ This Hangman game expired (or the bot restarted). Start a new `/hangman`.", ephemeral: true });
    return;
  }
  if (isHangmanExpired(entry.game, Date.now())) {
    await interaction.reply({ content: "⌛ This Hangman game expired.", ephemeral: true });
    return;
  }
  await applyHangmanGuess(entry, parsed.letter, interaction.user.id);
  await interaction.deferUpdate().catch(() => null);
});

export { hangmanGames, wordChainGames, anagramGames };