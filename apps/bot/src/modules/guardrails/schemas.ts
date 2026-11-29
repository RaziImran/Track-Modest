// §40.7 Guardrails — pure schema/types (NO discord.js imports).
import { z } from "zod";

/** Default continuous-play threshold for the break reminder, in milliseconds (2 hours). */
export const BREAK_REMINDER_THRESHOLD_MS = 2 * 60 * 60 * 1000;

export const GuardrailSettingsSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  showDropOdds: z.boolean(),
  breakReminderEnabled: z.boolean(),
  leaderboardOptOut: z.boolean(),
  privacyOptOut: z.boolean(),
});
export type GuardrailSettings = z.infer<typeof GuardrailSettingsSchema>;

/** Repository/service dependency surface (keeps service.ts pure & unit-testable). */
export interface GuardrailsServiceDeps {
  getSettings: (_guildId: string, _userId: string) => Promise<GuardrailSettings | null>;
  saveSettings: (_settings: GuardrailSettings) => Promise<GuardrailSettings>;
}

/** Default settings applied when a member has no row yet (all protections on). */
export function emptyGuardrailSettings(guildId: string, userId: string): GuardrailSettings {
  return {
    guildId,
    userId,
    showDropOdds: true,
    breakReminderEnabled: true,
    leaderboardOptOut: false,
    privacyOptOut: false,
  };
}

/** Mutable subset of settings a user can change via /guardrails. */
export interface GuardrailSettingsPatch {
  showDropOdds?: boolean;
  breakReminderEnabled?: boolean;
  leaderboardOptOut?: boolean;
  privacyOptOut?: boolean;
}