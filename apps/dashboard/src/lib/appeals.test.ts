import { describe, it, expect } from "vitest";
import {
  validateAppealInput,
  canAppeal,
  computeAppealQuestions,
  buildAppealEmbed,
  parseAppealDecision,
  DEFAULT_APPEAL_QUESTIONS,
  DEFAULT_APPEAL_CONFIG,
  type AppealQuestion,
  type AppealRecord,
} from "./appeals.js";

const now = new Date("2026-12-01T12:00:00Z");

function makeAppeal(overrides: Partial<AppealRecord> = {}): AppealRecord {
  return {
    id: 1,
    guildId: "guild1",
    userId: "user1",
    caseId: 42,
    answers: { reason: "spam", unban: "I wont do it again", else: "thanks" },
    status: "PENDING",
    reviewerId: null,
    reviewNote: null,
    createdAt: new Date("2026-11-30T12:00:00Z"),
    reviewedAt: null,
    ...overrides,
  };
}

describe("validateAppealInput", () => {
  it("passes when all required answers are provided", () => {
    const result = validateAppealInput(
      { reason: "spam", unban: "please", else: "hi" },
      DEFAULT_APPEAL_QUESTIONS,
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("fails when a required answer is missing", () => {
    const result = validateAppealInput(
      { reason: "spam", unban: "" },
      DEFAULT_APPEAL_QUESTIONS,
    );
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("fails when an unknown answer key is present", () => {
    const result = validateAppealInput(
      { reason: "spam", unban: "please", extra: "nope" },
      DEFAULT_APPEAL_QUESTIONS,
    );
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("Unknown answer key"))).toBe(
      true,
    );
  });

  it("passes when optional question is skipped", () => {
    const result = validateAppealInput(
      { reason: "spam", unban: "please" },
      DEFAULT_APPEAL_QUESTIONS,
    );
    expect(result.valid).toBe(true);
  });

  it("works with custom questions", () => {
    const custom: AppealQuestion[] = [
      { id: "q1", question: "Custom question?", required: true, type: "text" },
    ];
    const result = validateAppealInput({ q1: "yes" }, custom);
    expect(result.valid).toBe(true);

    const result2 = validateAppealInput({}, custom);
    expect(result2.valid).toBe(false);
  });
});

describe("canAppeal", () => {
  it("allows when no existing appeals", () => {
    const result = canAppeal([], 42, null, DEFAULT_APPEAL_CONFIG, now);
    expect(result.allowed).toBe(true);
  });

  it("denies when an appeal already exists for the case (non-DENIED)", () => {
    const existing = [makeAppeal({ caseId: 42, status: "PENDING" })];
    const result = canAppeal(existing, 42, null, DEFAULT_APPEAL_CONFIG, now);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("already exists");
  });

  it("allows when existing appeal is DENIED (one-per-case only blocks non-denied)", () => {
    const existing = [makeAppeal({ caseId: 42, status: "DENIED" })];
    const result = canAppeal(existing, 42, null, DEFAULT_APPEAL_CONFIG, now);
    expect(result.allowed).toBe(true);
  });

  it("denies when max appeals per user reached", () => {
    const existing = [
      makeAppeal({ id: 1, caseId: 10, status: "APPROVED" }),
      makeAppeal({ id: 2, caseId: 11, status: "DENIED" }),
      makeAppeal({ id: 3, caseId: 12, status: "APPROVED" }),
    ];
    const result = canAppeal(existing, 99, null, DEFAULT_APPEAL_CONFIG, now);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("3");
  });

  it("denies when cooldown not elapsed", () => {
    const banDate = new Date("2026-11-30T12:00:00Z"); // 1 day ago
    const config = { ...DEFAULT_APPEAL_CONFIG, minDaysAfterBan: 7 };
    const result = canAppeal([], 42, banDate, config, now);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("7");
  });

  it("allows when cooldown elapsed", () => {
    const banDate = new Date("2026-10-01T12:00:00Z"); // 2 months ago
    const config = { ...DEFAULT_APPEAL_CONFIG, minDaysAfterBan: 7 };
    const result = canAppeal([], 42, banDate, config, now);
    expect(result.allowed).toBe(true);
  });

  it("allows when no ban date and minDaysAfterBan is 0", () => {
    const result = canAppeal([], 42, null, DEFAULT_APPEAL_CONFIG, now);
    expect(result.allowed).toBe(true);
  });
});

describe("computeAppealQuestions", () => {
  it("returns defaults when no config questions", () => {
    const result = computeAppealQuestions(undefined);
    expect(result).toEqual(DEFAULT_APPEAL_QUESTIONS);
  });

  it("returns defaults when empty config questions", () => {
    const result = computeAppealQuestions([]);
    expect(result).toEqual(DEFAULT_APPEAL_QUESTIONS);
  });

  it("merges configured questions with missing defaults", () => {
    const custom: AppealQuestion[] = [
      { id: "custom", question: "Custom?", required: true, type: "text" },
    ];
    const result = computeAppealQuestions(custom);
    expect(result.some((q) => q.id === "custom")).toBe(true);
    expect(result.some((q) => q.id === "reason")).toBe(true);
    expect(result.some((q) => q.id === "unban")).toBe(true);
    expect(result.some((q) => q.id === "else")).toBe(true);
  });
});

describe("buildAppealEmbed", () => {
  it("builds embed with title, description, answers, timestamp", () => {
    const appeal = makeAppeal();
    const embed = buildAppealEmbed(appeal, "Test Guild", "TestUser");
    expect(embed["title"]).toContain("Appeal #1");
    expect(embed["title"]).toContain("Test Guild");
    expect(embed["description"]).toContain("TestUser");
    expect(embed["description"]).toContain("Case: 42");
    expect(Array.isArray(embed["fields"])).toBe(true);
    expect(embed["timestamp"]).toBe(appeal.createdAt.toISOString());
  });

  it("shows placeholder when no answers", () => {
    const appeal = makeAppeal({ answers: {} });
    const embed = buildAppealEmbed(appeal, "G", "U");
    const fields = embed["fields"] as { name: string; value: string }[];
    const answersField = fields.find((f) => f.name === "Answers");
    expect(answersField?.value).toBe("_No answers provided._");
  });
});

describe("parseAppealDecision", () => {
  it("parses approve", () => {
    const d = parseAppealDecision("approve");
    expect(d?.type).toBe("approve");
  });

  it("parses deny", () => {
    const d = parseAppealDecision("deny");
    expect(d?.type).toBe("deny");
  });

  it("parses discuss", () => {
    const d = parseAppealDecision("discuss");
    expect(d?.type).toBe("discuss");
  });

  it("returns null for invalid decision", () => {
    expect(parseAppealDecision("invalid")).toBeNull();
    expect(parseAppealDecision(undefined)).toBeNull();
  });

  it("includes note when provided", () => {
    const d = parseAppealDecision("deny", "Spam ban upheld");
    expect(d?.note).toBe("Spam ban upheld");
  });
});
