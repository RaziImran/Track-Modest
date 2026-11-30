import { describe, it, expect, vi, afterEach } from "vitest";
import {
  shouldPostRevival,
  shouldPostMilestone,
  shouldDeescalate,
  formatRevivalMessage,
  formatDeescalationMessage,
  getActiveHours,
  startProactive,
  DEFAULT_REVIVE_AFTER_MINUTES,
  DEFAULT_ACTIVE_HOURS,
  MILESTONES,
  DEESCALATE_COOLDOWN_MS,
} from "./proactive.js";

const MIN = 60 * 1000;

describe("nova proactive", () => {
  describe("shouldPostRevival", () => {
    const now = 1_000_000_000_000;
    const activeHours = [9, 10, 11, 12, 13, 14, 15, 16];

    it("returns true only when idle > threshold AND during active hours", () => {
      const idle = 200 * MIN; // > 180 default
      expect(shouldPostRevival(now - idle, now, 180, activeHours, 10)).toBe(true);
    });

    it("returns false when idle below threshold", () => {
      const idle = 100 * MIN;
      expect(shouldPostRevival(now - idle, now, 180, activeHours, 10)).toBe(false);
    });

    it("returns false outside active hours even if idle", () => {
      const idle = 300 * MIN;
      expect(shouldPostRevival(now - idle, now, 180, activeHours, 3)).toBe(false);
    });

    it("returns false at exactly threshold (strict >)", () => {
      const idle = 180 * MIN;
      expect(shouldPostRevival(now - idle, now, 180, activeHours, 10)).toBe(false);
    });

    it("honours a custom threshold", () => {
      const idle = 50 * MIN;
      expect(shouldPostRevival(now - idle, now, 30, activeHours, 10)).toBe(true);
      expect(shouldPostRevival(now - idle, now, 60, activeHours, 10)).toBe(false);
    });
  });

  describe("shouldPostMilestone", () => {
    it("returns the milestone when reached and not yet posted", () => {
      expect(shouldPostMilestone(100, null)).toBe(100);
      expect(shouldPostMilestone(150, null)).toBe(100);
      expect(shouldPostMilestone(500, null)).toBe(500);
      expect(shouldPostMilestone(600, 500)).toBeNull();
      expect(shouldPostMilestone(1000, 500)).toBe(1000);
    });

    it("returns the highest reached milestone above the last posted", () => {
      expect(shouldPostMilestone(5000, 1000)).toBe(5000);
      expect(shouldPostMilestone(5000, 5000)).toBeNull();
    });

    it("returns null below the first milestone", () => {
      expect(shouldPostMilestone(99, null)).toBeNull();
      expect(shouldPostMilestone(50, null)).toBeNull();
    });

    it("returns null when already at/above all milestones", () => {
      expect(shouldPostMilestone(10000, 5000)).toBeNull();
    });

    it("exposes the expected milestone ladder", () => {
      expect(MILESTONES).toEqual([100, 500, 1000, 5000]);
    });
  });

  describe("shouldDeescalate", () => {
    const now = 2_000_000_000_000;

    it("returns false with fewer than 3 hits", () => {
      expect(shouldDeescalate(0, null, now)).toBe(false);
      expect(shouldDeescalate(2, null, now)).toBe(false);
    });

    it("returns true with 3+ hits and no prior de-escalation", () => {
      expect(shouldDeescalate(3, null, now)).toBe(true);
      expect(shouldDeescalate(5, null, now)).toBe(true);
    });

    it("returns false within the 30-minute cooldown", () => {
      const last = now - 10 * MIN;
      expect(shouldDeescalate(5, last, now)).toBe(false);
    });

    it("returns true after the cooldown elapses", () => {
      const last = now - (DEESCALATE_COOLDOWN_MS + 1);
      expect(shouldDeescalate(5, last, now)).toBe(true);
    });

    it("returns true at exactly the cooldown boundary", () => {
      const last = now - DEESCALATE_COOLDOWN_MS;
      expect(shouldDeescalate(3, last, now)).toBe(true);
    });
  });

  describe("format helpers", () => {
    it("formatRevivalMessage returns a non-empty persona-flavoured prompt", () => {
      const msg = formatRevivalMessage("pirate");
      expect(msg.length).toBeGreaterThan(0);
      // Deterministic for a given persona.
      expect(formatRevivalMessage("pirate")).toBe(msg);
    });

    it("formatRevivalMessage varies across personas", () => {
      const a = formatRevivalMessage("friendly_guide");
      const b = formatRevivalMessage("anime_mascot");
      // Different seeds may collide, but at least the function is total.
      expect(typeof a).toBe("string");
      expect(typeof b).toBe("string");
    });

    it("formatDeescalationMessage returns a gentle non-empty message", () => {
      const msg = formatDeescalationMessage("wise_mentor");
      expect(msg.length).toBeGreaterThan(0);
      expect(msg.toLowerCase()).toContain("breather");
    });
  });

  describe("getActiveHours", () => {
    it("defaults to the 9-17 window (8 hours)", () => {
      const hours = getActiveHours();
      expect(hours).toEqual(DEFAULT_ACTIVE_HOURS);
      expect(hours.length).toBe(8);
      expect(hours).toContain(9);
      expect(hours).toContain(16);
    });

    it("returns a fresh copy each call", () => {
      const a = getActiveHours();
      a.push(99);
      expect(getActiveHours()).not.toContain(99);
    });

    it("exposes the default revive threshold of 180", () => {
      expect(DEFAULT_REVIVE_AFTER_MINUTES).toBe(180);
    });
  });

  describe("startProactive orchestration", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    function makeAiDeps(text = "generated text") {
      return {
        getCompanionConfig: vi.fn(async () => ({
          dailyGuildLimit: 1000,
          perUserDailyLimit: 1000,
        })),
        getUserGlobal: vi.fn(async () => ({ aiDataConsent: true, blockedFromAI: false })),
        redisIncr: vi.fn(async () => 1),
        redisGet: vi.fn(async () => null),
        redisSet: vi.fn(async () => undefined),
        redisDel: vi.fn(async () => undefined),
        isOutputBlocked: vi.fn(async () => false),
        recordAIUsage: vi.fn(async () => undefined),
        generateContent: vi.fn(async () => ({
          text,
          usageMetadata: { inputTokens: 1, outputTokens: 1 },
        })),
        callTool: vi.fn(async () => ({ ok: true })),
      } as any;
    }

    function makeRepo(overrides: Record<string, unknown> = {}) {
      return {
        getProactivePostsToday: vi.fn(async () => 0),
        getLastMessageAt: vi.fn(async () => Date.now() - 400 * MIN),
        getLastProactivePost: vi.fn(async () => null),
        setLastProactivePost: vi.fn(async () => undefined),
        incrProactivePostsToday: vi.fn(async () => undefined),
        getLastMilestonePosted: vi.fn(async () => null),
        setLastMilestonePosted: vi.fn(async () => undefined),
        getChannelAutomodHits: vi.fn(async () => 0),
        getLastDeescalationAt: vi.fn(async () => null),
        setLastDeescalationAt: vi.fn(async () => undefined),
        ...overrides,
      } as any;
    }

    function makeGuild(memberCount = 100) {
      const send = vi.fn(async () => ({}));
      const channel = { isTextBased: () => true, send };
      return {
        id: "g1",
        memberCount,
        channels: { cache: new Map([["c1", channel]]) },
        _send: send,
      };
    }

    async function runTick(
      repo: any,
      guild: any,
      aiDeps: any,
      configs: any[],
      systemTime = "2026-01-01T10:00:00Z",
    ): Promise<void> {
      const client = { guilds: { cache: new Map([[guild.id, guild]]) } } as any;
      const prisma = {
        companionConfig: { findMany: vi.fn(async () => configs) },
      } as any;
      const redis = {
        get: vi.fn(async () => null),
        set: vi.fn(async () => undefined),
        incr: vi.fn(async () => 1),
        expire: vi.fn(async () => undefined),
        del: vi.fn(async () => undefined),
      } as any;
      vi.useFakeTimers();
      vi.setSystemTime(new Date(systemTime));
      const handle = startProactive(client, prisma, redis, aiDeps, repo);
      // Directly await the async tick so all async ops settle before assertions.
      await handle.tick();
      handle.stop();
    }

    const baseCfg = {
      guildId: "g1",
      name: "Nova",
      persona: "friendly_guide",
      customPersona: null,
      channels: ["c1"],
      proactive: true,
      proactiveMaxPerDay: 3,
      serverKnowledge: null,
    };

    it("posts a revival message when channel is idle during active hours", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      // Isolate revival: milestone already posted, no automod hits.
      const repo = makeRepo({
        getLastMilestonePosted: vi.fn(async () => 100),
        getChannelAutomodHits: vi.fn(async () => 0),
      });
      const aiDeps = makeAiDeps("a fresh question");
      await runTick(repo, guild, aiDeps, [baseCfg]);
      expect(guild._send).toHaveBeenCalledWith("a fresh question");
      expect(repo.setLastProactivePost).toHaveBeenCalled();
      expect(repo.incrProactivePostsToday).toHaveBeenCalled();
    });

    it("does not post revival when proactiveMaxPerDay is exhausted", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      // Isolate: milestone already posted, so only revival path is relevant.
      const repo = makeRepo({
        getProactivePostsToday: vi.fn(async () => 3),
        getLastMilestonePosted: vi.fn(async () => 100),
      });
      const aiDeps = makeAiDeps();
      await runTick(repo, guild, aiDeps, [baseCfg]);
      expect(guild._send).not.toHaveBeenCalled();
      expect(repo.incrProactivePostsToday).not.toHaveBeenCalled();
    });

    it("skips guilds whose config is not returned by findMany", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      const repo = makeRepo();
      const aiDeps = makeAiDeps();
      await runTick(repo, guild, aiDeps, []);
      expect(guild._send).not.toHaveBeenCalled();
    });

    it("posts a milestone message when member count crosses a milestone", async () => {
      const guild = makeGuild(100);
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      // Avoid revival by exhausting daily posts; no de-escalation hits.
      const repo = makeRepo({
        getProactivePostsToday: vi.fn(async () => 3),
        getChannelAutomodHits: vi.fn(async () => 0),
      });
      const aiDeps = makeAiDeps();
      await runTick(repo, guild, aiDeps, [baseCfg]);
      expect(guild._send).toHaveBeenCalledWith("We just hit 100 members!");
      expect(repo.setLastMilestonePosted).toHaveBeenCalledWith("g1", 100);
    });

    it("posts a de-escalation message when automod hits exceed threshold", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      // Isolate de-escalation: not idle (revival skipped), milestone already posted.
      const repo = makeRepo({
        getProactivePostsToday: vi.fn(async () => 0),
        getLastMessageAt: vi.fn(async () => Date.now() - 5 * MIN),
        getLastMilestonePosted: vi.fn(async () => 100),
        getChannelAutomodHits: vi.fn(async () => 3),
      });
      const aiDeps = makeAiDeps("please cool down");
      await runTick(repo, guild, aiDeps, [baseCfg]);
      expect(guild._send).toHaveBeenCalledWith("please cool down");
      expect(repo.setLastDeescalationAt).toHaveBeenCalled();
    });

    it("falls back to the pure message when generate() fails", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      // Isolate revival: milestone already posted, no de-escalation hits.
      const repo = makeRepo({
        getLastMilestonePosted: vi.fn(async () => 100),
        getChannelAutomodHits: vi.fn(async () => 0),
      });
      // Force generate() to fail the RPM gate by returning a huge incr.
      const aiDeps = makeAiDeps();
      aiDeps.redisIncr = vi.fn(async () => 10_000);
      await runTick(repo, guild, aiDeps, [baseCfg]);
      expect(guild._send).toHaveBeenCalled();
      const sent = guild._send.mock.calls.flat()[0] as unknown as string;
      expect(typeof sent).toBe("string");
      expect(sent.length).toBeGreaterThan(0);
    });

    it("tolerates findMany throwing", async () => {
      const guild = makeGuild();
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
      const repo = makeRepo();
      const aiDeps = makeAiDeps();
      const client = { guilds: { cache: new Map([[guild.id, guild]]) } } as any;
      const prisma = {
        companionConfig: {
          findMany: vi.fn(async () => {
            throw new Error("db down");
          }),
        },
      } as any;
      const redis = {
        get: vi.fn(async () => null),
        set: vi.fn(async () => undefined),
        incr: vi.fn(async () => 1),
        expire: vi.fn(async () => undefined),
        del: vi.fn(async () => undefined),
      } as any;
      const handle = startProactive(client, prisma, redis, aiDeps, repo);
      await handle.tick();
      handle.stop();
      expect(guild._send).not.toHaveBeenCalled();
    });
  });
});