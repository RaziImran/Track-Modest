// §40.4 Streaks — Zod validation schemas and shared types.
import { z } from "zod";

export const StreakTypeSchema = z.enum(["daily", "nova", "quest"]);
export type StreakType = z.infer<typeof StreakTypeSchema>;

export const StreakKeySchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  type: StreakTypeSchema,
});
export type StreakKeyInput = z.infer<typeof StreakKeySchema>;

/** Persisted streak row (maps 1:1 to the Prisma Streak model). */
export interface StreakRecord {
  guildId: string;
  userId: string;
  type: StreakType;
  dailyStreak: number;
  novaStreak: number;
  questStreak: number;
  lastClaimDate: Date | null;
  lastNovaDate: Date | null;
  lastQuestDate: Date | null;
  freezes: number;
  freezeLastGranted: Date | null;
}

/** Pure persistence contract — implemented by the repository, no discord.js. */
export interface StreaksServiceDeps {
  getStreak: (_guildId: string, _userId: string, _type: StreakType) => Promise<StreakRecord | null>;
  saveStreak: (_record: StreakRecord) => Promise<StreakRecord>;
}

export type ClaimStreakStatus = "claimed" | "already" | "frozen";

export interface ClaimStreakResult {
  status: ClaimStreakStatus;
  type: StreakType;
  streak: number;
  freezes: number;
  freezeGranted: boolean;
}

export type RepairFailureReason = "too_late" | "not_enough_quests";

export interface RepairStreakResult {
  repaired: boolean;
  type: StreakType;
  streak: number;
  reason?: RepairFailureReason;
}

export interface StreakStatusEntry {
  type: StreakType;
  streak: number;
  lastDate: Date | null;
  active: boolean;
}

export interface StreakStatus {
  guildId: string;
  userId: string;
  entries: StreakStatusEntry[];
  freezes: number;
  freezeNextEligible: Date | null;
}

/** A fresh, empty streak record for a guild/user/type. */
export function emptyStreakRecord(guildId: string, userId: string, type: StreakType): StreakRecord {
  return {
    guildId,
    userId,
    type,
    dailyStreak: 0,
    novaStreak: 0,
    questStreak: 0,
    lastClaimDate: null,
    lastNovaDate: null,
    lastQuestDate: null,
    freezes: 0,
    freezeLastGranted: null,
  };
}

/** Select the streak counter for a given type. */
export function streakValue(record: StreakRecord, type: StreakType): number {
  if (type === "daily") return record.dailyStreak;
  if (type === "nova") return record.novaStreak;
  return record.questStreak;
}

/** Select the last-activity timestamp for a given type. */
export function lastActivity(record: StreakRecord, type: StreakType): Date | null {
  if (type === "daily") return record.lastClaimDate;
  if (type === "nova") return record.lastNovaDate;
  return record.lastQuestDate;
}

/** Apply a streak counter + last-activity timestamp for a given type. */
export function withActivity(
  record: StreakRecord,
  type: StreakType,
  value: number,
  date: Date | null,
): StreakRecord {
  if (type === "daily") return { ...record, dailyStreak: value, lastClaimDate: date };
  if (type === "nova") return { ...record, novaStreak: value, lastNovaDate: date };
  return { ...record, questStreak: value, lastQuestDate: date };
}