// §43 G7 Five repository — Prisma GuildConfig.overrides only.
// Persisted data: daily game state per guild per user, per-user stats.
import { getOverride, getOverrides, setOverride } from "../settings/repository.js";
import {
  FiveGameStateSchema,
  FiveSettingsSchema,
  FiveUserStatsSchema,
  DEFAULT_FIVE_SETTINGS,
  DEFAULT_FIVE_STATS,
  FIVE_SETTINGS_PATH,
  type FiveSettings,
  type FiveGameState,
  type FiveUserStats,
  fiveGameStatePath,
  fiveStatsPath,
} from "./schemas.js";

export class FiveRepository {
  // ───────────────────────────── settings ─────────────────────────────

  /** Resolve per-guild Five settings from GuildConfig overrides. */
  async getSettings(guildId: string): Promise<FiveSettings> {
    const raw = await getOverride(guildId, FIVE_SETTINGS_PATH);
    const parsed = FiveSettingsSchema.safeParse(raw ?? DEFAULT_FIVE_SETTINGS);
    return parsed.success ? parsed.data : DEFAULT_FIVE_SETTINGS;
  }

  /** Enable/disable Five and optionally set a designated channel. */
  async setSettings(guildId: string, settings: Partial<FiveSettings>): Promise<void> {
    const current = await this.getSettings(guildId);
    await setOverride(guildId, FIVE_SETTINGS_PATH, { ...current, ...settings });
  }

  /** Designate a channel for /five (and enable the game). */
  async setChannel(guildId: string, channelId: string): Promise<void> {
    await setOverride(guildId, FIVE_SETTINGS_PATH, {
      enabled: true,
      channelId,
      timezone: (await this.getSettings(guildId)).timezone,
    });
  }

  // ───────────────────────────── daily game state (per user) ─────────────────────────────

  /** Fetch the persisted game state for a user in a guild on a specific date. */
  async getGameState(guildId: string, userId: string, date: string): Promise<FiveGameState | null> {
    const raw = await getOverride(guildId, fiveGameStatePath(guildId, userId, date));
    if (raw === undefined || raw === null) return null;
    const parsed = FiveGameStateSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  /** Persist game state for a user in a guild on a specific date (create or replace). */
  async saveGameState(guildId: string, userId: string, date: string, state: FiveGameState): Promise<void> {
    await setOverride(guildId, fiveGameStatePath(guildId, userId, date), state);
  }

  // ───────────────────────────── user stats ─────────────────────────────

  /** Read a user's Five stats (defaults to empty). */
  async getStats(guildId: string, userId: string): Promise<FiveUserStats> {
    const raw = await getOverride(guildId, fiveStatsPath(userId));
    if (raw === undefined || raw === null) return DEFAULT_FIVE_STATS;
    const parsed = FiveUserStatsSchema.safeParse(raw);
    return parsed.success ? parsed.data : DEFAULT_FIVE_STATS;
  }

  /** Write a user's Five stats. */
  async setStats(guildId: string, userId: string, stats: FiveUserStats): Promise<void> {
    await setOverride(guildId, fiveStatsPath(userId), stats);
  }

  /** Update stats after a game ends (atomic read-modify-write). */
  async updateStatsAfterGame(
    guildId: string,
    userId: string,
    won: boolean,
    guessCount: number,
    date: string,
  ): Promise<FiveUserStats> {
    const stats = await this.getStats(guildId, userId);
    const { updateStats } = await import("./service.js");
    const newStats = updateStats(stats, won, guessCount, date);
    await this.setStats(guildId, userId, newStats);
    return newStats;
  }

  // ───────────────────────────── leaderboards (optional) ─────────────────────────────

  /** Get top users by win streak (reads all overrides - use sparingly). */
  async getTopStreaks(guildId: string, limit = 10): Promise<Array<{ userId: string; stats: FiveUserStats }>> {
    const all = await getOverrides(guildId);
    const entries: Array<{ userId: string; stats: FiveUserStats }> = [];

    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith("five.stats:")) {
        const userId = key.slice("five.stats:".length);
        const parsed = FiveUserStatsSchema.safeParse(value);
        if (parsed.success && parsed.data.currentStreak > 0) {
          entries.push({ userId, stats: parsed.data });
        }
      }
    }

    entries.sort((a, b) => b.stats.currentStreak - a.stats.currentStreak);
    return entries.slice(0, limit);
  }

  /** Get top users by games won. */
  async getTopWins(guildId: string, limit = 10): Promise<Array<{ userId: string; stats: FiveUserStats }>> {
    const all = await getOverrides(guildId);
    const entries: Array<{ userId: string; stats: FiveUserStats }> = [];

    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith("five.stats:")) {
        const userId = key.slice("five.stats:".length);
        const parsed = FiveUserStatsSchema.safeParse(value);
        if (parsed.success && parsed.data.gamesWon > 0) {
          entries.push({ userId, stats: parsed.data });
        }
      }
    }

    entries.sort((a, b) => b.stats.gamesWon - a.stats.gamesWon);
    return entries.slice(0, limit);
  }
}

export const fiveRepository = new FiveRepository();
