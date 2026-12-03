// §43 G7 Five — pure service layer (NO discord.js imports).
// Daily 5-letter word guess, 6 tries, coloured tile image, same word per guild per day,
// share result grid (spoiler-free), streaks.
import { fiveWords } from "@modest/game-data";
import {
  FiveGameStateSchema,
  type FiveGameState,
  type FiveUserStats,
  type GuessEvaluation,
  type LetterResult,
  SHARE_EMOJI,
} from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

export const MAX_GUESSES = 6;
export const WORD_LENGTH = 5;

/** Five custom ID prefix for buttons. */
export const FIVE_CUSTOM_ID_PREFIX = "five";

/** Action for sharing the result grid. */
export const SHARE_ACTION = "share";

/** Prefix for share custom IDs: `five:share:<guildId>:<userId>:<date>`. */
export function buildShareCustomId(guildId: string, userId: string, date: string): string {
  return `${FIVE_CUSTOM_ID_PREFIX}:${SHARE_ACTION}:${guildId}:${userId}:${date}`;
}

export function parseShareCustomId(id: string): { guildId: string; userId: string; date: string } | null {
  const parts = id.split(":");
  if (parts.length !== 5) return null;
  if (parts[0] !== FIVE_CUSTOM_ID_PREFIX || parts[1] !== SHARE_ACTION) return null;
  const [, , guildId, userId, date] = parts;
  if (!guildId || !userId || !date) return null;
  return { guildId, userId, date };
}

// ───────────────────────────── word selection ─────────────────────────────

/** Bundled 5-letter word list (lowercase). */
const FIVE_WORD_POOL: readonly string[] = (fiveWords as string[])
  .map((w) => w.toLowerCase())
  .filter((w) => w.length === WORD_LENGTH && /^[a-z]+$/.test(w));

/**
 * Deterministically select the daily word for a guild.
 * Same guild + same date = same word.
 */
