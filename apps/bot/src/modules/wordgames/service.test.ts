// §27.2 Word games — pure service layer tests.
import { describe, it, expect, vi } from "vitest";

vi.mock("@modest/game-data", () => ({
  englishWords: [
    "apple", "grape", "lemon", "mango", "peach", "berry", "melon",
    "tiger", "lion", "eagle", "falcon", "raven",
    "forest", "meadow", "canyon", "valley",
    "guitar", "piano", "violin",
  ],
}));

import {
  ABANDONED_GAME_TIMEOUT_MS,
  HANGMAN_LETTER_SETS,
  HANGMAN_CUSTOM_ID_PREFIX,
  isInDictionary,
  pickRandomWord,
  createHangman,
  isHangmanExpired,
  maskWord,
  isHangmanWon,
  renderGallows,
  guessLetter,
  buildHangmanLetterCustomId,
  decodeHangmanLetterCustomId,
  createWordChain,
  isWordChainTurnExpired,
  isWordChainExpired,
  currentWordChainPlayer,
  requiredLetterFor,
  countAlive,
  playWord,
  applyWordChainTimeout,
  scrambleWord,
  createAnagram,
  isAnagramExpired,
  isAnagramSolution,
  guessAnagram,
  pickAnagramWord,
} from "./service.js";
import { HANGMAN_MAX_LIVES, WORDCHAIN_TURN_MS } from "./schemas.js";
import type { HangmanGame, WordChainGame, AnagramGame } from "./schemas.js";

// ───────────────────────────── helpers ─────────────────────────────

function makeHangman(overrides: Partial<HangmanGame> = {}): HangmanGame {
  const now = 1_000_000;
  return {
    id: "h1",
    guildId: "g1",
    channelId: "c1",
    authorId: "u1",
    word: "apple",
    guessed: [],
    lives: HANGMAN_MAX_LIVES,
    createdAt: now,
    lastActivityAt: now,
    ended: false,
    won: false,
    ...overrides,
  };
}

function makeChain(overrides: Partial<WordChainGame> = {}): WordChainGame {
  const now = 1_000_000;
  return {
    id: "w1",
    guildId: "g1",
    channelId: "c1",
    authorId: "u1",
    players: [
      { userId: "u1", alive: true },
      { userId: "u2", alive: true },
    ],
    turnIndex: 0,
    lastWord: null,
    usedWords: [],
    requiredLetter: null,
    createdAt: now,
    turnStartedAt: now,
    ended: false,
    winnerId: null,
    ...overrides,
  };
}

function makeAnagram(overrides: Partial<AnagramGame> = {}): AnagramGame {
  const now = 1_000_000;
  return {
    id: "a1",
    guildId: "g1",
    channelId: "c1",
    authorId: "u1",
    word: "apple",
    scrambled: "pleap",
    createdAt: now,
    lastActivityAt: now,
    ended: false,
    winnerId: null,
    ...overrides,
  };
}

// ───────────────────────────── dictionary ─────────────────────────────

describe("isInDictionary", () => {
  it("accepts a bundled word (case-insensitive)", () => {
    expect(isInDictionary("Apple")).toBe(true);
    expect(isInDictionary("  TIGER ")).toBe(true);
  });
  it("rejects an unknown word", () => {
    expect(isInDictionary("zzzz")).toBe(false);
  });
});

describe("pickRandomWord", () => {
  it("returns a word at or above the min length", () => {
    const w = pickRandomWord(5, () => 0);
    expect(w.length).toBeGreaterThanOrEqual(5);
    expect(isInDictionary(w)).toBe(true);
  });
  it("returns 'error' when no word matches the constraint", () => {
    expect(pickRandomWord(999, () => 0)).toBe("error");
  });
});

// ───────────────────────────── hangman ─────────────────────────────

describe("createHangman", () => {
  it("creates a game with defaults", () => {
    const g = createHangman({ id: "x", guildId: "g", channelId: "c", authorId: "u", word: "APPLE", now: 10 });
    expect(g.word).toBe("apple");
    expect(g.lives).toBe(HANGMAN_MAX_LIVES);
    expect(g.guessed).toEqual([]);
    expect(g.ended).toBe(false);
    expect(g.lastActivityAt).toBe(10);
  });
});

