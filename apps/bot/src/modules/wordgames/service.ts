// §27.2 Word games — pure service layer (NO discord.js imports).
// Hangman, Word chain, Anagram: state, validation, win/loss determination.
import { englishWords } from "@modest/game-data";
import {
  HANGMAN_MAX_LIVES,
  WORDCHAIN_TURN_MS,
  WORDCHAIN_MIN_WORD_LENGTH,
  ANAGRAM_MIN_WORD_LENGTH,
  type HangmanGame,
  type HangmanGuessResult,
  type WordChainGame,
  type WordChainPlayer,
  type WordChainPlayResult,
  type AnagramGame,
  type AnagramGuessResult,
} from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

/** Abandoned-game timeout: no activity for this long ends a game (§27.8). */
export const ABANDONED_GAME_TIMEOUT_MS = 5 * 60 * 1000;

/** Hangman letter-menu split: A–M and N–Z. */
export const HANGMAN_LETTER_SETS: readonly [string, string] = [
  "ABCDEFGHIJKLM",
  "NOPQRSTUVWXYZ",
];

export const HANGMAN_CUSTOM_ID_PREFIX = "wg:hangman:letter";

// ───────────────────────────── dictionary ─────────────────────────────

/** Bundled word list (lowercase). Built once from game-data. */
const DICTIONARY: ReadonlySet<string> = new Set(
  (englishWords as string[]).map((w) => w.toLowerCase()),
);

/** Words long enough for anagram (>= ANAGRAM_MIN_WORD_LENGTH). */
const ANAGRAM_POOL: readonly string[] = (englishWords as string[])
  .map((w) => w.toLowerCase())
  .filter((w) => w.length >= ANAGRAM_MIN_WORD_LENGTH && /^[a-z]+$/.test(w));

/** True when the word is in the bundled dictionary (case-insensitive). */
export function isInDictionary(word: string): boolean {
  return DICTIONARY.has(word.trim().toLowerCase());
}

/** Pick a random dictionary word, optionally constrained to a min length. */
export function pickRandomWord(minLength = 1, rng: () => number = Math.random): string {
  const pool = (englishWords as string[])
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= minLength && /^[a-z]+$/.test(w));
  if (pool.length === 0) return "error";
  const idx = Math.floor(rng() * pool.length);
  return pool[idx] ?? pool[0]!;
}

// ───────────────────────────── hangman ─────────────────────────────

export interface CreateHangmanInput {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  word: string;
  now: number;
  timeoutMs?: number;
}

/** Create a fresh in-memory hangman game. */
export function createHangman(input: CreateHangmanInput): HangmanGame {
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    word: input.word.toLowerCase(),
    guessed: [],
    lives: HANGMAN_MAX_LIVES,
    createdAt: input.now,
    lastActivityAt: input.now,
    ended: false,
    won: false,
  };
}

/** True when the game has been abandoned (no activity past timeout). */
export function isHangmanExpired(game: HangmanGame, now: number, timeoutMs = ABANDONED_GAME_TIMEOUT_MS): boolean {
  return !game.ended && now - game.lastActivityAt >= timeoutMs;
}

/** Masked word: guessed letters shown, others as underscores. e.g. "a _ _ a". */
export function maskWord(game: HangmanGame): string {
  const guessed = new Set(game.guessed);
  return game.word
    .split("")
    .map((ch) => (guessed.has(ch.toUpperCase()) ? ch.toUpperCase() : "_"))
    .join(" ");
}

/** True when every letter of the word has been guessed. */
export function isHangmanWon(game: HangmanGame): boolean {
  const guessed = new Set(game.guessed);
  return game.word.split("").every((ch) => guessed.has(ch.toUpperCase()));
}

/** Render the ASCII gallows for the current number of lost lives. */
export function renderGallows(livesRemaining: number): string {
  const lost = HANGMAN_MAX_LIVES - Math.max(0, Math.min(HANGMAN_MAX_LIVES, livesRemaining));
  const head = lost >= 1 ? " O " : "   ";
  const body = lost >= 2 ? " /|\\ " : "     ";
  const leftLeg = lost >= 4 ? "/" : " ";
  const rightLeg = lost >= 5 ? "\\" : " ";
  const legs = lost >= 3 ? `${leftLeg}   ${rightLeg}` : "     ";
  return ["  +---+", "  |   |", `  ${head}`, ` ${body}`, ` ${legs}`, "======="].join("\n");
}

/** Normalize & validate a single-letter guess. */
function normalizeLetter(letter: string): string | null {
  const up = letter.trim().toUpperCase();
  if (up.length !== 1 || up < "A" || up > "Z") return null;
  return up;
}

