// §43 G13 Counting repository — Prisma GuildConfig.overrides only.
// Persisted data: counter state + high score per channel, save tokens per user.
// No per-message session (§27.8); state is read/written per counting message.
import { getOverride, getOverrides, setOverride } from "../settings/repository.js";
import {
  CountingStateSchema,
  CountingSettingsSchema,
  DEFAULT_COUNTING_SETTINGS,
  COUNTING_SETTINGS_PATH,
  type CountingSettings,
  type CountingState,
  countingStatePath,
  countingTokensPath,
} from "./schemas.js";

export class CountingRepository {
  // ───────────────────────────── settings ─────────────────────────────

  /** Resolve per-guild counting settings from GuildConfig overrides. */
  async getSettings(guildId: string): Promise<CountingSettings> {
    const raw = await getOverride(guildId, COUNTING_SETTINGS_PATH);
    const parsed = CountingSettingsSchema.safeParse(raw ?? DEFAULT_COUNTING_SETTINGS);
    return parsed.success ? parsed.data : DEFAULT_COUNTING_SETTINGS;
  }

  /** Designate a channel as this guild's counting channel (and enable counting). */
  async setChannel(guildId: string, channelId: string): Promise<void> {
    await setOverride(guildId, COUNTING_SETTINGS_PATH, {
      enabled: true,
      channelId,
    });
  }

  // ───────────────────────────── counter state ─────────────────────────────

  /** Fetch the persisted counter state for a channel, or null if none exists. */
  async getState(guildId: string, channelId: string): Promise<CountingState | null> {
    const raw = await getOverride(guildId, countingStatePath(channelId));
    if (raw === undefined || raw === null) return null;
    const parsed = CountingStateSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  /** Persist counter state for a channel (create or replace). */
  async saveState(guildId: string, channelId: string, state: CountingState): Promise<void> {
    await setOverride(guildId, countingStatePath(channelId), state);
  }

  // ───────────────────────────── save tokens ─────────────────────────────

  /** Read a user's save-token balance (defaults to 0). */
  async getTokens(guildId: string, userId: string): Promise<number> {
    const raw = await getOverride(guildId, countingTokensPath(userId));
    const n = Number.parseInt(String(raw ?? 0), 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  /** Write a user's save-token balance (clamped at 0). */
  async setTokens(guildId: string, userId: string, tokens: number): Promise<void> {
    await setOverride(guildId, countingTokensPath(userId), Math.max(0, Math.trunc(tokens)));
  }

  /** Award one save token; returns the new balance. */
  async addToken(guildId: string, userId: string): Promise<number> {
    const current = await this.getTokens(guildId, userId);
    const next = current + 1;
    await this.setTokens(guildId, userId, next);
    return next;
  }

  /** Spend one save token; returns whether it succeeded and the new balance. */
  async spendToken(guildId: string, userId: string): Promise<{ ok: boolean; tokens: number }> {
    const current = await this.getTokens(guildId, userId);
    if (current < 1) return { ok: false, tokens: 0 };
    const next = current - 1;
    await this.setTokens(guildId, userId, next);
    return { ok: true, tokens: next };
  }
}

export const countingRepository = new CountingRepository();

// Exported for tests that want to inspect override paths without hitting Prisma.
export { getOverrides };
export type { CountingSettings, CountingState } from "./schemas.js";