describe("isHangmanExpired", () => {
  it("false while active", () => {
    const g = makeHangman({ lastActivityAt: 1000 });
    expect(isHangmanExpired(g, 1000 + ABANDONED_GAME_TIMEOUT_MS - 1)).toBe(false);
  });
  it("true once abandoned", () => {
    const g = makeHangman({ lastActivityAt: 1000 });
    expect(isHangmanExpired(g, 1000 + ABANDONED_GAME_TIMEOUT_MS)).toBe(true);
  });
  it("false when already ended", () => {
    const g = makeHangman({ ended: true, lastActivityAt: 0 });
    expect(isHangmanExpired(g, 10_000_000)).toBe(false);
  });
});

describe("maskWord", () => {
  it("masks unguessed letters", () => {
    const g = makeHangman({ word: "apple", guessed: ["A"] });
    expect(maskWord(g)).toBe("A _ _ _ _");
  });
  it("reveals all guessed letters", () => {
    const g = makeHangman({ word: "apple", guessed: ["A", "P", "L", "E"] });
    expect(maskWord(g)).toBe("A P P L E");
  });
});

describe("isHangmanWon", () => {
  it("false when letters remain", () => {
    expect(isHangmanWon(makeHangman({ word: "apple", guessed: ["A"] }))).toBe(false);
  });
  it("true when all letters guessed", () => {
    expect(isHangmanWon(makeHangman({ word: "apple", guessed: ["A", "P", "L", "E"] }))).toBe(true);
  });
});

describe("renderGallows", () => {
  it("renders without error across all life counts", () => {
    for (let lives = 0; lives <= HANGMAN_MAX_LIVES; lives += 1) {
      expect(renderGallows(lives)).toContain("+---+");
    }
  });
  it("shows a head after one life lost", () => {
    expect(renderGallows(HANGMAN_MAX_LIVES - 1)).toContain("O");
  });
  it("clamps out-of-range values", () => {
    // 99 clamps up to full lives (no head); -5 clamps down to 0 lives (full gallows).
    expect(renderGallows(99)).not.toContain("O");
    expect(renderGallows(-5)).toContain("O");
  });
});

describe("guessLetter", () => {
  it("accepts a correct letter and keeps playing", () => {
    const res = guessLetter(makeHangman(), "a", 1_000_100);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);
    expect(res.hit).toBe(true);
    expect(res.status).toBe("playing");
    expect(res.game.guessed).toEqual(["A"]);
    expect(res.game.lives).toBe(HANGMAN_MAX_LIVES);
  });

  it("loses a life on a wrong letter", () => {
    const res = guessLetter(makeHangman(), "z", 1_000_100);
    if (!res.ok) throw new Error(res.reason);
    expect(res.hit).toBe(false);
    expect(res.game.lives).toBe(HANGMAN_MAX_LIVES - 1);
    expect(res.status).toBe("playing");
  });

  it("wins when the final letter is guessed", () => {
    const g = makeHangman({ word: "cat", guessed: ["C", "A"] });
    // "cat" not in dict but guessLetter doesn't check dict; use apple instead.
    const g2 = makeHangman({ word: "apple", guessed: ["A", "P", "L"] });
    const res = guessLetter(g2, "e", 1_000_100);
    if (!res.ok) throw new Error(res.reason);
    expect(res.status).toBe("won");
    expect(res.game.ended).toBe(true);
    expect(res.game.won).toBe(true);
    void g;
  });

  it("loses when lives reach zero", () => {
    const g = makeHangman({ lives: 1 });
    const res = guessLetter(g, "z", 1_000_100);
    if (!res.ok) throw new Error(res.reason);
    expect(res.status).toBe("lost");
    expect(res.game.ended).toBe(true);
    expect(res.game.won).toBe(false);
  });

  it("rejects an already-guessed letter", () => {
    const res = guessLetter(makeHangman({ guessed: ["A"] }), "a", 1_000_100);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("already-guessed");
  });

  it("rejects an invalid letter", () => {
    const res = guessLetter(makeHangman(), "1", 1_000_100);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("invalid-letter");
  });

  it("rejects an ended game", () => {
    const res = guessLetter(makeHangman({ ended: true }), "a", 1_000_100);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("game-ended");
  });

  it("rejects an expired game", () => {
    const g = makeHangman({ lastActivityAt: 0 });
    const res = guessLetter(g, "a", ABANDONED_GAME_TIMEOUT_MS + 1);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("expired");
  });

  it("does not mutate the original game", () => {
    const g = makeHangman();
    const before = [...g.guessed];
    guessLetter(g, "a", 1_000_100);
    expect(g.guessed).toEqual(before);
  });
});

