/**
 * Premium tier feature gating (§37) — PURE logic.
 *
 * NO discord.js, NO Prisma, NO network. Premium sells convenience, AI capacity
 * and cosmetics only. Hard rule #7: safety features are NEVER paywalled, and
 * hard rule #6: no real-money gambling / paid loot boxes / buying power. The
 * feature set below is therefore restricted to AI capacity, feed/backup limits
 * and cosmetic convenience — moderation and safety are intentionally absent.
 *
 * Premium entitlement is resolved elsewhere (Discord app subscriptions / SKUs
 * per §34.5, or an external provider — later phase). This module exposes:
 *   • a tiny in-memory entitlement registry (set by the bot at boot / on SKU
 *     events) so the rest of the codebase can call the simple guildId-based
 *     API, and
 *   • pure `premium`-boolean core helpers that are trivially unit-testable.
 */

/** A premium-gated capability. Each maps to a convenience/AI/cosmetic limit. */
export type PremiumFeature =
  | "nova_text_daily_limit"
  | "nova_voice_minutes"
  | "live_translation"
  | "call_summaries"
  | "video_file_reading"
  | "extra_social_feeds"
  | "extra_backup_retention"
  | "shopkeeper_offline_cap"
  | "private_worlds"
  | "custom_nova_voice";

/** The full, ordered list of premium features (premium unlocks all of them). */
export const PREMIUM_FEATURES: readonly PremiumFeature[] = [
  "nova_text_daily_limit",
  "nova_voice_minutes",
  "live_translation",
  "call_summaries",
  "video_file_reading",
  "extra_social_feeds",
  "extra_backup_retention",
  "shopkeeper_offline_cap",
  "private_worlds",
  "custom_nova_voice",
];

/**
 * Features that must NEVER be gated behind premium (hard rule #7 — safety, and
 * the moderation/protection baseline that is free for everyone). Exposed so a
 * caller can assert a feature is not paywallable before gating it.
 */
export const NEVER_PAYWALLED: readonly string[] = [
  "moderation",
  "automod",
  "antiraid",
  "antinuke",
  "safety",
  "verification",
  "case_history",
  "appeals",
];

/** Resolved numeric/boolean limits for a tier (§37 table). */
export interface PremiumLimits {
  /** Nova text messages per guild per day. */
  novaTextDaily: number;
  /** Nova voice minutes per guild per day. */
  novaVoiceMinutes: number;
  /** Maximum social feeds a guild may configure. */
  socialFeeds: number;
  /** Number of backups retained. */
  backupRetention: number;
  /** Shopkeeper offline earnings cap, hours (cosmetic convenience only). */
  shopkeeperOfflineCapHours: number;
  /** Private Hollowdeep worlds per user. */
  privateWorlds: number;
  /** Live translation (premium only). */
  liveTranslation: boolean;
  /** Call summaries (premium only). */
  callSummaries: boolean;
  /** Video & Office file reading (premium only). */
  videoFileReading: boolean;
  /** Custom Nova voice via webhook (premium only). */
  customNovaVoice: boolean;
}

/** Free-tier limits (§37). */
export const FREE_LIMITS: Readonly<PremiumLimits> = Object.freeze({
  novaTextDaily: 300,
  novaVoiceMinutes: 30,
  socialFeeds: 5,
  backupRetention: 4,
  shopkeeperOfflineCapHours: 8,
  privateWorlds: 1,
  liveTranslation: false,
  callSummaries: false,
  videoFileReading: false,
  customNovaVoice: false,
});

/** Premium-tier limits (§37). */
export const PREMIUM_LIMITS: Readonly<PremiumLimits> = Object.freeze({
  novaTextDaily: 3000,
  novaVoiceMinutes: 300,
  socialFeeds: 50,
  backupRetention: 20,
  shopkeeperOfflineCapHours: 12,
  privateWorlds: 3,
  liveTranslation: true,
  callSummaries: true,
  videoFileReading: true,
  customNovaVoice: true,
});

/** In-memory entitlement registry, populated by the bot from its SKU source. */
const premiumGuilds = new Set<string>();

/**
 * Replace the premium entitlement registry (e.g. at boot or after a Discord SKU
 * subscription sync). Pure with respect to I/O — callers own the data source.
 */
export function setPremiumGuilds(guildIds: Iterable<string>): void {
  premiumGuilds.clear();
  for (const id of guildIds) premiumGuilds.add(id);
}

/** True when a feature key is a known, premium-gateable feature. */
export function isPremiumFeature(feature: string): feature is PremiumFeature {
  return (PREMIUM_FEATURES as readonly string[]).includes(feature);
}

// ── Pure core (premium boolean in, deterministic result out) ────────────────

/** The list of premium features unlocked for the given tier. */
export function featuresFor(premium: boolean): PremiumFeature[] {
  return premium ? [...PREMIUM_FEATURES] : [];
}

/** Whether the given tier may use a feature. Unknown features are refused. */
export function allowsFeature(premium: boolean, feature: PremiumFeature): boolean {
  if (!isPremiumFeature(feature)) return false;
  return premium;
}

/** Resolved limits for the given tier. */
export function limitsFor(premium: boolean): PremiumLimits {
  return premium ? PREMIUM_LIMITS : FREE_LIMITS;
}

// ── Registry-backed public API (guildId based) ──────────────────────────────

/** True when the guild has an active premium entitlement. */
export function isPremium(guildId: string): boolean {
  return premiumGuilds.has(guildId);
}

/** Premium features unlocked for the guild (empty for free guilds). */
export function premiumFeatures(guildId: string): PremiumFeature[] {
  return featuresFor(isPremium(guildId));
}

/** Whether the guild may use a specific premium feature. */
export function canUseFeature(guildId: string, feature: PremiumFeature): boolean {
  return allowsFeature(isPremium(guildId), feature);
}

/** Resolved limits for the guild's tier. */
export function getPremiumLimits(guildId: string): PremiumLimits {
  return limitsFor(isPremium(guildId));
}