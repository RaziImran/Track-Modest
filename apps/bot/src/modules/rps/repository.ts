// §27.4 Rock-paper-scissors repository — Prisma (GameStat model) + GuildConfig
// overrides. Mini-game state is in-memory (not persisted, §27.8); only the
// aggregate win/loss/draw stats are stored, keyed by (guild, user, "rps").
import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_RPS_SETTINGS,
  RpsSettingsSchema,
  type GameStat,
  type Outcome,
  type RpsSettings,
} from "./schemas.js";

/** The GameStat.game key for rock-paper-scissors. */
export const RPS_GAME_KEY = "rps";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export class RpsRepository {
  // ───────────────────────────── Prisma: GameStat ─────────────────────────────

  /** Fetch a user's RPS stat row, or null if none exists yet. */
  async getStat(guildId: string, userId: string): Promise<GameStat | null> {
    const row = await prisma.gameStat.findUnique({
      where: { guildId_userId_game: { guildId, userId, game: RPS_GAME_KEY } },
    });
    if (!row) return null;
    return this.mapRow(row);
  }

  /**
   * Atomically record a single game outcome for a user, incrementing the
   * matching counter (wins/losses/draws). Creates the row if absent.
   */
  async recordOutcome(guildId: string, userId: string, outcome: Outcome): Promise<GameStat> {
    const row = await prisma.gameStat.upsert({
      where: { guildId_userId_game: { guildId, userId, game: RPS_GAME_KEY } },
      create: {
        guildId,
        userId,
        game: RPS_GAME_KEY,
        wins: outcome === "win" ? 1 : 0,
        losses: outcome === "loss" ? 1 : 0,
        draws: outcome === "draw" ? 1 : 0,
      },
      update: {
        wins: outcome === "win" ? { increment: 1 } : undefined,
        losses: outcome === "loss" ? { increment: 1 } : undefined,
        draws: outcome === "draw" ? { increment: 1 } : undefined,
      },
    });
    return this.mapRow(row);
  }

  // ───────────────────────────── Settings (overrides) ─────────────────────────────

  async getSettings(guildId: string): Promise<RpsSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = RpsSettingsSchema.safeParse({
      enabled: asBool(overrides["games.enabled"], DEFAULT_RPS_SETTINGS.enabled),
    });
    return parsed.success ? parsed.data : DEFAULT_RPS_SETTINGS;
  }

  async setEnabled(guildId: string, enabled: boolean): Promise<void> {
    await setOverride(guildId, "games.enabled", enabled);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private mapRow(row: {
    guildId: string;
    userId: string;
    game: string;
    wins: number;
    losses: number;
    draws: number;
    best: number;
  }): GameStat {
    return {
      guildId: row.guildId,
      userId: row.userId,
      game: row.game,
      wins: row.wins,
      losses: row.losses,
      draws: row.draws,
      best: row.best,
    };
  }
}

export const rpsRepository = new RpsRepository();

export type { GameStat, RpsSettings, Outcome } from "./schemas.js";