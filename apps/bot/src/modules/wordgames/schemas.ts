// §27.2 Word games (Hangman, Word chain, Anagram) — Zod schemas & shared types.
// Pure data only: NO discord.js imports.
import { z } from "zod";

// ───────────────────────────── shared settings ─────────────────────────────

/** Word-game settings (from GuildConfig overrides). games.enabled already exists. */
export const WordGamesSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});
export type WordGamesSettings = z.infer<typeof WordGamesSettingsSchema>;

export const DEFAULT_WORDGAMES_SETTINGS: WordGamesSettings = {
  enabled: false,
};

/** GameStat row from Prisma (per game key: hangman / wordchain / anagram). */
export interface GameStat {
  guildId: string;
  userId: string;
  game: string;
  wins: number;
  losses: number;
  draws: number;
  best: number;
}

// ───────────────────────────── hangman ─────────────────────────────

export const HANGMAN_MAX_LIVES = 6;

/** In-memory hangman state. Mini-games are not persisted (§27.8). */
export interface HangmanGame {
  id: string;
  guildId: string;
  channelId: string;
  /** User who started the game. */
  authorId: string;
  /** The secret word (lowercase a–z only). */
  word: string;
  /** Letters guessed so far (uppercase). */
  guessed: string[];
  /** Remaining lives (starts at 6). */
  lives: number;
  createdAt: number;
  /** Last activity timestamp — drives abandoned-game expiry. */
  lastActivityAt: number;
  ended: boolean;
  /** true when the word was fully revealed (win), false when out of lives (loss). */
  won: boolean;
}

export type HangmanGuessResult =
  | { ok: true; game: HangmanGame; status: "playing" | "won" | "lost"; hit: boolean }
  | { ok: false; reason: "game-ended" | "expired" | "invalid-letter" | "already-guessed" };

// ───────────────────────────── word chain ─────────────────────────────

export const WORDCHAIN_TURN_MS = 30_000;
export const WORDCHAIN_MIN_WORD_LENGTH = 3;

/** A participant in a word-chain game. */
export interface WordChainPlayer {
  userId: string;
  /** Remaining players are those not eliminated. */
  alive: boolean;
}

/** In-memory word-chain state. */
export interface WordChainGame {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  /** Ordered list of players (first is the starting player). */
  players: WordChainPlayer[];
  /** Index into players[] whose turn it is. */
  turnIndex: number;
  /** The last played word (lowercase); null before the first word. */
  lastWord: string | null;
  /** All words used so far (lowercase) — no repeats allowed. */
  usedWords: string[];
  /** Whether the next word must start with this letter (last letter of lastWord). */
  requiredLetter: string | null;
  createdAt: number;
  /** Timestamp the current turn started (for the 30s timer). */
  turnStartedAt: number;
  ended: boolean;
  /** Winner userId, or null for a draw / no winner. */
  winnerId: string | null;
}

export type WordChainPlayResult =
  | { ok: true; game: WordChainGame; accepted: true }
  | {
      ok: true;
      game: WordChainGame;
      accepted: false;
      reason: "wrong-letter" | "not-in-dictionary" | "repeated" | "too-short";
    }
  | { ok: false; reason: "game-ended" | "expired" | "not-your-turn" };

// ───────────────────────────── anagram ─────────────────────────────

export const ANAGRAM_TURN_MS = 0; // no per-turn timer; first correct wins
export const ANAGRAM_MIN_WORD_LENGTH = 4;

/** In-memory anagram state. */
export interface AnagramGame {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  /** The original word (lowercase). */
  word: string;
  /** The scrambled letters shown to players (lowercase). */
  scrambled: string;
  createdAt: number;
  lastActivityAt: number;
  ended: boolean;
  /** Winner userId, or null if nobody solved it. */
  winnerId: string | null;
}

export type AnagramGuessResult =
  | { ok: true; game: AnagramGame; solved: true; winnerId: string }
  | { ok: true; game: AnagramGame; solved: false }
  | { ok: false; reason: "game-ended" | "expired" };