// §18.2 Modmail — service tests
import { describe, it, expect } from "vitest";
import {
  shouldRelayMessage,
  stripMentions,
  parseModmailContent,
  formatUserInfo,
  canCreateThread,
  validateModmailSettings,
  MODMAIL_PREFIX,
} from "./service.js";
import type { ModmailThreadData } from "./schemas.js";

describe("Modmail Service", () => {
  describe("shouldRelayMessage", () => {
    it("returns true for 'all' mode", () => {
      expect(shouldRelayMessage("hello", "all")).toBe(true);
      expect(shouldRelayMessage("", "all")).toBe(true);
      expect(shouldRelayMessage("!r hello", "all")).toBe(true);
    });

    it("returns true for 'prefix' mode when message starts with prefix", () => {
      expect(shouldRelayMessage("!r hello", "prefix")).toBe(true);
      expect(shouldRelayMessage("  !r  hello  ", "prefix")).toBe(true);
      expect(shouldRelayMessage("!r", "prefix")).toBe(true);
    });

    it("returns false for 'prefix' mode when message doesn't start with prefix", () => {
      expect(shouldRelayMessage("hello", "prefix")).toBe(false);
      expect(shouldRelayMessage("! hello", "prefix")).toBe(false);
      expect(shouldRelayMessage("", "prefix")).toBe(false);
    });

    it("uses custom prefix when provided", () => {
      expect(shouldRelayMessage("!reply hello", "prefix", "!reply")).toBe(true);
      expect(shouldRelayMessage("!r hello", "prefix", "!reply")).toBe(false);
    });
  });

  describe("stripMentions", () => {
    it("replaces @everyone", () => {
      expect(stripMentions("hello @everyone")).toBe("hello @\u200beveryone");
    });

    it("replaces @here", () => {
      expect(stripMentions("hello @here")).toBe("hello @\u200bhere");
    });

    it("replaces role mentions", () => {
      expect(stripMentions("hello <@&123456789012345678>")).toBe("hello @role-123456789012345678");
    });

    it("replaces user mentions", () => {
      expect(stripMentions("hello <@123456789012345678>")).toBe("hello @user-123456789012345678");
      expect(stripMentions("hello <@!123456789012345678>")).toBe("hello @user-123456789012345678");
    });

    it("handles multiple mentions", () => {
      const input = "@everyone hello <@123456789012345678> <@&123456789012345678> @here";
      const expected = "@\u200beveryone hello @user-123456789012345678 @role-123456789012345678 @\u200bhere";
      expect(stripMentions(input)).toBe(expected);
    });

    it("returns unchanged string when no mentions", () => {
      expect(stripMentions("hello world")).toBe("hello world");
    });
  });

  describe("parseModmailContent", () => {
    it("strips prefix and returns isCommand=true", () => {
      const result = parseModmailContent("!r hello world");
      expect(result.clean).toBe("hello world");
      expect(result.isCommand).toBe(true);
    });

    it("handles leading whitespace before prefix", () => {
      const result = parseModmailContent("  !r  hello");
      expect(result.clean).toBe("hello");
      expect(result.isCommand).toBe(true);
    });

    it("returns original content and isCommand=false when no prefix", () => {
      const result = parseModmailContent("hello world");
      expect(result.clean).toBe("hello world");
      expect(result.isCommand).toBe(false);
    });

    it("handles prefix-only message", () => {
      const result = parseModmailContent("!r");
      expect(result.clean).toBe("");
      expect(result.isCommand).toBe(true);
    });

    it("uses custom prefix when provided", () => {
      const result = parseModmailContent("!reply hello", "!reply");
      expect(result.clean).toBe("hello");
      expect(result.isCommand).toBe(true);
    });
  });

  describe("formatUserInfo", () => {
    it("formats user info with account age and cases", () => {
      const createdAt = new Date(Date.now() - 100 * 86400000); // 100 days ago
      const result = formatUserInfo(
        { id: "123456789", createdAt, username: "TestUser" },
        null,
        5,
      );
      expect(result).toContain("**User:** TestUser (123456789)");
      expect(result).toContain("**Account Age:** 100 days ago");
      expect(result).toContain("**Cases:** 5");
      expect(result).not.toContain("**Joined Server:**");
    });

    it("includes join date when member provided", () => {
      const createdAt = new Date(Date.now() - 100 * 86400000);
      const joinedAt = new Date(Date.now() - 30 * 86400000);
      const result = formatUserInfo(
        { id: "123456789", createdAt, username: "TestUser" },
        { joinedAt },
        0,
      );
      expect(result).toContain("**Joined Server:** 30 days ago");
    });

    it("handles singular day correctly", () => {
      const createdAt = new Date(Date.now() - 86400000); // 1 day ago
      const result = formatUserInfo(
        { id: "123456789", createdAt, username: "TestUser" },
        null,
        1,
      );
      expect(result).toContain("**Account Age:** 1 day ago");
      expect(result).toContain("**Cases:** 1");
    });
  });

  describe("canCreateThread", () => {
    const mockThread: ModmailThreadData = {
      id: 1,
      guildId: "guild1",
      userId: "user1",
      threadId: "thread1",
      status: "open",
      anonymousReplies: false,
      createdAt: new Date(),
      closedAt: null,
    };

    it("returns false when blocked", () => {
      expect(canCreateThread(null, true)).toBe(false);
      expect(canCreateThread(mockThread, true)).toBe(false);
    });

    it("returns false when open thread exists", () => {
      expect(canCreateThread(mockThread, false)).toBe(false);
    });

    it("returns true when no thread and not blocked", () => {
      expect(canCreateThread(null, false)).toBe(true);
    });

    it("returns true when existing thread is closed", () => {
      const closedThread = { ...mockThread, status: "closed" as const };
      expect(canCreateThread(closedThread, false)).toBe(true);
    });
  });

  describe("validateModmailSettings", () => {
    it("returns error when enabled but no channelId", () => {
      const errors = validateModmailSettings({ enabled: true, channelId: undefined });
      expect(errors).toContain("modmail:error:noChannel");
    });

    it("returns error when channelId is too short", () => {
      const errors = validateModmailSettings({ enabled: true, channelId: "123" });
      expect(errors).toContain("modmail:error:invalidChannel");
    });

    it("returns no errors for valid settings", () => {
      const errors = validateModmailSettings({ enabled: true, channelId: "123456789012345678" });
      expect(errors).toHaveLength(0);
    });

    it("returns no errors when disabled", () => {
      const errors = validateModmailSettings({ enabled: false, channelId: undefined });
      expect(errors).toHaveLength(0);
    });
  });

  describe("MODMAIL_PREFIX constant", () => {
    it("is !r", () => {
      expect(MODMAIL_PREFIX).toBe("!r");
    });
  });
});