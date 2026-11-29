import type { ReminderRecord, RemindersServiceDeps } from "./schemas.js";
import { emptyReminderRecord } from "./schemas.js";

export function isWithinQuietHours(hour: number, start: number, end: number): boolean {
  // quiet hours may wrap midnight
  if (start < end) {
    return hour >= start && hour < end;
  }
  if (start > end) {
    return hour >= start || hour < end;
  }
  return false;
}

export function canSendReminder(record: ReminderRecord | null, now: Date): boolean {
  if (!record || !record.enabled) return false;
  const hour = now.getUTCHours(); // simplified; timezone handling in caller
  if (isWithinQuietHours(hour, record.quietHoursStart, record.quietHoursEnd)) return false;
  if (record.lastReminderDate) {
    const lastDay = record.lastReminderDate.toISOString().slice(0, 10);
    const today = now.toISOString().slice(0, 10);
    if (lastDay === today) return false;
  }
  return true;
}

export function shouldSendReminder(record: ReminderRecord | null, now: Date): boolean {
  return canSendReminder(record, now);
}

export async function toggleReminder(
  deps: RemindersServiceDeps,
  guildId: string,
  userId: string,
  type: ReminderRecord["reminderType"],
  enabled: boolean,
): Promise<ReminderRecord> {
  const existing = await deps.getReminder(guildId, userId, type);
  const base = existing ?? emptyReminderRecord(guildId, userId, type);
  const updated = { ...base, enabled };
  return deps.saveReminder(updated);
}

export async function setQuietHours(
  deps: RemindersServiceDeps,
  guildId: string,
  userId: string,
  type: ReminderRecord["reminderType"],
  start: number,
  end: number,
): Promise<ReminderRecord> {
  const existing = await deps.getReminder(guildId, userId, type);
  const base = existing ?? emptyReminderRecord(guildId, userId, type);
  const updated = { ...base, quietHoursStart: start, quietHoursEnd: end };
  return deps.saveReminder(updated);
}
