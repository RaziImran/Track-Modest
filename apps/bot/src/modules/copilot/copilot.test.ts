import { describe, it, expect } from "vitest";
import {
  buildChannelSummaryPrompt,
  buildUserSummaryPrompt,
  buildWarningDraftPrompt,
  buildCaseExplainPrompt,
  formatChannelSummary,
  formatUserSummary,
  formatWarningDraft,
  formatCaseExplanation,
  MAX_SUMMARY_MESSAGES,
  SUMMARY_WINDOW_MS,
  type CopilotMessage,
  type CopilotCase,
  type CopilotNote,
  type CopilotReport,
  type CopilotAutomodHit,
  type CopilotCaseData,
} from "./copilot.js";

const now = Date.now();

function message(overrides: Partial<CopilotMessage> = {}): CopilotMessage {
  return {
    authorId: "user1",
    authorName: "Alice",
    content: "Hello everyone",
    ts: now - 1000,
    ...overrides,
  };
}

describe("MAX_SUMMARY_MESSAGES", () => {
  it("is 300 per spec §24.2", () => {
    expect(MAX_SUMMARY_MESSAGES).toBe(300);
  });
});

describe("SUMMARY_WINDOW_MS", () => {
  it("is 24 hours", () => {
    expect(SUMMARY_WINDOW_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe("buildChannelSummaryPrompt", () => {
  it("includes system prompt and message contents", () => {
    const msgs = [message(), message({ authorId: "user2", authorName: "Bob", content: "Hi Alice" })];
    const prompt = buildChannelSummaryPrompt(msgs, "last hour");

    expect(prompt.system).toContain("moderation assistant");
    expect(prompt.system).toContain("summariz");
    expect(prompt.system).toContain("last hour");
    expect(prompt.contents).toHaveLength(1);
    expect(prompt.contents[0]!.type).toBe("text");
    expect(prompt.contents[0]!.text).toContain("Alice");
    expect(prompt.contents[0]!.text).toContain("Bob");
    expect(prompt.contents[0]!.text).toContain("Hello everyone");
    expect(prompt.contents[0]!.text).toContain("Hi Alice");
  });

  it("handles empty message list", () => {
    const prompt = buildChannelSummaryPrompt([], "last hour");
    expect(prompt.system).toContain("0 messages");
    expect(prompt.contents[0]!.text).toBe("");
  });

  it("includes author IDs and timestamps", () => {
    const msgs = [message({ authorId: "u1", authorName: "A", content: "msg", ts: 1700000000000 })];
    const prompt = buildChannelSummaryPrompt(msgs, "today");
    expect(prompt.contents[0]!.text).toContain("u1");
    expect(prompt.contents[0]!.text).toContain("A");
    expect(prompt.contents[0]!.text).toContain("msg");
    expect(prompt.contents[0]!.text).toContain("2023-11-14");
  });
});

describe("buildUserSummaryPrompt", () => {
  it("includes cases, notes, reports, and automod hits", () => {
    const cases: CopilotCase[] = [
      { number: 1, type: "WARN", reason: "Spam", points: 10, undone: false, createdAt: new Date(now) },
    ];
    const notes: CopilotNote[] = [
      { content: "Keep an eye on this user", authorId: "mod1", createdAt: new Date(now) },
    ];
    const reports: CopilotReport[] = [
      { id: 1, status: "OPEN", reason: "Harassment", createdAt: new Date(now) },
    ];
    const hits: CopilotAutomodHit[] = [
      { ruleKey: "bad-words", action: "delete", createdAt: new Date(now) },
    ];

    const prompt = buildUserSummaryPrompt(cases, notes, reports, hits);

    expect(prompt.system).toContain("moderation assistant");
    expect(prompt.system).toContain("moderation history");
    expect(prompt.contents[0]!.text).toContain("#1 WARN — Spam (10 pts)");
    expect(prompt.contents[0]!.text).toContain("Keep an eye on this user");
    expect(prompt.contents[0]!.text).toContain("OPEN: Harassment");
    expect(prompt.contents[0]!.text).toContain("bad-words → delete");
  });

  it("handles empty data gracefully", () => {
    const prompt = buildUserSummaryPrompt([], [], [], []);
    expect(prompt.contents[0]!.text).toContain("(none)");
    expect(prompt.system).toContain("moderation history");
  });

  it("marks undone cases", () => {
    const cases: CopilotCase[] = [
      { number: 2, type: "BAN", reason: "Raiding", points: 200, undone: true, createdAt: new Date(now) },
    ];
    const prompt = buildUserSummaryPrompt(cases, [], [], []);
    expect(prompt.contents[0]!.text).toContain("[undone]");
  });
});

describe("buildWarningDraftPrompt", () => {
  it("includes target user and reason", () => {
    const prompt = buildWarningDraftPrompt("user123", "Posting spam links");

    expect(prompt.system).toContain("moderation assistant");
    expect(prompt.system).toContain("warning DM");
    expect(prompt.system).toContain("user123");
    expect(prompt.system).toContain("Posting spam links");
    expect(prompt.contents[0]!.type).toBe("text");
  });

  it("is polite and neutral in the system instructions", () => {
    const prompt = buildWarningDraftPrompt("u", "r");
    expect(prompt.system).toContain("polite");
    expect(prompt.system).toContain("neutral");
    expect(prompt.system).toContain("never accusatory");
  });
});

describe("buildCaseExplainPrompt", () => {
  it("includes all case fields", () => {
    const caseData: CopilotCaseData = {
      number: 42,
      type: "TIMEOUT",
      targetId: "target1",
      moderatorId: "mod1",
      reason: "Repeated rule violations",
      durationSec: 3600,
      points: 50,
      undone: false,
      createdAt: new Date(now),
    };

    const prompt = buildCaseExplainPrompt(caseData);

    expect(prompt.system).toContain("Case #42");
    expect(prompt.system).toContain("TIMEOUT");
    expect(prompt.system).toContain("target1");
    expect(prompt.system).toContain("mod1");
    expect(prompt.system).toContain("Repeated rule violations");
    expect(prompt.system).toContain("60 minutes"); // 3600 / 60
    expect(prompt.system).toContain("50");
    expect(prompt.system).toContain("plain language");
    expect(prompt.system).toContain("neutral");
  });

  it("handles null durationSec", () => {
    const caseData: CopilotCaseData = {
      number: 1,
      type: "WARN",
      targetId: "t",
      moderatorId: "m",
      reason: "r",
      durationSec: null,
      points: 0,
      undone: false,
      createdAt: new Date(now),
    };

    const prompt = buildCaseExplainPrompt(caseData);
    expect(prompt.system).not.toContain("minutes");
  });
});

describe("formatChannelSummary", () => {
  it("wraps AI text in a header", () => {
    const result = formatChannelSummary("Topics: gaming, meta");
    expect(result).toContain("**Channel summary**");
    expect(result).toContain("Topics: gaming, meta");
  });
});

describe("formatUserSummary", () => {
  it("wraps AI text in a header", () => {
    const result = formatUserSummary("User has 3 warnings");
    expect(result).toContain("**Moderation history summary**");
    expect(result).toContain("User has 3 warnings");
  });
});

describe("formatWarningDraft", () => {
  it("wraps AI text as a draft DM", () => {
    const result = formatWarningDraft("Please stop spamming");
    expect(result).toContain("**Draft warning DM**");
    expect(result).toContain("copy and edit before sending");
    expect(result).toContain("Please stop spamming");
  });
});

describe("formatCaseExplanation", () => {
  it("wraps AI text as a case explanation", () => {
    const result = formatCaseExplanation("You were timed out for spam.");
    expect(result).toContain("**Case explanation**");
    expect(result).toContain("You were timed out for spam.");
  });
});
