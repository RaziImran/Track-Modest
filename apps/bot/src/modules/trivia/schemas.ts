// §27.1 Trivia — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** Trivia question from any source (bank, AI, custom). */
export const TriviaQuestionSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(150)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().max(500).optional(),
  category: z.string().optional(),
  difficulty: z.string().optional(),
  source: z.enum(["bank", "ai", "custom"]).default("bank"),
});
export type TriviaQuestion = z.infer<typeof TriviaQuestionSchema>;

/** Validated AI-generated question schema. */
export const GeneratedQuestionSchema = z.object({
  question: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(150)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().max(500).optional(),
});
export type GeneratedQuestion = z.infer<typeof GeneratedQuestionSchema>;

/** Trivia game settings (from GuildConfig overrides). */
export const TriviaSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});
export type TriviaSettings = z.infer<typeof TriviaSettingsSchema>;

export const DEFAULT_TRIVIA_SETTINGS: TriviaSettings = {
  enabled: false,
};

/** In-memory trivia game state. Mini-games are not persisted (§27.8); only aggregate stats stored. */
export interface TriviaGame {
  /** Unique game id. */
  id: string;
  guildId: string;
  channelId: string;
  /** User who started the game. */
  authorId: string;
  /** Selected category (or "mixed"). */
  category: string;
  /** Selected difficulty (or "mixed"). */
  difficulty: string;
  /** Total rounds requested (1–20). */
  totalRounds: number;
  /** Index of current round (0-based). */
  currentRound: number;
  /** All questions for this game (selected at start). */
  questions: TriviaQuestion[];
  /** Scores per user: userId -> points. */
  scores: Record<string, number>;
  /** Users who have answered the current round. */
  answeredThisRound: Record<string, number>; // userId -> optionIndex
  /** UserId of first correct answer in current round (for 3-point bonus). */
  firstCorrectUserId: string | null;
  /** Whether the current round is complete. */
  roundComplete: boolean;
  /** Game creation timestamp (epoch ms). */
  createdAt: number;
  /** Game expiry timestamp (epoch ms) — abandoned game timeout. */
  expiresAt: number;
  /** Whether the game has ended. */
  ended: boolean;
}

/** Result of recording an answer. */
export type AnswerResult =
  | { ok: true; game: TriviaGame; points: number; first: boolean; correct: boolean; correctIndex: number; explanation?: string }
  | { ok: false; reason: "not-player" | "expired" | "already-answered" | "round-complete" | "game-ended" | "invalid-option" };

/** Scoreboard entry for end-of-game display. */
export interface ScoreboardEntry {
  userId: string;
  username: string;
  points: number;
}

/** Winner reward calculation result. */
export interface WinnerReward {
  coins: number;
  dailyCapHit: boolean;
}

/** GameStat row from Prisma (for trivia). */
export interface GameStat {
  guildId: string;
  userId: string;
  game: string;
  wins: number;
  losses: number;
  draws: number;
  best: number;
}