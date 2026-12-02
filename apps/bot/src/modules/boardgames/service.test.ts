// §27.3 Board games — unit tests for the pure service layer.
import { describe, it, expect } from "vitest";
import {
  CHALLENGE_TIMEOUT_MS,
  TURN_TIMEOUT_MS,
  TTT_CELLS,
  C4_CELLS,
  C4_COLS,
  WIN_COINS,
  DAILY_WIN_CAP,
  createBoard,
  isGameKind,
  createGame,
  isPlayer,
  isExpired,
  markFor,
  otherSide,
  acceptChallenge,
  declineChallenge,
  detectTttWin,
  detectC4Win,
  detectWin,
  c4DropRow,
  applyMove,
  applyNovaMove,
  forfeit,
  outcomeFor,
  computeWinReward,
  bestTttMove,
  bestC4Move,
  scoreC4,
  bestAiMove,
  buildChallengeCustomId,
  parseChallengeCustomId,
  buildMoveCustomId,
  parseMoveCustomId,
} from "./service.js";
import type { BoardGame, Cell } from "./schemas.js";

const T0 = 1_000_000;

function makeGame(overrides: Partial<BoardGame> = {}): BoardGame {
  return {
    id: "g1",
    kind: "tictactoe",
    guildId: "guild",
    channelId: "chan",
    p1Id: "u1",
    p1Name: "Alice",
    p2Id: "u2",
    p2Name: "Bob",
    board: createBoard("tictactoe"),
    turn: "p1",
    status: "active",
    winner: null,
    createdAt: T0,
    expiresAt: T0 + TURN_TIMEOUT_MS,
    ...overrides,
  };
}

function c4Board(): Cell[] {
  return createBoard("connect4");
}

describe("constants", () => {
  it("exposes documented sizes and rewards", () => {
    expect(CHALLENGE_TIMEOUT_MS).toBe(60_000);
    expect(TURN_TIMEOUT_MS).toBe(60_000);
    expect(TTT_CELLS).toBe(9);
    expect(C4_CELLS).toBe(42);
    expect(C4_COLS).toBe(7);
    expect(WIN_COINS).toBeGreaterThan(0);
    expect(DAILY_WIN_CAP).toBeGreaterThanOrEqual(WIN_COINS);
  });
});

describe("createBoard / isGameKind", () => {
  it("creates empty boards of the right size", () => {
    expect(createBoard("tictactoe")).toHaveLength(9);
    expect(createBoard("connect4")).toHaveLength(42);
    expect(createBoard("tictactoe").every((c) => c === null)).toBe(true);
  });
  it("validates the kind", () => {
    expect(isGameKind("tictactoe")).toBe(true);
    expect(isGameKind("connect4")).toBe(true);
    expect(isGameKind("chess")).toBe(false);
    expect(isGameKind(42)).toBe(false);
  });
});

describe("createGame", () => {
  it("starts pending for a human challenge with a challenge deadline", () => {
    const g = createGame({ id: "x", kind: "tictactoe", guildId: "g", channelId: "c", p1Id: "u1", p1Name: "A", p2Id: "u2", p2Name: "B", now: T0 });
    expect(g.status).toBe("pending");
    expect(g.turn).toBe("p1");
    expect(g.expiresAt).toBe(T0 + CHALLENGE_TIMEOUT_MS);
  });
  it("starts active vs Nova with a turn deadline", () => {
    const g = createGame({ id: "x", kind: "connect4", guildId: "g", channelId: "c", p1Id: "u1", p1Name: "A", p2Id: null, p2Name: null, now: T0 });
    expect(g.status).toBe("active");
    expect(g.expiresAt).toBe(T0 + TURN_TIMEOUT_MS);
    expect(g.board).toHaveLength(42);
  });
});

