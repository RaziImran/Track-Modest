// §27.1 Trivia — pure service layer tests.
import { describe, it, expect, vi } from "vitest";

vi.mock("@modest/game-data", () => ({
  generalQuestions: [
    { question: "Q1", options: ["A", "B", "C", "D"], correctIndex: 0, category: "general", difficulty: "easy", source: "bank" },
    { question: "Q2", options: ["A", "B", "C", "D"], correctIndex: 1, category: "general", difficulty: "easy", source: "bank" },
    { question: "Q3", options: ["A", "B", "C", "D"], correctIndex: 2, category: "general", difficulty: "hard", source: "bank" },
  ],
  scienceQuestions: [
    { question: "Q4", options: ["A", "B", "C", "D"], correctIndex: 0, category: "science", difficulty: "medium", source: "bank" },
  ],
  historyQuestions: [
    { question: "Q5", options: ["A", "B", "C", "D"], correctIndex: 0, category: "history", difficulty: "medium", source: "bank" },
  ],
  geographyQuestions: [
    { question: "Q6", options: ["A", "B", "C", "D"], correctIndex: 0, category: "geography", difficulty: "easy", source: "bank" },
  ],
  entertainmentQuestions: [
    { question: "Q7", options: ["A", "B", "C", "D"], correctIndex: 0, category: "entertainment", difficulty: "easy", source: "bank" },
  ],
  sportsQuestions: [
    { question: "Q8", options: ["A", "B", "C", "D"], correctIndex: 0, category: "sports", difficulty: "hard", source: "bank" },
  ],
}));

import {
  selectQuestions,
  validateQuestion,
  validateGeneratedQuestion,
  createGame,
  isExpired,
  isGameEnded,
  advanceRound,
  recordAnswer,
  getCurrentQuestion,
  buildScoreboard,
  calculateWinnerCoins,
  canEarnEventRep,
  buildAnswerCustomId,
  parseAnswerCustomId,
  cacheKey,
  GeneratedQuestionCache,
  CATEGORIES,
  DIFFICULTIES,
  ROUND_TIME_MS,
  POINTS_FIRST_CORRECT,
  POINTS_OTHER_CORRECT,
  WINNER_COINS_PER_5_ROUNDS,
  WINNER_DAILY_COIN_CAP,
  REP_AWARD,
} from "./service.js";
import type { TriviaQuestion, TriviaGame } from "./schemas.js";

// ───────────────────────────── test helpers ─────────────────────────────

const MOCK_QUESTIONS: TriviaQuestion[] = [
  {
    question: "What is 2+2?",
    options: ["3", "4", "5", "6"],
    correctIndex: 1,
    explanation: "Basic arithmetic.",
    category: "general",
    difficulty: "easy",
    source: "bank",
  },
  {
    question: "What is the capital of France?",
    options: ["London", "Berlin", "Paris", "Madrid"],
    correctIndex: 2,
    explanation: "Paris is the capital.",
    category: "general",
    difficulty: "easy",
    source: "bank",
  },
  {
    question: "What is H2O?",
    options: ["Salt", "Water", "Sugar", "Oil"],
    correctIndex: 1,
    category: "science",
    difficulty: "medium",
    source: "bank",
  },
  {
    question: "Who wrote Hamlet?",
    options: ["Shakespeare", "Dickens", "Austen", "Tolkien"],
    correctIndex: 0,
    category: "history",
    difficulty: "medium",
    source: "bank",
  },
];

function makeGame(overrides: Partial<TriviaGame> = {}): TriviaGame {
  const now = Date.now();
  return {
    id: "test-game",
    guildId: "guild1",
    channelId: "channel1",
    authorId: "user1",
    category: "mixed",
    difficulty: "mixed",
    totalRounds: 3,
    currentRound: 0,
    questions: MOCK_QUESTIONS.slice(0, 3),
    scores: {},
    answeredThisRound: {},
    firstCorrectUserId: null,
    roundComplete: false,
    createdAt: now,
    expiresAt: now + 5 * 60 * 1000,
    ended: false,
    ...overrides,
  };
}

// ───────────────────────────── question selection ─────────────────────────────

