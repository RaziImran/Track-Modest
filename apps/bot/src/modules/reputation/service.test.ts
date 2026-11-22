// §20 Reputation — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import { ReputationService, calculateRank, calculateTrustShift } from "./service.js";
import type { ReputationServiceDeps, RepSource } from "./schemas.js";

const baseDeps = (overrides: Partial<ReputationServiceDeps> = {}): ReputationServiceDeps => ({
  getMemberRep: (vi.fn() as any).mockResolvedValue(0),
  setMemberRep: (vi.fn() as any).mockResolvedValue(0),
  createRepEvent: (vi.fn() as any).mockResolvedValue(undefined),
  getDailyCap: (vi.fn() as any).mockResolvedValue(0),
  setDailyCap: (vi.fn() as any).mockResolvedValue(undefined),
  incrementDailyCap: (vi.fn() as any).mockResolvedValue(1),
  getAccountAgeDays: (vi.fn() as any).mockResolvedValue(365),
  getGuildJoinDays: (vi.fn() as any).mockResolvedValue(365),
  getThanksPairCount: (vi.fn() as any).mockResolvedValue(0),
  recordThanksPair: (vi.fn() as any).mockResolvedValue(undefined),
  getRecentThanksBetween: (vi.fn() as any).mockResolvedValue({ aToB: 0, bToA: 0 }),
  isRepFrozen: (vi.fn() as any).mockResolvedValue(false),
  getRankRoles: (vi.fn() as any).mockResolvedValue({}),
  updateRankRole: (vi.fn() as any).mockResolvedValue(undefined),
  getRecentMessages: (vi.fn() as any).mockResolvedValue([]),
  isAutoModRemovedRecently: (vi.fn() as any).mockResolvedValue(false),
  getRepEvents: (vi.fn() as any).mockResolvedValue([]),
  getLeaderboard: (vi.fn() as any).mockResolvedValue([]),
  ...overrides,
});

describe("ReputationService.award (§20.2)", () => {
  it("awards activity rep and creates RepEvent", async () => {
    const deps = baseDeps();
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "activity" as RepSource,
      baseAmount: 1,
    });
    expect(result.skipped).toBe(false);
    expect(result.delta).toBe(1);
    expect(result.newRep).toBe(1);
    expect(deps.createRepEvent).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u1",
      delta: 1,
      source: "activity",
      sourceRef: undefined,
    });
    expect(deps.setMemberRep).toHaveBeenCalledWith("g1", "u1", 1, expect.any(Date));
  });

  it("applies daily cap (§20.3)", async () => {
    const deps = baseDeps({
      getDailyCap: (vi.fn() as any).mockResolvedValue(10), // already at cap
    });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "activity" as RepSource,
      baseAmount: 5,
    });
    expect(result.capped).toBe(true);
    expect(result.delta).toBe(0);
    expect(result.newRep).toBe(0);
    expect(deps.createRepEvent).not.toHaveBeenCalled();
  });

  it("partial award when cap partially remaining", async () => {
    const deps = baseDeps({
      getDailyCap: (vi.fn() as any).mockResolvedValue(8), // 2 remaining for activity cap of 10
    });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "activity" as RepSource,
      baseAmount: 5,
    });
    expect(result.capped).toBe(false);
    expect(result.delta).toBe(2); // only remaining cap
    expect(result.newRep).toBe(2);
  });

  it("repFrozen blocks all gains (§20.3)", async () => {
    const deps = baseDeps({ isRepFrozen: (vi.fn() as any).mockResolvedValue(true) });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "activity" as RepSource,
      baseAmount: 1,
    });
    expect(result.skipped).toBe(true);
    expect(result.skipReason).toBe("repFrozen");
    expect(result.delta).toBe(0);
    expect(deps.createRepEvent).not.toHaveBeenCalled();
  });

  it("applies m_newAccount multiplier 0.5", async () => {
    const deps = baseDeps({
      getAccountAgeDays: (vi.fn() as any).mockResolvedValue(3), // < 7 days
    });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "helper" as RepSource,
      baseAmount: 10,
    });
    expect(result.delta).toBe(5);
    expect(result.newRep).toBe(5);
  });

  it("applies m_pair multiplier for thanks (0 on 3rd+)", async () => {
    const deps = baseDeps({
      getThanksPairCount: (vi.fn() as any).mockResolvedValue(2), // 3rd+ thanks between pair
    });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "thanks" as RepSource,
      baseAmount: 5,
      ref: "giver1",
    });
    expect(result.delta).toBe(0);
    expect(result.newRep).toBe(0);
  });

  it("giver negative rep blocks thanks", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(-1), // giver has negative rep
    });
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "thanks" as RepSource,
      baseAmount: 5,
      ref: "giver1",
    });
    expect(result.skipped).toBe(true);
    expect(result.skipReason).toBe("thanksGiverNegativeRep");
    expect(result.delta).toBe(0);
  });

  it("streak source is not capped (Infinity)", async () => {
    const deps = baseDeps();
    const svc = new ReputationService(deps);
    const result = await svc.award({
      guildId: "g1",
      userId: "u1",
      source: "streak" as RepSource,
      baseAmount: 25,
    });
    expect(result.capped).toBe(false);
    expect(result.delta).toBe(25);
    expect(result.newRep).toBe(25);
  });
});

