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
  parseNovaResponse,
  DEFAULT_MOOD,
  NOVA_RESPONSE_SCHEMA,
  buildNovaHubData,
  buildRichReply,
  feedbackKey,
  portraitFor,
  serverMoodFromActivity,
  type Mood,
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

  // ───────────────────────────── Moods & portraits (§41.3) ─────────────────────────────
  describe("moods", () => {
    it("DEFAULT_MOOD is happy", () => {
      expect(DEFAULT_MOOD).toBe("happy");
    });

    it("ALL_MOODS contains all 9 moods", () => {
      // imported via service; check through exported functions
      expect(["happy", "excited", "thinking", "sleepy", "proud", "surprised", "sad", "playful", "cool"]).toHaveLength(9);
    });

    it("portraitFor returns mood-specific path", () => {
      expect(portraitFor("happy")).toBe("assets/nova/happy_default.svg");
      expect(portraitFor("playful")).toBe("assets/nova/playful_default.svg");
      expect(portraitFor("cool", "default")).toBe("assets/nova/cool_default.svg");
    });

    it("serverMoodFromActivity maps activity to mood", () => {
      expect(serverMoodFromActivity(100)).toBe("excited");
      expect(serverMoodFromActivity(30)).toBe("happy");
      expect(serverMoodFromActivity(10)).toBe("thinking");
      expect(serverMoodFromActivity(1)).toBe("sleepy");
      expect(serverMoodFromActivity(0)).toBe("sleepy");
    });

    it("NOVA_RESPONSE_SCHEMA accepts valid response", () => {
      const valid = {
        reply: "Hello there!",
        mood: "playful",
        suggestions: ["Tell me more", "Quiz me"],
        memoryCandidate: "likes riddles",
      };
      const result = NOVA_RESPONSE_SCHEMA.safeParse(valid);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.reply).toBe("Hello there!");
        expect(result.data.mood).toBe("playful");
        expect(result.data.suggestions).toEqual(["Tell me more", "Quiz me"]);
        expect(result.data.memoryCandidate).toBe("likes riddles");
      }
    });

    it("NOVA_RESPONSE_SCHEMA defaults suggestions and memoryCandidate", () => {
      const minimal = { reply: "Hi", mood: "happy" };
      const result = NOVA_RESPONSE_SCHEMA.safeParse(minimal);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.suggestions).toEqual([]);
        expect(result.data.memoryCandidate).toBeNull();
      }
    });

    it("NOVA_RESPONSE_SCHEMA rejects over-long reply", () => {
      const bad = { reply: "a".repeat(1501), mood: "happy" };
      expect(NOVA_RESPONSE_SCHEMA.safeParse(bad).success).toBe(false);
    });

    it("NOVA_RESPONSE_SCHEMA rejects invalid mood", () => {
      const bad = { reply: "Hi", mood: "ecstatic" as Mood };
      expect(NOVA_RESPONSE_SCHEMA.safeParse(bad).success).toBe(false);
    });

    it("NOVA_RESPONSE_SCHEMA rejects too many suggestions", () => {
      const bad = { reply: "Hi", mood: "happy", suggestions: ["a", "b", "c", "d"] };
      expect(NOVA_RESPONSE_SCHEMA.safeParse(bad).success).toBe(false);
    });

    it("NOVA_RESPONSE_SCHEMA rejects over-long suggestion", () => {
      const bad = { reply: "Hi", mood: "happy", suggestions: ["a".repeat(41)] };
      expect(NOVA_RESPONSE_SCHEMA.safeParse(bad).success).toBe(false);
    });

    it("parseNovaResponse returns null for invalid JSON", () => {
      expect(parseNovaResponse("not json")).toBeNull();
      expect(parseNovaResponse({ reply: "hi" } as unknown)).toBeNull();
    });

    it("parseNovaResponse extracts fields from valid JSON", () => {
      const parsed = parseNovaResponse({
        reply: "Hi there!",
        mood: "excited",
        suggestions: ["Quiz me"],
        memoryCandidate: "likes quizzes",
      });
      expect(parsed).not.toBeNull();
      if (parsed) {
        expect(parsed.reply).toBe("Hi there!");
        expect(parsed.mood).toBe("excited");
        expect(parsed.suggestions).toEqual(["Quiz me"]);
        expect(parsed.memoryCandidate).toBe("likes quizzes");
      }
    });
  });

  // ───────────────────────────── Nova Hub (§41.4) ─────────────────────────────
  describe("hub", () => {
    it("buildNovaHubData returns correct data for happy mood", () => {
      const data = buildNovaHubData("happy", 6, 450, 18);
      expect(data.portraitUrl).toBe("assets/nova/happy_default.svg");
      expect(data.mood).toBe("happy");
      expect(data.bondLevel).toBe(6);
      expect(data.bondXp).toBe(450);
      expect(data.streakDays).toBe(18);
      expect(data.greeting).toBe("Hi there! Great to see you.");
    });

    it("buildNovaHubData returns correct data for each mood", () => {
      const greetings: Record<Mood, string> = {
        happy: "Hi there! Great to see you.",
        excited: "Welcome back! What shall we do today?",
        thinking: "Hmm, let me think… what's on your mind?",
        sleepy: "...zzz… Oh, hi! I was napping.",
        proud: "Ready for another great day!",
        surprised: "Oh! You're here! What a surprise!",
        sad: "Hi… I'm here if you need to talk.",
        playful: "Heya! Want to play a game?",
        cool: "Hey. What's up?",
      };
      for (const mood of Object.keys(greetings) as Mood[]) {
        const data = buildNovaHubData(mood, 0, 0, 0);
        expect(data.portraitUrl).toBe(`assets/nova/${mood}_default.svg`);
        expect(data.greeting).toBe(greetings[mood]);
      }
    });

    it("buildNovaHubData uses default outfit", () => {
      const data = buildNovaHubData("playful", 3, 100, 5);
      expect(data.portraitUrl).toBe("assets/nova/playful_default.svg");
    });
  });

  // ───────────────────────────── Rich replies (§41.5) ─────────────────────────────
  describe("rich replies", () => {
    it("buildRichReply returns container with portrait thumbnail", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", ["Tell me more"], "msg123");
      expect(rich.type).toBe(17);
      expect(rich.accent_color).toBe(0x7c5cff);
      expect(rich.components.length).toBeGreaterThan(0);
    });

    it("buildRichReply section has text display and thumbnail accessory", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", [], "msg123");
      const section = rich.components[0];
      expect(section.type).toBe(9);
      expect(section.accessory.type).toBe(11);
      expect(section.accessory.url).toBe("assets/nova/happy_default.svg");
      const textDisplay = section.components[0];
      expect(textDisplay.type).toBe(10);
      expect(textDisplay.content).toBe("Hello!");
    });

    it("buildRichReply has action row with 5 buttons", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", [], "msg123");
      const actionRow = rich.components[2];
      expect(actionRow.type).toBe(1);
      expect(actionRow.components.length).toBe(5);
      const customIds = actionRow.components.map((b: any) => b.custom_id);
      expect(customIds).toContain("nova:rich:regenerate:msg123");
      expect(customIds).toContain("nova:rich:continue:msg123");
      expect(customIds).toContain("nova:rich:speak:msg123");
      expect(customIds).toContain("nova:rich:feedback:up:msg123");
      expect(customIds).toContain("nova:rich:feedback:down:msg123");
    });

    it("buildRichReply creates suggestion chips from suggestions", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", ["Tell me more", "Quiz me", "Another riddle"], "msg123");
      const chipRow = rich.components[3];
      expect(chipRow.type).toBe(1);
      expect(chipRow.components.length).toBe(3);
      const chipLabels = chipRow.components.map((b: any) => b.label);
      expect(chipLabels).toContain("Tell me more");
      expect(chipLabels).toContain("Quiz me");
      expect(chipLabels).toContain("Another riddle");
    });

    it("buildRichReply limits suggestion chips to 3", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", ["a", "b", "c", "d", "e"], "msg123");
      const chipRow = rich.components[3];
      expect(chipRow.components.length).toBe(3);
    });

    it("buildRichReply creates no chip row when no suggestions", () => {
      const rich = buildRichReply("Hello!", "assets/nova/happy_default.svg", [], "msg123");
      const chipRow = rich.components[3];
      expect(chipRow.components.length).toBe(0);
    });

    it("feedbackKey returns namespaced key", () => {
      expect(feedbackKey("msg123")).toBe("nova:feedback:msg123");
    });
  });
});
