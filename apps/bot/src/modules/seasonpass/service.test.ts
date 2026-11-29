import { describe, it, expect } from "vitest";
import { SeasonPassService } from "./service.js";
import type { SeasonServiceDeps, Season } from "./schemas.js";

const season: Season = { seasonId: "s1", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isActive: true, tierCount: 3 };

function makeDeps() {
  const store = new Map();
  const deps: SeasonServiceDeps = {
    getSeason: async (id) => (id === "s1" ? season : null),
    getActiveSeason: async () => season,
    getProgress: async (g,u,s) => store.get(g+":"+u+":"+s) ?? null,
    upsertProgress: async (p) => { store.set(p.guildId+":"+p.userId+":"+p.seasonId, p); },
    claimTier: async (g,u,s,t) => {
      const p = store.get(g+":"+u+":"+s);
      if (!p || p.claimedTiers.includes(t)) return false;
      p.claimedTiers.push(t);
      return true;
    },
  };
  return deps;
}

describe("SeasonPassService", () => {
  it("isSeasonActive", () => {
    const svc = new SeasonPassService(makeDeps());
    expect(svc.isSeasonActive(season, new Date("2026-06-01"))).toBe(true);
    expect(svc.isSeasonActive(null)).toBe(false);
  });
  it("addSeasonXp + tier", async () => {
    const svc = new SeasonPassService(makeDeps());
    await svc.addSeasonXp("g","u","s1", 250);
    const p = await svc.getProgress("g","u","s1");
    expect(p.seasonXp).toBe(250);
    expect(svc.getCurrentTier(p, 3)).toBe(2);
  });
  it("claimTier", async () => {
    const svc = new SeasonPassService(makeDeps());
    await svc.addSeasonXp("g","u","s1", 150);
    const r = await svc.claimTier("g","u","s1", 1);
    expect(r.ok).toBe(true);
    const r2 = await svc.claimTier("g","u","s1", 1);
    expect(r2.skipped).toBe(true);
  });
  it("getAvailableTiers", async () => {
    const svc = new SeasonPassService(makeDeps());
    await svc.addSeasonXp("g","u","s1", 250);
    const p = await svc.getProgress("g","u","s1");
    expect(svc.getAvailableTiers(p,3)).toEqual([1,2]);
  });
});
