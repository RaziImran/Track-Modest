// §27.3 Board games (tic-tac-toe & connect four) — pure service layer.
// NO discord.js imports. All board state, move validation, win detection and
// the "vs Nova" minimax AI live here so they are fully unit-testable. Discord
// glue (challenge embeds, buttons, image/emoji board, timers) lives in index.ts
// and commands/boardgames.ts.
import {
  BoardGameKindSchema,
  type BoardGame,
  type Cell,
  type Mark,
  type Outcome,
  type Turn,
  type Winner,
} from "./schemas.js";

// ───────────────────────────── constants ─────────────────────────────

/** Accept/Decline window for a human challenge. */
export const CHALLENGE_TIMEOUT_MS = 60_000;
/** Per-turn timeout; running out forfeits the game. */
export const TURN_TIMEOUT_MS = 60_000;

/** Tic-tac-toe board side length (3×3 = 9 cells). */
export const TTT_SIZE = 3;
export const TTT_CELLS = TTT_SIZE * TTT_SIZE;
/** Connect-four board dimensions (6 rows × 7 columns = 42 cells). */
export const C4_ROWS = 6;
export const C4_COLS = 7;
export const C4_CELLS = C4_ROWS * C4_COLS;
/** Depth for the connect-four minimax search. */
export const C4_AI_DEPTH = 4;

/** Small coin reward for a win, and the per-user daily cap on those rewards. */
export const WIN_COINS = 20;
export const DAILY_WIN_CAP = 100;

/** customId families: `bg:chal:<gameId>:<accept|decline>` and `bg:move:<gameId>:<index>`. */
export const CHALLENGE_CUSTOM_ID_PREFIX = "bg:chal";
export const MOVE_CUSTOM_ID_PREFIX = "bg:move";

// ───────────────────────────── board creation ─────────────────────────────

/** Create an empty board for the given kind. */
export function createBoard(kind: BoardGame["kind"]): Cell[] {
  const cells = kind === "tictactoe" ? TTT_CELLS : C4_CELLS;
  return new Array<Cell>(cells).fill(null);
}

/** Type guard: is `value` a valid board-game kind? */
export function isGameKind(value: unknown): value is BoardGame["kind"] {
  return BoardGameKindSchema.safeParse(value).success;
}

// ───────────────────────────── game lifecycle ─────────────────────────────

export interface CreateGameInput {
  id: string;
  kind: BoardGame["kind"];
  guildId: string;
  channelId: string;
  p1Id: string;
  p1Name: string;
  /** Player two id, or null when playing against Nova. */
  p2Id: string | null;
  p2Name: string | null;
  /** Epoch ms of creation (injected for deterministic tests). */
  now: number;
}

/** Create a fresh in-memory game. Human challenges start "pending"; vs-Nova starts active. */
export function createGame(input: CreateGameInput): BoardGame {
  const vsBot = input.p2Id === null;
  return {
    id: input.id,
    kind: input.kind,
    guildId: input.guildId,
    channelId: input.channelId,
    p1Id: input.p1Id,
    p1Name: input.p1Name,
    p2Id: input.p2Id,
    p2Name: input.p2Name,
    board: createBoard(input.kind),
    turn: "p1",
    status: vsBot ? "active" : "pending",
    winner: null,
    createdAt: input.now,
    expiresAt: input.now + (vsBot ? TURN_TIMEOUT_MS : CHALLENGE_TIMEOUT_MS),
  };
}

/** Is `userId` a participant in this game? */
export function isPlayer(game: BoardGame, userId: string): boolean {
  return game.p1Id === userId || (game.p2Id !== null && game.p2Id === userId);
}

/** Has the current deadline (challenge or turn) passed? */
export function isExpired(game: BoardGame, now: number): boolean {
  return now >= game.expiresAt;
}

/** The mark belonging to a given side. */
export function markFor(side: Turn): Mark {
  return side === "p1" ? "X" : "O";
}

/** The opposite side. */
export function otherSide(side: Turn): Turn {
  return side === "p1" ? "p2" : "p1";
}

// ───────────────────────────── challenge accept / decline ─────────────────────────────

export type ChallengeError = "not-player" | "expired" | "not-pending";
export type ChallengeResult = { ok: true; game: BoardGame } | { ok: false; reason: ChallengeError };

