// §27.3 Board games (tic-tac-toe & connect four) — Zod schemas and shared
// types. NO discord.js imports. All IDs are strings (snowflakes).
import { z } from "zod";

/** The two board games covered by this module. */
export const BoardGameKindSchema = z.enum(["tictactoe", "connect4"]);
export type BoardGameKind = z.infer<typeof BoardGameKindSchema>;

/** A player mark. Player one is always "X", player two (or Nova) is "O". */
export const MarkSchema = z.enum(["X", "O"]);
export type Mark = z.infer<typeof MarkSchema>;

/** A single board cell: a mark, or null when empty. */
export type Cell = Mark | null;

/** Per-player result relative to that player. */
export const OutcomeSchema = z.enum(["win", "loss", "draw"]);
export type Outcome = z.infer<typeof OutcomeSchema>;

/** Which side won: player one, player two, or a draw. */
export const WinnerSchema = z.enum(["p1", "p2", "draw"]);
export type Winner = z.infer<typeof WinnerSchema>;

/** Whose turn it is. */
export const TurnSchema = z.enum(["p1", "p2"]);
export type Turn = z.infer<typeof TurnSchema>;

/** Game lifecycle status. */
export const GameStatusSchema = z.enum(["pending", "active", "finished"]);
export type GameStatus = z.infer<typeof GameStatusSchema>;

/** Settings resolved from the `games.enabled` guild override. */
export const BoardSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});
export type BoardSettings = z.infer<typeof BoardSettingsSchema>;

export const DEFAULT_BOARD_SETTINGS: BoardSettings = {
  enabled: false,
};

/**
 * In-memory board-game state. Mini-games are NOT persisted (§27.8); only the
 * aggregate win/loss/draw stats are stored. A missing game after a bot restart
 * is treated as expired.
 *
 * - Tic-tac-toe: `board` has 9 cells (indices 0–8, row-major).
 * - Connect four: `board` has 42 cells (6 rows × 7 cols, row-major, row 0 = top).
 */
export interface BoardGame {
  /** Unique game id (surrogate, generated at creation). */
  id: string;
  kind: BoardGameKind;
  guildId: string;
  channelId: string;
  /** Player one (the command invoker); plays "X" and moves first. */
  p1Id: string;
  p1Name: string;
  /** Player two, or null when playing against Nova (the bot). */
  p2Id: string | null;
  p2Name: string | null;
  /** Board cells (see field docs above for length per kind). */
  board: Cell[];
  /** Whose turn it is. */
  turn: Turn;
  /** Lifecycle status. */
  status: GameStatus;
  /** Winner once finished, or null (draw is represented by "draw"). */
  winner: Winner | null;
  /** Epoch ms when the current deadline (challenge or turn) expires. */
  expiresAt: number;
  /** Epoch ms when the game was created. */
  createdAt: number;
}

/** Aggregate stat row persisted in the `GameStat` model. */
export interface GameStat {
  guildId: string;
  userId: string;
  game: string;
  wins: number;
  losses: number;
  draws: number;
  best: number;
}