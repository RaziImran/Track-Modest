// §27.4 Rock-paper-scissors — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

/** The three RPS moves. */
export const MoveSchema = z.enum(["rock", "paper", "scissors"]);
export type Move = z.infer<typeof MoveSchema>;

/** Per-player result relative to that player. */
export const OutcomeSchema = z.enum(["win", "loss", "draw"]);
export type Outcome = z.infer<typeof OutcomeSchema>;

/** Who won a round: player one, player two, or a draw. */
export const WinnerSchema = z.enum(["p1", "p2", "draw"]);
export type Winner = z.infer<typeof WinnerSchema>;

export const RpsSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});

export type RpsSettings = z.infer<typeof RpsSettingsSchema>;

export const DEFAULT_RPS_SETTINGS: RpsSettings = {
  enabled: false,
};

/**
 * In-memory game state. Mini-games are not persisted (§27.8); only aggregate
 * stats are stored. A missing game after a restart is treated as expired.
 * All IDs are strings (snowflakes).
 */
export interface RpsGame {
  /** Unique game id (surrogate, generated at creation). */
  id: string;
  guildId: string;
  channelId: string;
  /** Player one (the command invoker). */
  p1Id: string;
  /** Player two, or null when playing against the bot. */
  p2Id: string | null;
  /** Player one's secret pick, or null until chosen. */
  p1Move: Move | null;
  /** Player two's secret pick (preset for the bot), or null until chosen. */
  p2Move: Move | null;
  /** Epoch ms when the game was created. */
  createdAt: number;
  /** Epoch ms when the game expires (abandoned-game timeout). */
  expiresAt: number;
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