export function getDailyWord(guildId: string, date: string): string {
  // Create a deterministic seed from guildId + date
  let hash = 0;
  const seedStr = `${guildId}:${date}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
    hash |= 0; // Convert to 32bit integer
  }
  // Use seeded RNG
  const seededRandom = mulberry32(hash);
  const idx = Math.floor(seededRandom() * FIVE_WORD_POOL.length);
  const word = FIVE_WORD_POOL[idx % FIVE_WORD_POOL.length];
  return word ?? "apple";
}

/** Mulberry32 PRNG for deterministic word selection. */
function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Get the date string (YYYY-MM-DD) for a guild's timezone.
 */
export function getGuildDate(timezone: string, now = Date.now()): string {
  const dt = new Date(now);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(dt) ?? new Date(now).toISOString().slice(0, 10); // YYYY-MM-DD
}

// ───────────────────────────── game state ─────────────────────────────

/** Fresh empty game state for a new day for a specific user. */
export function createEmptyState(guildId: string, userId: string, date: string): FiveGameState {
  const word = getDailyWord(guildId, date);
  return {
    word,
    date,
    userId,
    guesses: [],
    won: false,
    ended: false,
    lastGuessAt: undefined,
  };
}

/**
 * Load and validate persisted game state. Falls back to empty state when
 * the stored payload is missing, malformed, or for a different date/user.
 */
export function loadState(raw: unknown, guildId: string, userId: string, date: string): FiveGameState {
  const parsed = FiveGameStateSchema.safeParse(raw);
  if (!parsed.success) return createEmptyState(guildId, userId, date);
  if (parsed.data.date !== date || parsed.data.userId !== userId) return createEmptyState(guildId, userId, date);
  return parsed.data;
}

// ───────────────────────────── guess evaluation ─────────────────────────────

/**
 * Evaluate a guess against the target word.
 * Returns per-letter results: correct (green), present/yellow, absent (gray).
 * Handles duplicate letters correctly (Wordle rules).
 */
export function evaluateGuess(word: string, guess: string): readonly LetterResult[] {
  const target = word.toLowerCase();
  const attempt = guess.toLowerCase();
  const results: LetterResult[] = new Array(WORD_LENGTH).fill("absent");
  const targetChars = target.split("");
  const guessChars = attempt.split("");

  // First pass: mark correct positions (green)
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guessChars[i] === targetChars[i]) {
      results[i] = "correct";
      targetChars[i] = "";
      guessChars[i] = "";
    }
  }

  // Second pass: mark present but wrong position (yellow)
  for (let i = 0; i < WORD_LENGTH; i++) {
    const guessChar = guessChars[i];
    if (!guessChar) continue;
    const idx = targetChars.indexOf(guessChar);
    if (idx !== -1) {
      results[i] = "present";
      targetChars[idx] = "";
    }
  }

  return results;
}

/**
 * Check if a guess is valid (5 letters, in dictionary).
 */
export function isValidGuess(guess: string): boolean {
  if (guess.length !== WORD_LENGTH) return false;
  if (!/^[a-z]+$/i.test(guess)) return false;
  const lower = guess.toLowerCase();
  return FIVE_WORD_POOL.includes(lower);
}

/**
 * Apply a guess to the game state. Returns evaluation and updated state.
 */
export function applyGuess(
  state: FiveGameState,
  guess: string,
  now: number,
): { evaluation: GuessEvaluation; newState: FiveGameState } {
  if (state.ended) {
    return {
      evaluation: {
        guess,
        results: ["absent", "absent", "absent", "absent", "absent"],
        won: false,
        ended: true,
      },
      newState: state,
    };
  }

  if (!isValidGuess(guess)) {
    return {
      evaluation: {
        guess,
        results: ["absent", "absent", "absent", "absent", "absent"],
        won: false,
        ended: false,
      },
      newState: state,
    };
  }

  const results = evaluateGuess(state.word, guess);
  const won = results.every((r) => r === "correct");
  const newGuesses = [...state.guesses, guess.toLowerCase()];
  const ended = won || newGuesses.length >= MAX_GUESSES;

  const newState: FiveGameState = {
    ...state,
    guesses: newGuesses,
    won,
    ended,
    lastGuessAt: now,
  };

  return {
    evaluation: {
      guess: guess.toLowerCase(),
      results,
      won,
      ended,
    },
    newState,
  };
}

// ───────────────────────────── share grid ─────────────────────────────

/**
 * Generate the spoiler-free share grid (emoji only) for a single guess.
 */
export function buildShareGrid(evaluation: GuessEvaluation): string {
  return evaluation.results.map((r) => SHARE_EMOJI[r]).join("");
}

/**
 * Build the full share text with all guesses so far.
 */
export function buildFullShareText(state: FiveGameState, date: string): string {
  const lines = [`Five ${date} ${state.won ? "✅" : "❌"} ${state.guesses.length}/${MAX_GUESSES}`];
  for (const guess of state.guesses) {
    // Re-evaluate each guess to get the emoji grid
    const results = evaluateGuess(state.word, guess);
    lines.push(results.map((r) => SHARE_EMOJI[r]).join(""));
  }
  return lines.join("\n");
}

// ───────────────────────────── stats ─────────────────────────────

/** Update user stats after a game ends. */
export function updateStats(
  stats: FiveUserStats,
  won: boolean,
  guessCount: number,
  date: string,
): FiveUserStats {
  const newGamesPlayed = stats.gamesPlayed + 1;
  const newGamesWon = stats.gamesWon + (won ? 1 : 0);

  // Streak logic: consecutive days played and won
  let newCurrentStreak = stats.currentStreak;
  let newMaxStreak = stats.maxStreak;

  if (stats.lastPlayedDate) {
    const lastDate = new Date(stats.lastPlayedDate + "T00:00:00");
    const thisDate = new Date(date + "T00:00:00");
    const diffDays = Math.round((thisDate.getTime() - lastDate.getTime()) / 86400000);

    if (diffDays === 1 && won) {
      // Consecutive day and won → streak continues
      newCurrentStreak = stats.currentStreak + 1;
    } else if (diffDays > 1) {
      // Gap in days → streak broken
      newCurrentStreak = won ? 1 : 0;
    } else if (diffDays === 0) {
      // Same day (shouldn't happen for daily, but handle gracefully)
      newCurrentStreak = stats.currentStreak;
    } else {
      // Played earlier date? Reset
      newCurrentStreak = won ? 1 : 0;
    }
  } else {
    // First game ever
    newCurrentStreak = won ? 1 : 0;
  }

  newMaxStreak = Math.max(newMaxStreak, newCurrentStreak);

  // Guess distribution (only for won games)
  const newDistribution = { ...stats.guessDistribution };
  if (won) {
    const key = String(guessCount);
    newDistribution[key] = (newDistribution[key] ?? 0) + 1;
  }

  return {
    gamesPlayed: newGamesPlayed,
    gamesWon: newGamesWon,
    currentStreak: newCurrentStreak,
    maxStreak: newMaxStreak,
    lastPlayedDate: date,
    guessDistribution: newDistribution,
  };
}

// ───────────────────────────── keyboard layout (for UI) ─────────────────────────────

/** QWERTY keyboard rows for on-screen keyboard. */
export const KEYBOARD_LAYOUT: readonly string[] = [
  "QWERTYUIOP",
  "ASDFGHJKL",
  "ZXCVBNM",
];

/** Get the keyboard key state from game state (for rendering). */
export function getKeyboardState(state: FiveGameState): Record<string, LetterResult> {
  const keyState: Record<string, LetterResult> = {};

  for (const guess of state.guesses) {
    const results = evaluateGuess(state.word, guess);
    for (let i = 0; i < WORD_LENGTH; i++) {
      const letter = guess[i]!.toUpperCase();
      const result = results[i];
      if (!result) continue;
      // Precedence: correct > present > absent
      const current = keyState[letter];
      if (current === undefined ||
          result === "correct" ||
          (result === "present" && current === "absent")) {
        keyState[letter] = result;
      }
    }
  }

  return keyState;
}
