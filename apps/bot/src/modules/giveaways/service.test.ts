import { describe, it, expect } from "vitest";
import { parseDuration, formatDuration, checkRequirements, pickWinners, buildGiveawayEmbed } from "./service.js";

describe("giveaways service", () => {
  it("parses duration", () => {
    expect(parseDuration("1h30m")).toBe(5400000);
    expect(parseDuration("2d")).toBe(172800000);
    expect(parseDuration("bad")).toBe(0);
  });
  it("formats duration", () => {
    expect(formatDuration(5400000)).toBe("1h 30m");
  });
  it("checks requirements role", () => {
    const member: any = { roles: ["r1"], joinedAt: new Date(), user: { createdAt: new Date(Date.now() - 10 * 86400000) } };
    expect(checkRequirements(member, { requiredRole: "r2" }, "SMALL").met).toBe(false);
    expect(checkRequirements(member, { requiredRole: "r1" }, "SMALL").met).toBe(true);
  });
  it("anti-alt medium", () => {
    const member: any = { roles: [], joinedAt: new Date(), user: { createdAt: new Date() } };
    const r = checkRequirements(member, {}, "MEDIUM");
    expect(r.met).toBe(false);
    expect(r.failed).toBe("accountAge");
  });
  it("picks winners excluding left", () => {
    const w = pickWinners(["a", "b", "c"], 2, new Set(["a", "c"]));
    expect(w.length).toBe(2);
    expect(w).not.toContain("b");
  });
  it("builds embed", () => {
    const e = buildGiveawayEmbed("Prize", new Date(Date.now() + 60000), 1, {}, 5);
    expect(e.title).toContain("Prize");
  });
});
