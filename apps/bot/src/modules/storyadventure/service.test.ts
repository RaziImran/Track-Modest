// §27.6 AI story adventure — service tests (≥80% coverage)
import { describe, it, expect, vi } from "vitest";
import {
  createAdventure,
  isAdventureExpired,
  isVoteExpired,
  recordVote,
  processVoteTally,
  validateTheme,
  buildStoryPrompt,
  buildStoryContents,
  tallyVotes,
  parseAIStoryResponse,
  AIStoryResponseSchema,
} from "./service.js";
import {
  AdventureStateSchema,
  ADVENTURE_THEMES,
  ADVENTURE_THEME_KEYS,
  MIN_STEPS,
  MAX_STEPS,
  VOTE_DURATION_MS,
  ABANDONED_GAME_TIMEOUT_MS,
  MAX_CHOICE_LENGTH,
  buildVoteCustomId,
  parseVoteCustomId,
  isValidTheme,
  getThemeByKey,
  getRandomTheme,
  AdventureState,
} from "./schemas.js";

// ───────────────────────────── Test Helpers ─────────────────────────────

function makeDeps(overrides: Partial<{
  checkBudget: () => Promise<{ allowed: boolean; remaining: number }>;
  generateStep: () => Promise<{
    narrative: string;
    choices: string[];
    isEnding: boolean;
    endingSummary: string;
  } | null>;
  grantBadge: () => Promise<{ granted: boolean; alreadyHad: boolean }>;
}> = {}) {
  return {
    checkBudget: vi.fn().mockResolvedValue({ allowed: true, remaining: 100 }),
    generateStep: vi.fn().mockResolvedValue({
      narrative: "Test narrative",
      choices: ["Choice A", "Choice B", "Choice C"],
      isEnding: false,
      endingSummary: "Test ending",
    }),
    grantBadge: vi.fn().mockResolvedValue({ granted: true, alreadyHad: false }),
    ...overrides,
  };
}

function createTestState(overrides: Partial<AdventureState> = {}): AdventureState {
  const now = Date.now();
  return {
    id: "test-id",
    guildId: "guild-1",
    channelId: "channel-1",
    authorId: "user-1",
    theme: "fantasy",
    step: 0,
    summary: "Test summary",
    choices: ["Choice 1", "Choice 2", "Choice 3"],
    voteEndsAt: now + VOTE_DURATION_MS,
    votes: { "0": 0, "1": 0, "2": 0 },
    ended: false,
    createdAt: now,
    lastActivityAt: now,
    ...overrides,
  };
}

// ───────────────────────────── Schema Tests ─────────────────────────────

describe("AdventureStateSchema", () => {
  it("validates a correct state", () => {
    const state = createTestState();
    const result = AdventureStateSchema.safeParse(state);
    expect(result.success).toBe(true);
  });

  it("rejects invalid step", () => {
    const state = createTestState({ step: 13 });
    const result = AdventureStateSchema.safeParse(state);
    expect(result.success).toBe(false);
  });

  it("rejects invalid choices length", () => {
    const state = createTestState({ choices: ["A", "B"] });
    const result = AdventureStateSchema.safeParse(state);
    expect(result.success).toBe(false);
  });
});

describe("AIStoryResponseSchema", () => {
  it("validates correct response", () => {
    const response = {
      narrative: "Test",
      choices: ["A", "B", "C"],
      isEnding: false,
      endingSummary: "End",
    };
    const result = AIStoryResponseSchema.safeParse(response);
    expect(result.success).toBe(true);
  });

  it("rejects wrong choices count", () => {
    const response = {
      narrative: "Test",
      choices: ["A", "B"],
      isEnding: false,
    };
    const result = AIStoryResponseSchema.safeParse(response);
    expect(result.success).toBe(false);
  });

  it("rejects too long choices", () => {
    const response = {
      narrative: "Test",
      choices: ["A".repeat(81), "B", "C"],
      isEnding: false,
    };
    const result = AIStoryResponseSchema.safeParse(response);
    expect(result.success).toBe(false);
  });
});

describe("parseAIStoryResponse", () => {
  it("parses valid response", () => {
    const json = {
      narrative: "Test",
      choices: ["A", "B", "C"],
      isEnding: false,
    };
    const result = parseAIStoryResponse(json);
    expect(result).not.toBeNull();
    expect(result?.choices).toEqual(["A", "B", "C"]);
  });

  it("returns null for invalid JSON", () => {
    const result = parseAIStoryResponse({ narrative: "Test", choices: ["A", "B"] });
    expect(result).toBeNull();
  });

  it("returns null for empty choices", () => {
    const json = { narrative: "Test", choices: ["A", "", "C"], isEnding: false };
    const result = parseAIStoryResponse(json);
    expect(result).toBeNull();
  });
});

