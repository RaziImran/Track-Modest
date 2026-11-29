// §40.4 Streaks — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import type { StreakRecord, StreaksServiceDeps } from "./schemas.js";
import { emptyStreakRecord } from "./schemas.js";
import {
  MAX_FREEZES,
  FREEZE_REFILL_DAYS,
  REPAIR_QUESTS_REQUIRED,
  addFreeze,
  applyFreeze,
  claimDailyStreak,
  computeFreezeGrant,
  daysBetween,
  getStreak,
  getStreakStatus,
  isSameUtcDay,
  repairStreak,
  startOfUtcDay,
} from "./service.js";

const DAY = 24 * 60 * 60 * 1000;
const base = new Date("2026-11-10T12:00:00.000Z");
const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * DAY);

/** In-memory deps seeded with a single record per (type). */
const makeDeps = (seed: StreakRecord | null = null): StreaksServiceDeps => {
  let stored = seed;
  return {
    getStreak: vi.fn(async () => stored),
    saveStreak: vi.fn(async (r: StreakRecord) => {
      stored = r;
      return r;
    }),
  };
};

describe("Streaks Service (§40.4) — date helpers", () => {
  it("startOfUtcDay truncates to midnight UTC", () => {
    expect(startOfUtcDay(new Date("2026-11-10T23:59:59.000Z"))).toBe(
      Date.UTC(2026, 10, 10),
    );
  });

  it("isSameUtcDay compares calendar days", () => {
    expect(isSameUtcDay(base, addDays(base, 0))).toBe(true);
    expect(isSameUtcDay(base, new Date("2026-11-10T23:00:00.000Z"))).toBe(true);
    expect(isSameUtcDay(base, addDays(base, 1))).toBe(false);
  });

  it("daysBetween counts whole-day distance and floors at 0", () => {
    expect(daysBetween(base, base)).toBe(0);
    expect(daysBetween(base, addDays(base, 1))).toBe(1);
    expect(daysBetween(base, addDays(base, 3))).toBe(3);
    expect(daysBetween(addDays(base, 2), base)).toBe(0);
  });
});

describe("Streaks Service (§40.4) — freeze granting", () => {
  it("grants the first freeze when none was ever granted", () => {
    const r = computeFreezeGrant(null, 0, base);
    expect(r.granted).toBe(true);
    expect(r.freezes).toBe(1);
    expect(r.freezeLastGranted).toBe(base);
  });

  it("does not grant again before the refill window", () => {
    const r = computeFreezeGrant(base, 1, addDays(base, FREEZE_REFILL_DAYS - 1));
    expect(r.granted).toBe(false);
    expect(r.freezes).toBe(1);
  });

  it("grants again once the refill window elapses", () => {
    const r = computeFreezeGrant(base, 1, addDays(base, FREEZE_REFILL_DAYS));
    expect(r.granted).toBe(true);
    expect(r.freezes).toBe(2);
  });

  it("never exceeds MAX_FREEZES", () => {
    const r = computeFreezeGrant(base, MAX_FREEZES, addDays(base, 30));
    expect(r.granted).toBe(false);
    expect(r.freezes).toBe(MAX_FREEZES);
  });

  it("addFreeze caps at MAX_FREEZES", () => {
    expect(addFreeze(0)).toBe(1);
    expect(addFreeze(MAX_FREEZES)).toBe(MAX_FREEZES);
    expect(addFreeze(MAX_FREEZES - 1)).toBe(MAX_FREEZES);
  });
});

describe("Streaks Service (§40.4) — getStreak", () => {
  it("returns an empty record when none exists", async () => {
    const deps = makeDeps(null);
    const rec = await getStreak(deps, "g1", "u1", "daily");
    expect(rec.dailyStreak).toBe(0);
    expect(rec.lastClaimDate).toBeNull();
    expect(rec.freezes).toBe(0);
  });

  it("returns the stored record", async () => {
    const seed = { ...emptyStreakRecord("g1", "u1", "daily"), dailyStreak: 5 };
    const deps = makeDeps(seed);
    const rec = await getStreak(deps, "g1", "u1", "daily");
    expect(rec.dailyStreak).toBe(5);
  });
});

describe("Streaks Service (§40.4) — claimDailyStreak", () => {
  it("starts a streak at 1 on first claim and grants a freeze", async () => {
    const deps = makeDeps(null);
    const r = await claimDailyStreak(deps, "g1", "u1", base);
    expect(r.status).toBe("claimed");
    expect(r.streak).toBe(1);
    expect(r.freezeGranted).toBe(true);
    expect(r.freezes).toBe(1);
  });

  it("is idempotent within the same UTC day", async () => {
    const deps = makeDeps(null);
    await claimDailyStreak(deps, "g1", "u1", base);
    const r = await claimDailyStreak(deps, "g1", "u1", new Date("2026-11-10T20:00:00.000Z"));
    expect(r.status).toBe("already");
    expect(r.streak).toBe(1);
    expect(deps.saveStreak).toHaveBeenCalledTimes(1);
  });

  it("increments on a consecutive day", async () => {
    const deps = makeDeps(null);
    await claimDailyStreak(deps, "g1", "u1", base);
    const r = await claimDailyStreak(deps, "g1", "u1", addDays(base, 1));
    expect(r.status).toBe("claimed");
    expect(r.streak).toBe(2);
  });

  it("spends a freeze to bridge a single missed day", async () => {
    const seed = {
      ...emptyStreakRecord("g1", "u1", "daily"),
      dailyStreak: 4,
      lastClaimDate: base,
      freezes: 1,
      freezeLastGranted: base,
    };
    const deps = makeDeps(seed);
    const r = await claimDailyStreak(deps, "g1", "u1", addDays(base, 2));
    expect(r.status).toBe("frozen");
    expect(r.streak).toBe(5);
    expect(r.freezes).toBe(0);
  });

  it("resets to 1 when a day is missed with no freeze", async () => {
    const seed = {
      ...emptyStreakRecord("g1", "u1", "daily"),
      dailyStreak: 7,
      lastClaimDate: base,
      freezes: 0,
      freezeLastGranted: base,
    };
    const deps = makeDeps(seed);
    const r = await claimDailyStreak(deps, "g1", "u1", addDays(base, 2));
    expect(r.status).toBe("claimed");
    expect(r.streak).toBe(1);
  });

  it("resets to 1 after a long gap", async () => {
    const seed = {
      ...emptyStreakRecord("g1", "u1", "daily"),
      dailyStreak: 9,
      lastClaimDate: base,
      freezes: 2,
      freezeLastGranted: base,
    };
    const deps = makeDeps(seed);
    const r = await claimDailyStreak(deps, "g1", "u1", addDays(base, 5));
    expect(r.streak).toBe(1);
    expect(r.freezes).toBe(2); // untouched, gap too large to consume
  });
});

