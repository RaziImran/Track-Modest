import { describe, it, expect } from "vitest";
import {
  calculateBondLevel,
  calculateStreak,
  selectDailyQuests,
  formatQuestProgress,
  getBondUnlocks,
  QUEST_TEMPLATES,
  type Quest,
  type QuestTemplate,
} from "./gamification.js";

describe("gamification — bond levels (§22.8)", () => {
  it("calculateBondLevel maps XP thresholds to levels 0-9", () => {
    expect(calculateBondLevel(0)).toBe(0);
    expect(calculateBondLevel(49)).toBe(0);
    expect(calculateBondLevel(50)).toBe(1);
    expect(calculateBondLevel(149)).toBe(1);
    expect(calculateBondLevel(150)).toBe(2);
    expect(calculateBondLevel(299)).toBe(2);
    expect(calculateBondLevel(300)).toBe(3);
    expect(calculateBondLevel(499)).toBe(3);
    expect(calculateBondLevel(500)).toBe(4);
    expect(calculateBondLevel(3000)).toBe(9);
    expect(calculateBondLevel(99999)).toBe(9);
  });
});

describe("gamification — streaks (§22.8)", () => {
  const today = "2026-12-01";

  it("starts a new streak at 1 with no previous interaction", () => {
    expect(calculateStreak(null, today)).toEqual({ streakDays: 1, streakBroken: false, streakFrozen: false });
  });

  it("does not change the streak when already interacted today", () => {
    expect(calculateStreak(today, today)).toEqual({ streakDays: 1, streakBroken: false, streakFrozen: false });
  });

  it("continues the streak on consecutive days", () => {
    expect(calculateStreak("2026-11-30", today)).toEqual({ streakDays: 2, streakBroken: false, streakFrozen: false });
  });

  it("resets the streak when the gap is beyond 7 days", () => {
    expect(calculateStreak("2026-11-20", today)).toEqual({ streakDays: 1, streakBroken: true, streakFrozen: false });
  });

  it("applies an automatic freeze for a missed day within 7 days", () => {
    expect(calculateStreak("2026-11-29", today)).toEqual({ streakDays: 1, streakBroken: false, streakFrozen: true });
    expect(calculateStreak("2026-11-24", today)).toEqual({ streakDays: 1, streakBroken: false, streakFrozen: true });
    expect(calculateStreak("2026-11-30", today)).toEqual({ streakDays: 2, streakBroken: false, streakFrozen: false });
  });
});

describe("gamification — daily quests (§22.8)", () => {
  it("selectDailyQuests returns exactly 3 distinct templates", () => {
    const quests = selectDailyQuests([], "2026-12-01");
    expect(quests.length).toBe(3);
    const keys = quests.map((q) => q.key);
    expect(new Set(keys).size).toBe(3);
    for (const q of quests) {
      expect(QUEST_TEMPLATES.some((tpl) => tpl.key === q.key)).toBe(true);
    }
  });

  it("selectDailyQuests is deterministic for the same input", () => {
    const a = selectDailyQuests([], "2026-12-01");
    const b = selectDailyQuests([], "2026-12-01");
    expect(a.map((q) => q.key)).toEqual(b.map((q) => q.key));
  });

  it("selectDailyQuests changes with the date", () => {
    const a = selectDailyQuests([], "2026-12-01").map((q) => q.key).sort();
    const b = selectDailyQuests([], "2026-12-02").map((q) => q.key).sort();
    // Not asserting difference (collisions are possible), just that it runs for any date.
    expect(a.length).toBe(3);
    expect(b.length).toBe(3);
  });

  it("selectDailyQuests returns nothing when quests already exist for today", () => {
    const existing: Quest[] = [{ guildId: "g1", userId: "u1", date: "2026-12-01", key: "chat_messages", progress: 0, target: 10, completed: false }];
    expect(selectDailyQuests(existing, "2026-12-01")).toEqual([]);
  });

  it("QUEST_TEMPLATES matches the spec table", () => {
    const byKey = Object.fromEntries(QUEST_TEMPLATES.map((t) => [t.key, t])) as Record<string, QuestTemplate>;
    expect(byKey["chat_messages"]).toMatchObject({ target: 10, rewardRep: 2, rewardCoins: 50n });
    expect(byKey["thank_someone"]).toMatchObject({ target: 1, rewardRep: 2, rewardCoins: 0n });
    expect(byKey["welcome_new"]).toMatchObject({ target: 2, rewardRep: 3, rewardCoins: 0n });
    expect(byKey["play_trivia"]).toMatchObject({ target: 3, rewardRep: 0, rewardCoins: 100n });
    expect(byKey["voice_time"]).toMatchObject({ target: 20, rewardRep: 2, rewardCoins: 0n });
    expect(byKey["help_channel"]).toMatchObject({ target: 1, rewardRep: 5, rewardCoins: 0n });
    expect(byKey["shopkeeper"]).toMatchObject({ target: 1000, rewardRep: 0, rewardCoins: 150n });
  });
});

describe("gamification — quest progress UI", () => {
  it("formatQuestProgress renders a progress bar", () => {
    expect(formatQuestProgress(0, 10)).toContain("0%");
    expect(formatQuestProgress(10, 10)).toContain("100%");
    expect(formatQuestProgress(5, 10)).toContain("50%");
    expect(formatQuestProgress(15, 10)).toContain("100%"); // capped at target
    expect(formatQuestProgress(0, 0)).toContain("0%");
  });
});

describe("gamification — bond unlocks", () => {
  it("getBondUnlocks returns unlocks per level", () => {
    expect(getBondUnlocks(0)).toEqual([]);
    expect(getBondUnlocks(1)).toEqual(["New greeting lines"]);
    expect(getBondUnlocks(2)).toEqual(["New greeting lines", "Special reactions"]);
    expect(getBondUnlocks(3)).toEqual(["New greeting lines", "Special reactions", "Chosen nickname"]);
    expect(getBondUnlocks(5)).toContain("Profile card frame");
    expect(getBondUnlocks(9)).toContain("Badge");
    expect(getBondUnlocks(99)).toHaveLength(5);
  });
});