describe("selectQuestions", () => {
  it("returns requested number of questions from pool", () => {
    const questions = selectQuestions("general", "easy", 2, () => 0.5);
    expect(questions.length).toBe(2);
  });

  it("returns all available if pool smaller than count", () => {
    const questions = selectQuestions("science", "hard", 10, () => 0.5);
    expect(questions.length).toBeLessThanOrEqual(10);
  });

  it("filters by category", () => {
    const questions = selectQuestions("science", "mixed", 10, () => 0.5);
    expect(questions.every((q) => q.category === "science")).toBe(true);
  });

  it("filters by difficulty", () => {
    const questions = selectQuestions("general", "easy", 10, () => 0.5);
    expect(questions.every((q) => q.difficulty === "easy")).toBe(true);
  });

  it("returns mixed category when 'mixed'", () => {
    const questions = selectQuestions("mixed", "mixed", 10, () => 0.5);
    expect(questions.length).toBeGreaterThan(0);
  });
});

describe("validateQuestion", () => {
  it("accepts valid question", () => {
    const q = validateQuestion({
      question: "Test?",
      options: ["A", "B", "C", "D"],
      correctIndex: 0,
      category: "general",
      difficulty: "easy",
    });
    expect(q).not.toBeNull();
    expect(q?.correctIndex).toBe(0);
  });

  it("rejects invalid correctIndex", () => {
    const q = validateQuestion({
      question: "Test?",
      options: ["A", "B", "C", "D"],
      correctIndex: 4,
    });
    expect(q).toBeNull();
  });

  it("rejects wrong number of options", () => {
    const q = validateQuestion({
      question: "Test?",
      options: ["A", "B", "C"],
      correctIndex: 0,
    });
    expect(q).toBeNull();
  });

  it("rejects empty question", () => {
    const q = validateQuestion({
      question: "",
      options: ["A", "B", "C", "D"],
      correctIndex: 0,
    });
    expect(q).toBeNull();
  });
});

describe("validateGeneratedQuestion", () => {
  it("accepts valid AI question", () => {
    const q = validateGeneratedQuestion({
      question: "AI generated?",
      options: ["1", "2", "3", "4"],
      correctIndex: 2,
      explanation: "From AI",
    });
    expect(q).not.toBeNull();
  });

  it("rejects invalid schema", () => {
    const q = validateGeneratedQuestion({
      question: "Test",
      options: ["A", "B"],
      correctIndex: 0,
    });
    expect(q).toBeNull();
  });
});

// ───────────────────────────── game lifecycle ─────────────────────────────

describe("createGame", () => {
  it("creates game with correct defaults", () => {
    const now = Date.now();
    const game = createGame({
      id: "g1",
      guildId: "guild1",
      channelId: "channel1",
      authorId: "user1",
      category: "general",
      difficulty: "easy",
      totalRounds: 5,
      questions: MOCK_QUESTIONS.slice(0, 5),
      now,
    });
    expect(game.id).toBe("g1");
    expect(game.currentRound).toBe(0);
    expect(game.scores).toEqual({});
    expect(game.answeredThisRound).toEqual({});
    expect(game.firstCorrectUserId).toBeNull();
    expect(game.roundComplete).toBe(false);
    expect(game.ended).toBe(false);
    expect(game.expiresAt).toBe(now + 5 * 60 * 1000);
  });

  it("uses custom timeout when provided", () => {
    const now = Date.now();
    const game = createGame({
      id: "g1",
      guildId: "guild1",
      channelId: "channel1",
      authorId: "user1",
      category: "general",
      difficulty: "easy",
      totalRounds: 5,
      questions: [],
      now,
      timeoutMs: 60000,
    });
    expect(game.expiresAt).toBe(now + 60000);
  });
});

describe("isExpired", () => {
  it("returns false for active game", () => {
    const game = makeGame({ expiresAt: Date.now() + 10000 });
    expect(isExpired(game, Date.now())).toBe(false);
  });

  it("returns true for expired game", () => {
    const game = makeGame({ expiresAt: Date.now() - 1000 });
    expect(isExpired(game, Date.now())).toBe(true);
  });
});

describe("isGameEnded", () => {
  it("returns false for active game", () => {
    const game = makeGame();
    expect(isGameEnded(game)).toBe(false);
  });

  it("returns true when ended flag set", () => {
    const game = makeGame({ ended: true });
    expect(isGameEnded(game)).toBe(true);
  });

  it("returns true when all rounds complete", () => {
    const game = makeGame({ currentRound: 3, totalRounds: 3 });
    expect(isGameEnded(game)).toBe(true);
  });
});

