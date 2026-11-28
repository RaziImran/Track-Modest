// §18.5 Scheduled & recurring messages — service unit tests (pure, no discord.js).
import { describe, it, expect } from "vitest";
import { parseSchedule, validateCron, getNextCronRun } from "./service.js";

describe("Scheduled Messages Service", () => {
  describe("parseSchedule — relative time", () => {
    it("parses 'in 2h'", () => {
      const result = parseSchedule({ when: "in 2h", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.isRecurring).toBe(false);
      expect(result.runAt).toBeInstanceOf(Date);
      const expected = new Date(Date.now() + 2 * 60 * 60 * 1000);
      expect(Math.abs(result.runAt!.getTime() - expected.getTime())).toBeLessThan(5000);
    });

    it("parses 'in 30m'", () => {
      const result = parseSchedule({ when: "in 30m", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
    });

    it("parses 'in 1d'", () => {
      const result = parseSchedule({ when: "in 1d", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
    });

    it("parses 'in 45 seconds'", () => {
      const result = parseSchedule({ when: "in 45 seconds", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
    });
  });

  describe("parseSchedule — absolute time", () => {
    it("parses 'tomorrow 18:00'", () => {
      const result = parseSchedule({ when: "tomorrow 18:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.isRecurring).toBe(false);
      expect(result.runAt).toBeInstanceOf(Date);
      const expected = new Date();
      expected.setUTCDate(expected.getUTCDate() + 1);
      expected.setUTCHours(18, 0, 0, 0);
      expect(Math.abs(result.runAt!.getTime() - expected.getTime())).toBeLessThan(1000);
    });

    it("parses 'friday 9:00'", () => {
      const result = parseSchedule({ when: "friday 9:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
    });

    it("parses '18:00'", () => {
      const result = parseSchedule({ when: "18:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
    });

    it("parses ISO date '2024-12-25 15:30'", () => {
      const result = parseSchedule({ when: "2024-12-25 15:30", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCFullYear()).toBe(2024);
      expect(result.runAt!.getUTCMonth()).toBe(11);
      expect(result.runAt!.getUTCDate()).toBe(25);
      expect(result.runAt!.getUTCHours()).toBe(15);
      expect(result.runAt!.getUTCMinutes()).toBe(30);
    });

    it("parses US date '12/25/2024 3:30pm'", () => {
      const result = parseSchedule({ when: "12/25/2024 3:30pm", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCFullYear()).toBe(2024);
      expect(result.runAt!.getUTCMonth()).toBe(11);
      expect(result.runAt!.getUTCDate()).toBe(25);
      expect(result.runAt!.getUTCHours()).toBe(15);
      expect(result.runAt!.getUTCMinutes()).toBe(30);
    });

    it("parses 'today 9:00'", () => {
      const result = parseSchedule({ when: "today 9:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCHours()).toBe(9);
    });

    it("parses 'today 9:00am'", () => {
      const result = parseSchedule({ when: "today 9:00am", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCHours()).toBe(9);
    });

    it("parses 'today 9:00pm'", () => {
      const result = parseSchedule({ when: "today 9:00pm", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCHours()).toBe(21);
    });

    it("parses simple time '18:00'", () => {
      const result = parseSchedule({ when: "18:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCHours()).toBe(18);
    });

    it("parses simple time with ampm '6:30pm'", () => {
      const result = parseSchedule({ when: "6:30pm", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.runAt).toBeInstanceOf(Date);
      expect(result.runAt!.getUTCHours()).toBe(18);
      expect(result.runAt!.getUTCMinutes()).toBe(30);
    });
  });

  describe("parseSchedule — recurring", () => {
    it("parses 'every monday 9:00'", () => {
      const result = parseSchedule({ when: "every monday 9:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.isRecurring).toBe(true);
      expect(result.cron).toBe("0 9 * * 1");
    });

    it("parses 'every day 12:00'", () => {
      const result = parseSchedule({ when: "every day 12:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.cron).toBe("0 12 * * *");
    });

    it("parses 'every 5 minutes'", () => {
      const result = parseSchedule({ when: "every 5 minutes", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.cron).toBe("*/5 * * * *");
    });

    it("parses 'every weekday 9:00'", () => {
      const result = parseSchedule({ when: "every weekday 9:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.cron).toBe("0 9 * * 1-5");
    });

    it("parses 'every weekend 10:00'", () => {
      const result = parseSchedule({ when: "every weekend 10:00", timezone: "UTC" });
      expect(result.error).toBeUndefined();
      expect(result.cron).toBe("0 10 * * 0,6");
    });

    it("returns error for unparseable recurring", () => {
      const result = parseSchedule({ when: "every never 9:00", timezone: "UTC" });
      expect(result.error).toBeDefined();
    });
  });

  describe("parseSchedule — errors", () => {
    it("returns error for garbage input", () => {
      const result = parseSchedule({ when: "asdfghjkl", timezone: "UTC" });
      expect(result.error).toBeDefined();
    });

    it("handles empty string", () => {
      const result = parseSchedule({ when: "", timezone: "UTC" });
      expect(result.error).toBeDefined();
    });
  });

  describe("validateCron", () => {
    it("accepts valid cron expressions", () => {
      expect(validateCron("0 9 * * 1")).toBe(true);
      expect(validateCron("*/5 * * * *")).toBe(true);
      expect(validateCron("0 0 1 * *")).toBe(true);
    });

    it("rejects invalid cron expressions", () => {
      expect(validateCron("invalid")).toBe(false);
      expect(validateCron("0 9 * *")).toBe(false);
      expect(validateCron("")).toBe(false);
    });
  });

  describe("getNextCronRun", () => {
    it("returns a future date for valid cron", () => {
      const result = getNextCronRun("0 9 * * 1");
      expect(result).toBeInstanceOf(Date);
      expect(result!.getTime()).toBeGreaterThan(Date.now());
    });

    it("returns null for invalid cron", () => {
      expect(getNextCronRun("invalid")).toBeNull();
    });
  });
});
