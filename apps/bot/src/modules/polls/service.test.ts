// §17.3 Polls — unit tests for the pure service layer.
import { describe, it, expect } from "vitest";
import {
  parsePollOptions,
  buildProgressBar,
  calculatePercentages,
  hasUserVoted,
  toggleVote,
  isPollEnded,
  determineWinners,
  parsePollCreateInput,
  MAX_COMMAND_OPTIONS,
  MAX_DASHBOARD_OPTIONS,
  DEFAULT_DURATION_SEC,
} from "./service.js";
import type { PollData } from "./schemas.js";

const now = () => new Date();

function makePoll(overrides: Partial<PollData> = {}): PollData {
  return {
    id: "1",
    guildId: "g1",
    channelId: "c1",
    messageId: "m1",
    question: "Q?",
    options: [{ label: "A" }, { label: "B" }],
    votes: {},
    anonymous: false,
    multi: false,
    endsAt: null,
    ended: false,
    createdBy: "u1",
    createdAt: now(),
    ...overrides,
  };
}

describe("parsePollOptions", () => {
  it("splits by line and trims whitespace", () => {
    expect(parsePollOptions("A\nB\nC")).toEqual([
      { label: "A" },
      { label: "B" },
      { label: "C" },
    ]);
  });

  it("skips blank lines", () => {
    expect(parsePollOptions("A\n\n   \nB")).toEqual([{ label: "A" }, { label: "B" }]);
  });

  it("extracts a trailing :shortcode: emoji", () => {
    expect(parsePollOptions("Yes :thumbsup:\nNo :thumbsdown:")).toEqual([
      { label: "Yes", emoji: "thumbsup" },
      { label: "No", emoji: "thumbsdown" },
    ]);
  });

  it("extracts a trailing unicode emoji", () => {
    expect(parsePollOptions("Option A 👍\nOption B 👎")).toEqual([
      { label: "Option A", emoji: "👍" },
      { label: "Option B", emoji: "👎" },
    ]);
  });

  it("caps at maxOptions (default 5)", () => {
    const input = ["1", "2", "3", "4", "5", "6", "7"].join("\n");
    expect(parsePollOptions(input)).toHaveLength(MAX_COMMAND_OPTIONS);
  });

  it("supports a larger dashboard cap", () => {
    const input = Array.from({ length: 25 }, (_, i) => String(i + 1)).join("\n");
    expect(parsePollOptions(input, MAX_DASHBOARD_OPTIONS)).toHaveLength(
      MAX_DASHBOARD_OPTIONS,
    );
  });

  it("returns empty for blank input", () => {
    expect(parsePollOptions("")).toEqual([]);
    expect(parsePollOptions("\n\n")).toEqual([]);
  });
});

describe("buildProgressBar", () => {
  it("renders filled blocks and a percent", () => {
    expect(buildProgressBar(5, 10, 10)).toBe("█████░░░░░ 50%");
  });

  it("renders 100% when all votes", () => {
    expect(buildProgressBar(10, 10)).toBe("██████████ 100%");
  });

  it("renders 0% when total is zero", () => {
    expect(buildProgressBar(0, 0)).toBe("░░░░░░░░░░ 0%");
  });

  it("clamps to 0 and width bounds", () => {
    expect(buildProgressBar(0, 10, 4)).toBe("░░░░ 0%");
    expect(buildProgressBar(10, 10, 4)).toBe("████ 100%");
    expect(buildProgressBar(-5, 10, 4)).toBe("░░░░ 0%");
  });

  it("uses default width of 10", () => {
    const bar = buildProgressBar(1, 2);
    expect(bar).toMatch(/^█+░* 50%$/);
    expect(bar.split(" ")[0]).toHaveLength(10);
  });
});

describe("calculatePercentages", () => {
  it("distributes percentages across options", () => {
    const votes = { u1: [0], u2: [1], u3: [0] };
    expect(calculatePercentages(votes, 2, 3)).toEqual([67, 33]);
  });

  it("counts multi-choice votes per option", () => {
    const votes = { u1: [0, 1], u2: [0] };
    expect(calculatePercentages(votes, 2, 3)).toEqual([67, 33]);
  });

  it("returns zeros when there are no votes", () => {
    expect(calculatePercentages({}, 3, 0)).toEqual([0, 0, 0]);
    expect(calculatePercentages({}, 3, 5)).toEqual([0, 0, 0]);
  });

  it("returns empty for zero optionCount", () => {
    expect(calculatePercentages({}, 0, 0)).toEqual([]);
  });

  it("ignores out-of-range option indices", () => {
    const votes = { u1: [0, 99], u2: [-1] };
    expect(calculatePercentages(votes, 2, 1)).toEqual([100, 0]);
  });
});

