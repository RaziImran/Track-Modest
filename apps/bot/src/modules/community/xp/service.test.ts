// §16.4 XP & levels — pure service layer tests.
import { describe, it, expect } from "vitest";
import {
  checkLevelUp,
  computeMultiplier,
  computeVoiceXp,
  isEligibleMessage,
  levelFromTotalXp,
  rollTextXp,
  shouldAwardVoiceXp,
  totalXpForLevel,
  xpForNextLevel,
} from "./service.js";

describe("xpForNextLevel (§16.4)", () => {
  it("computes 5*L^2 + 50*L + 100", () => {
    expect(xpForNextLevel(0)).toBe(100);
    expect(xpForNextLevel(1)).toBe(155);
    expect(xpForNextLevel(2)).toBe(220);
    expect(xpForNextLevel(10)).toBe(1100);
    expect(xpForNextLevel(100)).toBe(55100);
  });

  it("clamps negative levels to 0", () => {
    expect(xpForNextLevel(-1)).toBe(100);
    expect(xpForNextLevel(-100)).toBe(100);
  });
});

describe("totalXpForLevel (§16.4)", () => {
  it("sums xpForNext(0..L-1)", () => {
    expect(totalXpForLevel(0)).toBe(0);
    expect(totalXpForLevel(1)).toBe(xpForNextLevel(0)); // 100
    expect(totalXpForLevel(2)).toBe(xpForNextLevel(0) + xpForNextLevel(1)); // 255
    expect(totalXpForLevel(3)).toBe(
      xpForNextLevel(0) + xpForNextLevel(1) + xpForNextLevel(2),
    ); // 475
  });

  it("clamps to [0, 500]", () => {
    expect(totalXpForLevel(-5)).toBe(0);
    expect(totalXpForLevel(9999)).toBe(totalXpForLevel(500));
  });
});

describe("levelFromTotalXp (§16.4)", () => {
  it("binary-searches the precomputed table", () => {
    expect(levelFromTotalXp(0)).toBe(0);
    expect(levelFromTotalXp(99)).toBe(0);
    expect(levelFromTotalXp(100)).toBe(1);
    expect(levelFromTotalXp(254)).toBe(1);
    expect(levelFromTotalXp(255)).toBe(2);
    expect(levelFromTotalXp(474)).toBe(2);
    expect(levelFromTotalXp(475)).toBe(3);
  });

  it("clamps negative XP to level 0", () => {
    expect(levelFromTotalXp(-1)).toBe(0);
  });

  it("caps at MAX_LEVEL for very high XP", () => {
    expect(levelFromTotalXp(totalXpForLevel(500))).toBe(500);
    expect(levelFromTotalXp(999999999)).toBe(500);
  });
});

describe("rollTextXp (§16.4)", () => {
  it("returns a value between 15 and 25 inclusive", () => {
    for (let i = 0; i < 100; i += 1) {
      const xp = rollTextXp();
      expect(xp).toBeGreaterThanOrEqual(15);
      expect(xp).toBeLessThanOrEqual(25);
      expect(Number.isInteger(xp)).toBe(true);
    }
  });
});

describe("isEligibleMessage (§16.4)", () => {
  it("accepts messages with >= 3 words", () => {
    expect(isEligibleMessage("hello world test", false, false)).toBe(true);
  });

  it("accepts messages with >= 10 characters", () => {
    expect(isEligibleMessage("abcdefghij", false, false)).toBe(true);
    expect(isEligibleMessage("1234567890", false, false)).toBe(true);
  });

  it("rejects short messages (< 3 words and < 10 chars)", () => {
    expect(isEligibleMessage("hi", false, false)).toBe(false);
    expect(isEligibleMessage("ab", false, false)).toBe(false);
    expect(isEligibleMessage("", false, false)).toBe(false);
    expect(isEligibleMessage("a b", false, false)).toBe(false); // 2 words, 3 chars
  });

  it("rejects commands", () => {
    expect(isEligibleMessage("this is a long command message", true, false)).toBe(false);
  });

  it("rejects AutoMod-deleted messages", () => {
    expect(isEligibleMessage("this is a long message", false, true)).toBe(false);
  });
});

describe("computeMultiplier (§16.4)", () => {
  it("returns base XP when no multipliers apply", () => {
    expect(computeMultiplier(20, [], 1, 1)).toBe(20);
  });

  it("applies role multipliers multiplicatively", () => {
    expect(computeMultiplier(20, [2], 1, 1)).toBe(40);
    expect(computeMultiplier(20, [2, 2], 1, 1)).toBe(80);
  });

  it("applies channel multiplier", () => {
    expect(computeMultiplier(20, [], 2, 1)).toBe(40);
  });

  it("applies event multiplier", () => {
    expect(computeMultiplier(20, [], 1, 2)).toBe(40);
  });

  it("combines all multipliers", () => {
    expect(computeMultiplier(10, [2], 2, 3)).toBe(120);
  });

  it("floors at 0", () => {
    expect(computeMultiplier(-5, [], 1, 1)).toBe(0);
  });
});

describe("checkLevelUp (§16.4)", () => {
  it("returns true when level increased", () => {
    expect(checkLevelUp(1, 2)).toBe(true);
    expect(checkLevelUp(0, 1)).toBe(true);
  });

  it("returns false when level stayed the same or decreased", () => {
    expect(checkLevelUp(2, 2)).toBe(false);
    expect(checkLevelUp(5, 3)).toBe(false);
  });
});

describe("computeVoiceXp (§16.4)", () => {
  it("awards 10 XP per eligible minute", () => {
    expect(computeVoiceXp(1, true)).toBe(10);
    expect(computeVoiceXp(5, true)).toBe(50);
    expect(computeVoiceXp(0, true)).toBe(0);
  });

  it("awards nothing when ineligible", () => {
    expect(computeVoiceXp(5, false)).toBe(0);
    expect(computeVoiceXp(100, false)).toBe(0);
  });
});

describe("shouldAwardVoiceXp (§16.4)", () => {
  it("requires at least 2 non-bot members", () => {
    expect(shouldAwardVoiceXp(1, false, false, false)).toBe(false);
    expect(shouldAwardVoiceXp(0, false, false, false)).toBe(false);
    expect(shouldAwardVoiceXp(2, false, false, false)).toBe(true);
  });

  it("denies self-muted+deafened", () => {
    expect(shouldAwardVoiceXp(5, true, true, false)).toBe(false);
  });

  it("allows self-muted OR self-deafened alone", () => {
    expect(shouldAwardVoiceXp(5, true, false, false)).toBe(true);
    expect(shouldAwardVoiceXp(5, false, true, false)).toBe(true);
  });

  it("denies AFK channel", () => {
    expect(shouldAwardVoiceXp(5, false, false, true)).toBe(false);
  });
});
