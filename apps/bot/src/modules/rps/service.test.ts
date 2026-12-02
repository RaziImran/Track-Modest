// §27.4 Rock-paper-scissors — unit tests for the pure service layer.
import { describe, it, expect } from "vitest";
import {
  MOVES,
  MOVE_EMOJI,
  GAME_TIMEOUT_MS,
  PICK_CUSTOM_ID_PREFIX,
  isMove,
  parseMove,
  determineWinner,
  outcomeFor,
  chooseBotMove,
  buildPickCustomId,
  parsePickCustomId,
  createGame,
  isPlayer,
  isExpired,
  isComplete,
  recordPick,
  computeResult,
} from "./service.js";
import type { RpsGame } from "./schemas.js";

const T0 = 1_000_000;

function makeGame(overrides: Partial<RpsGame> = {}): RpsGame {
  return {
    id: "g1",
    guildId: "guild",
    channelId: "chan",
    p1Id: "u1",
    p2Id: "u2",
    p1Move: null,
    p2Move: null,
    createdAt: T0,
    expiresAt: T0 + GAME_TIMEOUT_MS,
    ...overrides,
  };
}

describe("constants", () => {
  it("exposes the three moves in order", () => {
    expect(MOVES).toEqual(["rock", "paper", "scissors"]);
  });
  it("has an emoji for every move", () => {
    for (const m of MOVES) expect(typeof MOVE_EMOJI[m]).toBe("string");
  });
  it("uses the documented customId prefix", () => {
    expect(PICK_CUSTOM_ID_PREFIX).toBe("rps:pick");
  });
});

describe("isMove / parseMove", () => {
  it("accepts valid moves", () => {
    for (const m of MOVES) {
      expect(isMove(m)).toBe(true);
      expect(parseMove(m)).toBe(m);
    }
  });
  it("rejects invalid values", () => {
    expect(isMove("lizard")).toBe(false);
    expect(isMove(42)).toBe(false);
    expect(parseMove("spock")).toBeNull();
    expect(parseMove(undefined)).toBeNull();
  });
});

describe("determineWinner", () => {
  it("is a draw for identical moves", () => {
    for (const m of MOVES) expect(determineWinner(m, m)).toBe("draw");
  });
  it("rock beats scissors", () => {
    expect(determineWinner("rock", "scissors")).toBe("p1");
    expect(determineWinner("scissors", "rock")).toBe("p2");
  });
  it("paper beats rock", () => {
    expect(determineWinner("paper", "rock")).toBe("p1");
    expect(determineWinner("rock", "paper")).toBe("p2");
  });
  it("scissors beats paper", () => {
    expect(determineWinner("scissors", "paper")).toBe("p1");
    expect(determineWinner("paper", "scissors")).toBe("p2");
  });
});

describe("outcomeFor", () => {
  it("maps winner to each player's outcome", () => {
    expect(outcomeFor("p1", "p1")).toBe("win");
    expect(outcomeFor("p1", "p2")).toBe("loss");
    expect(outcomeFor("p2", "p2")).toBe("win");
    expect(outcomeFor("p2", "p1")).toBe("loss");
    expect(outcomeFor("draw", "p1")).toBe("draw");
    expect(outcomeFor("draw", "p2")).toBe("draw");
  });
});

describe("chooseBotMove", () => {
  it("selects each move across the random range", () => {
    expect(chooseBotMove(() => 0)).toBe("rock");      // floor(0 * 3) = 0
    expect(chooseBotMove(() => 0.5)).toBe("paper");   // floor(1.5) = 1
    expect(chooseBotMove(() => 0.99)).toBe("scissors"); // floor(2.97) = 2
  });
  it("clamps out-of-range random values", () => {
    expect(chooseBotMove(() => 1)).toBe("scissors");
    expect(chooseBotMove(() => -5)).toBe("rock");
  });
});

describe("customId encode/decode", () => {
  it("round-trips a pick customId", () => {
    const id = buildPickCustomId("abc", "paper");
    expect(id).toBe("rps:pick:abc:paper");
    expect(parsePickCustomId(id)).toEqual({ gameId: "abc", move: "paper" });
  });
  it("rejects malformed ids", () => {
    expect(parsePickCustomId("rps:pick:abc")).toBeNull();
    expect(parsePickCustomId("rps:pick:abc:lizard")).toBeNull();
    expect(parsePickCustomId("rps:other:abc:rock")).toBeNull();
    expect(parsePickCustomId("rps:pick::rock")).toBeNull();
  });
});

