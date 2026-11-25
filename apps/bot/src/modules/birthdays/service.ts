// §17.2 Birthdays — pure service layer (no discord.js imports).
import type {
  MemberBirthdayData,
  UpcomingBirthday,
  SetBirthdayInput,
  BirthdaySettings,
} from "./schemas.js";
import { defaultBirthdaySettings } from "./schemas.js";

// Re-export for consumers
export { defaultBirthdaySettings };

// ───────────────────────────── IANA timezone list ─────────────────────────────

// Cache the supported timezones
const IANA_TIMEZONES = new Set<string>(Intl.supportedValuesOf("timeZone"));

/**
 * Validates if a timezone string is a valid IANA timezone.
 */
export function validateTimezone(tz: string): boolean {
  return IANA_TIMEZONES.has(tz);
}

/**
 * Returns all supported IANA timezones (for autocomplete).
 */
export function getAllTimezones(): string[] {
  return Array.from(IANA_TIMEZONES).sort();
}

/**
 * Filters timezones by user input for autocomplete.
 */
export function filterTimezones(input: string): string[] {
  const lower = input.toLowerCase();
  return getAllTimezones().filter((tz) => tz.toLowerCase().includes(lower)).slice(0, 25);
}

// ───────────────────────────── Birthday parsing/formatting ─────────────────────────────

/**
 * Parses a birthday string in MM-DD format.
 * Returns { month, day } or null if invalid.
 */
export function parseBirthday(input: string): { month: number; day: number } | null {
  const match = input.match(/^(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const monthStr = match[1];
  const dayStr = match[2];
  if (!monthStr || !dayStr) return null;
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  // Basic validation (no Feb 29 special handling per spec)
  const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1];
  if (maxDay === undefined || day > maxDay) return null;
  return { month, day };
}

/**
 * Formats month and day as "MM-DD" zero-padded.
 */
export function formatBirthday(month: number, day: number): string {
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Creates a Date for the next occurrence of a birthday in the given timezone.
 */
function getBirthdayInTimezone(month: number, day: number, year: number, timezone: string): Date {
  // Create date in the target timezone at noon to avoid DST edge cases
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  // Convert to the target timezone
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(dt);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const tzYear = Number.parseInt(getPart("year"), 10);
  const tzMonth = Number.parseInt(getPart("month"), 10);
  const tzDay = Number.parseInt(getPart("day"), 10);
  // Return a Date representing that local date at noon UTC
  return new Date(Date.UTC(tzYear, tzMonth - 1, tzDay, 12, 0, 0));
}

/**
 * Computes the next occurrence of a birthday from a given reference date.
 */
export function getNextBirthday(birthday: string, timezone: string, from: Date): Date {
  const parsed = parseBirthday(birthday);
  if (!parsed) throw new Error("Invalid birthday format");
  const { month, day } = parsed;

  // Get the current year in the user's timezone
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(from);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const currentYear = Number.parseInt(getPart("year"), 10);

  // Try this year first
  let candidate = getBirthdayInTimezone(month, day, currentYear, timezone);
  // If the candidate is before 'from' (in UTC), try next year
  if (candidate < from) {
    candidate = getBirthdayInTimezone(month, day, currentYear + 1, timezone);
  }
  return candidate;
}

/**
 * Checks if today (in the user's timezone) is their birthday.
 */
export function isBirthdayToday(birthday: string, timezone: string, at: Date): boolean {
  const parsed = parseBirthday(birthday);
  if (!parsed) return false;
  const { month, day } = parsed;

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(at);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const currentMonth = Number.parseInt(getPart("month"), 10);
  const currentDay = Number.parseInt(getPart("day"), 10);

  return currentMonth === month && currentDay === day;
}

/**
 * Gets upcoming birthdays for a list of members, sorted by next occurrence.
 */
export function getUpcomingBirthdays(
  members: MemberBirthdayData[],
  limit: number,
  from: Date
): UpcomingBirthday[] {
  const results: UpcomingBirthday[] = [];

  for (const member of members) {
    if (!member.birthday) continue;
    const tz = member.timezone ?? "UTC";
    try {
      const next = getNextBirthday(member.birthday, tz, from);
      const daysUntil = Math.ceil((next.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
      results.push({ userId: member.userId, daysUntil, date: next });
    } catch {
      // Skip invalid birthdays
    }
  }

  results.sort((a, b) => a.date.getTime() - b.date.getTime());
  return results.slice(0, limit);
}

/**
 * Validates and normalizes a birthday input (month/day numbers).
 */
export function validateBirthdayInput(input: SetBirthdayInput): { month: number; day: number } | null {
  const { month, day } = input;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1];
  if (maxDay === undefined || day > maxDay) return null;
  return { month, day };
}

/**
 * Creates a birthday settings object with defaults applied.
 */
export function createBirthdaySettings(partial: Partial<BirthdaySettings>): BirthdaySettings {
  return { ...defaultBirthdaySettings, ...partial };
}