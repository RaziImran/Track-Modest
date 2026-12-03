// §43 G7 Five — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** Game state for a single user's daily Five game (persisted per guild per user per day). */
export const FiveGameStateSchema = z.object({
  /** The target word (lowercase). */
  word: z.string().length(5),
  /** Date string in YYYY-MM-DD format (guild timezone). */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** User ID who owns this game state. */
  userId: z.string(),
  /** Array of guesses made so far. */
  guesses: z.array(z.string().length(5)).max(6),
  /** Whether the game has been won. */
  won: z.boolean(),
  /** Whether the game has ended (won or 6 guesses used). */
  ended: z.boolean(),
  /** Timestamp of the last guess. */
  lastGuessAt: z.number().int().min(0).optional(),
});
export type FiveGameState = z.infer<typeof FiveGameStateSchema>;

/** Per-guild Five settings (stored in GuildConfig.overrides). */
export const FiveSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  /** Channel where /five can be played (optional; if not set, DM or any channel). */
  channelId: z.string().nullable().optional(),
  /** Timezone for daily reset (IANA). Defaults to UTC. */
  timezone: z.string().default("UTC"),
});
export type FiveSettings = z.infer<typeof FiveSettingsSchema>;

export const DEFAULT_FIVE_SETTINGS: FiveSettings = {
  enabled: false,
  channelId: null,
  timezone: "UTC",
};

/** Override path for per-guild Five settings. */
export const FIVE_SETTINGS_PATH = "five.settings";

/** Override path for the daily game state of a user in a guild. */
export function fiveGameStatePath(guildId: string, userId: string, date: string): string {
  return `five.state:${guildId}:${userId}:${date}`;
}

/** Override path for a user's Five stats (guild-scoped). */
export function fiveStatsPath(userId: string): string {
  return `five.stats:${userId}`;
}

/** User stats for Five (persisted). */
export const FiveUserStatsSchema = z.object({
  gamesPlayed: z.number().int().min(0).default(0),
  gamesWon: z.number().int().min(0).default(0),
  currentStreak: z.number().int().min(0).default(0),
  maxStreak: z.number().int().min(0).default(0),
  lastPlayedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  guessDistribution: z.record(z.string(), z.number().int().min(0)).default({}),
});
export type FiveUserStats = z.infer<typeof FiveUserStatsSchema>;

export const DEFAULT_FIVE_STATS: FiveUserStats = {
  gamesPlayed: 0,
  gamesWon: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  guessDistribution: {},
};

/** Result of evaluating a guess. */
export type LetterResult = "correct" | "present" | "absent";

export interface GuessEvaluation {
  /** The guessed word. */
  guess: string;
  /** Per-letter result. */
  results: readonly LetterResult[];
  /** Whether this guess won the game. */
  won: boolean;
  /** Whether the game has ended (won or max guesses). */
  ended: boolean;
}

/** Emoji grid for sharing (spoiler-free). */
export const SHARE_EMOJI: Record<LetterResult, string> = {
  correct: "🟩",
  present: "🟨",
  absent: "⬜",
};