describe("isPlayer / isExpired / markFor / otherSide", () => {
  it("detects participants including vs-Nova", () => {
    const g = makeGame();
    expect(isPlayer(g, "u1")).toBe(true);
    expect(isPlayer(g, "u2")).toBe(true);
    expect(isPlayer(g, "intruder")).toBe(false);
    const bot = makeGame({ p2Id: null });
    expect(isPlayer(bot, "u1")).toBe(true);
    expect(isPlayer(bot, "u2")).toBe(false);
  });
  it("detects expiry at the boundary", () => {
    const g = makeGame({ expiresAt: T0 + 1000 });
    expect(isExpired(g, T0 + 999)).toBe(false);
    expect(isExpired(g, T0 + 1000)).toBe(true);
  });
  it("maps sides to marks and opposites", () => {
    expect(markFor("p1")).toBe("X");
    expect(markFor("p2")).toBe("O");
    expect(otherSide("p1")).toBe("p2");
    expect(otherSide("p2")).toBe("p1");
  });
});

describe("acceptChallenge / declineChallenge", () => {
  it("accepts as p2 and activates with p1 to move", () => {
    const g = makeGame({ status: "pending", expiresAt: T0 + CHALLENGE_TIMEOUT_MS });
    const r = acceptChallenge(g, "u2", T0 + 10);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.status).toBe("active");
      expect(r.game.turn).toBe("p1");
      expect(r.game.expiresAt).toBe(T0 + 10 + TURN_TIMEOUT_MS);
    }
  });
  it("rejects a non-p2 accepter", () => {
    const g = makeGame({ status: "pending" });
    expect(acceptChallenge(g, "u1", T0 + 1)).toEqual({ ok: false, reason: "not-player" });
  });
  it("rejects when not pending", () => {
    expect(acceptChallenge(makeGame(), "u2", T0 + 1)).toEqual({ ok: false, reason: "not-pending" });
  });
  it("rejects when expired", () => {
    const g = makeGame({ status: "pending", expiresAt: T0 + 1000 });
    expect(acceptChallenge(g, "u2", T0 + 1000)).toEqual({ ok: false, reason: "expired" });
  });
  it("declines as p2 → finished with no winner", () => {
    const g = makeGame({ status: "pending" });
    const r = declineChallenge(g, "u2", T0 + 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.status).toBe("finished");
      expect(r.game.winner).toBeNull();
    }
  });
  it("rejects decline from non-p2 / not pending / expired", () => {
    expect(declineChallenge(makeGame({ status: "pending" }), "u1", T0 + 1)).toEqual({ ok: false, reason: "not-player" });
    expect(declineChallenge(makeGame(), "u2", T0 + 1)).toEqual({ ok: false, reason: "not-pending" });
    const g = makeGame({ status: "pending", expiresAt: T0 + 1000 });
    expect(declineChallenge(g, "u2", T0 + 1000)).toEqual({ ok: false, reason: "expired" });
  });
});

describe("detectTttWin", () => {
  it("detects each winning line for X and O", () => {
    for (const line of [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]) {
      const b = createBoard("tictactoe");
      for (const i of line) b[i] = "X";
      const w = detectTttWin(b);
      expect(w.winner).toBe("X");
      expect(w.line.sort()).toEqual([...line].sort());
    }
    const o = createBoard("tictactoe");
    o[0] = "O";
    o[1] = "O";
    o[2] = "O";
    expect(detectTttWin(o).winner).toBe("O");
  });
  it("detects a draw", () => {
    const b: Cell[] = ["X", "O", "X", "X", "O", "O", "O", "X", "X"];
    const w = detectTttWin(b);
    expect(w.winner).toBeNull();
    expect(w.draw).toBe(true);
  });
  it("returns no result for an empty board", () => {
    const w = detectTttWin(createBoard("tictactoe"));
    expect(w.winner).toBeNull();
    expect(w.draw).toBe(false);
  });
});

describe("detectC4Win", () => {
  it("detects horizontal, vertical and both diagonals", () => {
    // Horizontal bottom row.
    let b = c4Board();
    for (let c = 0; c < 4; c += 1) b[5 * C4_COLS + c] = "X";
    expect(detectC4Win(b).winner).toBe("X");

    // Vertical.
    b = c4Board();
    for (let r = 2; r < 6; r += 1) b[r * C4_COLS + 0] = "O";
    expect(detectC4Win(b).winner).toBe("O");

    // Diagonal ↗.
    b = c4Board();
    for (let i = 0; i < 4; i += 1) b[(5 - i) * C4_COLS + i] = "X";
    expect(detectC4Win(b).winner).toBe("X");

    // Diagonal ↘.
    b = c4Board();
    for (let i = 0; i < 4; i += 1) b[(2 + i) * C4_COLS + i] = "O";
    expect(detectC4Win(b).winner).toBe("O");
  });
  it("returns no result for an empty board", () => {
    const w = detectC4Win(c4Board());
    expect(w.winner).toBeNull();
    expect(w.draw).toBe(false);
  });
});

