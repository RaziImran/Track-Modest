// PLAT-07 Premium tier (§37) — pure service layer tests.
import { describe, it, expect, vi } from "vitest";
import { FREE_LIMITS, PREMIUM_LIMITS, PREMIUM_FEATURES } from "@modest/shared";
import type { PremiumServiceDeps } from "./schemas.js";
import {
  buildPremiumStatus,
  checkFeatureAccess,
  getPremiumStatus,
} from "./service.js";

function makeDeps(premium: boolean): PremiumServiceDeps {
  return { isGuildPremium: vi.fn(async () => premium) };
}

describe("buildPremiumStatus (§37)", () => {
  it("returns free limits and no features for a free guild", () => {
    const status = buildPremiumStatus(false);
    expect(status.premium).toBe(false);
    expect(status.features).toEqual([]);
    expect(status.limits).toEqual(FREE_LIMITS);
  });

  it("returns premium limits and every feature for a premium guild", () => {
    const status = buildPremiumStatus(true);
    expect(status.premium).toBe(true);
    expect(status.features).toEqual([...PREMIUM_FEATURES]);
    expect(status.limits).toEqual(PREMIUM_LIMITS);
  });
});

describe("getPremiumStatus (§37)", () => {
  it("resolves premium via the injected entitlement source", async () => {
    const deps = makeDeps(true);
    const status = await getPremiumStatus(deps, "g1");
    expect(deps.isGuildPremium).toHaveBeenCalledWith("g1");
    expect(status.premium).toBe(true);
    expect(status.limits.novaTextDaily).toBe(PREMIUM_LIMITS.novaTextDaily);
  });

  it("defaults to free when no entitlement is found", async () => {
    const status = await getPremiumStatus(makeDeps(false), "g2");
    expect(status.premium).toBe(false);
    expect(status.features).toEqual([]);
  });
});

describe("checkFeatureAccess (§37)", () => {
  it("allows a premium feature for a premium guild", async () => {
    const result = await checkFeatureAccess(makeDeps(true), "g1", "extra_social_feeds");
    expect(result).toEqual({
      allowed: true,
      premium: true,
      feature: "extra_social_feeds",
    });
  });

  it("denies a premium feature for a free guild", async () => {
    const result = await checkFeatureAccess(makeDeps(false), "g2", "live_translation");
    expect(result.allowed).toBe(false);
    expect(result.premium).toBe(false);
    expect(result.feature).toBe("live_translation");
  });

  it("denies every premium feature for a free guild", async () => {
    for (const feature of PREMIUM_FEATURES) {
      const result = await checkFeatureAccess(makeDeps(false), "g3", feature);
      expect(result.allowed).toBe(false);
    }
  });
});