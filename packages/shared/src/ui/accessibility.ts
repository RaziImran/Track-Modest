// Accessibility helpers (§39.9).
//
// Pure logic only — no discord.js imports — so it is fully unit-testable and
// reused by the classic embed panels (`panels.ts`) and Components V2 helpers.
//
// Spec §39.9:
//  - Never convey meaning with colour alone (add icons/text).
//  - Every image card has an alt-text summary in the text display under it.
//  - Emoji-only buttons must have a text label too (mobile screen readers).
//  - Respect a per-user setting `ui.reducedMotion` (no edit animations, no GIFs).

import type { UserPreferenceKey, UserUiPreferences } from "../types.js";

// ───────────────────────────── Per-user preferences ─────────────────────────────

/** Default value for every per-user preference when the user has not set one. */
export const DEFAULT_USER_PREFERENCES: Record<UserPreferenceKey, boolean> = {
  // Animations/GIFs are enabled unless a user explicitly opts out (§39.9).
  "ui.reducedMotion": false,
};

/**
 * Resolve a single per-user preference, falling back to the default when the
 * user has no stored value (or a non-boolean value). Mirrors the config-engine
 * resolver pattern but for per-user (not per-guild) settings.
 */
export function resolveUserPreference(
  preferences: UserUiPreferences | null | undefined,
  key: UserPreferenceKey,
): boolean {
  const value = preferences?.[key];
  return typeof value === "boolean" ? value : DEFAULT_USER_PREFERENCES[key];
}

/**
 * Resolve whether the given user wants reduced motion (§39.9). When `true`,
 * callers must suppress edit animations and never send GIFs.
 */
export function resolveReducedMotion(
  preferences: UserUiPreferences | null | undefined,
): boolean {
  return resolveUserPreference(preferences, "ui.reducedMotion");
}

// ───────────────────────────── Colour is never the only cue ─────────────────────────────

/** Semantic tones used to pair a colour with an icon/text cue (§39.9). */
export type MeaningTone = "success" | "danger" | "warning" | "info" | "neutral";

/** Icon paired with each tone so meaning never relies on colour alone. */
export const TONE_ICONS: Record<MeaningTone, string> = {
  success: "✅",
  danger: "⛔",
  warning: "⚠️",
  info: "ℹ️",
  neutral: "•",
};

/** Return the icon for a tone, defaulting to a neutral bullet. */
export function toneIcon(tone: MeaningTone): string {
  return TONE_ICONS[tone] ?? TONE_ICONS.neutral;
}

/**
 * Prefix text with its tone icon so a colour cue always carries a non-colour
 * (icon + text) equivalent for screen readers and colour-blind users (§39.9).
 */
export function withToneIcon(text: string, tone: MeaningTone): string {
  const body = typeof text === "string" ? text : "";
  return `${toneIcon(tone)} ${body}`.trim();
}

// ───────────────────────────── Image alt text ─────────────────────────────

/**
 * Resolve the alt-text summary for an image card (§39.9). Returns the trimmed
 * alt text, or the provided fallback, or `null` when neither is usable so the
 * caller can decide whether to render a description line.
 */
export function resolveAltText(
  altText?: string | null,
  fallback?: string | null,
): string | null {
  const primary = typeof altText === "string" ? altText.trim() : "";
  if (primary.length > 0) return primary;
  const secondary = typeof fallback === "string" ? fallback.trim() : "";
  return secondary.length > 0 ? secondary : null;
}

// ───────────────────────────── Button text labels ─────────────────────────────

/**
 * Fallback text label used when a button would otherwise be emoji-only, so
 * mobile screen readers always announce something meaningful (§39.9).
 */
export const FALLBACK_BUTTON_LABEL = "Action";

/**
 * Guarantee a non-empty button label (§39.9). A real label is trimmed and kept;
 * an empty/whitespace label (including emoji-only buttons) yields a non-empty
 * fallback text label.
 */
export function ensureButtonLabel(
  label?: string | null,
  _emoji?: string | null,
): string {
  void _emoji;
  const trimmed = typeof label === "string" ? label.trim() : "";
  return trimmed.length > 0 ? trimmed : FALLBACK_BUTTON_LABEL;
}