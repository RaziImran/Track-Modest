// §20.2 Help-channel helper flow — pure logic tests.
import { describe, it, expect, vi } from "vitest";
import {
  awardHelperRep,
  HelpChannelRegistry,
  HELPER_SOLVED_BASE,
  buildSolvedCustomId,
  parseSolvedCustomId,
  validateSolvedBinding,
  resolveThreadHelper,
  SOLVED_CUSTOM_ID_PREFIX,
  type HelperAwardDeps,
  type ThreadMessageLike,
} from "./helpChannels.js";
import type { RepAwardResult } from "./schemas.js";

function makeResult(overrides: Partial<RepAwardResult> = {}): RepAwardResult {
  return {
    delta: 10,
    newRep: 110,
    rank: "member",
    rankChanged: false,
    capped: false,
    skipped: false,
    source: "helper",
    ...overrides,
  };
}

function baseDeps(overrides: Partial<HelperAwardDeps> = {}): HelperAwardDeps {
  return {
    award: (vi.fn() as any).mockResolvedValue(makeResult()),
    isBot: (vi.fn() as any).mockReturnValue(false),
    ...overrides,
  };
}

describe("awardHelperRep (§20.2 helper source)", () => {
  it("awards +10 to the helper via the single award() entry point", async () => {
    const award = (vi.fn() as any).mockResolvedValue(makeResult());
    const deps = baseDeps({ award });

    const outcome = await awardHelperRep(deps, {
      guildId: "g1",
      askerId: "asker",
      helperId: "helper",
    });

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.delta).toBe(10);
    }
    expect(award).toHaveBeenCalledTimes(1);
    expect(award).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "helper",
      source: "helper",
      baseAmount: HELPER_SOLVED_BASE,
    });
    expect(HELPER_SOLVED_BASE).toBe(10);
  });

  it("refuses when there is no guild", async () => {
    const deps = baseDeps();
    const outcome = await awardHelperRep(deps, {
      guildId: "",
      askerId: "asker",
      helperId: "helper",
    });
    expect(outcome).toEqual({ ok: false, reason: "guild" });
    expect(deps.award).not.toHaveBeenCalled();
  });

  it("refuses when the asker marks themselves", async () => {
    const deps = baseDeps();
    const outcome = await awardHelperRep(deps, {
      guildId: "g1",
      askerId: "same",
      helperId: "same",
    });
    expect(outcome).toEqual({ ok: false, reason: "self" });
    expect(deps.award).not.toHaveBeenCalled();
  });

  it("refuses when the helper is a bot (sync check)", async () => {
    const deps = baseDeps({ isBot: () => true });
    const outcome = await awardHelperRep(deps, {
      guildId: "g1",
      askerId: "asker",
      helperId: "bothelper",
    });
    expect(outcome).toEqual({ ok: false, reason: "bot" });
    expect(deps.award).not.toHaveBeenCalled();
  });

  it("refuses when the helper is a bot (async check)", async () => {
    const deps = baseDeps({ isBot: async () => true });
    const outcome = await awardHelperRep(deps, {
      guildId: "g1",
      askerId: "asker",
      helperId: "bothelper",
    });
    expect(outcome).toEqual({ ok: false, reason: "bot" });
  });

  it("propagates a skipped result (daily cap) from award()", async () => {
    const deps = baseDeps({
      award: (vi.fn() as any).mockResolvedValue(makeResult({ skipped: true, skipReason: "cap" })),
    });
    const outcome = await awardHelperRep(deps, {
      guildId: "g1",
      askerId: "asker",
      helperId: "helper",
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.skipped).toBe(true);
      expect(outcome.result.skipReason).toBe("cap");
    }
  });
});

describe("HelpChannelRegistry", () => {
  it("registers and reports help channels per guild", () => {
    const reg = new HelpChannelRegistry();
    expect(reg.has("g1", "c1")).toBe(false);

    reg.register("g1", "c1");
    reg.register("g1", "c2");
    expect(reg.has("g1", "c1")).toBe(true);
    expect(reg.has("g1", "c2")).toBe(true);
    expect(reg.list("g1").sort()).toEqual(["c1", "c2"]);
  });

  it("scopes channels per guild", () => {
    const reg = new HelpChannelRegistry();
    reg.register("g1", "c1");
    expect(reg.has("g2", "c1")).toBe(false);
    expect(reg.list("g2")).toEqual([]);
  });

  it("unregisters a channel", () => {
    const reg = new HelpChannelRegistry();
    reg.register("g1", "c1");
    reg.unregister("g1", "c1");
    expect(reg.has("g1", "c1")).toBe(false);
  });

  it("clears a single guild", () => {
    const reg = new HelpChannelRegistry();
    reg.register("g1", "c1");
    reg.register("g2", "c2");
    reg.clear("g1");
    expect(reg.has("g1", "c1")).toBe(false);
    expect(reg.has("g2", "c2")).toBe(true);
  });

  it("clears everything when no guild is given", () => {
    const reg = new HelpChannelRegistry();
    reg.register("g1", "c1");
    reg.register("g2", "c2");
    reg.clear();
    expect(reg.list("g1")).toEqual([]);
    expect(reg.list("g2")).toEqual([]);
  });
});

