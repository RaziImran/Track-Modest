// §17.5 Suggestions — service unit tests (pure, no discord.js).
import { describe, it, expect } from "vitest";
import {
  getNextSuggestionNumber,
  getStatusColor,
  getStatusLabel,
  buildSuggestionEmbedData,
  toggleVote,
  isValidStatusTransition,
} from "./service.js";
import { parseStatus, calculateRepReward } from "./schemas.js";
import type { SuggestionEmbedData, SuggestionStatus } from "./schemas.js";

describe("Suggestions Service", () => {
  describe("getNextSuggestionNumber", () => {
    it("returns 1 when no existing suggestions", () => {
      expect(getNextSuggestionNumber([])).toBe(1);
    });

    it("returns max + 1", () => {
      expect(getNextSuggestionNumber([1, 2, 3])).toBe(4);
      expect(getNextSuggestionNumber([5, 10, 3])).toBe(11);
      expect(getNextSuggestionNumber([100])).toBe(101);
    });

    it("ignores non-finite values", () => {
      expect(getNextSuggestionNumber([1, NaN, 3])).toBe(4);
      expect(getNextSuggestionNumber([1, Infinity, 3])).toBe(4);
    });
  });

  describe("getStatusColor", () => {
    it("returns correct colors for each status", () => {
      expect(getStatusColor("pending")).toBe(0x5865f2);
      expect(getStatusColor("accepted")).toBe(0x3ba55c);
      expect(getStatusColor("denied")).toBe(0xed4245);
      expect(getStatusColor("implemented")).toBe(0xfaa61a);
    });

    it("returns default color for unknown status", () => {
      expect(getStatusColor("unknown" as SuggestionStatus)).toBe(0x5865f2);
    });
  });

  describe("getStatusLabel", () => {
    it("returns correct labels for each status", () => {
      expect(getStatusLabel("pending")).toBe("Pending");
      expect(getStatusLabel("accepted")).toBe("Accepted");
      expect(getStatusLabel("denied")).toBe("Denied");
      expect(getStatusLabel("implemented")).toBe("Implemented");
    });

    it("returns Unknown for unknown status", () => {
      expect(getStatusLabel("unknown" as SuggestionStatus)).toBe("Unknown");
    });
  });

  describe("buildSuggestionEmbedData", () => {
    const baseSuggestion: SuggestionEmbedData = {
      guildId: "guild123",
      number: 42,
      authorId: "123456789012345678",
      content: "Add a dark mode toggle",
      upCount: 10,
      downCount: 2,
      status: "pending",
      staffNote: null,
      createdAt: new Date("2024-01-15T10:30:00Z"),
    };

    it("builds correct embed data for pending suggestion", () => {
      const result = buildSuggestionEmbedData(baseSuggestion, "https://example.com/icon.png");

      expect(result.title).toBe("Suggestion #42");
      expect(result.description).toBe("Submitted by <@123456789012345678>");
      expect(result.color).toBe(0x5865f2);
      expect(result.timestamp).toEqual(new Date("2024-01-15T10:30:00Z"));
      expect(result.footer).toEqual({
        text: "Suggestion #42",
        iconURL: "https://example.com/icon.png",
      });
      expect(result.fields).toHaveLength(3);
      expect(result.fields[0]).toEqual({
        name: "Content",
        value: "Add a dark mode toggle",
        inline: false,
      });
      expect(result.fields[1]).toEqual({
        name: "Votes",
        value: "👍 10 | 👎 2",
        inline: true,
      });
      expect(result.fields[2]).toEqual({
        name: "Status",
        value: "Pending",
        inline: true,
      });
    });

    it("includes staff note when present", () => {
      const withNote = { ...baseSuggestion, staffNote: "Great idea, planning for Q2" };
      const result = buildSuggestionEmbedData(withNote, null);

      expect(result.fields).toHaveLength(4);
      expect(result.fields[3]).toEqual({
        name: "Staff Note",
        value: "Great idea, planning for Q2",
        inline: false,
      });
    });

    it("handles null guild icon", () => {
      const result = buildSuggestionEmbedData(baseSuggestion, null);
      expect(result.footer.iconURL).toBeUndefined();
    });

    it("uses correct color for each status", () => {
      for (const status of ["pending", "accepted", "denied", "implemented"] as SuggestionStatus[]) {
        const result = buildSuggestionEmbedData({ ...baseSuggestion, status }, null);
        expect(result.color).toBe(getStatusColor(status));
        expect(result.fields.find((f) => f.name === "Status")?.value).toBe(getStatusLabel(status));
      }
    });
  });

  describe("toggleVote", () => {
    it("adds upvote when user hasn't voted", () => {
      const result = toggleVote([], [], "user1", "up");
      expect(result.up).toEqual(["user1"]);
      expect(result.down).toEqual([]);
    });

    it("adds downvote when user hasn't voted", () => {
      const result = toggleVote([], [], "user1", "down");
      expect(result.up).toEqual([]);
      expect(result.down).toEqual(["user1"]);
    });

    it("removes upvote when user already upvoted", () => {
      const result = toggleVote(["user1", "user2"], [], "user1", "up");
      expect(result.up).toEqual(["user2"]);
      expect(result.down).toEqual([]);
    });

    it("removes downvote when user already downvoted", () => {
      const result = toggleVote([], ["user1", "user2"], "user1", "down");
      expect(result.up).toEqual([]);
      expect(result.down).toEqual(["user2"]);
    });

    it("switches from downvote to upvote", () => {
      const result = toggleVote(["user2"], ["user1"], "user1", "up");
      expect(result.up).toEqual(["user2", "user1"]);
      expect(result.down).toEqual([]);
    });

    it("switches from upvote to downvote", () => {
      const result = toggleVote(["user1"], ["user2"], "user1", "down");
      expect(result.up).toEqual([]);
      expect(result.down).toEqual(["user2", "user1"]);
    });

    it("does not affect other users' votes", () => {
      const result = toggleVote(["user1", "user2"], ["user3"], "user4", "up");
      expect(result.up).toEqual(["user1", "user2", "user4"]);
      expect(result.down).toEqual(["user3"]);
    });
  });

  describe("isValidStatusTransition", () => {
    it("allows all transitions for staff", () => {
      const statuses: SuggestionStatus[] = ["pending", "accepted", "denied", "implemented"];
      for (const from of statuses) {
        for (const to of statuses) {
          expect(isValidStatusTransition(from, to)).toBe(true);
        }
      }
    });
  });

  describe("parseStatus", () => {
    it("parses valid statuses", () => {
      expect(parseStatus("pending")).toBe("pending");
      expect(parseStatus("accepted")).toBe("accepted");
      expect(parseStatus("denied")).toBe("denied");
      expect(parseStatus("implemented")).toBe("implemented");
    });

    it("defaults to pending for invalid status", () => {
      expect(parseStatus("invalid")).toBe("pending");
      expect(parseStatus("")).toBe("pending");
      expect(parseStatus("accepted ")).toBe("pending"); // trailing space
    });
  });

  describe("calculateRepReward", () => {
    it("returns 5 for implemented", () => {
      expect(calculateRepReward("implemented")).toBe(5);
    });

    it("returns 0 for other statuses", () => {
      expect(calculateRepReward("pending")).toBe(0);
      expect(calculateRepReward("accepted")).toBe(0);
      expect(calculateRepReward("denied")).toBe(0);
    });
  });
});