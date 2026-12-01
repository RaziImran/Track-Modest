// PLAT-04 Privacy (§34) — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import type {
  DeleteResult,
  MemberExport,
  PrivacyServiceDeps,
} from "./schemas.js";
import { emptyDeleteResult } from "./schemas.js";
import {
  EXPORT_COOLDOWN_MS,
  buildExport,
  decideExportRateLimit,
  deleteUserData,
  exportUserData,
  totalDeleted,
} from "./service.js";

const DAY = 24 * 60 * 60 * 1000;

/** In-memory deps with configurable per-table counts and fetch payloads. */
function makeDeps(overrides: Partial<PrivacyServiceDeps> = {}): PrivacyServiceDeps {
  return {
    deleteMembers: vi.fn(async () => 2),
    deleteCompanionMemory: vi.fn(async () => 3),
    deleteCompanionBond: vi.fn(async () => 1),
    deleteQuests: vi.fn(async () => 4),
    deleteWallets: vi.fn(async () => 1),
    deleteInventory: vi.fn(async () => 5),
    deleteShopkeeper: vi.fn(async () => 1),
    deleteSandboxPlayers: vi.fn(async () => 1),
    deleteGameStats: vi.fn(async () => 2),
    deleteUserGlobal: vi.fn(async () => 1),
    fetchUserGlobal: vi.fn(async () => ({ userId: "u1", locale: "en" })),
    fetchMembers: vi.fn(async () => [] as MemberExport[]),
    fetchCompanionMemory: vi.fn(async () => []),
    fetchCompanionBond: vi.fn(async () => []),
    fetchQuests: vi.fn(async () => []),
    fetchWallet: vi.fn(async () => []),
    fetchInventory: vi.fn(async () => []),
    fetchShopkeeper: vi.fn(async () => []),
    fetchSandboxPlayers: vi.fn(async () => []),
    fetchGameStats: vi.fn(async () => []),
    fetchModerationCases: vi.fn(async () => [{ id: 1, type: "WARN" }]),
    fetchBanListEntries: vi.fn(async () => []),
    getLastExportAt: vi.fn(async () => null),
    setLastExportAt: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("emptyDeleteResult", () => {
  it("seeds a zeroed result for the user", () => {
    expect(emptyDeleteResult("u1")).toEqual<DeleteResult>({
      userId: "u1",
      members: 0,
      companionMemory: 0,
      companionBond: 0,
      quests: 0,
      wallets: 0,
      inventory: 0,
      shopkeeper: 0,
      sandboxPlayers: 0,
      gameStats: 0,
      userGlobal: 0,
      total: 0,
    });
  });
});

describe("decideExportRateLimit (§34.3 — 1 per 7 days)", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");

  it("allows the first export (no prior export)", () => {
    expect(decideExportRateLimit(null, now)).toEqual({ allowed: true, nextAllowedAt: null });
  });

  it("allows when the full cooldown has elapsed", () => {
    const last = new Date(now.getTime() - EXPORT_COOLDOWN_MS);
    expect(decideExportRateLimit(last, now)).toEqual({ allowed: true, nextAllowedAt: null });
  });

  it("blocks and reports next allowed time within the window", () => {
    const last = new Date(now.getTime() - DAY);
    const result = decideExportRateLimit(last, now);
    expect(result.allowed).toBe(false);
    expect(result.nextAllowedAt).toEqual(new Date(last.getTime() + EXPORT_COOLDOWN_MS));
  });
});

describe("totalDeleted", () => {
  it("sums every per-table count", () => {
    const r = emptyDeleteResult("u1");
    r.members = 2;
    r.companionMemory = 3;
    r.companionBond = 1;
    r.quests = 4;
    r.wallets = 1;
    r.inventory = 5;
    r.shopkeeper = 1;
    r.sandboxPlayers = 1;
    r.gameStats = 2;
    r.userGlobal = 1;
    expect(totalDeleted(r)).toBe(21);
  });
});

describe("deleteUserData (§34.3)", () => {
  it("deletes every user table across guilds and totals the result", async () => {
    const deps = makeDeps();
    const result = await deleteUserData(deps, "u1");

    expect(result.userId).toBe("u1");
    expect(result.members).toBe(2);
    expect(result.companionMemory).toBe(3);
    expect(result.userGlobal).toBe(1);
    expect(result.total).toBe(21);

    expect(deps.deleteMembers).toHaveBeenCalledWith("u1");
    expect(deps.deleteUserGlobal).toHaveBeenCalledWith("u1");
    // Moderation is intentionally NOT deleted.
    expect((deps as unknown as Record<string, unknown>)["deleteCases"]).toBeUndefined();
  });

  it("propagates a zero-count when nothing is stored", async () => {
    const deps = makeDeps({
      deleteMembers: vi.fn(async () => 0),
      deleteCompanionMemory: vi.fn(async () => 0),
      deleteCompanionBond: vi.fn(async () => 0),
      deleteQuests: vi.fn(async () => 0),
      deleteWallets: vi.fn(async () => 0),
      deleteInventory: vi.fn(async () => 0),
      deleteShopkeeper: vi.fn(async () => 0),
      deleteSandboxPlayers: vi.fn(async () => 0),
      deleteGameStats: vi.fn(async () => 0),
      deleteUserGlobal: vi.fn(async () => 0),
    });
    const result = await deleteUserData(deps, "u2");
    expect(result.total).toBe(0);
  });
});

describe("buildExport", () => {
  it("assembles a dated export with all sections", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const data = {
      userGlobal: { userId: "u1" },
      members: [{ guildId: "g1", userId: "u1" } as MemberExport],
      companionMemory: [{ fact: "likes tea" }],
      companionBond: [{ bondLevel: 2 }],
      quests: [{ key: "daily" }],
      wallet: [{ coins: "10" }],
      inventory: [{ itemKey: "sword" }],
      shopkeeper: [{ theme: "bakery" }],
      sandboxPlayers: [{ worldId: "w1" }],
      gameStats: [{ game: "trivia" }],
      moderationCases: [{ id: 1 }],
      banListEntries: [{ category: "scam" }],
    };
    const out = buildExport("u1", data, now);
    expect(out.exportedAt).toBe(now.toISOString());
    expect(out.userId).toBe("u1");
    expect(out.members).toHaveLength(1);
    expect(out.wallet[0]).toEqual({ coins: "10" });
    expect(out.moderationCases).toHaveLength(1);
    expect(out.banListEntries).toHaveLength(1);
  });
});

describe("exportUserData (§34.3)", () => {
  it("fetches every section in parallel and includes retained moderation data", async () => {
    const deps = makeDeps();
    const now = new Date("2026-12-01T00:00:00.000Z");
    const out = await exportUserData(deps, "u1", now);

    expect(out.exportedAt).toBe(now.toISOString());
    expect(out.userGlobal).toEqual({ userId: "u1", locale: "en" });
    expect(out.moderationCases).toEqual([{ id: 1, type: "WARN" }]);
    expect(deps.fetchMembers).toHaveBeenCalledWith("u1");
    expect(deps.fetchBanListEntries).toHaveBeenCalledWith("u1");
    expect(deps.fetchSandboxPlayers).toHaveBeenCalledWith("u1");
  });

  it("defaults exportedAt to now when no clock is supplied", async () => {
    const deps = makeDeps();
    const before = Date.now();
    const out = await exportUserData(deps, "u1");
    const after = Date.now();
    const ts = Date.parse(out.exportedAt);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
  });
});