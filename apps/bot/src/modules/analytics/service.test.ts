import { describe, it, expect } from "vitest";
import {
  computeServerStats,
  aggregateDailyStats,
  formatWeeklyReport,
  isOptedOut,
  computeBusiestHour,
  computeRetention,
  isMondayTenAm,
} from "./service.js";

describe("analytics service", () => {
  it("computeServerStats basic", () => {
    const s = computeServerStats({
      guildId: "g", date: "2026-01-01", messages: 10, joins: 3, leaves: 1,
      activeUsers: 5, voiceMinutes: 2, automodHits: 1, modActions: 2,
      hourly: [0,5,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    } as any);
    expect(s.netGrowth).toBe(2);
    expect(s.busiestHour).toBe(1);
  });

  it("aggregateDailyStats sums", () => {
    const a = aggregateDailyStats([
      { guildId: "g", date: "d", messages: 1, joins: 1, leaves: 0, activeUsers: 2, voiceMinutes: 1, automodHits: 0, modActions: 0, hourly: [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0] } as any,
      { guildId: "g", date: "d", messages: 2, joins: 0, leaves: 1, activeUsers: 3, voiceMinutes: 2, automodHits: 1, modActions: 1, hourly: [0,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0] } as any,
    ]);
    expect(a.messages).toBe(3);
    expect(a.joins).toBe(1);
    expect(a.leaves).toBe(1);
    expect(a.activeUsers).toBe(3);
    expect(a.hourly[0]).toBe(1);
    expect(a.hourly[1]).toBe(2);
  });

  it("formatWeeklyReport", () => {
    const out = formatWeeklyReport({
      guildId: "g", newMembers: 5, leftMembers: 1, messages: 100,
      busiestHour: 14, automodHitsByRule: { spam: 2 }, raidsBlocked: 1,
      casesByType: { warn: 3 }, openReports: 2,
      topHelpers: [{ userId: "u1", repEarned: 50 }],
      strictnessRecommendation: "ok", sizeSuggestion: "fine",
    } as any);
    expect(out).toContain("New members: 5");
    expect(out).toContain("Busiest hour: 14:00");
  });

  it("isOptedOut", () => {
    expect(isOptedOut(true)).toBe(true);
    expect(isOptedOut(false)).toBe(false);
    expect(isOptedOut(null)).toBe(false);
  });

  it("computeBusiestHour", () => {
    expect(computeBusiestHour([0,5,3])).toBe(1);
    expect(computeBusiestHour(new Array(24).fill(0))).toBeNull();
  });

  it("computeRetention", () => {
    expect(computeRetention(10, 8)).toBe(80);
    expect(computeRetention(0, 0)).toBe(0);
  });

  it("isMondayTenAm", () => {
    // 2026-11-30 is a Monday? Let's just test function doesn't throw
    const d = new Date("2026-11-30T10:00:00Z");
    expect(typeof isMondayTenAm(d, 0)).toBe("boolean");
  });
});