// ───────────────────────────── Theme Tests ─────────────────────────────

describe("Theme utilities", () => {
  it("has 6 predefined themes", () => {
    expect(ADVENTURE_THEMES.length).toBe(6);
    expect(ADVENTURE_THEME_KEYS.length).toBe(6);
  });

  it("validates theme keys", () => {
    expect(isValidTheme("fantasy")).toBe(true);
    expect(isValidTheme("sci_fi")).toBe(true);
    expect(isValidTheme("invalid")).toBe(false);
  });

  it("gets theme by key", () => {
    const theme = getThemeByKey("fantasy");
    expect(theme).not.toBeNull();
    expect(theme?.key).toBe("fantasy");
    expect(theme?.badgeKey).toBe("adventure_fantasy");
  });

  it("returns null for unknown theme", () => {
    expect(getThemeByKey("unknown")).toBeNull();
  });

  it("getRandomTheme returns valid theme", () => {
    const theme = getRandomTheme(() => 0);
    expect(ADVENTURE_THEME_KEYS).toContain(theme.key);
  });

  it("validateTheme returns provided valid theme", () => {
    expect(validateTheme("mystery")).toBe("mystery");
  });

  it("validateTheme returns random theme for invalid input", () => {
    const result = validateTheme("invalid" as any);
    expect(ADVENTURE_THEME_KEYS).toContain(result);
  });

  it("validateTheme returns random theme for undefined", () => {
    const result = validateTheme(undefined);
    expect(ADVENTURE_THEME_KEYS).toContain(result);
  });
});

// ───────────────────────────── CustomId Tests ─────────────────────────────

describe("CustomId encoding/decoding", () => {
  it("builds and parses vote customId", () => {
    const id = buildVoteCustomId("adv-123", 1);
    expect(id).toBe("storyadventure:vote:adv-123:1");
    const parsed = parseVoteCustomId(id);
    expect(parsed).toEqual({ adventureId: "adv-123", choiceIndex: 1 });
  });

  it("rejects malformed customId", () => {
    expect(parseVoteCustomId("storyadventure:vote:adv-123")).toBeNull();
    expect(parseVoteCustomId("storyadventure:vote:adv-123:5")).toBeNull(); // invalid index
    expect(parseVoteCustomId("other:vote:adv-123:1")).toBeNull();
    expect(parseVoteCustomId("storyadventure:other:adv-123:1")).toBeNull();
  });
});

// ───────────────────────────── createAdventure Tests ─────────────────────────────

describe("createAdventure", () => {
  it("creates valid initial state", () => {
    const now = Date.now();
    const state = createAdventure({
      id: "adv-1",
      guildId: "g-1",
      channelId: "c-1",
      authorId: "u-1",
      theme: "fantasy",
      now,
    });

    expect(state.id).toBe("adv-1");
    expect(state.guildId).toBe("g-1");
    expect(state.channelId).toBe("c-1");
    expect(state.authorId).toBe("u-1");
    expect(state.theme).toBe("fantasy");
    expect(state.step).toBe(0);
    expect(state.summary).toBe("");
    expect(state.choices).toEqual([]);
    expect(state.voteEndsAt).toBe(0);
    expect(state.votes).toEqual({ "0": 0, "1": 0, "2": 0 });
    expect(state.ended).toBe(false);
    expect(state.createdAt).toBe(now);
    expect(state.lastActivityAt).toBe(now);
  });
});

// ───────────────────────────── Expiry Tests ─────────────────────────────

describe("isAdventureExpired", () => {
  it("returns false for active adventure", () => {
    const state = createTestState({ lastActivityAt: Date.now() });
    expect(isAdventureExpired(state, Date.now())).toBe(false);
  });

  it("returns true for expired adventure", () => {
    const state = createTestState({ lastActivityAt: Date.now() - ABANDONED_GAME_TIMEOUT_MS - 1 });
    expect(isAdventureExpired(state, Date.now())).toBe(true);
  });

  it("returns false for ended adventure", () => {
    const state = createTestState({ ended: true, lastActivityAt: Date.now() - ABANDONED_GAME_TIMEOUT_MS - 1 });
    expect(isAdventureExpired(state, Date.now())).toBe(false);
  });

  it("returns false exactly at timeout boundary", () => {
    const state = createTestState({ lastActivityAt: Date.now() - ABANDONED_GAME_TIMEOUT_MS });
    expect(isAdventureExpired(state, Date.now())).toBe(false);
  });
});