describe("hangman customId", () => {
  it("roundtrips via build + decode", () => {
    const id = buildHangmanLetterCustomId("game9", "a");
    expect(id).toBe(`${HANGMAN_CUSTOM_ID_PREFIX}:game9:A`);
    expect(decodeHangmanLetterCustomId(id)).toEqual({ gameId: "game9", letter: "A" });
  });
  it("returns null for malformed ids", () => {
    expect(decodeHangmanLetterCustomId("wg:hangman:letter:game9")).toBeNull();
    expect(decodeHangmanLetterCustomId("x:hangman:letter:game9:A")).toBeNull();
    expect(decodeHangmanLetterCustomId("wg:hangman:letter:game9:1")).toBeNull();
    expect(decodeHangmanLetterCustomId("wg:hangman:letter::A")).toBeNull();
  });
  it("exposes two letter sets A–M and N–Z", () => {
    expect(HANGMAN_LETTER_SETS[0]).toBe("ABCDEFGHIJKLM");
    expect(HANGMAN_LETTER_SETS[1]).toBe("NOPQRSTUVWXYZ");
  });
});

// ───────────────────────────── word chain ─────────────────────────────

describe("createWordChain", () => {
  it("creates a two-player game", () => {
    const g = createWordChain({ id: "w", guildId: "g", channelId: "c", authorId: "u1", playerIds: ["u1", "u2"], now: 5 });
    expect(g.players.length).toBe(2);
    expect(g.turnIndex).toBe(0);
    expect(g.ended).toBe(false);
    expect(g.requiredLetter).toBeNull();
  });
  it("ends immediately with fewer than two players", () => {
    const g = createWordChain({ id: "w", guildId: "g", channelId: "c", authorId: "u1", playerIds: ["u1"], now: 5 });
    expect(g.ended).toBe(true);
  });
});

describe("isWordChainTurnExpired", () => {
  it("false before 30s", () => {
    const g = makeChain({ turnStartedAt: 1000 });
    expect(isWordChainTurnExpired(g, 1000 + WORDCHAIN_TURN_MS - 1)).toBe(false);
  });
  it("true at 30s", () => {
    const g = makeChain({ turnStartedAt: 1000 });
    expect(isWordChainTurnExpired(g, 1000 + WORDCHAIN_TURN_MS)).toBe(true);
  });
  it("false when ended", () => {
    const g = makeChain({ ended: true, turnStartedAt: 0 });
    expect(isWordChainTurnExpired(g, 10_000_000)).toBe(false);
  });
});

describe("isWordChainExpired", () => {
  it("false while a turn is live", () => {
    const g = makeChain({ turnStartedAt: 1000 });
    expect(isWordChainExpired(g, 1000 + WORDCHAIN_TURN_MS + 1)).toBe(false);
  });
  it("true once abandoned past the timeout", () => {
    const g = makeChain({ turnStartedAt: 1000 });
    expect(isWordChainExpired(g, 1000 + ABANDONED_GAME_TIMEOUT_MS)).toBe(true);
  });
});

describe("currentWordChainPlayer", () => {
  it("returns the player whose turn it is", () => {
    expect(currentWordChainPlayer(makeChain())?.userId).toBe("u1");
  });
  it("returns null when ended", () => {
    expect(currentWordChainPlayer(makeChain({ ended: true }))).toBeNull();
  });
});