describe("hasUserVoted", () => {
  it("is true when the user voted", () => {
    expect(hasUserVoted({ u1: [0] }, "u1")).toBe(true);
    expect(hasUserVoted({ u1: [0, 1] }, "u1")).toBe(true);
  });

  it("is false when the user did not vote", () => {
    expect(hasUserVoted({ u1: [0] }, "u2")).toBe(false);
    expect(hasUserVoted({}, "u1")).toBe(false);
    expect(hasUserVoted({ u1: [] }, "u1")).toBe(false);
  });
});

describe("toggleVote", () => {
  it("adds a vote when none exists", () => {
    expect(toggleVote({}, "u1", 0, false)).toEqual({ u1: [0] });
  });

  it("removes the vote when clicking again (single-choice)", () => {
    expect(toggleVote({ u1: [0] }, "u1", 0, false)).toEqual({});
  });

  it("replaces the vote on a different option (single-choice)", () => {
    expect(toggleVote({ u1: [0] }, "u1", 1, false)).toEqual({ u1: [1] });
  });

  it("adds and removes options in multi-choice mode", () => {
    expect(toggleVote({}, "u1", 0, true)).toEqual({ u1: [0] });
    expect(toggleVote({ u1: [0] }, "u1", 1, true)).toEqual({ u1: [0, 1] });
    expect(toggleVote({ u1: [0, 1] }, "u1", 0, true)).toEqual({ u1: [1] });
    expect(toggleVote({ u1: [1] }, "u1", 1, true)).toEqual({});
  });

  it("does not mutate the input", () => {
    const before = { u1: [0] };
    toggleVote(before, "u1", 0, false);
    expect(before).toEqual({ u1: [0] });
  });
});

describe("isPollEnded", () => {
  it("is true when the ended flag is set", () => {
    expect(isPollEnded(makePoll({ ended: true }))).toBe(true);
  });

  it("is true when endsAt is in the past", () => {
    expect(isPollEnded(makePoll({ endsAt: new Date(Date.now() - 1000) }))).toBe(
      true,
    );
  });

  it("is false when endsAt is in the future", () => {
    expect(isPollEnded(makePoll({ endsAt: new Date(Date.now() + 10000) }))).toBe(
      false,
    );
  });

  it("is false when neither ended nor endsAt", () => {
    expect(isPollEnded(makePoll({ ended: false, endsAt: null }))).toBe(false);
  });

  it("ends flag takes precedence over future endsAt", () => {
    expect(
      isPollEnded(makePoll({ ended: true, endsAt: new Date(Date.now() + 10000) })),
    ).toBe(true);
  });
});

describe("determineWinners", () => {
  it("returns the index of the single highest option", () => {
    expect(determineWinners({ u1: [0], u2: [0], u3: [1] }, 2)).toEqual([0]);
  });

  it("returns all indices when tied", () => {
    expect(determineWinners({ u1: [0], u2: [1] }, 2)).toEqual([0, 1]);
  });

  it("returns empty when there are no votes", () => {
    expect(determineWinners({}, 3)).toEqual([]);
  });

  it("returns empty for zero optionCount", () => {
    expect(determineWinners({}, 0)).toEqual([]);
  });

  it("ignores out-of-range indices", () => {
    expect(determineWinners({ u1: [0], u2: [99] }, 2)).toEqual([0]);
  });
});

describe("parsePollCreateInput", () => {
  it("accepts valid input with defaults", () => {
    const r = parsePollCreateInput({
      question: "Favorite color?",
      options: [{ label: "Red" }, { label: "Blue" }],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.anonymous).toBe(false);
      expect(r.data.multi).toBe(false);
      expect(r.data.options).toHaveLength(2);
    }
  });

  it("rejects a single option", () => {
    const r = parsePollCreateInput({
      question: "Q?",
      options: [{ label: "Only" }],
    });
    expect(r.success).toBe(false);
  });

  it("rejects an empty question", () => {
    const r = parsePollCreateInput({
      question: "",
      options: [{ label: "A" }, { label: "B" }],
    });
    expect(r.success).toBe(false);
  });
});

describe("constants", () => {
  it("exposes the expected limits", () => {
    expect(MAX_COMMAND_OPTIONS).toBe(5);
    expect(MAX_DASHBOARD_OPTIONS).toBe(20);
    expect(DEFAULT_DURATION_SEC).toBe(24 * 60 * 60);
  });
});
