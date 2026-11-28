// §18.6 Sticky messages — service unit tests (pure, no discord.js).
import { describe, it, expect } from "vitest";
import {
  validateStickyContent,
  shouldRepostSticky,
  createStickyRecord,
  updateStickyAfterRepost,
  STICKY_DEBOUNCE_MS,
  STICKY_BUSY_MESSAGE_COUNT,
  STICKY_BUSY_TIME_MS,
} from "./service.js";
import type { StickyMessageContent } from "./schemas.js";

describe("Sticky Messages Service", () => {
  describe("validateStickyContent", () => {
    it("accepts valid content", () => {
      const result = validateStickyContent({ content: "Hello world" });
      expect(result.valid).toBe(true);
      expect(result.error).toBeNull();
    });

    it("rejects empty content", () => {
      const result = validateStickyContent({});
      expect(result.valid).toBe(false);
      expect(result.error).toBe("sticky:error:empty");
    });

    it("rejects null content", () => {
      const result = validateStickyContent(null as unknown as StickyMessageContent);
      expect(result.valid).toBe(false);
    });

    it("rejects content too long", () => {
      const result = validateStickyContent({ content: "x".repeat(2001) });
      expect(result.valid).toBe(false);
      expect(result.error).toBe("sticky:error:tooLong");
    });

    it("accepts embed-only content", () => {
      const result = validateStickyContent({ embed: { title: "Test" } });
      expect(result.valid).toBe(true);
    });
  });

  describe("shouldRepostSticky", () => {
    const now = new Date("2024-01-15T12:00:00Z");

    it("reposts when no previous repost", () => {
      const result = shouldRepostSticky(null, 0, now);
      expect(result.shouldRepost).toBe(true);
      expect(result.reason).toBe("time");
    });

    it("does not repost within debounce window", () => {
      const lastRepost = new Date(now.getTime() - 5000); // 5s ago
      const result = shouldRepostSticky(lastRepost, 0, now);
      expect(result.shouldRepost).toBe(false);
      expect(result.reason).toBe("none");
    });

    it("reposts after debounce window", () => {
      const lastRepost = new Date(now.getTime() - 20000); // 20s ago (> 15s)
      const result = shouldRepostSticky(lastRepost, 0, now);
      expect(result.shouldRepost).toBe(true);
      expect(result.reason).toBe("time");
    });

    it("reposts in busy channel after 5 messages AND 30s", () => {
      const lastRepost = new Date(now.getTime() - 40000); // 40s ago
      const result = shouldRepostSticky(lastRepost, 5, now);
      expect(result.shouldRepost).toBe(true);
      expect(result.reason).toBe("messageCount");
    });

    it("does not repost in busy channel with 5 messages but only 20s elapsed", () => {
      const lastRepost = new Date(now.getTime() - 20000); // 20s ago (< 30s)
      const result = shouldRepostSticky(lastRepost, 5, now);
      expect(result.shouldRepost).toBe(false);
      expect(result.reason).toBe("none");
    });

    it("does not repost with 3 messages and 40s elapsed", () => {
      const lastRepost = new Date(now.getTime() - 40000); // 40s ago
      const result = shouldRepostSticky(lastRepost, 3, now);
      expect(result.shouldRepost).toBe(false);
      expect(result.reason).toBe("none");
    });
  });

  describe("createStickyRecord", () => {
    it("creates a sticky record", () => {
      const result = createStickyRecord(
        { guildId: "g1", channelId: "c1", content: { content: "Hello" } },
      );
      expect(result.guildId).toBe("g1");
      expect(result.channelId).toBe("c1");
      expect(result.content.content).toBe("Hello");
      expect(result.lastMessageId).toBeNull();
    });
  });

  describe("updateStickyAfterRepost", () => {
    it("updates lastMessageId", () => {
      const existing: any = {
        guildId: "g1",
        channelId: "c1",
        content: { content: "Hello" },
        lastMessageId: null,
      };
      const result = updateStickyAfterRepost(existing, "msg123");
      expect(result.lastMessageId).toBe("msg123");
      expect(result.content.content).toBe("Hello");
    });
  });

  describe("constants", () => {
    it("exports debounce constants", () => {
      expect(STICKY_DEBOUNCE_MS).toBe(15_000);
      expect(STICKY_BUSY_MESSAGE_COUNT).toBe(5);
      expect(STICKY_BUSY_TIME_MS).toBe(30_000);
    });
  });
});
