// §43 G13 Counting — pure service layer tests.
import { describe, it, expect } from "vitest";

import {
  evaluateGuess,
  loadState,
  emptyState,
  parseGuess,
  spendSaveToken,
  awardTokens,
  buildSaveCustomId,
  parseSaveCustomId,
  TOKENS_PER_CONTRIBUTION,
  type GuessCorrect,
  type GuessReset,
} from "./service.js";
import type { CountingState } from "./schemas.js";

// ───────────────────────────── test helpers ─────────────────────────────

const now = () => 1_700_000_000_000;

function state(count: number, lastUserId: string | null = "user-a", highScore = 0): CountingState {
  return { count, lastUserId, highScore, savePending: undefined, updatedAt: now() };
}

function asCorrect(res: { kind: string }): res is GuessCorrect {
  return res.kind === "correct";
}

function asReset(res: { kind: string }): res is GuessReset {
  return res.kind === "reset";
}

// ───────────────────────────── parseGuess ─────────────────────────────

describe("parseGuess", () => {
  it("parses plain digits", () => {
    expect(parseGuess("1")).toBe(1);
    expect(parseGuess("42")).toBe(42);
  });

  it("trims whitespace", () => {
    expect(parseGuess("  7  ")).toBe(7);
    expect(parseGuess("10\n")).toBe(10);
  });

  it("parses leading zeros", () => {
    expect(parseGuess("007")).toBe(7);
  });

  it("rejects empty or non-numeric input", () => {
    expect(parseGuess("")).toBeNull();
    expect(parseGuess("   ")).toBeNull();
    expect(parseGuess("abc")).toBeNull();
    expect(parseGuess("12a")).toBeNull();
    expect(parseGuess("3.5")).toBeNull();
    expect(parseGuess("-3")).toBeNull();
    expect(parseGuess("+3")).toBeNull();
  });
});

// ───────────────────────────── emptyState / loadState ─────────────────────────────

describe("emptyState / loadState", () => {
  it("emptyState starts at zero with no last user", () => {
    const s = emptyState(now());
    expect(s).toEqual({
      count: 0,
      lastUserId: null,
      highScore: 0,
      savePending: undefined,
      updatedAt: now(),
    });
  });

  it("loadState accepts valid stored state", () => {
    const s = loadState(
      { count: 5, lastUserId: "u", highScore: 9, savePending: undefined, updatedAt: 1 },
      now(),
    );
    expect(s.count).toBe(5);
    expect(s.highScore).toBe(9);
  });

  it("loadState falls back to empty state for missing/malformed data", () => {
    expect(loadState(undefined, now())).toEqual(emptyState(now()));
    expect(loadState(null, now())).toEqual(emptyState(now()));
    expect(loadState({ count: "five" }, now())).toEqual(emptyState(now()));
    expect(loadState("not-json", now())).toEqual(emptyState(now()));
  });
});

// ───────────────────────────── evaluateGuess ─────────────────────────────

describe("evaluateGuess", () => {
  it("accepts the first count (1) on a fresh channel", () => {
    const res = evaluateGuess(state(0, null), 1, "user-a", now());
    expect(asCorrect(res)).toBe(true);
    if (!asCorrect(res)) throw new Error("expected correct");
    expect(res.state.count).toBe(1);
    expect(res.state.lastUserId).toBe("user-a");
    expect(res.state.highScore).toBe(1);
    expect(res.tokensAwarded).toBe(TOKENS_PER_CONTRIBUTION);
    expect(res.highScoreUpdated).toBe(true);
    expect(res.state.savePending).toBeUndefined();
  });

  it("advances the count for a correct contribution by another user", () => {
    const res = evaluateGuess(state(5), 6, "user-b", now());
    expect(asCorrect(res)).toBe(true);
    if (!asCorrect(res)) throw new Error("expected correct");
    expect(res.state.count).toBe(6);
    expect(res.state.lastUserId).toBe("user-b");
    expect(res.state.highScore).toBe(6);
    expect(res.highScoreUpdated).toBe(true);
  });

  it("does not update high score when the count does not beat it", () => {
    const res = evaluateGuess(state(3, "user-a", 10), 4, "user-b", now());
    expect(asCorrect(res)).toBe(true);
    if (!asCorrect(res)) throw new Error("expected correct");
    expect(res.state.highScore).toBe(10);
    expect(res.highScoreUpdated).toBe(false);
  });

  it("resets when the same user counts twice in a row", () => {
    const res = evaluateGuess(state(3, "user-a"), 4, "user-a", now());
    expect(asReset(res)).toBe(true);
    if (!asReset(res)) throw new Error("expected reset");
    expect(res.reason).toBe("same-user");
    expect(res.expected).toBe(4);
    expect(res.state.count).toBe(0);
    expect(res.state.lastUserId).toBeNull();
    expect(res.state.savePending).toEqual({ count: 3, brokenAt: now() });
    expect(res.state.highScore).toBe(0);
  });

  it("resets on a wrong number and snapshots the broken streak", () => {
    const res = evaluateGuess(state(5, "user-a"), 7, "user-b", now());
    expect(asReset(res)).toBe(true);
    if (!asReset(res)) throw new Error("expected reset");
    expect(res.reason).toBe("wrong-number");
    expect(res.expected).toBe(6);
    expect(res.state.count).toBe(0);
    expect(res.state.lastUserId).toBeNull();
    expect(res.state.savePending).toEqual({ count: 5, brokenAt: now() });
  });

  it("resets on a non-positive guess", () => {
    const res = evaluateGuess(state(0), 0, "user-a", now());
    expect(asReset(res)).toBe(true);
    if (!asReset(res)) throw new Error("expected reset");
    expect(res.reason).toBe("wrong-number");
    expect(res.expected).toBe(1);
    expect(res.state.count).toBe(0);
    expect(res.state.savePending).toBeUndefined();
  });

  it("treats same-user repeat before wrong-number", () => {
    const res = evaluateGuess(state(3, "user-a"), 99, "user-a", now());
    expect(asReset(res)).toBe(true);
    if (!asReset(res)) throw new Error("expected reset");
    expect(res.reason).toBe("same-user");
  });

  it("a correct contribution clears a pending save", () => {
    const broken = { ...state(0), savePending: { count: 5, brokenAt: now() } };
    const res = evaluateGuess(broken, 1, "user-b", now());
    expect(asCorrect(res)).toBe(true);
    if (!asCorrect(res)) throw new Error("expected correct");
    expect(res.state.savePending).toBeUndefined();
    expect(res.state.count).toBe(1);
  });

  it("a fresh mistake snapshots the broken count as savePending", () => {
    const first = evaluateGuess(state(5, "user-a"), 9, "user-b", now());
    expect(asReset(first)).toBe(true);
    if (!asReset(first)) throw new Error("expected reset");
    const second = evaluateGuess(first.state, 1, "user-c", now());
    expect(asCorrect(second)).toBe(true);
    if (!asCorrect(second)) throw new Error("expected correct");
    const third = evaluateGuess(second.state, 5, "user-d", now());
    expect(asReset(third)).toBe(true);
    if (!asReset(third)) throw new Error("expected reset");
    expect(third.state.savePending).toEqual({ count: 1, brokenAt: now() });
  });
});

