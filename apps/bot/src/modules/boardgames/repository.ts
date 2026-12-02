// §27.3 Board games repository — Prisma (GameStat model) + the `games.enabled`
// guild override. Mini-game state is in-memory (not persisted, §27.8); only the
// aggregate win/loss/draw stats are stored, keyed by (guild, user, game) where
// game is "tictactoe" or "connect4".
import { prisma } from "@modest/db";
import { setOverride } from "../settings/repository.js";
import {
  DEFAULT_BOARD_SETTINGS,
  type BoardGame,
  type BoardSettings,
  type GameStat,
  type Outcome,
} from "./schemas.js";

/** GameStat.game keys. */
export const TTT_GAME_KEY = "tictactoe";
export const C4_GAME_KEY = "connect4";

/** Map a board-game kind to its GameStat.game key. */
export function gameKeyFor(kind: BoardGame["kind"]): string {
  return kind === "tictactoe" ? TTT_GAME_KEY : C4_GAME_KEY;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export class BoardGamesRepository {
  // ───────────────────────────── Prisma: GameStat ─────────────────────────────

  /** Fetch a user's stat row for a game key, or null if none exists yet. */
  async getStat(guildId: string, userId: string, game: string): Promise<GameStat | null> {
    const row = await prisma.gameStat.findUnique({
      where: { guildId_userId_game: { guildId, userId, game } },
    });
    if (!row) return null;
    return this.mapRow(row);
  }

  /**
   * Atomically record a single game outcome for a user, incrementing the
   * matching counter (wins/losses/draws). Creates the row if absent.
   */
  async recordOutcome(guildId: string, userId: string, game: string, outcome: Outcome): Promise<GameStat> {
    const row = await prisma.gameStat.upsert({
      where: { guildId_userId_game: { guildId, userId, game } },
      create: {
        guildId,
        userId,
        game,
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

  // ───────────────────────────── Settings (games.enabled override) ─────────────────────────────

  async getSettings(guildId: string): Promise<BoardSettings> {
    const row = await prisma.guildConfig.findUnique({
      where: { guildId },
      select: { overrides: true },
    });
    const overrides = (row?.overrides as Record<string, unknown> | undefined) ?? {};
    return { enabled: asBool(overrides["games.enabled"], DEFAULT_BOARD_SETTINGS.enabled) };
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

export const boardGamesRepository = new BoardGamesRepository();

export type { BoardSettings, GameStat, Outcome } from "./schemas.js";