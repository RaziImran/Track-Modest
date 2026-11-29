// §40.7 Guardrails — pure service layer (NO discord.js imports).
import type {
  GuardrailSettings,
  GuardrailSettingsPatch,
  GuardrailsServiceDeps,
} from "./schemas.js";
import { BREAK_REMINDER_THRESHOLD_MS, emptyGuardrailSettings } from "./schemas.js";

/** Load a member's guardrail settings, falling back to safe defaults. */
export async function getGuardrailSettings(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
): Promise<GuardrailSettings> {
  const existing = await deps.getSettings(guildId, userId);
  return existing ?? emptyGuardrailSettings(guildId, userId);
}

/** Apply a partial patch and persist the merged settings. */
export async function updateGuardrailSettings(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
  patch: GuardrailSettingsPatch,
): Promise<GuardrailSettings> {
  const base = await getGuardrailSettings(deps, guildId, userId);
  const updated: GuardrailSettings = { ...base, ...patch };
  return deps.saveSettings(updated);
}

/** Set whether drop odds are shown in the UI. */
export function setDropOdds(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
  show: boolean,
): Promise<GuardrailSettings> {
  return updateGuardrailSettings(deps, guildId, userId, { showDropOdds: show });
}

/** Enable or disable the 2-hour playtime break reminder. */
export function setBreakReminder(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
  enabled: boolean,
): Promise<GuardrailSettings> {
  return updateGuardrailSettings(deps, guildId, userId, { breakReminderEnabled: enabled });
}

/** Opt a member in or out of appearing on leaderboards. */
export function setLeaderboardOptOut(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
  optOut: boolean,
): Promise<GuardrailSettings> {
  return updateGuardrailSettings(deps, guildId, userId, { leaderboardOptOut: optOut });
}

/** Opt a member in or out of engagement DMs / privacy tracking. */
export function setPrivacyOptOut(
  deps: GuardrailsServiceDeps,
  guildId: string,
  userId: string,
  optOut: boolean,
): Promise<GuardrailSettings> {
  return updateGuardrailSettings(deps, guildId, userId, { privacyOptOut: optOut });
}

/** Pure check: should the drop odds be displayed for these settings? */
export function shouldShowDropOdds(settings: GuardrailSettings): boolean {
  return settings.showDropOdds;
}

/** Pure check: should the member appear on leaderboards? */
export function isVisibleOnLeaderboards(settings: GuardrailSettings): boolean {
  return !settings.leaderboardOptOut;
}

/**
 * Pure check: after `continuousPlayMs` of continuous game interactions, and only
 * when the break reminder is enabled, show the friendly break reminder once.
 */
export function shouldShowBreakReminder(
  settings: GuardrailSettings,
  continuousPlayMs: number,
): boolean {
  if (!settings.breakReminderEnabled) return false;
  return continuousPlayMs >= BREAK_REMINDER_THRESHOLD_MS;
}