// PLAT-07 Premium tier (§37) — pure service layer (NO discord.js / Prisma).
//
// Premium sells convenience, AI capacity and cosmetics only. Moderation and
// safety are NEVER gated here (hard rule #7). The entitlement lookup is injected
// via PremiumServiceDeps so this layer stays deterministic and unit-testable;
// the actual SKU / subscription resolver lives in the repository layer.
import { allowsFeature, featuresFor, limitsFor } from "@modest/shared";
import type {
  FeatureGateResult,
  PremiumServiceDeps,
  PremiumStatus,
} from "./schemas.js";
import type { PremiumFeature } from "@modest/shared";

/**
 * Build a premium status snapshot from a resolved entitlement flag. Pure.
 * Free guilds get an empty feature list and the free-tier limits.
 */
export function buildPremiumStatus(premium: boolean): PremiumStatus {
  return {
    premium,
    features: featuresFor(premium),
    limits: limitsFor(premium),
  };
}

/**
 * Resolve the full premium status for a guild by consulting the injected
 * entitlement source. Free is the safe default when no entitlement is found.
 */
export async function getPremiumStatus(
  deps: PremiumServiceDeps,
  guildId: string,
): Promise<PremiumStatus> {
  const premium = await deps.isGuildPremium(guildId);
  return buildPremiumStatus(premium);
}

/**
 * Check whether a guild may use a specific premium feature. Pure gate logic
 * (allowsFeature) applied to the resolved entitlement. Unknown / paywall-forbidden
 * features are refused by allowsFeature.
 */
export async function checkFeatureAccess(
  deps: PremiumServiceDeps,
  guildId: string,
  feature: PremiumFeature,
): Promise<FeatureGateResult> {
  const premium = await deps.isGuildPremium(guildId);
  return {
    allowed: allowsFeature(premium, feature),
    premium,
    feature,
  };
}