// ───────────────────────────── spendSaveToken ─────────────────────────────

describe("spendSaveToken", () => {
  it("cannot save when there is no pending broken streak", () => {
    const res = spendSaveToken(state(0), 3, now());
    expect(res.kind).toBe("cannot-save");
    if (res.kind !== "cannot-save") throw new Error("expected cannot-save");
    expect(res.reason).toBe("no-pending");
    expect(res.state.count).toBe(0);
  });

  it("cannot save with no tokens", () => {
    const broken = { ...state(0), savePending: { count: 5, brokenAt: now() } };
    const res = spendSaveToken(broken, 0, now());
    expect(res.kind).toBe("cannot-save");
    if (res.kind !== "cannot-save") throw new Error("expected cannot-save");
    expect(res.reason).toBe("no-tokens");
    expect(res.state.count).toBe(0);
  });

  it("restores the snapped count and spends one token", () => {
    const broken = { ...state(0, null), savePending: { count: 5, brokenAt: now() } };
    const res = spendSaveToken(broken, 2, now());
    expect(res.kind).toBe("saved");
    if (res.kind !== "saved") throw new Error("expected saved");
    expect(res.state.count).toBe(5);
    expect(res.state.lastUserId).toBeNull();
    expect(res.state.savePending).toBeUndefined();
    expect(res.tokensSpent).toBe(1);
    expect(res.tokensRemaining).toBe(1);
    expect(res.state.highScore).toBe(0);
  });

  it("does not mutate the input state", () => {
    const broken = { ...state(0), savePending: { count: 5, brokenAt: now() } };
    spendSaveToken(broken, 2, now());
    expect(broken.count).toBe(0);
    expect(broken.savePending).toEqual({ count: 5, brokenAt: now() });
  });
});

// ───────────────────────────── awardTokens ─────────────────────────────

describe("awardTokens", () => {
  it("awards one token per contribution", () => {
    expect(awardTokens(0, now())).toEqual({ tokens: 1, updatedAt: now() });
    expect(awardTokens(7, now())).toEqual({ tokens: 8, updatedAt: now() });
    expect(TOKENS_PER_CONTRIBUTION).toBe(1);
  });
});

// ───────────────────────────── customIds ─────────────────────────────

describe("customIds", () => {
  it("builds and parses the save button customId", () => {
    const id = buildSaveCustomId("channel-123");
    expect(id).toBe("counting:save:channel-123");
    expect(parseSaveCustomId(id)).toEqual({ channelId: "channel-123" });
  });

  it("rejects malformed customIds", () => {
    expect(parseSaveCustomId("counting:save:")).toBeNull();
    expect(parseSaveCustomId("counting:save")).toBeNull();
    expect(parseSaveCustomId("counting:save:ch:extra")).toBeNull();
    expect(parseSaveCustomId("other:save:channel-123")).toBeNull();
    expect(parseSaveCustomId("counting:peek:channel-123")).toBeNull();
  });
});
