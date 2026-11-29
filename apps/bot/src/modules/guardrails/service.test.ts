// §40.7 Guardrails — pure service layer tests.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GuardrailSettings, GuardrailsServiceDeps } from "./schemas.js";
import { BREAK_REMINDER_THRESHOLD_MS, emptyGuardrailSettings } from "./schemas.js";
import {
  getGuardrailSettings,
  isVisibleOnLeaderboards,
  setBreakReminder,
  setDropOdds,
  setLeaderboardOptOut,
  setPrivacyOptOut,
  shouldShowBreakReminder,
  shouldShowDropOdds,
  updateGuardrailSettings,
} from "./service.js";

const makeSettings = (overrides: Partial<GuardrailSettings> = {}): GuardrailSettings => ({
  guildId: "g1",
  userId: "u1",
  showDropOdds: true,
  breakReminderEnabled: true,
  leaderboardOptOut: false,
  privacyOptOut: false,
  ...overrides,
});

const makeDeps = (overrides: Partial<GuardrailsServiceDeps> = {}): GuardrailsServiceDeps => ({
  getSettings: vi.fn().mockResolvedValue(null),
  saveSettings: vi.fn().mockImplementation((s: GuardrailSettings) => Promise.resolve(s)),
  ...overrides,
});

describe("Guardrails Service (§40.7)", () => {
  let deps: GuardrailsServiceDeps;

  beforeEach(() => {
    deps = makeDeps();
  });

  describe("emptyGuardrailSettings", () => {
    it("defaults to all protections on and no opt-outs", () => {
      const s = emptyGuardrailSettings("g1", "u1");
      expect(s).toEqual({
        guildId: "g1",
        userId: "u1",
        showDropOdds: true,
        breakReminderEnabled: true,
        leaderboardOptOut: false,
        privacyOptOut: false,
      });
    });
  });

  describe("getGuardrailSettings", () => {
    it("returns defaults when no row exists", async () => {
      deps.getSettings = vi.fn().mockResolvedValue(null);
      const s = await getGuardrailSettings(deps, "g1", "u1");
      expect(s.showDropOdds).toBe(true);
      expect(s.breakReminderEnabled).toBe(true);
      expect(s.guildId).toBe("g1");
      expect(s.userId).toBe("u1");
    });

    it("returns the stored row when present", async () => {
      const stored = makeSettings({ showDropOdds: false });
      deps.getSettings = vi.fn().mockResolvedValue(stored);
      const s = await getGuardrailSettings(deps, "g1", "u1");
      expect(s.showDropOdds).toBe(false);
    });
  });

  describe("setDropOdds", () => {
    it("persists showDropOdds true", async () => {
      const s = await setDropOdds(deps, "g1", "u1", true);
      expect(s.showDropOdds).toBe(true);
      expect(deps.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("persists showDropOdds false", async () => {
      const s = await setDropOdds(deps, "g1", "u1", false);
      expect(s.showDropOdds).toBe(false);
    });

    it("merges onto existing settings", async () => {
      deps.getSettings = vi.fn().mockResolvedValue(makeSettings({ breakReminderEnabled: false }));
      const s = await setDropOdds(deps, "g1", "u1", false);
      expect(s.showDropOdds).toBe(false);
      expect(s.breakReminderEnabled).toBe(false);
    });
  });

  describe("setBreakReminder", () => {
    it("enables the break reminder", async () => {
      const s = await setBreakReminder(deps, "g1", "u1", true);
      expect(s.breakReminderEnabled).toBe(true);
    });

    it("disables the break reminder", async () => {
      const s = await setBreakReminder(deps, "g1", "u1", false);
      expect(s.breakReminderEnabled).toBe(false);
    });
  });

  describe("setLeaderboardOptOut", () => {
    it("opts out of leaderboards", async () => {
      const s = await setLeaderboardOptOut(deps, "g1", "u1", true);
      expect(s.leaderboardOptOut).toBe(true);
    });

    it("opts back in", async () => {
      deps.getSettings = vi.fn().mockResolvedValue(makeSettings({ leaderboardOptOut: true }));
      const s = await setLeaderboardOptOut(deps, "g1", "u1", false);
      expect(s.leaderboardOptOut).toBe(false);
    });
  });

  describe("setPrivacyOptOut", () => {
    it("opts out of engagement DMs", async () => {
      const s = await setPrivacyOptOut(deps, "g1", "u1", true);
      expect(s.privacyOptOut).toBe(true);
    });
  });

  describe("updateGuardrailSettings", () => {
    it("applies a partial patch", async () => {
      const s = await updateGuardrailSettings(deps, "g1", "u1", {
        showDropOdds: false,
        privacyOptOut: true,
      });
      expect(s.showDropOdds).toBe(false);
      expect(s.privacyOptOut).toBe(true);
      expect(s.breakReminderEnabled).toBe(true);
    });
  });

  describe("shouldShowDropOdds", () => {
    it("is true when showDropOdds is on", () => {
      expect(shouldShowDropOdds(makeSettings({ showDropOdds: true }))).toBe(true);
    });

    it("is false when showDropOdds is off", () => {
      expect(shouldShowDropOdds(makeSettings({ showDropOdds: false }))).toBe(false);
    });
  });

  describe("isVisibleOnLeaderboards", () => {
    it("is true when not opted out", () => {
      expect(isVisibleOnLeaderboards(makeSettings({ leaderboardOptOut: false }))).toBe(true);
    });

    it("is false when opted out", () => {
      expect(isVisibleOnLeaderboards(makeSettings({ leaderboardOptOut: true }))).toBe(false);
    });
  });

  describe("shouldShowBreakReminder", () => {
    it("returns false below the 2-hour threshold", () => {
      expect(shouldShowBreakReminder(makeSettings(), BREAK_REMINDER_THRESHOLD_MS - 1)).toBe(false);
    });

    it("returns true at exactly the 2-hour threshold", () => {
      expect(shouldShowBreakReminder(makeSettings(), BREAK_REMINDER_THRESHOLD_MS)).toBe(true);
    });

    it("returns true past the threshold", () => {
      expect(shouldShowBreakReminder(makeSettings(), BREAK_REMINDER_THRESHOLD_MS * 2)).toBe(true);
    });

    it("returns false when the reminder is disabled even past the threshold", () => {
      const settings = makeSettings({ breakReminderEnabled: false });
      expect(shouldShowBreakReminder(settings, BREAK_REMINDER_THRESHOLD_MS * 2)).toBe(false);
    });

    it("returns false for zero playtime", () => {
      expect(shouldShowBreakReminder(makeSettings(), 0)).toBe(false);
    });
  });
});