describe("requiredLetterFor", () => {
  it("returns the last letter uppercased", () => {
    expect(requiredLetterFor("apple")).toBe("E");
  });
  it("returns null for no word", () => {
    expect(requiredLetterFor(null)).toBeNull();
  });
});

describe("countAlive", () => {
  it("counts alive players", () => {
    expect(countAlive([{ userId: "a", alive: true }, { userId: "b", alive: false }])).toBe(1);
  });
});

describe("playWord", () => {
  const dict = (w: string) => ["apple", "elephant", "tiger", "raven", "eagle"].includes(w);

  it("accepts a valid starting word and advances the turn", () => {
    const res = playWord(makeChain(), "u1", "apple", 1_000_100, dict);
    expect(res.ok).toBe(true);
    if (!res.ok || res.accepted !== true) throw new Error("expected accept");
    expect(res.game.lastWord).toBe("apple");
    expect(res.game.requiredLetter).toBe("E");
    expect(res.game.turnIndex).toBe(1);
    expect(res.game.usedWords).toEqual(["apple"]);
  });

  it("enforces the required starting letter", () => {
    const g = makeChain({ lastWord: "apple", requiredLetter: "E", usedWords: ["apple"], turnIndex: 1 });
    const res = playWord(g, "u2", "tiger", 1_000_100, dict);
    expect(res.ok).toBe(true);
    if (!res.ok || res.accepted !== false) throw new Error("expected reject");
    expect(res.reason).toBe("wrong-letter");
    // u2 eliminated, u1 remains → game ends with u1 winner.
    expect(res.game.ended).toBe(true);
    expect(res.game.winnerId).toBe("u1");
  });

  it("rejects a word not in the dictionary", () => {
    const res = playWord(makeChain(), "u1", "zzzz", 1_000_100, dict);
    if (!res.ok || res.accepted !== false) throw new Error("expected reject");
    expect(res.reason).toBe("not-in-dictionary");
  });

  it("rejects a repeated word", () => {
    const g = makeChain({ lastWord: "tiger", requiredLetter: "R", usedWords: ["apple", "tiger"], turnIndex: 1 });
    const res = playWord(g, "u2", "raven", 1_000_100, dict);
    // raven is valid and not repeated → accepted; craft a repeat instead:
    expect(res.ok).toBe(true);
    const g2 = makeChain({ lastWord: "eagle", requiredLetter: "E", usedWords: ["apple", "eagle"], turnIndex: 1 });
    const res2 = playWord(g2, "u2", "elephant", 1_000_100, dict);
    // "elephant" not repeated; test actual repeat:
    const g3 = makeChain({ lastWord: "tiger", requiredLetter: "R", usedWords: ["raven"], turnIndex: 1 });
    const res3 = playWord(g3, "u2", "raven", 1_000_100, dict);
    if (!res3.ok || res3.accepted !== false) throw new Error("expected reject");
    expect(res3.reason).toBe("repeated");
    void res2;
  });

  it("rejects a too-short word", () => {
    const res = playWord(makeChain(), "u1", "at", 1_000_100, dict);
    if (!res.ok || res.accepted !== false) throw new Error("expected reject");
    expect(res.reason).toBe("too-short");
  });

  it("rejects a play when it is not the user's turn", () => {
    const res = playWord(makeChain(), "u2", "apple", 1_000_100, dict);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("not-your-turn");
  });

  it("rejects a play on an ended game", () => {
    const res = playWord(makeChain({ ended: true }), "u1", "apple", 1_000_100, dict);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("game-ended");
  });

  it("elimination that leaves >1 players keeps the game going", () => {
    const g = makeChain({
      players: [
        { userId: "u1", alive: true },
        { userId: "u2", alive: true },
        { userId: "u3", alive: true },
      ],
    });
    const res = playWord(g, "u1", "bad", 1_000_100, dict);
    if (!res.ok || res.accepted !== false) throw new Error("expected reject");
    expect(res.reason).toBe("not-in-dictionary");
    expect(res.game.ended).toBe(false);
    expect(res.game.players[0]?.alive).toBe(false);
  });
});