describe("createGame", () => {
  it("sets expiry from now + default timeout", () => {
    const g = createGame({ id: "x", guildId: "g", channelId: "c", p1Id: "u1", p2Id: "u2", now: T0 });
    expect(g.expiresAt).toBe(T0 + GAME_TIMEOUT_MS);
    expect(g.p1Move).toBeNull();
    expect(g.p2Move).toBeNull();
  });
  it("honours a custom timeout and preset p2 move", () => {
    const g = createGame({ id: "x", guildId: "g", channelId: "c", p1Id: "u1", p2Id: null, now: T0, timeoutMs: 5000, presetP2Move: "rock" });
    expect(g.expiresAt).toBe(T0 + 5000);
    expect(g.p2Id).toBeNull();
    expect(g.p2Move).toBe("rock");
  });
});

describe("isPlayer / isExpired / isComplete", () => {
  it("detects participants including vs-bot (p2 null)", () => {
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
  it("detects completion only when both moves set", () => {
    expect(isComplete(makeGame())).toBe(false);
    expect(isComplete(makeGame({ p1Move: "rock" }))).toBe(false);
    expect(isComplete(makeGame({ p1Move: "rock", p2Move: "rock" }))).toBe(true);
  });
});

describe("recordPick", () => {
  it("records p1 then p2 and completes", () => {
    let g = makeGame();
    const r1 = recordPick(g, "u1", "rock", T0 + 1);
    expect(r1.ok).toBe(true);
    if (r1.ok) g = r1.game;
    expect(g.p1Move).toBe("rock");
    const r2 = recordPick(g, "u2", "scissors", T0 + 2);
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(isComplete(r2.game)).toBe(true);
  });
  it("does not mutate the input game", () => {
    const g = makeGame();
    recordPick(g, "u1", "rock", T0 + 1);
    expect(g.p1Move).toBeNull();
  });
  it("rejects a non-player", () => {
    const r = recordPick(makeGame(), "intruder", "rock", T0 + 1);
    expect(r).toEqual({ ok: false, reason: "not-player" });
  });
  it("rejects an expired game", () => {
    const g = makeGame({ expiresAt: T0 + 1000 });
    const r = recordPick(g, "u1", "rock", T0 + 1000);
    expect(r).toEqual({ ok: false, reason: "expired" });
  });
  it("rejects when already complete", () => {
    const g = makeGame({ p1Move: "rock", p2Move: "paper" });
    const r = recordPick(g, "u1", "rock", T0 + 1);
    expect(r).toEqual({ ok: false, reason: "complete" });
  });
  it("rejects a double pick by the same player", () => {
    const g = makeGame({ p1Move: "rock" });
    const r = recordPick(g, "u1", "paper", T0 + 1);
    expect(r).toEqual({ ok: false, reason: "already-picked" });

    const g2 = makeGame({ p2Move: "rock" });
    const r2 = recordPick(g2, "u2", "paper", T0 + 1);
    expect(r2).toEqual({ ok: false, reason: "already-picked" });
  });
  it("records a vs-bot game (p2 preset) when p1 picks", () => {
    const g = makeGame({ p2Id: null, p2Move: "rock" });
    const r = recordPick(g, "u1", "scissors", T0 + 1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(isComplete(r.game)).toBe(true);
  });
});

describe("computeResult", () => {
  it("returns null until complete", () => {
    expect(computeResult(makeGame())).toBeNull();
    expect(computeResult(makeGame({ p1Move: "rock" }))).toBeNull();
  });
  it("computes a p1 win", () => {
    const res = computeResult(makeGame({ p1Move: "rock", p2Move: "scissors" }));
    expect(res).toEqual({
      winner: "p1",
      p1Move: "rock",
      p2Move: "scissors",
      p1Outcome: "win",
      p2Outcome: "loss",
    });
  });
  it("computes a p2 win", () => {
    const res = computeResult(makeGame({ p1Move: "scissors", p2Move: "rock" }));
    expect(res?.winner).toBe("p2");
    expect(res?.p1Outcome).toBe("loss");
    expect(res?.p2Outcome).toBe("win");
  });
  it("computes a draw", () => {
    const res = computeResult(makeGame({ p1Move: "paper", p2Move: "paper" }));
    expect(res?.winner).toBe("draw");
    expect(res?.p1Outcome).toBe("draw");
    expect(res?.p2Outcome).toBe("draw");
  });
});