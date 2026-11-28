// §18.5 Scheduled & recurring messages — pure service layer (no discord.js imports).
import type { ParsedSchedule, ScheduleParseInput } from "./schemas.js";

/**
 * Parse a natural language schedule string into a cron expression or runAt time.
 * Supports:
 * - "in 2h", "in 30m", "in 1d" — relative time (one-off)
 * - "tomorrow 18:00", "friday 9:00" — absolute time (one-off)
 * - "every monday 9:00", "every day 12:00", "every 5 minutes" — recurring (cron)
 */
export function parseSchedule(input: ScheduleParseInput): ParsedSchedule {
  const { when, timezone } = input;
  const normalized = when.trim().toLowerCase();

  // Handle "every ..." patterns for recurring schedules
  if (normalized.startsWith("every ")) {
    return parseRecurring(normalized.slice(6), timezone);
  }

  // Handle relative time: "in 2h", "in 30m", "in 1d", etc.
  const relativeMatch = normalized.match(/^in\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/);
  if (relativeMatch) {
    const value = parseInt(relativeMatch[1]!, 10);
    const unit = relativeMatch[2]!;
    const now = new Date();
    let ms = 0;
    switch (unit[0]) {
      case "s":
        ms = value * 1000;
        break;
      case "m":
        ms = value * 60 * 1000;
        break;
      case "h":
        ms = value * 60 * 60 * 1000;
        break;
      case "d":
        ms = value * 24 * 60 * 60 * 1000;
        break;
    }
    const runAt = new Date(now.getTime() + ms);
    return { runAt, timezone, isRecurring: false };
  }

  // Handle absolute time with optional day: "tomorrow 18:00", "friday 9:00", "18:00", "2024-12-25 15:30"
  return parseAbsoluteTime(normalized, timezone);
}

/**
 * Parse recurring "every ..." patterns into cron expressions.
 * Examples:
 * - "every monday 9:00" -> "0 9 * * 1"
 * - "every day 12:00" -> "0 12 * * *"
 * - "every 5 minutes" -> cron every-5-minutes
 * - "every hour" -> "0 * * * *"
 * - "every weekday 9:00" -> "0 9 * * 1-5"
 * - "every weekend 10:00" -> "0 10 * * 0,6"
 */
function parseRecurring(expr: string, timezone: string): ParsedSchedule {
  const trimmed = expr.trim();

  // "every X minutes/hours/days"
  const intervalMatch = trimmed.match(/^(\d+)\s*(minute|minutes|hour|hours|day|days)$/);
  if (intervalMatch) {
    const value = parseInt(intervalMatch[1]!, 10);
    const unit = intervalMatch[2]!;
    let cron = "";
    switch (unit[0]) {
      case "m":
        cron = `*/${value} * * * *`;
        break;
      case "h":
        cron = `0 */${value} * * *`;
        break;
      case "d":
        cron = `0 0 */${value} * *`;
        break;
    }
    return { cron, timezone, isRecurring: true };
  }

  // "every hour" / "every day" / "every week" / "every month"
  if (trimmed === "hour") {
    return { cron: "0 * * * *", timezone, isRecurring: true };
  }
  if (trimmed === "day") {
    return { cron: "0 0 * * *", timezone, isRecurring: true };
  }
  if (trimmed === "week") {
    return { cron: "0 0 * * 0", timezone, isRecurring: true };
  }
  if (trimmed === "month") {
    return { cron: "0 0 1 * *", timezone, isRecurring: true };
  }

  // "every day 12:00" — daily recurring at a specific time
  const dailyTimeMatch = trimmed.match(/^day\s+(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/);
  if (dailyTimeMatch) {
    let hour = parseInt(dailyTimeMatch[1]!, 10);
    const minute = parseInt(dailyTimeMatch[2]!, 10);
    const ampm = dailyTimeMatch[3]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { cron: `${minute} ${hour} * * *`, timezone, isRecurring: true };
    }
  }

  // "every monday 9:00", "every friday 18:30", etc.
  const dayTimeMatch = trimmed.match(
    /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekday|weekend)\s+(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/
  );
  if (dayTimeMatch) {
    const dayStr = dayTimeMatch[1]!;
    let hour = parseInt(dayTimeMatch[2]!, 10);
    const minute = parseInt(dayTimeMatch[3]!, 10);
    const ampm = dayTimeMatch[4]?.toLowerCase();

    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;

    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return { timezone, isRecurring: true, error: "Invalid time" };
    }

    let dayCron = "";
    switch (dayStr) {
      case "monday":
        dayCron = "1";
        break;
      case "tuesday":
        dayCron = "2";
        break;
      case "wednesday":
        dayCron = "3";
        break;
      case "thursday":
        dayCron = "4";
        break;
      case "friday":
        dayCron = "5";
        break;
      case "saturday":
        dayCron = "6";
        break;
      case "sunday":
        dayCron = "0";
        break;
      case "weekday":
        dayCron = "1-5";
        break;
      case "weekend":
        dayCron = "0,6";
        break;
    }

    return { cron: `${minute} ${hour} * * ${dayCron}`, timezone, isRecurring: true };
  }

  // "every <cron>" — pass through if it looks like a cron expression (5 or 6 fields)
  const cronFields = trimmed.split(/\s+/);
  if (cronFields.length >= 5 && cronFields.length <= 6) {
    // Basic validation: all fields should be valid cron patterns
    const valid = cronFields.every((f) => /^[\d*/,?-]+$/.test(f));
    if (valid) {
      return { cron: trimmed, timezone, isRecurring: true };
    }
  }

  return { timezone, isRecurring: true, error: `Could not parse recurring schedule: ${expr}` };
}

