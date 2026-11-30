import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTools, callTool, type ToolContext } from "./tools.js";

// Mock Prisma using vi.hoisted to avoid hoisting issues
const { mockGuildFindUnique, mockGuildConfigFindUnique, mockMemberFindUnique, mockMemberCount, mockMemberFindMany, mockWalletFindUnique, mockWalletFindMany, mockMemberBadgeFindMany, mockCaseFindUnique, mockScheduledMessageFindMany } = vi.hoisted(() => ({
  mockGuildFindUnique: vi.fn(),
  mockGuildConfigFindUnique: vi.fn(),
  mockMemberFindUnique: vi.fn(),
  mockMemberCount: vi.fn(),
  mockMemberFindMany: vi.fn(),
  mockWalletFindUnique: vi.fn(),
  mockWalletFindMany: vi.fn(),
  mockMemberBadgeFindMany: vi.fn(),
  mockCaseFindUnique: vi.fn(),
  mockScheduledMessageFindMany: vi.fn(),
}));

vi.mock("@modest/db", () => ({
  prisma: {
    guild: { findUnique: mockGuildFindUnique },
    guildConfig: { findUnique: mockGuildConfigFindUnique },
    member: { findUnique: mockMemberFindUnique, count: mockMemberCount, findMany: mockMemberFindMany },
    wallet: { findUnique: mockWalletFindUnique, findMany: mockWalletFindMany },
    memberBadge: { findMany: mockMemberBadgeFindMany },
    case: { findUnique: mockCaseFindUnique },
    scheduledMessage: { findMany: mockScheduledMessageFindMany },
  },
}));

const mockContext: ToolContext = {
  guildId: "guild123",
  userId: "user123",
};

// Type helpers for test result assertions
interface ServerInfoResult { name: string; memberCount: number; createdAt: string; rulesSummary: string; }
interface ProfileResult { rep: number; rank: number; level: number; coins: string; badges: string[]; }
interface LeaderboardResult { type: string; entries: Array<{ userId: string; value: string | number }>; }
interface ChannelResult { channelId: string; mention: string; }
interface EventsResult { events: Array<{ id: string; name: string; title?: string; description?: string; scheduledStart: string; channelId?: string }>; }
interface CaseResult { number: number; type: string; reason: string; createdAt: string; undone: boolean; }

