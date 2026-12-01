// PLAT-07 Premium tier (§37) — pure premium gating tests.
import { describe, it, expect, beforeEach } from "vitest";
import {
  isPremium,
  premiumFeatures,
  canUseFeature,
  getPremiumLimits,
  featuresFor,
  allowsFeature,
  limitsFor,
  isPremiumFeature,
  setPremiumGuilds,
  PREMIUM_FEATURES,
  NEVER_PAYWALLED,
  FREE_LIMITS,
  PREMIUM_LIMITS,
  type PremiumFeature,
} from "./premium.js";

describe("setPremiumGuilds / isPremium (registry)", () => {
  beforeEach(() => setPremiumGuilds([]));

  it("treats an empty registry as all-free", () => {
    expect(isPremium("g1")).toBe(false);
  });

  it("marks listed guilds as premium", () => {
    setPremiumGuilds(["g1", "g2"]);
    expect(isPremium("g1")).toBe(true);
    expect(isPremium("g2")).toBe(true);
    expect(isPremium("g3")).toBe(false);
  });

  it("replaces (not merges) the registry on each call", () => {
    setPremiumGuilds(["g1"]);
    setPremiumGuilds(["g2"]);
    expect(isPremium("g1")).toBe(false);
    expect(isPremium("g2")).toBe(true);
  });
});

describe("featuresFor / allowsFeature (pure core)", () => {
  it("unlocks all features for premium and none for free", () => {
    expect(featuresFor(true)).toEqual([...PREMIUM_FEATURES]);
    expect(featuresFor(false)).toEqual([]);
  });

  it("allows any known feature only for premium", () => {
    for (const feature of PREMIUM_FEATURES) {
      expect(allowsFeature(true, feature)).toBe(true);
      expect(allowsFeature(false, feature)).toBe(false);
    }
  });

  it("refuses an unknown feature regardless of tier", () => {
    expect(allowsFeature(true, "moderation" as PremiumFeature)).toBe(false);
    expect(allowsFeature(false, "bogus" as PremiumFeature)).toBe(false);
  });
});

describe("limitsFor (pure core)", () => {
  it("returns the §37 free limits for free", () => {
    expect(limitsFor(false)).toEqual(FREE_LIMITS);
    expect(FREE_LIMITS.novaTextDaily).toBe(300);
    expect(FREE_LIMITS.socialFeeds).toBe(5);
    expect(FREE_LIMITS.backupRetention).toBe(4);
    expect(FREE_LIMITS.liveTranslation).toBe(false);
  });

  it("returns the §37 premium limits for premium", () => {
    expect(limitsFor(true)).toEqual(PREMIUM_LIMITS);
    expect(PREMIUM_LIMITS.novaTextDaily).toBe(3000);
    expect(PREMIUM_LIMITS.socialFeeds).toBe(50);
    expect(PREMIUM_LIMITS.backupRetention).toBe(20);
    expect(PREMIUM_LIMITS.liveTranslation).toBe(true);
  });
});

describe("isPremiumFeature", () => {
  it("recognises known features and rejects everything else", () => {
    expect(isPremiumFeature("private_worlds")).toBe(true);
    expect(isPremiumFeature("moderation")).toBe(false);
    expect(isPremiumFeature("safety")).toBe(false);
  });
});

describe("registry-backed public API", () => {
  beforeEach(() => setPremiumGuilds([]));

  it("premiumFeatures / canUseFeature / getPremiumLimits reflect a free guild", () => {
    expect(premiumFeatures("g1")).toEqual([]);
    expect(canUseFeature("g1", "extra_backup_retention")).toBe(false);
    expect(getPremiumLimits("g1")).toEqual(FREE_LIMITS);
  });

  it("premiumFeatures / canUseFeature / getPremiumLimits reflect a premium guild", () => {
    setPremiumGuilds(["g1"]);
    expect(premiumFeatures("g1")).toEqual([...PREMIUM_FEATURES]);
    expect(canUseFeature("g1", "custom_nova_voice")).toBe(true);
    expect(getPremiumLimits("g1")).toEqual(PREMIUM_LIMITS);
  });
});

describe("hard rule #7 — safety is never paywalled", () => {
  it("lists moderation/safety as never-paywalled and not premium features", () => {
    expect(NEVER_PAYWALLED).toContain("moderation");
    expect(NEVER_PAYWALLED).toContain("safety");
    for (const blocked of NEVER_PAYWALLED) {
      expect(isPremiumFeature(blocked)).toBe(false);
      expect(allowsFeature(true, blocked as PremiumFeature)).toBe(false);
    }
  });
});