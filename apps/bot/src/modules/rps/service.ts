// §27.4 Rock-paper-scissors — pure service layer (NO discord.js imports).
// All game decision logic lives here so it is unit-testable in isolation.
// Discord glue (ephemeral buttons, reveal messages, expiry timers) lives in
// index.ts and commands/rps.ts.
import { MoveSchema, type Move, type Outcome, type RpsGame, type Winner } from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

/** The three moves in canonical order. */
export const MOVES: readonly Move[] = ["rock", "paper", "scissors"];

/** Emoji shown for each move during the reveal. */
export const MOVE_EMOJI: Record<Move, string> = {
  rock: "🪨",
  paper: "📄",
  scissors: "✂️",
};

/** Abandoned-game timeout: a game expires after this long with no completion. */
export const GAME_TIMEOUT_MS = 60_000;

/** customId prefix for the secret-pick buttons: `rps:pick:<gameId>:<move>`. */
export const PICK_CUSTOM_ID_FAMILY = "rps";
export const PICK_CUSTOM_ID_ACTION = "pick";
export const PICK_CUSTOM_ID_PREFIX = `${PICK_CUSTOM_ID_FAMILY}:${PICK_CUSTOM_ID_ACTION}`;

// ───────────────────────────── move helpers ─────────────────────────────

/** Type guard: is `value` a valid RPS move? */
export function isMove(value: unknown): value is Move {
  return value === "rock" || value === "paper" || value === "scissors";
}

/** Parse/validate an arbitrary string into a Move, or null if invalid. */
export function parseMove(value: unknown): Move | null {
  const parsed = MoveSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Determine the winner of a round.
 * `a` is player one's move, `b` is player two's move.
 * Returns "p1", "p2", or "draw".
 */
export function determineWinner(a: Move, b: Move): Winner {
  if (a === b) return "draw";
  const p1Wins =
    (a === "rock" && b === "scissors") ||
    (a === "paper" && b === "rock") ||
    (a === "scissors" && b === "paper");
  return p1Wins ? "p1" : "p2";
}

/** Convert a round winner into the outcome relative to `player`. */
export function outcomeFor(winner: Winner, player: "p1" | "p2"): Outcome {
  if (winner === "draw") return "draw";
  return winner === player ? "win" : "loss";
}

/**
 * Pick the bot's move using an injected random source (defaults to
 * `Math.random`). Pure and deterministic given `random`.
 */
export function chooseBotMove(random: () => number = Math.random): Move {
  const n = Math.floor(random() * MOVES.length);
  const index = Math.min(Math.max(n, 0), MOVES.length - 1);
  return MOVES[index] as Move;
}

// ───────────────────────────── customId encode/decode ─────────────────────────────

/** Build the secret-pick button customId: `rps:pick:<gameId>:<move>`. */
export function buildPickCustomId(gameId: string, move: Move): string {
  return `${PICK_CUSTOM_ID_PREFIX}:${gameId}:${move}`;
}

/** Decode a pick customId, or null if it is malformed / not a valid move. */
export function parsePickCustomId(id: string): { gameId: string; move: Move } | null {
  const parts = id.split(":");
  if (parts.length !== 4) return null;
  const [family, action, gameId, moveRaw] = parts;
  if (family !== PICK_CUSTOM_ID_FAMILY || action !== PICK_CUSTOM_ID_ACTION) return null;
  if (!gameId) return null;
  const move = parseMove(moveRaw);
  if (!move) return null;
  return { gameId, move };
}

// ───────────────────────────── game lifecycle ─────────────────────────────

export interface CreateGameInput {
  id: string;
  guildId: string;
  channelId: string;
  p1Id: string;
  /** Player two id, or null for a bot game. */
  p2Id: string | null;
  /** Epoch ms of creation (injected for deterministic tests). */
  now: number;
  /** Timeout in ms (defaults to GAME_TIMEOUT_MS). */
  timeoutMs?: number;
  /** Preset player-two move (used to seed the bot's secret move). */
  presetP2Move?: Move;
}

/** Create a fresh in-memory game. */
export function createGame(input: CreateGameInput): RpsGame {
  const timeoutMs = input.timeoutMs ?? GAME_TIMEOUT_MS;
  return {
    id: input.id,
    guildId: input.guildId,
    channelId: input.channelId,
    p1Id: input.p1Id,
    p2Id: input.p2Id,
    p1Move: null,
    p2Move: input.presetP2Move ?? null,
    createdAt: input.now,
    expiresAt: input.now + timeoutMs,
  };
}

/** Is `userId` a participant in this game? */
export function isPlayer(game: RpsGame, userId: string): boolean {
  return game.p1Id === userId || (game.p2Id !== null && game.p2Id === userId);
}

/** Has the game passed its expiry time? */
export function isExpired(game: RpsGame, now: number): boolean {
  return now >= game.expiresAt;
}

/** Have both players' moves been recorded (game ready to reveal)? */
export function isComplete(game: RpsGame): boolean {
  return game.p1Move !== null && game.p2Move !== null;
}

export type RecordPickResult =
  | { ok: true; game: RpsGame }
  | { ok: false; reason: "not-player" | "expired" | "already-picked" | "complete" };

/**
 * Record a player's secret move. Returns the updated game on success, or a
 * typed failure reason. Pure: returns a new object, does not mutate `game`.
 */
export function recordPick(game: RpsGame, userId: string, move: Move, now: number): RecordPickResult {
  if (!isPlayer(game, userId)) return { ok: false, reason: "not-player" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (isComplete(game)) return { ok: false, reason: "complete" };

  if (game.p1Id === userId) {
    if (game.p1Move !== null) return { ok: false, reason: "already-picked" };
    return { ok: true, game: { ...game, p1Move: move } };
  }

  // player two
  if (game.p2Move !== null) return { ok: false, reason: "already-picked" };
  return { ok: true, game: { ...game, p2Move: move } };
}

/**
 * Compute the round result once both moves are present.
 * Returns null if the game is not complete.
 */
export function computeResult(
  game: RpsGame,
): { winner: Winner; p1Move: Move; p2Move: Move; p1Outcome: Outcome; p2Outcome: Outcome } | null {
  if (!isComplete(game)) return null;
  const p1Move = game.p1Move as Move;
  const p2Move = game.p2Move as Move;
  const winner = determineWinner(p1Move, p2Move);
  return {
    winner,
    p1Move,
    p2Move,
    p1Outcome: outcomeFor(winner, "p1"),
    p2Outcome: outcomeFor(winner, "p2"),
  };
}