describe("ReputationService.penalty (§20.4)", () => {
  it("applies penalty and floors at -500", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(-490),
    });
    const svc = new ReputationService(deps);
    const newRep = await svc.penalty("g1", "u1", -50);
    expect(newRep).toBe(-500); // floored
    expect(deps.createRepEvent).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u1",
      delta: -50,
      source: "penalty_undo",
    });
  });

  it("penalty respects repFrozen", async () => {
    const deps = baseDeps({
      isRepFrozen: (vi.fn() as any).mockResolvedValue(true),
      getMemberRep: (vi.fn() as any).mockResolvedValue(100),
    });
    const svc = new ReputationService(deps);
    const newRep = await svc.penalty("g1", "u1", -50);
    expect(newRep).toBe(100); // unchanged
    expect(deps.createRepEvent).not.toHaveBeenCalled();
  });
});

describe("ReputationService.undoPenalty (§20.4)", () => {
  it("restores rep by applying inverse delta", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(50),
    });
    const svc = new ReputationService(deps);
    // Original penalty was -50; undo applies +50
    const newRep = await svc.undoPenalty("g1", "u1", -50);
    expect(newRep).toBe(100);
    expect(deps.createRepEvent).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u1",
      delta: 50,
      source: "penalty_undo",
    });
  });
});

describe("calculateRank (§20.5)", () => {
  it.each([
    [-1, "at_risk"],
    [0, "newcomer"],
    [99, "newcomer"],
    [100, "member"],
    [499, "member"],
    [500, "regular"],
    [1999, "regular"],
    [2000, "trusted"],
    [4999, "trusted"],
    [5000, "legend"],
    [99999, "legend"],
  ])("rep %i → %s", (rep, expected) => {
    expect(calculateRank(rep).rank).toBe(expected);
  });
});

describe("calculateTrustShift (§20.6)", () => {
  it("returns +1 for negative rep", () => {
    expect(calculateTrustShift(-100, 365)).toBe(1);
  });
  it("returns -1 for Trusted with 30+ day account", () => {
    expect(calculateTrustShift(2000, 30)).toBe(-1);
    expect(calculateTrustShift(3000, 365)).toBe(-1);
  });
  it("returns 0 otherwise", () => {
    expect(calculateTrustShift(0, 365)).toBe(0);
    expect(calculateTrustShift(1500, 365)).toBe(0);
    expect(calculateTrustShift(2000, 29)).toBe(0); // account < 30 days
  });
});

describe("isCompromised (§20.6)", () => {
  it("detects compromised Trusted/Legend with 3+ same-link channels", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(2000), // Trusted
    });
    const svc = new ReputationService(deps);
    expect(await svc.isCompromised("g1", "u1", 3, false)).toBe(true);
  });

  it("detects compromised via phishing trigger", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(6000), // Legend
    });
    const svc = new ReputationService(deps);
    expect(await svc.isCompromised("g1", "u1", 1, true)).toBe(true);
  });

  it("does not flag Newcomer even with odd behavior", async () => {
    const deps = baseDeps({
      getMemberRep: (vi.fn() as any).mockResolvedValue(50), // Newcomer
    });
    const svc = new ReputationService(deps);
    expect(await svc.isCompromised("g1", "u1", 5, true)).toBe(false);
  });
});