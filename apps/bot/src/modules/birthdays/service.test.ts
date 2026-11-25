// §17.2 Birthdays — service tests.
import { describe, it, expect } from "vitest";
import {
  parseBirthday,
  formatBirthday,
  getNextBirthday,
  isBirthdayToday,
  getUpcomingBirthdays,
  validateTimezone,
  filterTimezones,
  validateBirthdayInput,
  createBirthdaySettings,
  defaultBirthdaySettings,
} from "./service.js";

describe("Birthday service", () => {
  // Fixed reference date: 2025-06-15T12:00:00.000Z
  const REF_DATE = new Date("2025-06-15T12:00:00.000Z");

  describe("parseBirthday", () => {
    it("parses valid MM-DD", () => {
      expect(parseBirthday("01-01")).toEqual({ month: 1, day: 1 });
      expect(parseBirthday("12-31")).toEqual({ month: 12, day: 31 });
      expect(parseBirthday("6-5")).toEqual({ month: 6, day: 5 });
    });

    it("rejects invalid month", () => {
      expect(parseBirthday("00-15")).toBeNull();
      expect(parseBirthday("13-15")).toBeNull();
    });

    it("rejects invalid day", () => {
      expect(parseBirthday("06-00")).toBeNull();
      expect(parseBirthday("06-32")).toBeNull();
    });

    it("rejects invalid format", () => {
      expect(parseBirthday("2025-06-15")).toBeNull();
      expect(parseBirthday("June-15")).toBeNull();
      expect(parseBirthday("")).toBeNull();
    });

    it("validates days per month", () => {
      expect(parseBirthday("02-29")).toEqual({ month: 2, day: 29 }); // allowed (no year)
      expect(parseBirthday("02-30")).toBeNull();
      expect(parseBirthday("04-31")).toBeNull();
      expect(parseBirthday("01-31")).toEqual({ month: 1, day: 31 });
    });
  });

  describe("formatBirthday", () => {
    it("zero-pads month and day", () => {
      expect(formatBirthday(1, 1)).toBe("01-01");
      expect(formatBirthday(12, 31)).toBe("12-31");
      expect(formatBirthday(6, 5)).toBe("06-05");
    });
  });

  describe("validateBirthdayInput", () => {
    it("accepts valid month/day", () => {
      expect(validateBirthdayInput({ month: 1, day: 1 })).toEqual({ month: 1, day: 1 });
      expect(validateBirthdayInput({ month: 12, day: 31 })).toEqual({ month: 12, day: 31 });
    });

    it("rejects invalid month", () => {
      expect(validateBirthdayInput({ month: 0, day: 15 })).toBeNull();
      expect(validateBirthdayInput({ month: 13, day: 15 })).toBeNull();
    });

    it("rejects invalid day", () => {
      expect(validateBirthdayInput({ month: 6, day: 0 })).toBeNull();
      expect(validateBirthdayInput({ month: 6, day: 32 })).toBeNull();
    });

    it("validates days per month", () => {
      expect(validateBirthdayInput({ month: 2, day: 29 })).toEqual({ month: 2, day: 29 });
      expect(validateBirthdayInput({ month: 2, day: 30 })).toBeNull();
      expect(validateBirthdayInput({ month: 4, day: 31 })).toBeNull();
    });
  });

  describe("validateTimezone", () => {
    it("accepts valid IANA timezones", () => {
      expect(validateTimezone("America/New_York")).toBe(true);
      expect(validateTimezone("Europe/London")).toBe(true);
      expect(validateTimezone("Asia/Tokyo")).toBe(true);
      expect(validateTimezone("Africa/Abidjan")).toBe(true);
    });

    it("rejects invalid timezones", () => {
      expect(validateTimezone("Invalid/Timezone")).toBe(false);
      expect(validateTimezone("")).toBe(false);
      expect(validateTimezone("GMT")).toBe(false); // Not in IANA list
    });
  });

  describe("filterTimezones", () => {
    it("returns matching timezones", () => {
      const results = filterTimezones("New_York");
      expect(results).toContain("America/New_York");
    });

    it("limits to 25 results", () => {
      const results = filterTimezones("a"); // matches many
      expect(results.length).toBeLessThanOrEqual(25);
    });

    it("returns empty for no matches", () => {
      const results = filterTimezones("xyzinvalid");
      expect(results).toEqual([]);
    });
  });

  describe("getNextBirthday", () => {
    it("returns next birthday this year if not passed", () => {
      // Ref date: 2025-06-15, birthday: 06-20 (June 20)
      const next = getNextBirthday("06-20", "America/New_York", REF_DATE);
      expect(next.getUTCFullYear()).toBe(2025);
      expect(next.getUTCMonth()).toBe(5); // 0-indexed
      expect(next.getUTCDate()).toBe(20);
    });

    it("returns next birthday next year if already passed", () => {
      // Ref date: 2025-06-15, birthday: 06-10 (June 10, already passed)
      const next = getNextBirthday("06-10", "America/New_York", REF_DATE);
      expect(next.getUTCFullYear()).toBe(2026);
      expect(next.getUTCMonth()).toBe(5);
      expect(next.getUTCDate()).toBe(10);
    });

    it("handles timezone differences", () => {
      // User in America/New_York (UTC-4 in summer), birthday 06-15
      // At 12:00 UTC on 06-15, it's 08:00 on 06-15 in New York
      const next = getNextBirthday("06-15", "America/New_York", REF_DATE);
      expect(next.getUTCFullYear()).toBe(2025);
      expect(next.getUTCMonth()).toBe(5);
      expect(next.getUTCDate()).toBe(15);
    });

    it("handles birthday tomorrow in user timezone", () => {
      // Ref date: 2025-06-15T12:00:00Z
      // User in Asia/Tokyo (UTC+9), it's 2025-06-15T21:00 there
      // Birthday 06-16 should be tomorrow
      const next = getNextBirthday("06-16", "Asia/Tokyo", REF_DATE);
      expect(next.getUTCFullYear()).toBe(2025);
      expect(next.getUTCMonth()).toBe(5);
      expect(next.getUTCDate()).toBe(16);
    });
  });

  describe("isBirthdayToday", () => {
    it("returns true when it's the user's birthday in their timezone", () => {
      expect(isBirthdayToday("06-15", "America/New_York", REF_DATE)).toBe(true);
    });

    it("returns false when it's not the birthday", () => {
      expect(isBirthdayToday("06-16", "America/New_York", REF_DATE)).toBe(false);
    });

    it("handles timezone boundaries", () => {
      // At 12:00 UTC on 06-15, it's 21:00 on 06-15 in Tokyo
      expect(isBirthdayToday("06-15", "Asia/Tokyo", REF_DATE)).toBe(true);
      // At 12:00 UTC on 06-15, it's 08:00 on 06-15 in New York
      expect(isBirthdayToday("06-15", "America/New_York", REF_DATE)).toBe(true);
    });

    it("handles midnight boundary in user timezone", () => {
      // 2025-06-15T16:00:00Z = 2025-06-16T01:00:00+09:00 in Tokyo
      const lateRef = new Date("2025-06-15T16:00:00.000Z");
      expect(isBirthdayToday("06-16", "Asia/Tokyo", lateRef)).toBe(true);
      expect(isBirthdayToday("06-15", "Asia/Tokyo", lateRef)).toBe(false);
    });
  });

  describe("getUpcomingBirthdays", () => {
    const members: Array<{ userId: string; birthday: string; timezone: string }> = [
      { userId: "1", birthday: "06-20", timezone: "UTC" },      // 5 days
      { userId: "2", birthday: "06-10", timezone: "UTC" },      // next year (360 days)
      { userId: "3", birthday: "07-01", timezone: "UTC" },      // 16 days
      { userId: "4", birthday: "06-15", timezone: "UTC" },      // today (0 days)
      { userId: "5", birthday: "", timezone: "UTC" },           // no birthday
    ];

    it("returns sorted by days until", () => {
      const results = getUpcomingBirthdays(members, 10, REF_DATE);
      expect(results.map((r) => r.userId)).toEqual(["4", "1", "3", "2"]);
      expect(results[0]?.daysUntil).toBe(0);
      expect(results[1]?.daysUntil).toBe(5);
      expect(results[2]?.daysUntil).toBe(16);
    });

    it("respects limit", () => {
      const results = getUpcomingBirthdays(members, 2, REF_DATE);
      expect(results.length).toBe(2);
    });

    it("skips members without birthday", () => {
      const results = getUpcomingBirthdays(members, 10, REF_DATE);
      expect(results.find((r) => r.userId === "5")).toBeUndefined();
    });
  });

  describe("createBirthdaySettings", () => {
    it("merges partial with defaults", () => {
      const settings = createBirthdaySettings({ enabled: true, channelId: "123" });
      expect(settings.enabled).toBe(true);
      expect(settings.channelId).toBe("123");
      expect(settings.announceEnabled).toBe(true); // default
      expect(settings.coinGiftAmount).toBe(0); // default
    });

    it("returns defaults when empty", () => {
      const settings = createBirthdaySettings({});
      expect(settings).toEqual(defaultBirthdaySettings);
    });
  });
});