/** Record a letter guess. Pure: returns a new game state. */
export function guessLetter(game: HangmanGame, letter: string, now: number): HangmanGuessResult {
  if (game.ended) return { ok: false, reason: "game-ended" };
  if (isHangmanExpired(game, now)) return { ok: false, reason: "expired" };

  const up = normalizeLetter(letter);
  if (!up) return { ok: false, reason: "invalid-letter" };
  if (game.guessed.includes(up)) return { ok: false, reason: "already-guessed" };

  const guessed = [...game.guessed, up];
  const hit = game.word.toUpperCase().includes(up);
  const lives = hit ? game.lives : game.lives - 1;

  let next: HangmanGame = {
    ...game,
    guessed,
    lives,
    lastActivityAt: now,
  };

  let status: "playing" | "won" | "lost";
  if (isHangmanWon(next)) {
    status = "won";
    next = { ...next, ended: true, won: true };
  } else if (lives <= 0) {
    status = "lost";
    next = { ...next, ended: true, won: false };
  } else {
    status = "playing";
  }

  return { ok: true, game: next, status, hit };
}

/** Encode a hangman letter-button customId: `wg:hangman:letter:<gameId>:<letter>`. */
export function buildHangmanLetterCustomId(gameId: string, letter: string): string {
  return `${HANGMAN_CUSTOM_ID_PREFIX}:${gameId}:${letter.toUpperCase()}`;
}

/** Decode a hangman letter-button customId (`wg:hangman:letter:<gameId>:<letter>`). */
export function decodeHangmanLetterCustomId(
  id: string,
): { gameId: string; letter: string } | null {
  const parts = id.split(":");
  if (parts.length !== 5) return null;
  const [p0, p1, p2, gameId, letter] = parts;
  if (p0 !== "wg" || p1 !== "hangman" || p2 !== "letter") return null;
  if (!gameId || !letter) return null;
  const up = normalizeLetter(letter);
  if (!up) return null;
  return { gameId, letter: up };
}

// ───────────────────────────── word chain ─────────────────────────────

export interface CreateWordChainInput {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  /** Ordered participant userIds (first plays first). */
  playerIds: string[];
  now: number;
}

/** Create a fresh in-memory word-chain game. */
export function createWordChain(input: CreateWordChainInput): WordChainGame {
  const players: WordChainPlayer[] = input.playerIds.map((userId) => ({ userId, alive: true }));
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    players,
    turnIndex: 0,
    lastWord: null,
    usedWords: [],
    requiredLetter: null,
    createdAt: input.now,
    turnStartedAt: input.now,
    ended: players.length < 2,
    winnerId: null,
  };
}

/** True when the current turn has run past the 30s limit. */
export function isWordChainTurnExpired(game: WordChainGame, now: number): boolean {
  if (game.ended) return false;
  return now - game.turnStartedAt >= WORDCHAIN_TURN_MS;
}

/** True when the whole game is abandoned (no activity past timeout). */
export function isWordChainExpired(game: WordChainGame, now: number, timeoutMs = ABANDONED_GAME_TIMEOUT_MS): boolean {
  // Use turnStartedAt as the last-activity proxy; a chain always has a live turn timer.
  return !game.ended && now - game.turnStartedAt >= Math.max(timeoutMs, WORDCHAIN_TURN_MS);
}

/** The player whose turn it currently is, or null. */
export function currentWordChainPlayer(game: WordChainGame): WordChainPlayer | null {
  if (game.ended) return null;
  return game.players[game.turnIndex] ?? null;
}

/** The letter the next word must start with (last letter of lastWord). */
export function requiredLetterFor(lastWord: string | null): string | null {
  if (!lastWord) return null;
  return lastWord.slice(-1).toUpperCase();
}

/** Advance to the next alive player after the current index (skips eliminated). */
function nextAliveIndex(players: WordChainPlayer[], fromIndex: number): number {
  const n = players.length;
  for (let step = 1; step <= n; step += 1) {
    const idx = (fromIndex + step) % n;
    if (players[idx]?.alive) return idx;
  }
  return fromIndex;
}

/** Count alive players. */
export function countAlive(players: WordChainPlayer[]): number {
  return players.filter((p) => p.alive).length;
}

/**
 * Validate & apply a word play. Pure: returns a new game state.
 * A correct play advances the turn; a wrong play eliminates the player.
 */
export function playWord(
  game: WordChainGame,
  userId: string,
  rawWord: string,
  now: number,
  dict: (_w: string) => boolean = isInDictionary,
): WordChainPlayResult {
  if (game.ended) return { ok: false, reason: "game-ended" };

  const current = currentWordChainPlayer(game);
  if (!current || current.userId !== userId) return { ok: false, reason: "not-your-turn" };

  const word = rawWord.trim().toLowerCase();

  // Validate the word itself first.
  let reject: "wrong-letter" | "not-in-dictionary" | "repeated" | "too-short" | null = null;
  if (word.length < WORDCHAIN_MIN_WORD_LENGTH) {
    reject = "too-short";
  } else if (game.requiredLetter && word[0]?.toUpperCase() !== game.requiredLetter) {
    reject = "wrong-letter";
  } else if (game.usedWords.includes(word)) {
    reject = "repeated";
  } else if (!dict(word)) {
    reject = "not-in-dictionary";
  }

  if (reject) {
    // Wrong play → eliminate this player.
    return eliminateAndAdvance(game, reject);
  }

  // Accepted play.
  const usedWords = [...game.usedWords, word];
  const next: WordChainGame = {
    ...game,
    lastWord: word,
    usedWords,
    requiredLetter: requiredLetterFor(word),
    turnIndex: nextAliveIndex(game.players, game.turnIndex),
    turnStartedAt: now,
  };
  return { ok: true, game: maybeEnd(next), accepted: true };
}