describe("Streaks Service (§40.4) — applyFreeze", () => {
  it("adds a freeze and persists it", async () => {
    const deps = makeDeps(emptyStreakRecord("g1", "u1", "daily"));
    const freezes = await applyFreeze(deps, "g1", "u1");
    expect(freezes).toBe(1);
    expect(deps.saveStreak).toHaveBeenCalledTimes(1);
  });

  it("caps at MAX_FREEZES and skips persistence at cap", async () => {
    const seed = { ...emptyStreakRecord("g1", "u1", "daily"), freezes: MAX_FREEZES };
    const deps = makeDeps(seed);
    const freezes = await applyFreeze(deps, "g1", "u1");
    expect(freezes).toBe(MAX_FREEZES);
    expect(deps.saveStreak).not.toHaveBeenCalled();
  });
});

describe("Streaks Service (§40.4) — repairStreak", () => {
  const brokenAt = base;
  const now = addDays(base, 0); // same instant, within window

  it("repairs when within 24h and enough quests were done", async () => {
    const seed = { ...emptyStreakRecord("g1", "u1", "quest"), questStreak: 0 };
    const deps = makeDeps(seed);
    const r = await repairStreak(deps, "g1", "u1", "quest", 6, REPAIR_QUESTS_REQUIRED, brokenAt, now);
    expect(r.repaired).toBe(true);
    expect(r.streak).toBe(6);
  });

  it("refuses when the 24h window has passed", async () => {
    const deps = makeDeps(emptyStreakRecord("g1", "u1", "quest"));
    const late = new Date(brokenAt.getTime() + 25 * 60 * 60 * 1000);
    const r = await repairStreak(deps, "g1", "u1", "quest", 6, 5, brokenAt, late);
    expect(r.repaired).toBe(false);
    expect(r.reason).toBe("too_late");
  });

  it("refuses when fewer than 3 quests were completed", async () => {
    const deps = makeDeps(emptyStreakRecord("g1", "u1", "quest"));
    const r = await repairStreak(deps, "g1", "u1", "quest", 6, REPAIR_QUESTS_REQUIRED - 1, brokenAt, now);
    expect(r.repaired).toBe(false);
    expect(r.reason).toBe("not_enough_quests");
  });

  it("allows repair exactly at the 24h boundary", async () => {
    const deps = makeDeps(emptyStreakRecord("g1", "u1", "quest"));
    const boundary = new Date(brokenAt.getTime() + 24 * 60 * 60 * 1000);
    const r = await repairStreak(deps, "g1", "u1", "quest", 3, 3, brokenAt, boundary);
    expect(r.repaired).toBe(true);
    expect(r.streak).toBe(3);
  });
});

describe("Streaks Service (§40.4) — getStreakStatus", () => {
  it("reports all three streak types and freeze state", async () => {
    const seed: StreakRecord = {
      ...emptyStreakRecord("g1", "u1", "daily"),
      dailyStreak: 3,
      novaStreak: 2,
      questStreak: 1,
      lastClaimDate: base,
      freezes: 1,
      freezeLastGranted: base,
    };
    const deps = makeDeps(seed);
    const status = await getStreakStatus(deps, "g1", "u1", base);
    expect(status.entries).toHaveLength(3);
    const byType = Object.fromEntries(status.entries.map((e) => [e.type, e]));
    expect(byType["daily"]!.streak).toBe(3);
    expect(byType["daily"]!.active).toBe(true);
    expect(byType["nova"]!.streak).toBe(2);
    expect(byType["nova"]!.active).toBe(false);
    expect(byType["quest"]!.streak).toBe(1);
    expect(status.freezes).toBe(1);
    expect(status.freezeNextEligible).toBeInstanceOf(Date);
  });

  it("returns no next-freeze date when at the cap", async () => {
    const seed = { ...emptyStreakRecord("g1", "u1", "daily"), freezes: MAX_FREEZES };
    const deps = makeDeps(seed);
    const status = await getStreakStatus(deps, "g1", "u1", base);
    expect(status.freezeNextEligible).toBeNull();
  });

  it("marks a streak inactive after more than a day", async () => {
    const seed = { ...emptyStreakRecord("g1", "u1", "daily"), dailyStreak: 4, lastClaimDate: base };
    const deps = makeDeps(seed);
    const status = await getStreakStatus(deps, "g1", "u1", addDays(base, 3));
    expect(status.entries.find((e) => e.type === "daily")!.active).toBe(false);
  });
});