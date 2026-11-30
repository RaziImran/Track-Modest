// Nova gamification — bond levels, streaks, daily quests (§22.8).
// Pure logic: no discord.js imports.
import { progressBar } from "@modest/shared";

// Structural shape of a persisted Quest (Prisma model Quest, database-free).
export interface Quest {
  guildId: string;
  userId: string;
  date: string;
  key: string;
  progress: number;
  target: number;
  completed: boolean;
}

// ───────────────────────────── Bond levels ─────────────────────────────

/** XP required per bond level. Index = level, levels 0-9. */
export const BOND_THRESHOLDS: readonly number[] = [0, 50, 150, 300, 500, 800, 1200, 1700, 2300, 3000];

export const MAX_BOND_LEVEL = BOND_THRESHOLDS.length - 1;

/** Map bond XP to bond level (0-9). */
export function calculateBondLevel(bondXp: number): number {
  let level = 0;
  for (let i = 1; i < BOND_THRESHOLDS.length; i++) {
    if (bondXp >= BOND_THRESHOLDS[i]!) {
      level = i;
    } else {
      break;
    }
  }
  return level;
}

// ───────────────────────────── Streaks ─────────────────────────────

export interface StreakResult {
  streakDays: number;
  streakBroken: boolean;
  streakFrozen: boolean;
}

/** Days between two "YYYY-MM-DD" dates (compared in UTC to avoid DST shifts). */
function daysBetween(a: string, b: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  const start = new Date(`${a}T00:00:00Z`).getTime();
  const end = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((end - start) / msPerDay);
}

/**
 * Compute the streak transition when a user interacts on `today` given their
 * previous `lastInteractionDate` ("YYYY-MM-DD" in guild timezone).
 *
 * Rules (§22.8):
 * - No previous interaction: new streak of 1.
 * - Already interacted today: no change.
 * - Yesterday: consecutive, streak continues.
 * - Missed days within a 7-day window: automatic streak freeze — streak is
 *   preserved and not broken (one free streak freeze per 7 days).
 * - Gap beyond 7 days: streak resets and is broken.
 *
 * Note: the previous streak length is not an input, so streakDays is reported
 * from a baseline of 1. The repository applies the real previous streakDays.
 */
export function calculateStreak(
  lastInteractionDate: string | null,
  today: string,
): StreakResult {
  if (lastInteractionDate === null) {
    return { streakDays: 1, streakBroken: false, streakFrozen: false };
  }
  if (lastInteractionDate === today) {
    return { streakDays: 1, streakBroken: false, streakFrozen: false };
  }
  const diff = daysBetween(lastInteractionDate, today);
  if (diff === 1) {
    return { streakDays: 2, streakBroken: false, streakFrozen: false };
  }
  if (diff >= 2 && diff <= 7) {
    return { streakDays: 1, streakBroken: false, streakFrozen: true };
  }
  return { streakDays: 1, streakBroken: true, streakFrozen: false };
}

// ───────────────────────────── Daily quests ─────────────────────────────

export interface QuestTemplate {
  key: string;
  description: string;
  target: number;
  rewardRep: number;
  rewardCoins: bigint;
}

export const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  { key: "chat_messages", description: "Send 10 eligible messages", target: 10, rewardRep: 2, rewardCoins: 50n },
  { key: "thank_someone", description: "Thank a member who helped you", target: 1, rewardRep: 2, rewardCoins: 0n },
  { key: "welcome_new", description: "Reply to 2 new members' welcome messages", target: 2, rewardRep: 3, rewardCoins: 0n },
  { key: "play_trivia", description: "Answer 3 trivia questions correctly", target: 3, rewardRep: 0, rewardCoins: 100n },
  { key: "voice_time", description: "Spend 20 min in voice with others", target: 20, rewardRep: 2, rewardCoins: 0n },
  { key: "help_channel", description: "Get marked ✅ Solved once", target: 1, rewardRep: 5, rewardCoins: 0n },
  { key: "shopkeeper", description: "Sell 1,000 goods in Shopkeeper", target: 1000, rewardRep: 0, rewardCoins: 150n },
];

function hash32(input: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = (hash * 16777619) >>> 0;
  }
  return hash;
}

function lcgNext(seed: number): number {
  return (seed * 1103515245 + 12345) >>> 0;
}

/**
 * Pick 3 distinct quest templates for `today`, deterministic via a hash of the
 * date. Only generates when no quests exist for today yet.
 */
export function selectDailyQuests(existingQuests: Quest[], today: string): QuestTemplate[] {
  if (existingQuests.length > 0) return [];

  const shuffled = [...QUEST_TEMPLATES];
  let seed = hash32(today);
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = lcgNext(seed);
    const j = seed % (i + 1);
    const a = shuffled[i]!;
    const b = shuffled[j]!;
    shuffled[i] = b;
    shuffled[j] = a;
  }
  return shuffled.slice(0, 3);
}

// ───────────────────────────── Quest progress UI ─────────────────────────────

export function formatQuestProgress(current: number, target: number): string {
  return progressBar(Math.max(0, current), Math.max(1, target));
}

// ───────────────────────────── Bond unlocks ─────────────────────────────

/** Unlocks active at a given bond level (cumulative, levels 0-9). */
export function getBondUnlocks(level: number): string[] {
  const clamped = Math.max(0, Math.min(level, MAX_BOND_LEVEL));
  const unlocks: string[] = [];
  if (clamped >= 1) unlocks.push("New greeting lines");
  if (clamped >= 2) unlocks.push("Special reactions");
  if (clamped >= 3) unlocks.push("Chosen nickname");
  if (clamped >= 5) unlocks.push("Profile card frame");
  if (clamped >= 9) unlocks.push("Badge");
  return unlocks;
}
