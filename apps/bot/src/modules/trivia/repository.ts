// §27.1 Trivia repository — Prisma (GameStat model) + GuildConfig overrides.
import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_TRIVIA_SETTINGS,
  TriviaSettingsSchema,
  type TriviaSettings,
  type GameStat,
} from "./schemas.js";

/** The GameStat.game key for trivia. */
export const TRIVIA_GAME_KEY = "trivia";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export class TriviaRepository {
  // ───────────────────────────── Prisma: GameStat ─────────────────────────────

  /** Fetch a user's trivia stat row, or null if none exists yet. */
  async getStat(guildId: string, userId: string): Promise<GameStat | null> {
    const row = await prisma.gameStat.findUnique({
      where: { guildId_userId_game: { guildId, userId, game: TRIVIA_GAME_KEY } },
    });
    if (!row) return null;
    return this.mapRow(row);
  }

  /**
   * Atomically record a single game outcome for a user, incrementing the
   * matching counter (wins/losses/draws). Creates the row if absent.
   * For trivia: a "win" = highest score (or tie for highest), "loss" = not highest, "draw" = tie for highest with others.
   * We'll record based on final placement: 1st = win, tied 1st = draw, else loss.
   */
  async recordOutcome(guildId: string, userId: string, outcome: "win" | "loss" | "draw"): Promise<GameStat> {
    const row = await prisma.gameStat.upsert({
      where: { guildId_userId_game: { guildId, userId, game: TRIVIA_GAME_KEY } },
      create: {
        guildId,
        userId,
        game: TRIVIA_GAME_KEY,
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

  /** Get top N players by wins for leaderboard. */
  async getLeaderboard(guildId: string, limit = 10): Promise<GameStat[]> {
    const rows = await prisma.gameStat.findMany({
      where: { guildId, game: TRIVIA_GAME_KEY },
      orderBy: { wins: "desc" },
      take: limit,
    });
    return rows.map((row) => this.mapRow(row));
  }

  // ───────────────────────────── Settings (overrides) ─────────────────────────────

  async getSettings(guildId: string): Promise<TriviaSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = TriviaSettingsSchema.safeParse({
      enabled: asBool(overrides["games.enabled"], DEFAULT_TRIVIA_SETTINGS.enabled),
    });
    return parsed.success ? parsed.data : DEFAULT_TRIVIA_SETTINGS;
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

export const triviaRepository = new TriviaRepository();

export type { GameStat, TriviaSettings } from "./schemas.js";