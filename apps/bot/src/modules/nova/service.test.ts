import { describe, it, expect } from "vitest";
import {
  buildSystemPrompt,
  resolvePersona,
  shouldRespond,
  formatFallback,
  capReply,
  shouldExtractMemory,
  buildMemoryExtractionPrompt,
  isSensitive,
  extractFacts,
  storeMemory,
  getMemoryForPrompt,
  deleteMemory,
  clearMemory,
  type MemoryFact,
} from "./service.js";

describe("nova service", () => {
  it("resolvePersona", () => {
    const cfg = (p: any) => ({ enabled: true, name: "Nova", persona: p, customPersona: "x", channels: [], serverKnowledge: "", proactive: false, dailyGuildLimit: 1, perUserDailyLimit: 1 });
    const fg = resolvePersona(cfg("friendly_guide"));
    expect(fg).not.toBeNull();
    expect(fg!.key).toBe("friendly_guide");
    expect(fg!.name).toBe("Friendly Guide");
    const custom = resolvePersona(cfg("custom"));
    expect(custom).not.toBeNull();
    expect(custom!.key).toBe("custom");
    expect(custom!.speakingStyle).toBe("x");
    const unknown = resolvePersona(cfg("nonexistent"));
    expect(unknown).toBeNull();
  });
  it("shouldRespond", () => {
    const cfg = { enabled: true, name: "Nova", persona: "friendly_guide" as const, customPersona: null, channels: ["c1"], serverKnowledge: "", proactive: false, dailyGuildLimit: 1, perUserDailyLimit: 1 };
    expect(shouldRespond({ message: { authorId: "u", authorIsBot: false, channelId: "c1", content: "hi" }, botId: "b", config: cfg, repliedToBot: false, hasSendMessages: true })).toBe(true);
    expect(shouldRespond({ message: { authorId: "u", authorIsBot: true, channelId: "c1", content: "hi" }, botId: "b", config: cfg, repliedToBot: false, hasSendMessages: true })).toBe(false);
  });
  it("buildSystemPrompt", () => {
    const persona = {
      key: "friendly_guide",
      name: "Test Nova",
      bible: { who: "test who", voice: "test voice", likes: "", quirks: "", boundaries: "" },
      speakingStyle: "test style",
      exampleExchanges: [],
      catchphrases: ["test catchphrase"],
      emojiPalette: ["✨"],
      moodLines: { happy: "", excited: "", thinking: "", sleepy: "", proud: "", surprised: "", sad: "", playful: "", cool: "" },
    };
    const p = buildSystemPrompt(persona, "rules", [{ name: "A", userId: "1", text: "hi", ts: 1 }], 3);
    expect(p).toContain("test voice");
    expect(p).toContain("test catchphrase");
    expect(p).toContain("rules");
    expect(p).toContain("bond level 3");
  });
  it("formatFallback", () => expect(formatFallback()).toContain("nap"));
  it("capReply", () => {
    const long = "a".repeat(2000);
    const chunks = capReply(long);
    expect(chunks.length).toBeLessThanOrEqual(2);
  });

  // ───────────────────────────── Memory (§22.5) ─────────────────────────────
  describe("memory", () => {
    it("shouldExtractMemory returns true every 5th turn", () => {
      expect(shouldExtractMemory(0)).toBe(false);
      expect(shouldExtractMemory(1)).toBe(false);
      expect(shouldExtractMemory(4)).toBe(false);
      expect(shouldExtractMemory(5)).toBe(true);
      expect(shouldExtractMemory(10)).toBe(true);
      expect(shouldExtractMemory(11)).toBe(false);
    });

    it("buildMemoryExtractionPrompt contains required instructions", () => {
      const prompt = buildMemoryExtractionPrompt();
      expect(prompt).toContain("2");
      expect(prompt).toContain("facts");
      expect(prompt).toContain("JSON");
      expect(prompt).toContain("sensitive");
    });

    it("isSensitive detects sensitive keywords", () => {
      expect(isSensitive("I have a health condition")).toBe(true);
      expect(isSensitive("My religion is important")).toBe(true);
      expect(isSensitive("I love politics")).toBe(true);
      expect(isSensitive("My address is 123 Main St")).toBe(true);
      expect(isSensitive("I am 25 years old")).toBe(true);
      expect(isSensitive("I go to Harvard")).toBe(true);
      expect(isSensitive("I like gaming")).toBe(false);
      expect(isSensitive("My favorite color is blue")).toBe(false);
    });

    it("extractFacts parses valid JSON and filters", () => {
      const valid = JSON.stringify({ facts: ["I like cats", "I enjoy hiking"] });
      expect(extractFacts(valid)).toEqual(["I like cats", "I enjoy hiking"]);

      const withSensitive = JSON.stringify({ facts: ["I like cats", "My health is poor"] });
      expect(extractFacts(withSensitive)).toEqual(["I like cats"]);

      const tooLong = JSON.stringify({ facts: ["a".repeat(201)] });
      expect(extractFacts(tooLong)).toEqual([]);

      const empty = JSON.stringify({ facts: [] });
      expect(extractFacts(empty)).toEqual([]);

      const invalid = "not json";
      expect(extractFacts(invalid)).toEqual([]);

      const maxTwo = JSON.stringify({ facts: ["one", "two", "three"] });
      expect(extractFacts(maxTwo).length).toBe(2);
    });

    it("storeMemory enforces max 20 and drops oldest", () => {
      const existing: MemoryFact[] = [];
      for (let i = 1; i <= 20; i++) {
        existing.push({ id: i, fact: `fact ${i}`, createdAt: new Date(1000 * i) });
      }
      const updated = storeMemory(existing, ["new fact"]);
      expect(updated.length).toBe(20);
      expect(updated[0]?.fact).toBe("fact 2"); // oldest dropped
      expect(updated[19]?.fact).toBe("new fact");
    });

    it("storeMemory assigns sequential IDs", () => {
      const existing: MemoryFact[] = [{ id: 5, fact: "old", createdAt: new Date() }];
      const updated = storeMemory(existing, ["a", "b"]);
      expect(updated.map((m) => m.id)).toEqual([1, 2, 3]);
    });

    it("getMemoryForPrompt formats correctly", () => {
      const memories: MemoryFact[] = [
        { id: 1, fact: "likes cats", createdAt: new Date() },
        { id: 2, fact: "enjoys hiking", createdAt: new Date() },
      ];
      const result = getMemoryForPrompt("Alice", memories);
      expect(result).toBe("Things you remember about Alice: likes cats; enjoys hiking");
    });

    it("getMemoryForPrompt returns empty for no memories", () => {
      expect(getMemoryForPrompt("Alice", [])).toBe("");
    });

    it("deleteMemory removes by ID", () => {
      const memories: MemoryFact[] = [
        { id: 1, fact: "a", createdAt: new Date() },
        { id: 2, fact: "b", createdAt: new Date() },
      ];
      const result = deleteMemory(memories, 1);
      expect(result.length).toBe(1);
      expect(result[0]?.id).toBe(2);
    });

    it("clearMemory returns empty array", () => {
      expect(clearMemory()).toEqual([]);
    });
  });
});