describe("nova tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getTools", () => {
    it("returns all registered tools as ReadOnlyTool[]", () => {
      const tools = getTools();
      expect(tools).toHaveLength(6);
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([
        "findChannel",
        "getLeaderboard",
        "getMyCase",
        "getMyProfile",
        "getServerInfo",
        "getUpcomingEvents",
      ]);
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("parameters");
      }
    });
  });

  describe("callTool", () => {
    it("throws for unknown tool", async () => {
      await expect(callTool("unknownTool", {}, mockContext)).rejects.toThrow("Tool not found");
    });

    it("throws for invalid arguments", async () => {
      await expect(callTool("getLeaderboard", { type: "invalid" }, mockContext)).rejects.toThrow(
        "Invalid arguments"
      );
    });
  });

  describe("getServerInfo", () => {
    it("returns server info with rules summary", async () => {
      mockGuildFindUnique.mockResolvedValue({
        name: "Test Server",
        memberCount: 100,
        createdAt: new Date("2024-01-01T00:00:00Z"),
      });
      mockGuildConfigFindUnique.mockResolvedValue({
        overrides: { rulesSummary: "Be nice!" },
      });

      const result = (await callTool("getServerInfo", {}, mockContext)) as ServerInfoResult;

      expect(result).toEqual({
        name: "Test Server",
        memberCount: 100,
        createdAt: "2024-01-01T00:00:00.000Z",
        rulesSummary: "Be nice!",
      });
    });

    it("returns default rules summary when none configured", async () => {
      mockGuildFindUnique.mockResolvedValue({
        name: "Test Server",
        memberCount: 100,
        createdAt: new Date("2024-01-01T00:00:00Z"),
      });
      mockGuildConfigFindUnique.mockResolvedValue({ overrides: {} });

      const result = (await callTool("getServerInfo", {}, mockContext)) as ServerInfoResult;

      expect(result.rulesSummary).toBe("No rules summary configured.");
    });

    it("throws when server not found", async () => {
      mockGuildFindUnique.mockResolvedValue(null);

      await expect(callTool("getServerInfo", {}, mockContext)).rejects.toThrow("SERVER_NOT_FOUND");
    });
  });

  describe("getMyProfile", () => {
    it("returns profile with rep, rank, level, coins, badges", async () => {
      mockMemberFindUnique.mockResolvedValue({ rep: 500, xp: 1000, level: 5 });
      mockMemberCount.mockResolvedValue(10);
      mockWalletFindUnique.mockResolvedValue({ coins: 10000n });
      mockMemberBadgeFindMany.mockResolvedValue([{ badgeKey: "helper_50" }, { badgeKey: "first_thanks" }]);

      const result = (await callTool("getMyProfile", {}, mockContext)) as ProfileResult;

      expect(result).toEqual({
        rep: 500,
        rank: 11,
        level: 5,
        coins: "10000",
        badges: ["helper_50", "first_thanks"],
      });
    });

    it("returns 0 coins when wallet not found", async () => {
      mockMemberFindUnique.mockResolvedValue({ rep: 0, xp: 0, level: 0 });
      mockMemberCount.mockResolvedValue(0);
      mockWalletFindUnique.mockResolvedValue(null);
      mockMemberBadgeFindMany.mockResolvedValue([]);

      const result = (await callTool("getMyProfile", {}, mockContext)) as ProfileResult;

      expect(result.coins).toBe("0");
    });

    it("throws PERMISSION_DENIED when requesting another user's profile", async () => {
      await expect(callTool("getMyProfile", { userId: "otherUser" }, mockContext)).rejects.toThrow(
        "PERMISSION_DENIED"
      );
    });

    it("throws PROFILE_NOT_FOUND when member not found", async () => {
      mockMemberFindUnique.mockResolvedValue(null);

      await expect(callTool("getMyProfile", {}, mockContext)).rejects.toThrow("PROFILE_NOT_FOUND");
    });
  });

  describe("getLeaderboard", () => {
    it("returns top 5 by rep", async () => {
      mockMemberFindMany.mockResolvedValue([
        { userId: "user1", rep: 1000 },
        { userId: "user2", rep: 800 },
        { userId: "user3", rep: 600 },
      ]);

      const result = (await callTool("getLeaderboard", { type: "rep" }, mockContext)) as LeaderboardResult;

      expect(result).toEqual({
        type: "rep",
        entries: [
          { userId: "user1", value: 1000 },
          { userId: "user2", value: 800 },
          { userId: "user3", value: 600 },
        ],
      });
    });

    it("returns top 5 by level", async () => {
      mockMemberFindMany.mockResolvedValue([
        { userId: "user1", level: 50 },
        { userId: "user2", level: 40 },
      ]);

      const result = (await callTool("getLeaderboard", { type: "level" }, mockContext)) as LeaderboardResult;

      expect(result).toEqual({
        type: "level",
        entries: [
          { userId: "user1", value: 50 },
          { userId: "user2", value: 40 },
        ],
      });
    });

    it("returns top 5 by coins", async () => {
      mockWalletFindMany.mockResolvedValue([
        { userId: "user1", coins: 50000n },
        { userId: "user2", coins: 30000n },
      ]);

      const result = (await callTool("getLeaderboard", { type: "coins" }, mockContext)) as LeaderboardResult;

      expect(result).toEqual({
        type: "coins",
        entries: [
          { userId: "user1", value: "50000" },
          { userId: "user2", value: "30000" },
        ],
      });
    });
  });

  describe("findChannel", () => {
    it("returns best matching channel when channels provided", async () => {
      const channels = [
        { id: "ch1", name: "general", topic: "General chat", type: 0 },
        { id: "ch2", name: "bot-commands", topic: "Bot commands here", type: 0 },
        { id: "ch3", name: "off-topic", topic: "Off topic discussion", type: 0 },
      ];

      const result = (await callTool("findChannel", { topic: "general", channels }, mockContext)) as ChannelResult;

      expect(result).toEqual({ channelId: "ch1", mention: "<#ch1>" });
    });

    it("matches partial name", async () => {
      const channels = [
        { id: "ch1", name: "general-chat", topic: null, type: 0 },
        { id: "ch2", name: "bot-commands", topic: null, type: 0 },
      ];

      const result = (await callTool("findChannel", { topic: "general", channels }, mockContext)) as ChannelResult;

      expect(result).toEqual({ channelId: "ch1", mention: "<#ch1>" });
    });

    it("matches topic when name doesn't match", async () => {
      const channels = [
        { id: "ch1", name: "chat", topic: "General discussion", type: 0 },
        { id: "ch2", name: "bot", topic: "Commands", type: 0 },
      ];

      const result = (await callTool("findChannel", { topic: "general", channels }, mockContext)) as ChannelResult;

      expect(result).toEqual({ channelId: "ch1", mention: "<#ch1>" });
    });

    it("throws CHANNEL_NOT_FOUND when no channels provided", async () => {
      await expect(callTool("findChannel", { topic: "general" }, mockContext)).rejects.toThrow(
        "CHANNEL_NOT_FOUND"
      );
    });

    it("throws CHANNEL_NOT_FOUND when no match found", async () => {
      const channels = [{ id: "ch1", name: "bot", topic: "Commands", type: 0 }];

      await expect(callTool("findChannel", { topic: "general", channels }, mockContext)).rejects.toThrow(
        "CHANNEL_NOT_FOUND"
      );
    });

    it("filters non-text channels", async () => {
      const channels = [
        { id: "ch1", name: "general", topic: null, type: 2 },
        { id: "ch2", name: "general-chat", topic: null, type: 0 },
      ];

      const result = (await callTool("findChannel", { topic: "general", channels }, mockContext)) as ChannelResult;

      expect(result).toEqual({ channelId: "ch2", mention: "<#ch2>" });
    });
  });

  describe("getUpcomingEvents", () => {
    it("returns Discord scheduled events when provided", async () => {
      const now = Date.now();
      const events = [
        { id: "evt1", name: "Event 1", description: "Desc 1", scheduledStartTimestamp: now + 3600000, channelId: "ch1", entityType: 3, status: 1 },
        { id: "evt2", name: "Event 2", description: null, scheduledStartTimestamp: now + 7200000, channelId: "ch2", entityType: 3, status: 1 },
        { id: "evt3", name: "Past Event", description: "Desc", scheduledStartTimestamp: now - 3600000, channelId: "ch3", entityType: 3, status: 1 },
      ];

      const result = (await callTool("getUpcomingEvents", { events }, mockContext)) as EventsResult;

      expect(result.events).toHaveLength(2);
      expect(result.events[0]?.id).toBe("evt1");
      expect(result.events[1]?.id).toBe("evt2");
    });

    it("falls back to ScheduledMessage when no Discord events provided", async () => {
      mockScheduledMessageFindMany.mockResolvedValue([
        { id: 1, channelId: "ch1", content: { title: "Scheduled Msg", description: "Desc" }, runAt: new Date(Date.now() + 3600000) },
      ]);

      const result = (await callTool("getUpcomingEvents", {}, mockContext)) as EventsResult;

      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.id).toBe("1");
      expect(result.events[0]?.title).toBe("Scheduled Msg");
    });

    it("filters out past Discord events", async () => {
      const now = Date.now();
      const events = [
        { id: "evt1", name: "Future", description: null, scheduledStartTimestamp: now + 3600000, channelId: "ch1", entityType: 3, status: 1 },
        { id: "evt2", name: "Past", description: null, scheduledStartTimestamp: now - 3600000, channelId: "ch2", entityType: 3, status: 1 },
      ];

      const result = (await callTool("getUpcomingEvents", { events }, mockContext)) as EventsResult;

      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.name).toBe("Future");
    });

    it("filters out ended Discord events (status 3 = ENDED)", async () => {
      const now = Date.now();
      const events = [
        { id: "evt1", name: "Active", description: null, scheduledStartTimestamp: now + 3600000, channelId: "ch1", entityType: 3, status: 1 },
        { id: "evt2", name: "Ended", description: null, scheduledStartTimestamp: now + 7200000, channelId: "ch2", entityType: 3, status: 3 },
      ];

      const result = (await callTool("getUpcomingEvents", { events }, mockContext)) as EventsResult;

      expect(result.events).toHaveLength(1);
      expect(result.events[0]?.name).toBe("Active");
    });
  });

  describe("getMyCase", () => {
    it("returns case details for own case", async () => {
      mockCaseFindUnique.mockResolvedValue({
        targetId: "user123",
        reason: "Spam",
        type: "WARN",
        createdAt: new Date("2024-01-01T12:00:00Z"),
        undone: false,
      });

      const result = (await callTool("getMyCase", { number: 5 }, mockContext)) as CaseResult;

      expect(result).toEqual({
        number: 5,
        type: "WARN",
        reason: "Spam",
        createdAt: "2024-01-01T12:00:00.000Z",
        undone: false,
      });
    });

    it("throws PERMISSION_DENIED when requesting another user's case", async () => {
      await expect(callTool("getMyCase", { number: 5, userId: "otherUser" }, mockContext)).rejects.toThrow(
        "PERMISSION_DENIED"
      );
    });

    it("throws CASE_NOT_FOUND when case doesn't exist", async () => {
      mockCaseFindUnique.mockResolvedValue(null);

      await expect(callTool("getMyCase", { number: 999 }, mockContext)).rejects.toThrow("CASE_NOT_FOUND");
    });

    it("throws PERMISSION_DENIED when case belongs to another user", async () => {
      mockCaseFindUnique.mockResolvedValue({
        targetId: "otherUser",
        reason: "Spam",
        type: "WARN",
        createdAt: new Date(),
        undone: false,
      });

      await expect(callTool("getMyCase", { number: 5 }, mockContext)).rejects.toThrow("PERMISSION_DENIED");
    });
  });
});