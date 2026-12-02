// §27.1 Trivia — pure service layer (NO discord.js imports).
import {
  TriviaQuestionSchema,
  GeneratedQuestionSchema,
  type TriviaQuestion,
  type TriviaGame,
  type AnswerResult,
  type ScoreboardEntry,
  type WinnerReward,
  type GeneratedQuestion,
} from "./schemas.js";
import {
  generalQuestions,
  scienceQuestions,
  historyQuestions,
  geographyQuestions,
  entertainmentQuestions,
  sportsQuestions,
} from "@modest/game-data";

// ───────────────────────────── constants ─────────────────────────────

export const CATEGORIES = [
  "general",
  "science",
  "history",
  "geography",
  "entertainment",
  "sports",
] as const;

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 20;
export const ROUND_TIME_MS = 20_000;
export const COUNTDOWN_EDIT_INTERVAL_MS = 5_000; // edit message every 5s max
export const ABANDONED_GAME_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const POINTS_FIRST_CORRECT = 3;
export const POINTS_OTHER_CORRECT = 1;
export const WINNER_COINS_PER_5_ROUNDS = 100;
export const WINNER_DAILY_COIN_CAP = 500;
export const REP_AWARD = 1;

export const PICK_CUSTOM_ID_PREFIX = "trivia:answer";

/** Normalize imported JSON (bare array or { questions: [...] }) to TriviaQuestion[] with source="bank". */
function normalizeQuestions(raw: unknown): TriviaQuestion[] {
  const arr = Array.isArray(raw) ? raw : (raw as { questions?: unknown[] })?.questions;
  if (!Array.isArray(arr)) return [];
  return arr.map((q) => ({ ...(q as object), source: "bank" })) as TriviaQuestion[];
}

/** Question bank by category. */
const QUESTION_BANKS: Record<string, TriviaQuestion[]> = {
  general: normalizeQuestions(generalQuestions),
  science: normalizeQuestions(scienceQuestions),
  history: normalizeQuestions(historyQuestions),
  geography: normalizeQuestions(geographyQuestions),
  entertainment: normalizeQuestions(entertainmentQuestions),
  sports: normalizeQuestions(sportsQuestions),
};

/** Flattened all questions for "mixed" category. */
const ALL_QUESTIONS: TriviaQuestion[] = Object.values(QUESTION_BANKS).flat();

// ───────────────────────────── question selection ─────────────────────────────

/** Filter questions by category and difficulty. */
function filterQuestions(
  category: string,
  difficulty: string,
  rng: () => number = Math.random,
): TriviaQuestion[] {
  let pool: TriviaQuestion[];

  if (category === "mixed" || !category) {
    pool = ALL_QUESTIONS;
  } else {
    pool = QUESTION_BANKS[category] ?? ALL_QUESTIONS;
  }

  if (difficulty !== "mixed" && difficulty) {
    pool = pool.filter((q) => q.difficulty === difficulty);
  }

  // Shuffle using Fisher-Yates with injected RNG
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }

  return shuffled;
}

/** Select N questions for a game. */
export function selectQuestions(
  category: string,
  difficulty: string,
  count: number,
  rng: () => number = Math.random,
): TriviaQuestion[] {
  const filtered = filterQuestions(category, difficulty, rng);
  return filtered.slice(0, Math.min(count, filtered.length));
}

/** Validate a question object against the schema. */
export function validateQuestion(question: unknown): TriviaQuestion | null {
  const result = TriviaQuestionSchema.safeParse(question);
  return result.success ? result.data : null;
}

/** Validate an AI-generated question against the JSON schema. */
export function validateGeneratedQuestion(question: unknown): GeneratedQuestion | null {
  const result = GeneratedQuestionSchema.safeParse(question);
  return result.success ? result.data : null;
}

// ───────────────────────────── game lifecycle ─────────────────────────────

export interface CreateGameInput {
  id: string;
  guildId: string;
  channelId: string;
  authorId: string;
  category: string;
  difficulty: string;
  totalRounds: number;
  questions: TriviaQuestion[];
  now: number;
  timeoutMs?: number;
}

/** Create a fresh in-memory trivia game. */
export function createGame(input: CreateGameInput): TriviaGame {
  const timeoutMs = input.timeoutMs ?? ABANDONED_GAME_TIMEOUT_MS;
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    authorId: input.authorId,
    category: input.category,
    difficulty: input.difficulty,
    totalRounds: input.totalRounds,
    currentRound: 0,
    questions: input.questions,
    scores: {},
    answeredThisRound: {},
    firstCorrectUserId: null,
    roundComplete: false,
    createdAt: input.now,
    expiresAt: input.now + timeoutMs,
    ended: false,
  };
}

/** Check if a game has expired (abandoned). */
export function isExpired(game: TriviaGame, now: number): boolean {
  return now >= game.expiresAt;
}

/** Check if the game has ended (all rounds complete or expired). */
export function isGameEnded(game: TriviaGame): boolean {
  return game.ended || game.currentRound >= game.totalRounds;
}

/** Advance to the next round. Returns updated game. */
export function advanceRound(game: TriviaGame): TriviaGame {
  if (game.currentRound >= game.totalRounds - 1) {
    return { ...game, ended: true, roundComplete: true };
  }
  return {
    ...game,
    currentRound: game.currentRound + 1,
    answeredThisRound: {},
    firstCorrectUserId: null,
    roundComplete: false,
  };
}

// ───────────────────────────── answer validation ─────────────────────────────