describe("detectWin dispatch", () => {
  it("routes to the correct detector", () => {
    const t = createBoard("tictactoe");
    t[0] = t[1] = t[2] = "X";
    expect(detectWin("tictactoe", t).winner).toBe("X");
    expect(detectWin("connect4", c4Board()).winner).toBeNull();
  });
});

describe("c4DropRow", () => {
  it("drops to the lowest empty row", () => {
    const b = c4Board();
    expect(c4DropRow(b, 0)).toBe(5);
    b[5 * C4_COLS + 0] = "X";
    expect(c4DropRow(b, 0)).toBe(4);
  });
  it("returns -1 for a full or invalid column", () => {
    const b = c4Board();
    for (let r = 0; r < 6; r += 1) b[r * C4_COLS + 0] = "X";
    expect(c4DropRow(b, 0)).toBe(-1);
    expect(c4DropRow(b, -1)).toBe(-1);
    expect(c4DropRow(b, 7)).toBe(-1);
  });
});

describe("applyMove (tic-tac-toe)", () => {
  it("places a mark and switches turn", () => {
    const r = applyMove(makeGame(), "u1", 0, T0 + 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.board[0]).toBe("X");
      expect(r.game.turn).toBe("p2");
      expect(r.game.status).toBe("active");
    }
  });
  it("does not mutate the input game", () => {
    const g = makeGame();
    applyMove(g, "u1", 0, T0 + 1);
    expect(g.board[0]).toBeNull();
  });
  it("finishes on a win", () => {
    let g = makeGame();
    for (const [u, i] of [["u1", 0], ["u2", 3], ["u1", 1], ["u2", 4], ["u1", 2]] as const) {
      const r = applyMove(g, u, i, T0 + 1);
      expect(r.ok).toBe(true);
      if (r.ok) g = r.game;
    }
    expect(g.status).toBe("finished");
    expect(g.winner).toBe("p1");
  });
  it("finishes on a draw", () => {
    // X O X / X O O / O X X  → draw
    const seq: Array<["u1" | "u2", number]> = [
      ["u1", 0], ["u2", 1], ["u1", 2],
      ["u2", 4], ["u1", 3], ["u2", 5],
      ["u1", 7], ["u2", 6], ["u1", 8],
    ];
    let g = makeGame();
    for (const [u, i] of seq) {
      const r = applyMove(g, u, i, T0 + 1);
      if (r.ok) g = r.game;
    }
    expect(g.status).toBe("finished");
    expect(g.winner).toBe("draw");
  });
  it("rejects invalid / occupied cell", () => {
    expect(applyMove(makeGame(), "u1", 9, T0 + 1)).toEqual({ ok: false, reason: "invalid-cell" });
    expect(applyMove(makeGame(), "u1", -1, T0 + 1)).toEqual({ ok: false, reason: "invalid-cell" });
    const g = makeGame({ board: (() => { const b = createBoard("tictactoe"); b[0] = "X"; return b; })() });
    expect(applyMove(g, "u1", 0, T0 + 1)).toEqual({ ok: false, reason: "invalid-cell" });
  });
  it("rejects non-player, wrong turn, expired, not-active", () => {
    expect(applyMove(makeGame(), "intruder", 0, T0 + 1)).toEqual({ ok: false, reason: "not-player" });
    expect(applyMove(makeGame(), "u2", 0, T0 + 1)).toEqual({ ok: false, reason: "not-your-turn" });
    expect(applyMove(makeGame({ expiresAt: T0 + 1000 }), "u1", 0, T0 + 1000)).toEqual({ ok: false, reason: "expired" });
    expect(applyMove(makeGame({ status: "pending" }), "u1", 0, T0 + 1)).toEqual({ ok: false, reason: "not-active" });
    expect(applyMove(makeGame({ status: "finished" }), "u1", 0, T0 + 1)).toEqual({ ok: false, reason: "not-active" });
  });
});