describe("applyWordChainTimeout", () => {
  it("eliminates the current player and advances", () => {
    const g = makeChain({
      players: [
        { userId: "u1", alive: true },
        { userId: "u2", alive: true },
        { userId: "u3", alive: true },
      ],
    });
    const next = applyWordChainTimeout(g, 2_000_000);
    expect(next.players[0]?.alive).toBe(false);
    expect(next.ended).toBe(false);
  });
  it("ends the game when one player remains", () => {
    const next = applyWordChainTimeout(makeChain(), 2_000_000);
    expect(next.ended).toBe(true);
    expect(next.winnerId).toBe("u2");
  });
  it("is a no-op on an ended game", () => {
    const g = makeChain({ ended: true });
    expect(applyWordChainTimeout(g, 9_000_000)).toBe(g);
  });
});

// ───────────────────────────── anagram ─────────────────────────────

describe("scrambleWord", () => {
  it("produces a permutation of the letters", () => {
    const s = scrambleWord("apple", () => 0.5);
    expect(s.split("").sort().join("")).toBe("apple".split("").sort().join(""));
  });
  it("avoids returning the original order when possible", () => {
    // With rng that would keep order, the swap branch kicks in.
    const s = scrambleWord("abcd", () => 0);
    expect(s).not.toBe("abcd");
  });
});

describe("createAnagram", () => {
  it("creates a game with a scrambled word", () => {
    const g = createAnagram({ id: "a", guildId: "g", channelId: "c", authorId: "u", word: "APPLE", now: 3, rng: () => 0.5 });
    expect(g.word).toBe("apple");
    expect(g.scrambled.split("").sort().join("")).toBe("apple".split("").sort().join(""));
    expect(g.ended).toBe(false);
  });
});

describe("isAnagramExpired", () => {
  it("false while active", () => {
    expect(isAnagramExpired(makeAnagram({ lastActivityAt: 1000 }), 1000 + ABANDONED_GAME_TIMEOUT_MS - 1)).toBe(false);
  });
  it("true once abandoned", () => {
    expect(isAnagramExpired(makeAnagram({ lastActivityAt: 1000 }), 1000 + ABANDONED_GAME_TIMEOUT_MS)).toBe(true);
  });
  it("false when ended", () => {
    expect(isAnagramExpired(makeAnagram({ ended: true, lastActivityAt: 0 }), 10_000_000)).toBe(false);
  });
});

describe("isAnagramSolution", () => {
  it("matches case-insensitively", () => {
    expect(isAnagramSolution(makeAnagram({ word: "apple" }), "APPLE")).toBe(true);
  });
  it("rejects a wrong guess", () => {
    expect(isAnagramSolution(makeAnagram({ word: "apple" }), "grape")).toBe(false);
  });
});

describe("guessAnagram", () => {
  it("solves on a correct guess", () => {
    const res = guessAnagram(makeAnagram(), "u2", "apple", 1_000_100);
    expect(res.ok).toBe(true);
    if (!res.ok || res.solved !== true) throw new Error("expected solve");
    expect(res.winnerId).toBe("u2");
    expect(res.game.ended).toBe(true);
    expect(res.game.winnerId).toBe("u2");
  });
  it("keeps playing on a wrong guess", () => {
    const res = guessAnagram(makeAnagram(), "u2", "grape", 1_000_100);
    expect(res.ok).toBe(true);
    if (!res.ok || res.solved !== false) throw new Error("expected unsolved");
    expect(res.game.ended).toBe(false);
  });
  it("rejects an ended game", () => {
    const res = guessAnagram(makeAnagram({ ended: true }), "u2", "apple", 1_000_100);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("game-ended");
  });
  it("rejects an expired game", () => {
    const res = guessAnagram(makeAnagram({ lastActivityAt: 0 }), "u2", "apple", ABANDONED_GAME_TIMEOUT_MS + 1);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("expected failure");
    expect(res.reason).toBe("expired");
  });
});

describe("pickAnagramWord", () => {
  it("returns an anagram-eligible word", () => {
    const w = pickAnagramWord(() => 0);
    expect(w.length).toBeGreaterThanOrEqual(4);
    expect(isInDictionary(w)).toBe(true);
  });
});