/** Eliminate the current player and advance; ends the game if one player remains. */
function eliminateAndAdvance(game: WordChainGame, reason: "wrong-letter" | "not-in-dictionary" | "repeated" | "too-short"): WordChainPlayResult {
  const players = game.players.map((p, i) =>
    i === game.turnIndex ? { ...p, alive: false } : p,
  );
  const alive = countAlive(players);
  if (alive <= 1) {
    const winner = players.find((p) => p.alive) ?? null;
    return {
      ok: true,
      accepted: false,
      reason,
      game: { ...game, players, ended: true, winnerId: winner?.userId ?? null },
    };
  }
  const nextIndex = nextAliveIndex(players, game.turnIndex);
  return {
    ok: true,
    accepted: false,
    reason,
    game: { ...game, players, turnIndex: nextIndex, turnStartedAt: game.turnStartedAt },
  };
}

/** Apply a turn timeout: eliminate the current player and advance. */
export function applyWordChainTimeout(game: WordChainGame, now: number): WordChainGame {
  if (game.ended) return game;
  const players = game.players.map((p, i) =>
    i === game.turnIndex ? { ...p, alive: false } : p,
  );
  const alive = countAlive(players);
  if (alive <= 1) {
    const winner = players.find((p) => p.alive) ?? null;
    return { ...game, players, ended: true, winnerId: winner?.userId ?? null };
  }
  const nextIndex = nextAliveIndex(players, game.turnIndex);
  return { ...game, players, turnIndex: nextIndex, turnStartedAt: now };
}

/** End the game when only one (or zero) player remains; set winnerId. */
function maybeEnd(game: WordChainGame): WordChainGame {
  const alive = countAlive(game.players);
  if (alive <= 1) {
    const winner = game.players.find((p) => p.alive) ?? null;
    return { ...game, ended: true, winnerId: winner?.userId ?? null };
  }
  return game;
}

// ───────────────────────────── anagram ─────────────────────────────

/** Scramble a word's letters deterministically-ish with injected RNG. */
export function scrambleWord(word: string, rng: () => number = Math.random): string {
  const chars = word.toLowerCase().split("");
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  const scrambled = chars.join("");
  // Avoid returning the original ordering when possible.
  if (scrambled === word.toLowerCase() && chars.length > 1) {
    [chars[0], chars[1]] = [chars[1]!, chars[0]!];
    return chars.join("");
  }
  return scrambled;
}

export interface CreateAnagramInput {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  word: string;
  now: number;
  timeoutMs?: number;
  rng?: () => number;
}

/** Create a fresh in-memory anagram game. */
export function createAnagram(input: CreateAnagramInput): AnagramGame {
  const word = input.word.toLowerCase();
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    word,
    scrambled: scrambleWord(word, input.rng),
    createdAt: input.now,
    lastActivityAt: input.now,
    ended: false,
    winnerId: null,
  };
}

/** True when the anagram has been abandoned. */
export function isAnagramExpired(game: AnagramGame, now: number, timeoutMs = ABANDONED_GAME_TIMEOUT_MS): boolean {
  return !game.ended && now - game.lastActivityAt >= timeoutMs;
}

/** Check whether a guess matches the anagram (case-insensitive). */
export function isAnagramSolution(game: AnagramGame, guess: string): boolean {
  return guess.trim().toLowerCase() === game.word;
}

/** Record an anagram guess. First correct guess wins. Pure. */
export function guessAnagram(game: AnagramGame, userId: string, guess: string, now: number): AnagramGuessResult {
  if (game.ended) return { ok: false, reason: "game-ended" };
  if (isAnagramExpired(game, now)) return { ok: false, reason: "expired" };

  if (isAnagramSolution(game, guess)) {
    return {
      ok: true,
      solved: true,
      winnerId: userId,
      game: { ...game, ended: true, winnerId: userId, lastActivityAt: now },
    };
  }
  return { ok: true, solved: false, game: { ...game, lastActivityAt: now } };
}

/** Pick a random anagram-eligible word. */
export function pickAnagramWord(rng: () => number = Math.random): string {
  if (ANAGRAM_POOL.length === 0) return "word";
  const idx = Math.floor(rng() * ANAGRAM_POOL.length);
  return ANAGRAM_POOL[idx] ?? ANAGRAM_POOL[0]!;
}