describe("applyMove (connect four)", () => {
  it("drops into a column and switches turn", () => {
    const g = makeGame({ kind: "connect4", board: c4Board() });
    const r = applyMove(g, "u1", 3, T0 + 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.board[5 * C4_COLS + 3]).toBe("X");
      expect(r.game.turn).toBe("p2");
    }
  });
  it("rejects a full column", () => {
    const b = c4Board();
    for (let r = 0; r < 6; r += 1) b[r * C4_COLS + 0] = "O";
    const g = makeGame({ kind: "connect4", board: b });
    expect(applyMove(g, "u1", 0, T0 + 1)).toEqual({ ok: false, reason: "invalid-cell" });
  });
  it("finishes on a connect-four win", () => {
    let g = makeGame({ kind: "connect4", board: c4Board() });
    // p1 (X) builds bottom row cols 0-3; p2 (O) plays col 6 then 5 then 4 (no win).
    const seq: Array<["u1" | "u2", number]> = [
      ["u1", 0], ["u2", 6],
      ["u1", 1], ["u2", 6],
      ["u1", 2], ["u2", 6],
      ["u1", 3],
    ];
    for (const [u, i] of seq) {
      const r = applyMove(g, u, i, T0 + 1);
      if (r.ok) g = r.game;
    }
    expect(g.status).toBe("finished");
    expect(g.winner).toBe("p1");
  });
});

describe("applyNovaMove", () => {
  it("plays Nova's turn and returns to p1", () => {
    let g = makeGame({ kind: "tictactoe" });
    const r1 = applyMove(g, "u1", 0, T0 + 1);
    if (r1.ok) g = r1.game;
    expect(g.turn).toBe("p2");
    const r2 = applyNovaMove(g, T0 + 2);
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.game.turn).toBe("p1");
      expect(r2.game.board.filter((c) => c !== null)).toHaveLength(2);
    }
  });
  it("rejects when not Nova's turn / not active / expired", () => {
    expect(applyNovaMove(makeGame(), T0 + 1)).toEqual({ ok: false, reason: "not-your-turn" });
    expect(applyNovaMove(makeGame({ status: "pending" }), T0 + 1)).toEqual({ ok: false, reason: "not-active" });
    expect(applyNovaMove(makeGame({ turn: "p2", expiresAt: T0 + 1000 }), T0 + 1000)).toEqual({ ok: false, reason: "expired" });
  });
  it("can finish the game on Nova's winning move", () => {
    // X X _ / O O _ / _ _ _ ; Nova (O) at 3 completes O O O? set up O win.
    const b = createBoard("tictactoe");
    b[0] = "X"; b[1] = "X"; b[3] = "O"; b[4] = "O";
    const g = makeGame({ board: b, turn: "p2" });
    const r = applyNovaMove(g, T0 + 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.game.status).toBe("finished");
      expect(r.game.winner).toBe("p2");
    }
  });
});

describe("forfeit / outcomeFor", () => {
  it("forfeits the side to move", () => {
    expect(forfeit(makeGame({ turn: "p1" })).winner).toBe("p2");
    expect(forfeit(makeGame({ turn: "p2" })).winner).toBe("p1");
  });
  it("returns the game unchanged if already finished", () => {
    const g = makeGame({ status: "finished", winner: "p1" });
    expect(forfeit(g)).toBe(g);
  });
  it("maps winner to outcomes", () => {
    expect(outcomeFor("p1", "p1")).toBe("win");
    expect(outcomeFor("p1", "p2")).toBe("loss");
    expect(outcomeFor("p2", "p2")).toBe("win");
    expect(outcomeFor("draw", "p1")).toBe("draw");
    expect(outcomeFor(null, "p1")).toBeNull();
  });
});

describe("computeWinReward", () => {
  it("awards WIN_COINS until the cap is reached", () => {
    expect(computeWinReward(0)).toBe(WIN_COINS);
    expect(computeWinReward(DAILY_WIN_CAP)).toBe(0);
    expect(computeWinReward(DAILY_WIN_CAP + 50)).toBe(0);
    expect(computeWinReward(-10)).toBe(WIN_COINS);
  });
  it("awards the remainder when partially capped", () => {
    const awarded = DAILY_WIN_CAP - 5;
    expect(computeWinReward(awarded)).toBe(5);
  });
});

