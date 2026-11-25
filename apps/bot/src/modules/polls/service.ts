// §17.3 Polls — pure service layer (NO discord.js imports).
// All poll decision logic lives here so it is unit-testable in isolation.
// Discord glue (message posting, buttons, delayed end jobs) lives in index.ts
// and commands/poll.ts.
import { z } from "zod";
import { PollCreateInputSchema, type PollCreateInput, type PollData, type PollOption } from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

/** Max options a slash-command poll may have (dashboard may allow up to 20). */
export const MAX_COMMAND_OPTIONS = 5;
/** Max options the dashboard may allow. */
export const MAX_DASHBOARD_OPTIONS = 20;
/** Default width of the progress bar (in blocks). */
export const DEFAULT_PROGRESS_BAR_WIDTH = 10;
/** Default poll duration (24 hours) in seconds. */
export const DEFAULT_DURATION_SEC = 24 * 60 * 60;
/** Minimum poll duration in seconds (1 minute). */
export const MIN_DURATION_SEC = 60;
/** Maximum poll duration in seconds (30 days). */
export const MAX_DURATION_SEC = 30 * 24 * 60 * 60;

const FILLED_BLOCK = "█";
const EMPTY_BLOCK = "░";

// ───────────────────────────── option parsing ─────────────────────────────

/**
 * Parse a newline-separated list of poll options into `{ label, emoji? }`
 * entries. Blank lines are skipped. Entries are capped at `maxOptions`
 * (default 5 for slash commands; 20 for the dashboard). A trailing emoji
 * (unicode glyph or `:shortcode:`) is split off into the `emoji` field.
 */
export function parsePollOptions(
  input: string,
  maxOptions: number = MAX_COMMAND_OPTIONS,
): PollOption[] {
  const options: PollOption[] = [];
  const lines = input.split("\n");
  for (const raw of lines) {
    if (options.length >= maxOptions) break;
    const parsed = extractOption(raw);
    if (parsed.label.length === 0) continue;
    options.push(parsed);
  }
  return options;
}

function extractOption(line: string): PollOption {
  const trimmed = line.trimEnd();
  // Trailing :shortcode: emoji, e.g. "Option A :thumbsup:".
  const shortcode = trimmed.match(/\s:([A-Za-z0-9_\-+]{2,}):\s*$/);
  if (shortcode) {
    // shortcode[1] is the shortcode name without colons
    return { label: trimmed.slice(0, shortcode.index).trimEnd(), emoji: shortcode[1] };
  }
  // Trailing unicode emoji (last Unicode glyph).
  // Use spread to handle surrogate pairs correctly.
  const chars = [...trimmed];
  const last = chars[chars.length - 1] ?? "";
  if (last && /[\u{1F000}-\u{1FFFF}]/u.test(last)) {
    return { label: chars.slice(0, -1).join("").trimEnd(), emoji: last };
  }
  return { label: trimmed, emoji: undefined };
}

// ───────────────────────────── progress bar ─────────────────────────────

/**
 * Build a `████░░░░ 52%` style progress bar. `width` defaults to 10 blocks.
 * Returns an empty bar with `0%` when there are no total votes.
 */
export function buildProgressBar(
  votes: number,
  total: number,
  width: number = DEFAULT_PROGRESS_BAR_WIDTH,
): string {
  const safeWidth = Number.isFinite(width) && width > 0 ? Math.trunc(width) : DEFAULT_PROGRESS_BAR_WIDTH;
  const percent = total > 0 ? Math.round((votes / total) * 100) : 0;
  const clampedPercent = Math.max(0, Math.min(100, percent));
  const filled = total > 0 ? Math.round((votes / total) * safeWidth) : 0;
  const clampedFilled = Math.max(0, Math.min(safeWidth, filled));
  const bar =
    FILLED_BLOCK.repeat(clampedFilled) + EMPTY_BLOCK.repeat(safeWidth - clampedFilled);
  return `${bar} ${clampedPercent}%`;
}

// ───────────────────────────── percentages ─────────────────────────────

/** Percentage of votes per option (index-aligned with `options`). */
export function calculatePercentages(
  votes: Record<string, number[]>,
  optionCount: number,
  totalVotes: number,
): number[] {
  const size = Math.max(0, Math.trunc(optionCount));
  const counts = new Array(size).fill(0);
  let computedTotal = 0;
  for (const userVotes of Object.values(votes)) {
    for (const index of userVotes) {
      if (Number.isInteger(index) && index >= 0 && index < size) {
        counts[index] += 1;
        computedTotal += 1;
      }
    }
  }
  const divisor = totalVotes > 0 ? totalVotes : computedTotal;
  if (divisor <= 0) return counts.map(() => 0);
  return counts.map((c) => Math.round((c / divisor) * 100));
}

// ───────────────────────────── voting ─────────────────────────────

/** True when the user has at least one vote recorded on this poll. */
export function hasUserVoted(votes: Record<string, number[]>, userId: string): boolean {
  const userVotes = votes[userId];
  return Boolean(userVotes?.length);
}

/**
 * Toggle a vote on a poll, returning a new votes object (the input is not
 * mutated). Single-choice polls replace the existing vote; multi-choice polls
 * add/remove per option. Clicking an already-selected option removes it.
 */
export function toggleVote(
  votes: Record<string, number[]>,
  userId: string,
  optionIndex: number,
  multi: boolean,
): Record<string, number[]> {
  const next = { ...votes };
  const current = next[userId] ?? [];
  const alreadyVoted = current.includes(optionIndex);

  if (alreadyVoted) {
    const updated = current.filter((i) => i !== optionIndex);
    if (updated.length === 0) {
      delete next[userId];
    } else {
      next[userId] = updated;
    }
    return next;
  }

  if (!multi && current.length > 0) {
    next[userId] = [optionIndex];
  } else {
    next[userId] = [...current, optionIndex];
  }
  return next;
}

// ───────────────────────────── poll lifecycle ─────────────────────────────

/** True when the poll has ended (ended flag or endsAt reached). */
export function isPollEnded(poll: PollData): boolean {
  if (poll.ended) return true;
  if (poll.endsAt) return poll.endsAt.getTime() <= Date.now();
  return false;
}

/** Indices of the options with the most votes. Empty when there are no votes. */
export function determineWinners(
  votes: Record<string, number[]>,
  optionCount: number,
): number[] {
  const size = Math.max(0, Math.trunc(optionCount));
  if (size === 0) return [];
  const counts = new Array(size).fill(0);
  let totalVotes = 0;
  for (const userVotes of Object.values(votes)) {
    for (const index of userVotes) {
      if (Number.isInteger(index) && index >= 0 && index < size) {
        counts[index] += 1;
        totalVotes += 1;
      }
    }
  }
  if (totalVotes === 0) return [];
  const max = Math.max(...counts);
  const winners: number[] = [];
  for (let i = 0; i < size; i++) {
    if (counts[i] === max) winners.push(i);
  }
  return winners;
}

// ───────────────────────────── input validation ─────────────────────────────

/** Validate and normalise raw poll creation input. */
export function parsePollCreateInput(input: unknown): { success: true; data: PollCreateInput } | { success: false; error: z.ZodError } {
  const parsed = PollCreateInputSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error };
  return { success: true, data: parsed.data };
}

