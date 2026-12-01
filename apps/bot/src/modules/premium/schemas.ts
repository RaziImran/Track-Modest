// PLAT-07 Premium tier (§37) — Zod schemas, shared types, and the pure
// persistence/entitlement contract. NO discord.js imports in this file.
import { z } from "zod";
import { PREMIUM_FEATURES, type PremiumFeature, type PremiumLimits } from "@modest/shared";

/** A premium-gated feature key, validated against the shared feature list. */
export const PremiumFeatureSchema = z.enum(
  PREMIUM_FEATURES as unknown as [PremiumFeature, ...PremiumFeature[]],
);
export type PremiumFeatureInput = z.infer<typeof PremiumFeatureSchema>;

/**
 * Pure entitlement contract for the premium service. Implemented by a
 * repository / SKU resolver (Discord app subscriptions per §34.5, or an
 * external provider — later phase). Keeping it free of discord.js and Prisma
 * types lets the service be unit-tested in isolation.
 */
export interface PremiumServiceDeps {
  /** Resolve whether a guild currently holds an active premium entitlement. */
  isGuildPremium: (_guildId: string) => Promise<boolean>;
}

/** A resolved premium status snapshot for a guild, used to render /premium. */
export interface PremiumStatus {
  /** Whether the guild is premium. */
  premium: boolean;
  /** Premium features unlocked for the guild (empty when free). */
  features: PremiumFeature[];
  /** Resolved tier limits (free or premium). */
  limits: PremiumLimits;
}

/** Result of a feature-gating check for a guild. */
export interface FeatureGateResult {
  /** Whether the guild may use the feature. */
  allowed: boolean;
  /** Whether the guild is premium. */
  premium: boolean;
  /** The feature that was checked. */
  feature: PremiumFeature;
}