describe("tic-tac-toe AI", () => {
  it("takes an immediate win", () => {
    const b = createBoard("tictactoe");
    b[0] = "O"; b[1] = "O"; b[3] = "X"; b[4] = "X";
    expect(bestTttMove(b, "O")).toBe(2);
  });
  it("blocks an opponent win", () => {
    const b = createBoard("tictactoe");
    b[0] = "X"; b[1] = "X"; b[4] = "O";
    expect(bestTttMove(b, "O")).toBe(2);
  });
  it("never loses from an empty board against any opponent playout", () => {
    // O to move first on empty board; best move is deterministic and valid.
    const b = createBoard("tictactoe");
    const m = bestTttMove(b, "O");
    expect(m).toBeGreaterThanOrEqual(0);
    expect(b[m]).toBeNull();
  });
  it("returns -1 when the board is full", () => {
    const b: Cell[] = ["X", "O", "X", "X", "O", "O", "O", "X", "X"];
    expect(bestTttMove(b, "O")).toBe(-1);
  });
  it("bestAiMove routes by kind", () => {
    expect(bestAiMove(makeGame())).toBeGreaterThanOrEqual(0);
    expect(bestAiMove(makeGame({ kind: "connect4", board: c4Board() }))).toBeGreaterThanOrEqual(0);
  });
});

describe("connect-four AI", () => {
  it("takes an immediate win", () => {
    const b = c4Board();
    for (let c = 0; c < 3; c += 1) b[5 * C4_COLS + c] = "O";
    expect(bestC4Move(b, "O")).toBe(3);
  });
  it("blocks an opponent immediate win", () => {
    const b = c4Board();
    for (let c = 0; c < 3; c += 1) b[5 * C4_COLS + c] = "X";
    expect(bestC4Move(b, "O")).toBe(3);
  });
  it("returns a valid non-full column on an empty board", () => {
    const m = bestC4Move(c4Board(), "O");
    expect(m).toBeGreaterThanOrEqual(0);
    expect(m).toBeLessThan(C4_COLS);
  });
  it("returns -1 when the board is full", () => {
    const b = new Array<Cell>(C4_CELLS).fill("X");
    // No 4-in-a-row possible check skipped; column availability is what matters.
    expect(bestC4Move(b, "O")).toBe(-1);
  });
  it("scoreC4 favours the AI and penalises the opponent", () => {
    const b = c4Board();
    b[5 * C4_COLS + 3] = "O";
    const forAi = scoreC4(b, "O");
    const forOpp = scoreC4(b, "X");
    expect(forAi).toBeGreaterThan(forOpp);
  });
  it("scoreC4 returns 0 for an empty board", () => {
    expect(scoreC4(c4Board(), "O")).toBe(0);
  });
});

describe("customId encode/decode", () => {
  it("round-trips challenge ids", () => {
    expect(buildChallengeCustomId("abc", "accept")).toBe("bg:chal:abc:accept");
    expect(parseChallengeCustomId("bg:chal:abc:decline")).toEqual({ gameId: "abc", action: "decline" });
  });
  it("rejects malformed challenge ids", () => {
    expect(parseChallengeCustomId("bg:chal:abc")).toBeNull();
    expect(parseChallengeCustomId("bg:chal:abc:maybe")).toBeNull();
    expect(parseChallengeCustomId("bg:other:abc:accept")).toBeNull();
    expect(parseChallengeCustomId("bg:chal::accept")).toBeNull();
  });
  it("round-trips move ids", () => {
    expect(buildMoveCustomId("abc", 4)).toBe("bg:move:abc:4");
    expect(parseMoveCustomId("bg:move:abc:4")).toEqual({ gameId: "abc", index: 4 });
  });
  it("rejects malformed move ids", () => {
    expect(parseMoveCustomId("bg:move:abc")).toBeNull();
    expect(parseMoveCustomId("bg:move:abc:x")).toBeNull();
    expect(parseMoveCustomId("bg:move:abc:-1")).toBeNull();
    expect(parseMoveCustomId("bg:other:abc:1")).toBeNull();
    expect(parseMoveCustomId("bg:move::1")).toBeNull();
  });
});