describe("isVoteExpired", () => {
  it("returns false before vote ends", () => {
    const state = createTestState({ voteEndsAt: Date.now() + 1000 });
    expect(isVoteExpired(state, Date.now())).toBe(false);
  });

  it("returns true after vote ends", () => {
    const state = createTestState({ voteEndsAt: Date.now() - 1000 });
    expect(isVoteExpired(state, Date.now())).toBe(true);
  });

  it("returns true exactly at vote end", () => {
    const state = createTestState({ voteEndsAt: Date.now() });
    expect(isVoteExpired(state, Date.now())).toBe(true);
  });
});

// ───────────────────────────── Tally Votes Tests ─────────────────────────────

describe("tallyVotes", () => {
  it("returns winner with most votes", () => {
    const result = tallyVotes({ "0": 5, "1": 3, "2": 1 });
    expect(result.winner).toBe(0);
    expect(result.tieBroken).toBe(false);
    expect(result.tallies).toEqual({ 0: 5, 1: 3, 2: 1 });
  });

  it("breaks ties deterministically (first option wins)", () => {
    const result = tallyVotes({ "0": 5, "1": 5, "2": 1 });
    expect(result.winner).toBe(0);
    expect(result.tieBroken).toBe(true);
  });

  it("handles three-way tie", () => {
    const result = tallyVotes({ "0": 3, "1": 3, "2": 3 });
    expect(result.winner).toBe(0);
    expect(result.tieBroken).toBe(true);
  });

  it("handles zero votes (defaults to option 0)", () => {
    const result = tallyVotes({ "0": 0, "1": 0, "2": 0 });
    expect(result.winner).toBe(0);
    expect(result.tieBroken).toBe(true);
  });

  it("ignores invalid keys", () => {
    const result = tallyVotes({ "0": 2, "1": 1, "2": 0, "invalid": 100 });
    expect(result.winner).toBe(0);
    expect(result.tallies[0]).toBe(2);
  });
});

// ───────────────────────────── recordVote Tests ─────────────────────────────

describe("recordVote", () => {
  it("records vote successfully", () => {
    const state = createTestState();
    const { state: newState, result } = recordVote(state, "user-1", 1, Date.now());
    expect(result.ok).toBe(true);
    expect(newState.votes[1]).toBe(1);
    expect(newState.lastActivityAt).toBeGreaterThanOrEqual(state.lastActivityAt);
  });

  it("rejects vote for ended adventure", () => {
    const state = createTestState({ ended: true });
    const { result } = recordVote(state, "user-1", 1, Date.now());
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("ended");
  });

  it("rejects vote for expired adventure", () => {
    const state = createTestState({ lastActivityAt: Date.now() - ABANDONED_GAME_TIMEOUT_MS - 1 });
    const { result } = recordVote(state, "user-1", 1, Date.now());
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("expired");
  });

  it("rejects vote after vote period ended", () => {
    const state = createTestState({ voteEndsAt: Date.now() - 1000 });
    const { result } = recordVote(state, "user-1", 1, Date.now());
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("expired");
  });

  it("rejects invalid choice index", () => {
    const state = createTestState();
    const { result } = recordVote(state, "user-1", 5, Date.now());
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("invalid-choice");
  });

  it("increments vote count correctly", () => {
    let state = createTestState({ votes: { "0": 0, "1": 2, "2": 0 } });
    const r1 = recordVote(state, "user-1", 1, Date.now());
    expect(r1.state.votes["1"]).toBe(3);
    state = r1.state;
    const r2 = recordVote(state, "user-2", 1, Date.now());
    expect(r2.state.votes["1"]).toBe(4);
  });
});

// ───────────────────────────── processVoteTally Tests ─────────────────────────────