/** The challenged player (p2) accepts; game becomes active with p1 to move. */
export function acceptChallenge(game: BoardGame, userId: string, now: number): ChallengeResult {
  if (game.status !== "pending") return { ok: false, reason: "not-pending" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (game.p2Id === null || game.p2Id !== userId) return { ok: false, reason: "not-player" };
  return {
    ok: true,
    game: { ...game, status: "active", turn: "p1", expiresAt: now + TURN_TIMEOUT_MS },
  };
}

/** The challenged player (p2) declines; game is finished with no result (no stats). */
export function declineChallenge(game: BoardGame, userId: string, now: number): ChallengeResult {
  if (game.status !== "pending") return { ok: false, reason: "not-pending" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (game.p2Id === null || game.p2Id !== userId) return { ok: false, reason: "not-player" };
  return { ok: true, game: { ...game, status: "finished", winner: null } };
}

// ───────────────────────────── win detection ─────────────────────────────

const TTT_LINES: readonly (readonly [number, number, number])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols
  [0, 4, 8], [2, 4, 6], // diagonals
];

export interface WinInfo {
  winner: Mark | null;
  /** Winning cell indices (for highlighting), empty when no win. */
  line: number[];
  /** True when the board is full with no winner. */
  draw: boolean;
}

/** Detect a tic-tac-toe win/draw. */
export function detectTttWin(board: Cell[]): WinInfo {
  for (const [a, b, c] of TTT_LINES) {
    const m = board[a];
    if (m && m === board[b] && m === board[c]) {
      return { winner: m, line: [a, b, c], draw: false };
    }
  }
  const draw = board.every((cell) => cell !== null);
  return { winner: null, line: [], draw };
}

const C4_DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal ↘
  [1, -1], // diagonal ↙
];

/** Detect a connect-four win/draw by scanning every cell in four directions. */
export function detectC4Win(board: Cell[]): WinInfo {
  for (let row = 0; row < C4_ROWS; row += 1) {
    for (let col = 0; col < C4_COLS; col += 1) {
      const mark = board[row * C4_COLS + col];
      if (!mark) continue;
      for (const [dr, dc] of C4_DIRECTIONS) {
        const line: number[] = [row * C4_COLS + col];
        let r = row + dr;
        let c = col + dc;
        while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && board[r * C4_COLS + c] === mark) {
          line.push(r * C4_COLS + c);
          r += dr;
          c += dc;
        }
        if (line.length >= 4) {
          return { winner: mark, line: line.slice(0, 4), draw: false };
        }
      }
    }
  }
  const draw = board.every((cell) => cell !== null);
  return { winner: null, line: [], draw };
}

/** Detect a win/draw for either game kind. */
export function detectWin(kind: BoardGame["kind"], board: Cell[]): WinInfo {
  return kind === "tictactoe" ? detectTttWin(board) : detectC4Win(board);
}

// ───────────────────────────── move application ─────────────────────────────

export type MoveError =
  | "not-player"
  | "expired"
  | "not-active"
  | "not-your-turn"
  | "invalid-cell";
export type MoveResult = { ok: true; game: BoardGame } | { ok: false; reason: MoveError };

/** Lowest empty row index for a column, or -1 if the column is full. */
export function c4DropRow(board: Cell[], col: number): number {
  if (col < 0 || col >= C4_COLS) return -1;
  for (let row = C4_ROWS - 1; row >= 0; row -= 1) {
    if (board[row * C4_COLS + col] === null) return row;
  }
  return -1;
}

/**
 * Apply a move for `userId`. `index` is a cell index (tic-tac-toe) or a column
 * index (connect four). Pure: returns a new game object on success.
 */
