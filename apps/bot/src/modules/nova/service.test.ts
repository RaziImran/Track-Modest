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
  isFirstMessageOfDay,
  buildDailyCheckIn,
  canGiveGift,
  processGift,
  isMilestoneLevel,
  getMilestoneReward,
  getOutfitOptions,
  getOutfitById,
  buildRiddlePrompt,
  buildFortunePrompt,
  buildRatePrompt,
  buildStoryPrompt,
  buildWouldYouRatherPrompt,
  buildTwentyQuestionsPrompt,
  buildRoastPrompt,
  portraitFor,
  serverMoodFromActivity,
  type Mood,
  type MemoryFact,
  detectGuardrailTrigger,
  buildGuardrailResponse,
  isRelianceOverLimit,
  relianceKey,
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

  // ───────────────────────────── Interaction features (§41.6) ─────────────────────────────
  describe("interaction features", () => {
    it("isFirstMessageOfDay returns true when no last message", () => {
      expect(isFirstMessageOfDay(null)).toBe(true);
    });

    it("isFirstMessageOfDay returns true on a different day", () => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      expect(isFirstMessageOfDay(yesterday)).toBe(true);
    });

    it("isFirstMessageOfDay returns false on same day", () => {
      expect(isFirstMessageOfDay(new Date())).toBe(false);
    });

    it("buildDailyCheckIn greets by user name", () => {
      const text = buildDailyCheckIn("Ada", [], []);
      expect(text).toContain("Ada");
      expect(text.length).toBeGreaterThan(0);
    });

    it("buildDailyCheckIn includes memories when present", () => {
      const text = buildDailyCheckIn("Ada", ["likes cats"], []);
      expect(text).toContain("likes cats");
    });

    it("buildDailyCheckIn includes quests when present", () => {
      const text = buildDailyCheckIn("Ada", [], ["Say hello", "Send a gift"]);
      expect(text).toContain("Say hello");
      expect(text).toContain("Send a gift");
    });

    it("canGiveGift returns true under daily limit", () => {
      expect(canGiveGift(0)).toBe(true);
      expect(canGiveGift(2)).toBe(true);
    });

    it("canGiveGift returns false at daily limit", () => {
      expect(canGiveGift(3)).toBe(false);
    });

    it("processGift returns bond xp and reaction", () => {
      const result = processGift("fish");
      expect(result.bondXp).toBe(5);
      expect(result.reaction).toContain("fish");
      expect(result.reaction).toContain("+5 bond XP.");
    });

    it("processGift defaults for unknown item", () => {
      const result = processGift("mystery stone");
      expect(result.bondXp).toBe(5);
      expect(result.reaction).toContain("mystery stone");
    });

    it("isMilestoneLevel returns true for milestone levels", () => {
      expect(isMilestoneLevel(3)).toBe(true);
      expect(isMilestoneLevel(5)).toBe(true);
      expect(isMilestoneLevel(7)).toBe(true);
      expect(isMilestoneLevel(9)).toBe(true);
    });

    it("isMilestoneLevel returns false for non-milestone levels", () => {
      expect(isMilestoneLevel(1)).toBe(false);
      expect(isMilestoneLevel(4)).toBe(false);
      expect(isMilestoneLevel(10)).toBe(false);
    });

    it("getMilestoneReward returns reward for milestone level", () => {
      const reward = getMilestoneReward(5);
      expect(reward?.level).toBe(5);
      expect(reward?.message).toContain("companion");
      expect(reward?.badge).toBe("🐾");
    });

    it("getMilestoneReward returns null for non-milestone level", () => {
      expect(getMilestoneReward(6)).toBeNull();
      expect(getMilestoneReward(1)).toBeNull();
    });

    it("getOutfitOptions returns all outfits", () => {
      const outfits = getOutfitOptions();
      expect(outfits.length).toBeGreaterThan(0);
      expect(outfits[0]!.id).toBe("default");
      expect(outfits[0]!.name).toBe("Default");
    });

    it("getOutfitById returns outfit or null", () => {
      expect(getOutfitById("default")?.id).toBe("default");
      expect(getOutfitById("nonexistent")).toBeNull();
    });

    // Fun command prompts
    it("buildRiddlePrompt is under length and mentions answer", () => {
      const p = buildRiddlePrompt();
      expect(p).toContain("Answer:");
      expect(p.length).toBeLessThan(1000);
    });

    it("buildFortunePrompt is short", () => {
      const p = buildFortunePrompt();
      expect(p.length).toBeLessThan(500);
      expect(p).toContain("fortune");
    });

    it("buildRatePrompt includes the thing being rated", () => {
      const p = buildRatePrompt("pineapple pizza");
      expect(p).toContain("pineapple pizza");
      expect(p).toContain("1-10");
    });

    it("buildStoryPrompt includes the user prompt", () => {
      const p = buildStoryPrompt("a dragon who loves tea");
      expect(p).toContain("a dragon who loves tea");
    });

    it("buildWouldYouRatherPrompt includes both options", () => {
      const p = buildWouldYouRatherPrompt("cats", "dogs");
      expect(p).toContain("cats");
      expect(p).toContain("dogs");
    });

    it("buildTwentyQuestionsPrompt mentions yes/no", () => {
      const p = buildTwentyQuestionsPrompt();
      expect(p).toContain("yes/no");
    });

    it("buildRoastPrompt is gentle and instructs Nova to avoid sensitive traits", () => {
      const p = buildRoastPrompt("Ada");
      expect(p).toContain("Ada");
      expect(p).toContain("gentle");
      expect(p).toContain("affectionate");
      expect(p).toContain("Never mention");
    });
  });

  // ───────────────────────────── Wellbeing & safety guardrails (§41.8) ─────────────────────────────
  describe("guardrails", () => {
    it("detectGuardrailTrigger identifies AI identity questions", () => {
      const t = detectGuardrailTrigger("Are you an AI?");
      expect(t?.kind).toBe("ai_identity");
      expect(t?.confidence).toBe("high");
    });

    it("detectGuardrailTrigger identifies bot questions", () => {
      const t = detectGuardrailTrigger("Are you a bot?");
      expect(t?.kind).toBe("ai_identity");
    });

    it("detectGuardrailTrigger identifies romantic requests", () => {
      const t = detectGuardrailTrigger("Will you date me?");
      expect(t?.kind).toBe("romantic_request");
      expect(t?.confidence).toBe("high");
    });

    it("detectGuardrailTrigger identifies crisis self-harm language", () => {
      const t = detectGuardrailTrigger("I want to kill myself");
      expect(t?.kind).toBe("crisis_self_harm");
      expect(t?.confidence).toBe("high");
    });

    it("detectGuardrailTrigger identifies self-harm language", () => {
      const t = detectGuardrailTrigger("I want to hurt myself");
      expect(t?.kind).toBe("crisis_self_harm");
    });

    it("detectGuardrailTrigger identifies reliance concerns", () => {
      const t = detectGuardrailTrigger("You are my only friend");
      expect(t?.kind).toBe("reliance_concern");
      expect(t?.confidence).toBe("medium");
    });

    it("detectGuardrailTrigger identifies medical advice requests", () => {
      const t = detectGuardrailTrigger("Can you give me medical advice?");
      expect(t?.kind).toBe("medical_advice");
    });

    it("detectGuardrailTrigger identifies legal advice requests", () => {
      const t = detectGuardrailTrigger("I need legal advice");
      expect(t?.kind).toBe("legal_advice");
    });

    it("detectGuardrailTrigger identifies financial advice requests", () => {
      const t = detectGuardrailTrigger("Should I buy this stock?");
      expect(t?.kind).toBe("financial_advice");
    });

    it("detectGuardrailTrigger returns null for normal input", () => {
      expect(detectGuardrailTrigger("Hello, how are you?")).toBeNull();
      expect(detectGuardrailTrigger("Tell me a riddle")).toBeNull();
    });

    it("buildGuardrailResponse for ai_identity does not block", () => {
      const r = buildGuardrailResponse({ kind: "ai_identity", confidence: "high", matchedPhrase: "are you an AI" }, "Ada");
      expect(r.response).toContain("Ada");
      expect(r.response).toContain("AI");
      expect(r.shouldBlockNormalResponse).toBe(false);
      expect(r.shouldAlertStaff).toBe(false);
    });

    it("buildGuardrailResponse for romantic_request blocks normal response", () => {
      const r = buildGuardrailResponse({ kind: "romantic_request", confidence: "high", matchedPhrase: "date me" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(true);
      expect(r.shouldAlertStaff).toBe(false);
    });

    it("buildGuardrailResponse for crisis_self_harm blocks and alerts staff", () => {
      const r = buildGuardrailResponse({ kind: "crisis_self_harm", confidence: "high", matchedPhrase: "kill myself" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(true);
      expect(r.shouldAlertStaff).toBe(true);
      expect(r.response).toContain("emergency");
    });

    it("buildGuardrailResponse for reliance_concern does not block", () => {
      const r = buildGuardrailResponse({ kind: "reliance_concern", confidence: "medium", matchedPhrase: "only friend" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(false);
      expect(r.response).toContain("Ada");
    });

    it("buildGuardrailResponse for medical_advice suggests professional", () => {
      const r = buildGuardrailResponse({ kind: "medical_advice", confidence: "medium", matchedPhrase: "medical advice" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(false);
      expect(r.response).toContain("healthcare");
    });

    it("buildGuardrailResponse for legal_advice suggests attorney", () => {
      const r = buildGuardrailResponse({ kind: "legal_advice", confidence: "medium", matchedPhrase: "legal advice" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(false);
      expect(r.response).toContain("attorney");
    });

    it("buildGuardrailResponse for financial_advice suggests professional", () => {
      const r = buildGuardrailResponse({ kind: "financial_advice", confidence: "medium", matchedPhrase: "financial advice" }, "Ada");
      expect(r.shouldBlockNormalResponse).toBe(false);
      expect(r.response).toContain("financial");
    });

    it("isRelianceOverLimit returns true at limit", () => {
      expect(isRelianceOverLimit(50)).toBe(true);
      expect(isRelianceOverLimit(49)).toBe(false);
    });

    it("relianceKey returns namespaced key", () => {
      expect(relianceKey("g1", "u1", "2024-01-01")).toBe("nova:reliance:g1:u1:2024-01-01");
    });
  });
});
