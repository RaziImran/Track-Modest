// §43 G13 Counting — pure service layer (NO discord.js imports).
// All counting decision logic lives here so it is unit-testable in isolation.
// Discord glue (MessageCreate listener, save button, /counting command) lives in
// index.ts and commands/counting.ts.
import {
  CountingStateSchema,
  type CountingState,
} from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

/** One save token awarded per correct contribution. */
export const TOKENS_PER_CONTRIBUTION = 1;

/** customId action for the save-count button. */
export const SAVE_ACTION = "save";

/** Prefix for counting component customIds: `counting:<action>:<args>`. */
export const COUNTING_CUSTOM_ID_PREFIX = "counting";

// ───────────────────────────── state ─────────────────────────────

/** Fresh empty counter state. */
export function emptyState(now: number): CountingState {
  return { count: 0, lastUserId: null, highScore: 0, savePending: undefined, updatedAt: now };
}

/**
 * Validate and normalize persisted counter state. Falls back to an empty state
 * when the stored payload is missing or malformed (never trust persisted args).
 */
export function loadState(raw: unknown, now: number): CountingState {
  const parsed = CountingStateSchema.safeParse(raw);
  return parsed.success ? parsed.data : emptyState(now);
}

// ───────────────────────────── guesses ─────────────────────────────

export interface GuessCorrect {
  kind: "correct";
  state: CountingState;
  /** Save tokens awarded for this contribution. */
  tokensAwarded: number;
  highScoreUpdated: boolean;
}

export interface GuessReset {
  kind: "reset";
  state: CountingState; // count = 0, lastUserId = null, optional savePending snapshot
  /** The number that was expected (for the mistake announcement). */
  expected: number;
  reason: "wrong-number" | "same-user";
}

export interface GuessIgnored {
  kind: "ignored";
  reason: "not-a-number";
}

export type GuessResult = GuessCorrect | GuessReset | GuessIgnored;

/**
 * Parse a message body into a guess. Only non-empty pure-digit strings count;
 * anything else is ignored (no punishment for ordinary chat).
 */
export function parseGuess(content: string): number | null {
  const trimmed = content.trim();
  if (trimmed.length === 0 || !/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(value) ? value : null;
}

/** Reset state to count 0, optionally snapshotting the broken streak for a save. */
function resetState(
  state: CountingState,
  now: number,
  _reason: "wrong-number" | "same-user",
): CountingState {
  return {
    ...state,
    count: 0,
    lastUserId: null,
    savePending: state.count > 0 ? { count: state.count, brokenAt: now } : undefined,
    updatedAt: now,
  };
}

/**
 * Apply a guess to counting state. Pure: returns a new state object, never
 * mutates `state`.
 *
 * - correct: guess === expected (count + 1) and not the same user twice in a row
 *   → advance count, update high score, award 1 save token.
 * - reset: wrong number, same user twice, or a non-positive guess → count back to 0,
 *   snapshot the broken count as savePending.
 * - ignored: not a number (handled by parseGuess before this, kept for completeness).
 */
export function evaluateGuess(
  state: CountingState,
  guess: number,
  userId: string,
  now: number,
): GuessResult {
  if (guess < 1) {
    return { kind: "reset", state: resetState(state, now, "wrong-number"), expected: 1, reason: "wrong-number" };
  }

  const expected = state.count + 1;

  // The same user may not count twice in a row.
  if (state.lastUserId !== null && state.lastUserId === userId) {
    return { kind: "reset", state: resetState(state, now, "same-user"), expected, reason: "same-user" };
  }

  // Wrong number: break the streak.
  if (guess !== expected) {
    return { kind: "reset", state: resetState(state, now, "wrong-number"), expected, reason: "wrong-number" };
  }

  // Correct contribution: advance, award a token, update the high score.
  const newCount = guess;
  const highScoreUpdated = newCount > state.highScore;
  return {
    kind: "correct",
    state: {
      ...state,
      count: newCount,
      lastUserId: userId,
      highScore: Math.max(state.highScore, newCount),
      savePending: undefined,
      updatedAt: now,
    },
    tokensAwarded: TOKENS_PER_CONTRIBUTION,
    highScoreUpdated,
  };
}

// ───────────────────────────── save tokens ─────────────────────────────

export interface CountingTokens {
  tokens: number;
  updatedAt: number;
}

export type SaveResultKind = "saved" | "cannot-save";

export interface SaveResultSaved {
  kind: "saved";
  state: CountingState; // count restored, savePending cleared
  tokensSpent: number;
  tokensRemaining: number;
}

export interface SaveResultCannot {
  kind: "cannot-save";
  state: CountingState;
  reason: "no-pending" | "no-tokens";
}

export type SaveResult = SaveResultSaved | SaveResultCannot;

/**
 * Spend one save token to restore a broken count. Pure: returns a new state
 * and the remaining balance; never mutates `state`.
 */
export function spendSaveToken(
  state: CountingState,
  tokens: number,
  now: number,
): SaveResult {
  if (!state.savePending) {
    return { kind: "cannot-save", state, reason: "no-pending" };
  }
  if (tokens < 1) {
    return { kind: "cannot-save", state, reason: "no-tokens" };
  }
  return {
    kind: "saved",
    state: {
      ...state,
      count: state.savePending.count,
      savePending: undefined,
      updatedAt: now,
    },
    tokensSpent: 1,
    tokensRemaining: tokens - 1,
  };
}

/** Award save tokens for a correct contribution. */
export function awardTokens(tokens: number, now: number): CountingTokens {
  return { tokens: tokens + TOKENS_PER_CONTRIBUTION, updatedAt: now };
}

// ───────────────────────────── customIds ─────────────────────────────

/** Build the save-count button customId: `counting:save:<channelId>`. */
export function buildSaveCustomId(channelId: string): string {
  return `${COUNTING_CUSTOM_ID_PREFIX}:${SAVE_ACTION}:${channelId}`;
}

/**
 * Decode a save-count button customId. Never trusts the args: the glue layer
 * must re-verify channel/state/tokens from the database before acting.
 */
export function parseSaveCustomId(id: string): { channelId: string } | null {
  const parts = id.split(":");
  if (parts.length !== 3) return null;
  if (parts[0] !== COUNTING_CUSTOM_ID_PREFIX || parts[1] !== SAVE_ACTION) return null;
  const channelId = parts[2];
  if (!channelId) return null;
  return { channelId };
}