export function applyMove(game: BoardGame, userId: string, index: number, now: number): MoveResult {
  if (game.status !== "active") return { ok: false, reason: "not-active" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (!isPlayer(game, userId)) return { ok: false, reason: "not-player" };

  const expected = game.turn === "p1" ? game.p1Id : game.p2Id;
  if (expected !== userId) return { ok: false, reason: "not-your-turn" };

  return applyMoveForSide(game, game.turn, index, now);
}

/** Apply Nova's (p2 / "O") move without a user gate. Used by the vs-bot glue. */
export function applyNovaMove(game: BoardGame, now: number): MoveResult {
  if (game.status !== "active") return { ok: false, reason: "not-active" };
  if (isExpired(game, now)) return { ok: false, reason: "expired" };
  if (game.turn !== "p2") return { ok: false, reason: "not-your-turn" };
  return applyMoveForSide(game, "p2", bestAiMove(game), now);
}

/** Core move application for a given side (no user/turn gate beyond `side`). */
function applyMoveForSide(game: BoardGame, side: Turn, index: number, now: number): MoveResult {
  if (game.turn !== side) return { ok: false, reason: "not-your-turn" };
  const mark = markFor(side);
  const board = game.board.slice();

  if (game.kind === "tictactoe") {
    if (!Number.isInteger(index) || index < 0 || index >= TTT_CELLS || board[index] !== null) {
      return { ok: false, reason: "invalid-cell" };
    }
    board[index] = mark;
  } else {
    const row = c4DropRow(board, index);
    if (row < 0) return { ok: false, reason: "invalid-cell" };
    board[row * C4_COLS + index] = mark;
  }

  const win = detectWin(game.kind, board);
  const finished = win.winner !== null || win.draw;
  const winner: Winner | null = win.draw ? "draw" : win.winner === "X" ? "p1" : win.winner === "O" ? "p2" : null;

  return {
    ok: true,
    game: {
      ...game,
      board,
      turn: finished ? game.turn : otherSide(game.turn),
      status: finished ? "finished" : "active",
      winner: finished ? winner : null,
      expiresAt: finished ? game.expiresAt : now + TURN_TIMEOUT_MS,
    },
  };
}

/** The current player forfeits (turn timeout); the opponent wins. */
export function forfeit(game: BoardGame): BoardGame {
  if (game.status === "finished") return game;
  const winner: Winner = game.turn === "p1" ? "p2" : "p1";
  return { ...game, status: "finished", winner };
}

/** Convert a finished game's winner into an outcome relative to `side`. */
export function outcomeFor(winner: Winner | null, side: Turn): Outcome | null {
  if (winner === null) return null; // cancelled / declined — no stats
  if (winner === "draw") return "draw";
  return winner === side ? "win" : "loss";
}

// ───────────────────────────── coin reward with daily cap ─────────────────────────────

/**
 * Coins to award for a win, capped per user per day. `awardedToday` is the
 * total already awarded to this user today for board-game wins.
 */
export function computeWinReward(awardedToday: number): number {
  const remaining = Math.max(0, DAILY_WIN_CAP - Math.max(0, awardedToday));
  return Math.min(WIN_COINS, remaining);
}

// ───────────────────────────── "vs Nova" AI (minimax) ─────────────────────────────

function tttAvailable(board: Cell[]): number[] {
  const moves: number[] = [];
  for (let i = 0; i < board.length; i += 1) if (board[i] === null) moves.push(i);
  return moves;
}

function tttMinimax(board: Cell[], current: Mark, ai: Mark, depth: number): number {
  const win = detectTttWin(board);
  if (win.winner === ai) return 10 - depth;
  if (win.winner && win.winner !== ai) return depth - 10;
  if (win.draw) return 0;

  const moves = tttAvailable(board);
  if (current === ai) {
    let best = -Infinity;
    for (const m of moves) {
      board[m] = current;
      best = Math.max(best, tttMinimax(board, current === "X" ? "O" : "X", ai, depth + 1));
      board[m] = null;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    board[m] = current;
    best = Math.min(best, tttMinimax(board, current === "X" ? "O" : "X", ai, depth + 1));
    board[m] = null;
  }
  return best;
}

/** Best tic-tac-toe move (cell index) for `ai`. Deterministic (first-best wins). */
export function bestTttMove(board: Cell[], ai: Mark): number {
  const work = board.slice();
  const moves = tttAvailable(work);
  let bestScore = -Infinity;
  let bestMove = moves[0] ?? -1;
  for (const m of moves) {
    work[m] = ai;
    const score = tttMinimax(work, ai === "X" ? "O" : "X", ai, 0);
    work[m] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

function c4Available(board: Cell[]): number[] {
  const cols: number[] = [];
  for (let c = 0; c < C4_COLS; c += 1) if (board[c] === null) cols.push(c);
  return cols;
}

function c4Place(board: Cell[], col: number, mark: Mark): number {
  const row = c4DropRow(board, col);
  const idx = row * C4_COLS + col;
  board[idx] = mark;
  return idx;
}

/** Heuristic score of a connect-four position from `ai`'s perspective. */
export function scoreC4(board: Cell[], ai: Mark): number {
  const opp: Mark = ai === "X" ? "O" : "X";
  let score = 0;

  // Centre column preference.
  for (let row = 0; row < C4_ROWS; row += 1) {
    const cell = board[row * C4_COLS + 3];
    if (cell === ai) score += 6;
    else if (cell === opp) score -= 6;
  }

  const windowScore = (cells: Array<Cell | undefined>): number => {
    let aiCount = 0;
    let oppCount = 0;
    for (const cell of cells) {
      if (cell === ai) aiCount += 1;
      else if (cell === opp) oppCount += 1;
    }
    if (aiCount > 0 && oppCount > 0) return 0;
    if (aiCount === 4) return 100_000;
    if (oppCount === 4) return -100_000;
    if (aiCount === 3) return 60;
    if (oppCount === 3) return -70;
    if (aiCount === 2) return 8;
    if (oppCount === 2) return -10;
    if (aiCount === 1) return 1;
    if (oppCount === 1) return -1;
    return 0;
  };

  // Horizontal & vertical windows.
  for (let row = 0; row < C4_ROWS; row += 1) {
    for (let col = 0; col < C4_COLS; col += 1) {
      if (col + 3 < C4_COLS) {
        score += windowScore([
          board[row * C4_COLS + col],
          board[row * C4_COLS + col + 1],
          board[row * C4_COLS + col + 2],
          board[row * C4_COLS + col + 3],
        ]);
      }
      if (row + 3 < C4_ROWS) {
        score += windowScore([
          board[row * C4_COLS + col],
          board[(row + 1) * C4_COLS + col],
          board[(row + 2) * C4_COLS + col],
          board[(row + 3) * C4_COLS + col],
        ]);
      }
      if (row + 3 < C4_ROWS && col + 3 < C4_COLS) {
        score += windowScore([
          board[row * C4_COLS + col],
          board[(row + 1) * C4_COLS + col + 1],
          board[(row + 2) * C4_COLS + col + 2],
          board[(row + 3) * C4_COLS + col + 3],
        ]);
      }
      if (row + 3 < C4_ROWS && col - 3 >= 0) {
        score += windowScore([
          board[row * C4_COLS + col],
          board[(row + 1) * C4_COLS + col - 1],
          board[(row + 2) * C4_COLS + col - 2],
          board[(row + 3) * C4_COLS + col - 3],
        ]);
      }
    }
  }
  return score;
}

function c4Minimax(board: Cell[], current: Mark, ai: Mark, depth: number, alpha: number, beta: number): number {
  const win = detectC4Win(board);
  if (win.winner === ai) return 1_000_000 + depth;
  if (win.winner && win.winner !== ai) return -1_000_000 - depth;
  if (win.draw) return 0;
  if (depth === 0) return scoreC4(board, ai);

  const cols = c4Available(board);
  // Try centre first for better pruning.
  cols.sort((a, b) => Math.abs(3 - a) - Math.abs(3 - b));

  if (current === ai) {
    let best = -Infinity;
    for (const col of cols) {
      const idx = c4Place(board, col, current);
      best = Math.max(best, c4Minimax(board, current === "X" ? "O" : "X", ai, depth - 1, alpha, beta));
      board[idx] = null;
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const col of cols) {
    const idx = c4Place(board, col, current);
    best = Math.min(best, c4Minimax(board, current === "X" ? "O" : "X", ai, depth - 1, alpha, beta));
    board[idx] = null;
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

/** Best connect-four column for `ai` using depth-limited minimax. Deterministic. */
export function bestC4Move(board: Cell[], ai: Mark, depth: number = C4_AI_DEPTH): number {
  const work = board.slice();
  const cols = c4Available(work);
  cols.sort((a, b) => Math.abs(3 - a) - Math.abs(3 - b));
  let bestScore = -Infinity;
  let bestCol = cols[0] ?? -1;
  for (const col of cols) {
    const idx = c4Place(work, col, ai);
    const score = c4Minimax(work, ai === "X" ? "O" : "X", ai, depth - 1, -Infinity, Infinity);
    work[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
  }
  return bestCol;
}

/** Pick the AI's move for a game where it is Nova's turn (p2 / "O"). */
export function bestAiMove(game: BoardGame): number {
  return game.kind === "tictactoe" ? bestTttMove(game.board, "O") : bestC4Move(game.board, "O");
}

// ───────────────────────────── customId encode/decode ─────────────────────────────

/** Build a challenge button customId: `bg:chal:<gameId>:<accept|decline>`. */
export function buildChallengeCustomId(gameId: string, action: "accept" | "decline"): string {
  return `${CHALLENGE_CUSTOM_ID_PREFIX}:${gameId}:${action}`;
}

/** Decode a challenge customId, or null if malformed. */
export function parseChallengeCustomId(
  id: string,
): { gameId: string; action: "accept" | "decline" } | null {
  const prefix = `${CHALLENGE_CUSTOM_ID_PREFIX}:`;
  if (!id.startsWith(prefix)) return null;
  const parts = id.slice(prefix.length).split(":");
  if (parts.length !== 2) return null;
  const [gameId, action] = parts;
  if (!gameId) return null;
  if (action !== "accept" && action !== "decline") return null;
  return { gameId, action };
}

/** Build a move button customId: `bg:move:<gameId>:<index>`. */
export function buildMoveCustomId(gameId: string, index: number): string {
  return `${MOVE_CUSTOM_ID_PREFIX}:${gameId}:${index}`;
}

/** Decode a move customId, or null if malformed. */
export function parseMoveCustomId(id: string): { gameId: string; index: number } | null {
  const prefix = `${MOVE_CUSTOM_ID_PREFIX}:`;
  if (!id.startsWith(prefix)) return null;
  const parts = id.slice(prefix.length).split(":");
  if (parts.length !== 2) return null;
  const [gameId, indexRaw] = parts;
  if (!gameId) return null;
  const index = Number(indexRaw);
  if (!Number.isInteger(index) || index < 0) return null;
  return { gameId, index };
}

/** Public re-export of the kind guard type. */
export type { BoardGame, Cell, Mark, Outcome, Turn, Winner };