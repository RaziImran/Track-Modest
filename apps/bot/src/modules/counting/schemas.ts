// §43 G13 Counting — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** Persisted counter state for one counting channel (stored in GuildConfig.overrides). */
export const CountingStateSchema = z.object({
  /** Last successfully counted number; 0 means nothing counted yet / reset. */
  count: z.number().int().min(0),
  /** UserId of the last contributor, or null after a reset. */
  lastUserId: z.string().nullable(),
  /** Best count ever reached on this channel. */
  highScore: z.number().int().min(0),
  /**
   * Optional snapshot of a broken streak awaiting a save-token spend:
   * the count to restore and when it broke.
   */
  savePending: z
    .object({
      count: z.number().int().min(0),
      brokenAt: z.number().int().min(0),
    })
    .optional(),
  updatedAt: z.number().int().min(0),
});
export type CountingState = z.infer<typeof CountingStateSchema>;

/** Per-guild counting settings (stored in GuildConfig.overrides at COUNTING_SETTINGS_PATH). */
export const CountingSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  channelId: z.string().nullable().optional(),
});
export type CountingSettings = z.infer<typeof CountingSettingsSchema>;

export const DEFAULT_COUNTING_SETTINGS: CountingSettings = {
  enabled: false,
  channelId: null,
};

/** Override path for per-guild counting settings. */
export const COUNTING_SETTINGS_PATH = "counting.settings";

/** Override path for the counter state of a channel. */
export function countingStatePath(channelId: string): string {
  return `counting.state:${channelId}`;
}

/** Override path for a user's save-token balance (guild-scoped via setOverride). */
export function countingTokensPath(userId: string): string {
  return `counting.tokens:${userId}`;
}