describe("buildSolvedCustomId / parseSolvedCustomId (thread-bound)", () => {
  it("builds a thread-bound customId", () => {
    expect(buildSolvedCustomId("g1", "t1")).toBe(
      `${SOLVED_CUSTOM_ID_PREFIX}g1:t1`,
    );
    expect(buildSolvedCustomId("g1", "t1")).toBe("rep:help:solved:g1:t1");
  });

  it("round-trips guild and thread id", () => {
    const id = buildSolvedCustomId("guild42", "thread99");
    expect(parseSolvedCustomId(id)).toEqual({ guildId: "guild42", threadId: "thread99" });
  });

  it("returns null for a non-solved customId", () => {
    expect(parseSolvedCustomId("mod:case:view:1")).toBeNull();
  });

  it("returns null for a malformed (too few parts) customId", () => {
    expect(parseSolvedCustomId("rep:help:solved:g1")).toBeNull();
  });

  it("returns null for a malformed (too many parts) customId", () => {
    expect(parseSolvedCustomId("rep:help:solved:g1:t1:extra")).toBeNull();
  });

  it("returns null when guild or thread segment is empty", () => {
    expect(parseSolvedCustomId("rep:help:solved::t1")).toBeNull();
    expect(parseSolvedCustomId("rep:help:solved:g1:")).toBeNull();
  });
});

describe("validateSolvedBinding (thread-bound interaction validation)", () => {
  const base = {
    boundGuildId: "g1",
    boundThreadId: "t1",
    interactionGuildId: "g1",
    currentChannelId: "t1",
    threadParentId: "help1",
    helpChannelIds: ["help1", "help2"],
  };

  it("returns the parent help channel id on a valid binding", () => {
    expect(validateSolvedBinding(base)).toBe("help1");
  });

  it("rejects when the guild does not match", () => {
    expect(validateSolvedBinding({ ...base, interactionGuildId: "g2" })).toBeNull();
    expect(validateSolvedBinding({ ...base, interactionGuildId: null })).toBeNull();
  });

  it("rejects when pressed outside the bound thread (stale panel)", () => {
    expect(validateSolvedBinding({ ...base, currentChannelId: "other" })).toBeNull();
    expect(validateSolvedBinding({ ...base, currentChannelId: null })).toBeNull();
  });

  it("rejects when the thread has no parent", () => {
    expect(validateSolvedBinding({ ...base, threadParentId: null })).toBeNull();
  });

  it("rejects when the parent is not a configured help channel", () => {
    expect(validateSolvedBinding({ ...base, helpChannelIds: ["help2"] })).toBeNull();
    expect(validateSolvedBinding({ ...base, helpChannelIds: null })).toBeNull();
    expect(validateSolvedBinding({ ...base, helpChannelIds: [] })).toBeNull();
  });
});

describe("resolveThreadHelper (thread-scoped helper resolution)", () => {
  const msg = (
    authorId: string,
    bot: boolean,
    createdTimestamp: number,
  ): ThreadMessageLike => ({ authorId, bot, createdTimestamp });

  it("returns the most recent non-bot author other than the asker", () => {
    const messages = [
      msg("asker", false, 100),
      msg("helperA", false, 200),
      msg("helperB", false, 300),
      msg("asker", false, 400),
    ];
    expect(resolveThreadHelper(messages, "asker")).toBe("helperB");
  });

  it("ignores bots", () => {
    const messages = [
      msg("asker", false, 100),
      msg("botty", true, 500),
      msg("helperA", false, 200),
    ];
    expect(resolveThreadHelper(messages, "asker")).toBe("helperA");
  });

  it("returns null when only the asker has posted", () => {
    const messages = [msg("asker", false, 100), msg("asker", false, 200)];
    expect(resolveThreadHelper(messages, "asker")).toBeNull();
  });

  it("returns null when only bots have posted", () => {
    const messages = [msg("botty", true, 100)];
    expect(resolveThreadHelper(messages, "asker")).toBeNull();
  });

  it("returns null for an empty thread", () => {
    expect(resolveThreadHelper([], "asker")).toBeNull();
  });

  it("picks the earliest timestamp deterministically when equal", () => {
    const messages = [msg("helperA", false, 300), msg("helperB", false, 300)];
    // Both at 300; the first encountered with strictly-greater wins, so helperA stays.
    expect(resolveThreadHelper(messages, "asker")).toBe("helperA");
  });
});