describe("advanceRound", () => {
  it("advances to next round", () => {
    const game = makeGame({ currentRound: 0 });
    const next = advanceRound(game);
    expect(next.currentRound).toBe(1);
    expect(next.answeredThisRound).toEqual({});
    expect(next.firstCorrectUserId).toBeNull();
    expect(next.roundComplete).toBe(false);
  });

  it("marks ended on last round", () => {
    const game = makeGame({ currentRound: 2, totalRounds: 3 });
    const next = advanceRound(game);
    expect(next.ended).toBe(true);
    expect(next.roundComplete).toBe(true);
  });
});

// ───────────────────────────── answer validation ─────────────────────────────

describe("recordAnswer", () => {
  it("accepts correct first answer", () => {
    const game = makeGame();
    const res = recordAnswer(game, "user1", 1, Date.now()); // Q0 correctIndex=1
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);
    expect(res.correct).toBe(true);
    expect(res.first).toBe(true);
    expect(res.points).toBe(POINTS_FIRST_CORRECT);
    expect(res.game.scores["user1"]).toBe(POINTS_FIRST_CORRECT);
    expect(res.game.firstCorrectUserId).toBe("user1");
  });

  it("accepts correct but not-first answer", () => {
    const game = makeGame({ firstCorrectUserId: "user2" });
    const res = recordAnswer(game, "user1", 1, Date.now());
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);
    expect(res.correct).toBe(true);
    expect(res.first).toBe(false);
    expect(res.points).toBe(POINTS_OTHER_CORRECT);
  });

  it("rejects incorrect answer", () => {
    const game = makeGame();
    const res = recordAnswer(game, "user1", 0, Date.now()); // wrong
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);
    expect(res.correct).toBe(false);
    expect(res.points).toBe(0);
    expect(res.game.scores["user1"]).toBeUndefined();
  });

  it("rejects already-answered user", () => {
    const game = makeGame({ answeredThisRound: { user1: 1 } });
    const res = recordAnswer(game, "user1", 2, Date.now());
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected failure");
    expect(res.reason).toBe("already-answered");
  });

  it("rejects expired game", () => {
    const game = makeGame({ expiresAt: Date.now() - 1000 });
    const res = recordAnswer(game, "user1", 1, Date.now());
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected failure");
    expect(res.reason).toBe("expired");
  });

  it("rejects ended game", () => {
    const game = makeGame({ ended: true });
    const res = recordAnswer(game, "user1", 1, Date.now());
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected failure");
    expect(res.reason).toBe("game-ended");
  });

  it("rejects completed round", () => {
    const game = makeGame({ roundComplete: true });
    const res = recordAnswer(game, "user1", 1, Date.now());
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected failure");
    expect(res.reason).toBe("round-complete");
  });

  it("rejects invalid option index", () => {
    const game = makeGame();
    const res = recordAnswer(game, "user1", 5, Date.now());
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected failure");
    expect(res.reason).toBe("invalid-option");
  });

  it("includes explanation in result", () => {
    const game = makeGame();
    const res = recordAnswer(game, "user1", 1, Date.now());
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.reason);
    expect(res.explanation).toBe("Basic arithmetic.");
  });

  it("does not mutate original game", () => {
    const game = makeGame();
    const originalScores = { ...game.scores };
    recordAnswer(game, "user1", 1, Date.now());
    expect(game.scores).toEqual(originalScores);
  });
});

describe("getCurrentQuestion", () => {
  it("returns question for current round", () => {
    const game = makeGame({ currentRound: 1 });
    const q = getCurrentQuestion(game);
    expect(q).toEqual(MOCK_QUESTIONS[1]);
  });

  it("returns null when round out of bounds", () => {
    const game = makeGame({ currentRound: 10 });
    const q = getCurrentQuestion(game);
    expect(q).toBeNull();
  });
});

// ───────────────────────────── scoring & rewards ─────────────────────────────

describe("buildScoreboard", () => {
  it("sorts by points descending", () => {
    const game = makeGame({ scores: { user1: 5, user2: 10, user3: 3 } });
    const board = buildScoreboard(game, { user1: "U1", user2: "U2", user3: "U3" });
    expect(board[0]!.userId).toBe("user2");
    expect(board[1]!.userId).toBe("user1");
    expect(board[2]!.userId).toBe("user3");
  });

  it("uses fallback username when missing", () => {
    const game = makeGame({ scores: { user1: 5 } });
    const board = buildScoreboard(game, {});
    expect(board[0]!.username).toContain("User");
  });
});

