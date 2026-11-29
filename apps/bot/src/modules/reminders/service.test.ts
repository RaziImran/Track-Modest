import { describe, it, expect, vi } from "vitest";
import {
  isWithinQuietHours,
  canSendReminder,
  shouldSendReminder,
  toggleReminder,
  setQuietHours,
} from "./service.js";
import { emptyReminderRecord } from "./schemas.js";
import type { ReminderRecord, RemindersServiceDeps } from "./schemas.js";

describe("reminders service", () => {
  describe("isWithinQuietHours", () => {
    it("quiet hours wrap midnight", () => {
      expect(isWithinQuietHours(23, 22, 8)).toBe(true);
      expect(isWithinQuietHours(0, 22, 8)).toBe(true);
      expect(isWithinQuietHours(7, 22, 8)).toBe(true);
      expect(isWithinQuietHours(8, 22, 8)).toBe(false);
      expect(isWithinQuietHours(12, 22, 8)).toBe(false);
      expect(isWithinQuietHours(21, 22, 8)).toBe(false);
    });

    it("quiet hours do not wrap when start < end", () => {
      expect(isWithinQuietHours(10, 9, 17)).toBe(true);
      expect(isWithinQuietHours(8, 9, 17)).toBe(false);
      expect(isWithinQuietHours(17, 9, 17)).toBe(false);
    });

    it("quiet hours always allow when start === end", () => {
      expect(isWithinQuietHours(0, 0, 0)).toBe(false);
      expect(isWithinQuietHours(12, 0, 0)).toBe(false);
    });
  });

  describe("canSendReminder", () => {
    it("false when record is null", () => {
      expect(canSendReminder(null, new Date())).toBe(false);
    });

    it("false when disabled", () => {
      const r = emptyReminderRecord("g", "u", "daily_reward");
      expect(canSendReminder(r, new Date("2026-01-01T12:00:00Z"))).toBe(false);
    });

    it("false when in quiet hours", () => {
      const r = { ...emptyReminderRecord("g", "u", "daily_reward"), enabled: true };
      // 23:00 UTC is within 22:00-08:00
      expect(canSendReminder(r, new Date("2026-01-01T23:00:00Z"))).toBe(false);
      // 07:00 UTC is within 22:00-08:00
      expect(canSendReminder(r, new Date("2026-01-01T07:00:00Z"))).toBe(false);
    });

    it("true when enabled and outside quiet hours", () => {
      const r = { ...emptyReminderRecord("g", "u", "daily_reward"), enabled: true };
      expect(canSendReminder(r, new Date("2026-01-01T12:00:00Z"))).toBe(true);
    });

    it("false when already reminded today", () => {
      const r = {
        ...emptyReminderRecord("g", "u", "daily_reward"),
        enabled: true,
        lastReminderDate: new Date("2026-01-01T10:00:00Z"),
      };
      expect(canSendReminder(r, new Date("2026-01-01T12:00:00Z"))).toBe(false);
    });

    it("true when reminded on a previous day", () => {
      const r = {
        ...emptyReminderRecord("g", "u", "daily_reward"),
        enabled: true,
        lastReminderDate: new Date("2026-01-01T10:00:00Z"),
      };
      expect(canSendReminder(r, new Date("2026-01-02T12:00:00Z"))).toBe(true);
    });
  });

  describe("shouldSendReminder", () => {
    it("is alias for canSendReminder", () => {
      expect(shouldSendReminder(null, new Date())).toBe(false);
      const r = { ...emptyReminderRecord("g", "u", "daily_reward"), enabled: true };
      expect(shouldSendReminder(r, new Date("2026-01-01T12:00:00Z"))).toBe(true);
    });
  });

  describe("toggleReminder", () => {
    it("enables a new reminder", async () => {
      const deps: RemindersServiceDeps = {
        getReminder: vi.fn().mockResolvedValue(null),
        saveReminder: vi.fn().mockImplementation((r) => Promise.resolve(r)),
      };
      const result = await toggleReminder(deps, "g1", "u1", "daily_reward", true);
      expect(result.enabled).toBe(true);
      expect(deps.saveReminder).toHaveBeenCalledWith(
        expect.objectContaining({ guildId: "g1", userId: "u1", reminderType: "daily_reward", enabled: true }),
      );
    });

    it("disables an existing reminder", async () => {
      const existing: ReminderRecord = emptyReminderRecord("g1", "u1", "streak_ending");
      existing.enabled = true;
      const deps: RemindersServiceDeps = {
        getReminder: vi.fn().mockResolvedValue(existing),
        saveReminder: vi.fn().mockImplementation((r) => Promise.resolve(r)),
      };
      const result = await toggleReminder(deps, "g1", "u1", "streak_ending", false);
      expect(result.enabled).toBe(false);
    });
  });

  describe("setQuietHours", () => {
    it("sets quiet hours on a new reminder", async () => {
      const deps: RemindersServiceDeps = {
        getReminder: vi.fn().mockResolvedValue(null),
        saveReminder: vi.fn().mockImplementation((r) => Promise.resolve(r)),
      };
      const result = await setQuietHours(deps, "g1", "u1", "crops_ready", 20, 7);
      expect(result.quietHoursStart).toBe(20);
      expect(result.quietHoursEnd).toBe(7);
      expect(deps.saveReminder).toHaveBeenCalledWith(
        expect.objectContaining({ quietHoursStart: 20, quietHoursEnd: 7 }),
      );
    });

    it("updates quiet hours on an existing reminder", async () => {
      const existing: ReminderRecord = emptyReminderRecord("g1", "u1", "crops_ready");
      existing.quietHoursStart = 22;
      existing.quietHoursEnd = 8;
      const deps: RemindersServiceDeps = {
        getReminder: vi.fn().mockResolvedValue(existing),
        saveReminder: vi.fn().mockImplementation((r) => Promise.resolve(r)),
      };
      const result = await setQuietHours(deps, "g1", "u1", "crops_ready", 20, 7);
      expect(result.quietHoursStart).toBe(20);
      expect(result.quietHoursEnd).toBe(7);
    });
  });
});
