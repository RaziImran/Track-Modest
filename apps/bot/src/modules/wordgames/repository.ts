// §27.2 Word games repository — Prisma (GameStat model) + GuildConfig overrides.
import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_WORDGAMES_SETTINGS,
  WordGamesSettingsSchema,
  type WordGamesSettings,
  type GameStat,
} from "./schemas.js";

/** GameStat.game keys for the three word games. */
export const HANGMAN_GAME_KEY = "hangman";
export const WORDCHAIN_GAME_KEY = "wordchain";
export const ANAGRAM_GAME_KEY = "anagram";

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export class WordGamesRepository {
  // ───────────────────────────── Prisma: GameStat ─────────────────────────────

  /** Fetch a user's stat row for a given game key, or null. */
  async getStat(guildId: string, userId: string, gameKey: string): Promise<GameStat | null> {
    const row = await prisma.gameStat.findUnique({
      where: { guildId_userId_game: { guildId, userId, game: gameKey } },
    });
    if (!row) return null;
    return this.mapRow(row);
  }

  /** Atomically record a single game outcome for a user under a game key. */
  async recordOutcome(
    guildId: string,
    userId: string,
    gameKey: string,
    outcome: "win" | "loss" | "draw",
  ): Promise<GameStat> {
    const row = await prisma.gameStat.upsert({
      where: { guildId_userId_game: { guildId, userId, game: gameKey } },
      create: {
        guildId,
        userId,
        game: gameKey,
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

  /** Get top N players by wins for a game key. */
  async getLeaderboard(guildId: string, gameKey: string, limit = 10): Promise<GameStat[]> {
    const rows = await prisma.gameStat.findMany({
      where: { guildId, game: gameKey },
      orderBy: { wins: "desc" },
      take: limit,
    });
    return rows.map((row) => this.mapRow(row));
  }

  // ───────────────────────────── Settings (overrides) ─────────────────────────────

  async getSettings(guildId: string): Promise<WordGamesSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    const parsed = WordGamesSettingsSchema.safeParse({
      enabled: asBool(overrides["games.enabled"], DEFAULT_WORDGAMES_SETTINGS.enabled),
    });
    return parsed.success ? parsed.data : DEFAULT_WORDGAMES_SETTINGS;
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

export const wordGamesRepository = new WordGamesRepository();

export type { GameStat, WordGamesSettings } from "./schemas.js";