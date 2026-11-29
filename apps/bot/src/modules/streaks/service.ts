// §40.4 Streaks — pure service layer (NO discord.js imports).
// Daily / Nova / quest streaks with freezes and 24h repair.
import type {
  ClaimStreakResult,
  RepairStreakResult,
  StreakRecord,
  StreakStatus,
  StreakType,
  StreaksServiceDeps,
} from "./schemas.js";
import {
  emptyStreakRecord,
  lastActivity,
  streakValue,
  withActivity,
} from "./schemas.js";

/** Maximum stored streak freezes (§40.4: max 3). */
export const MAX_FREEZES = 3;
/** One automatic freeze is granted per this many days (§40.4). */
export const FREEZE_REFILL_DAYS = 7;
/** Streak repair is allowed within this many hours after a break (§40.4). */
export const REPAIR_WINDOW_HOURS = 24;
/** Quests that must be completed in the day to repair a streak (§40.4). */
export const REPAIR_QUESTS_REQUIRED = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Midnight-UTC epoch millis for the day containing `date`. */
export function startOfUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** True when two dates fall on the same UTC calendar day. */
export function isSameUtcDay(a: Date, b: Date): boolean {
  return startOfUtcDay(a) === startOfUtcDay(b);
}

/** Whole calendar-day distance between two dates (UTC), min 0. */
export function daysBetween(from: Date, to: Date): number {
  const diff = startOfUtcDay(to) - startOfUtcDay(from);
  return Math.max(0, Math.round(diff / MS_PER_DAY));
}

/**
 * Decide whether an automatic freeze should be granted and the resulting
 * freeze balance. A freeze is granted once every FREEZE_REFILL_DAYS, capped
 * at MAX_FREEZES. Pure.
 */
export function computeFreezeGrant(
  lastGranted: Date | null,
  currentFreezes: number,
  now: Date,
): { freezes: number; freezeLastGranted: Date; granted: boolean } {
  const eligible =
    lastGranted === null || daysBetween(lastGranted, now) >= FREEZE_REFILL_DAYS;
  if (eligible && currentFreezes < MAX_FREEZES) {
    return { freezes: currentFreezes + 1, freezeLastGranted: now, granted: true };
  }
  return { freezes: currentFreezes, freezeLastGranted: lastGranted ?? now, granted: false };
}

/** Add an earned freeze (games), capped at MAX_FREEZES. Pure. */
export function addFreeze(currentFreezes: number): number {
  return Math.min(MAX_FREEZES, currentFreezes + 1);
}

/** Next UTC day an automatic freeze becomes eligible, or null if at cap. */
export function nextFreezeEligibleAt(record: StreakRecord): Date | null {
  if (record.freezes >= MAX_FREEZES) return null;
  const base = record.freezeLastGranted ?? new Date(0);
  return new Date(startOfUtcDay(base) + FREEZE_REFILL_DAYS * MS_PER_DAY);
}

async function loadRecord(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  type: StreakType,
): Promise<StreakRecord> {
  const existing = await deps.getStreak(guildId, userId, type);
  return existing ?? emptyStreakRecord(guildId, userId, type);
}

/** Current streak record for a guild/user/type (empty record when none). */
export async function getStreak(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  type: StreakType,
): Promise<StreakRecord> {
  return loadRecord(deps, guildId, userId, type);
}

/**
 * Claim the daily streak. Continuation on consecutive UTC days, a single
 * missed day is covered by a stored freeze, otherwise the streak resets to 1.
 * Grants an automatic freeze every FREEZE_REFILL_DAYS. Pure decision, persisted
 * through deps.
 */
export async function claimDailyStreak(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  now: Date = new Date(),
): Promise<ClaimStreakResult> {
  const record = await loadRecord(deps, guildId, userId, "daily");
  const last = record.lastClaimDate;

  if (last && isSameUtcDay(last, now)) {
    return {
      status: "already",
      type: "daily",
      streak: record.dailyStreak,
      freezes: record.freezes,
      freezeGranted: false,
    };
  }

  const gap = last ? daysBetween(last, now) : null;
  let newStreak: number;
  let freezes = record.freezes;
  let consumedFreeze = false;

  if (gap === null || gap > 2) {
    newStreak = 1; // first claim or broken beyond a single covered day
  } else if (gap === 2) {
    if (freezes > 0) {
      freezes -= 1; // spend a freeze to bridge the missed day
      consumedFreeze = true;
      newStreak = record.dailyStreak + 1;
    } else {
      newStreak = 1; // missed a day with no freeze to cover it
    }
  } else {
    newStreak = record.dailyStreak + 1; // gap === 1, consecutive day
  }

  const grant = computeFreezeGrant(record.freezeLastGranted, freezes, now);
  const updated = withActivity(
    {
      ...record,
      freezes: grant.freezes,
      freezeLastGranted: grant.freezeLastGranted,
    },
    "daily",
    newStreak,
    now,
  );
  await deps.saveStreak(updated);

  return {
    status: consumedFreeze ? "frozen" : "claimed",
    type: "daily",
    streak: newStreak,
    freezes: grant.freezes,
    freezeGranted: grant.granted,
  };
}

/**
 * Grant an extra freeze earned in games (capped at MAX_FREEZES). Persists the
 * new balance and returns it.
 */
export async function applyFreeze(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  type: StreakType = "daily",
): Promise<number> {
  const record = await loadRecord(deps, guildId, userId, type);
  const freezes = addFreeze(record.freezes);
  if (freezes !== record.freezes) {
    await deps.saveStreak({ ...record, freezes });
  }
  return freezes;
}

/**
 * Repair a broken streak: allowed within REPAIR_WINDOW_HOURS of the break when
 * REPAIR_QUESTS_REQUIRED quests were completed that day. On success the stored
 * streak counter is restored to `previousStreak`. Pure decision, persisted
 * through deps.
 */
export async function repairStreak(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  type: StreakType,
  previousStreak: number,
  questsToday: number,
  brokenAt: Date,
  now: Date = new Date(),
): Promise<RepairStreakResult> {
  const record = await loadRecord(deps, guildId, userId, type);
  const hoursSinceBreak = (now.getTime() - brokenAt.getTime()) / (60 * 60 * 1000);

  if (hoursSinceBreak > REPAIR_WINDOW_HOURS) {
    return { repaired: false, type, streak: streakValue(record, type), reason: "too_late" };
  }
  if (questsToday < REPAIR_QUESTS_REQUIRED) {
    return { repaired: false, type, streak: streakValue(record, type), reason: "not_enough_quests" };
  }

  const restored = Math.max(0, previousStreak);
  const updated = withActivity(record, type, restored, record.lastQuestDate);
  await deps.saveStreak(updated);
  return { repaired: true, type, streak: restored };
}

/** Aggregate view of all three streaks plus freeze state for a member. */
export async function getStreakStatus(
  deps: StreaksServiceDeps,
  guildId: string,
  userId: string,
  now: Date = new Date(),
): Promise<StreakStatus> {
  const types: StreakType[] = ["daily", "nova", "quest"];
  const entries = await Promise.all(
    types.map(async (type) => {
      const record = await loadRecord(deps, guildId, userId, type);
      const last = lastActivity(record, type);
      return {
        type,
        streak: streakValue(record, type),
        lastDate: last,
        active: last !== null && daysBetween(last, now) <= 1,
      };
    }),
  );

  const primary = await loadRecord(deps, guildId, userId, "daily");
  return {
    guildId,
    userId,
    entries,
    freezes: primary.freezes,
    freezeNextEligible: nextFreezeEligibleAt(primary),
  };
}