/**
 * Parse absolute time expressions for one-off schedules.
 * Examples:
 * - "18:00" (today or tomorrow if past)
 * - "tomorrow 18:00"
 * - "friday 9:00"
 * - "2024-12-25 15:30"
 * - "12/25/2024 3:30pm"
 */
function parseAbsoluteTime(expr: string, timezone: string): ParsedSchedule {
  const now = new Date();
  const trimmed = expr.trim();

  // ISO-like date: "2024-12-25 15:30" or "2024-12-25T15:30"
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{1,2}):(\d{2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1]!, 10);
    const month = parseInt(isoMatch[1]!.split("-")[1]!, 10) - 1;
    const day = parseInt(isoMatch[1]!.split("-")[2]!, 10);
    const hour = parseInt(isoMatch[2]!, 10);
    const minute = parseInt(isoMatch[3]!, 10);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const runAt = new Date(Date.UTC(year, month, day, hour, minute));
      return { runAt, timezone, isRecurring: false };
    }
  }

  // US date: "12/25/2024 3:30pm"
  const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (usMatch) {
    const month = parseInt(usMatch[1]!, 10) - 1;
    const day = parseInt(usMatch[2]!, 10);
    const year = parseInt(usMatch[3]!, 10);
    let hour = parseInt(usMatch[4]!, 10);
    const minute = parseInt(usMatch[5]!, 10);
    const ampm = usMatch[6]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31 && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const runAt = new Date(Date.UTC(year, month, day, hour, minute));
      return { runAt, timezone, isRecurring: false };
    }
  }

  // "tomorrow HH:MM" or "tomorrow HH:MMam/pm"
  const tomorrowMatch = trimmed.match(/^tomorrow\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/);
  if (tomorrowMatch) {
    let hour = parseInt(tomorrowMatch[1]!, 10);
    const minute = parseInt(tomorrowMatch[2]!, 10);
    const ampm = tomorrowMatch[3]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const tomorrow = new Date(now);
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      tomorrow.setUTCHours(hour, minute, 0, 0);
      return { runAt: tomorrow, timezone, isRecurring: false };
    }
  }

  // "today HH:MM" or "today HH:MMam/pm"
  const todayMatch = trimmed.match(/^today\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/);
  if (todayMatch) {
    let hour = parseInt(todayMatch[1]!, 10);
    const minute = parseInt(todayMatch[2]!, 10);
    const ampm = todayMatch[3]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const today = new Date(now);
      today.setUTCHours(hour, minute, 0, 0);
      // If time has passed, schedule for tomorrow
      if (today <= now) {
        today.setUTCDate(today.getUTCDate() + 1);
      }
      return { runAt: today, timezone, isRecurring: false };
    }
  }

  // Day of week: "monday 9:00", "friday 18:30pm"
  const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const dayMatch = trimmed.match(/^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(\d{1,2}):(\d{2})\s*(am|pm)?$/);
  if (dayMatch) {
    const targetDay = dayNames.indexOf(dayMatch[1]!);
    let hour = parseInt(dayMatch[2]!, 10);
    const minute = parseInt(dayMatch[3]!, 10);
    const ampm = dayMatch[4]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (targetDay >= 0 && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const runAt = new Date(now);
      const currentDay = runAt.getUTCDay();
      let daysUntil = targetDay - currentDay;
      if (daysUntil <= 0) daysUntil += 7; // Next week if today or past
      runAt.setUTCDate(runAt.getUTCDate() + daysUntil);
      runAt.setUTCHours(hour, minute, 0, 0);
      return { runAt, timezone, isRecurring: false };
    }
  }

  // Simple time: "18:00" or "6:30pm" (assume today or tomorrow if past)
  const timeMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/);
  if (timeMatch) {
    let hour = parseInt(timeMatch[1]!, 10);
    const minute = parseInt(timeMatch[2]!, 10);
    const ampm = timeMatch[3]?.toLowerCase();
    if (ampm === "pm" && hour < 12) hour += 12;
    if (ampm === "am" && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const runAt = new Date(now);
      runAt.setUTCHours(hour, minute, 0, 0);
      if (runAt <= now) {
        runAt.setUTCDate(runAt.getUTCDate() + 1);
      }
      return { runAt, timezone, isRecurring: false };
    }
  }

  return { timezone, isRecurring: false, error: `Could not parse schedule: ${expr}` };
}

/**
 * Validate a cron expression (basic validation).
 * Returns true if the cron expression has valid syntax.
 */
export function validateCron(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  if (fields.length < 5 || fields.length > 6) return false;
  // Each field should contain only valid cron characters
  return fields.every((f) => /^[\d*/,?-L#W]+$/.test(f));
}

/**
 * Get the next run time for a cron expression (simplified).
 * Returns a Date for the next execution, or null if invalid.
 */
export function getNextCronRun(cron: string, from: Date = new Date()): Date | null {
  if (!validateCron(cron)) return null;
  // This is a simplified implementation. For production, use a proper cron parser like croner.
  // We just return the next minute for now as a placeholder.
  const next = new Date(from);
  next.setUTCMinutes(next.getUTCMinutes() + 1, 0, 0);
  return next;
}