describe("processVoteTally", () => {
  it("advances to next step when not at max steps", async () => {
    const state = createTestState({ step: 0, votes: { "0": 0, "1": 5, "2": 0 } });
    const deps = makeDeps();
    const result = await processVoteTally(state, Date.now(), deps);

    expect(result.ok).toBe(true);
    expect(result.state).toBeDefined();
    expect(result.state?.step).toBe(1);
    expect(result.state?.summary).toContain("Choice 2");
    expect(result.state?.votes).toEqual({ "0": 0, "1": 0, "2": 0 });
    expect(result.isEnding).toBe(false);
    expect(deps.generateStep).toHaveBeenCalled();
  });

  it("ends adventure when at max steps", async () => {
    const state = createTestState({ step: 10, votes: { "0": 0, "1": 5, "2": 0 } });
    const deps = makeDeps({
      generateStep: vi.fn().mockResolvedValue({
        narrative: "Ending",
        choices: ["A", "B", "C"],
        isEnding: true,
        endingSummary: "The end.",
      }),
    });
    const result = await processVoteTally(state, Date.now(), deps);

    expect(result.ok).toBe(true);
    expect(result.state?.ended).toBe(true);
    expect(result.isEnding).toBe(true);
    expect(result.endingSummary).toBe("The end.");
    expect(result.badgeKey).toBe("adventure_fantasy");
    expect(deps.grantBadge).toHaveBeenCalled();
  });

  it("returns budget error when budget exhausted", async () => {
    const state = createTestState({ step: 0, votes: { "0": 0, "1": 5, "2": 0 } });
    const deps = makeDeps({ checkBudget: vi.fn().mockResolvedValue({ allowed: false, remaining: 0 }) });
    const result = await processVoteTally(state, Date.now(), deps);

    expect(result.ok).toBe(false);
    expect(result.reason).toBe("budget");
  });

  it("returns ai-failed when generateStep returns null", async () => {
    const state = createTestState({ step: 0, votes: { "0": 0, "1": 5, "2": 0 } });
    const deps = makeDeps({ generateStep: vi.fn().mockResolvedValue(null) });
    const result = await processVoteTally(state, Date.now(), deps);

    expect(result.ok).toBe(false);
    expect(result.reason).toBe("ai-failed");
  });

  it("returns ended for ended state", async () => {
    const state = createTestState({ ended: true });
    const deps = makeDeps();
    const result = await processVoteTally(state, Date.now(), deps);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("ended");
  });

  it("returns expired for expired state", async () => {
    const state = createTestState({ lastActivityAt: Date.now() - ABANDONED_GAME_TIMEOUT_MS - 1 });
    const deps = makeDeps();
    const result = await processVoteTally(state, Date.now(), deps);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("expired");
  });
});

// ───────────────────────────── Prompt Building Tests ─────────────────────────────

describe("buildStoryPrompt", () => {
  it("includes theme and step info", () => {
    const prompt = buildStoryPrompt({
      guildId: "g-1",
      channelId: "c-1",
      theme: "fantasy",
      step: 0,
      maxSteps: 10,
      summary: "Test summary",
      previousChoices: ["A", "B"],
    });
    expect(prompt).toContain("Fantasy");
    expect(prompt).toContain("step: 1 of 10");
    expect(prompt).toContain("Test summary");
    expect(prompt).toContain("A; B");
  });

  it("marks ending when at max steps", () => {
    const prompt = buildStoryPrompt({
      guildId: "g-1",
      channelId: "c-1",
      theme: "sci_fi",
      step: 9,
      maxSteps: 10,
      summary: "Test",
      previousChoices: [],
    });
    expect(prompt).toContain("FINAL step");
    expect(prompt).toContain("isEnding: true");
  });

  it("includes hard rules", () => {
    const prompt = buildStoryPrompt({
      guildId: "g-1",
      channelId: "c-1",
      theme: "fantasy",
      step: 0,
      maxSteps: 8,
      summary: "",
      previousChoices: [],
    });
    expect(prompt).toContain("13+");
    expect(prompt).toContain("1500 characters");
    expect(prompt).toContain("80 characters");
    expect(prompt).toContain("Exactly 3");
  });
});

describe("buildStoryContents", () => {
  it("builds contents with theme and summary", () => {
    const contents = buildStoryContents({
      guildId: "g-1",
      channelId: "c-1",
      theme: "mystery",
      step: 2,
      maxSteps: 10,
      summary: "Current story",
      previousChoices: ["X", "Y"],
    });
    expect(contents).toHaveLength(1);
    const content = contents[0];
    expect(content).toBeDefined();
    if (!content) return;
    expect(content.type).toBe("text");
    expect(content.text).toContain("mystery");
    expect(content.text).toContain("3/10");
    expect(content.text).toContain("Current story");
    expect(content.text).toContain("X; Y");
  });
});

// ───────────────────────────── Constants Tests ─────────────────────────────

describe("Constants", () => {
  it("has correct step bounds", () => {
    expect(MIN_STEPS).toBe(8);
    expect(MAX_STEPS).toBe(12);
  });

  it("has correct vote duration", () => {
    expect(VOTE_DURATION_MS).toBe(30_000);
  });

  it("has correct abandoned timeout", () => {
    expect(ABANDONED_GAME_TIMEOUT_MS).toBe(5 * 60 * 1000);
  });

  it("has correct choice length limit", () => {
    expect(MAX_CHOICE_LENGTH).toBe(80);
  });

  it("has correct customId prefix", () => {
    expect(buildVoteCustomId("x", 0)).toContain("storyadventure:vote:");
  });
});