describe("calculateWinnerCoins", () => {
  it("calculates base reward: 100 * rounds/5", () => {
    const reward = calculateWinnerCoins(5, 0);
    expect(reward.coins).toBe(100);
    expect(reward.dailyCapHit).toBe(false);
  });

  it("calculates for 10 rounds = 200", () => {
    const reward = calculateWinnerCoins(10, 0);
    expect(reward.coins).toBe(200);
  });

  it("calculates for 20 rounds = 400", () => {
    const reward = calculateWinnerCoins(20, 0);
    expect(reward.coins).toBe(400);
  });

  it("applies daily cap", () => {
    const reward = calculateWinnerCoins(20, 450); // 400 would exceed 500 cap
    expect(reward.coins).toBe(50); // 500 - 450
    expect(reward.dailyCapHit).toBe(true);
  });

  it("caps at daily max", () => {
    const reward = calculateWinnerCoins(20, 500);
    expect(reward.coins).toBe(0);
    expect(reward.dailyCapHit).toBe(true);
  });
});

describe("canEarnEventRep", () => {
  it("returns true when no rep earned today", () => {
    expect(canEarnEventRep(0)).toBe(true);
  });

  it("returns false when already earned", () => {
    expect(canEarnEventRep(1)).toBe(false);
  });
});

// ───────────────────────────── customId encode/decode ─────────────────────────────

describe("buildAnswerCustomId / parseAnswerCustomId", () => {
  it("roundtrips correctly", () => {
    const id = buildAnswerCustomId("game123", 2, 3);
    expect(id).toBe("trivia:answer:game123:2:3");
    const parsed = parseAnswerCustomId(id);
    expect(parsed).toEqual({ gameId: "game123", round: 2, optionIndex: 3 });
  });

  it("returns null for malformed id", () => {
    expect(parseAnswerCustomId("trivia:answer:game123")).toBeNull();
    expect(parseAnswerCustomId("other:answer:game123:0:1")).toBeNull();
    expect(parseAnswerCustomId("trivia:answer:game123:0:5")).toBeNull(); // invalid option
  });
});

// ───────────────────────────── cache key ─────────────────────────────

describe("cacheKey", () => {
  it("builds key from category and difficulty", () => {
    expect(cacheKey("general", "easy")).toBe("general:easy");
    expect(cacheKey("mixed", "mixed")).toBe("mixed:mixed");
  });
});

// ───────────────────────────── GeneratedQuestionCache ─────────────────────────────

describe("GeneratedQuestionCache", () => {
  it("stores and retrieves questions", () => {
    const cache = new GeneratedQuestionCache();
    const questions = [{ question: "Q?", options: ["A","B","C","D"], correctIndex: 0 }];
    cache.set("general:easy", questions);
    expect(cache.get("general:easy")).toEqual(questions);
  });

  it("returns undefined for missing key", () => {
    const cache = new GeneratedQuestionCache();
    expect(cache.get("missing")).toBeUndefined();
  });

  it("evicts oldest when over max", () => {
    const cache = new GeneratedQuestionCache(2);
    cache.set("a", [{ question: "A", options: ["1","2","3","4"], correctIndex: 0 }]);
    cache.set("b", [{ question: "B", options: ["1","2","3","4"], correctIndex: 0 }]);
    cache.set("c", [{ question: "C", options: ["1","2","3","4"], correctIndex: 0 }]);
    expect(cache.has("a")).toBe(false); // evicted
    expect(cache.has("b")).toBe(true);
    expect(cache.has("c")).toBe(true);
  });

  it("clears all entries", () => {
    const cache = new GeneratedQuestionCache();
    cache.set("a", [{ question: "A", options: ["1","2","3","4"], correctIndex: 0 }]);
    cache.clear();
    expect(cache.get("a")).toBeUndefined();
  });
});

// ───────────────────────────── constants ─────────────────────────────

describe("constants", () => {
  it("has expected categories", () => {
    expect(CATEGORIES).toContain("general");
    expect(CATEGORIES).toContain("science");
    expect(CATEGORIES).toContain("history");
    expect(CATEGORIES).toContain("geography");
    expect(CATEGORIES).toContain("entertainment");
    expect(CATEGORIES).toContain("sports");
  });

  it("has expected difficulties", () => {
    expect(DIFFICULTIES).toEqual(["easy", "medium", "hard"]);
  });

  it("has correct scoring constants", () => {
    expect(POINTS_FIRST_CORRECT).toBe(3);
    expect(POINTS_OTHER_CORRECT).toBe(1);
    expect(WINNER_COINS_PER_5_ROUNDS).toBe(100);
    expect(WINNER_DAILY_COIN_CAP).toBe(500);
    expect(REP_AWARD).toBe(1);
    expect(ROUND_TIME_MS).toBe(20_000);
  });
});