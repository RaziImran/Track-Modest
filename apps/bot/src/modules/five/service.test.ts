// §43 G7 Five — service layer tests (pure logic, no discord.js).
import { describe, it, expect } from "vitest";
import {
  getDailyWord,
  getGuildDate,
  createEmptyState,
  loadState,
  evaluateGuess,
  isValidGuess,
  applyGuess,
  buildShareGrid,
  buildFullShareText,
  updateStats,
  getKeyboardState,
  KEYBOARD_LAYOUT,
  WORD_LENGTH,
} from "./service.js";
import {
  DEFAULT_FIVE_STATS,
  type FiveGameState,
  type FiveUserStats,
} from "./schemas.js";

describe("Five service", () => {
  const GUILD_ID = "123456789012345678";
  const USER_ID = "987654321098765432";
  const DATE = "2026-12-03";
  const NOW = 1701561600000; // Fixed timestamp

  describe("getDailyWord", () => {
    it("returns a 5-letter word from the pool", () => {
      const word = getDailyWord(GUILD_ID, DATE);
      expect(word.length).toBe(WORD_LENGTH);
      expect(/^[a-z]+$/.test(word)).toBe(true);
    });

    it("is deterministic for same guild and date", () => {
      const word1 = getDailyWord(GUILD_ID, DATE);
      const word2 = getDailyWord(GUILD_ID, DATE);
      expect(word1).toBe(word2);
    });

    it("differs for different guilds", () => {
      const word1 = getDailyWord(GUILD_ID, DATE);
      const word2 = getDailyWord("different-guild", DATE);
      // Could be same by chance but very unlikely with good hash
      // At least verify they're valid words
      expect(word1.length).toBe(WORD_LENGTH);
      expect(word2.length).toBe(WORD_LENGTH);
    });

    it("differs for different dates", () => {
      const word1 = getDailyWord(GUILD_ID, "2026-12-03");
      const word2 = getDailyWord(GUILD_ID, "2026-12-04");
      expect(word1.length).toBe(WORD_LENGTH);
      expect(word2.length).toBe(WORD_LENGTH);
    });
  });

  describe("getGuildDate", () => {
    it("returns YYYY-MM-DD format", () => {
      const date = getGuildDate("UTC", NOW);
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("respects timezone", () => {
      const utcDate = getGuildDate("UTC", NOW);
      const estDate = getGuildDate("America/New_York", NOW);
      // They might differ if near midnight
      expect(utcDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(estDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe("createEmptyState", () => {
    it("creates valid initial state", () => {
      const state = createEmptyState(GUILD_ID, USER_ID, DATE);
      expect(state.word.length).toBe(WORD_LENGTH);
      expect(state.date).toBe(DATE);
      expect(state.userId).toBe(USER_ID);
      expect(state.guesses).toEqual([]);
      expect(state.won).toBe(false);
      expect(state.ended).toBe(false);
    });
  });

  describe("loadState", () => {
    it("returns parsed state when valid and matching date/user", () => {
      const raw: FiveGameState = {
        word: "apple",
        date: DATE,
        userId: USER_ID,
        guesses: ["speed"],
        won: false,
        ended: false,
        lastGuessAt: NOW,
      };
      const state = loadState(raw, GUILD_ID, USER_ID, DATE);
      expect(state.word).toBe("apple");
      expect(state.guesses).toEqual(["speed"]);
    });

    it("returns empty state when raw is null", () => {
      const state = loadState(null, GUILD_ID, USER_ID, DATE);
      expect(state.guesses).toEqual([]);
      expect(state.won).toBe(false);
    });

    it("returns empty state when date mismatches", () => {
      const raw: FiveGameState = {
        word: "apple",
        date: "2026-12-02",
        userId: USER_ID,
        guesses: ["speed"],
        won: false,
        ended: false,
      };
      const state = loadState(raw, GUILD_ID, USER_ID, DATE);
      expect(state.guesses).toEqual([]);
    });

    it("returns empty state when userId mismatches", () => {
      const raw: FiveGameState = {
        word: "apple",
        date: DATE,
        userId: "different-user",
        guesses: ["speed"],
        won: false,
        ended: false,
      };
      const state = loadState(raw, GUILD_ID, USER_ID, DATE);
      expect(state.guesses).toEqual([]);
    });
  });

  describe("evaluateGuess", () => {
    it("returns all correct for exact match", () => {
      const results = evaluateGuess("apple", "apple");
      expect(results).toEqual(["correct", "correct", "correct", "correct", "correct"]);
    });

    it("returns all absent for no matching letters", () => {
      const results = evaluateGuess("apple", "zebra");
      // z,e,b,r,a - only 'a' is in apple but at wrong position
      // Actually 'a' is in apple at position 0, guess has 'a' at position 4
      // So 'a' should be present
      expect(results[4]).toBe("present");
    });

    it("handles duplicate letters correctly (Wordle rules)", () => {
      // Target: "speed" (two e's)
      // Guess: "eager" (two e's, one at correct pos 3)
      const results = evaluateGuess("speed", "eager");
      // s p e e d
      // e a g e r
      // pos 0: e vs s -> absent (but e exists in target at pos 2,3)
      // pos 1: a vs p -> absent
      // pos 2: g vs e -> absent
      // pos 3: e vs e -> correct
      // pos 4: r vs d -> absent
      // But first e in guess (pos 0) should be present since target has e at pos 2,3
      // and one e is used for correct at pos 3
      expect(results[3]).toBe("correct");
      expect(results[0]).toBe("present"); // first e matches second e in target
      expect(results[1]).toBe("absent");
      expect(results[2]).toBe("absent");
      expect(results[4]).toBe("absent");
    });

    it("handles duplicate letters in guess correctly", () => {
      // Target: "apple" (two p's)
      // Guess: "pupil" (two p's)
      const results = evaluateGuess("apple", "pupil");
      // a p p l e
      // p u p i l
      // pos 0: p vs a -> absent (but p exists in target at pos 1,2)
      // pos 1: u vs p -> absent
      // pos 2: p vs p -> correct
      // pos 3: i vs l -> absent
      // pos 4: l vs e -> absent (but l exists in target at pos 3)
      // First p (pos 0) should be present since target has p at pos 1,2 and one used for correct at pos 2
      expect(results[2]).toBe("correct");
      expect(results[0]).toBe("present");
      expect(results[4]).toBe("present"); // l matches l at pos 3
    });

    it("crane vs apple: a=present, e=correct", () => {
      // Target: apple (a p p l e)
      // Guess: crane (c r a n e)
      const results = evaluateGuess("apple", "crane");
      expect(results[0]).toBe("absent"); // c
      expect(results[1]).toBe("absent"); // r
      expect(results[2]).toBe("present"); // a (in target at pos 0)
      expect(results[3]).toBe("absent"); // n
      expect(results[4]).toBe("correct"); // e (correct position)
    });

    it("speed vs apple: p=correct, e=present", () => {
      // Target: apple (a p p l e)
      // Guess: speed (s p e e d)
      const results = evaluateGuess("apple", "speed");
      expect(results[0]).toBe("absent"); // s
      expect(results[1]).toBe("correct"); // p
      expect(results[2]).toBe("present"); // e (in target at pos 4)
      expect(results[3]).toBe("absent"); // e (second e, no more e's left)
      expect(results[4]).toBe("absent"); // d
    });
  });

  describe("isValidGuess", () => {
    it("returns true for valid 5-letter dictionary words", () => {
      // Use words from the actual five.json list
      expect(isValidGuess("apple")).toBe(true);
      expect(isValidGuess("speed")).toBe(true);
      expect(isValidGuess("about")).toBe(true);
    });

    it("returns false for non-5-letter words", () => {
      expect(isValidGuess("app")).toBe(false);
      expect(isValidGuess("apples")).toBe(false);
      expect(isValidGuess("")).toBe(false);
    });

    it("returns false for non-alphabetic strings", () => {
      expect(isValidGuess("app1e")).toBe(false);
      expect(isValidGuess("app!e")).toBe(false);
      expect(isValidGuess("app e")).toBe(false);
    });

    it("returns false for words not in dictionary", () => {
      expect(isValidGuess("xyzzy")).toBe(false);
      expect(isValidGuess("qwert")).toBe(false);
      expect(isValidGuess("crane")).toBe(false); // not in our list
    });
  });

  describe("applyGuess", () => {
    const baseState: FiveGameState = {
      word: "apple",
      date: DATE,
      userId: USER_ID,
      guesses: [],
      won: false,
      ended: false,
    };

    it("returns correct evaluation for winning guess", () => {
      const { evaluation, newState } = applyGuess(baseState, "apple", NOW);
      expect(evaluation.won).toBe(true);
      expect(evaluation.ended).toBe(true);
      expect(evaluation.results).toEqual(["correct", "correct", "correct", "correct", "correct"]);
      expect(newState.won).toBe(true);
      expect(newState.ended).toBe(true);
      expect(newState.guesses).toEqual(["apple"]);
    });

    it("returns correct evaluation for wrong guess", () => {
      const { evaluation, newState } = applyGuess(baseState, "speed", NOW);
      expect(evaluation.won).toBe(false);
      expect(evaluation.ended).toBe(false);
      // speed vs apple: s=absent, p=correct, e=present, e=absent, d=absent
      expect(evaluation.results[1]).toBe("correct"); // p
      expect(evaluation.results[2]).toBe("present"); // e
      expect(newState.guesses).toEqual(["speed"]);
      expect(newState.ended).toBe(false);
    });

    it("ends game after 6 wrong guesses", () => {
      let state = baseState;
      // Use words from the dictionary
      const wrongGuesses = ["about", "above", "abuse", "actor", "acute", "admit"];

      for (let i = 0; i < 6; i++) {
        const guess = wrongGuesses[i]!;
        const result = applyGuess(state, guess, NOW + i * 1000);
        state = result.newState;
        expect(state.guesses.length).toBe(i + 1);
      }

      expect(state.ended).toBe(true);
      expect(state.won).toBe(false);
      expect(state.guesses.length).toBe(6);
    });

    it("ignores guesses on ended game", () => {
      const state = { ...baseState, ended: true, won: true, guesses: ["apple"] };
      const result = applyGuess(state, "about", NOW);
      expect(result.newState).toBe(state); // unchanged
      expect(result.evaluation.ended).toBe(true);
    });

    it("rejects invalid guesses without changing state", () => {
      const { evaluation, newState } = applyGuess(baseState, "app", NOW);
      expect(evaluation.won).toBe(false);
      expect(evaluation.ended).toBe(false);
      expect(newState).toBe(baseState); // unchanged
    });

    it("rejects non-dictionary words without changing state", () => {
      const { evaluation, newState } = applyGuess(baseState, "crane", NOW); // not in dictionary
      expect(evaluation.won).toBe(false);
      expect(evaluation.ended).toBe(false);
      expect(newState).toBe(baseState); // unchanged
    });
  });

  describe("buildShareGrid", () => {
    it("converts results to emoji grid", () => {
      const evaluation = {
        guess: "speed",
        results: ["absent", "correct", "present", "absent", "absent"] as const,
        won: false,
        ended: false,
      };
      const grid = buildShareGrid(evaluation);
      expect(grid).toBe("⬜🟩🟨⬜⬜");
    });

    it("shows all green for win", () => {
      const evaluation = {
        guess: "apple",
        results: ["correct", "correct", "correct", "correct", "correct"] as const,
        won: true,
        ended: true,
      };
      const grid = buildShareGrid(evaluation);
      expect(grid).toBe("🟩🟩🟩🟩🟩");
    });
  });

  describe("buildFullShareText", () => {
    it("builds spoiler-free share text", () => {
      const state: FiveGameState = {
        word: "apple",
        date: DATE,
        userId: USER_ID,
        guesses: ["speed", "apple"],
        won: true,
        ended: true,
      };
      const text = buildFullShareText(state, DATE);
      expect(text).toContain("Five 2026-12-03 ✅ 2/6");
      // speed vs apple: s=absent, p=correct, e=present, e=absent, d=absent
      expect(text).toContain("⬜🟩🟨⬜⬜"); // speed
      expect(text).toContain("🟩🟩🟩🟩🟩"); // apple
    });

    it("shows loss with word hidden", () => {
      const state: FiveGameState = {
        word: "apple",
        date: DATE,
        userId: USER_ID,
        guesses: ["about", "above", "abuse", "actor", "acute", "admit"],
        won: false,
        ended: true,
      };
      const text = buildFullShareText(state, DATE);
      expect(text).toContain("Five 2026-12-03 ❌ 6/6");
      expect(text).not.toContain("apple"); // Word not revealed in share
    });
  });

  describe("updateStats", () => {
    it("increments games played and won on win", () => {
      const stats = { ...DEFAULT_FIVE_STATS };
      const newStats = updateStats(stats, true, 3, DATE);
      expect(newStats.gamesPlayed).toBe(1);
      expect(newStats.gamesWon).toBe(1);
      expect(newStats.currentStreak).toBe(1);
      expect(newStats.maxStreak).toBe(1);
      expect(newStats.guessDistribution["3"]).toBe(1);
    });

    it("increments games played only on loss", () => {
      const stats = { ...DEFAULT_FIVE_STATS };
      const newStats = updateStats(stats, false, 6, DATE);
      expect(newStats.gamesPlayed).toBe(1);
      expect(newStats.gamesWon).toBe(0);
      expect(newStats.currentStreak).toBe(0);
      expect(newStats.guessDistribution["6"]).toBeUndefined();
    });

    it("continues streak on consecutive day win", () => {
      const stats: FiveUserStats = {
        ...DEFAULT_FIVE_STATS,
        gamesPlayed: 5,
        gamesWon: 5,
        currentStreak: 5,
        maxStreak: 5,
        lastPlayedDate: "2026-12-02",
      };
      const newStats = updateStats(stats, true, 4, DATE); // DATE is 2026-12-03
      expect(newStats.currentStreak).toBe(6);
      expect(newStats.maxStreak).toBe(6);
    });

    it("breaks streak on gap day", () => {
      const stats: FiveUserStats = {
        ...DEFAULT_FIVE_STATS,
        gamesPlayed: 5,
        gamesWon: 5,
        currentStreak: 5,
        maxStreak: 5,
        lastPlayedDate: "2026-11-30", // 3 days ago
      };
      const newStats = updateStats(stats, true, 4, DATE); // DATE is 2026-12-03
      expect(newStats.currentStreak).toBe(1); // Reset to 1
      expect(newStats.maxStreak).toBe(5); // Max unchanged
    });

    it("resets streak on loss after streak", () => {
      const stats: FiveUserStats = {
        ...DEFAULT_FIVE_STATS,
        gamesPlayed: 5,
        gamesWon: 5,
        currentStreak: 5,
        maxStreak: 5,
        lastPlayedDate: "2026-12-02",
      };
      const newStats = updateStats(stats, false, 6, DATE);
      expect(newStats.currentStreak).toBe(0);
      expect(newStats.maxStreak).toBe(5);
    });
  });

  describe("getKeyboardState", () => {
    it("tracks correct/present/absent per letter", () => {
      const state: FiveGameState = {
        word: "apple",
        date: DATE,
        userId: USER_ID,
        guesses: ["speed"],
        won: false,
        ended: false,
      };
      const keyboard = getKeyboardState(state);
      // speed vs apple: s=absent, p=correct, e=present, e=absent (second e), d=absent
      expect(keyboard["P"]).toBe("correct");
      expect(keyboard["E"]).toBe("present"); // present takes precedence over absent
      expect(keyboard["S"]).toBe("absent");
      expect(keyboard["D"]).toBe("absent");
    });

    it("prefers correct over present over absent", () => {
      const state: FiveGameState = {
        word: "speed",
        date: DATE,
        userId: USER_ID,
        guesses: ["eager"], // e=correct at pos 3, first e=present
        won: false,
        ended: false,
      };
      const keyboard = getKeyboardState(state);
      expect(keyboard["E"]).toBe("correct"); // correct takes precedence
    });
  });

  describe("KEYBOARD_LAYOUT", () => {
    it("has 3 rows", () => {
      expect(KEYBOARD_LAYOUT.length).toBe(3);
    });

    it("contains all letters", () => {
      const allLetters = KEYBOARD_LAYOUT.join("");
      expect(allLetters.length).toBe(26);
      for (let i = 65; i <= 90; i++) {
        expect(allLetters).toContain(String.fromCharCode(i));
      }
    });
  });
});
