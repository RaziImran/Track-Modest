// §18.1 Tickets — unit tests for the pure service layer.
import { describe, it, expect } from "vitest";
import {
  generateTicketNumber,
  formatTicketChannelName,
  canOpenTicket,
  checkClaimPermission,
  computeRating,
  shouldAutoClose,
  shouldWarn,
  generateTranscriptHtml,
  DEFAULT_AUTO_CLOSE_HOURS,
  AUTO_CLOSE_WARNING_HOURS,
} from "./service.js";
import type { TranscriptMessage } from "./schemas.js";

describe("generateTicketNumber", () => {
  it("returns 1 when there are no existing tickets", () => {
    expect(generateTicketNumber([])).toBe(1);
  });

  it("returns max + 1", () => {
    expect(generateTicketNumber([1, 2, 5, 3])).toBe(6);
  });

  it("ignores non-finite and negative values", () => {
    expect(generateTicketNumber([-4, Number.NaN, 2])).toBe(3);
  });

  it("handles a single high number (zero-padded later)", () => {
    expect(generateTicketNumber([41])).toBe(42);
  });
});

describe("formatTicketChannelName", () => {
  it("pads to four digits", () => {
    expect(formatTicketChannelName(42)).toBe("ticket-0042");
  });

  it("does not truncate numbers above 9999", () => {
    expect(formatTicketChannelName(12345)).toBe("ticket-12345");
  });

  it("clamps negatives to zero", () => {
    expect(formatTicketChannelName(-3)).toBe("ticket-0000");
  });
});

describe("canOpenTicket", () => {
  it("allows when below the max", () => {
    expect(canOpenTicket(0, 1)).toBe(true);
  });

  it("blocks when at the max", () => {
    expect(canOpenTicket(1, 1)).toBe(false);
  });

  it("blocks when above the max", () => {
    expect(canOpenTicket(3, 2)).toBe(false);
  });
});

describe("checkClaimPermission", () => {
  const staff = ["111"];
  const memberRoles = ["222"];

  it("lets staff claim an unclaimed ticket", () => {
    expect(checkClaimPermission("u1", null, staff, ["111"])).toBe(true);
  });

  it("lets staff take over a ticket claimed by someone else", () => {
    expect(checkClaimPermission("u1", "other", staff, ["111", "222"])).toBe(true);
  });

  it("denies a non-staff member claiming an unclaimed ticket", () => {
    expect(checkClaimPermission("u1", null, staff, memberRoles)).toBe(false);
  });

  it("denies a non-staff member taking over someone else's ticket", () => {
    expect(checkClaimPermission("u1", "other", staff, memberRoles)).toBe(false);
  });

  it("allows a user to re-claim a ticket already theirs (idempotent)", () => {
    expect(checkClaimPermission("u1", "u1", staff, memberRoles)).toBe(true);
  });
});

describe("computeRating", () => {
  it("accepts 1 through 5", () => {
    for (let r = 1; r <= 5; r++) expect(computeRating(r)).toBe(true);
  });

  it("rejects 0 and 6 (out of range)", () => {
    expect(computeRating(0)).toBe(false);
    expect(computeRating(6)).toBe(false);
  });

  it("rejects non-integers", () => {
    expect(computeRating(3.5)).toBe(false);
  });

  it("rejects negative and NaN", () => {
    expect(computeRating(-1)).toBe(false);
    expect(computeRating(Number.NaN)).toBe(false);
  });
});

describe("shouldAutoClose", () => {
  it("is false before the window elapses", () => {
    expect(shouldAutoClose(47, 48)).toBe(false);
  });

  it("is true exactly at the window", () => {
    expect(shouldAutoClose(48, 48)).toBe(true);
  });

  it("is true past the window", () => {
    expect(shouldAutoClose(72, 48)).toBe(true);
  });
});

describe("shouldWarn", () => {
  it("exposes the default constants", () => {
    expect(DEFAULT_AUTO_CLOSE_HOURS).toBe(48);
    expect(AUTO_CLOSE_WARNING_HOURS).toBe(12);
  });

  it("is false when far from auto-close", () => {
    expect(shouldWarn(10, 48)).toBe(false);
  });

  it("is true within the 12h warning window", () => {
    expect(shouldWarn(37, 48)).toBe(true); // 11h remaining
    expect(shouldWarn(36, 48)).toBe(true); // exactly 12h remaining
  });

  it("is false once the auto-close window has passed", () => {
    expect(shouldWarn(48, 48)).toBe(false);
    expect(shouldWarn(60, 48)).toBe(false);
  });
  it("handles an unparseable timestamp gracefully", () => {
    const html = generateTranscriptHtml([
      {
        authorId: "1",
        authorName: "A",
        content: "x",
        timestamp: "not-a-date",
        attachments: [],
      },
    ]);
    expect(html).toContain("not-a-date");
  });
});

describe("generateTranscriptHtml", () => {
  const sample: TranscriptMessage[] = [
    {
      authorId: "1",
      authorName: "Alice",
      content: "Hello <world> & \"friends\"",
      timestamp: "2026-01-02T03:04:05.000Z",
      attachments: ["https://cdn.example.com/a.png"],
    },
    {
      authorId: "2",
      authorName: "Bob",
      content: "Line1\nLine2",
      timestamp: "2026-01-02T03:05:05.000Z",
      attachments: [],
    },
  ];

  it("produces a full HTML document", () => {
    const html = generateTranscriptHtml(sample);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<style>");
    expect(html).toContain("</html>");
  });

  it("embeds message authors and content", () => {
    const html = generateTranscriptHtml(sample);
    expect(html).toContain("Alice");
    expect(html).toContain("Bob");
  });

  it("escapes HTML special characters in content", () => {
    const html = generateTranscriptHtml(sample);
    expect(html).toContain("&lt;world&gt;");
    expect(html).toContain("&amp;");
    expect(html).not.toContain("Hello <world>");
  });

  it("renders attachments as links", () => {
    const html = generateTranscriptHtml(sample);
    expect(html).toContain("https://cdn.example.com/a.png");
    expect(html).toContain("<a href=");
  });

  it("shows an empty-state message when there are no messages", () => {
    const html = generateTranscriptHtml([]);
    expect(html).toContain("No messages were captured.");
  });

  it("skips messages that fail schema validation", () => {
    // authorName is a number and attachments is missing → safeParse fails → skipped.
    const html = generateTranscriptHtml([
      { authorId: "1", authorName: 123, content: "bad", timestamp: "2026-01-02T03:04:05.000Z" } as never,
      {
        authorId: "2",
        authorName: "Good",
        content: "kept",
        timestamp: "2026-01-02T03:05:05.000Z",
        attachments: [],
      },
    ]);
    expect(html).toContain("Good");
    expect(html).toContain("kept");
  });

  it("escapes author names", () => {
    const html = generateTranscriptHtml([
      {
        authorId: "1",
        authorName: "<script>",
        content: "hi",
        timestamp: "2026-01-02T03:04:05.000Z",
        attachments: [],
      },
    ]);
    expect(html).toContain("&lt;script&gt;");
  });
});