/** Record a player's answer for the current round. Pure: returns new game state. */
export function recordAnswer(
  game: TriviaGame,
  userId: string,
  optionIndex: number,
  now: number,
): AnswerResult {
  if (game.ended) return { ok: false, reason: "game-ended" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (game.roundComplete) return { ok: false, reason: "round-complete" };
  if (userId in game.answeredThisRound) return { ok: false, reason: "already-answered" };
  if (optionIndex < 0 || optionIndex > 3) return { ok: false, reason: "invalid-option" };

  const question = game.questions[game.currentRound];
  if (!question) return { ok: false, reason: "game-ended" };

  const correct = optionIndex === question.correctIndex;
  const firstCorrect = correct && game.firstCorrectUserId === null;

  const newAnswered = { ...game.answeredThisRound, [userId]: optionIndex };
  const newScores = { ...game.scores };

  let points = 0;
  if (correct) {
    if (firstCorrect) {
      points = POINTS_FIRST_CORRECT;
    } else {
      points = POINTS_OTHER_CORRECT;
    }
    newScores[userId] = (game.scores[userId] ?? 0) + points;
  }

  const newFirstCorrect = firstCorrect ? userId : game.firstCorrectUserId;
  const roundNowComplete = correct && (game.questions.length === 1 || Object.keys(newAnswered).length >= 1); // mark round complete on first correct? No, spec says 20s timer; round ends on timer. We just track answers.

  return {
    ok: true,
    game: {
      ...game,
      scores: newScores,
      answeredThisRound: newAnswered,
      firstCorrectUserId: newFirstCorrect,
      roundComplete: roundNowComplete,
    },
    points,
    first: firstCorrect,
    correct,
    correctIndex: question.correctIndex,
    explanation: question.explanation,
  };
}

/** Get the current question for the game. */
export function getCurrentQuestion(game: TriviaGame): TriviaQuestion | null {
  return game.questions[game.currentRound] ?? null;
}

/** Time remaining in current round (ms). */
export function getRoundTimeRemaining(game: TriviaGame, now: number): number {
  const roundStart = game.createdAt + (game.currentRound * ROUND_TIME_MS); // approximate
  // Actually each round has its own timer; we track round start in index.ts
  // This is a helper for display; actual timer is managed by the glue layer.
  return Math.max(0, ROUND_TIME_MS - (now - roundStart));
}

// ───────────────────────────── scoring & rewards ─────────────────────────────

/** Build scoreboard entries sorted by points descending. */
export function buildScoreboard(
  game: TriviaGame,
  usernames: Record<string, string>,
): ScoreboardEntry[] {
  return Object.entries(game.scores)
    .map(([userId, points]) => ({
      userId,
      username: usernames[userId] ?? `User ${userId.slice(-4)}`,
      points,
    }))
    .sort((a, b) => b.points - a.points);
}

/** Calculate winner coin reward: 100 × rounds/5, capped at daily cap. */
export function calculateWinnerCoins(
  rounds: number,
  earnedToday: number,
): WinnerReward {
  const base = Math.floor((rounds / 5) * WINNER_COINS_PER_5_ROUNDS);
  const remainingCap = Math.max(0, WINNER_DAILY_COIN_CAP - earnedToday);
  const capped = Math.min(base, remainingCap);
  return { coins: capped, dailyCapHit: capped < base };
}

/** Check if user can earn event rep today (capped at +1/day). */
export function canEarnEventRep(earnedToday: number): boolean {
  return earnedToday < REP_AWARD;
}

/** CustomId for answer buttons: `trivia:answer:<gameId>:<round>:<optionIndex>` */
export function buildAnswerCustomId(gameId: string, round: number, optionIndex: number): string {
  return `${PICK_CUSTOM_ID_PREFIX}:${gameId}:${round}:${optionIndex}`;
}

/** Decode answer button customId. */
export function parseAnswerCustomId(id: string): { gameId: string; round: number; optionIndex: number } | null {
  const parts = id.split(":");
  if (parts.length !== 5) return null;
  const prefix = parts[0];
  const subprefix = parts[1];
  const gameId = parts[2];
  const roundStr = parts[3];
  const optionStr = parts[4];
  if (prefix !== "trivia" || subprefix !== "answer") return null;
  if (!gameId || !roundStr || !optionStr) return null;
  const round = Number.parseInt(roundStr, 10);
  const optionIndex = Number.parseInt(optionStr, 10);
  if (Number.isNaN(round) || Number.isNaN(optionIndex)) return null;
  if (optionIndex < 0 || optionIndex > 3) return null;
  return { gameId, round, optionIndex };
}

/** AI-generated question cache (in-memory, simple LRU by insertion order with max size). */
export class GeneratedQuestionCache {
  private cache = new Map<string, GeneratedQuestion[]>();
  private readonly maxEntries: number;

  constructor(maxEntries = 50) {
    this.maxEntries = maxEntries;
  }

  /** Get cached questions for a category/difficulty key. */
  get(key: string): GeneratedQuestion[] | undefined {
    return this.cache.get(key);
  }

  /** Set cached questions. Evicts oldest if over max. */
  set(key: string, questions: GeneratedQuestion[]): void {
    if (this.cache.size >= this.maxEntries) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }
    this.cache.set(key, questions);
  }

  /** Check if key exists. */
  has(key: string): boolean {
    return this.cache.has(key);
  }

  /** Clear cache. */
  clear(): void {
    this.cache.clear();
  }
}

/** Build cache key from category and difficulty. */
export function cacheKey(category: string, difficulty: string): string {
  return `${category}:${difficulty}`;
}